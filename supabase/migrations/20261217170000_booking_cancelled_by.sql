-- ==============================================================================
-- Each cancelled booking remembers who cancelled it (#96).
--
-- Until now a cancelled booking said only that it was cancelled, so a client
-- could not tell their own cancellation from the studio's.
--
--   * bookings.cancelled_by: 'client' is the person who holds the booking,
--     'admin' is an admin who cancelled this one booking of someone else,
--     'slot' is the cancellation of the whole slot. A check constraint keeps it
--     set exactly when the booking is cancelled. It binds every role, so a
--     trusted context that writes a cancelled booking directly must say who
--     cancelled it.
--   * cancel_booking writes 'client' when the caller holds the booking, even if
--     they are an admin. cancelled_by_admin in its answer is a different
--     question, whether to notify the admin, and still follows is_admin().
--   * book_slot clears the column when it rebooks.
--   * cancel_slot_bookings writes 'slot'. It touches only confirmed bookings,
--     so an earlier cancellation keeps its author.
--   * my_bookings exposes the column.
--
-- The three functions are otherwise unchanged (see 20261211120000,
-- 20261214090000 and 20260729104000), and CREATE OR REPLACE keeps their grants.
-- cancel_slot_bookings also gets the empty search_path of the other two, with
-- its names qualified; what it does is the same.
--
-- Existing cancelled rows are filled before the constraint is added: 'slot'
-- when the slot is cancelled, otherwise 'client'. This is a guess, as nothing
-- recorded the author; production had no bookings on 2026-12-17.
--
-- Rollout: must go to production before the code, because the new code reads
-- my_bookings.cancelled_by. The old code keeps working with it, as no signature
-- changes.
-- ==============================================================================

CREATE TYPE public.booking_cancelled_by AS ENUM ('client', 'admin', 'slot');

ALTER TABLE public.bookings ADD COLUMN cancelled_by public.booking_cancelled_by;

UPDATE public.bookings b
  SET cancelled_by = CASE
    WHEN s.status = 'cancelled'::public.slot_status THEN 'slot'::public.booking_cancelled_by
    ELSE 'client'::public.booking_cancelled_by
  END
  FROM public.slots s
  WHERE s.id = b.slot_id
    AND b.status = 'cancelled'::public.booking_status;

ALTER TABLE public.bookings
  ADD CONSTRAINT bookings_cancelled_by_when_cancelled
  CHECK ((status = 'cancelled'::public.booking_status) = (cancelled_by IS NOT NULL));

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
          cancelled_by = NULL,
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
    SET status = 'cancelled'::public.booking_status,
        cancelled_by = CASE
          WHEN v_client_id = v_caller_id THEN 'client'::public.booking_cancelled_by
          ELSE 'admin'::public.booking_cancelled_by
        END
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

CREATE OR REPLACE FUNCTION public.cancel_slot_bookings()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  UPDATE public.bookings
    SET status = 'cancelled'::public.booking_status,
        cancelled_by = 'slot'::public.booking_cancelled_by
    WHERE slot_id = NEW.id
      AND status = 'confirmed'::public.booking_status;

  RETURN NEW;
END;
$$;

-- CREATE OR REPLACE VIEW can only add columns at the end. It keeps the grants,
-- but not the options, so security_invoker is repeated.
CREATE OR REPLACE VIEW public.my_bookings
WITH (security_invoker = true)
AS
SELECT
  b.id,
  b.client_id,
  b.status,
  s.id AS slot_id,
  s.start_time,
  s.end_time,
  s.location,
  s.price,
  s.cancellation_deadline_hours,
  s.start_time - make_interval(hours => s.cancellation_deadline_hours) AS cancellable_until,
  wt.title AS workout_title,
  b.cancelled_by
FROM public.bookings b
JOIN public.slots s ON s.id = b.slot_id
JOIN public.workout_types wt ON wt.id = s.workout_type_id;
