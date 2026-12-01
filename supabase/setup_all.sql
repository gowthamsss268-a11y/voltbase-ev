-- === 202612010001_voltpath_postgis_schema.sql ===
-- VoltPath National EV Charging Station Infrastructure
-- Supabase PostgreSQL + PostGIS Schema Migration
-- Covers all 28 States and 8 Union Territories of India

CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- ---------------------------------------------------------------------------
-- 1. Geographic Reference: All 28 Indian States and 8 Union Territories
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.indian_regions (
  code TEXT PRIMARY KEY,
  iso TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL UNIQUE,
  region_type TEXT NOT NULL CHECK (region_type IN ('state', 'ut')),
  center_lat DOUBLE PRECISION NOT NULL,
  center_lng DOUBLE PRECISION NOT NULL,
  north DOUBLE PRECISION NOT NULL,
  south DOUBLE PRECISION NOT NULL,
  east DOUBLE PRECISION NOT NULL,
  west DOUBLE PRECISION NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.indian_regions (code, iso, name, region_type, center_lat, center_lng, north, south, east, west) VALUES
  ('AP', 'IN-AP', 'Andhra Pradesh', 'state', 15.9129, 79.7400, 19.16, 12.62, 84.77, 76.76),
  ('AR', 'IN-AR', 'Arunachal Pradesh', 'state', 28.2180, 94.7278, 29.46, 26.64, 97.42, 91.55),
  ('AS', 'IN-AS', 'Assam', 'state', 26.2006, 92.9376, 27.97, 24.13, 96.02, 89.68),
  ('BR', 'IN-BR', 'Bihar', 'state', 25.0961, 85.3131, 27.52, 24.28, 88.29, 83.32),
  ('CT', 'IN-CT', 'Chhattisgarh', 'state', 21.2787, 81.8661, 24.12, 17.78, 84.40, 80.24),
  ('GA', 'IN-GA', 'Goa', 'state', 15.2993, 74.1240, 15.80, 14.89, 74.34, 73.68),
  ('GJ', 'IN-GJ', 'Gujarat', 'state', 22.2587, 71.1924, 24.71, 20.12, 74.48, 68.16),
  ('HR', 'IN-HR', 'Haryana', 'state', 29.0588, 76.0856, 30.92, 27.65, 77.59, 74.46),
  ('HP', 'IN-HP', 'Himachal Pradesh', 'state', 31.1048, 77.1734, 33.24, 30.38, 79.00, 75.59),
  ('JH', 'IN-JH', 'Jharkhand', 'state', 23.6102, 85.2799, 25.35, 21.97, 87.95, 83.33),
  ('KA', 'IN-KA', 'Karnataka', 'state', 15.3173, 75.7139, 18.45, 11.59, 78.59, 74.05),
  ('KL', 'IN-KL', 'Kerala', 'state', 10.8505, 76.2711, 12.79, 8.29, 77.41, 74.86),
  ('MP', 'IN-MP', 'Madhya Pradesh', 'state', 22.9734, 78.6569, 26.87, 21.08, 82.81, 74.03),
  ('MH', 'IN-MH', 'Maharashtra', 'state', 19.7515, 75.7139, 22.03, 15.60, 80.90, 72.65),
  ('MN', 'IN-MN', 'Manipur', 'state', 24.6637, 93.9063, 25.68, 23.83, 94.79, 92.97),
  ('ML', 'IN-ML', 'Meghalaya', 'state', 25.4670, 91.3662, 26.12, 25.03, 92.80, 89.82),
  ('MZ', 'IN-MZ', 'Mizoram', 'state', 23.1645, 92.9376, 24.52, 21.95, 93.44, 92.26),
  ('NL', 'IN-NL', 'Nagaland', 'state', 26.1584, 94.5624, 27.04, 25.20, 95.24, 93.33),
  ('OR', 'IN-OR', 'Odisha', 'state', 20.9517, 85.0985, 22.57, 17.78, 87.49, 81.37),
  ('PB', 'IN-PB', 'Punjab', 'state', 31.1471, 75.3412, 32.51, 29.55, 76.94, 73.88),
  ('RJ', 'IN-RJ', 'Rajasthan', 'state', 27.0238, 74.2179, 30.19, 23.06, 78.27, 69.48),
  ('SK', 'IN-SK', 'Sikkim', 'state', 27.5330, 88.5122, 28.13, 27.08, 88.92, 88.01),
  ('TN', 'IN-TN', 'Tamil Nadu', 'state', 11.1271, 78.6569, 13.56, 8.07, 80.35, 76.23),
  ('TS', 'IN-TS', 'Telangana', 'state', 18.1124, 79.0193, 19.92, 15.83, 81.34, 77.24),
  ('TR', 'IN-TR', 'Tripura', 'state', 23.9408, 91.9882, 24.54, 22.94, 92.34, 91.15),
  ('UP', 'IN-UP', 'Uttar Pradesh', 'state', 26.8467, 80.9462, 30.41, 23.87, 84.64, 77.09),
  ('UK', 'IN-UK', 'Uttarakhand', 'state', 30.0668, 79.0193, 31.46, 28.72, 81.03, 77.57),
  ('WB', 'IN-WB', 'West Bengal', 'state', 22.9868, 87.8550, 27.22, 21.52, 89.88, 85.82),
  ('AN', 'IN-AN', 'Andaman and Nicobar Islands', 'ut', 11.7401, 92.6586, 13.68, 6.75, 93.95, 92.19),
  ('CH', 'IN-CH', 'Chandigarh', 'ut', 30.7333, 76.7794, 30.80, 30.67, 76.85, 76.70),
  ('DN', 'IN-DN', 'Dadra and Nagar Haveli and Daman and Diu', 'ut', 20.3974, 72.8328, 20.75, 20.04, 73.22, 70.85),
  ('DL', 'IN-DL', 'Delhi', 'ut', 28.6139, 77.2090, 28.88, 28.40, 77.35, 76.84),
  ('JK', 'IN-JK', 'Jammu and Kashmir', 'ut', 33.7782, 76.5762, 35.10, 32.28, 77.80, 73.76),
  ('LA', 'IN-LA', 'Ladakh', 'ut', 34.1526, 77.5771, 36.10, 32.20, 79.90, 75.50),
  ('LD', 'IN-LD', 'Lakshadweep', 'ut', 10.5667, 72.6417, 11.75, 8.25, 73.72, 71.98),
  ('PY', 'IN-PY', 'Puducherry', 'ut', 11.9416, 79.8083, 16.75, 10.89, 82.25, 75.52)
ON CONFLICT (code) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 2. Operators Registry
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.operators (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  code TEXT NOT NULL UNIQUE,
  ownership TEXT DEFAULT '',
  website TEXT DEFAULT '',
  support_phone TEXT DEFAULT '',
  ocpi_supported BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------------------------------------------------------------------------
-- 3. Canonical Charging Stations Table (PostGIS Geography Point SRID 4326)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.charging_stations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  external_key TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL CHECK (char_length(trim(name)) >= 2),
  latitude DOUBLE PRECISION NOT NULL CHECK (latitude BETWEEN 6.4 AND 37.6),
  longitude DOUBLE PRECISION NOT NULL CHECK (longitude BETWEEN 68.0 AND 97.6),
  location GEOGRAPHY(Point, 4326) NOT NULL,
  address TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  district TEXT NOT NULL DEFAULT '',
  state TEXT NOT NULL,
  state_code TEXT NOT NULL DEFAULT '',
  postal_code TEXT NOT NULL DEFAULT '',
  operator_id UUID REFERENCES public.operators(id) ON DELETE SET NULL,
  operator_name TEXT NOT NULL DEFAULT 'Independent Operator',
  access_type TEXT NOT NULL DEFAULT 'public' CHECK (access_type IN ('public', 'semi_public', 'private')),
  verification_status TEXT NOT NULL DEFAULT 'verified' CHECK (verification_status IN ('verified', 'unverified', 'inactive')),
  location_quality TEXT NOT NULL DEFAULT 'ok' CHECK (location_quality IN ('ok', 'suspect', 'invalid')),
  primary_source TEXT NOT NULL,
  supports_voltpath_booking BOOLEAN NOT NULL DEFAULT FALSE,
  availability_mode TEXT NOT NULL DEFAULT 'unavailable' CHECK (availability_mode IN ('voltpath_slots', 'live_ocpi', 'unavailable')),
  max_power_kw DOUBLE PRECISION NOT NULL DEFAULT 0,
  connector_types TEXT[] NOT NULL DEFAULT '{}',
  has_ac BOOLEAN NOT NULL DEFAULT FALSE,
  has_dc BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_verified_at TIMESTAMPTZ
);

CREATE OR REPLACE FUNCTION public.sync_station_geography()
RETURNS TRIGGER AS $$
BEGIN
  NEW.location := ST_SetSRID(ST_MakePoint(NEW.longitude, NEW.latitude), 4326)::geography;
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_charging_stations_geo ON public.charging_stations;
CREATE TRIGGER trg_charging_stations_geo
BEFORE INSERT OR UPDATE OF latitude, longitude ON public.charging_stations
FOR EACH ROW EXECUTE FUNCTION public.sync_station_geography();

-- Spatial, Search, and Filter Indexes
CREATE INDEX IF NOT EXISTS idx_charging_stations_location_gist ON public.charging_stations USING GIST (location);
CREATE INDEX IF NOT EXISTS idx_charging_stations_state_city ON public.charging_stations (state, district, city);
CREATE INDEX IF NOT EXISTS idx_charging_stations_verif_active ON public.charging_stations (is_active, location_quality, verification_status);
CREATE INDEX IF NOT EXISTS idx_charging_stations_operator ON public.charging_stations (operator_id);
CREATE INDEX IF NOT EXISTS idx_charging_stations_source ON public.charging_stations (primary_source);
CREATE INDEX IF NOT EXISTS idx_charging_stations_connectors_gin ON public.charging_stations USING GIN (connector_types);
CREATE INDEX IF NOT EXISTS idx_charging_stations_name_trgm ON public.charging_stations USING GIN (name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_charging_stations_city_trgm ON public.charging_stations USING GIN (city gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_charging_stations_postal ON public.charging_stations (postal_code);

-- ---------------------------------------------------------------------------
-- 4. External Provider Source Mappings & Provenance
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.station_sources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  station_id UUID NOT NULL REFERENCES public.charging_stations(id) ON DELETE CASCADE,
  source_key TEXT NOT NULL,
  source_record_id TEXT NOT NULL,
  source_url TEXT DEFAULT '',
  license TEXT DEFAULT '',
  dataset_version TEXT DEFAULT '',
  source_updated_at TIMESTAMPTZ,
  imported_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  raw_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  UNIQUE (source_key, source_record_id)
);

CREATE INDEX IF NOT EXISTS idx_station_sources_station ON public.station_sources (station_id);
CREATE INDEX IF NOT EXISTS idx_station_sources_key ON public.station_sources (source_key);

-- ---------------------------------------------------------------------------
-- 5. EVSEs & Connectors
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.evses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  station_id UUID NOT NULL REFERENCES public.charging_stations(id) ON DELETE CASCADE,
  evse_uid TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'UNKNOWN' CHECK (status IN ('AVAILABLE', 'OCCUPIED', 'RESERVED', 'OUT_OF_SERVICE', 'UNKNOWN', 'STALE')),
  last_updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (station_id, evse_uid)
);

CREATE INDEX IF NOT EXISTS idx_evses_station ON public.evses (station_id);

CREATE TABLE IF NOT EXISTS public.connectors (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  evse_id UUID NOT NULL REFERENCES public.evses(id) ON DELETE CASCADE,
  station_id UUID NOT NULL REFERENCES public.charging_stations(id) ON DELETE CASCADE,
  connector_number INTEGER NOT NULL DEFAULT 1,
  connector_type TEXT NOT NULL,
  current_type TEXT NOT NULL CHECK (current_type IN ('AC', 'DC')),
  max_power_kw DOUBLE PRECISION NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'UNKNOWN' CHECK (status IN ('AVAILABLE', 'OCCUPIED', 'RESERVED', 'OUT_OF_SERVICE', 'UNKNOWN', 'STALE')),
  status_source TEXT NOT NULL DEFAULT 'Static registry record',
  last_updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (evse_id, connector_number)
);

CREATE INDEX IF NOT EXISTS idx_connectors_station ON public.connectors (station_id);
CREATE INDEX IF NOT EXISTS idx_connectors_type ON public.connectors (connector_type, current_type);

-- ---------------------------------------------------------------------------
-- 6. Live Availability Telemetry History (Strictly Separated from Static Existence)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.availability_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  station_id UUID NOT NULL REFERENCES public.charging_stations(id) ON DELETE CASCADE,
  connector_id UUID NOT NULL REFERENCES public.connectors(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  external_connector_id TEXT DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('AVAILABLE', 'OCCUPIED', 'RESERVED', 'OUT_OF_SERVICE', 'UNKNOWN', 'STALE')),
  freshness_status TEXT NOT NULL DEFAULT 'UNAVAILABLE' CHECK (freshness_status IN ('LIVE', 'RECENT', 'STALE', 'UNAVAILABLE')),
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_availability_connector_time ON public.availability_records (connector_id, recorded_at DESC);

-- ---------------------------------------------------------------------------
-- 7. Import Jobs, Import Errors & Verification Audit Logs
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.station_import_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_key TEXT NOT NULL,
  dataset_version TEXT DEFAULT '',
  triggered_by TEXT DEFAULT 'system',
  status TEXT NOT NULL CHECK (status IN ('queued', 'running', 'succeeded', 'partial', 'failed')),
  records_fetched INTEGER NOT NULL DEFAULT 0,
  records_inserted INTEGER NOT NULL DEFAULT 0,
  records_updated INTEGER NOT NULL DEFAULT 0,
  records_failed INTEGER NOT NULL DEFAULT 0,
  duplicates_flagged INTEGER NOT NULL DEFAULT 0,
  summary TEXT DEFAULT '',
  error_message TEXT DEFAULT '',
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.station_import_errors (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id UUID REFERENCES public.station_import_jobs(id) ON DELETE CASCADE,
  source_key TEXT NOT NULL,
  source_record_id TEXT DEFAULT '',
  raw_name TEXT DEFAULT '',
  raw_state TEXT DEFAULT '',
  raw_latitude TEXT DEFAULT '',
  raw_longitude TEXT DEFAULT '',
  error_reason TEXT NOT NULL,
  raw_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  resolution_status TEXT NOT NULL DEFAULT 'pending' CHECK (resolution_status IN ('pending', 'resolved', 'dismissed')),
  resolution_note TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_import_errors_job ON public.station_import_errors (job_id);
CREATE INDEX IF NOT EXISTS idx_import_errors_status ON public.station_import_errors (resolution_status);

CREATE TABLE IF NOT EXISTS public.station_verification_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  station_id UUID NOT NULL REFERENCES public.charging_stations(id) ON DELETE CASCADE,
  previous_status TEXT DEFAULT '',
  new_status TEXT NOT NULL CHECK (new_status IN ('verified', 'unverified', 'inactive')),
  verified_by TEXT NOT NULL,
  reason TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_verification_logs_station ON public.station_verification_logs (station_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- 8. Admin Duplicate Candidate Queue (Never Auto-Merge Uncertain Matches)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.station_duplicate_candidates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  station_a_id UUID NOT NULL REFERENCES public.charging_stations(id) ON DELETE CASCADE,
  station_b_id UUID NOT NULL REFERENCES public.charging_stations(id) ON DELETE CASCADE,
  distance_meters INTEGER NOT NULL,
  confidence_score DOUBLE PRECISION NOT NULL DEFAULT 0,
  match_factors JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'keep_both', 'merged_into_a', 'dismissed')),
  resolved_by TEXT DEFAULT '',
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (station_a_id, station_b_id)
);

