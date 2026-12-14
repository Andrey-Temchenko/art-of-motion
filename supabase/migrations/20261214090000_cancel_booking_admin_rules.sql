-- ==============================================================================
-- An admin cancels a client's booking through cancel_booking (#27).
--
-- Part of ADR-0001 (docs/adr/0001-bookings-written-only-through-rpc.md): the
-- admin's cancellation goes through the same function as the client's, instead
-- of a service-role UPDATE that skipped every booking rule.
--
-- cancel_booking picks the rules with is_admin():
--   * a client may cancel only their own confirmed booking, strictly before
--     the cancellation deadline (unchanged, see 20261211150000); someone
--     else's booking answers NOT_FOUND;
--   * an admin may cancel any confirmed booking strictly before its slot
--     starts, regardless of the cancellation deadline, and hears STARTED at or
--     after the start, so the attendance numbers in the admin analytics stay
--     true;
--   * an already cancelled booking answers ALREADY_CANCELLED for both,
--     checked before the time rules, as before.
--
-- The admin is not told about their own cancellations. booking_result gains
-- cancelled_by_admin, which cancel_booking sets whenever it cancels, so the
-- booking service can skip the notification while still treating missing
-- details as a bug. book_slot leaves the new field NULL: its SELECT ... INTO
-- fills the attributes it lists and PL/pgSQL sets the rest to NULL.
--
-- Locks are unchanged: the slot row FOR SHARE, then the booking row FOR
-- UPDATE, in the same order as book_slot. The enforce_booking_cancellation_only
-- trigger lets an admin's UPDATE through (is_admin()), so it never refuses
-- what cancel_booking decided.
--
-- SECURITY DEFINER: the function bypasses RLS, so the is_admin() and
-- ownership checks are the security boundary. Grants are kept by
-- CREATE OR REPLACE.
-- ==============================================================================

ALTER TYPE public.booking_result ADD ATTRIBUTE cancelled_by_admin BOOLEAN;

CREATE OR REPLACE FUNCTION public.cancel_booking(booking_id UUID)
RETURNS public.booking_result
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller_id UUID := (SELECT auth.uid());
  v_is_admin BOOLEAN := public.is_admin();
  v_client_id UUID;
  v_slot_id UUID;
  v_slot public.slots%ROWTYPE;
  v_booking_status public.booking_status;
  v_result public.booking_result;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'cancel_booking needs a signed-in user' USING ERRCODE = '42501';
  END IF;

  -- A booking never moves to another slot or client, so this unlocked read
  -- stays true while the locks below are taken.
  SELECT b.slot_id, b.client_id INTO v_slot_id, v_client_id
    FROM public.bookings b
    WHERE b.id = cancel_booking.booking_id
      AND (v_is_admin OR b.client_id = v_caller_id);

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
    FOR UPDATE;

  IF v_booking_status = 'cancelled'::public.booking_status THEN
    v_result.outcome := 'ALREADY_CANCELLED';
    RETURN v_result;
  END IF;

  IF v_is_admin THEN
    IF now() >= v_slot.start_time THEN
      v_result.outcome := 'STARTED';
      RETURN v_result;
    END IF;
  ELSIF now() >= v_slot.start_time - make_interval(hours => v_slot.cancellation_deadline_hours) THEN
    v_result.outcome := 'PAST_DEADLINE';
    RETURN v_result;
  END IF;

  UPDATE public.bookings b
    SET status = 'cancelled'::public.booking_status
    WHERE b.id = cancel_booking.booking_id;

  SELECT 'CANCELLED'::public.booking_outcome, p.full_name, p.phone, wt.title, v_slot.location, v_slot.start_time,
         v_is_admin
    INTO STRICT v_result
    FROM public.profiles p
    JOIN public.workout_types wt ON wt.id = v_slot.workout_type_id
    WHERE p.id = v_client_id;

  RETURN v_result;
END;
$$;
