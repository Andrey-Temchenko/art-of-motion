-- ==============================================================================
-- A client cancels their booking through cancel_booking.
--
-- Part of ADR-0001 (docs/adr/0001-bookings-written-only-through-rpc.md): the
-- book_slot and cancel_booking functions become the only way to change a
-- booking. cancel_booking answers with a booking_outcome (added with
-- book_slot) plus the details the admin notification needs, filled only when
-- the booking was cancelled.
--
-- This migration covers clients only. The admin rules (any confirmed booking
-- strictly before its slot starts, STARTED after that) come with #27; until
-- then an admin who calls cancel_booking is held to the client rules.
--
-- Direct writes to bookings stay allowed until #30 closes them. The
-- enforce_booking_cancellation_only trigger still fires on this function's
-- UPDATE; a confirmed -> cancelled change of the caller's own booking is
-- exactly what it allows, so it never refuses what cancel_booking decided.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- cancel_booking: the client is always the session's user (auth.uid()).
--
-- Order of checks:
--   1. the booking exists and is the caller's; someone else's booking answers
--      NOT_FOUND too, so nobody can learn which bookings exist;
--   2. it is not cancelled already (checked before the deadline, so a second
--      cancel past the deadline still hears ALREADY_CANCELLED);
--   3. it is strictly before the cancellation deadline. The deadline is live:
--      computed from the slot's current start time and
--      cancellation_deadline_hours, never stored on the booking.
--
-- Locks: the slot row FOR SHARE, so an admin cannot move the slot or change
-- its deadline between the check and the UPDATE, then the booking row FOR
-- UPDATE, so two cancellations of one booking serialize and the second one
-- hears ALREADY_CANCELLED. The slot is locked before the booking, in the same
-- order as book_slot, so the two functions cannot deadlock each other.
--
-- SECURITY DEFINER: the function bypasses RLS, so the ownership check in
-- step 1 is the security boundary.
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cancel_booking(booking_id UUID)
RETURNS public.booking_result
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_client_id UUID := (SELECT auth.uid());
  v_slot_id UUID;
  v_slot public.slots%ROWTYPE;
  v_booking_status public.booking_status;
  v_result public.booking_result;
BEGIN
  IF v_client_id IS NULL THEN
    RAISE EXCEPTION 'cancel_booking needs a signed-in user' USING ERRCODE = '42501';
  END IF;

  -- A booking never moves to another slot or client, so this unlocked read
  -- stays true while the locks below are taken.
  SELECT b.slot_id INTO v_slot_id
    FROM public.bookings b
    WHERE b.id = cancel_booking.booking_id
      AND b.client_id = v_client_id;

  IF NOT FOUND THEN
    v_result.outcome := 'NOT_FOUND';
    RETURN v_result;
  END IF;

  SELECT s.* INTO STRICT v_slot
    FROM public.slots s
    WHERE s.id = v_slot_id
    FOR SHARE;

  SELECT b.status INTO STRICT v_booking_status
    FROM public.bookings b
    WHERE b.id = cancel_booking.booking_id
      AND b.client_id = v_client_id
    FOR UPDATE;

  IF v_booking_status = 'cancelled'::public.booking_status THEN
    v_result.outcome := 'ALREADY_CANCELLED';
    RETURN v_result;
  END IF;

  IF now() >= v_slot.start_time - make_interval(hours => v_slot.cancellation_deadline_hours) THEN
    v_result.outcome := 'PAST_DEADLINE';
    RETURN v_result;
  END IF;

  UPDATE public.bookings b
    SET status = 'cancelled'::public.booking_status
    WHERE b.id = cancel_booking.booking_id;

  SELECT 'CANCELLED'::public.booking_outcome, p.full_name, p.phone, wt.title, v_slot.location, v_slot.start_time
    INTO STRICT v_result
    FROM public.profiles p
    JOIN public.workout_types wt ON wt.id = v_slot.workout_type_id
    WHERE p.id = v_client_id;

  RETURN v_result;
END;
$$;

-- Functions are executable by PUBLIC by default; only signed-in users cancel.
REVOKE EXECUTE ON FUNCTION public.cancel_booking(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_booking(UUID) TO authenticated;