-- ---------------------------------------------------------------------------
-- 9. PostGIS Viewport, Nearby & State Coverage Functions
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_stations_in_viewport(
  p_north DOUBLE PRECISION DEFAULT 37.6,
  p_south DOUBLE PRECISION DEFAULT 6.4,
  p_east DOUBLE PRECISION DEFAULT 97.6,
  p_west DOUBLE PRECISION DEFAULT 68.0,
  p_state TEXT DEFAULT NULL,
  p_city TEXT DEFAULT NULL,
  p_connector TEXT DEFAULT NULL,
  p_min_kw DOUBLE PRECISION DEFAULT NULL,
  p_limit INTEGER DEFAULT 450
)
RETURNS TABLE (
  id UUID,
  name TEXT,
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  address TEXT,
  city TEXT,
  district TEXT,
  state TEXT,
  postal_code TEXT,
  operator_name TEXT,
  access_type TEXT,
  verification_status TEXT,
  primary_source TEXT,
  max_power_kw DOUBLE PRECISION,
  connector_types TEXT[],
  supports_voltpath_booking BOOLEAN,
  availability_mode TEXT,
  updated_at TIMESTAMPTZ
)
LANGUAGE SQL STABLE AS $$
  SELECT
    cs.id, cs.name, cs.latitude, cs.longitude, cs.address, cs.city, cs.district, cs.state,
    cs.postal_code, cs.operator_name, cs.access_type, cs.verification_status, cs.primary_source,
    cs.max_power_kw, cs.connector_types, cs.supports_voltpath_booking, cs.availability_mode, cs.updated_at
  FROM public.charging_stations cs
  WHERE cs.is_active = TRUE
    AND cs.location_quality = 'ok'
    AND cs.verification_status = 'verified'
    AND ST_Intersects(
      cs.location::geometry,
      ST_MakeEnvelope(p_west, p_south, p_east, p_north, 4326)
    )
    AND (p_state IS NULL OR LOWER(cs.state) = LOWER(p_state))
    AND (p_city IS NULL OR LOWER(cs.city) = LOWER(p_city))
    AND (p_connector IS NULL OR p_connector = ANY(cs.connector_types))
    AND (p_min_kw IS NULL OR cs.max_power_kw >= p_min_kw)
  ORDER BY cs.supports_voltpath_booking DESC, cs.max_power_kw DESC, cs.name ASC
  LIMIT LEAST(GREATEST(p_limit, 1), 500);
