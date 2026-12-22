---
name: release
description: Release integration to production (main), migrations included.
disable-model-invocation: true
---

# Release

Two steps belong to the user: applying migrations to production, and approving the merge. Wait for a clear answer at each. Everything else is yours.

## 1. Take stock

```bash
git fetch origin
git log --oneline origin/main..origin/integration
git log --oneline origin/integration..origin/main
git diff --name-status origin/main origin/integration -- supabase/migrations
gh run list --branch integration --workflow ci.yml --limit 1 --json headSha,status,conclusion
```

- The second log must be empty. Commits there mean the branches diverged: stop and show them.
- CI must be green for the head of `origin/integration`.
- Read the pull request or issue behind every commit. Collect manual steps (environment variables, dashboard settings), whether each comes before or after the deploy, and the issues this release finishes.

Done when every commit is accounted for. Nothing to release: say so and stop.

## 2. Check the migrations

Skip to step 3 when the diff shows none.

Compare the files with production (`mcp__supabase__list_migrations`, read-only). The pending ones must be exactly the new files. Anything else means production was changed by hand: stop and show it.

Then read the SQL of each pending migration against the code on `origin/main`, which keeps running until the deploy finishes. The author's answer is in **Merge Danger** of the pull request; check it, do not copy it.

- **The old code survives**: the migrations go first, in step 4.
- **It does not**: stop. Show what breaks and for how long, and let the user choose the order.

## 3. Open the pull request

Note the rollback target, the deployment that is live now:

```bash
gh api "repos/{owner}/{repo}/deployments?environment=Production&per_page=1" --jq '.[0] | "\(.id) \(.sha)"'
gh api "repos/{owner}/{repo}/deployments/<id>/statuses" --jq '.[0] | "\(.state) \(.environment_url)"'
```

Open a pull request from `integration` into `main`, titled `release: <what changes> (#<spec>)`. PR #107 is the model for one with migrations. The body has:

- **Summary**: the commits grouped by issue, and what clients and admins will notice.
- **Before merging** and **After the deploy**: the migrations and manual steps; leave out a heading with nothing under it.
- **Evidence**: what was checked, and what was not.
- **Merge Danger**: the rollback target, and whether its code works with the new schema and settings.

## 4. The user applies the migrations

Skip to step 5 when there are none.

The permission rules refuse `db push` to agents. Give the user these lines for their PowerShell, in the repository folder. The password stays in their terminal.

```powershell
git switch integration; git pull
$env:SUPABASE_DB_PASSWORD = '<database password>'
npx supabase db push --dry-run --remote
npx supabase db push --remote
Remove-Item Env:SUPABASE_DB_PASSWORD
```

The dry run must list exactly the migrations from step 2; name them, so the user can compare before the real run. Without `--remote` the command goes to the local database. The real run asks for confirmation and Enter means No, so the user types `y`.

After the user says it is done, check production read-only: `mcp__supabase__list_migrations` has every version, and `mcp__supabase__execute_sql` shows each new object and its grants. Put the result under **Evidence**.

## 5. Merge

Wait for the checks with `gh pr checks <n> --watch`. Every one must be green, and every step under **Before merging** done. A failure at "Start local Supabase" with `Rate exceeded` is the image registry, not the code: `gh run rerun <run-id> --failed`.

Ask the user once whether to merge, naming what goes live. After a yes:

```bash
gh pr merge <n> --merge
git fetch origin
git push origin origin/main:integration
```

`--merge` makes the merge commit that keeps the two branches on one history. The push moves `integration` to that commit. If git rejects it, someone pushed to `integration` in the meantime: stop and show the commits.

## 6. Check production

- The deployment of the merge commit reports `success` (the two `gh api` commands from step 3).
- `gh run list --workflow dbTypesDrift.yml --branch main --limit 1` is green for the merge commit. Red with a diff: production and the migrations differ. Red with 401 or 403: the token expired, and the user runs `bash scripts/setupCi.sh` in Git Bash.
- <https://www.artofmotion.fit> opens, and so does a public page this release changed.
- What needs a signed-in person goes to the user as click-by-click steps with full URLs.

**Production is broken:** stop, show the evidence, and propose restoring the rollback target in Vercel. Say whether its code works with the current schema. The user decides.

## 7. Tidy up

After production is confirmed, remind the user of the steps under **After the deploy**. Close the issues and specs this release finishes, with a comment that links the pull request, and update their rows in a map issue if they have one.

Done when `origin/main` and `origin/integration` are the same commit and no finished issue is open.
