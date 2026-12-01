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