$$;

CREATE OR REPLACE FUNCTION public.get_nearby_stations(
  p_lat DOUBLE PRECISION,
  p_lng DOUBLE PRECISION,
  p_radius_meters DOUBLE PRECISION DEFAULT 25000,
  p_limit INTEGER DEFAULT 50
)
RETURNS TABLE (
  id UUID,
  name TEXT,
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  city TEXT,
  state TEXT,
  operator_name TEXT,
  max_power_kw DOUBLE PRECISION,
  connector_types TEXT[],
  distance_km DOUBLE PRECISION
)
LANGUAGE SQL STABLE AS $$
  SELECT
    cs.id, cs.name, cs.latitude, cs.longitude, cs.city, cs.state, cs.operator_name,
    cs.max_power_kw, cs.connector_types,
    ROUND((ST_Distance(cs.location, ST_SetSRID(ST_MakePoint(p_lng, p_lat), 4326)::geography) / 1000.0)::numeric, 2)::double precision AS distance_km
  FROM public.charging_stations cs
  WHERE cs.is_active = TRUE
    AND cs.location_quality = 'ok'
    AND cs.verification_status = 'verified'
    AND ST_DWithin(cs.location, ST_SetSRID(ST_MakePoint(p_lng, p_lat), 4326)::geography, p_radius_meters)
  ORDER BY distance_km ASC
  LIMIT LEAST(GREATEST(p_limit, 1), 100);
