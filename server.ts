import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  db,
  initializeDatabase,
  hashPassword,
  verifyPassword,
  hashToken,
  haversineKm,
} from './server/db.ts';
import {
  searchGooglePlacesEvStations,
  syncOpenChargeMapIndia,
} from './server/providers.ts';
import {
  importBeeNationalDataset,
  importOdblSupplementDataset,
  importManualDatasetRecords,
} from './server/ingestion.ts';
import {
  INDIA_BOUNDS,
  normalizeIndianRegion,
  validateIndiaCoordinate,
} from './server/india-geography.ts';
import {
  createSupabasePublicClient,
  createSupabaseUserClient,
  deleteRecordInSupabase,
  ensureLocalUserFromSupabase,
  getSupabaseConfig,
  mirrorRecordToSupabase,
  probeSupabaseStatus,
  syncStationsBatchToSupabase,
  updateRecordInSupabase,
  verifySupabaseJwt,
} from './server/supabase.ts';

if (process.env.VOLTPATH_SKIP_INIT !== '1') {
  initializeDatabase();
}

export const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '4mb' }));

// Security headers (preserve iframe embedding without X-Frame-Options)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'geolocation=(self)');
  next();
});

// Lightweight in-memory sliding-window rate limiter
function createRateLimiter(options: { windowMs: number; max: number; keyPrefix: string }) {
  const hits = new Map<string, number[]>();
  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    const ip = (req.ip || req.socket.remoteAddress || 'unknown').replace(/^::ffff:/, '');
    const key = `${options.keyPrefix}:${ip}`;
    const cutoff = now - options.windowMs;
    const recent = (hits.get(key) || []).filter((ts) => ts > cutoff);
    if (recent.length >= options.max) {
      const retrySec = Math.max(1, Math.ceil((recent[0] + options.windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retrySec));
      res.setHeader('X-RateLimit-Limit', String(options.max));
      res.setHeader('X-RateLimit-Remaining', '0');
      res.status(429).json({
        error: 'Too many requests. Please wait a moment and try again.',
        retryAfterSeconds: retrySec,
      });
      return;
    }
    recent.push(now);
    hits.set(key, recent);
    if (hits.size > 5000) {
      for (const [k, list] of hits.entries()) {
        if (list.every((ts) => ts <= cutoff)) hits.delete(k);
      }
    }
    res.setHeader('X-RateLimit-Limit', String(options.max));
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, options.max - recent.length)));
    next();
  };
}

const authRateLimitMax = Math.max(5, Number(process.env.VOLTPATH_AUTH_RATE_LIMIT) || 40);
const authLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: authRateLimitMax,
  keyPrefix: 'auth',
});
const bookingLimiter = createRateLimiter({
  windowMs: 5 * 60 * 1000,
  max: Math.max(10, Number(process.env.VOLTPATH_BOOKING_RATE_LIMIT) || 80),
  keyPrefix: 'booking',
});
const adminWriteLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 120,
  keyPrefix: 'admin',
});

app.use('/api/v1/auth/login', authLimiter);
app.use('/api/v1/auth/register', authLimiter);
app.use('/api/v1/auth/forgot-password', authLimiter);
app.use('/api/v1/auth/reset-password', authLimiter);
app.use('/api/v1/auth/claim-admin', authLimiter);
app.use('/api/v1/bookings', (req, res, next) => {
  if (req.method === 'POST') return bookingLimiter(req, res, next);
  next();
});
app.use('/api/v1/admin', (req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return adminWriteLimiter(req, res, next);
  next();
});

const SESSION_COOKIE_NAME = 'vp_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  if (!header) return {};
  const result: Record<string, string> = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}

function isHttpsRequest(req: Request): boolean {
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  return req.secure || proto === 'https';
}

function setSessionCookie(req: Request, res: Response, rawToken: string) {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
  ];
  if (isHttpsRequest(req)) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(req: Request, res: Response) {
  const parts = [`${SESSION_COOKIE_NAME}=`, 'Path=/', 'HttpOnly', 'Max-Age=0'];
  if (isHttpsRequest(req)) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function verifyCookieCsrf(req: Request): boolean {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method.toUpperCase())) return true;
  if (req.headers['x-requested-with'] === 'XMLHttpRequest') return true;
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim().toLowerCase();
  const origin = String(req.headers.origin || '').trim();
  if (origin && host) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      if (originHost === host) return true;
    } catch {
      return false;
    }
  }
  return false;
}

interface AuthUser {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: 'user' | 'operator' | 'admin';
  email_verified: number;
  notification_prefs: string;
  created_at: string;
}

interface AuthedRequest extends Request {
  user?: AuthUser;
  sessionTokenHash?: string;
  supabaseToken?: string;
  authSource?: 'bearer' | 'cookie';
}

function formatUser(u: AuthUser) {
  let prefs = { bookingReminders: true, availabilityAlerts: true, promotions: false };
  try {
    prefs = JSON.parse(u.notification_prefs || '{}');
  } catch {
    // keep default
  }
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    phone: u.phone || '',
    role: u.role,
    emailVerified: Boolean(u.email_verified),
    notificationPrefs: prefs,
    createdAt: u.created_at,
  };
}

async function resolveBearerUser(
  req: Request
): Promise<{ user: AuthUser; tokenHash?: string; supabaseToken?: string; authSource: 'bearer' | 'cookie' } | null> {
  const authHeader = req.headers.authorization;
  let rawToken = '';
  let authSource: 'bearer' | 'cookie' = 'bearer';

  if (authHeader && authHeader.startsWith('Bearer ')) {
    rawToken = authHeader.slice(7).trim();
    authSource = 'bearer';
  } else {
    const cookies = parseCookies(req);
    if (cookies[SESSION_COOKIE_NAME]) {
      rawToken = cookies[SESSION_COOKIE_NAME];
      authSource = 'cookie';
    }
  }

  if (!rawToken) return null;

  const tokenHash = hashToken(rawToken);
  const now = new Date().toISOString();
  const row = db
    .prepare(
      `SELECT u.id, u.name, u.email, u.phone, u.role, u.email_verified, u.notification_prefs, u.created_at,
              s.supabase_access_token
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ?`
    )
    .get(tokenHash, now) as (AuthUser & { supabase_access_token?: string }) | undefined;

  if (row) {
    const { supabase_access_token, ...userOnly } = row;
    return {
      user: userOnly,
      tokenHash,
      supabaseToken: supabase_access_token || undefined,
      authSource,
    };
  }

  if (authSource === 'bearer') {
    const supa = await verifySupabaseJwt(rawToken);
    if (supa) {
      return {
        user: supa.localUser as AuthUser,
        supabaseToken: rawToken,
        authSource: 'bearer',
      };
    }
  }

  return null;
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  try {
    const auth = await resolveBearerUser(req);
    if (!auth) {
      res.status(401).json({ error: 'Authentication required or session expired.' });
      return;
    }
    if (auth.authSource === 'cookie' && !verifyCookieCsrf(req)) {
      res.status(403).json({ error: 'Cross-site state mutation blocked. Refresh the page and try again.' });
      return;
    }
    req.user = auth.user;
    req.sessionTokenHash = auth.tokenHash;
    req.supabaseToken = auth.supabaseToken;
    req.authSource = auth.authSource;
    next();
  } catch {
    res.status(401).json({ error: 'Authentication verification failed.' });
  }
}

async function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  try {
    const auth = await resolveBearerUser(req);
    if (!auth) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (auth.authSource === 'cookie' && !verifyCookieCsrf(req)) {
      res.status(403).json({ error: 'Cross-site state mutation blocked. Refresh the page and try again.' });
      return;
    }
    if (auth.user.role !== 'admin') {
      res.status(403).json({ error: 'Administrator privileges required.' });
      return;
    }
    req.user = auth.user;
    req.sessionTokenHash = auth.tokenHash;
    req.supabaseToken = auth.supabaseToken;
    req.authSource = auth.authSource;
    next();
  } catch {
    res.status(401).json({ error: 'Administrator authentication failed.' });
  }
}

function createSession(
  userId: string,
  supaTokens?: { accessToken?: string; refreshToken?: string }
): string {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_TTL_MS);
  db.prepare(
    `INSERT INTO sessions (id, token_hash, user_id, supabase_access_token, supabase_refresh_token, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    `ses-${crypto.randomUUID()}`,
    tokenHash,
    userId,
    supaTokens?.accessToken || '',
    supaTokens?.refreshToken || '',
    expires.toISOString(),
    now.toISOString()
  );
  return rawToken;
}

interface StationRow {
  id: string;
  external_id: string;
  source: string;
  name: string;
  operator_id: string | null;
  operator_name: string;
  address: string;
  city: string;
  district: string;
  state: string;
  state_code: string;
  pincode: string;
  lat: number;
  lng: number;
  ownership: string;
  access_type: string;
  operating_hours: string;
  amenities_json: string;
  pricing_text: string;
  pricing_verified: number;
  pricing_per_kwh_inr: number | null;
  contact_phone: string;
  operator_booking_url: string;
  supports_voltpath_booking: number;
  availability_mode: string;
  verification_status: string;
  location_quality: string;
  vehicle_classes_json: string;
  max_power_kw_cached: number;
  connector_types_cached: string;
  has_ac: number;
  has_dc: number;
  is_active: number;
  source_updated_at: string;
  import_date: string;
  last_synced_at: string;
  created_at: string;
  updated_at: string;
}

interface ConnectorRow {
  id: string;
  station_id: string;
  evse_uid: string;
  connector_number: number;
  connector_type: string;
  current_type: 'AC' | 'DC';
  max_power_kw: number;
  status: 'available' | 'occupied' | 'reserved' | 'out_of_service' | 'unknown' | 'stale';
  status_source: string;
  last_updated_at: string;
}

function hydrateStations(rows: StationRow[], userLat?: number, userLng?: number) {
  if (rows.length === 0) return [];
  const stationIds = rows.map((r) => r.id);
  const byStation: Record<string, ConnectorRow[]> = {};

  // Chunk IN (...) clauses safely below SQLite's variable limit
  for (let i = 0; i < stationIds.length; i += 400) {
    const chunk = stationIds.slice(i, i + 400);
    const placeholders = chunk.map(() => '?').join(',');
    const connectors = db
      .prepare(
        `SELECT * FROM evse_connectors WHERE station_id IN (${placeholders}) ORDER BY connector_number ASC`
      )
      .all(...chunk) as unknown as ConnectorRow[];

    for (const c of connectors) {
      if (!byStation[c.station_id]) byStation[c.station_id] = [];
      byStation[c.station_id].push(c);
    }
  }

  return rows.map((s) => {
    const stConnectors = byStation[s.id] ?? [];
    let amenities: string[] = [];
    try {
      amenities = JSON.parse(s.amenities_json || '[]');
    } catch {
      amenities = [];
    }

    let vehicleClasses: string[] = [];
    try {
      vehicleClasses = JSON.parse(s.vehicle_classes_json || '[]');
    } catch {
      vehicleClasses = [];
    }

    const maxPowerKw =
      stConnectors.length > 0
        ? Math.max(...stConnectors.map((c) => c.max_power_kw))
        : s.max_power_kw_cached || 0;

    const hasLiveOrSlotStatus = s.availability_mode !== 'unavailable';
    const availableCount = hasLiveOrSlotStatus
      ? stConnectors.filter((c) => c.status === 'available').length
      : null;

    const distanceKm =
      typeof userLat === 'number' && typeof userLng === 'number'
        ? Number(haversineKm(userLat, userLng, s.lat, s.lng).toFixed(1))
        : null;

    return {
      id: s.id,
      external_id: s.external_id,
      source: s.source,
      name: s.name,
      operator_id: s.operator_id,
      operator_name: s.operator_name,
      address: s.address,
      city: s.city,
      district: s.district || '',
      state: s.state,
      state_code: s.state_code || '',
      pincode: s.pincode,
      lat: s.lat,
      lng: s.lng,
      ownership: s.ownership || '',
      access_type: s.access_type,
      operating_hours: s.operating_hours,
      amenities,
      vehicle_classes: vehicleClasses,
      pricing_text: s.pricing_verified ? s.pricing_text : '',
      pricing_verified: Boolean(s.pricing_verified),
      pricing_per_kwh_inr: s.pricing_verified ? s.pricing_per_kwh_inr : null,
      contact_phone: s.contact_phone,
      operator_booking_url: s.operator_booking_url,
      supports_voltpath_booking: Boolean(s.supports_voltpath_booking),
      availability_mode: s.availability_mode,
      verification_status: s.verification_status,
      location_quality: s.location_quality || 'ok',
      is_active: Boolean(s.is_active),
      source_updated_at: s.source_updated_at || '',
      import_date: s.import_date || '',
      last_synced_at: s.last_synced_at,
      connectors: stConnectors,
      max_power_kw: maxPowerKw,
      available_connectors_count: availableCount,
      total_connectors_count: stConnectors.length,
      distance_km: distanceKm,
    };
  });
}

// ============================================================================
// PUBLIC & HEALTH ROUTES
// ============================================================================

app.get('/api/v1/health', (_req, res) => {
  res.json({ status: 'ok', service: 'voltpath-api', timestamp: new Date().toISOString() });
});

app.get('/api/v1/public-config', async (_req, res) => {
  const mapsApiKey =
    process.env.VITE_GOOGLE_MAPS_API_KEY || process.env.GOOGLE_MAPS_API_KEY || '';
  const hasCachedBee = fs.existsSync(
    path.resolve(process.cwd(), '.data_cache', 'bee_oct2025_stations.json')
  );
  const supaCfg = getSupabaseConfig();
  const supaProbe = await probeSupabaseStatus();
  res.json({
    mapsApiKey,
    mapsApiKeyConfigured: Boolean(mapsApiKey),
    paymentEnvironment: 'test_sandbox',
    indiaBounds: INDIA_BOUNDS,
    supabaseUrl: supaCfg.url,
    supabaseAnonKey: supaCfg.anonKey,
    supabaseProjectId: supaCfg.projectId,
    supabaseAuthConfigured: supaCfg.authConfigured,
    providers: {
      googlePlaces: Boolean(mapsApiKey),
      openChargeMap: Boolean(process.env.OPEN_CHARGE_MAP_API_KEY),
      supabase: supaProbe.authReachable,
      supabaseAuth: supaProbe.authReachable,
      supabaseSchemaReady: supaProbe.schemaReady,
      beeDatasetCached: hasCachedBee,
      ocpiPartner: Boolean(process.env.OCPI_PARTNER_BASE_URL && process.env.OCPI_PARTNER_TOKEN),
    },
  });
});

app.get('/api/v1/supabase/status', async (_req, res) => {
  const probe = await probeSupabaseStatus(true);
  res.json(probe);
});

app.get('/api/v1/public/network-summary', (_req, res) => {
  const activeStations = (
    db
      .prepare(`SELECT COUNT(*) as c FROM stations WHERE is_active = 1 AND location_quality = 'ok'`)
      .get() as { c: number }
  ).c;
  const totalImported = (
    db.prepare(`SELECT COUNT(*) as c FROM stations WHERE is_active = 1`).get() as { c: number }
  ).c;
  const suspectCoords = (
    db
      .prepare(`SELECT COUNT(*) as c FROM stations WHERE is_active = 1 AND location_quality != 'ok'`)
      .get() as { c: number }
  ).c;
  const verifiedStations = (
    db
      .prepare(
        `SELECT COUNT(*) as c FROM stations WHERE is_active = 1 AND location_quality = 'ok' AND verification_status = 'verified'`
      )
      .get() as { c: number }
  ).c;
  const bookableStations = (
    db
      .prepare(
        `SELECT COUNT(*) as c FROM stations WHERE is_active = 1 AND location_quality = 'ok' AND supports_voltpath_booking = 1`
      )
      .get() as { c: number }
  ).c;
  const statesCount = (
    db
      .prepare(
        `SELECT COUNT(DISTINCT sb.code) as c
         FROM state_boundaries sb
         WHERE EXISTS (
           SELECT 1 FROM stations s WHERE s.is_active = 1 AND s.location_quality = 'ok' AND s.state = sb.name
         )`
      )
      .get() as { c: number }
  ).c;
  const lastUpdatedRow = db
    .prepare(`SELECT MAX(updated_at) as latest FROM stations`)
    .get() as { latest: string | null };

  res.json({
    activeStations,
    totalImported,
    suspectCoords,
    verifiedStations,
    bookableStations,
    statesCovered: statesCount,
    totalStatesAndUts: 36,
    lastUpdatedAt: lastUpdatedRow?.latest || new Date().toISOString(),
    sourceNote: 'BEE Oct 2025 National Public Charging Index & VoltPath Partner Network',
  });
});

// ============================================================================
// AUTHENTICATION ROUTES
// ============================================================================

app.post('/api/v1/auth/register', async (req, res) => {
  const { name, email, phone, password } = req.body ?? {};
  if (
    typeof name !== 'string' ||
    name.trim().length < 2 ||
    typeof email !== 'string' ||
    !email.includes('@') ||
    typeof password !== 'string' ||
    password.length < 8
  ) {
    res.status(422).json({
      error: 'Please provide a valid name, email address, and password (minimum 8 characters).',
    });
    return;
  }

  const normalizedEmail = email.trim().toLowerCase();
  const cleanName = name.trim();
  const cleanPhone = typeof phone === 'string' ? phone.trim() : '';

  const supa = createSupabasePublicClient();
  if (supa) {
    try {
      const { data, error } = await supa.auth.signUp({
        email: normalizedEmail,
        password,
        options: {
          data: {
            name: cleanName,
            phone: cleanPhone,
            notificationPrefs: { bookingReminders: true, availabilityAlerts: true, promotions: false },
          },
        },
      });
      if (error) {
        const status = error.message.toLowerCase().includes('already') ? 409 : 400;
        res.status(status).json({ error: error.message });
        return;
      }
      if (data.user) {
        const syncedUser = ensureLocalUserFromSupabase(data.user);
        if (data.session?.access_token) {
          const cookieSessionToken = createSession(syncedUser.id, {
            accessToken: data.session.access_token,
            refreshToken: data.session.refresh_token,
          });
          setSessionCookie(req, res, cookieSessionToken);
          void mirrorRecordToSupabase(
            'profiles',
            {
              id: syncedUser.id,
              name: syncedUser.name,
              email: syncedUser.email,
              phone: syncedUser.phone,
              role: syncedUser.role,
            },
            { userToken: data.session.access_token, onConflict: 'id' }
          );
          res.status(201).json({
            token: data.session.access_token,
            user: formatUser(syncedUser),
          });
          return;
        }
        res.status(201).json({
          token: '',
          user: formatUser(syncedUser),
          requiresEmailVerification: true,
          message:
            'Account created in Supabase Auth. Please check your email inbox and click the verification link before signing in.',
        });
        return;
      }
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Unable to register with Supabase Auth.',
      });
      return;
    }
  }

  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail);
  if (existing) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const id = `usr-${crypto.randomUUID()}`;
  const now = new Date().toISOString();
  const passwordHash = hashPassword(password);

  db.prepare(
    `INSERT INTO users (id, name, email, phone, password_hash, role, email_verified, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'user', 0, ?, ?)`
  ).run(id, cleanName, normalizedEmail, cleanPhone, passwordHash, now, now);

  const token = createSession(id);
  setSessionCookie(req, res, token);
  const created = db
    .prepare(
      'SELECT id, name, email, phone, role, email_verified, notification_prefs, created_at FROM users WHERE id = ?'
    )
    .get(id) as unknown as AuthUser;

  res.status(201).json({ token, user: formatUser(created) });
});

app.post('/api/v1/auth/login', async (req, res) => {
  const { email, password } = req.body ?? {};
  if (typeof email !== 'string' || typeof password !== 'string' || !email || !password) {
    res.status(422).json({ error: 'Email and password are required.' });
    return;
  }

  const normalizedEmail = email.trim().toLowerCase();
  const supa = createSupabasePublicClient();

  if (supa) {
    try {
      const { data, error } = await supa.auth.signInWithPassword({
        email: normalizedEmail,
        password,
      });
      if (data.session?.access_token && data.user) {
        const syncedUser = ensureLocalUserFromSupabase(data.user);
        const cookieSessionToken = createSession(syncedUser.id, {
          accessToken: data.session.access_token,
          refreshToken: data.session.refresh_token,
        });
        setSessionCookie(req, res, cookieSessionToken);
        void mirrorRecordToSupabase(
          'profiles',
          {
            id: syncedUser.id,
            name: syncedUser.name,
            email: syncedUser.email,
            phone: syncedUser.phone,
            role: syncedUser.role,
          },
          { userToken: data.session.access_token, onConflict: 'id' }
        );
        res.json({ token: data.session.access_token, user: formatUser(syncedUser) });
        return;
      }
      if (error && error.message.toLowerCase().includes('email not confirmed')) {
        res.status(403).json({
          error: 'Email address not confirmed yet. Please verify using the Supabase email link.',
        });
        return;
      }
    } catch {
      // Allow local fallback check for local admin / legacy accounts
    }
  }

  const userRow = db
    .prepare(
      'SELECT id, name, email, phone, password_hash, role, email_verified, notification_prefs, created_at FROM users WHERE email = ?'
    )
    .get(normalizedEmail) as (AuthUser & { password_hash: string }) | undefined;

  if (
    !userRow ||
    userRow.password_hash === 'supabase_managed' ||
    !verifyPassword(password, userRow.password_hash)
  ) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  const token = createSession(userRow.id);
  setSessionCookie(req, res, token);
  res.json({ token, user: formatUser(userRow) });
});

app.get('/api/v1/auth/session', async (req, res) => {
  const auth = await resolveBearerUser(req);
  if (!auth) {
    res.json({ authenticated: false, user: null });
    return;
  }
  res.json({
    authenticated: true,
    user: formatUser(auth.user),
    token: auth.supabaseToken || undefined,
  });
});

app.post('/api/v1/auth/logout', async (req: AuthedRequest, res) => {
  const auth = await resolveBearerUser(req);
  if (auth && auth.authSource === 'cookie' && !verifyCookieCsrf(req)) {
    res.status(403).json({ error: 'Cross-site logout request blocked.' });
    return;
  }
  if (auth?.tokenHash) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(auth.tokenHash);
  }
  if (auth?.supabaseToken) {
    const supa = createSupabaseUserClient(auth.supabaseToken);
    try {
      await supa?.auth.signOut();
    } catch {
      // ignore remote signOut failure
    }
  }
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

app.get('/api/v1/auth/me', requireAuth, (req: AuthedRequest, res) => {
  res.json({ user: formatUser(req.user!) });
});

app.patch('/api/v1/auth/me', requireAuth, async (req: AuthedRequest, res) => {
  const { name, phone, notificationPrefs } = req.body ?? {};
  const updates: string[] = [];
  const params: (string | number)[] = [];
  const metaUpdates: Record<string, unknown> = {};

  if (typeof name === 'string' && name.trim().length >= 2) {
    updates.push('name = ?');
    params.push(name.trim());
    metaUpdates.name = name.trim();
  }
  if (typeof phone === 'string') {
    updates.push('phone = ?');
    params.push(phone.trim());
    metaUpdates.phone = phone.trim();
  }
  if (notificationPrefs && typeof notificationPrefs === 'object') {
    const cleanPrefs = {
      bookingReminders: Boolean(notificationPrefs.bookingReminders),
      availabilityAlerts: Boolean(notificationPrefs.availabilityAlerts),
      promotions: Boolean(notificationPrefs.promotions),
    };
    updates.push('notification_prefs = ?');
    params.push(JSON.stringify(cleanPrefs));
    metaUpdates.notificationPrefs = cleanPrefs;
  }

  if (updates.length === 0) {
    res.status(422).json({ error: 'No valid profile fields provided.' });
    return;
  }

  if (req.supabaseToken) {
    const supa = createSupabaseUserClient(req.supabaseToken);
    if (supa) {
      await supa.auth.updateUser({ data: metaUpdates }).catch(() => undefined);
    }
  }

  updates.push('updated_at = ?');
  params.push(new Date().toISOString());
  params.push(req.user!.id);

  db.prepare(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`).run(...params);
  const updated = db
    .prepare(
      'SELECT id, name, email, phone, role, email_verified, notification_prefs, created_at FROM users WHERE id = ?'
    )
    .get(req.user!.id) as unknown as AuthUser;

  void mirrorRecordToSupabase(
    'profiles',
    {
      id: updated.id,
      name: updated.name,
      email: updated.email,
      phone: updated.phone,
      role: updated.role,
    },
    { userToken: req.supabaseToken, onConflict: 'id' }
  );

  res.json({ user: formatUser(updated) });
});

