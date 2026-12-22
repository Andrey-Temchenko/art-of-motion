---
name: add-migration
description: Change the database schema through a migration. Use when a task adds or alters a table, column, enum, RLS policy, trigger, SQL function or view, or when `types:check` fails.
---

# Add a migration

Ends with one commit that holds the migration, the generated types and the tests. Production gets the migration later, in the `release` skill.

The local stack must be running (`npx supabase status`); if it is not, ask the user to start Docker, then run `npx supabase start`.

## 1. Write the migration

`npx supabase migration new <snake_case_name>`, then write the SQL into the file it created. A migration that is already on `origin/integration` is frozen: change its result with a new one.

Open the file with a comment that gives the reason, and the issue if there is one, as `supabase/migrations/20261217120000_schedule_slots_function.sql` does. That file is also the model for a function.

State who gets access, because the defaults are too open:

- **Table**: `ENABLE ROW LEVEL SECURITY`, a policy for each kind of access somebody needs, and `REVOKE ALL ... FROM PUBLIC, anon, authenticated` with a `GRANT` of only what the policies serve.
- **Column**: RLS hides rows, not columns, so a new column is readable by everyone who reads the table. Visitors read `slots`. A value that some of those readers must not see goes into its own table.
- **Function**: `REVOKE EXECUTE ... FROM PUBLIC, anon, service_role`, then `GRANT EXECUTE` to the role that calls it. Nobody calls a trigger function directly, so it gets no `GRANT`. A `SECURITY DEFINER` function sets `search_path = ''` and checks its caller itself (ADR-0004).
- **View**: `WITH (security_invoker = true)`, so the RLS policies of its tables apply to the reader; without it the view bypasses them. Then `REVOKE ALL ... FROM anon, authenticated` and `GRANT SELECT` to its readers.

Done when every new object names its readers and writers.

## 2. Apply it and regenerate the types

```bash
npx supabase migration up
npm run types:generate
```

`migration up` skips a file it has applied before. After editing an applied file, use `npx supabase db reset`.

## 3. Carry the change through the code

- **Enum**: a new one gets a file in `src/constants/` shaped like `src/constants/slotStatus.ts`; a new value is added to the existing file.
- **SQLSTATE that a trigger or function raises**: the service translates it into a `DomainError`. `src/services/slotService.ts` names its codes at the top; pick one that no migration uses yet (`grep -rhoE "ERRCODE = '[A-Z0-9]+'" supabase/migrations | sort -u`).
- **`supabase/seed.sql`**: it starts by granting everything to every role, which undoes the migration's `REVOKE` locally. Repeat each `REVOKE`, and the `GRANT`s that follow it, in the block at its top, or the tests see rights that production does not give. Update its rows when the new schema rejects them.

`npm run tscheck` shows the code that the new types break.

## 4. Test the rule

Each new constraint, policy, trigger or function gets a case in `supabase/tests/`, through the service and under a real person's session (helpers in `supabase/tests/helpers.ts`). Test the refusal as well as the success: a policy that lets everyone through passes a success-only test.

## 5. Prove it from zero

`db reset` erases the local data. If the user may have entered data by hand, say so before running it.

```bash
npx supabase db reset
npm run types:generate
npm run test:db
npm run verify
```

`test:db` and `verify` do not depend on each other, so run them at the same time.

Done when all four pass and `types:generate` left no difference from step 2: the whole chain of migrations and the seed build from nothing, as in CI.

## 6. Commit and answer for production

Commit the migration, `src/types/database.types.ts`, the code and the tests together. The pre-commit hook compares the types with the local database.

In the pull request, under **Merge Danger** and next to its usual contents, answer one more question: **does the code now on `main` keep working with this migration applied?** The release applies migrations before it deploys the code, so for a while the old code runs on the new schema.

- **Yes**: say why (for example, it only adds a function).
- **No** (a dropped or renamed column, a new `NOT NULL`, a revoked right that the old code uses): split it. This release adds the new shape and moves the code; a later one removes the old shape. If it cannot be split, say so in the pull request, so the release stops there.
