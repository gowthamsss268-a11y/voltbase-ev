import { createClient, type SupabaseClient, type User as SupabaseAuthUser } from '@supabase/supabase-js';
import { db } from './db.ts';

function normalizeSupabaseUrl(raw?: string): string {
  const cleaned = (raw || '').trim().replace(/\/+$/, '');
  if (cleaned.endsWith('/rest/v1')) {
    return cleaned.slice(0, -'/rest/v1'.length);
  }
  return cleaned;
}

export function getSupabaseConfig() {
  const url = normalizeSupabaseUrl(process.env.SUPABASE_URL);
  const anonKey = (
    process.env.SUPABASE_ANON_KEY ||
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    ''
  ).trim();
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const projectId =
    (process.env.SUPABASE_PROJECT_ID || '').trim() ||
    (() => {
      const m = url.match(/^https:\/\/([a-z0-9-]+)\.supabase\.co$/i);
      return m ? m[1] : '';
    })();

  return {
    url,
    anonKey,
    serviceRoleKey,
    projectId,
    authConfigured: Boolean(url && anonKey),
    adminConfigured: Boolean(url && serviceRoleKey),
    databaseUrlConfigured: Boolean((process.env.DATABASE_URL || '').trim()),
  };
}

export function createSupabasePublicClient(): SupabaseClient | null {
  const cfg = getSupabaseConfig();
  if (!cfg.authConfigured) return null;
  return createClient(cfg.url, cfg.anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

export function createSupabaseUserClient(accessToken: string): SupabaseClient | null {
  const cfg = getSupabaseConfig();
  if (!cfg.authConfigured || !accessToken) return null;
  return createClient(cfg.url, cfg.anonKey, {
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

export function createSupabaseAdminClient(): SupabaseClient | null {
  const cfg = getSupabaseConfig();
  if (!cfg.adminConfigured) return null;
  return createClient(cfg.url, cfg.serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

export interface SupabaseProbeResult {
  configured: boolean;
  projectId: string;
  url: string;
  authReachable: boolean;
  schemaReady: boolean;
  tables: {
    indianRegions: boolean;
    chargingStations: boolean;
    connectors: boolean;
    chargingSlots: boolean;
    profiles: boolean;
    vehicles: boolean;
    bookings: boolean;
    payments: boolean;
    adminRoles: boolean;
    stationDataSources: boolean;
  };
  serviceRoleConfigured: boolean;
  databaseUrlConfigured: boolean;
  stationCountRemote: number | null;
  message: string;
  checkedAt: string;
}

let cachedProbe: { expiresAt: number; result: SupabaseProbeResult } | null = null;

async function checkTableExists(url: string, key: string, table: string): Promise<{ exists: boolean; count: number | null }> {
  try {
    const headers: Record<string, string> = {
      apikey: key,
      Prefer: 'count=exact',
    };
    if (!key.startsWith('sb_publishable_') && !key.startsWith('sb_secret_')) {
      headers.Authorization = `Bearer ${key}`;
    }
    const res = await fetch(`${url}/rest/v1/${table}?select=*&limit=1`, { headers });
    if (res.status === 404) {
      const text = await res.text();
      if (text.includes('PGRST205')) {
        return { exists: false, count: null };
      }
    }
    if (res.ok || res.status === 206) {
      const range = res.headers.get('content-range') || '';
      const totalMatch = range.match(/\/(\d+)$/);
      return { exists: true, count: totalMatch ? Number(totalMatch[1]) : null };
    }
    // 401/403 from RLS still proves the table exists in PostgREST schema
    if (res.status === 401 || res.status === 403) {
      return { exists: true, count: null };
    }
    return { exists: false, count: null };
  } catch {
    return { exists: false, count: null };
  }
}

export async function probeSupabaseStatus(force = false): Promise<SupabaseProbeResult> {
  const now = Date.now();
  if (!force && cachedProbe && cachedProbe.expiresAt > now) {
    return cachedProbe.result;
  }

  const cfg = getSupabaseConfig();
  if (!cfg.authConfigured) {
    const unconfigured: SupabaseProbeResult = {
      configured: false,
      projectId: cfg.projectId,
      url: cfg.url,
      authReachable: false,
      schemaReady: false,
      tables: {
        indianRegions: false,
        chargingStations: false,
        connectors: false,
        chargingSlots: false,
        profiles: false,
        vehicles: false,
        bookings: false,
        payments: false,
        adminRoles: false,
        stationDataSources: false,
      },
      serviceRoleConfigured: cfg.adminConfigured,
      databaseUrlConfigured: cfg.databaseUrlConfigured,
      stationCountRemote: null,
      message: 'SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY / SUPABASE_ANON_KEY are not configured.',
      checkedAt: new Date().toISOString(),
    };
    return unconfigured;
  }

  const restKey = cfg.serviceRoleKey || cfg.anonKey;
  let authReachable = false;
  try {
    const authRes = await fetch(`${cfg.url}/auth/v1/settings`, {
      headers: { apikey: cfg.anonKey },
    });
    authReachable = authRes.ok;
  } catch {
    authReachable = false;
  }

  const [
    regionsChk,
    stationsChk,
    connectorsChk,
    slotsChk,
    profilesChk,
    vehiclesChk,
    bookingsChk,
    paymentsChk,
    adminRolesChk,
    dataSourcesChk,
  ] = await Promise.all([
    checkTableExists(cfg.url, restKey, 'indian_regions'),
    checkTableExists(cfg.url, restKey, 'charging_stations'),
    checkTableExists(cfg.url, restKey, 'connectors'),
    checkTableExists(cfg.url, restKey, 'charging_slots'),
    checkTableExists(cfg.url, restKey, 'profiles'),
    checkTableExists(cfg.url, restKey, 'vehicles'),
    checkTableExists(cfg.url, restKey, 'bookings'),
    checkTableExists(cfg.url, restKey, 'payments'),
    checkTableExists(cfg.url, restKey, 'admin_roles'),
    checkTableExists(cfg.url, restKey, 'station_data_sources'),
  ]);

  const schemaReady =
    regionsChk.exists &&
    stationsChk.exists &&
    connectorsChk.exists &&
    slotsChk.exists &&
    profilesChk.exists &&
    vehiclesChk.exists &&
    bookingsChk.exists &&
    paymentsChk.exists &&
    adminRolesChk.exists &&
    dataSourcesChk.exists;

  let message = 'Supabase Auth connected.';
  if (!authReachable) {
    message = 'Unable to reach Supabase Auth endpoint.';
  } else if (!schemaReady) {
    message =
      'Supabase Auth is live on project ' +
      cfg.projectId +
      '. Run supabase/setup_all.sql in the Supabase SQL Editor to create PostGIS station, booking, payment & profile tables.';
  } else if (!cfg.adminConfigured) {
    message =
      'Supabase Auth & all 9 schema tables are ready. Add SUPABASE_SERVICE_ROLE_KEY on the server to bulk-sync stations.';
  } else {
    message = `Supabase Auth, PostGIS schema & service sync active (${stationsChk.count ?? 0} remote stations).`;
  }

  const result: SupabaseProbeResult = {
    configured: true,
    projectId: cfg.projectId,
    url: cfg.url,
    authReachable,
    schemaReady,
    tables: {
      indianRegions: regionsChk.exists,
      chargingStations: stationsChk.exists,
      connectors: connectorsChk.exists,
      chargingSlots: slotsChk.exists,
      profiles: profilesChk.exists,
      vehicles: vehiclesChk.exists,
      bookings: bookingsChk.exists,
      payments: paymentsChk.exists,
      adminRoles: adminRolesChk.exists,
      stationDataSources: dataSourcesChk.exists,
    },
    serviceRoleConfigured: cfg.adminConfigured,
    databaseUrlConfigured: cfg.databaseUrlConfigured,
    stationCountRemote: stationsChk.count,
    message,
    checkedAt: new Date().toISOString(),
  };

  cachedProbe = { expiresAt: now + 15_000, result };
  return result;
}

export function clearSupabaseProbeCache() {
  cachedProbe = null;
}

export interface LocalAuthUserRow {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: 'user' | 'operator' | 'admin';
  email_verified: number;
  notification_prefs: string;
  created_at: string;
}

/**
 * Ensures any user authenticated through Supabase Auth has a synced local shadow row
 * so existing bookings, vehicles, favourites, and admin audit references stay intact.
 */
export function ensureLocalUserFromSupabase(supaUser: SupabaseAuthUser): LocalAuthUserRow {
  const email = (supaUser.email || '').trim().toLowerCase();
  const meta = (supaUser.user_metadata || {}) as Record<string, unknown>;
  const appMeta = (supaUser.app_metadata || {}) as Record<string, unknown>;
  const name =
    typeof meta.name === 'string' && meta.name.trim()
      ? meta.name.trim()
      : email.split('@')[0] || 'VoltPath Driver';
  const phone = typeof meta.phone === 'string' ? meta.phone.trim() : '';
  const appRole =
    appMeta.role === 'admin' || appMeta.role === 'operator' ? appMeta.role : null;
  const emailVerified = supaUser.email_confirmed_at ? 1 : 0;
  const prefs =
    meta.notificationPrefs && typeof meta.notificationPrefs === 'object'
      ? JSON.stringify(meta.notificationPrefs)
      : JSON.stringify({ bookingReminders: true, availabilityAlerts: true, promotions: false });
  const now = new Date().toISOString();

  const existingById = db
    .prepare(
      `SELECT id, name, email, phone, role, email_verified, notification_prefs, created_at
       FROM users WHERE id = ?`
    )
    .get(supaUser.id) as LocalAuthUserRow | undefined;

  if (existingById) {
    const nextRole = appRole || existingById.role;
    db.prepare(
      `UPDATE users SET name = ?, phone = ?, role = ?, email_verified = ?, notification_prefs = ?, updated_at = ?
       WHERE id = ?`
    ).run(name, phone || existingById.phone, nextRole, emailVerified || existingById.email_verified, prefs, now, existingById.id);
    return {
      ...existingById,
      name,
      phone: phone || existingById.phone,
      role: nextRole,
      email_verified: emailVerified || existingById.email_verified,
      notification_prefs: prefs,
    };
  }

  const existingByEmail = email
    ? (db
        .prepare(
          `SELECT id, name, email, phone, role, email_verified, notification_prefs, created_at
           FROM users WHERE email = ?`
        )
        .get(email) as LocalAuthUserRow | undefined)
    : undefined;

  if (existingByEmail) {
    const nextRole = appRole || existingByEmail.role;
    db.prepare(
      `UPDATE users SET name = ?, phone = ?, role = ?, email_verified = ?, updated_at = ? WHERE id = ?`
    ).run(name, phone || existingByEmail.phone, nextRole, emailVerified || existingByEmail.email_verified, now, existingByEmail.id);
    return {
      ...existingByEmail,
      name,
      phone: phone || existingByEmail.phone,
      role: nextRole,
      email_verified: emailVerified || existingByEmail.email_verified,
    };
  }

  const role: 'user' | 'operator' | 'admin' = appRole || 'user';
  // Supabase-managed user placeholder hash (cannot match scrypt verification directly)
  db.prepare(
    `INSERT INTO users (id, name, email, phone, password_hash, role, email_verified, notification_prefs, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'supabase_managed', ?, ?, ?, ?, ?)`
  ).run(supaUser.id, name, email, phone, role, emailVerified, prefs, now, now);

  return {
    id: supaUser.id,
    name,
    email,
    phone,
    role,
    email_verified: emailVerified,
    notification_prefs: prefs,
    created_at: now,
  };
}

export async function verifySupabaseJwt(rawToken: string): Promise<{
  supaUser: SupabaseAuthUser;
  localUser: LocalAuthUserRow;
} | null> {
  // Fast exit for non-JWT local hex tokens
  if (!rawToken.includes('.')) return null;
  const client = createSupabasePublicClient();
  if (!client) return null;

  try {
    const { data, error } = await client.auth.getUser(rawToken);
    if (error || !data.user) return null;
    const localUser = ensureLocalUserFromSupabase(data.user);
    return { supaUser: data.user, localUser };
  } catch {
    return null;
  }
}

export async function mirrorRecordToSupabase(
  table: string,
  payload: Record<string, unknown> | Array<Record<string, unknown>>,
  opts: { userToken?: string; onConflict?: string } = {}
): Promise<{ ok: boolean; error?: string }> {
  const client = createSupabaseAdminClient() || (opts.userToken ? createSupabaseUserClient(opts.userToken) : null);
  if (!client) return { ok: false, error: 'Supabase client unavailable for this request.' };
  try {
    const { error } = await client
      .from(table)
      .upsert(payload, opts.onConflict ? { onConflict: opts.onConflict } : undefined);
    if (error) {
      if (!error.message.includes('PGRST205') && !error.message.includes('schema cache')) {
        console.warn(`[Supabase mirror] upsert to ${table} failed: ${error.message}`);
      }
      return { ok: false, error: error.message };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Supabase upsert failed' };
  }
}

export async function updateRecordInSupabase(
  table: string,
  match: Record<string, string>,
  values: Record<string, unknown>,
  opts: { userToken?: string } = {}
): Promise<{ ok: boolean; error?: string }> {
  const client = createSupabaseAdminClient() || (opts.userToken ? createSupabaseUserClient(opts.userToken) : null);
  if (!client) return { ok: false, error: 'Supabase client unavailable for this request.' };
  try {
    let query = client.from(table).update(values);
    for (const [col, val] of Object.entries(match)) {
      query = query.eq(col, val);
    }
    const { error } = await query;
    if (error) {
      if (!error.message.includes('PGRST205') && !error.message.includes('schema cache')) {
        console.warn(`[Supabase mirror] update on ${table} failed: ${error.message}`);
      }
      return { ok: false, error: error.message };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Supabase update failed' };
  }
}

export async function deleteRecordInSupabase(
  table: string,
  match: Record<string, string>,
  opts: { userToken?: string } = {}
): Promise<void> {
  const client = createSupabaseAdminClient() || (opts.userToken ? createSupabaseUserClient(opts.userToken) : null);
  if (!client) return;
  try {
    let query = client.from(table).delete();
    for (const [col, val] of Object.entries(match)) {
      query = query.eq(col, val);
    }
    await query;
  } catch {
    // Non-blocking
  }
}

export async function syncStationsBatchToSupabase(limit = 1000): Promise<{
  ok: boolean;
  upserted: number;
  message: string;
}> {
  const probe = await probeSupabaseStatus(true);
  if (!probe.configured || !probe.authReachable) {
    return { ok: false, upserted: 0, message: probe.message };
  }
  if (!probe.schemaReady) {
    return {
      ok: false,
      upserted: 0,
      message: 'Supabase tables are not created yet. Run supabase/setup_all.sql in the Supabase SQL Editor first.',
    };
  }
  const admin = createSupabaseAdminClient();
  if (!admin) {
    return {
      ok: false,
      upserted: 0,
      message:
        'SUPABASE_SERVICE_ROLE_KEY is required on the server to bypass RLS and push verified station records to Supabase.',
    };
  }

  const rows = db
    .prepare(
      `SELECT id, external_id, name, lat, lng, address, city, district, state, state_code, pincode,
              operator_name, access_type, verification_status, location_quality, source,
              supports_voltpath_booking, availability_mode, max_power_kw_cached,
              connector_types_cached, has_ac, has_dc, is_active
       FROM stations
       WHERE is_active = 1 AND location_quality = 'ok' AND verification_status = 'verified'
       LIMIT ?`
    )
    .all(limit) as Array<Record<string, unknown>>;

  let totalUpserted = 0;
  for (let i = 0; i < rows.length; i += 250) {
    const chunk = rows.slice(i, i + 250).map((s) => ({
      external_key: String(s.external_id || s.id),
      name: String(s.name),
      latitude: Number(s.lat),
      longitude: Number(s.lng),
      address: String(s.address || ''),
      city: String(s.city || ''),
      district: String(s.district || ''),
      state: String(s.state || ''),
      state_code: String(s.state_code || ''),
      postal_code: String(s.pincode || ''),
      operator_name: String(s.operator_name || 'Independent Operator'),
      access_type: String(s.access_type || 'public') === 'restricted' ? 'semi_public' : String(s.access_type || 'public'),
      verification_status: 'verified',
      location_quality: 'ok',
      primary_source: String(s.source || 'bee_ev_yatra'),
      supports_voltpath_booking: Boolean(s.supports_voltpath_booking),
      availability_mode: String(s.availability_mode || 'unavailable'),
      max_power_kw: Number(s.max_power_kw_cached || 0),
      connector_types: String(s.connector_types_cached || '')
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean),
      has_ac: Boolean(s.has_ac),
      has_dc: Boolean(s.has_dc),
      is_active: true,
    }));

    const { error } = await admin
      .from('charging_stations')
      .upsert(chunk, { onConflict: 'external_key' });
    if (error) {
      return {
        ok: false,
        upserted: totalUpserted,
        message: `Supabase upsert stopped after ${totalUpserted} stations: ${error.message}`,
      };
    }
    totalUpserted += chunk.length;
  }

  clearSupabaseProbeCache();
  return {
    ok: true,
    upserted: totalUpserted,
    message: `Synced ${totalUpserted.toLocaleString('en-IN')} verified Indian EV stations to Supabase (${probe.projectId}).`,
  };
}
