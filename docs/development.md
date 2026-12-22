# Development & Testing Guide

This document outlines the essential steps for local development and running tests.

## Prerequisites

- **Node.js**: Check `package.json` for the required version.
- **Docker**: Must be installed and running for the local Supabase instance.

## Local Environment Setup

1. **Environment Variables**:
   Copy the example file and fill in the required values (Supabase URLs, test users, etc.):
   ```bash
   cp .env.example .env.local
   cp .env.example .env.test # Used by the database tests and the Playwright E2E tests
   ```
   The database tests prepare and clean up data with the service role, so add the local stack's secret key (`SECRET_KEY` in `npx supabase status -o json`) to `.env.test` as `SUPABASE_SECRET_KEY`. The app itself does not use this key ([ADR-0004](adr/0004-no-service-role-in-the-app.md)).
2. **Install Dependencies**:
   ```bash
   npm install
   ```
3. **Start Local Supabase Stack**:
   Starts the local database, auth, and storage services.
   ```bash
   npx supabase start
   ```
4. **Start Development Server**:
   ```bash
   npm run dev
   ```

## Architecture & Conventions

All project architectural guidelines, naming conventions, styling rules (Tailwind v4), and i18n instructions are documented in the **[`AGENTS.md`](../AGENTS.md)** file at the root of the project.

It serves as the single source of truth for both human developers and AI assistants. Please read it before making structural changes. Claude Code also loads [`.claude/rules/react.md`](../.claude/rules/react.md), short advice on React, when it opens a `.tsx` file.

## Testing

### Unit Tests

Written using **Vitest** and colocated with their respective source files (e.g., `auth.test.ts` next to `auth.ts`).

```bash
npm test             # Run once and exit
npm run test:watch   # Re-run on file changes (for humans; never exits)
```

Unit and database tests run in the `America/New_York` time zone on every machine (`env.TZ` in the Vitest configs). It is far from Kyiv and west of UTC, so code that uses the machine's zone instead of Kyiv time fails.

### Database Tests

Run against the local Supabase stack (`supabase/tests/`). **Requires the local Supabase instance to be running.**

```bash
npm run test:db
```

The rules of the services, RLS policies, triggers and SQL functions are tested here, through the services, under a real person's session. Shared helpers in `supabase/tests/helpers.ts` give the sessions (the seeded client and admin, a visitor, the service role), `actAs` to choose who the services work as, slots, bookings and the cleanup. Setup that several files repeat goes there; a test file keeps its cases and thin wrappers with its own defaults.

`npm run verify` does not run these tests: run `npm run test:db` after changing a service, a policy, a trigger or an SQL function. The seeded slots are placed relative to the moment of `supabase db reset`, so on a database reset a day or more ago a test can meet one of them; reset it and run again.

### Which Kind of Test

- **Database test**: any rule of a service, an RLS policy, a trigger or an SQL function. Each rule is tested once, through the service. Where the app has no service for an attempt (a client changing their own role), the test writes through that person's own session.
- **Unit test with the fake repositories** (`createMockRepositories` in `src/repositories/mockRepositories.ts`): only what the database cannot produce on demand: a lost connection, a write that another request overtakes between the check and the write, data that a constraint forbids, and the errors of Supabase Auth. The Supabase query chain (`from().select().eq()`) is never imitated: such a test breaks on a rewrite and stays green on a wrong policy.
- **Unit test**: components, validators, helpers and other code that does not reach the database.
- **End-to-end test**: what a person does through the real pages. It starts signed in, with the state that `e2e/auth.setup.ts` saves, instead of signing in through the page.

### End-to-End (E2E) Tests

Written using **Playwright** in the `e2e/` folder. **Requires the local Supabase instance to be running.**

**Stop `npm run dev` first.** Playwright always starts its own server on port 3000, with the Telegram variables empty, so that a test run never writes to the admin. When the port is taken, the run fails instead of using the server that is already there.

```bash
npm run test:e2e       # Run in headless mode
npm run test:e2e:ui    # Run with UI
```

Both commands reset the local database first. `e2e/client-booking.spec.ts` can also be repeated without a reset (`npx playwright test client-booking`), but only within two hours of the last reset: one of its tests books the seeded slot that starts two hours after it.

## Password Reset Email

The reset link carries a `token_hash`, which the auth callback verifies on the server, so the link works in any browser. The link comes from the email template `supabase/templates/recovery.html`. `supabase/config.toml` applies it to the local stack only; after a change to either file, restart the stack (`npx supabase stop`, then `npx supabase start`).