$$;

CREATE OR REPLACE FUNCTION public.get_india_state_coverage()
RETURNS TABLE (
  code TEXT,
  iso TEXT,
  state_name TEXT,
  region_type TEXT,
  verified_stations BIGINT,
  unverified_stations BIGINT,
  suspect_stations BIGINT,
  dc_fast_stations BIGINT,
  districts_covered BIGINT
)
LANGUAGE SQL STABLE AS $$
  SELECT
    r.code,
    r.iso,
    r.name AS state_name,
    r.region_type,
    COUNT(cs.id) FILTER (WHERE cs.is_active AND cs.location_quality = 'ok' AND cs.verification_status = 'verified') AS verified_stations,
    COUNT(cs.id) FILTER (WHERE cs.is_active AND cs.verification_status = 'unverified') AS unverified_stations,
    COUNT(cs.id) FILTER (WHERE cs.location_quality != 'ok') AS suspect_stations,
    COUNT(cs.id) FILTER (WHERE cs.is_active AND cs.location_quality = 'ok' AND cs.verification_status = 'verified' AND cs.has_dc) AS dc_fast_stations,
    COUNT(DISTINCT NULLIF(cs.district, '')) FILTER (WHERE cs.is_active AND cs.location_quality = 'ok') AS districts_covered
  FROM public.indian_regions r
  LEFT JOIN public.charging_stations cs ON LOWER(cs.state) = LOWER(r.name)
  GROUP BY r.code, r.iso, r.name, r.region_type
  ORDER BY verified_stations DESC, r.name ASC;
$$;


-- === 202612010002_voltpath_rls_policies.sql ===
-- VoltPath Row-Level Security (RLS) Policies for Supabase PostgreSQL

ALTER TABLE public.indian_regions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.operators ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.charging_stations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.station_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.evses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.connectors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.availability_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.station_import_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.station_import_errors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.station_verification_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.station_duplicate_candidates ENABLE ROW LEVEL SECURITY;

-- Helper function to check Supabase JWT admin role cleanly
CREATE OR REPLACE FUNCTION public.is_voltpath_admin()
RETURNS BOOLEAN
LANGUAGE SQL STABLE AS $$
  SELECT COALESCE(
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    OR (auth.jwt() ->> 'role') = 'service_role',
    FALSE
  );
$$;

-- Public read access (verified & map-valid active infrastructure only)
CREATE POLICY "Public read indian_regions"
  ON public.indian_regions FOR SELECT
  TO anon, authenticated
  USING (TRUE);

CREATE POLICY "Public read operators"
  ON public.operators FOR SELECT
  TO anon, authenticated
  USING (TRUE);

CREATE POLICY "Public read verified charging_stations"
  ON public.charging_stations FOR SELECT
  TO anon, authenticated
  USING (is_active = TRUE AND location_quality = 'ok' AND verification_status = 'verified');

CREATE POLICY "Public read station_sources"
  ON public.station_sources FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.charging_stations cs
      WHERE cs.id = station_sources.station_id
        AND cs.is_active = TRUE
        AND cs.location_quality = 'ok'
        AND cs.verification_status = 'verified'
    )
  );

CREATE POLICY "Public read evses"
  ON public.evses FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.charging_stations cs
      WHERE cs.id = evses.station_id
        AND cs.is_active = TRUE
        AND cs.location_quality = 'ok'
        AND cs.verification_status = 'verified'
    )
  );

