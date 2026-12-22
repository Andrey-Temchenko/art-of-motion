<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Art Of Motion

Next.js 16 (App Router only), Supabase, Tailwind CSS v4, Shadcn UI on Base UI, Zod 4.

- `GLOSSARY.md`: the names of things. Use its terms in code, texts and issues.
- `docs/adr/`: decisions and their reasons. Read the ones that touch your area before changing it.
- `docs/development.md`: read before starting the local stack, running database or end-to-end tests, or touching CI.

## Working on a Task

- **Verify**: after any coding task run `npm run verify` (TypeScript, ESLint, unit tests) and fix every error and warning before presenting the result. After changing a service, policy, trigger or SQL function run `npm run test:db` too: `verify` does not include it. `npm run test:watch` never exits, so use `npm run test`.
- **Lint**: `eslint-disable` comments are ignored and `@ts-*` comments are errors. Fix the code the error points to.
- **Runtime checks**: to confirm that a UI change works in the running app, use the `next-dev-loop` skill. Its browser half needs the global `agent-browser` CLI: ask before installing it.
- **Commits**: Conventional Commits, checked by `commitlint`.
- **Hyphens only**: write a plain hyphen (`-`) where an em-dash would go, in documentation, commit messages and responses too. ESLint checks only code and `locales/dictionary.json`. The block at the top of this file is the exception: `next dev` rewrites it.

## Layers

Pages and Server Actions call services (`src/services/`), services call repositories (`src/repositories/`).

- **Page access**: every page under `admin/` and `dashboard/` that loads data MUST call `requireRole` or `requireUser` itself, before loading it. The layout's check does not stop the page: both render at once, and the page's data reaches the response even when the layout redirects.
- **No service role**: every query runs as the signed-in person and RLS decides access. What RLS cannot allow goes through a `SECURITY DEFINER` function that checks its caller itself ([ADR-0004](docs/adr/0004-no-service-role-in-the-app.md)).
- **Services** hold all business logic, data transformations and the translation of database errors into domain errors. Components and pages receive clean, typed data ready to render.
- **Repositories** only run queries and return raw data. They throw raw database errors.
- **Repository registry**: a service takes it as its last, default argument (`repos = getRepositories()`), so a test can pass a fake one.
- **Layer types** live in the layer's own `types.ts`. `src/types/` is only for the generated database types.
- **Data loading**: Server Components load data through services. Let a failure throw, so that `error.tsx` handles it; catch it only when there is a real fallback to show.

### Server Actions

Use the `new-server-action` skill to add an action or a failure code.

- An action lives in `src/actions/` and is declared with `defineAction`, never as a hand-written `async function`. The pipeline checks the session, validates the input, logs failures and refreshes stale pages, so an action does none of that by hand.
- `access` is the only guard of an action: `src/proxy.ts` does not check action requests.
- An action returns a code, never message text. The screen turns it into text through `actionErrors` in the dictionary ([ADR-0002](docs/adr/0002-server-actions-return-codes.md)).

## Database

- Change the schema only through a migration, with the `add-migration` skill. A person applies migrations to production.
- `src/types/database.types.ts` is generated from the local database: `npm run types:generate`, never by hand.
- Type query results with the generated types, and joins with `QueryData<typeof query>`. Never use `as unknown as Type`.
- Take enum values from `src/constants/` (`CLUB_LOCATION`, `SLOT_STATUS`), never as string literals. A new database enum gets its own file there.

## Where Values Live

- **Texts**: `locales/dictionary.json`, in `uk`, `ru` and `en`. Then run `npm run locales:split`; it writes `locales/generated/`, which is never edited by hand.
- **Routes**: `ROUTES` and its helpers (`buildRoute`, `getDefaultDashboardRoute`) in `src/config/navigation.ts`. Never write a path in a component.
- **External links and site-wide settings**: `src/config/`, typed.
- **Environment variables**: declared in `src/env.ts`, in the server or the client (`NEXT_PUBLIC_*`) schema, and read from its `env` object.
- **Design tokens**: `@theme inline` in `src/app/globals.css`; there is no `tailwind.config.ts`. Use the semantic tokens (`text-brand-strength`, `text-destructive`, `text-h1`), not palette colors such as `text-red-500`.
- **Page metadata**: the `Metadata` API and the metadata files in `src/app/`, never `<meta>` or `<link>` tags.

## UI

- **File names**: components are PascalCase (`SlotForm.tsx`); hooks, helpers and services are camelCase (`useSignOut.ts`, `themeProvider.ts`).
- **Folder names**: a folder that groups the components of one site section is kebab-case and repeats its route where it has one (`admin/slot-templates/`). A folder of one component with its own parts is PascalCase (`HeroSection/`), with the parts next to the main file, not in a nested `components/` folder.
- **Shadcn**: before building a control, look in `src/components/ui/` or add one with `npx shadcn@latest add <component>`. Keep the ARIA attributes and keyboard behavior it comes with.
- **Props**: an `interface <Component>Props`, exported only when another file imports it.
- **Forms**: `react-hook-form` with a `zod` schema through `@hookform/resolvers/zod`. A schema that the form shares with its action lives in `src/lib/validators/`.
- **Route boundaries**: a segment inherits the nearest `loading.tsx` and `error.tsx` above it. Add its own when the inherited one does not fit, with a skeleton of the final layout for loading. Add `not-found.tsx` where a lookup by id can find nothing.

## Tests

`docs/development.md`, "Which Kind of Test", says which test to write and how. Read it before writing one.

- A rule of a service, an RLS policy, a trigger or an SQL function is tested once, in a database test (`supabase/tests/`), under a real person's session.
- Unit tests lie next to the file they test. Component and page tests render in English, unless the language itself is under test.