app.post('/api/v1/auth/change-password', requireAuth, async (req: AuthedRequest, res) => {
  const { currentPassword, newPassword } = req.body ?? {};
  if (
    typeof currentPassword !== 'string' ||
    typeof newPassword !== 'string' ||
    newPassword.length < 8
  ) {
    res.status(422).json({ error: 'Current password and new password (min 8 chars) are required.' });
    return;
  }

  if (req.supabaseToken) {
    const supaPublic = createSupabasePublicClient();
    const supaUser = createSupabaseUserClient(req.supabaseToken);
    if (supaPublic && supaUser) {
      const check = await supaPublic.auth.signInWithPassword({
        email: req.user!.email,
        password: currentPassword,
      });
      if (check.error) {
        res.status(401).json({ error: 'Current password is incorrect.' });
        return;
      }
      const { error } = await supaUser.auth.updateUser({ password: newPassword });
      if (error) {
        res.status(400).json({ error: error.message });
        return;
      }
      res.json({ ok: true, message: 'Password updated successfully in Supabase Auth.' });
      return;
    }
  }

  const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user!.id) as {
    password_hash: string;
  };
  if (row.password_hash === 'supabase_managed' || !verifyPassword(currentPassword, row.password_hash)) {
    res.status(401).json({ error: 'Current password is incorrect.' });
    return;
  }

  db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(
    hashPassword(newPassword),
    new Date().toISOString(),
    req.user!.id
  );
  res.json({ ok: true, message: 'Password updated successfully.' });
});

app.post('/api/v1/auth/forgot-password', async (req, res) => {
  const { email } = req.body ?? {};
  if (typeof email !== 'string' || !email.includes('@')) {
    res.status(422).json({ error: 'Please enter a valid email address.' });
    return;
  }
  const normalized = email.trim().toLowerCase();

  const supa = createSupabasePublicClient();
  if (supa) {
    const appBase = (process.env.APP_URL || '').replace(/\/$/, '');
    const { error } = await supa.auth.resetPasswordForEmail(
      normalized,
      appBase ? { redirectTo: `${appBase}/auth/reset-password` } : undefined
    );
    if (!error) {
      res.json({
        ok: true,
        emailDeliveryConfigured: true,
        message: 'If an account matches that email, Supabase Auth has sent a password reset link.',
      });
      return;
    }
  }

  const user = db.prepare('SELECT id FROM users WHERE email = ?').get(normalized) as
    | { id: string }
    | undefined;

  if (user) {
    const rawReset = crypto.randomBytes(24).toString('hex');
    const resetHash = hashToken(rawReset);
    const now = new Date();
    const expires = new Date(now.getTime() + 60 * 60 * 1000);
    db.prepare(
      `INSERT INTO password_resets (id, user_id, token_hash, expires_at, used, created_at) VALUES (?, ?, ?, ?, 0, ?)`
    ).run(`rst-${crypto.randomUUID()}`, user.id, resetHash, expires.toISOString(), now.toISOString());
  }

  const emailConfigured = Boolean(process.env.SMTP_HOST);
  res.json({
    ok: true,
    emailDeliveryConfigured: emailConfigured,
    message: emailConfigured
      ? 'If an account matches that email, a password reset link has been dispatched.'
      : 'Password reset request logged on the server, but outbound SMTP email delivery is not configured in this environment. Contact your platform administrator to complete a reset.',
  });
});

app.post('/api/v1/auth/reset-password', async (req, res) => {
  const { token, newPassword } = req.body ?? {};
  if (typeof token !== 'string' || !token.trim() || typeof newPassword !== 'string' || newPassword.length < 8) {
    res.status(422).json({ error: 'Valid reset token and password (minimum 8 characters) are required.' });
    return;
  }

  const trimmedToken = token.trim();
  if (trimmedToken.includes('.') || trimmedToken.startsWith('pkce_') || trimmedToken.startsWith('token_hash:')) {
    const supaPublic = createSupabasePublicClient();
    if (supaPublic) {
      try {
        if (trimmedToken.startsWith('token_hash:')) {
          const rawHash = trimmedToken.slice('token_hash:'.length);
          const verified = await supaPublic.auth.verifyOtp({
            token_hash: rawHash,
            type: 'recovery',
          });
          if (verified.error || !verified.data.session?.access_token) {
            res.status(400).json({ error: verified.error?.message || 'Recovery token is invalid or expired.' });
            return;
          }
          const supaUser = createSupabaseUserClient(verified.data.session.access_token);
          const updated = await supaUser?.auth.updateUser({ password: newPassword });
          if (updated?.error) {
            res.status(400).json({ error: updated.error.message });
            return;
          }
          res.json({ ok: true, message: 'Password updated in Supabase Auth. You may now sign in.' });
          return;
        }

        const supaUser = createSupabaseUserClient(trimmedToken);
        if (supaUser) {
          const { error } = await supaUser.auth.updateUser({ password: newPassword });
          if (error) {
            res.status(400).json({ error: error.message || 'Recovery link is invalid or expired.' });
            return;
          }
          res.json({ ok: true, message: 'Password updated in Supabase Auth. You may now sign in.' });
          return;
        }
      } catch (err) {
        res.status(502).json({
          error: err instanceof Error ? err.message : 'Unable to update password via Supabase Auth.',
        });
        return;
      }
    }
  }

  const tokenHash = hashToken(trimmedToken);
  const now = new Date().toISOString();
  const resetRow = db
    .prepare(
      `SELECT id, user_id FROM password_resets WHERE token_hash = ? AND used = 0 AND expires_at > ?`
    )
    .get(tokenHash, now) as { id: string; user_id: string } | undefined;

  if (!resetRow) {
    res.status(400).json({ error: 'Reset token is invalid or has expired.' });
    return;
  }

  db.exec('BEGIN');
  try {
    db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(
      hashPassword(newPassword),
      now,
      resetRow.user_id
    );
    db.prepare('UPDATE password_resets SET used = 1 WHERE id = ?').run(resetRow.id);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  res.json({ ok: true, message: 'Password has been reset. You may now sign in.' });
});

app.get('/api/v1/auth/admin-status', (_req, res) => {
  const adminCount = (
    db.prepare(`SELECT COUNT(*) as c FROM users WHERE role = 'admin'`).get() as { c: number }
  ).c;
  const envConfigured = Boolean(process.env.VOLTPATH_ADMIN_PASSCODE);
  res.json({
    hasAdminAccount: adminCount > 0,
    envPasscodeConfigured: envConfigured,
    canClaimInitialAdmin: adminCount === 0 && !envConfigured,
  });
});

app.post('/api/v1/auth/claim-admin', (req, res) => {
  const { name, email, password, passcode } = req.body ?? {};
  const envPasscode = process.env.VOLTPATH_ADMIN_PASSCODE || '';

  if (envPasscode) {
    if (typeof passcode !== 'string' || passcode !== envPasscode) {
      res.status(403).json({ error: 'Invalid administrator bootstrap passcode.' });
      return;
    }
  } else {
    const adminCount = (
      db.prepare(`SELECT COUNT(*) as c FROM users WHERE role = 'admin'`).get() as { c: number }
    ).c;
    if (adminCount > 0) {
      res.status(403).json({ error: 'Initial administrator account has already been claimed.' });
      return;
    }
  }

  if (
    typeof name !== 'string' ||
    name.trim().length < 2 ||
    typeof email !== 'string' ||
    !email.includes('@') ||
    typeof password !== 'string' ||
    password.length < 8
  ) {
    res.status(422).json({ error: 'Name, valid email, and password (min 8 chars) are required.' });
    return;
  }

  const normalizedEmail = email.trim().toLowerCase();
  const now = new Date().toISOString();
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail) as
    | { id: string }
    | undefined;

  let userId: string;
  if (existing) {
    userId = existing.id;
    db.prepare(`UPDATE users SET role = 'admin', password_hash = ?, updated_at = ? WHERE id = ?`).run(
      hashPassword(password),
      now,
      userId
    );
  } else {
    userId = `adm-${crypto.randomUUID()}`;
    db.prepare(
      `INSERT INTO users (id, name, email, phone, password_hash, role, email_verified, created_at, updated_at)
       VALUES (?, ?, ?, '', ?, 'admin', 1, ?, ?)`
    ).run(userId, name.trim(), normalizedEmail, hashPassword(password), now, now);
  }

  const token = createSession(userId);
  setSessionCookie(req, res, token);
  const adminUser = db
    .prepare(
      'SELECT id, name, email, phone, role, email_verified, notification_prefs, created_at FROM users WHERE id = ?'
    )
    .get(userId) as unknown as AuthUser;

  res.status(201).json({ token, user: formatUser(adminUser) });
});