CREATE POLICY "Public read connectors"
  ON public.connectors FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.charging_stations cs
      WHERE cs.id = connectors.station_id
        AND cs.is_active = TRUE
        AND cs.location_quality = 'ok'
        AND cs.verification_status = 'verified'
    )
  );

CREATE POLICY "Public read availability_records"
  ON public.availability_records FOR SELECT
  TO anon, authenticated
  USING (TRUE);

-- Admin full management policies (service_role bypasses RLS; JWT admins explicitly allowed)
CREATE POLICY "Admins manage charging_stations"
  ON public.charging_stations FOR ALL
  TO authenticated
  USING (public.is_voltpath_admin())
  WITH CHECK (public.is_voltpath_admin());

CREATE POLICY "Admins manage operators"
  ON public.operators FOR ALL
  TO authenticated
  USING (public.is_voltpath_admin())
  WITH CHECK (public.is_voltpath_admin());

CREATE POLICY "Admins manage station_sources"
  ON public.station_sources FOR ALL
  TO authenticated
  USING (public.is_voltpath_admin())
  WITH CHECK (public.is_voltpath_admin());

CREATE POLICY "Admins manage evses"
  ON public.evses FOR ALL
  TO authenticated
  USING (public.is_voltpath_admin())
  WITH CHECK (public.is_voltpath_admin());

CREATE POLICY "Admins manage connectors"
  ON public.connectors FOR ALL
  TO authenticated
  USING (public.is_voltpath_admin())
  WITH CHECK (public.is_voltpath_admin());

CREATE POLICY "Admins manage availability_records"
  ON public.availability_records FOR ALL
  TO authenticated
  USING (public.is_voltpath_admin())
  WITH CHECK (public.is_voltpath_admin());

CREATE POLICY "Admins read & manage import jobs"
  ON public.station_import_jobs FOR ALL
  TO authenticated
  USING (public.is_voltpath_admin())
  WITH CHECK (public.is_voltpath_admin());

CREATE POLICY "Admins read & manage import errors"
  ON public.station_import_errors FOR ALL
  TO authenticated
  USING (public.is_voltpath_admin())
  WITH CHECK (public.is_voltpath_admin());

CREATE POLICY "Admins read & manage verification logs"
  ON public.station_verification_logs FOR ALL
  TO authenticated
  USING (public.is_voltpath_admin())
  WITH CHECK (public.is_voltpath_admin());

CREATE POLICY "Admins read & manage duplicate candidates"
  ON public.station_duplicate_candidates FOR ALL
  TO authenticated
  USING (public.is_voltpath_admin())
  WITH CHECK (public.is_voltpath_admin());


-- === 202612010003_voltpath_users_vehicles_bookings.sql ===
-- VoltPath User Profiles, Vehicles, Favourites, Bookings & Payments Schema
-- Requires 202612010001_voltpath_postgis_schema.sql and 202612010002_voltpath_rls_policies.sql

CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'operator', 'admin')),
  notification_prefs JSONB NOT NULL DEFAULT '{"bookingReminders": true, "availabilityAlerts": true, "promotions": false}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE OR REPLACE FUNCTION public.handle_new_voltpath_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, name, email, phone, role)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data ->> 'name', split_part(COALESCE(NEW.email, ''), '@', 1)),
    COALESCE(NEW.email, ''),
    COALESCE(NEW.raw_user_meta_data ->> 'phone', ''),
    COALESCE(NEW.raw_app_meta_data ->> 'role', 'user')
  )
  ON CONFLICT (id) DO UPDATE SET
    email = EXCLUDED.email,
    updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created_voltpath ON auth.users;
CREATE TRIGGER on_auth_user_created_voltpath
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_voltpath_user();

CREATE TABLE IF NOT EXISTS public.vehicles (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  brand TEXT NOT NULL,
  model TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT '4W',
  registration_number TEXT NOT NULL DEFAULT '',
  battery_capacity_kwh DOUBLE PRECISION,
  compatible_connectors JSONB NOT NULL DEFAULT '[]'::jsonb,
  max_charging_kw DOUBLE PRECISION,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_vehicles_user ON public.vehicles (user_id);

CREATE TABLE IF NOT EXISTS public.favourites (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  station_id TEXT NOT NULL,
  station_name TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, station_id)
);

CREATE TABLE IF NOT EXISTS public.bookings (
  id TEXT PRIMARY KEY,
  booking_reference TEXT NOT NULL UNIQUE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  station_id TEXT NOT NULL,
  station_name TEXT NOT NULL DEFAULT '',
  connector_id TEXT NOT NULL DEFAULT '',
  vehicle_id TEXT,
  slot_date TEXT NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  duration_minutes INTEGER NOT NULL,
  estimated_kwh DOUBLE PRECISION,
  estimated_amount_inr DOUBLE PRECISION,
  pricing_verified BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'cancelled', 'completed')),
  cancellation_reason TEXT NOT NULL DEFAULT '',
  cancelled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_bookings_user ON public.bookings (user_id, created_at DESC);

-- Enable Row-Level Security
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.favourites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;

-- Users can read and update their own profile (without escalating role)
CREATE POLICY "Users read own profile"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (auth.uid() = id OR public.is_voltpath_admin());

CREATE POLICY "Users update own profile"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

CREATE POLICY "Users insert own profile"
  ON public.profiles FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = id);

-- Users own their vehicles
CREATE POLICY "Users manage own vehicles"
  ON public.vehicles FOR ALL
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- Users own their favourites
CREATE POLICY "Users manage own favourites"
  ON public.favourites FOR ALL
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- Users manage their own bookings; admins can read all bookings
CREATE POLICY "Users read own bookings"
  ON public.bookings FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id OR public.is_voltpath_admin());

