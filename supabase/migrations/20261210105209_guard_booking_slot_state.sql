-- ==============================================================================
-- Guard new bookings against the state of their slot.
--
-- Until now a fresh INSERT into bookings was checked only for capacity
-- (check_slot_capacity) and ownership (RLS: auth.uid() = client_id). Whether
-- the slot is still scheduled and has not started yet was checked only in the
-- UI, so an authenticated user could book a cancelled or past slot by talking
-- to the database directly.
--
-- The check lives in the existing BEFORE INSERT trigger, after the slot row is
-- locked, so it serializes with a concurrent slot cancellation the same way
-- the capacity check serializes with concurrent bookings.
--
-- Scope: requests made with a user session (auth.uid() IS NOT NULL). Trusted
-- contexts without a user session (migrations, seed data, the service role)
-- may still record bookings on any slot, e.g. historical bookings in seed.sql.
--
-- Error contract: SLOT_NOT_BOOKABLE / P0005 (P0001 = SLOT_FULL,
-- P0002 = CANCELLATION_NOT_ALLOWED, P0003 = FORBIDDEN, P0004 = capacity below
-- confirmed bookings).
--
-- The rebook path (cancelled -> confirmed UPDATE) is already guarded by the
-- "Clients can cancel or rebook" RLS UPDATE policy and is unchanged here.
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.check_slot_capacity()
RETURNS TRIGGER AS $$
DECLARE
  v_status public.slot_status;
  v_start TIMESTAMPTZ;
  v_max INTEGER;
  v_current INTEGER;
BEGIN
  SELECT status, start_time, max_capacity
    INTO v_status, v_start, v_max
    FROM public.slots
    WHERE id = NEW.slot_id
    FOR UPDATE;

  IF (SELECT auth.uid()) IS NOT NULL
     AND (NOT FOUND
          OR v_status IS DISTINCT FROM 'scheduled'::public.slot_status
          OR v_start <= NOW()) THEN
    RAISE EXCEPTION 'SLOT_NOT_BOOKABLE' USING ERRCODE = 'P0005';
  END IF;

  SELECT COUNT(*) INTO v_current FROM public.bookings
    WHERE slot_id = NEW.slot_id AND status = 'confirmed';

  IF v_current >= v_max THEN
    RAISE EXCEPTION 'SLOT_FULL' USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public, pg_temp;

-- Trigger before_booking_insert_check_capacity is unchanged: only the function
-- body is replaced.
