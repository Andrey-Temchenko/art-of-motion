# Bookings are written only through RPC functions

Booking rules (bookable slot, capacity, duplicate booking, rebooking, cancellation deadline) used to be spread over RLS policies, two triggers on `bookings` and TypeScript code, and every write path had to pass all of them. We decided that the `book_slot` and `cancel_booking` RPC functions are the only way to change `bookings`: the `authenticated` role loses direct INSERT and UPDATE on the table, the INSERT and UPDATE policies are dropped, and the triggers' client rules move into the functions. Each rule then lives in exactly one place, and the functions return a typed outcome instead of raising error codes that the app has to string-match.

## Considered Options

- **Keep RLS and triggers as a second line of defence under the RPC functions.** Rejected: every rule would again exist twice, which is the problem this decision removes.

## Consequences

- The functions run as `SECURITY DEFINER`, so RLS no longer protects these writes. Each function checks the caller itself (`auth.uid()` for clients, `is_admin()` for admin cancellation), and those checks are covered by tests against the local database.
- Admin cancellation goes through `cancel_booking` as well, instead of a service-role update that skipped the rules.
- Trusted contexts without a user session (migrations, `seed.sql`, the service role) may still write `bookings` directly.
- Slot cancellation keeps cancelling bookings through its own trigger on `slots`; it is part of the slot's behaviour, not a client write.
