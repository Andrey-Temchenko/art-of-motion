-- ==============================================================================
-- Tell a client they already have a place, instead of a misleading error.
--
-- The app books with INSERT ... ON CONFLICT (slot_id, client_id) DO UPDATE, so
-- a cancelled booking can be rebooked in place. When the existing booking is
-- still confirmed, that path used to fail in two misleading ways:
--   * the conflict turned into an UPDATE confirmed -> confirmed, which
--     enforce_booking_cancellation_only rejects as CANCELLATION_NOT_ALLOWED
--     (P0002), shown to the client as a generic database error;
--   * on a full slot this BEFORE INSERT trigger fired first and answered
--     SLOT_FULL, although the client already holds one of the places.
--
-- The check lives here, after the slot row is locked, so two concurrent
-- bookings of the same slot by the same client serialize: the second one sees
-- the first one's confirmed booking and gets ALREADY_BOOKED.
--
-- Error contract: ALREADY_BOOKED / P0006 (P0001 = SLOT_FULL,
-- P0002 = CANCELLATION_NOT_ALLOWED, P0003 = FORBIDDEN, P0004 = capacity below
-- confirmed bookings, P0005 = SLOT_NOT_BOOKABLE).
--
-- SECURITY DEFINER is restated on purpose: CREATE OR REPLACE resets it, and
-- 20261210113000_fix_is_admin_for_api_callers relies on it so the capacity
-- count sees other clients' bookings.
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

  IF EXISTS (
    SELECT 1 FROM public.bookings
      WHERE slot_id = NEW.slot_id
        AND client_id = NEW.client_id
        AND status = 'confirmed'
  ) THEN
    RAISE EXCEPTION 'ALREADY_BOOKED' USING ERRCODE = 'P0006';
  END IF;

  SELECT COUNT(*) INTO v_current FROM public.bookings
    WHERE slot_id = NEW.slot_id AND status = 'confirmed';

  IF v_current >= v_max THEN
    RAISE EXCEPTION 'SLOT_FULL' USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

-- Trigger before_booking_insert_check_capacity is unchanged: only the function
-- body is replaced.