// ============================================================================
// STATION DISCOVERY & AVAILABILITY ROUTES
// ============================================================================

function buildStationWhereClause(
  query: Record<string, unknown>,
  options: { includeBounds?: boolean } = { includeBounds: true }
) {
  const conditions: string[] = ['s.is_active = 1', "s.location_quality = 'ok'"];
  const params: (string | number)[] = [];

  if (query.includeUnverified !== 'true' && query.verificationStatus !== 'all') {
    if (
      typeof query.verificationStatus === 'string' &&
      ['verified', 'unverified'].includes(query.verificationStatus)
    ) {
      conditions.push('s.verification_status = ?');
      params.push(query.verificationStatus);
    } else {
      conditions.push("s.verification_status = 'verified'");
    }
  }

  if (typeof query.q === 'string' && query.q.trim()) {
    const like = `%${query.q.trim().toLowerCase()}%`;
    conditions.push(
      `(LOWER(s.name) LIKE ? OR LOWER(s.city) LIKE ? OR LOWER(s.district) LIKE ? OR LOWER(s.state) LIKE ? OR LOWER(s.address) LIKE ? OR LOWER(s.operator_name) LIKE ? OR s.pincode LIKE ?)`
    );
    params.push(like, like, like, like, like, like, like);
  }

  if (typeof query.city === 'string' && query.city.trim()) {
    conditions.push('LOWER(s.city) = ?');
    params.push(query.city.trim().toLowerCase());
  }

  if (typeof query.district === 'string' && query.district.trim()) {
    conditions.push('LOWER(s.district) = ?');
    params.push(query.district.trim().toLowerCase());
  }

  if (typeof query.state === 'string' && query.state.trim()) {
    const normalized = normalizeIndianRegion(query.state.trim());
    conditions.push('LOWER(s.state) = ?');
    params.push((normalized?.name || query.state.trim()).toLowerCase());
  }

  if (typeof query.operator === 'string' && query.operator.trim()) {
    conditions.push('LOWER(s.operator_name) = ?');
    params.push(query.operator.trim().toLowerCase());
  }

  if (typeof query.source === 'string' && query.source.trim()) {
    conditions.push('s.source = ?');
    params.push(query.source.trim());
  }

  if (
    typeof query.accessType === 'string' &&
    ['public', 'semi_public', 'private'].includes(query.accessType)
  ) {
    conditions.push('s.access_type = ?');
    params.push(query.accessType);
  }

  if (query.bookableOnly === 'true' || query.bookableOnly === true) {
    conditions.push('s.supports_voltpath_booking = 1');
  }

  if (typeof query.vehicleClass === 'string' && query.vehicleClass.trim()) {
    const vc = query.vehicleClass.trim().toLowerCase();
    conditions.push('LOWER(s.vehicle_classes_json) LIKE ?');
    params.push(`%"${vc}"%`);
  }

  if (options.includeBounds !== false) {
    if (
      query.north !== undefined &&
      query.south !== undefined &&
      query.east !== undefined &&
      query.west !== undefined &&
      query.north !== '' &&
      query.south !== '' &&
      query.east !== '' &&
      query.west !== ''
    ) {
      const north = Number(query.north);
      const south = Number(query.south);
      const east = Number(query.east);
      const west = Number(query.west);
      if (
        Number.isFinite(north) &&
        Number.isFinite(south) &&
        Number.isFinite(east) &&
        Number.isFinite(west)
      ) {
        conditions.push('s.lat <= ? AND s.lat >= ? AND s.lng <= ? AND s.lng >= ?');
        params.push(north, south, east, west);
      }
    }
  }

  // Bounding-box pre-filter when radiusKm + lat/lng is provided
  const userLat = query.lat !== undefined && query.lat !== '' ? Number(query.lat) : undefined;
  const userLng = query.lng !== undefined && query.lng !== '' ? Number(query.lng) : undefined;
  const radiusKm =
    query.radiusKm !== undefined && query.radiusKm !== '' ? Number(query.radiusKm) : undefined;
  if (
    typeof userLat === 'number' &&
    Number.isFinite(userLat) &&
    typeof userLng === 'number' &&
    Number.isFinite(userLng) &&
    typeof radiusKm === 'number' &&
    Number.isFinite(radiusKm) &&
    radiusKm > 0
  ) {
    const dLat = radiusKm / 111.0;
    const dLng = radiusKm / (111.0 * Math.max(0.2, Math.cos((userLat * Math.PI) / 180)));
    conditions.push('s.lat BETWEEN ? AND ? AND s.lng BETWEEN ? AND ?');
    params.push(userLat - dLat, userLat + dLat, userLng - dLng, userLng + dLng);
  }

  if (typeof query.connectorType === 'string' && query.connectorType.trim()) {
    const ct = query.connectorType.trim().toLowerCase();
    conditions.push(`(',' || LOWER(s.connector_types_cached) || ',') LIKE ?`);
    params.push(`%,${ct},%`);
  }

  if (
    typeof query.currentType === 'string' &&
    ['AC', 'DC'].includes(query.currentType.toUpperCase())
  ) {
    if (query.currentType.toUpperCase() === 'DC') {
      conditions.push('s.has_dc = 1');
    } else {
      conditions.push('s.has_ac = 1');
    }
  }

  if (query.minPowerKw !== undefined && query.minPowerKw !== '') {
    const minKw = Number(query.minPowerKw);
    if (!Number.isNaN(minKw) && minKw > 0) {
      conditions.push('s.max_power_kw_cached >= ?');
      params.push(minKw);
    }
  }

  if (query.availableNow === 'true' || query.availableNow === true) {
    conditions.push(`s.availability_mode != 'unavailable'`);
    conditions.push(
      `EXISTS (SELECT 1 FROM evse_connectors c WHERE c.station_id = s.id AND c.status = 'available')`
    );
  }

  if (typeof query.amenity === 'string' && query.amenity.trim()) {
    conditions.push('LOWER(s.amenities_json) LIKE ?');
    params.push(`%${query.amenity.trim().toLowerCase()}%`);
  }

  return {
    whereSql: conditions.join(' AND '),
    params,
    userLat: typeof userLat === 'number' && Number.isFinite(userLat) ? userLat : undefined,
    userLng: typeof userLng === 'number' && Number.isFinite(userLng) ? userLng : undefined,
    radiusKm: typeof radiusKm === 'number' && Number.isFinite(radiusKm) ? radiusKm : undefined,
  };
}

function queryStationsPaginated(
  query: Record<string, unknown>,
  options: { page?: number; limit?: number } = {}
) {
  const built = buildStationWhereClause(query, { includeBounds: true });
  const totalRow = db
    .prepare(`SELECT COUNT(*) as c FROM stations s WHERE ${built.whereSql}`)
    .get(...built.params) as { c: number };

  const page = Math.max(1, options.page ?? (Number(query.page) || 1));
  const limit = Math.min(200, Math.max(1, options.limit ?? (Number(query.limit) || 30)));
  const offset = (page - 1) * limit;

  let orderBy = 's.supports_voltpath_booking DESC, s.max_power_kw_cached DESC, s.name ASC';
  if (query.sort === 'power') {
    orderBy = 's.max_power_kw_cached DESC, s.supports_voltpath_booking DESC, s.name ASC';
  } else if (built.userLat !== undefined && built.userLng !== undefined) {
    // Approximate squared distance in SQL for fast indexed sorting
    const cosLat = Math.cos((built.userLat * Math.PI) / 180);
    const latSq = `((s.lat - ${built.userLat}) * (s.lat - ${built.userLat}))`;
    const lngSq = `(((s.lng - ${built.userLng}) * ${cosLat}) * ((s.lng - ${built.userLng}) * ${cosLat}))`;
    orderBy = `(${latSq} + ${lngSq}) ASC`;
  }

  // If radiusKm is active, fetch candidates inside bbox and filter strictly by Haversine
  if (
    built.userLat !== undefined &&
    built.userLng !== undefined &&
    built.radiusKm !== undefined &&
    built.radiusKm > 0
  ) {
    const candidates = db
      .prepare(`SELECT s.* FROM stations s WHERE ${built.whereSql} ORDER BY ${orderBy} LIMIT 1000`)
      .all(...built.params) as unknown as StationRow[];
    const hydratedAll = hydrateStations(candidates, built.userLat, built.userLng).filter(
      (st) => st.distance_km !== null && st.distance_km <= built.radiusKm!
    );
    return {
      stations: hydratedAll.slice(offset, offset + limit),
      total: hydratedAll.length,
      page,
      limit,
    };
  }

  const rows = db
    .prepare(
      `SELECT s.* FROM stations s WHERE ${built.whereSql} ORDER BY ${orderBy} LIMIT ? OFFSET ?`
    )
    .all(...built.params, limit, offset) as unknown as StationRow[];

  return {
    stations: hydrateStations(rows, built.userLat, built.userLng),
    total: totalRow.c,
    page,
    limit,
  };
}

function getGridCellDeg(zoom: number): { cellDeg: number; expansionZoom: number } {
  if (zoom <= 4) return { cellDeg: 3.5, expansionZoom: 6 };
  if (zoom === 5) return { cellDeg: 2.2, expansionZoom: 7 };
  if (zoom === 6) return { cellDeg: 1.2, expansionZoom: 8 };
  if (zoom === 7) return { cellDeg: 0.6, expansionZoom: 9 };
  if (zoom === 8) return { cellDeg: 0.3, expansionZoom: 10 };
  if (zoom === 9) return { cellDeg: 0.14, expansionZoom: 11 };
  return { cellDeg: 0.07, expansionZoom: 12 };
}

app.get('/api/v1/stations', (req, res) => {
  const result = queryStationsPaginated(req.query as Record<string, unknown>, {
    page: Math.max(1, Number(req.query.page) || 1),
    limit: Math.min(100, Math.max(1, Number(req.query.limit) || 50)),
  });
  res.json(result);
});

app.get('/api/v1/stations/viewport', async (req, res) => {
  const query = req.query as Record<string, unknown>;
  const zoom = Math.max(1, Math.min(20, Math.round(Number(query.zoom) || 5)));
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(60, Math.max(1, Number(query.limit) || 30));

  // Paginated list for sidebar synchronization (never sends 29k rows over the wire)
  const listResult = queryStationsPaginated(query, { page, limit });

  // Determine map rendering strategy based on zoom + viewport match count
  const built = buildStationWhereClause(query, { includeBounds: true });
  const totalInViewport = listResult.total;

  let mapStations: ReturnType<typeof hydrateStations> = [];
  let serverClusters: Array<{
    id: string;
    lat: number;
    lng: number;
    count: number;
    bookableCount: number;
    expansionZoom: number;
  }> = [];

  if (zoom <= 10 && totalInViewport > 250) {
    const { cellDeg, expansionZoom } = getGridCellDeg(zoom);
    const clusterRows = db
      .prepare(
        `SELECT
           CAST(FLOOR(s.lat / ?) AS INTEGER) as gx,
           CAST(FLOOR(s.lng / ?) AS INTEGER) as gy,
           AVG(s.lat) as lat,
           AVG(s.lng) as lng,
           COUNT(*) as count,
           SUM(s.supports_voltpath_booking) as bookable_count
         FROM stations s
         WHERE ${built.whereSql}
         GROUP BY gx, gy`
      )
      .all(cellDeg, cellDeg, ...built.params) as Array<{
      gx: number;
      gy: number;
      lat: number;
      lng: number;
      count: number;
      bookable_count: number;
    }>;

    serverClusters = clusterRows.map((c) => ({
      id: `cl-${zoom}-${c.gx}-${c.gy}`,
      lat: Number(c.lat.toFixed(5)),
      lng: Number(c.lng.toFixed(5)),
      count: c.count,
      bookableCount: c.bookable_count || 0,
      expansionZoom,
    }));
  } else {
    // At regional/city zoom or sparse filter match, load up to 450 individual pins
    const pinRows = db
      .prepare(
        `SELECT s.* FROM stations s
         WHERE ${built.whereSql}
         ORDER BY s.supports_voltpath_booking DESC, s.max_power_kw_cached DESC, s.id ASC
         LIMIT 450`
      )
      .all(...built.params) as unknown as StationRow[];
    mapStations = hydrateStations(pinRows, built.userLat, built.userLng);
  }

  // Compute suggested bounding box when user explicitly filters by state/district/city/search
  let suggestedBounds: {
    north: number;
    south: number;
    east: number;
    west: number;
  } | null = null;
  const hasExplicitLocationFilter =
    Boolean(typeof query.state === 'string' && query.state.trim()) ||
    Boolean(typeof query.district === 'string' && query.district.trim()) ||
    Boolean(typeof query.city === 'string' && query.city.trim()) ||
    Boolean(typeof query.q === 'string' && query.q.trim().length >= 3);

  if (hasExplicitLocationFilter && query.fitToQuery === 'true') {
    const builtUnbounded = buildStationWhereClause(query, { includeBounds: false });
    const boundsRow = db
      .prepare(
        `SELECT MIN(s.lat) as south, MAX(s.lat) as north, MIN(s.lng) as west, MAX(s.lng) as east, COUNT(*) as c
         FROM stations s WHERE ${builtUnbounded.whereSql}`
      )
      .get(...builtUnbounded.params) as {
      south: number | null;
      north: number | null;
      west: number | null;
      east: number | null;
      c: number;
    };

    if (
      boundsRow &&
      boundsRow.c > 0 &&
      boundsRow.north !== null &&
      boundsRow.south !== null &&
      boundsRow.east !== null &&
      boundsRow.west !== null
    ) {
      const padLat = Math.max(0.04, (boundsRow.north - boundsRow.south) * 0.08);
      const padLng = Math.max(0.04, (boundsRow.east - boundsRow.west) * 0.08);
      suggestedBounds = {
        north: Math.min(INDIA_BOUNDS.north, boundsRow.north + padLat),
        south: Math.max(INDIA_BOUNDS.south, boundsRow.south - padLat),
        east: Math.min(INDIA_BOUNDS.east, boundsRow.east + padLng),
        west: Math.max(INDIA_BOUNDS.west, boundsRow.west - padLng),
      };
    } else if (typeof query.state === 'string' && query.state.trim()) {
      const region = normalizeIndianRegion(query.state.trim());
      if (region) {
        suggestedBounds = {
          north: region.north,
          south: region.south,
          east: region.east,
          west: region.west,
        };
      }
    }
  }

  let googlePlacesStations: unknown[] = [];
  let googlePlacesError: string | undefined;
  let googlePlacesQuotaExceeded = false;

  if (req.query.includeGooglePlaces === 'true') {
    const north = Number(req.query.north);
    const south = Number(req.query.south);
    const east = Number(req.query.east);
    const west = Number(req.query.west);
    if (!Number.isNaN(north) && !Number.isNaN(south) && !Number.isNaN(east) && !Number.isNaN(west)) {
      const centerLat = (north + south) / 2;
      const centerLng = (east + west) / 2;
      const radiusMeters = Math.min(
        Math.max(Math.round((haversineKm(south, west, north, east) * 1000) / 2), 3000),
        30000
      );
      const gp = await searchGooglePlacesEvStations({
        lat: centerLat,
        lng: centerLng,
        radiusMeters,
      });
      // Deduplicate against visible stations within 80m
      googlePlacesStations = gp.stations.filter(
        (gpSt) =>
          !mapStations.some(
            (localSt) => haversineKm(localSt.lat, localSt.lng, gpSt.lat, gpSt.lng) < 0.08
          )
      );
      googlePlacesError = gp.error;
      googlePlacesQuotaExceeded = Boolean(gp.quotaExceeded);
    }
  }

  res.json({
    stations: listResult.stations,
    mapStations,
    serverClusters,
    suggestedBounds,
    googlePlacesStations,
    googlePlacesError,
    googlePlacesQuotaExceeded,
    total: totalInViewport + googlePlacesStations.length,
    page: listResult.page,
    limit: listResult.limit,
    clustered: serverClusters.length > 0,
  });
});

