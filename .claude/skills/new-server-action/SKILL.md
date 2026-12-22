---
name: new-server-action
description: Add a server action from the service rule to the text on the screen. Use when a screen needs a new mutation, or when an existing action gets a new failure code.
---

# New server action

The path runs service → action → text → component. The types connect most of it; the places they do not cover are marked **Seam**.

"Layers" in `AGENTS.md` has the rules of each layer and ADR-0002 the reasons. Copy the shape from living code:

- `src/actions/adminSlots.ts`: actions, both ways to refuse
- `src/services/slotService.ts`: a service that translates database errors
- `src/components/admin/slots/CancelSlotButton.tsx`: a button that calls an action
- `src/components/shared/SlotForm.tsx`: a form that calls an action

For a new failure code on an existing action, start at the step where the code is born and go through the rest.

## 1. Service

Put the rule in `src/services/` and the query in `src/repositories/` (with its interface in `src/repositories/types.ts` and its fake in `mockRepositories.ts`). If the rule needs a schema change, use the `add-migration` skill first.

An expected refusal is `throw new DomainError(code, message)`; reuse a code from `DomainErrorCode` in `src/services/types.ts` when one fits, and add a new one there when none does. A database failure passes through as it is.

**Seam:** RLS hides rows instead of failing. An update or delete that matched no row looks like a success, so the repository ends it with `.select('id').single()`, which makes a missing row an error (`PGRST116`), as `src/repositories/slotRepository.ts` does. Where a person can meet that case, the service turns it into `NOT_FOUND`. A forbidden insert does fail, with 42501.

## 2. Action

Declare it with `defineAction` in the file of its area in `src/actions/`.

- `access`: the narrowest level that works. `public` is for work without a session (sign-in, registration, sign-out): nothing is checked, and `run` gets no caller.
- `input`: a zod schema of one object (not `FormData`), shared with the form when there is one (`src/lib/validators/`). Ids use `uuidSchema`.
- `domainErrors`: **Seam:** TypeScript cannot see what a service throws. Follow every call that `run` makes down to its `throw new DomainError`, and list each code. A forgotten one reaches the person as the general `UNEXPECTED` text.
- `invalidates`: **Seam:** a forgotten page shows old data. Search for every page that reads what the action writes, the other role's pages included, and list its route. They are refreshed after a refusal too.

## 3. Text

Add each new code to `actionErrors` in `locales/dictionary.json` in `uk`, `ru` and `en`, then run `npm run locales:split`. Take the names of things from `GLOSSARY.md`; a term it lacks is one to raise with the user.

## 4. Component

Call the action inside `startTransition`, and look the text up by `result.error`. Where this screen needs other words, override that one code locally, as `CancelSlotButton.tsx` does with `errorTexts`.

**Seam:** a missing session or a wrong role arrives as a thrown redirect. The `catch` calls `unstable_rethrow(err)` first, then shows `UNEXPECTED`.

## 5. Tests

- **The rule**: a database test in `supabase/tests/`, through the service, for the success, each refusal, and a caller without the right.
- **The action**: a unit test next to it only where `run` decides something itself, such as turning an outcome into a code. `defineAction` has its own tests.
- **The component**: that a refusal shows its text, in English.

Run `npm run test:db` and `npm run verify`, at the same time: they do not depend on each other.

Done when both are clean and every code the action can return has been traced from its `throw` or `fail` to a text.
