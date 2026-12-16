-- ==============================================================================
-- Slots remember the template day they were created for (#74).
--
-- ADR-0003 (docs/adr/0003-slots-remember-their-occurrence-date.md): confirming an
-- occurrence stores its Kyiv date in slots.occurrence_date, and the date never
-- changes when the slot is moved or cancelled. The template then never offers
-- that day again.
--
-- The unique index covers every slot status on purpose, cancelled included, and
-- closes the one race: two admins confirming the same occurrence at once. Slots
-- created by hand have no template, so the index does not bind them. It starts
-- with slot_template_id, so it also does the work of idx_slots_template_id.
--
-- The check allows a date without a template: deleting a template clears only
-- slot_template_id (ON DELETE SET NULL), and its slots stay.
-- ==============================================================================

ALTER TABLE public.slots ADD COLUMN occurrence_date DATE;

COMMENT ON COLUMN public.slots.occurrence_date IS
  'The Kyiv date of the template occurrence this slot was created for. It stays when the slot is moved.';

-- The best guess for slots created before the column: the day they start on.
UPDATE public.slots
SET occurrence_date = (start_time AT TIME ZONE 'Europe/Kyiv')::DATE
WHERE slot_template_id IS NOT NULL;

CREATE UNIQUE INDEX one_slot_per_occurrence
  ON public.slots(slot_template_id, occurrence_date);

DROP INDEX public.idx_slots_template_id;

-- Re-created unchanged, only to be younger than the unique index: Postgres checks a
-- new row against the indexes of a table from the oldest to the youngest. With the
-- exclusion constraint first, simultaneous confirmations of one occurrence deadlock:
-- each has stored its row and waits for the others. PostgREST retries a deadlock
-- without end, so from three requests on they can hold its connections for good. The
-- unique index makes the later requests wait for the first one and then refuses them.
ALTER TABLE public.slots
  DROP CONSTRAINT no_overlapping_active_slots,
  ADD CONSTRAINT no_overlapping_active_slots
  EXCLUDE USING gist (
    tstzrange(start_time, end_time, '[)') WITH &&
  ) WHERE (status <> 'cancelled'::slot_status);

ALTER TABLE public.slots
  ADD CONSTRAINT template_slot_has_occurrence_date
  CHECK (slot_template_id IS NULL OR occurrence_date IS NOT NULL);
