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
