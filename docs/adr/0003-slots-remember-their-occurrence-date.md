# Slots remember the template day they were created for

A slot created by confirming an occurrence stores that day in its own column, `occurrence_date`, next to `slot_template_id`, and a unique index on the pair allows one slot per template and day. The day could be derived from `start_time`, and it was, but then moving a slot from Wednesday to Thursday made Wednesday look unconfirmed: the template offered it again, and a second slot could be created for the same occurrence. The stored date never changes when the slot is moved.

## Considered Options

- **A unique index on the template and the Kyiv date of `start_time`.** Rejected: it needs no new column, but it identifies an occurrence by a value an admin may edit. A moved slot frees its old day and takes another one.
- **Confirm through an RPC function**, as bookings do (ADR-0001). Rejected: only admins write slots, and the one race, confirming the same occurrence twice, is closed by the index. The other rules stay in the service.

## Consequences

- The index also covers cancelled slots, so a cancelled occurrence is never offered again. To bring that day back, an admin creates a slot by hand.
- The client sends only the template and the date. The time, price and other values come from the template as it is at that moment, not as the admin saw it.
- Deleting a template clears `slot_template_id` but leaves `occurrence_date`, so a slot may have a date without a template, never a template without a date.
- The unique index must be older than the exclusion constraint on overlaps, because Postgres checks a new row against the oldest index first. The other way round, requests that confirm the same occurrence at once deadlock, and PostgREST retries a deadlock without end. A migration that re-creates the index must re-create the constraint after it.