Production has its own copy, the password reset template on the [Email Templates](https://supabase.com/dashboard/project/_/auth/templates) page of the Supabase Dashboard. Deploy the app first, then change the link there to the one in the template file:

```html
<a href="{{ .RedirectTo }}&token_hash={{ .TokenHash }}">Reset password</a>
```

- With Supabase's default link (`{{ .ConfirmationURL }}`) the reset still works, but only in the browser that asked for it.
- `{{ .RedirectTo }}` is the callback address the app passes. Supabase replaces it with the Site URL when the address is not in the Redirect URLs list, and the link breaks. So every site address that sends reset emails must be in that list.
- A Supabase project created on or after 3 June 2026 can change its templates only on a paid plan or with its own SMTP provider.

The emails of the local stack are at <http://127.0.0.1:54324>. The end-to-end test reads them there, or at `MAILPIT_URL` when it is set.

## Continuous Integration

`.github/workflows/ci.yml` runs on every pull request and on pushes to `integration` and `main`:

- `verify`: `next typegen`, then `npm run tscheck`, `npm run lint` and the unit tests.
- `build`: `npm run build` with placeholder Supabase values. Pages that use Supabase read cookies, so they render per request and the build never calls Supabase.
- `e2e`: starts the local Supabase stack in the runner, runs the database tests (`npm run test:db`) against it, then the Playwright tests. A failing database test fails the job before Playwright starts. When Playwright fails, its report is uploaded as a run artifact.

All three checks block merging into `main`.

`.github/workflows/dbTypesDrift.yml` runs every night, on each push to `main` and on demand. It compares `src/types/database.types.ts` with the production schema (`npm run types:check:prod`). Red means the migrations and production differ: a migration on `main` is not applied to production, a release has applied its migrations but is not merged yet, or production was changed outside the migrations. It needs the `SUPABASE_ACCESS_TOKEN` secret and the `SUPABASE_PROJECT_REF` variable.

### Setting up CI secrets and branch protection

`scripts/setupCi.sh` walks you through the steps only a person can do: creating the Supabase access token, storing it in GitHub, and protecting `main`. Run it again when the token expires or the protection needs re-applying:

```bash
bash scripts/setupCi.sh   # on Windows, from Git Bash
```

It needs the GitHub CLI (`gh`) logged in as a repository admin, and green `verify`, `build` and `e2e` checks on the latest `integration` commit.

## Branches and Releases

- Work happens on a feature branch, merged into `integration` through a pull request (rebase merge).
- `main` is production: Vercel deploys every commit on `main`. It is protected: changes arrive only through a pull request, the `verify`, `build` and `e2e` checks must pass, admins included, and force pushes are blocked.
- **Releasing**: run `/release` in Claude Code, or follow its steps by hand: [`.claude/skills/release/SKILL.md`](../.claude/skills/release/SKILL.md). A release is a pull request from `integration` into `main`, merged with **Create a merge commit**: rebase and squash merges rewrite the commits, so the branches would diverge and the next release would conflict.
- `git log --first-parent main` lists the releases, one merge commit each. From v1.0.0 on, each one that passed the production check also has a `vX.Y.Z` tag and a [GitHub Release](https://github.com/Andrey-Temchenko/art-of-motion/releases); older releases have neither.
- **Versions**: the commits since the last `v*` tag decide the number. `!` after the type or `BREAKING CHANGE` raises the major version, `feat` the minor, anything else the patch. The first version is 1.0.0. The tag is what counts, not `version` in `package.json`: after an aborted release the number is worked out again from the last tag, so it is not raised twice.
- **Migrations** reach production before the merge, because the new code may need them as soon as it is deployed. So the code already in production must work with them.

### Releasing by hand

The skill file has the details and the commands of each step. In short:

1. Check that CI is green on `integration` and that `main` has no commits that `integration` lacks. Compare the new migrations with production.
2. Work out the version from `git log <last tag>..origin/integration`. If `package.json` does not have it yet, set it on `integration`:
   ```bash
   git switch integration
   git pull --ff-only
   npm version X.Y.Z --no-git-tag-version
   git commit -m "chore(release): vX.Y.Z" -- package.json package-lock.json
   git push origin integration
   ```
3. Open a pull request from `integration` into `main`, titled `release: vX.Y.Z, <what changes>`, with a **Summary** section.
4. Apply the new migrations to production.
5. When the checks are green, merge with **Create a merge commit**, then move `integration` to it: `git fetch origin`, `git push origin origin/main:integration`.
6. Check production: the deployment, the `DB types drift` workflow and the site itself. If something is broken, do not tag.
7. Check that the tag is free: `git ls-remote --tags origin vX.Y.Z` prints nothing. Then create the tag and the GitHub Release on the merge commit, with the Summary saved to a file:
   ```bash
   gh release create vX.Y.Z --target <merge commit sha> --title vX.Y.Z --notes-file <file>
   ```
8. Do the steps left for after the deploy and close the finished issues.

## Common Commands

- `npm run check`: Runs TypeScript checks and ESLint.
- `npm run verify`: `check` plus unit tests. A clean output is mandatory before committing.
- `npm run types:generate`: Regenerates `src/types/database.types.ts` from the local database. Run it after applying a new migration locally (`npx supabase migration up`).
- `npm run types:check`: Fails when the types file does not match the local database. The pre-commit hook runs it for commits that stage a migration or the types file.
- `npm run types:check:prod`: Compares the types file with the production schema. Needs `SUPABASE_ACCESS_TOKEN` and `SUPABASE_PROJECT_REF`; CI runs it nightly.
- `npm run format`: Formats code via Prettier.
- `npx supabase stop`: Stops the local Supabase services to free up resources.
- `npx skills add vercel/next.js --skill next-dev-loop -a claude-code --copy -y`: Reinstalls or updates the committed `next-dev-loop` agent skill in `.claude/skills/`; `skills-lock.json` records the source commit.
