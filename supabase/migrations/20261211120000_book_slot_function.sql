-- ==============================================================================
-- A client books a slot, or rebooks one they cancelled, through book_slot.
--
-- Part of ADR-0001 (docs/adr/0001-bookings-written-only-through-rpc.md): the
-- book_slot and cancel_booking functions become the only way to change a
-- booking, and each answers with a typed outcome instead of raising error codes
-- the app has to string-match. This migration adds:
--   * booking_outcome, with every outcome of booking AND cancelling, so
--     cancel_booking (#26) only uses it;
--   * booking_result, the outcome plus the details the admin notification
--     needs, filled only when something changed;
--   * book_slot(slot_id).
--
-- Direct writes to bookings stay allowed (RLS policies and the triggers
-- check_slot_capacity / enforce_booking_cancellation_only are unchanged) until
-- #30 closes direct writes and moves the client rules out of the triggers.
-- The triggers still fire on book_slot's own INSERT and UPDATE and re-check
-- the same rules on the same locked slot, so they agree with book_slot and
-- never refuse what it allowed.
-- ==============================================================================

CREATE TYPE public.booking_outcome AS ENUM (
  -- booking
  'BOOKED',
  'SLOT_NOT_BOOKABLE',
  'SLOT_FULL',
  'ALREADY_BOOKED',
  -- cancelling
  'CANCELLED',
  'PAST_DEADLINE',
  'ALREADY_CANCELLED',
  'NOT_FOUND',
  'STARTED'
);

CREATE TYPE public.booking_result AS (
  outcome public.booking_outcome,
  client_name TEXT,
  client_phone TEXT,
  workout_title TEXT,
  club public.club_location,
  start_time TIMESTAMPTZ
);

-- ------------------------------------------------------------------------------
-- book_slot: the client is always the session's user (auth.uid()).
--
-- Order of checks, after the slot row is locked so concurrent bookings of one
-- slot serialize:
--   1. the slot is bookable: it exists, is scheduled and has not started;
--   2. the client does not already hold a confirmed booking on it (checked
--      before capacity, so the holder of the last place hears ALREADY_BOOKED);
--   3. a place is free.
-- A cancelled booking of the same client is rebooked in place (the
-- UNIQUE(slot_id, client_id) row is reused) and answers BOOKED.
--
-- SECURITY DEFINER: the capacity count must see other clients' bookings, which
-- RLS hides from the caller. The caller check is auth.uid() itself.
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.book_slot(slot_id UUID)
RETURNS public.booking_result
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_client_id UUID := (SELECT auth.uid());
  v_slot public.slots%ROWTYPE;
  v_booking_id UUID;
  v_booking_status public.booking_status;
  v_confirmed INTEGER;
  v_result public.booking_result;
BEGIN
  IF v_client_id IS NULL THEN
    RAISE EXCEPTION 'book_slot needs a signed-in user' USING ERRCODE = '42501';
  END IF;

  SELECT s.* INTO v_slot
    FROM public.slots s
    WHERE s.id = book_slot.slot_id
    FOR UPDATE;

  IF NOT FOUND
     OR v_slot.status IS DISTINCT FROM 'scheduled'::public.slot_status
     OR v_slot.start_time <= now() THEN
    v_result.outcome := 'SLOT_NOT_BOOKABLE';
    RETURN v_result;
  END IF;

  SELECT b.id, b.status INTO v_booking_id, v_booking_status
    FROM public.bookings b
    WHERE b.slot_id = book_slot.slot_id
      AND b.client_id = v_client_id;

  IF v_booking_status = 'confirmed'::public.booking_status THEN
    v_result.outcome := 'ALREADY_BOOKED';
    RETURN v_result;
  END IF;

  SELECT count(*) INTO v_confirmed
    FROM public.bookings b
    WHERE b.slot_id = book_slot.slot_id
      AND b.status = 'confirmed'::public.booking_status;

  IF v_confirmed >= v_slot.max_capacity THEN
    v_result.outcome := 'SLOT_FULL';
    RETURN v_result;
  END IF;

  IF v_booking_id IS NULL THEN
    INSERT INTO public.bookings (slot_id, client_id, status)
      VALUES (book_slot.slot_id, v_client_id, 'confirmed'::public.booking_status);
  ELSE
    UPDATE public.bookings b
      SET status = 'confirmed'::public.booking_status,
          created_at = now()
      WHERE b.id = v_booking_id;
  END IF;

  SELECT 'BOOKED'::public.booking_outcome, p.full_name, p.phone, wt.title, v_slot.location, v_slot.start_time
    INTO STRICT v_result
    FROM public.profiles p
    JOIN public.workout_types wt ON wt.id = v_slot.workout_type_id
    WHERE p.id = v_client_id;

  RETURN v_result;
END;
$$;

-- Functions are executable by PUBLIC by default; only signed-in users book.
REVOKE EXECUTE ON FUNCTION public.book_slot(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.book_slot(UUID) TO authenticated;