CREATE POLICY "Users create own bookings"
  ON public.bookings FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users update own bookings"
  ON public.bookings FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- Enable Realtime broadcasts on availability and booking tables where supported
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.availability_records;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.evses;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.connectors;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.bookings;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
  END IF;
END $$;


-- === 202612010004_voltpath_complete_backend.sql ===
-- VoltPath Complete Backend Schema, Security Hardening & Atomic Booking RPCs
-- Builds on 202612010001, 202612010002, and 202612010003

-- ---------------------------------------------------------------------------
-- 1. Trusted Admin Role Table & Hardened Admin Check
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.admin_roles (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  granted_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  notes TEXT NOT NULL DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.admin_roles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users read own admin_role" ON public.admin_roles;
CREATE POLICY "Users read own admin_role"
  ON public.admin_roles FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.is_voltpath_admin()
RETURNS BOOLEAN
LANGUAGE SQL STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    OR (auth.jwt() ->> 'role') = 'service_role'
    OR EXISTS (
      SELECT 1 FROM public.admin_roles ar
      WHERE ar.user_id = auth.uid() AND ar.is_active = TRUE
    ),
    FALSE
  );
$$;

DROP POLICY IF EXISTS "Admins manage admin_roles" ON public.admin_roles;
CREATE POLICY "Admins manage admin_roles"
  ON public.admin_roles FOR ALL
  TO authenticated
  USING (public.is_voltpath_admin())
  WITH CHECK (public.is_voltpath_admin());

-- ---------------------------------------------------------------------------
-- 2. Harden Profiles RLS Against Self-Privilege Escalation
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Users update own profile" ON public.profiles;
CREATE POLICY "Users update own profile"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (
    auth.uid() = id
    AND role = (SELECT p.role FROM public.profiles p WHERE p.id = auth.uid())
  );

DROP POLICY IF EXISTS "Users insert own profile" ON public.profiles;
CREATE POLICY "Users insert own profile"
  ON public.profiles FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = id AND role = 'user');

-- ---------------------------------------------------------------------------
-- 3. Charging Slots Ledger (Concurrency & Slot Availability)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.charging_slots (
  id TEXT PRIMARY KEY,
  station_id TEXT NOT NULL,
  connector_id TEXT NOT NULL,
  slot_date TEXT NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'reserved', 'blocked', 'expired')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (connector_id, slot_date, start_time)
);

CREATE INDEX IF NOT EXISTS idx_charging_slots_station_date ON public.charging_slots (station_id, slot_date);

ALTER TABLE public.charging_slots ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read charging_slots" ON public.charging_slots;
CREATE POLICY "Public read charging_slots"
  ON public.charging_slots FOR SELECT
  TO anon, authenticated
  USING (TRUE);

DROP POLICY IF EXISTS "Admins manage charging_slots" ON public.charging_slots;
CREATE POLICY "Admins manage charging_slots"
  ON public.charging_slots FOR ALL
  TO authenticated
  USING (public.is_voltpath_admin())
  WITH CHECK (public.is_voltpath_admin());

-- ---------------------------------------------------------------------------
-- 4. Expand Bookings State Machine, Idempotency & Concurrency Uniqueness
-- ---------------------------------------------------------------------------
ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE public.bookings DROP CONSTRAINT IF EXISTS bookings_status_check;
ALTER TABLE public.bookings
  ADD CONSTRAINT bookings_status_check
  CHECK (status IN ('pending', 'confirmed', 'cancelled', 'completed', 'failed', 'expired'));

CREATE UNIQUE INDEX IF NOT EXISTS idx_bookings_active_slot_unique
  ON public.bookings (connector_id, slot_date, start_time)
  WHERE status IN ('pending', 'confirmed');

CREATE UNIQUE INDEX IF NOT EXISTS idx_bookings_idempotency_unique
  ON public.bookings (user_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

-- ---------------------------------------------------------------------------
-- 5. Payments Table (Test Sandbox Ledger Only — Never Card/CVV Data)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.payments (
  id TEXT PRIMARY KEY,
  booking_id TEXT NOT NULL UNIQUE REFERENCES public.bookings(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  environment TEXT NOT NULL DEFAULT 'test_sandbox',
  provider TEXT NOT NULL DEFAULT 'VoltPath Test Checkout',
  amount_inr DOUBLE PRECISION NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'INR',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid_test', 'failed', 'refunded_test')),
  reference_id TEXT NOT NULL UNIQUE,
  idempotency_key TEXT,
  failure_reason TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_idempotency_unique
  ON public.payments (user_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_payments_user ON public.payments (user_id, created_at DESC);

ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users read own payments" ON public.payments;
CREATE POLICY "Users read own payments"
  ON public.payments FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id OR public.is_voltpath_admin());

DROP POLICY IF EXISTS "Users create own payments" ON public.payments;
CREATE POLICY "Users create own payments"
  ON public.payments FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users update own payments" ON public.payments;
CREATE POLICY "Users update own payments"
  ON public.payments FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id OR public.is_voltpath_admin())
  WITH CHECK (auth.uid() = user_id OR public.is_voltpath_admin());

-- ---------------------------------------------------------------------------
-- 6. Immutable Booking Events Audit Log
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.booking_events (
  id TEXT PRIMARY KEY,
  booking_id TEXT NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  actor_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL,
  previous_status TEXT NOT NULL DEFAULT '',
  new_status TEXT NOT NULL DEFAULT '',
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_booking_events_booking ON public.booking_events (booking_id, created_at ASC);

ALTER TABLE public.booking_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users read own booking_events" ON public.booking_events;
CREATE POLICY "Users read own booking_events"
  ON public.booking_events FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.bookings b
      WHERE b.id = booking_events.booking_id
        AND (b.user_id = auth.uid() OR public.is_voltpath_admin())
    )
  );

DROP POLICY IF EXISTS "Users insert own booking_events" ON public.booking_events;
CREATE POLICY "Users insert own booking_events"
  ON public.booking_events FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.bookings b
      WHERE b.id = booking_events.booking_id
        AND (b.user_id = auth.uid() OR public.is_voltpath_admin())
    )
  );

