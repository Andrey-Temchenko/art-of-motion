# The app has no service role: the database decides access

Some repository functions ran with the service role, which bypasses RLS, and others ran as the signed-in person, and nothing in their interface said which. Such a function is only as safe as the check its caller remembers to make: one admin page forgot it, and any registered client could read client names and emails. We decided that the app never uses the service role. Every query runs as the signed-in person, RLS decides what that person may read and write, and the app does not hold the secret key at all. The one read that needs more than RLS allows, how many places are taken on each slot of the schedule, goes through a database function, `schedule_slots`, which returns the count and whether the caller holds a place, never who the other clients are.

## Considered Options

- **Pass an `Actor` (admin or client) to the services and build the repositories for it, with one adapter for RLS and one for the service role.** Rejected: access would show in the types, but the bypass would stay, and a wrong `Actor` would expose everything again. Without the service role the second adapter has nothing to do.
- **A view instead of the function.** Rejected: a view with the caller's rights cannot count other clients' bookings, and a view with its owner's rights bypasses RLS for every query on it, which Supabase reports as a security problem.

## Consequences

- `requireRole` and `requireUser` on a page or an action decide where a person is sent; they are no longer the only thing between a client and other people's data. Pages must still call them.
- RLS does not refuse a forbidden update, it changes no rows and reports no error. A repository update that changes no rows therefore throws.
- The policies are now the protection, so the database tests check them with real client and admin sessions, and CI runs those tests.
- Functions that are `SECURITY DEFINER` bypass RLS, so each one checks its caller itself, as in ADR-0001.
- Tests, `seed.sql` and migrations may still use the service role or the owner's rights.
- Work without a signed-in person, such as a scheduled job or a webhook, has no way to reach protected data. It needs a new decision, not a quiet return of the key.
