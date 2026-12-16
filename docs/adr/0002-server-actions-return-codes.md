# Server actions take typed objects and return codes, not messages

Every server action runs through one pipeline (`defineAction`). An action takes a typed object, not `FormData`, and returns `{success: true; data} | {success: false; error: Code}`, where `Code` is a string union per action (`SLOT_FULL`, `OVERLAP`, `VALIDATION`, `UNEXPECTED`...). The client turns a code into text through its dictionary. The server never sends a human-readable message, never sends an exception's text, and does not report errors per field: forms already validate with the same zod schema in the browser, so a server-side validation failure means a bug or a forged request and gets the one code `VALIDATION`. We chose this because the action then needs no locale, the result is plain data that tests can compare, and wording that differs by role (an admin and a client cancelling the same booking) stays in the UI.

## Considered Options

- **Translate on the server**, with the locale from an argument or the `NEXT_LOCALE` cookie, and return ready text. Rejected: every action would need the locale, and tests would compare strings.
- **Keep the `useActionState` signature `(prevState, formData)`** for progressive enhancement. Rejected: no form uses `useActionState`, every form submits through JavaScript, and the `FormData` round trip only added `parseInt` and `as string` casts.

## Consequences

- Forms do not work with JavaScript turned off.
- If the client and server schemas drift apart, the user sees a general message instead of a highlighted field.
- `DomainError` carries a typed code; its message is for logs only. Database failures are not domain errors: they reach the pipeline unwrapped and become `UNEXPECTED`.
- TypeScript cannot see what a function throws, so an action lists the domain errors its work may throw (`domainErrors`). Only those become failure codes and join the action's code union; any other domain error is logged and becomes `UNEXPECTED`. An action that forgets a code shows the general message, not the specific one.
- An action is typed by its schema's input, so a form gets a compile error for a wrong field. At runtime the input is still untrusted and goes through the schema.
- The auth callback is a link, not an action: Google and the reset email open it, so it cannot return a result. It passes a failure on as a code in the address of the page it leads to (`?error=GOOGLE_SIGN_IN_FAILED`), never as text. Anyone can write such an address, so a page shows a text only for the code it knows and ignores any other value.
