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