-- ---------------------------------------------------------------------------
-- 7. Data Sources & Live Station Telemetry Updates
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.station_data_sources (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  provider_key TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('connected', 'unconfigured', 'error', 'partial')),
  last_attempted_at TIMESTAMPTZ,
  last_succeeded_at TIMESTAMPTZ,
  last_error TEXT NOT NULL DEFAULT '',
  records_count INTEGER NOT NULL DEFAULT 0,
  freshness_note TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.station_data_sources ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage station_data_sources" ON public.station_data_sources;
CREATE POLICY "Admins manage station_data_sources"
  ON public.station_data_sources FOR ALL
  TO authenticated
  USING (public.is_voltpath_admin())
  WITH CHECK (public.is_voltpath_admin());

CREATE TABLE IF NOT EXISTS public.station_status_updates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  station_id UUID NOT NULL REFERENCES public.charging_stations(id) ON DELETE CASCADE,
  connector_id UUID REFERENCES public.connectors(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('AVAILABLE', 'OCCUPIED', 'RESERVED', 'OUT_OF_SERVICE', 'UNKNOWN', 'STALE')),
  source TEXT NOT NULL DEFAULT 'VoltPath Slot Controller',
  notes TEXT NOT NULL DEFAULT '',
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_station_status_updates_station ON public.station_status_updates (station_id, recorded_at DESC);

ALTER TABLE public.station_status_updates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read station_status_updates" ON public.station_status_updates;
CREATE POLICY "Public read station_status_updates"
  ON public.station_status_updates FOR SELECT
  TO anon, authenticated
  USING (TRUE);

DROP POLICY IF EXISTS "Admins manage station_status_updates" ON public.station_status_updates;
CREATE POLICY "Admins manage station_status_updates"
  ON public.station_status_updates FOR ALL
  TO authenticated
  USING (public.is_voltpath_admin())
  WITH CHECK (public.is_voltpath_admin());

-- ---------------------------------------------------------------------------
-- 8. Atomic PL/pgSQL Booking, Cancellation & Test Payment RPC Functions
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_booking_atomic(
  p_station_id TEXT,
  p_connector_id TEXT,
  p_vehicle_id TEXT DEFAULT NULL,
  p_slot_date TEXT DEFAULT NULL,
  p_start_time TEXT DEFAULT NULL,
  p_end_time TEXT DEFAULT NULL,
  p_estimated_kwh DOUBLE PRECISION DEFAULT 0,
  p_estimated_amount_inr DOUBLE PRECISION DEFAULT 0,
  p_pricing_verified BOOLEAN DEFAULT FALSE,
  p_idempotency_key TEXT DEFAULT NULL
)
RETURNS public.bookings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_existing public.bookings;
  v_booking public.bookings;
  v_booking_id TEXT;
  v_booking_ref TEXT;
  v_station_name TEXT := '';
  v_station_active BOOLEAN := FALSE;
  v_station_bookable BOOLEAN := FALSE;
  v_connector_status TEXT := '';
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '28000';
  END IF;

  IF p_idempotency_key IS NOT NULL AND length(trim(p_idempotency_key)) > 0 THEN
    SELECT * INTO v_existing
    FROM public.bookings
    WHERE user_id = v_user_id AND idempotency_key = p_idempotency_key
    LIMIT 1;
    IF FOUND THEN
      RETURN v_existing;
    END IF;
  END IF;

  -- Advisory transaction lock on the exact connector + date + slot window
  PERFORM pg_advisory_xact_lock(hashtext(p_connector_id || ':' || p_slot_date || ':' || p_start_time));

  -- Check Supabase charging_stations if station exists remotely (supports UUID or external_key match)
  SELECT cs.name, cs.is_active, cs.supports_voltpath_booking
  INTO v_station_name, v_station_active, v_station_bookable
  FROM public.charging_stations cs
  WHERE cs.id::text = p_station_id OR cs.external_key = p_station_id
  LIMIT 1
  FOR SHARE;

  IF FOUND THEN
    IF NOT v_station_active OR NOT v_station_bookable THEN
      RAISE EXCEPTION 'Station is inactive or does not support online booking' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  SELECT c.status INTO v_connector_status
  FROM public.connectors c
  WHERE c.id::text = p_connector_id
  LIMIT 1
  FOR UPDATE;

  IF FOUND AND v_connector_status = 'OUT_OF_SERVICE' THEN
    RAISE EXCEPTION 'Selected connector is out of service' USING ERRCODE = 'P0001';
  END IF;

  IF p_vehicle_id IS NOT NULL AND length(trim(p_vehicle_id)) > 0 THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.vehicles v WHERE v.id = p_vehicle_id AND v.user_id = v_user_id
    ) THEN
      RAISE EXCEPTION 'Selected vehicle does not belong to user' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.bookings b
    WHERE b.connector_id = p_connector_id
      AND b.slot_date = p_slot_date
      AND b.start_time = p_start_time
      AND b.status IN ('pending', 'confirmed')
  ) THEN
    RAISE EXCEPTION 'This time slot is already reserved' USING ERRCODE = '23505';
  END IF;

  v_booking_id := 'bkg-' || gen_random_uuid()::text;
  v_booking_ref := 'VP-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));

  INSERT INTO public.bookings (
    id, booking_reference, user_id, station_id, station_name, connector_id, vehicle_id,
    slot_date, start_time, end_time, duration_minutes, estimated_kwh,
    estimated_amount_inr, pricing_verified, status, idempotency_key, created_at, updated_at
  ) VALUES (
    v_booking_id, v_booking_ref, v_user_id, p_station_id, COALESCE(v_station_name, ''),
    p_connector_id, NULLIF(p_vehicle_id, ''), p_slot_date, p_start_time, p_end_time, 60,
    p_estimated_kwh, p_estimated_amount_inr, p_pricing_verified, 'confirmed',
    NULLIF(p_idempotency_key, ''), NOW(), NOW()
  )
  RETURNING * INTO v_booking;

  INSERT INTO public.charging_slots (id, station_id, connector_id, slot_date, start_time, end_time, status, updated_at)
  VALUES (
    'slt-' || replace(gen_random_uuid()::text, '-', ''),
    p_station_id, p_connector_id, p_slot_date, p_start_time, p_end_time, 'reserved', NOW()
  )
  ON CONFLICT (connector_id, slot_date, start_time) DO UPDATE SET
    status = 'reserved',
    updated_at = NOW();

  INSERT INTO public.payments (
    id, booking_id, user_id, environment, provider, amount_inr, currency, status, reference_id
  ) VALUES (
    'pay-' || gen_random_uuid()::text,
    v_booking_id,
    v_user_id,
    'test_sandbox',
    'VoltPath Test Checkout',
    COALESCE(p_estimated_amount_inr, 0),
    'INR',
    'pending',
    'TEST-PAY-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))
  );

  INSERT INTO public.booking_events (
    id, booking_id, actor_user_id, event_type, previous_status, new_status, metadata
  ) VALUES (
    'evt-' || gen_random_uuid()::text,
    v_booking_id,
    v_user_id,
    'booking_created',
    '',
    'confirmed',
    jsonb_build_object('connector_id', p_connector_id, 'slot_date', p_slot_date, 'start_time', p_start_time)
  );

  RETURN v_booking;
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_booking_atomic(
  p_booking_id TEXT,
  p_reason TEXT DEFAULT 'Cancelled by user'
)
RETURNS public.bookings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_booking public.bookings;
  v_updated public.bookings;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '28000';
  END IF;

  SELECT * INTO v_booking
  FROM public.bookings
  WHERE id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND OR (v_booking.user_id != v_user_id AND NOT public.is_voltpath_admin()) THEN
    RAISE EXCEPTION 'Booking not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_booking.status NOT IN ('pending', 'confirmed') THEN
    RAISE EXCEPTION 'Booking cannot be cancelled from current status' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.bookings
  SET status = 'cancelled',
      cancellation_reason = COALESCE(NULLIF(trim(p_reason), ''), 'Cancelled by user'),
      cancelled_at = NOW(),
      updated_at = NOW()
  WHERE id = p_booking_id
  RETURNING * INTO v_updated;

  UPDATE public.charging_slots
  SET status = 'available', updated_at = NOW()
  WHERE connector_id = v_booking.connector_id
    AND slot_date = v_booking.slot_date
    AND start_time = v_booking.start_time;

  UPDATE public.payments
  SET status = CASE WHEN status = 'paid_test' THEN 'refunded_test' ELSE status END,
      updated_at = NOW()
  WHERE booking_id = p_booking_id;

  INSERT INTO public.booking_events (
    id, booking_id, actor_user_id, event_type, previous_status, new_status, metadata
  ) VALUES (
    'evt-' || gen_random_uuid()::text,
    p_booking_id,
    v_user_id,
    'booking_cancelled',
    v_booking.status,
    'cancelled',
    jsonb_build_object('reason', p_reason)
  );

  RETURN v_updated;