app.get('/api/v1/stations/nearby', (req, res) => {
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  if (Number.isNaN(lat) || Number.isNaN(lng)) {
    res.status(422).json({ error: 'Valid lat and lng query parameters are required.' });
    return;
  }
  const radiusKm = Math.min(500, Math.max(1, Number(req.query.radiusKm) || 50));
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
  const result = queryStationsPaginated({ ...req.query, lat, lng, radiusKm }, { page: 1, limit });
  res.json({ stations: result.stations, total: result.total });
});

app.get('/api/v1/stations/:id', (req, res) => {
  const row = db
    .prepare('SELECT * FROM stations WHERE id = ? AND is_active = 1')
    .get(req.params.id) as StationRow | undefined;
  if (!row) {
    res.status(404).json({ error: 'Charging station not found.' });
    return;
  }
  const [hydrated] = hydrateStations([row]);
  res.json({ station: hydrated });
});

const STANDARD_SLOTS = [
  { start: '06:00', end: '07:00' },
  { start: '07:00', end: '08:00' },
  { start: '08:00', end: '09:00' },
  { start: '09:00', end: '10:00' },
  { start: '10:00', end: '11:00' },
  { start: '11:00', end: '12:00' },
  { start: '12:00', end: '13:00' },
  { start: '13:00', end: '14:00' },
  { start: '14:00', end: '15:00' },
  { start: '15:00', end: '16:00' },
  { start: '16:00', end: '17:00' },
  { start: '17:00', end: '18:00' },
  { start: '18:00', end: '19:00' },
  { start: '19:00', end: '20:00' },
  { start: '20:00', end: '21:00' },
  { start: '21:00', end: '22:00' },
];

app.get('/api/v1/stations/:id/availability', (req, res) => {
  const row = db
    .prepare('SELECT * FROM stations WHERE id = ? AND is_active = 1')
    .get(req.params.id) as StationRow | undefined;
  if (!row) {
    res.status(404).json({ error: 'Charging station not found.' });
    return;
  }

  const connectors = db
    .prepare('SELECT * FROM evse_connectors WHERE station_id = ? ORDER BY connector_number ASC')
    .all(row.id) as unknown as ConnectorRow[];

  const dateStr =
    typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
      ? req.query.date
      : new Date().toISOString().slice(0, 10);

  let slotsByConnector: Record<
    string,
    Array<{ startTime: string; endTime: string; status: 'available' | 'reserved' | 'unavailable' | 'expired' }>
  > = {};

  if (row.supports_voltpath_booking) {
    const existingBookings = db
      .prepare(
        `SELECT connector_id, start_time FROM bookings WHERE station_id = ? AND slot_date = ? AND status IN ('pending', 'confirmed')`
      )
      .all(row.id, dateStr) as Array<{ connector_id: string; start_time: string }>;

    const blockedSlots = db
      .prepare(
        `SELECT connector_id, start_time FROM charging_slots WHERE station_id = ? AND slot_date = ? AND status = 'blocked'`
      )
      .all(row.id, dateStr) as Array<{ connector_id: string; start_time: string }>;

    const bookedMap = new Set(existingBookings.map((b) => `${b.connector_id}:${b.start_time}`));
    const blockedMap = new Set(blockedSlots.map((s) => `${s.connector_id}:${s.start_time}`));
    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);
    const currentHm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

    for (const c of connectors) {
      slotsByConnector[c.id] = STANDARD_SLOTS.map((slot) => {
        if (c.status === 'out_of_service' || blockedMap.has(`${c.id}:${slot.start}`)) {
          return { startTime: slot.start, endTime: slot.end, status: 'unavailable' };
        }
        if (dateStr < todayStr || (dateStr === todayStr && slot.start <= currentHm)) {
          return { startTime: slot.start, endTime: slot.end, status: 'expired' };
        }
        if (bookedMap.has(`${c.id}:${slot.start}`)) {
          return { startTime: slot.start, endTime: slot.end, status: 'reserved' };
        }
        return { startTime: slot.start, endTime: slot.end, status: 'available' };
      });
    }
  }

  res.json({
    stationId: row.id,
    availabilityMode: row.availability_mode,
    supportsVoltpathBooking: Boolean(row.supports_voltpath_booking),
    date: dateStr,
    lastUpdatedAt: row.last_synced_at,
    connectors,
    slotsByConnector,
  });
});

app.get('/api/v1/operators', (_req, res) => {
  const operators = db
    .prepare(
      `SELECT o.*, COUNT(s.id) as station_count
       FROM operators o
       LEFT JOIN stations s ON s.operator_id = o.id AND s.is_active = 1 AND s.location_quality = 'ok'
       GROUP BY o.id
       ORDER BY o.ocpi_supported DESC, station_count DESC, o.name ASC
       LIMIT 100`
    )
    .all();
  res.json({ operators });
});

app.get('/api/v1/connectors', (_req, res) => {
  const types = db
    .prepare(
      `SELECT connector_type, current_type, COUNT(*) as count, MAX(max_power_kw) as max_power_kw
       FROM evse_connectors
       GROUP BY connector_type, current_type
       ORDER BY count DESC`
    )
    .all();
  res.json({ connectorTypes: types });
});

app.get('/api/v1/states', (_req, res) => {
  const states = db
    .prepare(
      `SELECT
         sb.code,
         sb.iso,
         sb.name as state,
         sb.region_type,
         sb.center_lat,
         sb.center_lng,
         sb.north,
         sb.south,
         sb.east,
         sb.west,
         COALESCE(COUNT(CASE WHEN s.location_quality = 'ok' AND s.verification_status = 'verified' THEN 1 END), 0) as station_count,
         COALESCE(COUNT(CASE WHEN s.location_quality = 'ok' AND s.verification_status = 'verified' AND s.has_dc = 1 THEN 1 END), 0) as dc_count,
         COALESCE(SUM(CASE WHEN s.location_quality = 'ok' AND s.verification_status = 'verified' THEN s.supports_voltpath_booking ELSE 0 END), 0) as bookable_count,
         COALESCE(COUNT(CASE WHEN s.location_quality != 'ok' THEN 1 END), 0) as suspect_count
       FROM state_boundaries sb
       LEFT JOIN stations s ON s.state = sb.name AND s.is_active = 1
       GROUP BY sb.code
       ORDER BY sb.name ASC`
    )
    .all();
  res.json({ states });
});

app.get('/api/v1/districts', (req, res) => {
  const rawState = typeof req.query.state === 'string' ? req.query.state.trim() : '';
  if (rawState) {
    const norm = normalizeIndianRegion(rawState);
    const stateName = norm?.name || rawState;
    const districts = db
      .prepare(
        `SELECT * FROM district_boundaries
         WHERE LOWER(state_name) = ?
         ORDER BY station_count DESC, district_name ASC`
      )
      .all(stateName.toLowerCase());
    res.json({ districts });
    return;
  }

  const districts = db
    .prepare(
      `SELECT * FROM district_boundaries
       ORDER BY station_count DESC, district_name ASC
       LIMIT 300`
    )
    .all();
  res.json({ districts });
});

app.get('/api/v1/cities', (req, res) => {
  const rawState = typeof req.query.state === 'string' ? req.query.state.trim() : '';
  const where = ["is_active = 1", "location_quality = 'ok'", "city != ''"];
  const params: string[] = [];
  if (rawState) {
    const norm = normalizeIndianRegion(rawState);
    where.push('LOWER(state) = ?');
    params.push((norm?.name || rawState).toLowerCase());
  }

  const cities = db
    .prepare(
      `SELECT city, state, COUNT(*) as station_count, AVG(lat) as lat, AVG(lng) as lng
       FROM stations
       WHERE ${where.join(' AND ')}
       GROUP BY city, state
       ORDER BY station_count DESC, city ASC
       LIMIT 250`
    )
    .all(...params);
  res.json({ cities });
});

// ============================================================================
// VEHICLES ROUTES (AUTHENTICATED)
// ============================================================================

app.get('/api/v1/vehicles', requireAuth, (req: AuthedRequest, res) => {
  const rows = db
    .prepare('SELECT * FROM vehicles WHERE user_id = ? ORDER BY is_default DESC, created_at DESC')
    .all(req.user!.id) as Array<Record<string, unknown>>;

  const vehicles = rows.map((v) => ({
    ...v,
    compatible_connectors: JSON.parse((v.compatible_connectors_json as string) || '[]'),
    is_default: Boolean(v.is_default),
  }));
  res.json({ vehicles });
});

