-- ==============================================================================
-- Close direct writes to bookings (#30).
--
-- ADR-0001 (docs/adr/0001-bookings-written-only-through-rpc.md): book_slot and
-- cancel_booking are the only way a signed-in user changes a booking. Until now
-- they ran on top of direct writes that stayed open; this migration closes them.
--
--   * Booking: the authenticated role loses INSERT on bookings, the INSERT
--     policy goes, and the check_slot_capacity trigger goes with its function.
--     Its client rules (bookable slot, already booked, capacity) live in
--     book_slot, which locks the slot row before checking, so concurrent
--     bookings of one slot still serialize.
--   * Changing a booking: the authenticated role loses UPDATE on bookings, the
--     UPDATE policy goes, and the enforce_booking_cancellation_only trigger
--     goes with its function. Its client rules (only cancel or rebook, never
--     repoint a booking, capacity on rebook) live in book_slot and
--     cancel_booking; the cancellation deadline lives in cancel_booking.
--
-- Nothing is kept in the triggers as a second line of defence: ADR-0001 rejects
-- writing every rule twice. The SELECT policy on bookings is unchanged, so a
-- client still reads only their own bookings (also through my_bookings).
--
-- Still allowed:
--   * trusted contexts without a user session (migrations, seed.sql, the
--     service role) write bookings directly and are held to no booking rule.
--     The old check_slot_capacity checked capacity and ALREADY_BOOKED on their
--     inserts too; now such a write can overbook a slot. No trusted context
--     books for a client today; one that ever does must check those rules
--     itself;
--   * cancelling a slot still cancels every confirmed booking on it: the
--     on_slot_cancelled trigger's cancel_slot_bookings() runs as SECURITY
--     DEFINER, as the table owner, so neither the grants nor RLS stop it, and
--     no trigger on bookings is left to refuse it.
--
-- Rollout: this breaks the direct writes the app made before #25-#29. Apply it
-- together with the deploy of that code, right before it.
-- ==============================================================================

REVOKE INSERT, UPDATE ON public.bookings FROM anon, authenticated;

DROP POLICY "Clients can create bookings for themselves" ON public.bookings;
DROP POLICY "Clients can cancel or rebook; Admins can modify any" ON public.bookings;

DROP TRIGGER before_booking_insert_check_capacity ON public.bookings;
DROP FUNCTION public.check_slot_capacity();

DROP TRIGGER before_booking_update_enforce_client_scope ON public.bookings;
DROP FUNCTION public.enforce_booking_cancellation_only();
