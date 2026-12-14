-- ==============================================================================
-- The client's bookings page reads my_bookings (#28).
--
-- Part of ADR-0001 (docs/adr/0001-bookings-written-only-through-rpc.md): the
-- cancellation deadline is written down only in the database. The view gives
-- each booking what the bookings page shows (its slot and workout) plus
-- cancellable_until, the slot's start minus its cancellation_deadline_hours.
-- Apart from cancel_booking, this is the only place that knows that formula;
-- the app compares cancellable_until with the current time and never computes
-- the deadline itself.
--
-- The deadline is live: it is computed from the slot as it is now, so a moved
-- slot or a changed cancellation_deadline_hours shows on the next read.
--
-- security_invoker = true: the view runs with the caller's rights, so the
-- SELECT policy on bookings still applies and a client sees only their own
-- bookings through it. slots and workout_types are readable by everyone, so
-- the inner joins drop no booking a client may see.
--
-- Read-only: bookings change only through book_slot and cancel_booking, so
-- authenticated gets SELECT and nothing else, and anon gets nothing. Locally
-- seed.sql grants every table to anon and authenticated again; there the
-- SELECT policy on bookings still shows anon no rows.
-- ==============================================================================

CREATE VIEW public.my_bookings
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
  wt.title AS workout_title
FROM public.bookings b
JOIN public.slots s ON s.id = b.slot_id
JOIN public.workout_types wt ON wt.id = s.workout_type_id;

REVOKE ALL ON public.my_bookings FROM anon, authenticated;
GRANT SELECT ON public.my_bookings TO authenticated;