app.post('/api/v1/vehicles', requireAuth, (req: AuthedRequest, res) => {
  const {
    brand,
    model,
    category,
    registration_number,
    battery_capacity_kwh,
    compatible_connectors,
    max_charging_kw,
    is_default,
  } = req.body ?? {};

  if (typeof brand !== 'string' || !brand.trim() || typeof model !== 'string' || !model.trim()) {
    res.status(422).json({ error: 'Vehicle brand and model are required.' });
    return;
  }

  const connectorsList = Array.isArray(compatible_connectors)
    ? compatible_connectors.filter((c) => typeof c === 'string')
    : [];
  if (connectorsList.length === 0) {
    res.status(422).json({ error: 'Select at least one compatible connector type.' });
    return;
  }

  const id = `veh-${crypto.randomUUID()}`;
  const now = new Date().toISOString();
  const countRow = db.prepare('SELECT COUNT(*) as c FROM vehicles WHERE user_id = ?').get(req.user!.id) as {
    c: number;
  };
  const shouldBeDefault = Boolean(is_default) || countRow.c === 0;

  db.exec('BEGIN');
  try {
    if (shouldBeDefault) {
      db.prepare('UPDATE vehicles SET is_default = 0 WHERE user_id = ?').run(req.user!.id);
    }
    db.prepare(
      `INSERT INTO vehicles (
        id, user_id, brand, model, category, registration_number, battery_capacity_kwh,
        compatible_connectors_json, max_charging_kw, is_default, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      req.user!.id,
      brand.trim(),
      model.trim(),
      typeof category === 'string' && category.trim() ? category.trim() : '4W Car',
      typeof registration_number === 'string' ? registration_number.trim().toUpperCase() : '',
      battery_capacity_kwh ? Number(battery_capacity_kwh) : null,
      JSON.stringify(connectorsList),
      max_charging_kw ? Number(max_charging_kw) : null,
      shouldBeDefault ? 1 : 0,
      now
    );
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const created = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(id) as Record<string, unknown>;
  void mirrorRecordToSupabase(
    'vehicles',
    {
      id,
      user_id: req.user!.id,
      brand: created.brand,
      model: created.model,
      category: created.category,
      registration_number: created.registration_number,
      battery_capacity_kwh: created.battery_capacity_kwh,
      compatible_connectors: connectorsList,
      max_charging_kw: created.max_charging_kw,
      is_default: Boolean(created.is_default),
    },
    { userToken: req.supabaseToken, onConflict: 'id' }
  );
  res.status(201).json({
    vehicle: {
      ...created,
      compatible_connectors: connectorsList,
      is_default: Boolean(created.is_default),
    },
  });
});

app.patch('/api/v1/vehicles/:id', requireAuth, (req: AuthedRequest, res) => {
  const existing = db
    .prepare('SELECT * FROM vehicles WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.user!.id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Vehicle not found.' });
    return;
  }

  const {
    brand,
    model,
    category,
    registration_number,
    battery_capacity_kwh,
    compatible_connectors,
    max_charging_kw,
    is_default,
  } = req.body ?? {};

  db.exec('BEGIN');
  try {
    if (is_default === true) {
      db.prepare('UPDATE vehicles SET is_default = 0 WHERE user_id = ?').run(req.user!.id);
    }

    db.prepare(
      `UPDATE vehicles SET
        brand = ?, model = ?, category = ?, registration_number = ?,
        battery_capacity_kwh = ?, compatible_connectors_json = ?, max_charging_kw = ?, is_default = ?
       WHERE id = ? AND user_id = ?`
    ).run(
      typeof brand === 'string' && brand.trim() ? brand.trim() : (existing.brand as string),
      typeof model === 'string' && model.trim() ? model.trim() : (existing.model as string),
      typeof category === 'string' && category.trim() ? category.trim() : (existing.category as string),
      typeof registration_number === 'string'
        ? registration_number.trim().toUpperCase()
        : (existing.registration_number as string),
      battery_capacity_kwh !== undefined
        ? battery_capacity_kwh
          ? Number(battery_capacity_kwh)
          : null
        : (existing.battery_capacity_kwh as number | null),
      Array.isArray(compatible_connectors)
        ? JSON.stringify(compatible_connectors)
        : (existing.compatible_connectors_json as string),
      max_charging_kw !== undefined
        ? max_charging_kw
          ? Number(max_charging_kw)
          : null
        : (existing.max_charging_kw as number | null),
      is_default !== undefined ? (is_default ? 1 : 0) : (existing.is_default as number),
      req.params.id,
      req.user!.id
    );
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const updated = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(req.params.id) as Record<
    string,
    unknown
  >;
  const compatibleConnectors = JSON.parse((updated.compatible_connectors_json as string) || '[]');
  void mirrorRecordToSupabase(
    'vehicles',
    {
      id: updated.id,
      user_id: req.user!.id,
      brand: updated.brand,
      model: updated.model,
      category: updated.category,
      registration_number: updated.registration_number,
      battery_capacity_kwh: updated.battery_capacity_kwh,
      compatible_connectors: compatibleConnectors,
      max_charging_kw: updated.max_charging_kw,
      is_default: Boolean(updated.is_default),
    },
    { userToken: req.supabaseToken, onConflict: 'id' }
  );
  res.json({
    vehicle: {
      ...updated,
      compatible_connectors: compatibleConnectors,
      is_default: Boolean(updated.is_default),
    },
  });
});

app.delete('/api/v1/vehicles/:id', requireAuth, (req: AuthedRequest, res) => {
  const existing = db
    .prepare('SELECT id, is_default FROM vehicles WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.user!.id) as { id: string; is_default: number } | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Vehicle not found.' });
    return;
  }

  db.prepare('DELETE FROM vehicles WHERE id = ? AND user_id = ?').run(req.params.id, req.user!.id);
  void deleteRecordInSupabase('vehicles', { id: req.params.id, user_id: req.user!.id }, { userToken: req.supabaseToken });
  if (existing.is_default) {
    const nextVeh = db
      .prepare('SELECT id FROM vehicles WHERE user_id = ? ORDER BY created_at DESC LIMIT 1')
      .get(req.user!.id) as { id: string } | undefined;
    if (nextVeh) {
      db.prepare('UPDATE vehicles SET is_default = 1 WHERE id = ?').run(nextVeh.id);
    }
  }
  res.json({ ok: true });
});

// ============================================================================
// FAVOURITES ROUTES (AUTHENTICATED)
// ============================================================================

app.get('/api/v1/favourites', requireAuth, (req: AuthedRequest, res) => {
  const rows = db
    .prepare(
      `SELECT s.* FROM favourites f
       JOIN stations s ON s.id = f.station_id
       WHERE f.user_id = ? AND s.is_active = 1
       ORDER BY f.created_at DESC`
    )
    .all(req.user!.id) as unknown as StationRow[];
  res.json({ favourites: hydrateStations(rows) });
});

app.post('/api/v1/favourites/:stationId', requireAuth, (req: AuthedRequest, res) => {
  const st = db
    .prepare('SELECT id, name FROM stations WHERE id = ? AND is_active = 1')
    .get(req.params.stationId) as { id: string; name: string } | undefined;
  if (!st) {
    res.status(404).json({ error: 'Station not found.' });
    return;
  }
  db.prepare(
    `INSERT OR IGNORE INTO favourites (user_id, station_id, created_at) VALUES (?, ?, ?)`
  ).run(req.user!.id, req.params.stationId, new Date().toISOString());
  void mirrorRecordToSupabase(
    'favourites',
    { user_id: req.user!.id, station_id: req.params.stationId, station_name: st.name },
    { userToken: req.supabaseToken, onConflict: 'user_id,station_id' }
  );
  res.status(201).json({ ok: true });
});

app.delete('/api/v1/favourites/:stationId', requireAuth, (req: AuthedRequest, res) => {
  db.prepare('DELETE FROM favourites WHERE user_id = ? AND station_id = ?').run(
    req.user!.id,
    req.params.stationId
  );
  void deleteRecordInSupabase(
    'favourites',
    { user_id: req.user!.id, station_id: req.params.stationId },
    { userToken: req.supabaseToken }
  );
  res.json({ ok: true });
});

// ============================================================================
// BOOKINGS & TEST SANDBOX PAYMENT ROUTES (AUTHENTICATED)
// ============================================================================

function hydrateBookingRow(row: Record<string, unknown>) {
  return {
    ...row,
    pricing_verified: Boolean(row.pricing_verified),
  };
}

const BOOKING_STATUSES = ['pending', 'confirmed', 'completed', 'cancelled', 'failed', 'expired'];

function getHydratedBookingById(bookingId: string) {
  return db
    .prepare(
      `SELECT b.*,
              s.name as station_name, s.address as station_address, s.city as station_city, s.operator_name,
              c.connector_type, c.current_type, c.max_power_kw, c.evse_uid,
              v.brand as vehicle_brand, v.model as vehicle_model, v.registration_number as vehicle_reg,
              p.status as payment_status, p.environment as payment_environment, p.amount_inr as payment_amount_inr, p.reference_id as payment_reference
       FROM bookings b
       JOIN stations s ON s.id = b.station_id
       JOIN evse_connectors c ON c.id = b.connector_id
       LEFT JOIN vehicles v ON v.id = b.vehicle_id
       LEFT JOIN payments p ON p.booking_id = b.id
       WHERE b.id = ?`
    )
    .get(bookingId) as (Record<string, unknown> & { user_id: string }) | undefined;
}

app.get('/api/v1/bookings', requireAuth, (req: AuthedRequest, res) => {
  const status = typeof req.query.status === 'string' ? req.query.status : '';
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
  const offset = (page - 1) * limit;

  const where = ['b.user_id = ?'];
  const params: (string | number)[] = [req.user!.id];
  if (BOOKING_STATUSES.includes(status)) {
    where.push('b.status = ?');
    params.push(status);
  }

  const countRow = db
    .prepare(`SELECT COUNT(*) as total FROM bookings b WHERE ${where.join(' AND ')}`)
    .get(...params) as { total: number };

  const rows = db
    .prepare(
      `SELECT b.*,
              s.name as station_name, s.address as station_address, s.city as station_city, s.operator_name,
              c.connector_type, c.current_type, c.max_power_kw, c.evse_uid,
              v.brand as vehicle_brand, v.model as vehicle_model, v.registration_number as vehicle_reg,
              p.status as payment_status, p.environment as payment_environment, p.amount_inr as payment_amount_inr, p.reference_id as payment_reference
       FROM bookings b
       JOIN stations s ON s.id = b.station_id
       JOIN evse_connectors c ON c.id = b.connector_id
       LEFT JOIN vehicles v ON v.id = b.vehicle_id
       LEFT JOIN payments p ON p.booking_id = b.id
       WHERE ${where.join(' AND ')}
       ORDER BY b.slot_date DESC, b.start_time DESC, b.created_at DESC
       LIMIT ? OFFSET ?`
    )
    .all(...params, limit, offset) as Array<Record<string, unknown>>;

  res.json({
    bookings: rows.map(hydrateBookingRow),
    total: countRow.total,
    page,
    limit,
  });
});

app.post('/api/v1/bookings', requireAuth, async (req: AuthedRequest, res) => {
  const { stationId, connectorId, vehicleId, slotDate, startTime, idempotencyKey: bodyIdemp } =
    req.body ?? {};
  const headerIdemp =
    typeof req.headers['idempotency-key'] === 'string' ? req.headers['idempotency-key'].trim() : '';
  const idempotencyKey =
    (typeof bodyIdemp === 'string' && bodyIdemp.trim() ? bodyIdemp.trim() : headerIdemp) || null;

  if (
    typeof stationId !== 'string' ||
    typeof connectorId !== 'string' ||
    typeof slotDate !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(slotDate) ||
    typeof startTime !== 'string'
  ) {
    res.status(422).json({ error: 'Station, connector, valid date, and time slot are required.' });
    return;
  }

  const slotDef = STANDARD_SLOTS.find((s) => s.start === startTime);
  if (!slotDef) {
    res.status(422).json({ error: 'Selected time slot is invalid.' });
    return;
  }

  const now = new Date();
  const todayStr = now.toISOString().slice(0, 10);
  const currentHm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  if (slotDate < todayStr || (slotDate === todayStr && startTime <= currentHm)) {
    res.status(422).json({ error: 'Cannot reserve an expired or past time slot.' });
    return;
  }

  if (idempotencyKey) {
    const existingByIdemp = db
      .prepare('SELECT id FROM bookings WHERE user_id = ? AND idempotency_key = ?')
      .get(req.user!.id, idempotencyKey) as { id: string } | undefined;
    if (existingByIdemp) {
      const existingBooking = getHydratedBookingById(existingByIdemp.id);
      if (existingBooking) {
        res.status(200).json({ booking: hydrateBookingRow(existingBooking), idempotentReplay: true });
        return;
      }
    }
  }

  const station = db
    .prepare("SELECT * FROM stations WHERE id = ? AND is_active = 1 AND verification_status != 'inactive'")
    .get(stationId) as StationRow | undefined;
  if (!station) {
    res.status(404).json({ error: 'Charging station not found or currently inactive.' });
    return;
  }
  if (!station.supports_voltpath_booking) {
    res.status(400).json({
      error:
        'This station belongs to an external operator and does not support VoltPath slot booking.',
    });
    return;
  }

  const connector = db
    .prepare('SELECT * FROM evse_connectors WHERE id = ? AND station_id = ?')
    .get(connectorId, stationId) as ConnectorRow | undefined;
  if (!connector) {
    res.status(404).json({ error: 'Selected connector does not belong to this station.' });
    return;
  }
  if (connector.status === 'out_of_service') {
    res.status(409).json({ error: 'Selected connector is currently out of service.' });
    return;
  }

  if (vehicleId) {
    const ownedVeh = db
      .prepare('SELECT id FROM vehicles WHERE id = ? AND user_id = ?')
      .get(vehicleId, req.user!.id);
    if (!ownedVeh) {
      res.status(404).json({ error: 'Selected vehicle does not belong to your account.' });
      return;
    }
  }

  const bookingId = `bkg-${crypto.randomUUID()}`;
  const bookingRef = `VP-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const paymentId = `pay-${crypto.randomUUID()}`;
  const paymentRef = `TEST-PAY-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const eventId = `evt-${crypto.randomUUID()}`;
  const slotId = `slt-${crypto.randomUUID()}`;
  const estimatedKwh = Number(Math.min(connector.max_power_kw * 0.75, 45).toFixed(1));
  const amountInr =
    station.pricing_verified && station.pricing_per_kwh_inr
      ? Number((estimatedKwh * station.pricing_per_kwh_inr).toFixed(2))
      : 0;
  const nowIso = now.toISOString();

  db.exec('BEGIN IMMEDIATE');
  try {
    const blockedSlot = db
      .prepare(
        `SELECT id FROM charging_slots WHERE connector_id = ? AND slot_date = ? AND start_time = ? AND status = 'blocked'`
      )
      .get(connectorId, slotDate, startTime);
    if (blockedSlot) {
      db.exec('ROLLBACK');
      res.status(409).json({ error: 'This time slot has been blocked for maintenance by an administrator.' });
      return;
    }

    const conflict = db
      .prepare(
        `SELECT id FROM bookings WHERE connector_id = ? AND slot_date = ? AND start_time = ? AND status IN ('pending', 'confirmed')`
      )
      .get(connectorId, slotDate, startTime);
    if (conflict) {
      db.exec('ROLLBACK');
      res.status(409).json({ error: 'This time slot has just been reserved. Please select another slot.' });
      return;
    }

    db.prepare(
      `INSERT INTO bookings (
        id, booking_reference, user_id, station_id, connector_id, vehicle_id,
        slot_date, start_time, end_time, duration_minutes, estimated_kwh,
        estimated_amount_inr, pricing_verified, status, idempotency_key, updated_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 60, ?, ?, ?, 'confirmed', ?, ?, ?)`
    ).run(
      bookingId,
      bookingRef,
      req.user!.id,
      stationId,
      connectorId,
      vehicleId || null,
      slotDate,
      slotDef.start,
      slotDef.end,
      estimatedKwh,
      amountInr,
      station.pricing_verified,
      idempotencyKey,
      nowIso,
      nowIso
    );

    db.prepare(
      `INSERT INTO charging_slots (id, station_id, connector_id, slot_date, start_time, end_time, status, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'reserved', ?)
       ON CONFLICT(connector_id, slot_date, start_time) DO UPDATE SET status = 'reserved', updated_at = excluded.updated_at`
    ).run(slotId, stationId, connectorId, slotDate, slotDef.start, slotDef.end, nowIso);

    db.prepare(
      `INSERT INTO payments (
        id, booking_id, user_id, environment, provider, amount_inr, currency, status, reference_id, created_at, updated_at
      ) VALUES (?, ?, ?, 'test_sandbox', 'VoltPath Test Checkout', ?, 'INR', 'pending', ?, ?, ?)`
    ).run(paymentId, bookingId, req.user!.id, amountInr, paymentRef, nowIso, nowIso);

    db.prepare(
      `INSERT INTO booking_events (id, booking_id, actor_user_id, event_type, previous_status, new_status, metadata_json, created_at)
       VALUES (?, ?, ?, 'booking_created', '', 'confirmed', ?, ?)`
    ).run(
      eventId,
      bookingId,
      req.user!.id,
      JSON.stringify({ connectorId, slotDate, startTime: slotDef.start, amountInr }),
      nowIso
    );

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('UNIQUE constraint failed')) {
      res.status(409).json({ error: 'This time slot has just been reserved. Please select another slot.' });
      return;
    }
    throw err;
  }

  const booking = getHydratedBookingById(bookingId)!;

  let supabaseSynced = false;
  try {
    const bookingSync = await mirrorRecordToSupabase(
      'bookings',
      {
        id: bookingId,
        booking_reference: bookingRef,
        user_id: req.user!.id,
        station_id: stationId,
        station_name: station.name,
        connector_id: connectorId,
        vehicle_id: vehicleId || null,
        slot_date: slotDate,
        start_time: slotDef.start,
        end_time: slotDef.end,
        duration_minutes: 60,
        estimated_kwh: estimatedKwh,
        estimated_amount_inr: amountInr,
        pricing_verified: Boolean(station.pricing_verified),
        status: 'confirmed',
        idempotency_key: idempotencyKey,
        updated_at: nowIso,
        created_at: nowIso,
      },
      { userToken: req.supabaseToken, onConflict: 'id' }
    );
    supabaseSynced = bookingSync.ok;

    if (bookingSync.ok) {
      await Promise.all([
        mirrorRecordToSupabase(
          'payments',
          {
            id: paymentId,
            booking_id: bookingId,
            user_id: req.user!.id,
            environment: 'test_sandbox',
            provider: 'VoltPath Test Checkout',
            amount_inr: amountInr,
            currency: 'INR',
            status: 'pending',
            reference_id: paymentRef,
            created_at: nowIso,
            updated_at: nowIso,
          },
          { userToken: req.supabaseToken, onConflict: 'id' }
        ),
        mirrorRecordToSupabase(
          'booking_events',
          {
            id: eventId,
            booking_id: bookingId,
            actor_user_id: req.user!.id,
            event_type: 'booking_created',
            previous_status: '',
            new_status: 'confirmed',
            metadata: { connectorId, slotDate, startTime: slotDef.start, amountInr },
            created_at: nowIso,
          },
          { userToken: req.supabaseToken, onConflict: 'id' }
        ),
      ]);
    }
  } catch {
    // Non-blocking fallback when Supabase schema is not yet initialized
  }

  res.status(201).json({ booking: hydrateBookingRow(booking), supabaseSynced });
});

app.get('/api/v1/bookings/:id', requireAuth, (req: AuthedRequest, res) => {
  const row = getHydratedBookingById(req.params.id);

  if (!row || (row.user_id !== req.user!.id && req.user!.role !== 'admin')) {
    res.status(404).json({ error: 'Booking not found.' });
    return;
  }

  const events = db
    .prepare(
      `SELECT id, event_type, previous_status, new_status, metadata_json, created_at
       FROM booking_events WHERE booking_id = ? ORDER BY created_at ASC`
    )
    .all(String(row.id));

  res.json({ booking: hydrateBookingRow(row), events });
});

app.post('/api/v1/bookings/:id/cancel', requireAuth, async (req: AuthedRequest, res) => {
  const booking = db
    .prepare('SELECT id, user_id, connector_id, slot_date, start_time, status FROM bookings WHERE id = ?')
    .get(req.params.id) as
    | { id: string; user_id: string; connector_id: string; slot_date: string; start_time: string; status: string }
    | undefined;

  if (!booking || (booking.user_id !== req.user!.id && req.user!.role !== 'admin')) {
    res.status(404).json({ error: 'Booking not found.' });
    return;
  }
  if (!['pending', 'confirmed'].includes(booking.status)) {
    res.status(400).json({ error: `Booking cannot be cancelled from '${booking.status}' status.` });
    return;
  }

  const reason =
    typeof req.body?.reason === 'string' && req.body.reason.trim()
      ? req.body.reason.trim()
      : 'Cancelled by user';
  const now = new Date().toISOString();
  const cancelEventId = `evt-${crypto.randomUUID()}`;

  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare(
      `UPDATE bookings SET status = 'cancelled', cancellation_reason = ?, cancelled_at = ?, updated_at = ? WHERE id = ?`
    ).run(reason, now, now, booking.id);
    db.prepare(
      `UPDATE charging_slots SET status = 'available', updated_at = ?
       WHERE connector_id = ? AND slot_date = ? AND start_time = ?`
    ).run(now, booking.connector_id, booking.slot_date, booking.start_time);
    db.prepare(
      `UPDATE payments SET status = CASE WHEN status = 'paid_test' THEN 'refunded_test' ELSE status END, updated_at = ? WHERE booking_id = ?`
    ).run(now, booking.id);
    db.prepare(
      `INSERT INTO booking_events (id, booking_id, actor_user_id, event_type, previous_status, new_status, metadata_json, created_at)
       VALUES (?, ?, ?, 'booking_cancelled', ?, 'cancelled', ?, ?)`
    ).run(cancelEventId, booking.id, req.user!.id, booking.status, JSON.stringify({ reason }), now);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  try {
    await Promise.all([
      updateRecordInSupabase(
        'bookings',
        { id: booking.id },
        { status: 'cancelled', cancellation_reason: reason, cancelled_at: now, updated_at: now },
        { userToken: req.supabaseToken }
      ),
      updateRecordInSupabase(
        'payments',
        { booking_id: booking.id, status: 'paid_test' },
        { status: 'refunded_test', updated_at: now },
        { userToken: req.supabaseToken }
      ),
      mirrorRecordToSupabase(
        'booking_events',
        {
          id: cancelEventId,
          booking_id: booking.id,
          actor_user_id: req.user!.id,
          event_type: 'booking_cancelled',
          previous_status: booking.status,
          new_status: 'cancelled',
          metadata: { reason },
          created_at: now,
        },
        { userToken: req.supabaseToken, onConflict: 'id' }
      ),
    ]);
  } catch {
    // Non-blocking if Supabase tables are not created yet
  }

  res.json({ ok: true, status: 'cancelled' });
});

app.get('/api/v1/bookings/:id/payment', requireAuth, (req: AuthedRequest, res) => {
  const payment = db
    .prepare('SELECT * FROM payments WHERE booking_id = ?')
    .get(req.params.id) as (Record<string, unknown> & { user_id: string }) | undefined;
  if (!payment || (payment.user_id !== req.user!.id && req.user!.role !== 'admin')) {
    res.status(404).json({ error: 'Payment record not found.' });
    return;
  }
  res.json({ payment });
});

app.post('/api/v1/bookings/:id/payment/confirm-test', requireAuth, async (req: AuthedRequest, res) => {
  const headerIdemp =
    typeof req.headers['idempotency-key'] === 'string' ? req.headers['idempotency-key'].trim() : '';
  const bodyIdemp =
    typeof req.body?.idempotencyKey === 'string' ? req.body.idempotencyKey.trim() : '';
  const idempotencyKey = bodyIdemp || headerIdemp || null;
  const outcome = req.body?.outcome === 'fail' ? 'failed' : 'paid_test';
  const now = new Date().toISOString();
  const failureReason =
    outcome === 'failed' ? 'Test sandbox payment declined by simulated gateway option.' : '';
  const paymentEventId = `evt-${crypto.randomUUID()}`;
  let prevBookingStatus = 'confirmed';

  db.exec('BEGIN IMMEDIATE');
  try {
    const payment = db
      .prepare(
        `SELECT p.*, b.status as booking_status
         FROM payments p
         JOIN bookings b ON b.id = p.booking_id
         WHERE p.booking_id = ?`
      )
      .get(req.params.id) as
      | (Record<string, unknown> & {
          id: string;
          user_id: string;
          status: string;
          booking_status: string;
          idempotency_key: string | null;
        })
      | undefined;

    if (!payment || payment.user_id !== req.user!.id) {
      db.exec('ROLLBACK');
      res.status(404).json({ error: 'Payment record not found.' });
      return;
    }

    prevBookingStatus = payment.booking_status;

    if (idempotencyKey && payment.idempotency_key === idempotencyKey) {
      db.exec('COMMIT');
      const existing = db.prepare('SELECT * FROM payments WHERE id = ?').get(payment.id);
      res.json({ payment: existing, idempotentReplay: true });
      return;
    }

    if (['cancelled', 'expired'].includes(payment.booking_status)) {
      db.exec('ROLLBACK');
      res.status(409).json({
        error: `Cannot confirm test payment for a booking in '${payment.booking_status}' status.`,
      });
      return;
    }

    if (['paid_test', 'refunded_test'].includes(payment.status)) {
      db.exec('ROLLBACK');
      res.status(409).json({
        error: `Payment has already been finalized with status '${payment.status}'.`,
      });
      return;
    }

    db.prepare(
      `UPDATE payments SET status = ?, failure_reason = ?, idempotency_key = COALESCE(?, idempotency_key), updated_at = ? WHERE id = ?`
    ).run(outcome, failureReason, idempotencyKey, now, payment.id);

    db.prepare(
      `INSERT INTO booking_events (id, booking_id, actor_user_id, event_type, previous_status, new_status, metadata_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      paymentEventId,
      req.params.id,
      req.user!.id,
      outcome === 'paid_test' ? 'payment_paid_test' : 'payment_failed_test',
      payment.booking_status,
      payment.booking_status,
      JSON.stringify({ paymentStatus: outcome, environment: 'test_sandbox' }),
      now
    );

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const updated = db.prepare('SELECT * FROM payments WHERE booking_id = ?').get(req.params.id) as Record<
    string,
    unknown
  >;
  try {
    await Promise.all([
      updateRecordInSupabase(
        'payments',
        { id: String(updated.id) },
        {
          status: updated.status,
          failure_reason: updated.failure_reason,
          idempotency_key: updated.idempotency_key,
          updated_at: now,
        },
        { userToken: req.supabaseToken }
      ),
      mirrorRecordToSupabase(
        'booking_events',
        {
          id: paymentEventId,
          booking_id: req.params.id,
          actor_user_id: req.user!.id,
          event_type: outcome === 'paid_test' ? 'payment_paid_test' : 'payment_failed_test',
          previous_status: prevBookingStatus,
          new_status: prevBookingStatus,
          metadata: { paymentStatus: outcome, environment: 'test_sandbox' },
          created_at: now,
        },
        { userToken: req.supabaseToken, onConflict: 'id' }
      ),
    ]);
  } catch {
    // Non-blocking if Supabase tables are not created yet
  }

  res.json({ payment: updated });
});

// ============================================================================
// ADMIN CONSOLE ROUTES (ROLE-ENFORCED)
// ============================================================================

app.get('/api/v1/admin/dashboard', requireAdmin, (_req, res) => {
  const totalUsers = (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c;
  const totalBookings = (db.prepare('SELECT COUNT(*) as c FROM bookings').get() as { c: number }).c;
  const stationsByVerification = db
    .prepare(
      `SELECT verification_status, COUNT(*) as count FROM stations GROUP BY verification_status`
    )
    .all();
  const stationsByState = db
    .prepare(
      `SELECT state, COUNT(*) as count FROM stations WHERE is_active = 1 GROUP BY state ORDER BY count DESC`
    )
    .all();
  const recentBookings = db
    .prepare(
      `SELECT b.id, b.booking_reference, b.slot_date, b.start_time, b.status, b.estimated_amount_inr,
              u.name as user_name, s.name as station_name, s.city as station_city
       FROM bookings b
       JOIN users u ON u.id = b.user_id
       JOIN stations s ON s.id = b.station_id
       ORDER BY b.created_at DESC LIMIT 8`
    )
    .all();
  const dataSources = db.prepare('SELECT * FROM data_sources ORDER BY name ASC').all();
  const failedImports = (
    db.prepare(`SELECT COUNT(*) as c FROM import_jobs WHERE status = 'failed'`).get() as {
      c: number;
    }
  ).c;
  const availabilitySummary = db
    .prepare(`SELECT status, COUNT(*) as count FROM evse_connectors GROUP BY status`)
    .all();

  res.json({
    totalUsers,
    totalBookings,
    stationsByVerification,
    stationsByState,
    recentBookings,
    dataSources,
    failedImports,
    availabilitySummary,
  });
});

app.get('/api/v1/admin/stations', requireAdmin, (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  const status = typeof req.query.verificationStatus === 'string' ? req.query.verificationStatus : '';
  const stateFilter = typeof req.query.state === 'string' ? req.query.state.trim() : '';
  const qualityFilter = typeof req.query.locationQuality === 'string' ? req.query.locationQuality.trim() : '';
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
  const offset = (page - 1) * limit;

  const where: string[] = ['1=1'];
  const params: (string | number)[] = [];
  if (q) {
    const like = `%${q}%`;
    where.push(
      `(LOWER(name) LIKE ? OR LOWER(city) LIKE ? OR LOWER(district) LIKE ? OR LOWER(operator_name) LIKE ? OR pincode LIKE ? OR LOWER(external_id) LIKE ?)`
    );
    params.push(like, like, like, like, like, like);
  }
  if (['verified', 'unverified', 'inactive'].includes(status)) {
    where.push('verification_status = ?');
    params.push(status);
  }
  if (stateFilter) {
    const norm = normalizeIndianRegion(stateFilter);
    where.push('LOWER(state) = ?');
    params.push((norm?.name || stateFilter).toLowerCase());
  }
  if (['ok', 'suspect', 'invalid'].includes(qualityFilter)) {
    where.push('location_quality = ?');
    params.push(qualityFilter);
  }

  const totalRow = db
    .prepare(`SELECT COUNT(*) as c FROM stations WHERE ${where.join(' AND ')}`)
    .get(...params) as { c: number };

  const rows = db
    .prepare(
      `SELECT * FROM stations WHERE ${where.join(' AND ')}
       ORDER BY supports_voltpath_booking DESC, updated_at DESC
       LIMIT ? OFFSET ?`
    )
    .all(...params, limit, offset) as unknown as StationRow[];
  const hydrated = hydrateStations(rows);

  const duplicateCandidates = db
    .prepare(
      `SELECT dc.id, dc.distance_meters as distanceMeters, sa.name as stationA, sb.name as stationB
       FROM duplicate_candidates dc
       JOIN stations sa ON sa.id = dc.station_a_id
       JOIN stations sb ON sb.id = dc.station_b_id
       WHERE dc.status = 'pending'
       ORDER BY dc.distance_meters ASC
       LIMIT 10`
    )
    .all() as Array<{ id: string; stationA: string; stationB: string; distanceMeters: number }>;

  const pendingDuplicateCount = (
    db.prepare(`SELECT COUNT(*) as c FROM duplicate_candidates WHERE status = 'pending'`).get() as {
      c: number;
    }
  ).c;

  res.json({
    stations: hydrated,
    total: totalRow.c,
    page,
    limit,
    duplicateCandidates,
    pendingDuplicateCount,
  });
});

app.post('/api/v1/admin/stations', requireAdmin, (req, res) => {
  const {
    name,
    operator_name,
    address,
    city,
    district,
    state,
    pincode,
    lat,
    lng,
    access_type,
    operating_hours,
    pricing_text,
    pricing_verified,
    pricing_per_kwh_inr,
    supports_voltpath_booking,
    connector_type,
    current_type,
    max_power_kw,
  } = req.body ?? {};

  if (
    typeof name !== 'string' ||
    !name.trim() ||
    typeof address !== 'string' ||
    !address.trim() ||
    typeof city !== 'string' ||
    !city.trim() ||
    typeof state !== 'string' ||
    !state.trim() ||
    Number.isNaN(Number(lat)) ||
    Number.isNaN(Number(lng))
  ) {
    res.status(422).json({ error: 'Name, address, city, state, and valid lat/lng coordinates are required.' });
    return;
  }

  const coordCheck = validateIndiaCoordinate(lat, lng);
  if (!coordCheck.validForMap) {
    res.status(422).json({ error: coordCheck.reason || 'Coordinates must fall inside India bounds.' });
    return;
  }

  const region = normalizeIndianRegion(state.trim());
  const stateName = region?.name || state.trim();
  const stateCode = region?.code || '';
  const id = `stn-adm-${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();
  const isBookable = Boolean(supports_voltpath_booking);
  const connType = typeof connector_type === 'string' && connector_type ? connector_type : 'CCS2';
  const currType = current_type === 'AC' ? 'AC' : 'DC';
  const maxKw = Number(max_power_kw) || 60;

  db.exec('BEGIN');
  try {
    db.prepare(
      `INSERT INTO stations (
        id, external_id, source, name, operator_id, operator_name, address, city, district, state, state_code, pincode,
        lat, lng, ownership, access_type, operating_hours, amenities_json, pricing_text, pricing_verified,
        pricing_per_kwh_inr, contact_phone, operator_booking_url, supports_voltpath_booking,
        availability_mode, verification_status, location_quality, vehicle_classes_json,
        max_power_kw_cached, connector_types_cached, has_ac, has_dc, is_active,
        source_updated_at, import_date, last_synced_at, created_at, updated_at
      ) VALUES (?, ?, 'voltpath_canonical', ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'private', ?, ?, '[]', ?, ?, ?, '', '', ?, ?, 'verified', 'ok', '["car"]', ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)`
    ).run(
      id,
      id.toUpperCase(),
      name.trim(),
      typeof operator_name === 'string' && operator_name.trim()
        ? operator_name.trim()
        : 'VoltPath Partner Network',
      address.trim(),
      city.trim(),
      typeof district === 'string' ? district.trim() : city.trim(),
      stateName,
      stateCode,
      typeof pincode === 'string' ? pincode.trim() : '',
      Number(lat),
      Number(lng),
      ['public', 'semi_public', 'private'].includes(access_type) ? access_type : 'public',
      typeof operating_hours === 'string' && operating_hours.trim()
        ? operating_hours.trim()
        : '24 Hours · 7 Days',
      typeof pricing_text === 'string' ? pricing_text.trim() : '',
      pricing_verified ? 1 : 0,
      pricing_per_kwh_inr ? Number(pricing_per_kwh_inr) : null,
      isBookable ? 1 : 0,
      isBookable ? 'voltpath_slots' : 'unavailable',
      maxKw,
      connType,
      currType === 'AC' ? 1 : 0,
      currType === 'DC' ? 1 : 0,
      now.slice(0, 10),
      now,
      now,
      now,
      now
    );

    db.prepare(
      `INSERT INTO evse_connectors (
        id, station_id, evse_uid, connector_number, connector_type, current_type, max_power_kw,
        status, status_source, last_updated_at
      ) VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?, ?)`
    ).run(
      `con-${crypto.randomUUID().slice(0, 8)}`,
      id,
      `${id.toUpperCase()}-E1`,
      connType,
      currType,
      maxKw,
      isBookable ? 'available' : 'unknown',
      isBookable ? 'VoltPath Slot Controller' : 'Live telemetry unavailable from operator',
      now
    );
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const created = db.prepare('SELECT * FROM stations WHERE id = ?').get(id) as unknown as StationRow;
  res.status(201).json({ station: hydrateStations([created])[0] });
});

app.patch('/api/v1/admin/stations/:id', requireAdmin, (req, res) => {
  const existing = db.prepare('SELECT * FROM stations WHERE id = ?').get(req.params.id) as
    | StationRow
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Station not found.' });
    return;
  }

  const {
    name,
    address,
    city,
    district,
    state,
    lat,
    lng,
    verification_status,
    location_quality,
    is_active,
    supports_voltpath_booking,
    pricing_text,
    pricing_verified,
    pricing_per_kwh_inr,
  } = req.body ?? {};

  const nextLat = lat !== undefined ? Number(lat) : existing.lat;
  const nextLng = lng !== undefined ? Number(lng) : existing.lng;
  const nextQuality = ['ok', 'suspect', 'invalid'].includes(location_quality)
    ? location_quality
    : lat !== undefined || lng !== undefined
    ? validateIndiaCoordinate(nextLat, nextLng).quality
    : existing.location_quality;

  const nextVerification = ['verified', 'unverified', 'inactive'].includes(verification_status)
    ? verification_status
    : existing.verification_status;
  const nextActive =
    is_active !== undefined
      ? is_active
        ? 1
        : 0
      : nextVerification === 'inactive'
      ? 0
      : existing.is_active;

  const nextBookable =
    supports_voltpath_booking !== undefined
      ? supports_voltpath_booking
        ? 1
        : 0
      : existing.supports_voltpath_booking;

  const nextStateRaw = typeof state === 'string' && state.trim() ? state.trim() : existing.state;
  const normState = normalizeIndianRegion(nextStateRaw);

  db.prepare(
    `UPDATE stations SET
      name = ?, address = ?, city = ?, district = ?, state = ?, state_code = ?,
      lat = ?, lng = ?, location_quality = ?,
      verification_status = ?, is_active = ?, supports_voltpath_booking = ?,
      availability_mode = ?, pricing_text = ?, pricing_verified = ?, pricing_per_kwh_inr = ?,
      updated_at = ?
     WHERE id = ?`
  ).run(
    typeof name === 'string' && name.trim() ? name.trim() : existing.name,
    typeof address === 'string' && address.trim() ? address.trim() : existing.address,
    typeof city === 'string' && city.trim() ? city.trim() : existing.city,
    typeof district === 'string' ? district.trim() : existing.district,
    normState?.name || nextStateRaw,
    normState?.code || existing.state_code,
    nextLat,
    nextLng,
    nextQuality,
    nextVerification,
    nextActive,
    nextBookable,
    nextBookable ? 'voltpath_slots' : 'unavailable',
    typeof pricing_text === 'string' ? pricing_text : existing.pricing_text,
    pricing_verified !== undefined ? (pricing_verified ? 1 : 0) : existing.pricing_verified,
    pricing_per_kwh_inr !== undefined ? pricing_per_kwh_inr : existing.pricing_per_kwh_inr,
    new Date().toISOString(),
    existing.id
  );

  const updated = db.prepare('SELECT * FROM stations WHERE id = ?').get(existing.id) as unknown as StationRow;
  if (nextVerification !== existing.verification_status) {
    db.prepare(
      `INSERT INTO station_verification_logs (id, station_id, previous_status, new_status, verified_by_user_id, reason, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      `vlog-${crypto.randomUUID().slice(0, 12)}`,
      existing.id,
      existing.verification_status,
      nextVerification,
      (req as AuthedRequest).user?.id || null,
      typeof req.body?.reason === 'string' ? req.body.reason : 'Administrator station update',
      new Date().toISOString()
    );
  }
  res.json({ station: hydrateStations([updated])[0] });
});

app.post('/api/v1/admin/stations/:id/verify', requireAdmin, (req: AuthedRequest, res) => {
  const existing = db.prepare('SELECT * FROM stations WHERE id = ?').get(req.params.id) as
    | StationRow
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Station not found.' });
    return;
  }

  const nextStatus = ['verified', 'unverified', 'inactive'].includes(req.body?.status)
    ? (req.body.status as 'verified' | 'unverified' | 'inactive')
    : 'verified';
  const reason =
    typeof req.body?.reason === 'string' && req.body.reason.trim()
      ? req.body.reason.trim()
      : `Marked ${nextStatus} by administrator`;
  const now = new Date().toISOString();
  const nextActive = nextStatus === 'inactive' ? 0 : 1;

  db.exec('BEGIN');
  try {
    db.prepare(
      `UPDATE stations SET verification_status = ?, is_active = ?, updated_at = ? WHERE id = ?`
    ).run(nextStatus, nextActive, now, existing.id);
    db.prepare(
      `INSERT INTO station_verification_logs (id, station_id, previous_status, new_status, verified_by_user_id, reason, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      `vlog-${crypto.randomUUID().slice(0, 12)}`,
      existing.id,
      existing.verification_status,
      nextStatus,
      req.user!.id,
      reason,
      now
    );
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const updated = db.prepare('SELECT * FROM stations WHERE id = ?').get(existing.id) as unknown as StationRow;
  res.json({ station: hydrateStations([updated])[0] });
});

app.get('/api/v1/admin/operators', requireAdmin, (_req, res) => {
  const operators = db
    .prepare(
      `SELECT o.*, COUNT(s.id) as station_count
       FROM operators o
       LEFT JOIN stations s ON s.operator_id = o.id AND s.is_active = 1
       GROUP BY o.id
       ORDER BY o.ocpi_supported DESC, station_count DESC, o.name ASC
       LIMIT 100`
    )
    .all();
  res.json({ operators });
});

app.get('/api/v1/admin/connectors', requireAdmin, (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
  const offset = (page - 1) * limit;
  const total = (db.prepare(`SELECT COUNT(*) as c FROM evse_connectors`).get() as { c: number }).c;

  const connectors = db
    .prepare(
      `SELECT c.*, s.name as station_name, s.city, s.operator_name, s.availability_mode
       FROM evse_connectors c
       JOIN stations s ON s.id = c.station_id
       ORDER BY (CASE WHEN s.availability_mode = 'voltpath_slots' THEN 0 ELSE 1 END), c.last_updated_at DESC, s.name ASC
       LIMIT ? OFFSET ?`
    )
    .all(limit, offset);
  res.json({ connectors, total, page, limit });
});

app.patch('/api/v1/admin/connectors/:id/status', requireAdmin, (req, res) => {
  const { status } = req.body ?? {};
  if (!['available', 'occupied', 'reserved', 'out_of_service', 'unknown', 'stale'].includes(status)) {
    res.status(422).json({ error: 'Invalid connector status.' });
    return;
  }
  const conn = db
    .prepare('SELECT id, station_id FROM evse_connectors WHERE id = ?')
    .get(req.params.id) as { id: string; station_id: string } | undefined;
  if (!conn) {
    res.status(404).json({ error: 'Connector not found.' });
    return;
  }
  const now = new Date().toISOString();
  const freshness = status === 'unknown' ? 'unavailable' : status === 'stale' ? 'stale' : 'live';
  db.exec('BEGIN');
  try {
    db.prepare(
      `UPDATE evse_connectors SET status = ?, status_source = 'Admin Manual Override', last_updated_at = ? WHERE id = ?`
    ).run(status, now, conn.id);
    db.prepare(
      `INSERT INTO availability_records (id, connector_id, station_id, provider, status, status_source, freshness_status, recorded_at)
       VALUES (?, ?, ?, 'voltpath_admin', ?, 'Admin Manual Override', ?, ?)`
    ).run(`avail-${crypto.randomUUID().slice(0, 12)}`, conn.id, conn.station_id, status, freshness, now);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  res.json({ ok: true });
});

app.post('/api/v1/admin/stations/:id/connectors', requireAdmin, (req, res) => {
  const station = db.prepare('SELECT * FROM stations WHERE id = ?').get(req.params.id) as
    | StationRow
    | undefined;
  if (!station) {
    res.status(404).json({ error: 'Station not found.' });
    return;
  }

  const { connector_type, current_type, max_power_kw } = req.body ?? {};
  const connType =
    typeof connector_type === 'string' && connector_type.trim() ? connector_type.trim() : 'CCS2';
  const currType = current_type === 'AC' ? 'AC' : 'DC';
  const powerKw = Number(max_power_kw);
  if (Number.isNaN(powerKw) || powerKw <= 0 || powerKw > 1000) {
    res.status(422).json({ error: 'Connector power (kW) must be between 1 and 1000.' });
    return;
  }

  const countRow = db
    .prepare('SELECT COALESCE(MAX(connector_number), 0) as maxNum FROM evse_connectors WHERE station_id = ?')
    .get(station.id) as { maxNum: number };
  const nextNum = (countRow?.maxNum || 0) + 1;
  const connId = `con-${crypto.randomUUID().slice(0, 8)}`;
  const evseUid = `${(station.external_id || station.id).toUpperCase()}-E${nextNum}`;
  const now = new Date().toISOString();

  db.exec('BEGIN');
  try {
    db.prepare(
      `INSERT INTO evse_connectors (
        id, station_id, evse_uid, connector_number, connector_type, current_type, max_power_kw,
        status, status_source, last_updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      connId,
      station.id,
      evseUid,
      nextNum,
      connType,
      currType,
      powerKw,
      station.supports_voltpath_booking ? 'available' : 'unknown',
      station.supports_voltpath_booking
        ? 'VoltPath Slot Controller'
        : 'Live telemetry unavailable from operator',
      now
    );

    const allConns = db
      .prepare('SELECT connector_type, current_type, max_power_kw FROM evse_connectors WHERE station_id = ?')
      .all(station.id) as Array<{ connector_type: string; current_type: string; max_power_kw: number }>;
    const maxPowerCached = Math.max(...allConns.map((c) => c.max_power_kw), powerKw);
    const typesCached = Array.from(new Set(allConns.map((c) => c.connector_type))).join(', ');
    const hasAc = allConns.some((c) => c.current_type === 'AC') ? 1 : 0;
    const hasDc = allConns.some((c) => c.current_type === 'DC') ? 1 : 0;

    db.prepare(
      `UPDATE stations SET max_power_kw_cached = ?, connector_types_cached = ?, has_ac = ?, has_dc = ?, updated_at = ? WHERE id = ?`
    ).run(maxPowerCached, typesCached, hasAc, hasDc, now, station.id);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const created = db.prepare('SELECT * FROM evse_connectors WHERE id = ?').get(connId);
  res.status(201).json({ connector: created });
});

app.patch('/api/v1/admin/slots', requireAdmin, async (req: AuthedRequest, res) => {
  const { connector_id, slot_date, start_time, status } = req.body ?? {};
  if (
    typeof connector_id !== 'string' ||
    typeof slot_date !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(slot_date) ||
    typeof start_time !== 'string' ||
    !['blocked', 'available'].includes(status)
  ) {
    res.status(422).json({
      error: 'connector_id, valid slot_date (YYYY-MM-DD), start_time, and status (blocked|available) are required.',
    });
    return;
  }

  const slotDef = STANDARD_SLOTS.find((s) => s.start === start_time);
  if (!slotDef) {
    res.status(422).json({ error: 'Invalid standard slot start_time.' });
    return;
  }

  const conn = db
    .prepare('SELECT id, station_id FROM evse_connectors WHERE id = ?')
    .get(connector_id) as { id: string; station_id: string } | undefined;
  if (!conn) {
    res.status(404).json({ error: 'Connector not found.' });
    return;
  }

  const activeBooking = db
    .prepare(
      `SELECT id FROM bookings WHERE connector_id = ? AND slot_date = ? AND start_time = ? AND status IN ('pending', 'confirmed')`
    )
    .get(connector_id, slot_date, start_time);
  if (status === 'blocked' && activeBooking) {
    res.status(409).json({ error: 'Cannot block a slot that already has an active reservation.' });
    return;
  }

  const slotId = `slt-${crypto.randomUUID().slice(0, 12)}`;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO charging_slots (id, station_id, connector_id, slot_date, start_time, end_time, status, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(connector_id, slot_date, start_time) DO UPDATE SET status = excluded.status, updated_at = excluded.updated_at`
  ).run(slotId, conn.station_id, conn.id, slot_date, slotDef.start, slotDef.end, status, now);

  try {
    await mirrorRecordToSupabase(
      'charging_slots',
      {
        id: slotId,
        station_id: conn.station_id,
        connector_id: conn.id,
        slot_date,
        start_time: slotDef.start,
        end_time: slotDef.end,
        status,
        updated_at: now,
      },
      { userToken: req.supabaseToken, onConflict: 'connector_id,slot_date,start_time' }
    );
  } catch {
    // Non-blocking if Supabase tables not yet initialized
  }

  res.json({ ok: true, status, slot_date, start_time: slotDef.start });
});

app.get('/api/v1/admin/users', requireAdmin, (_req, res) => {
  const users = db
    .prepare(
      `SELECT u.id, u.name, u.email, u.phone, u.role, u.email_verified, u.created_at,
              (SELECT COUNT(*) FROM vehicles v WHERE v.user_id = u.id) as vehicle_count,
              (SELECT COUNT(*) FROM bookings b WHERE b.user_id = u.id) as booking_count
       FROM users u
       ORDER BY u.created_at DESC`
    )
    .all();
  res.json({ users });
});

app.get('/api/v1/admin/bookings', requireAdmin, (req, res) => {
  const status = typeof req.query.status === 'string' ? req.query.status : '';
  const where = status && BOOKING_STATUSES.includes(status) ? 'WHERE b.status = ?' : '';
  const params = where ? [status] : [];

  const bookings = db
    .prepare(
      `SELECT b.*, u.name as user_name, u.email as user_email,
              s.name as station_name, s.city as station_city,
              c.connector_type, c.evse_uid, p.status as payment_status
       FROM bookings b
       JOIN users u ON u.id = b.user_id
       JOIN stations s ON s.id = b.station_id
       JOIN evse_connectors c ON c.id = b.connector_id
       LEFT JOIN payments p ON p.booking_id = b.id
       ${where}
       ORDER BY b.created_at DESC LIMIT 100`
    )
    .all(...params);
  res.json({ bookings });
});

app.get('/api/v1/admin/data-sources', requireAdmin, async (_req, res) => {
  const probe = await probeSupabaseStatus(true);
  const now = new Date().toISOString();
  const supaStatus =
    probe.authReachable && probe.schemaReady && probe.serviceRoleConfigured
      ? 'connected'
      : probe.authReachable
      ? 'partial'
      : 'unconfigured';
  db.prepare(
    `UPDATE data_sources
     SET status = ?,
         last_attempted_at = ?,
         last_succeeded_at = CASE WHEN ? = 1 THEN ? ELSE last_succeeded_at END,
         last_error = ?,
         records_count = COALESCE(?, records_count),
         freshness_note = ?
     WHERE provider_key = 'supabase_backend'`
  ).run(
    supaStatus,
    probe.configured ? now : null,
    probe.authReachable ? 1 : 0,
    now,
    supaStatus === 'connected' ? '' : probe.message,
    probe.stationCountRemote,
    `Project ${probe.projectId || 'not configured'} · Auth ${probe.authReachable ? 'online' : 'offline'} · Schema ${probe.schemaReady ? 'ready' : 'pending'}`
  );

  const dataSources = db.prepare('SELECT * FROM data_sources ORDER BY name ASC').all();
  res.json({ dataSources, supabaseProbe: probe });
});

app.get('/api/v1/admin/import-jobs', requireAdmin, (_req, res) => {
  const jobs = db.prepare('SELECT * FROM import_jobs ORDER BY started_at DESC LIMIT 50').all();
  res.json({ importJobs: jobs });
});

app.get('/api/v1/admin/imports', requireAdmin, (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 30));
  const offset = (page - 1) * limit;
  const statusFilter =
    typeof req.query.status === 'string' && ['succeeded', 'partial', 'failed'].includes(req.query.status)
      ? req.query.status
      : '';
  const where = statusFilter ? 'WHERE status = ?' : '';
  const params = statusFilter ? [statusFilter] : [];
  const total = (
    db.prepare(`SELECT COUNT(*) as c FROM import_jobs ${where}`).get(...params) as { c: number }
  ).c;
  const imports = db
    .prepare(`SELECT * FROM import_jobs ${where} ORDER BY started_at DESC LIMIT ? OFFSET ?`)
    .all(...params, limit, offset);
  res.json({ imports, total, page, limit });
});

app.get('/api/v1/admin/imports/:id', requireAdmin, (req, res) => {
  const job = db.prepare('SELECT * FROM import_jobs WHERE id = ?').get(req.params.id);
  if (!job) {
    res.status(404).json({ error: 'Import job not found.' });
    return;
  }
  const errors = db
    .prepare(
      `SELECT id, source_key, raw_name, raw_state, raw_city, raw_lat, raw_lng, reason, status, created_at
       FROM import_quarantine WHERE job_id = ? ORDER BY created_at DESC LIMIT 100`
    )
    .all(req.params.id);
  const errorCount = (
    db.prepare('SELECT COUNT(*) as c FROM import_quarantine WHERE job_id = ?').get(req.params.id) as {
      c: number;
    }
  ).c;
  res.json({ importJob: job, errors, errorCount });
});

async function executeProviderImport(
  providerKey: string,
  userId: string | null,
  options: { forceRefresh?: boolean; records?: Array<Record<string, unknown>>; csvText?: string } = {}
) {
  if (providerKey === 'supabase_backend') {
    const syncRes = await syncStationsBatchToSupabase(2000);
    const now = new Date().toISOString();
    const jobId = `job-${crypto.randomUUID()}`;
    db.prepare(
      `UPDATE data_sources SET status = ?, last_attempted_at = ?, last_succeeded_at = CASE WHEN ? = 1 THEN ? ELSE last_succeeded_at END, last_error = ?, records_count = CASE WHEN ? > 0 THEN ? ELSE records_count END WHERE provider_key = 'supabase_backend'`
    ).run(
      syncRes.ok ? 'connected' : 'partial',
      now,
      syncRes.ok ? 1 : 0,
      now,
      syncRes.ok ? '' : syncRes.message,
      syncRes.upserted,
      syncRes.upserted
    );
    db.prepare(
      `INSERT INTO import_jobs (id, source_key, triggered_by_user_id, status, records_fetched, records_upserted, records_failed, error_summary, started_at, finished_at)
       VALUES (?, 'supabase_backend', ?, ?, ?, ?, 0, ?, ?, ?)`
    ).run(
      jobId,
      userId,
      syncRes.ok ? 'succeeded' : 'failed',
      syncRes.upserted,
      syncRes.upserted,
      syncRes.ok ? '' : syncRes.message,
      now,
      now
    );
    return {
      ok: syncRes.ok,
      jobId,
      upserted: syncRes.upserted,
      summary: syncRes.message,
      error: syncRes.ok ? undefined : syncRes.message,
    };
  }
  if (providerKey === 'bee_ev_yatra' && !options.records && !options.csvText) {
    return importBeeNationalDataset(userId, { forceRefresh: Boolean(options.forceRefresh) });
  }
  if (providerKey === 'india_ev_odbl' && !options.records && !options.csvText) {
    return importOdblSupplementDataset(userId);
  }
  if (providerKey === 'open_charge_map' && !options.records && !options.csvText) {
    return syncOpenChargeMapIndia(userId);
  }
  if (Array.isArray(options.records) && options.records.length > 0) {
    return importManualDatasetRecords(options.records.slice(0, 2500), providerKey, userId);
  }
  if (typeof options.csvText === 'string' && options.csvText.trim()) {
    const parsed = parseCsvRecords(options.csvText);
    if (parsed.length > 0) {
      return importManualDatasetRecords(parsed, providerKey, userId);
    }
  }

  const startedAt = new Date().toISOString();
  const jobId = `job-${crypto.randomUUID()}`;
  const errorMsg = `Manual sync is not configured for '${providerKey}'. Configure provider credentials or upload a dataset.`;
  db.prepare(
    `UPDATE data_sources SET last_attempted_at = ?, last_error = ? WHERE provider_key = ?`
  ).run(startedAt, errorMsg, providerKey);
  db.prepare(
    `INSERT INTO import_jobs (id, source_key, triggered_by_user_id, status, records_fetched, records_upserted, records_failed, error_summary, started_at, finished_at)
     VALUES (?, ?, ?, 'failed', 0, 0, 0, ?, ?, ?)`
  ).run(jobId, providerKey, userId, errorMsg, startedAt, startedAt);

  return { ok: false, jobId, error: errorMsg };
}

app.post('/api/v1/admin/imports', requireAdmin, async (req: AuthedRequest, res) => {
  const { sourceKey, providerKey, forceRefresh, records, csvText } = req.body ?? {};
  const targetKey = String(sourceKey || providerKey || 'bee_ev_yatra').trim();
  const allowedSources = ['bee_ev_yatra', 'india_ev_odbl', 'open_charge_map', 'voltpath_canonical', 'osm_overpass'];
  if (!allowedSources.includes(targetKey)) {
    res.status(422).json({ error: `Unsupported sourceKey '${targetKey}'.` });
    return;
  }
  const result = await executeProviderImport(targetKey, req.user!.id, {
    forceRefresh: Boolean(forceRefresh),
    records: Array.isArray(records) ? records : undefined,
    csvText: typeof csvText === 'string' ? csvText : undefined,
  });
  res.status(result.ok ? 201 : 400).json(result);
});

app.post('/api/v1/admin/imports/:id/retry', requireAdmin, async (req: AuthedRequest, res) => {
  const existing = db
    .prepare('SELECT id, source_key FROM import_jobs WHERE id = ?')
    .get(req.params.id) as { id: string; source_key: string } | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Import job not found.' });
    return;
  }
  const result = await executeProviderImport(existing.source_key, req.user!.id, {
    forceRefresh: req.body?.forceRefresh === true,
  });
  res.status(result.ok ? 200 : 400).json(result);
});

app.post('/api/v1/admin/data-sources/:providerKey/sync', requireAdmin, async (req: AuthedRequest, res) => {
  const { providerKey } = req.params;
  const result = await executeProviderImport(providerKey, req.user!.id, {
    forceRefresh: req.body?.forceRefresh === true,
  });
  res.status(result.ok ? 200 : 400).json(result);
});

function parseCsvRecords(csvText: string): Array<Record<string, unknown>> {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const splitRow = (line: string): string[] => {
    const cells: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        cells.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    cells.push(current.trim());
    return cells;
  };

  const headers = splitRow(lines[0]).map((h) => h.toLowerCase().replace(/\s+/g, '_'));
  const rows: Array<Record<string, unknown>> = [];
  for (let i = 1; i < lines.length && i <= 2500; i++) {
    const vals = splitRow(lines[i]);
    const obj: Record<string, unknown> = {};
    headers.forEach((h, idx) => {
      obj[h] = vals[idx] ?? '';
    });
    rows.push(obj);
  }
  return rows;
}

app.post('/api/v1/admin/import-bee-dataset', requireAdmin, (req: AuthedRequest, res) => {
  const { records, csvText, sourceKey } = req.body ?? {};
  let parsedRecords: Array<Record<string, unknown>> = [];

  if (Array.isArray(records)) {
    parsedRecords = records.slice(0, 2500);
  } else if (typeof csvText === 'string' && csvText.trim()) {
    parsedRecords = parseCsvRecords(csvText);
  }

  if (parsedRecords.length === 0) {
    res.status(422).json({ error: 'Provide a non-empty JSON array or CSV dataset with header row.' });
    return;
  }

  const targetSource =
    typeof sourceKey === 'string' && ['bee_ev_yatra', 'india_ev_odbl', 'voltpath_canonical'].includes(sourceKey)
      ? sourceKey
      : 'bee_ev_yatra';

  const result = importManualDatasetRecords(parsedRecords, targetSource, req.user!.id);
  res.json(result);
});

app.get('/api/v1/admin/coverage', requireAdmin, (_req, res) => {
  const totalImported = (db.prepare(`SELECT COUNT(*) as c FROM stations`).get() as { c: number }).c;
  const validStations = (
    db
      .prepare(`SELECT COUNT(*) as c FROM stations WHERE is_active = 1 AND location_quality = 'ok'`)
      .get() as { c: number }
  ).c;
  const suspectCoords = (
    db
      .prepare(`SELECT COUNT(*) as c FROM stations WHERE location_quality != 'ok'`)
      .get() as { c: number }
  ).c;
  const inactiveStations = (
    db.prepare(`SELECT COUNT(*) as c FROM stations WHERE is_active = 0`).get() as { c: number }
  ).c;

  const quarantinePendingCount = (
    db.prepare(`SELECT COUNT(*) as c FROM import_quarantine WHERE status = 'pending'`).get() as {
      c: number;
    }
  ).c;
  const quarantineTotalCount = (
    db.prepare(`SELECT COUNT(*) as c FROM import_quarantine`).get() as { c: number }
  ).c;
  const duplicateCandidatesPending = (
    db.prepare(`SELECT COUNT(*) as c FROM duplicate_candidates WHERE status = 'pending'`).get() as {
      c: number;
    }
  ).c;
  const duplicateCandidatesTotal = (
    db.prepare(`SELECT COUNT(*) as c FROM duplicate_candidates`).get() as { c: number }
  ).c;

  const lastSuccessfulImport = db
    .prepare(
      `SELECT id, source_key, status, records_fetched, records_upserted, records_failed, error_summary, finished_at
       FROM import_jobs WHERE status IN ('succeeded', 'partial')
       ORDER BY finished_at DESC LIMIT 1`
    )
    .get();

  const regions = db
    .prepare(
      `SELECT
         sb.code,
         sb.iso,
         sb.name,
         sb.region_type,
         sb.center_lat,
         sb.center_lng,
         COALESCE(COUNT(CASE WHEN s.is_active = 1 AND s.location_quality = 'ok' THEN 1 END), 0) as valid_stations,
         COALESCE(COUNT(CASE WHEN s.location_quality != 'ok' THEN 1 END), 0) as suspect_coords,
         COALESCE(COUNT(CASE WHEN s.is_active = 1 AND s.location_quality = 'ok' AND s.has_dc = 1 THEN 1 END), 0) as dc_stations,
         COALESCE(COUNT(CASE WHEN s.is_active = 1 AND s.location_quality = 'ok' AND s.has_ac = 1 THEN 1 END), 0) as ac_stations,
         COALESCE(SUM(CASE WHEN s.is_active = 1 AND s.location_quality = 'ok' THEN s.supports_voltpath_booking ELSE 0 END), 0) as bookable_stations,
         COUNT(DISTINCT CASE WHEN s.is_active = 1 AND s.location_quality = 'ok' AND s.district != '' THEN s.district END) as districts_covered
       FROM state_boundaries sb
       LEFT JOIN stations s ON s.state = sb.name
       GROUP BY sb.code
       ORDER BY valid_stations DESC, sb.name ASC`
    )
    .all() as Array<{
    code: string;
    iso: string;
    name: string;
    region_type: 'state' | 'ut';
    center_lat: number;
    center_lng: number;
    valid_stations: number;
    suspect_coords: number;
    dc_stations: number;
    ac_stations: number;
    bookable_stations: number;
    districts_covered: number;
  }>;

  const byState = regions.filter((r) => r.region_type === 'state');
  const byUnionTerritory = regions.filter((r) => r.region_type === 'ut');

  const byOperator = db
    .prepare(
      `SELECT
         operator_name,
         MAX(ownership) as ownership,
         COUNT(*) as stations,
         SUM(has_dc) as dc_stations,
         SUM(supports_voltpath_booking) as bookable_stations
       FROM stations
       WHERE is_active = 1 AND location_quality = 'ok'
       GROUP BY operator_name
       ORDER BY stations DESC
       LIMIT 40`
    )
    .all();

  const bySource = db
    .prepare(
      `SELECT
         source,
         COUNT(CASE WHEN is_active = 1 AND location_quality = 'ok' THEN 1 END) as valid_stations,
         COUNT(CASE WHEN location_quality != 'ok' THEN 1 END) as suspect_coords,
         MAX(source_updated_at) as latest_source_date,
         MAX(last_synced_at) as latest_sync
       FROM stations
       GROUP BY source
       ORDER BY valid_stations DESC`
    )
    .all();

  const totalConnectors = (
    db.prepare(`SELECT COUNT(*) as c FROM evse_connectors`).get() as { c: number }
  ).c;

  res.json({
    totalImported,
    validStations,
    suspectCoords,
    inactiveStations,
    totalConnectors,
    quarantinePendingCount,
    quarantineTotalCount,
    duplicateCandidatesPending,
    duplicateCandidatesTotal,
    statesWithStations: byState.filter((s) => s.valid_stations > 0).length,
    totalStatesCount: byState.length,
    utsWithStations: byUnionTerritory.filter((u) => u.valid_stations > 0).length,
    totalUtsCount: byUnionTerritory.length,
    lastSuccessfulImport: lastSuccessfulImport || null,
    byState,
    byUnionTerritory,
    byOperator,
    bySource,
  });
});

app.get('/api/v1/admin/quarantine', requireAdmin, (req, res) => {
  const status = typeof req.query.status === 'string' ? req.query.status : 'pending';
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
  const page = Math.max(1, Number(req.query.page) || 1);
  const offset = (page - 1) * limit;

  const where = ['pending', 'resolved', 'dismissed'].includes(status) ? 'WHERE status = ?' : '';
  const params = where ? [status] : [];
  const total = (
    db.prepare(`SELECT COUNT(*) as c FROM import_quarantine ${where}`).get(...params) as { c: number }
  ).c;
  const items = db
    .prepare(
      `SELECT id, source_key, job_id, raw_name, raw_state, raw_city, raw_lat, raw_lng, reason, status, resolution_note, created_at, updated_at
       FROM import_quarantine ${where}
       ORDER BY created_at DESC LIMIT ? OFFSET ?`
    )
    .all(...params, limit, offset);

  res.json({ items, total, page, limit });
});

app.patch('/api/v1/admin/quarantine/:id', requireAdmin, (req, res) => {
  const row = db.prepare(`SELECT * FROM import_quarantine WHERE id = ?`).get(req.params.id) as
    | {
        id: string;
        source_key: string;
        raw_name: string;
        raw_state: string;
        raw_city: string;
        raw_payload_json: string;
      }
    | undefined;
  if (!row) {
    res.status(404).json({ error: 'Quarantine item not found.' });
    return;
  }

  const { action, lat, lng, note } = req.body ?? {};
  const now = new Date().toISOString();

  if (action === 'dismiss') {
    db.prepare(
      `UPDATE import_quarantine SET status = 'dismissed', resolution_note = ?, updated_at = ? WHERE id = ?`
    ).run(typeof note === 'string' ? note : 'Dismissed by administrator', now, row.id);
    res.json({ ok: true, status: 'dismissed' });
    return;
  }

  if (action === 'promote') {
    const coordCheck = validateIndiaCoordinate(lat, lng);
    if (!coordCheck.validForMap) {
      res.status(422).json({
        error: coordCheck.reason || 'Corrected coordinates must be valid within India bounds.',
      });
      return;
    }
    const numLat = Number(lat);
    const numLng = Number(lng);
    let payload: Record<string, unknown> = {};
    try {
      payload = JSON.parse(row.raw_payload_json || '{}');
    } catch {
      payload = {};
    }

    const stationId = typeof payload.id === 'string' && payload.id ? payload.id : null;
    if (stationId) {
      const existingSt = db.prepare(`SELECT id FROM stations WHERE id = ?`).get(stationId);
      if (existingSt) {
        db.prepare(
          `UPDATE stations SET lat = ?, lng = ?, location_quality = 'ok', verification_status = 'verified', updated_at = ? WHERE id = ?`
        ).run(numLat, numLng, now, stationId);
      }
    }

    db.prepare(
      `UPDATE import_quarantine SET status = 'resolved', raw_lat = ?, raw_lng = ?, resolution_note = ?, updated_at = ? WHERE id = ?`
    ).run(
      String(numLat),
      String(numLng),
      typeof note === 'string' && note ? note : `Coordinates verified (${numLat}, ${numLng})`,
      now,
      row.id
    );
    res.json({ ok: true, status: 'resolved' });
    return;
  }

  res.status(422).json({ error: "Action must be 'promote' or 'dismiss'." });
});

app.get('/api/v1/admin/duplicates', requireAdmin, (req, res) => {
  const status = typeof req.query.status === 'string' ? req.query.status : 'pending';
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 40));
  const where = ['pending', 'keep_both', 'archived_b', 'dismissed'].includes(status)
    ? 'WHERE dc.status = ?'
    : '';
  const params = where ? [status] : [];

  const total = (
    db.prepare(`SELECT COUNT(*) as c FROM duplicate_candidates dc ${where}`).get(...params) as {
      c: number;
    }
  ).c;

  const items = db
    .prepare(
      `SELECT
         dc.*,
         sa.name as station_a_name, sa.operator_name as station_a_operator, sa.city as station_a_city, sa.state as station_a_state, sa.source as station_a_source, sa.lat as station_a_lat, sa.lng as station_a_lng,
         sb.name as station_b_name, sb.operator_name as station_b_operator, sb.city as station_b_city, sb.state as station_b_state, sb.source as station_b_source, sb.lat as station_b_lat, sb.lng as station_b_lng
       FROM duplicate_candidates dc
       JOIN stations sa ON sa.id = dc.station_a_id
       JOIN stations sb ON sb.id = dc.station_b_id
       ${where}
       ORDER BY dc.distance_meters ASC
       LIMIT ?`
    )
    .all(...params, limit);

  res.json({ items, total });
});

app.post('/api/v1/admin/duplicates/:id/resolve', requireAdmin, (req: AuthedRequest, res) => {
  const { decision, notes } = req.body ?? {};
  if (!['keep_both', 'archive_b', 'dismiss'].includes(decision)) {
    res.status(422).json({ error: "Decision must be 'keep_both', 'archive_b', or 'dismiss'." });
    return;
  }

  const candidate = db
    .prepare(`SELECT * FROM duplicate_candidates WHERE id = ?`)
    .get(req.params.id) as { id: string; station_b_id: string } | undefined;
  if (!candidate) {
    res.status(404).json({ error: 'Duplicate candidate not found.' });
    return;
  }

  const now = new Date().toISOString();
  const nextStatus = decision === 'archive_b' ? 'archived_b' : decision === 'dismiss' ? 'dismissed' : 'keep_both';

  db.exec('BEGIN');
  try {
    if (decision === 'archive_b') {
      db.prepare(
        `UPDATE stations SET is_active = 0, verification_status = 'inactive', updated_at = ? WHERE id = ?`
      ).run(now, candidate.station_b_id);
    }
    db.prepare(
      `UPDATE duplicate_candidates
       SET status = ?, resolved_by_user_id = ?, resolved_at = ?, notes = ?
       WHERE id = ?`
    ).run(nextStatus, req.user!.id, now, typeof notes === 'string' ? notes : '', candidate.id);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  res.json({ ok: true, status: nextStatus });
});

app.get('/api/v1/admin/reports', requireAdmin, (_req, res) => {
  const byState = db
    .prepare(
      `SELECT state, COUNT(*) as stations, SUM(supports_voltpath_booking) as bookable
       FROM stations WHERE is_active = 1 AND location_quality = 'ok' GROUP BY state ORDER BY stations DESC`
    )
    .all();
  const byOperator = db
    .prepare(
      `SELECT operator_name, COUNT(*) as stations
       FROM stations WHERE is_active = 1 AND location_quality = 'ok'
       GROUP BY operator_name ORDER BY stations DESC LIMIT 40`
    )
    .all();
  const bookingsByStatus = db
    .prepare(
      `SELECT status, COUNT(*) as count, COALESCE(SUM(estimated_amount_inr), 0) as total_estimated_inr FROM bookings GROUP BY status`
    )
    .all();
  res.json({ byState, byOperator, bookingsByStatus });
});

// Catch unmatched /api routes before SPA fallback
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// Centralized safe API error handler (never exposes stack traces or credentials)
app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
  const msg = err instanceof Error ? err.message : 'Unexpected server error';
  console.error(`[VoltPath API Error] ${req.method} ${req.path}: ${msg}`);
  if (res.headersSent) return;
  res.status(500).json({ error: 'An unexpected server error occurred. Please try again.' });
});

// ============================================================================
// VITE / STATIC SERVING
// ============================================================================

export async function startServer() {
  const PORT = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';

  // Auto-ingest verified national BEE dataset on first run when cached dataset is present
  const beeCount = (
    db.prepare(`SELECT COUNT(*) as c FROM stations WHERE source = 'bee_ev_yatra'`).get() as { c: number }
  ).c;
  const cachedBeePath = path.resolve(process.cwd(), '.data_cache', 'bee_oct2025_stations.json');
  if (beeCount < 100 && fs.existsSync(cachedBeePath)) {
    const res = await importBeeNationalDataset(null, { forceRefresh: false });
    console.log(`VoltPath BEE Oct 2025 ingestion: ${res.ok ? res.summary : res.error}`);
  }

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  return app.listen(PORT, '0.0.0.0', () => {
    console.log(`VoltPath server running on http://0.0.0.0:${PORT}`);
  });
}

if (process.env.VOLTPATH_DISABLE_LISTEN !== '1') {
  void startServer();
}
