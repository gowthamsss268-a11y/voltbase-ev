import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import path from 'node:path';
import { INDIAN_STATES_AND_UTS } from './india-geography.ts';

const DB_PATH = process.env.VOLTPATH_DB_PATH
  ? path.resolve(process.cwd(), process.env.VOLTPATH_DB_PATH)
  : path.resolve(process.cwd(), 'voltpath.db');
export const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA busy_timeout = 5000;');
db.exec('PRAGMA synchronous = NORMAL;');
db.exec('PRAGMA cache_size = -32000;'); // 32MB SQLite page cache for national spatial queries

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, hashHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hashHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function ensureColumn(table: string, column: string, definition: string) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

export function initializeDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      phone TEXT DEFAULT '',
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('user', 'operator', 'admin')),
      email_verified INTEGER NOT NULL DEFAULT 0,
      notification_prefs TEXT NOT NULL DEFAULT '{"bookingReminders":true,"availabilityAlerts":true,"promotions":false}',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      token_hash TEXT NOT NULL UNIQUE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      supabase_access_token TEXT DEFAULT '',
      supabase_refresh_token TEXT DEFAULT '',
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS password_resets (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      used INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS operators (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      code TEXT NOT NULL UNIQUE,
      ownership TEXT DEFAULT '',
      website TEXT DEFAULT '',
      support_phone TEXT DEFAULT '',
      ocpi_supported INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS state_boundaries (
      code TEXT PRIMARY KEY,
      iso TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL UNIQUE,
      region_type TEXT NOT NULL CHECK(region_type IN ('state', 'ut')),
      center_lat REAL NOT NULL,
      center_lng REAL NOT NULL,
      north REAL NOT NULL,
      south REAL NOT NULL,
      east REAL NOT NULL,
      west REAL NOT NULL
    );

    CREATE TABLE IF NOT EXISTS district_boundaries (
      id TEXT PRIMARY KEY,
      state_name TEXT NOT NULL,
      state_code TEXT DEFAULT '',
      district_name TEXT NOT NULL,
      station_count INTEGER NOT NULL DEFAULT 0,
      center_lat REAL NOT NULL,
      center_lng REAL NOT NULL,
      north REAL NOT NULL,
      south REAL NOT NULL,
      east REAL NOT NULL,
      west REAL NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS stations (
      id TEXT PRIMARY KEY,
      external_id TEXT DEFAULT '',
      source TEXT NOT NULL,
      name TEXT NOT NULL,
      operator_id TEXT REFERENCES operators(id),
      operator_name TEXT NOT NULL,
      address TEXT NOT NULL,
      city TEXT NOT NULL,
      district TEXT DEFAULT '',
      state TEXT NOT NULL,
      state_code TEXT DEFAULT '',
      pincode TEXT NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      ownership TEXT DEFAULT '',
      access_type TEXT NOT NULL DEFAULT 'public' CHECK(access_type IN ('public','semi_public','private')),
      operating_hours TEXT DEFAULT '',
      amenities_json TEXT NOT NULL DEFAULT '[]',
      pricing_text TEXT DEFAULT '',
      pricing_verified INTEGER NOT NULL DEFAULT 0,
      pricing_per_kwh_inr REAL,
      contact_phone TEXT DEFAULT '',
      operator_booking_url TEXT DEFAULT '',
      supports_voltpath_booking INTEGER NOT NULL DEFAULT 0,
      availability_mode TEXT NOT NULL DEFAULT 'unavailable' CHECK(availability_mode IN ('voltpath_slots','live_ocpi','unavailable')),
      verification_status TEXT NOT NULL DEFAULT 'verified' CHECK(verification_status IN ('verified','unverified','inactive')),
      location_quality TEXT NOT NULL DEFAULT 'ok' CHECK(location_quality IN ('ok','suspect','invalid')),
      vehicle_classes_json TEXT NOT NULL DEFAULT '[]',
      max_power_kw_cached REAL NOT NULL DEFAULT 0,
      connector_types_cached TEXT NOT NULL DEFAULT '',
      has_ac INTEGER NOT NULL DEFAULT 0,
      has_dc INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      source_updated_at TEXT DEFAULT '',
      import_date TEXT DEFAULT '',
      last_synced_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS station_sources (
      id TEXT PRIMARY KEY,
      station_id TEXT NOT NULL REFERENCES stations(id) ON DELETE CASCADE,
      source_key TEXT NOT NULL,
      source_record_id TEXT NOT NULL,
      source_url TEXT DEFAULT '',
      source_update_date TEXT DEFAULT '',
      import_date TEXT NOT NULL,
      raw_metadata_json TEXT DEFAULT '{}'
    );

    CREATE TABLE IF NOT EXISTS evse_connectors (
      id TEXT PRIMARY KEY,
      station_id TEXT NOT NULL REFERENCES stations(id) ON DELETE CASCADE,
      evse_uid TEXT NOT NULL,
      connector_number INTEGER NOT NULL,
      connector_type TEXT NOT NULL,
      current_type TEXT NOT NULL CHECK(current_type IN ('AC','DC')),
      max_power_kw REAL NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('available','occupied','reserved','out_of_service','unknown','stale')),
      status_source TEXT NOT NULL,
      last_updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS availability_records (
      id TEXT PRIMARY KEY,
      connector_id TEXT NOT NULL REFERENCES evse_connectors(id) ON DELETE CASCADE,
      station_id TEXT NOT NULL REFERENCES stations(id) ON DELETE CASCADE,
      provider TEXT NOT NULL DEFAULT 'voltpath_canonical',
      status TEXT NOT NULL CHECK(status IN ('available','occupied','reserved','out_of_service','unknown','stale')),
      status_source TEXT NOT NULL,
      freshness_status TEXT NOT NULL DEFAULT 'unavailable' CHECK(freshness_status IN ('live','recent','stale','unavailable')),
      recorded_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS vehicles (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      brand TEXT NOT NULL,
      model TEXT NOT NULL,
      category TEXT NOT NULL,
      registration_number TEXT DEFAULT '',
      battery_capacity_kwh REAL,
      compatible_connectors_json TEXT NOT NULL DEFAULT '[]',
      max_charging_kw REAL,
      is_default INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS charging_slots (
      id TEXT PRIMARY KEY,
      station_id TEXT NOT NULL REFERENCES stations(id) ON DELETE CASCADE,
      connector_id TEXT NOT NULL REFERENCES evse_connectors(id) ON DELETE CASCADE,
      slot_date TEXT NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'available' CHECK(status IN ('available','reserved','blocked','expired')),
      updated_at TEXT NOT NULL,
      UNIQUE (connector_id, slot_date, start_time)
    );

    CREATE TABLE IF NOT EXISTS bookings (
      id TEXT PRIMARY KEY,
      booking_reference TEXT NOT NULL UNIQUE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      station_id TEXT NOT NULL REFERENCES stations(id),
      connector_id TEXT NOT NULL REFERENCES evse_connectors(id),
      vehicle_id TEXT REFERENCES vehicles(id) ON DELETE SET NULL,
      slot_date TEXT NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      duration_minutes INTEGER NOT NULL,
      estimated_kwh REAL,
      estimated_amount_inr REAL,
      pricing_verified INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'confirmed' CHECK(status IN ('pending','confirmed','cancelled','completed','failed','expired')),
      cancellation_reason TEXT DEFAULT '',
      cancelled_at TEXT,
      idempotency_key TEXT,
      updated_at TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      booking_id TEXT NOT NULL UNIQUE REFERENCES bookings(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      environment TEXT NOT NULL DEFAULT 'test_sandbox',
      provider TEXT NOT NULL DEFAULT 'VoltPath Test Checkout',
      amount_inr REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'INR',
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','paid_test','failed','refunded_test')),
      reference_id TEXT NOT NULL,
      idempotency_key TEXT,
      failure_reason TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS booking_events (
      id TEXT PRIMARY KEY,
      booking_id TEXT NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
      actor_user_id TEXT,
      event_type TEXT NOT NULL,
      previous_status TEXT DEFAULT '',
      new_status TEXT DEFAULT '',
      metadata_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS favourites (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      station_id TEXT NOT NULL REFERENCES stations(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      PRIMARY KEY (user_id, station_id)
    );

    CREATE TABLE IF NOT EXISTS data_sources (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      provider_key TEXT NOT NULL UNIQUE,
      category TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('connected','unconfigured','error','partial')),
      last_attempted_at TEXT,
      last_succeeded_at TEXT,
      last_error TEXT DEFAULT '',
      records_count INTEGER NOT NULL DEFAULT 0,
      freshness_note TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS import_jobs (
      id TEXT PRIMARY KEY,
      source_key TEXT NOT NULL,
      triggered_by_user_id TEXT,
      status TEXT NOT NULL CHECK(status IN ('succeeded','partial','failed')),
      records_fetched INTEGER NOT NULL DEFAULT 0,
      records_upserted INTEGER NOT NULL DEFAULT 0,
      records_failed INTEGER NOT NULL DEFAULT 0,
      error_summary TEXT DEFAULT '',
      started_at TEXT NOT NULL,
      finished_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS import_quarantine (
      id TEXT PRIMARY KEY,
      source_key TEXT NOT NULL,
      job_id TEXT DEFAULT '',
      raw_name TEXT DEFAULT '',
      raw_state TEXT DEFAULT '',
      raw_city TEXT DEFAULT '',
      raw_lat TEXT DEFAULT '',
      raw_lng TEXT DEFAULT '',
      reason TEXT NOT NULL,
      raw_payload_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','resolved','dismissed')),
      resolution_note TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS duplicate_candidates (
      id TEXT PRIMARY KEY,
      station_a_id TEXT NOT NULL REFERENCES stations(id) ON DELETE CASCADE,
      station_b_id TEXT NOT NULL REFERENCES stations(id) ON DELETE CASCADE,
      distance_meters INTEGER NOT NULL,
      match_reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','keep_both','archived_b','dismissed')),
      resolved_by_user_id TEXT,
      resolved_at TEXT,
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS station_verification_logs (
      id TEXT PRIMARY KEY,
      station_id TEXT NOT NULL REFERENCES stations(id) ON DELETE CASCADE,
      previous_status TEXT DEFAULT '',
      new_status TEXT NOT NULL,
      verified_by_user_id TEXT,
      reason TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );
  `);

  // Safe idempotent column migrations for pre-existing voltpath.db
  ensureColumn('sessions', 'supabase_access_token', "TEXT DEFAULT ''");
  ensureColumn('sessions', 'supabase_refresh_token', "TEXT DEFAULT ''");
  ensureColumn('operators', 'ownership', "TEXT DEFAULT ''");
  ensureColumn('stations', 'district', "TEXT DEFAULT ''");
  ensureColumn('stations', 'state_code', "TEXT DEFAULT ''");
  ensureColumn('stations', 'ownership', "TEXT DEFAULT ''");
  ensureColumn('stations', 'location_quality', "TEXT NOT NULL DEFAULT 'ok'");
  ensureColumn('stations', 'vehicle_classes_json', "TEXT NOT NULL DEFAULT '[]'");
  ensureColumn('stations', 'max_power_kw_cached', 'REAL NOT NULL DEFAULT 0');
  ensureColumn('stations', 'connector_types_cached', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('stations', 'has_ac', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('stations', 'has_dc', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('stations', 'source_updated_at', "TEXT DEFAULT ''");
  ensureColumn('stations', 'import_date', "TEXT DEFAULT ''");
  ensureColumn('availability_records', 'provider', "TEXT NOT NULL DEFAULT 'voltpath_canonical'");
  ensureColumn('availability_records', 'freshness_status', "TEXT NOT NULL DEFAULT 'unavailable'");
  ensureColumn('bookings', 'idempotency_key', 'TEXT');
  ensureColumn('bookings', 'updated_at', "TEXT DEFAULT ''");
  ensureColumn('payments', 'idempotency_key', 'TEXT');

  // Upgrade legacy bookings CHECK constraint if it predates pending/failed/expired states
  const bookingSchema = db
    .prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'bookings'`)
    .get() as { sql?: string } | undefined;
  if (bookingSchema?.sql && !bookingSchema.sql.includes("'expired'")) {
    db.exec('PRAGMA foreign_keys = OFF;');
    db.exec('BEGIN;');
    try {
      db.exec(`
        CREATE TABLE bookings_v2 (
          id TEXT PRIMARY KEY,
          booking_reference TEXT NOT NULL UNIQUE,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          station_id TEXT NOT NULL REFERENCES stations(id),
          connector_id TEXT NOT NULL REFERENCES evse_connectors(id),
          vehicle_id TEXT REFERENCES vehicles(id) ON DELETE SET NULL,
          slot_date TEXT NOT NULL,
          start_time TEXT NOT NULL,
          end_time TEXT NOT NULL,
          duration_minutes INTEGER NOT NULL,
          estimated_kwh REAL,
          estimated_amount_inr REAL,
          pricing_verified INTEGER NOT NULL DEFAULT 0,
          status TEXT NOT NULL DEFAULT 'confirmed' CHECK(status IN ('pending','confirmed','cancelled','completed','failed','expired')),
          cancellation_reason TEXT DEFAULT '',
          cancelled_at TEXT,
          idempotency_key TEXT,
          updated_at TEXT DEFAULT '',
          created_at TEXT NOT NULL
        );
        INSERT INTO bookings_v2 (
          id, booking_reference, user_id, station_id, connector_id, vehicle_id,
          slot_date, start_time, end_time, duration_minutes, estimated_kwh,
          estimated_amount_inr, pricing_verified, status, cancellation_reason,
          cancelled_at, idempotency_key, updated_at, created_at
        )
        SELECT
          id, booking_reference, user_id, station_id, connector_id, vehicle_id,
          slot_date, start_time, end_time, duration_minutes, estimated_kwh,
          estimated_amount_inr, pricing_verified, status, cancellation_reason,
          cancelled_at, idempotency_key, updated_at, created_at
        FROM bookings;
        DROP TABLE bookings;
        ALTER TABLE bookings_v2 RENAME TO bookings;
      `);
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }
  }

  // Spatial, analytical, and concurrency-enforcing indexes
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_stations_coords ON stations(lat, lng);
    CREATE INDEX IF NOT EXISTS idx_stations_valid_coords ON stations(is_active, location_quality, lat, lng);
    CREATE INDEX IF NOT EXISTS idx_stations_city_state ON stations(city, state);
    CREATE INDEX IF NOT EXISTS idx_stations_state_district ON stations(state, district, city);
    CREATE INDEX IF NOT EXISTS idx_stations_source_verif ON stations(source, verification_status);
    CREATE INDEX IF NOT EXISTS idx_stations_power_flags ON stations(is_active, location_quality, max_power_kw_cached, has_dc, has_ac);
    CREATE INDEX IF NOT EXISTS idx_connectors_station ON evse_connectors(station_id);
    CREATE INDEX IF NOT EXISTS idx_station_sources_station ON station_sources(station_id);
    CREATE INDEX IF NOT EXISTS idx_charging_slots_station ON charging_slots(station_id, slot_date);
    CREATE INDEX IF NOT EXISTS idx_bookings_user ON bookings(user_id);
    CREATE INDEX IF NOT EXISTS idx_bookings_slot ON bookings(connector_id, slot_date, start_time);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_bookings_active_slot_unique ON bookings(connector_id, slot_date, start_time) WHERE status IN ('pending', 'confirmed');
    CREATE UNIQUE INDEX IF NOT EXISTS idx_bookings_idempotency ON bookings(user_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_idempotency ON payments(user_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_booking_events_booking ON booking_events(booking_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_quarantine_status ON import_quarantine(status);
    CREATE INDEX IF NOT EXISTS idx_duplicates_status ON duplicate_candidates(status);
    CREATE INDEX IF NOT EXISTS idx_verification_logs_station ON station_verification_logs(station_id);

    -- Schema compatibility views mirroring national architecture entity names
    CREATE VIEW IF NOT EXISTS charging_stations AS SELECT * FROM stations;
    CREATE VIEW IF NOT EXISTS evses AS
      SELECT DISTINCT station_id, evse_uid, status, last_updated_at FROM evse_connectors;
    CREATE VIEW IF NOT EXISTS connectors AS SELECT * FROM evse_connectors;
    CREATE VIEW IF NOT EXISTS station_import_jobs AS SELECT * FROM import_jobs;
    CREATE VIEW IF NOT EXISTS station_import_errors AS SELECT * FROM import_quarantine;
  `);

  seedStateBoundaries();
  seedInitialData();
  backfillStationCachedMetadata();
}

function seedStateBoundaries() {
  const stmt = db.prepare(`
    INSERT INTO state_boundaries (code, iso, name, region_type, center_lat, center_lng, north, south, east, west)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(code) DO UPDATE SET
      iso = excluded.iso,
      name = excluded.name,
      region_type = excluded.region_type,
      center_lat = excluded.center_lat,
      center_lng = excluded.center_lng,
      north = excluded.north,
      south = excluded.south,
      east = excluded.east,
      west = excluded.west
  `);
  db.exec('BEGIN');
  try {
    for (const r of INDIAN_STATES_AND_UTS) {
      stmt.run(r.code, r.iso, r.name, r.type, r.centerLat, r.centerLng, r.north, r.south, r.east, r.west);
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function rebuildDistrictBoundaries() {
  const now = new Date().toISOString();
  db.exec('BEGIN');
  try {
    db.exec('DELETE FROM district_boundaries');
    db.prepare(`
      INSERT INTO district_boundaries (
        id, state_name, state_code, district_name, station_count, center_lat, center_lng, north, south, east, west, updated_at
      )
      SELECT
        lower(replace(trim(state) || '__' || trim(district), ' ', '_')),
        MAX(trim(state)),
        MAX(state_code),
        MAX(trim(district)),
        COUNT(*),
        AVG(lat),
        AVG(lng),
        MAX(lat),
        MIN(lat),
        MAX(lng),
        MIN(lng),
        ?
      FROM stations
      WHERE is_active = 1 AND location_quality = 'ok' AND trim(district) != ''
      GROUP BY lower(trim(state)), lower(trim(district))
    `).run(now);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

function backfillStationCachedMetadata() {
  const missing = (
    db.prepare(`SELECT COUNT(*) as c FROM stations WHERE max_power_kw_cached = 0 AND EXISTS (SELECT 1 FROM evse_connectors c WHERE c.station_id = stations.id AND c.max_power_kw > 0)`).get() as {
      c: number;
    }
  ).c;
  if (missing === 0) return;

  db.exec(`
    UPDATE stations SET
      max_power_kw_cached = COALESCE((SELECT MAX(c.max_power_kw) FROM evse_connectors c WHERE c.station_id = stations.id), 0),
      has_ac = CASE WHEN EXISTS (SELECT 1 FROM evse_connectors c WHERE c.station_id = stations.id AND c.current_type = 'AC') THEN 1 ELSE 0 END,
      has_dc = CASE WHEN EXISTS (SELECT 1 FROM evse_connectors c WHERE c.station_id = stations.id AND c.current_type = 'DC') THEN 1 ELSE 0 END,
      connector_types_cached = COALESCE((SELECT GROUP_CONCAT(DISTINCT c.connector_type) FROM evse_connectors c WHERE c.station_id = stations.id), '')
    WHERE max_power_kw_cached = 0;
  `);
}

function seedInitialData() {
  const now = new Date().toISOString();

  // Ensure VoltPath Partner Network operator exists for slot-bookable hubs
  db.prepare(
    `INSERT OR IGNORE INTO operators (id, name, code, ownership, website, support_phone, ocpi_supported, created_at)
     VALUES ('op-vp', 'VoltPath Partner Network', 'VOLTPATH', 'private', 'https://voltpath.in', '+91-80-4568-9000', 1, ?)`
  ).run(now);

  // Only seed VoltPath's own bookable partner hubs when database is fresh.
  // Public third-party stations come strictly from genuine ingested datasets (BEE Oct 2025, Open Charge Map, ODbL datasets).
  const canonicalCount = (
    db.prepare(`SELECT COUNT(*) as c FROM stations WHERE source = 'voltpath_canonical'`).get() as { c: number }
  ).c;

  if (canonicalCount === 0) {
    const partnerHubs = [
      {
        id: 'stn-blr-indiranagar',
        external_id: 'VP-BLR-001',
        name: 'VoltPath Hub — Indiranagar 100ft Road',
        address: 'Plot 412, 100 Feet Road, HAL 2nd Stage, Indiranagar',
        city: 'Bengaluru',
        district: 'Bengaluru Urban',
        state: 'Karnataka',
        state_code: 'KA',
        pincode: '560038',
        lat: 12.9784,
        lng: 77.6408,
        amenities: ['Covered Bays', 'Cafe Lounge', 'Restrooms', 'Wi-Fi', '24x7 Security'],
        pricing_text: '₹18.50 / kWh (incl. GST)',
        pricing_per_kwh_inr: 18.5,
        contact_phone: '+91-80-4568-9001',
        connectors: [
          { id: 'con-blr-1a', uid: 'IN-VP-BLR01-E1', num: 1, type: 'CCS2', current: 'DC', kw: 60, status: 'available' },
          { id: 'con-blr-1b', uid: 'IN-VP-BLR01-E2', num: 2, type: 'CCS2', current: 'DC', kw: 60, status: 'occupied' },
          { id: 'con-blr-1c', uid: 'IN-VP-BLR01-E3', num: 3, type: 'Type 2', current: 'AC', kw: 22, status: 'available' },
        ],
      },
      {
        id: 'stn-blr-whitefield',
        external_id: 'VP-BLR-002',
        name: 'VoltPath Plaza — Whitefield ITPL Main Road',
        address: 'ITPL Main Road, Brookefield, Whitefield',
        city: 'Bengaluru',
        district: 'Bengaluru Urban',
        state: 'Karnataka',
        state_code: 'KA',
        pincode: '560066',
        lat: 12.9855,
        lng: 77.7362,
        amenities: ['Solar Canopy', 'Restrooms', 'Food Court Nearby', 'CCTV'],
        pricing_text: '₹19.00 / kWh (incl. GST)',
        pricing_per_kwh_inr: 19.0,
        contact_phone: '+91-80-4568-9002',
        connectors: [
          { id: 'con-blr-2a', uid: 'IN-VP-BLR02-E1', num: 1, type: 'CCS2', current: 'DC', kw: 120, status: 'available' },
          { id: 'con-blr-2b', uid: 'IN-VP-BLR02-E2', num: 2, type: 'CCS2', current: 'DC', kw: 120, status: 'available' },
          { id: 'con-blr-2c', uid: 'IN-VP-BLR02-E3', num: 3, type: 'CHAdeMO', current: 'DC', kw: 50, status: 'out_of_service' },
        ],
      },
      {
        id: 'stn-mum-bkc',
        external_id: 'VP-MUM-001',
        name: 'VoltPath SuperHub — Bandra Kurla Complex (BKC)',
        address: 'G Block, Near Jio World Drive Service Road, Bandra East',
        city: 'Mumbai',
        district: 'Mumbai Suburban',
        state: 'Maharashtra',
        state_code: 'MH',
        pincode: '400051',
        lat: 19.0652,
        lng: 72.8686,
        amenities: ['Valet Assist', 'Covered Bays', 'Lounge', 'Restrooms', 'Wi-Fi'],
        pricing_text: '₹21.00 / kWh (incl. GST)',
        pricing_per_kwh_inr: 21.0,
        contact_phone: '+91-22-4890-2201',
        connectors: [
          { id: 'con-mum-1a', uid: 'IN-VP-MUM01-E1', num: 1, type: 'CCS2', current: 'DC', kw: 150, status: 'available' },
          { id: 'con-mum-1b', uid: 'IN-VP-MUM01-E2', num: 2, type: 'CCS2', current: 'DC', kw: 60, status: 'available' },
          { id: 'con-mum-1c', uid: 'IN-VP-MUM01-E3', num: 3, type: 'Type 2', current: 'AC', kw: 22, status: 'reserved' },
        ],
      },
      {
        id: 'stn-pune-expwy',
        external_id: 'VP-PUN-001',
        name: 'VoltPath Expressway Plaza — Khalapur Food Mall',
        address: 'Mumbai–Pune Expressway KM 36, Khalapur',
        city: 'Khopoli',
        district: 'Raigad',
        state: 'Maharashtra',
        state_code: 'MH',
        pincode: '410202',
        lat: 18.8295,
        lng: 73.2797,
        amenities: ['Highway Restrooms', 'Food Plaza', 'Solar Canopy', '24x7 Security'],
        pricing_text: '₹20.00 / kWh (incl. GST)',
        pricing_per_kwh_inr: 20.0,
        contact_phone: '+91-22-4890-2219',
        connectors: [
          { id: 'con-pun-1a', uid: 'IN-VP-EXP01-E1', num: 1, type: 'CCS2', current: 'DC', kw: 120, status: 'available' },
          { id: 'con-pun-1b', uid: 'IN-VP-EXP01-E2', num: 2, type: 'CCS2', current: 'DC', kw: 120, status: 'available' },
          { id: 'con-pun-1c', uid: 'IN-VP-EXP01-E3', num: 3, type: 'CCS2', current: 'DC', kw: 60, status: 'occupied' },
        ],
      },
      {
        id: 'stn-pune-hinjewadi',
        external_id: 'VP-PUN-002',
        name: 'VoltPath Hub — Hinjewadi Phase 2 Tech Corridor',
        address: 'Phase 2 Rajiv Gandhi Infotech Park, Hinjewadi',
        city: 'Pune',
        district: 'Pune',
        state: 'Maharashtra',
        state_code: 'MH',
        pincode: '411057',
        lat: 18.5913,
        lng: 73.7389,
        amenities: ['Covered Bays', 'Cafe', 'Wi-Fi'],
        pricing_text: '₹17.80 / kWh (incl. GST)',
        pricing_per_kwh_inr: 17.8,
        contact_phone: '+91-20-6721-4100',
        connectors: [
          { id: 'con-pun-2a', uid: 'IN-VP-PUN02-E1', num: 1, type: 'CCS2', current: 'DC', kw: 60, status: 'available' },
          { id: 'con-pun-2b', uid: 'IN-VP-PUN02-E2', num: 2, type: 'Type 2', current: 'AC', kw: 22, status: 'available' },
        ],
      },
      {
        id: 'stn-del-cyberhub',
        external_id: 'VP-NCR-001',
        name: 'VoltPath Hub — DLF CyberHub Gurugram',
        address: 'DLF Cyber City Phase 2, NH-48 Service Lane, Gurugram',
        city: 'Gurugram',
        district: 'Gurugram',
        state: 'Haryana',
        state_code: 'HR',
        pincode: '122002',
        lat: 28.495,
        lng: 77.0895,
        amenities: ['Covered Parking', 'Dining & Cafe', 'Restrooms', 'CCTV'],
        pricing_text: '₹18.00 / kWh (incl. GST)',
        pricing_per_kwh_inr: 18.0,
        contact_phone: '+91-124-410-8800',
        connectors: [
          { id: 'con-del-1a', uid: 'IN-VP-NCR01-E1', num: 1, type: 'CCS2', current: 'DC', kw: 120, status: 'available' },
          { id: 'con-del-1b', uid: 'IN-VP-NCR01-E2', num: 2, type: 'CCS2', current: 'DC', kw: 60, status: 'available' },
          { id: 'con-del-1c', uid: 'IN-VP-NCR01-E3', num: 3, type: 'Type 2', current: 'AC', kw: 11, status: 'available' },
        ],
      },
      {
        id: 'stn-hyd-hitec',
        external_id: 'VP-HYD-001',
        name: 'VoltPath Hub — HITEC City Mindspace',
        address: 'Mindspace Madhapur Road, HITEC City',
        city: 'Hyderabad',
        district: 'Rangareddy',
        state: 'Telangana',
        state_code: 'TS',
        pincode: '500081',
        lat: 17.4435,
        lng: 78.3772,
        amenities: ['Covered Bays', 'Cafe', 'Restrooms', 'Wi-Fi'],
        pricing_text: '₹17.50 / kWh (incl. GST)',
        pricing_per_kwh_inr: 17.5,
        contact_phone: '+91-40-4912-3000',
        connectors: [
          { id: 'con-hyd-1a', uid: 'IN-VP-HYD01-E1', num: 1, type: 'CCS2', current: 'DC', kw: 60, status: 'available' },
          { id: 'con-hyd-1b', uid: 'IN-VP-HYD01-E2', num: 2, type: 'CCS2', current: 'DC', kw: 60, status: 'available' },
          { id: 'con-hyd-1c', uid: 'IN-VP-HYD01-E3', num: 3, type: 'GB/T', current: 'DC', kw: 30, status: 'available' },
        ],
      },
      {
        id: 'stn-chn-omr',
        external_id: 'VP-CHN-001',
        name: 'VoltPath Hub — OMR Tidel Park Corridor',
        address: 'Rajiv Gandhi Salai (OMR), Taramani',
        city: 'Chennai',
        district: 'Chennai',
        state: 'Tamil Nadu',
        state_code: 'TN',
        pincode: '600113',
        lat: 12.9896,
        lng: 80.2491,
        amenities: ['Solar Canopy', 'Restrooms', '24x7 Security'],
        pricing_text: '₹18.20 / kWh (incl. GST)',
        pricing_per_kwh_inr: 18.2,
        contact_phone: '+91-44-4209-7700',
        connectors: [
          { id: 'con-chn-1a', uid: 'IN-VP-CHN01-E1', num: 1, type: 'CCS2', current: 'DC', kw: 60, status: 'available' },
          { id: 'con-chn-1b', uid: 'IN-VP-CHN01-E2', num: 2, type: 'Type 2', current: 'AC', kw: 22, status: 'available' },
        ],
      },
      {
        id: 'stn-ahm-sg',
        external_id: 'VP-AHM-001',
        name: 'VoltPath Hub — SG Highway Prahlad Nagar',
        address: 'Sarkhej–Gandhinagar Highway, Prahlad Nagar',
        city: 'Ahmedabad',
        district: 'Ahmedabad',
        state: 'Gujarat',
        state_code: 'GJ',
        pincode: '380015',
        lat: 23.012,
        lng: 72.507,
        amenities: ['Covered Bays', 'Cafe', 'Restrooms'],
        pricing_text: '₹17.00 / kWh (incl. GST)',
        pricing_per_kwh_inr: 17.0,
        contact_phone: '+91-79-4008-1122',
        connectors: [
          { id: 'con-ahm-1a', uid: 'IN-VP-AHM01-E1', num: 1, type: 'CCS2', current: 'DC', kw: 60, status: 'available' },
          { id: 'con-ahm-1b', uid: 'IN-VP-AHM01-E2', num: 2, type: 'Type 2', current: 'AC', kw: 22, status: 'available' },
        ],
      },
      {
        id: 'stn-koc-mg',
        external_id: 'VP-KOC-001',
        name: 'VoltPath Hub — Edappally Kochi Bypass',
        address: 'NH-66 Bypass Junction, Edappally',
        city: 'Kochi',
        district: 'Ernakulam',
        state: 'Kerala',
        state_code: 'KL',
        pincode: '682024',
        lat: 10.0261,
        lng: 76.3125,
        amenities: ['Covered Bays', 'Mall Nearby', 'Restrooms'],
        pricing_text: '₹16.50 / kWh (incl. GST)',
        pricing_per_kwh_inr: 16.5,
        contact_phone: '+91-484-409-2211',
        connectors: [
          { id: 'con-koc-1a', uid: 'IN-VP-KOC01-E1', num: 1, type: 'CCS2', current: 'DC', kw: 60, status: 'available' },
          { id: 'con-koc-1b', uid: 'IN-VP-KOC01-E2', num: 2, type: 'Type 2', current: 'AC', kw: 22, status: 'available' },
        ],
      },
    ];

    const insertStation = db.prepare(`
      INSERT OR IGNORE INTO stations (
        id, external_id, source, name, operator_id, operator_name, address, city, district, state, state_code, pincode,
        lat, lng, ownership, access_type, operating_hours, amenities_json, pricing_text, pricing_verified,
        pricing_per_kwh_inr, contact_phone, operator_booking_url, supports_voltpath_booking,
        availability_mode, verification_status, location_quality, vehicle_classes_json,
        max_power_kw_cached, connector_types_cached, has_ac, has_dc, is_active,
        source_updated_at, import_date, last_synced_at, created_at, updated_at
      ) VALUES (?, ?, 'voltpath_canonical', ?, 'op-vp', 'VoltPath Partner Network', ?, ?, ?, ?, ?, ?, ?, ?, 'private', 'public', '24 Hours · 7 Days', ?, ?, 1, ?, ?, '', 1, 'voltpath_slots', 'verified', 'ok', '["car"]', ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)
    `);

    const insertConnector = db.prepare(`
      INSERT OR IGNORE INTO evse_connectors (
        id, station_id, evse_uid, connector_number, connector_type, current_type, max_power_kw,
        status, status_source, last_updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'VoltPath Slot Controller', ?)
    `);

    const insertSource = db.prepare(`
      INSERT OR IGNORE INTO station_sources (
        id, station_id, source_key, source_record_id, source_url, source_update_date, import_date, raw_metadata_json
      ) VALUES (?, ?, 'voltpath_canonical', ?, '', ?, ?, '{}')
    `);

    db.exec('BEGIN');
    try {
      for (const s of partnerHubs) {
        const maxKw = Math.max(...s.connectors.map((c) => c.kw));
        const hasAc = s.connectors.some((c) => c.current === 'AC') ? 1 : 0;
        const hasDc = s.connectors.some((c) => c.current === 'DC') ? 1 : 0;
        const types = Array.from(new Set(s.connectors.map((c) => c.type))).join(',');
        insertStation.run(
          s.id,
          s.external_id,
          s.name,
          s.address,
          s.city,
          s.district,
          s.state,
          s.state_code,
          s.pincode,
          s.lat,
          s.lng,
          JSON.stringify(s.amenities),
          s.pricing_text,
          s.pricing_per_kwh_inr,
          s.contact_phone,
          maxKw,
          types,
          hasAc,
          hasDc,
          now,
          now,
          now,
          now,
          now
        );
        insertSource.run(`src-${s.id}`, s.id, s.external_id, now, now);
        for (const c of s.connectors) {
          insertConnector.run(c.id, s.id, c.uid, c.num, c.type, c.current, c.kw, c.status, now);
        }
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  // Upsert data_sources registry reflecting honest integration states
  const vpCount = (db.prepare(`SELECT COUNT(*) as c FROM stations WHERE source='voltpath_canonical'`).get() as { c: number }).c;
  const beeCount = (db.prepare(`SELECT COUNT(*) as c FROM stations WHERE source='bee_ev_yatra'`).get() as { c: number }).c;
  const ocmCount = (db.prepare(`SELECT COUNT(*) as c FROM stations WHERE source='open_charge_map'`).get() as { c: number }).c;
  const odblCount = (db.prepare(`SELECT COUNT(*) as c FROM stations WHERE source='india_ev_odbl'`).get() as { c: number }).c;
  const hasOcmKey = Boolean(process.env.OPEN_CHARGE_MAP_API_KEY);
  const hasMapsKey = Boolean(process.env.VITE_GOOGLE_MAPS_API_KEY || process.env.GOOGLE_MAPS_API_KEY);

  const upsertDs = db.prepare(`
    INSERT INTO data_sources (
      id, name, provider_key, category, status, last_attempted_at, last_succeeded_at, last_error, records_count, freshness_note
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(provider_key) DO UPDATE SET
      name = excluded.name,
      category = excluded.category,
      records_count = excluded.records_count
  `);

  upsertDs.run(
    'ds-bee',
    'BEE / EV Yatra National Public Charging Dataset (till 26 Oct 2025)',
    'bee_ev_yatra',
    'Official National Public Station Index',
    beeCount > 100 ? 'connected' : 'partial',
    now,
    beeCount > 100 ? now : null,
    beeCount > 100 ? '' : 'Ready for full 29,184-station BEE Oct 2025 import.',
    beeCount,
    'Source: Bureau of Energy Efficiency, Ministry of Power (EV_PCS_Data_29277.pdf)'
  );

  upsertDs.run(
    'ds-voltpath',
    'VoltPath Partner Booking Hubs',
    'voltpath_canonical',
    'Bookable Partner Hubs & Slot Ledger',
    'connected',
    now,
    now,
    '',
    vpCount,
    'Live internal slot reservation ledger active'
  );

  upsertDs.run(
    'ds-odbl',
    'India EV Multi-Source Directory (ODbL 1.0)',
    'india_ev_odbl',
    'Supplementary Open Dataset (OSM / OCM / CPOs)',
    odblCount > 0 ? 'connected' : 'unconfigured',
    odblCount > 0 ? now : null,
    odblCount > 0 ? now : null,
    odblCount > 0 ? '' : 'Available for admin one-click supplementary ODbL import.',
    odblCount,
    'Licensed ODbL 1.0 community dataset (reclaimchennai/india-ev-charging-dataset)'
  );

  upsertDs.run(
    'ds-ocm',
    'Open Charge Map API v3 (India)',
    'open_charge_map',
    'Public Charging Discovery Registry',
    hasOcmKey ? 'connected' : 'unconfigured',
    null,
    null,
    hasOcmKey ? '' : 'OPEN_CHARGE_MAP_API_KEY not configured on server.',
    ocmCount,
    hasOcmKey ? 'Ready for live OCM v3 India sync' : 'Requires OPEN_CHARGE_MAP_API_KEY for live sync'
  );

  upsertDs.run(
    'ds-places',
    'Google Places API (New) — EV Stations',
    'google_places',
    'Live Ephemeral POI Discovery',
    hasMapsKey ? 'connected' : 'unconfigured',
    null,
    null,
    hasMapsKey ? '' : 'Google Maps API key not present on server.',
    0,
    'Ephemeral live search via server proxy (never cached in database)'
  );

  upsertDs.run(
    'ds-ocpi',
    'OCPI 2.2.1 Partner CPO Feeds',
    'ocpi_partner',
    'Real-Time Operator Telemetry',
    'unconfigured',
    null,
    null,
    'No external OCPI partner credentials configured.',
    0,
    'Live connector telemetry unavailable for unintegrated third-party CPOs'
  );

  const hasSupaUrl = Boolean(process.env.SUPABASE_URL);
  const hasSupaAnon = Boolean(process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_PUBLISHABLE_KEY);
  const hasSupaService = Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);
  upsertDs.run(
    'ds-supabase',
    'Supabase PostgreSQL + PostGIS & Auth',
    'supabase_backend',
    'Cloud Database, Auth & Realtime',
    hasSupaUrl && hasSupaService ? 'connected' : hasSupaUrl && hasSupaAnon ? 'partial' : 'unconfigured',
    hasSupaUrl ? now : null,
    hasSupaUrl && hasSupaAnon ? now : null,
    hasSupaUrl && hasSupaService
      ? ''
      : hasSupaUrl && hasSupaAnon
      ? 'Auth connected. Add SUPABASE_SERVICE_ROLE_KEY & run supabase/setup_all.sql for PostGIS table sync.'
      : 'SUPABASE_URL and SUPABASE_ANON_KEY not configured.',
    0,
    hasSupaUrl
      ? `Connected project: ${process.env.SUPABASE_PROJECT_ID || process.env.SUPABASE_URL}`
      : 'Supabase project credentials required'
  );
}
