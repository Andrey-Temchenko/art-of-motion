-- ==============================================================================
-- The schedule reads schedule_slots (#84).
--
-- Part of ADR-0004 (docs/adr/0004-no-service-role-in-the-app.md): the app has no
-- service role, so it cannot count other clients' bookings itself. This function
-- counts them and says whether the caller holds a place. It never says who the
-- others are: no client ids, no booking ids.
--
-- cancellable_until is the slot's start minus its cancellation_deadline_hours,
-- as in my_bookings and cancel_booking.
--
-- Nothing here is compared with the current time: the app does that, because
-- time passes while the page is open. book_slot still decides a booking.
--
-- SECURITY DEFINER: the count must see other clients' bookings, which RLS hides
-- from the caller. The caller check is auth.uid() itself.
-- ==============================================================================

-- The slots that start in the period, both ends included, earliest first.
CREATE FUNCTION public.schedule_slots(period_start TIMESTAMPTZ, period_end TIMESTAMPTZ)
RETURNS TABLE (
  id UUID,
  location public.club_location,
  start_time TIMESTAMPTZ,
  end_time TIMESTAMPTZ,
  max_capacity INTEGER,
  price NUMERIC,
  status public.slot_status,
  workout_title TEXT,
  confirmed_bookings INTEGER,
  booked_by_you BOOLEAN,
  cancellable_until TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_client_id UUID := (SELECT auth.uid());
BEGIN
  IF v_client_id IS NULL THEN
    RAISE EXCEPTION 'schedule_slots needs a signed-in user' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
    SELECT
      s.id,
      s.location,
      s.start_time,
      s.end_time,
      s.max_capacity,
      s.price,
      s.status,
      wt.title,
      count(b.id)::INTEGER,
      -- No confirmed bookings: bool_or answers NULL.
      COALESCE(bool_or(b.client_id = v_client_id), FALSE),
      s.start_time - make_interval(hours => s.cancellation_deadline_hours)
    FROM public.slots s
    JOIN public.workout_types wt ON wt.id = s.workout_type_id
    LEFT JOIN public.bookings b
      ON b.slot_id = s.id
      AND b.status = 'confirmed'::public.booking_status
    WHERE s.start_time BETWEEN schedule_slots.period_start AND schedule_slots.period_end
    GROUP BY s.id, wt.title
    ORDER BY s.start_time, s.id;
END;
$$;

-- Functions are executable by PUBLIC by default, and Supabase grants them to anon and
-- service_role as well; only signed-in users read the schedule.
REVOKE EXECUTE ON FUNCTION public.schedule_slots(TIMESTAMPTZ, TIMESTAMPTZ) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.schedule_slots(TIMESTAMPTZ, TIMESTAMPTZ) TO authenticated;