END;
$$;

CREATE OR REPLACE FUNCTION public.confirm_test_payment_atomic(
  p_booking_id TEXT,
  p_outcome TEXT DEFAULT 'succeed',
  p_idempotency_key TEXT DEFAULT NULL
)
RETURNS public.payments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_booking public.bookings;
  v_payment public.payments;
  v_next_status TEXT;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '28000';
  END IF;

  SELECT * INTO v_booking
  FROM public.bookings
  WHERE id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND OR v_booking.user_id != v_user_id THEN
    RAISE EXCEPTION 'Booking not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_booking.status IN ('cancelled', 'expired') THEN
    RAISE EXCEPTION 'Cannot confirm payment for cancelled or expired booking' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_payment
  FROM public.payments
  WHERE booking_id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment record not found' USING ERRCODE = 'P0002';
  END IF;

  IF p_idempotency_key IS NOT NULL AND v_payment.idempotency_key = p_idempotency_key THEN
    RETURN v_payment;
  END IF;

  IF v_payment.status IN ('paid_test', 'refunded_test') THEN
    RAISE EXCEPTION 'Payment has already been finalized' USING ERRCODE = '23505';
  END IF;

  v_next_status := CASE WHEN p_outcome = 'fail' THEN 'failed' ELSE 'paid_test' END;

  UPDATE public.payments
  SET status = v_next_status,
      idempotency_key = COALESCE(NULLIF(p_idempotency_key, ''), idempotency_key),
      failure_reason = CASE WHEN v_next_status = 'failed' THEN 'Test sandbox payment declined by simulated gateway option.' ELSE '' END,
      updated_at = NOW()
  WHERE id = v_payment.id
  RETURNING * INTO v_payment;

  INSERT INTO public.booking_events (
    id, booking_id, actor_user_id, event_type, previous_status, new_status, metadata
  ) VALUES (
    'evt-' || gen_random_uuid()::text,
    p_booking_id,
    v_user_id,
    CASE WHEN v_next_status = 'paid_test' THEN 'payment_paid_test' ELSE 'payment_failed_test' END,
    v_booking.status,
    v_booking.status,
    jsonb_build_object('payment_status', v_next_status, 'environment', 'test_sandbox')
  );

  RETURN v_payment;
END;
$$;

-- Enable Realtime on payments & charging_slots if publication exists
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.charging_slots;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.payments;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
  END IF;
END $$;
