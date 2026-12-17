-- ==============================================================================
-- A slot that has started cannot be cancelled (#95).
--
-- Cancelling a slot cancels every confirmed booking on it, so cancelling one
-- that has started removes started bookings from the attendance numbers.
-- cancel_booking already refuses an admin who cancels one such booking; this
-- closes the same hole for the whole slot.
--
-- A trigger and not a cancel_slot function: an admin may write slots directly,
-- and would bypass a function. It binds every role, the service role included.
--
--   * The start is compared with the database's clock, and a slot counts as
--     started from the exact moment of its start, as in book_slot and
--     cancel_booking.
--   * It is the stored start (OLD), so one update cannot cancel the slot and
--     move it into the future at the same time.
--   * A slot that is already cancelled is let through: cancelling it again
--     changes nothing, also after its start.
--   * A plain BEFORE UPDATE (not "OF status"), for the reason given at
--     before_slot_update_check_capacity in 20260729104000.
--
-- Error contract: SLOT_STARTED / P0007 (P0001 = SLOT_FULL,
-- P0002 = CANCELLATION_NOT_ALLOWED, P0003 = FORBIDDEN, P0004 = capacity below
-- confirmed bookings, P0005 = SLOT_NOT_BOOKABLE, P0006 = ALREADY_BOOKED).
-- The slot service turns it into the refusal STARTED.
--
-- Rollout: can go to production before the code. Until the deploy, cancelling a
-- started slot shows the general error.
-- ==============================================================================

CREATE FUNCTION public.refuse_cancelling_started_slot()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF now() >= OLD.start_time THEN
    RAISE EXCEPTION 'SLOT_STARTED' USING ERRCODE = 'P0007';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER before_slot_cancel_check_start
  BEFORE UPDATE ON public.slots
  FOR EACH ROW
  WHEN (NEW.status = 'cancelled'::public.slot_status AND OLD.status IS DISTINCT FROM 'cancelled'::public.slot_status)
  EXECUTE FUNCTION public.refuse_cancelling_started_slot();
