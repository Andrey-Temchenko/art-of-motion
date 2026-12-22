/**
 * Compares src/types/database.types.ts with types generated from the PRODUCTION
 * Supabase project, so drift between the repository migrations and production
 * is caught. Runs in CI (.github/workflows/dbTypesDrift.yml).
 *
 *   SUPABASE_ACCESS_TOKEN=... SUPABASE_PROJECT_REF=... tsx scripts/checkProdDbTypes.ts
 *
 * The local and hosted generators differ in ways that are not schema: the recorded
 * PostgREST version, the `ComputedFields: never` lines, which older generators leave out, and the
 * columns of views, which the hosted generator calls nullable even when they cannot be null.
 * Those parts are removed and both files are formatted the same way before comparing.
 * The CLI reads SUPABASE_ACCESS_TOKEN from the environment.
 */
import {execSync, spawnSync} from 'node:child_process';
import {mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

import prettier from 'prettier';

const TYPES_PATH = resolve(process.cwd(), 'src/types/database.types.ts');
const PROJECT_REF_PATTERN = /^[a-z0-9]{20}$/;

const POSTGREST_VERSION_BLOCK =
  /^[ \t]*\/\/ Allows to automatically instantiate createClient.*\n[ \t]*\/\/ instead of createClient<Database.*\n[ \t]*__InternalSupabase: \{\s*PostgrestVersion: [^}]*\};?\n/m;
const EMPTY_COMPUTED_FIELDS = /^[ \t]*ComputedFields: never;?\n/gm;
const VIEWS_BLOCK = /^ {4}Views: \{\n[\s\S]*?^ {4}\}/gm;

/** Removes what the two generators write differently without a schema difference. Expects Prettier output. */
export function stripGeneratorDifferences(types: string): string {
  return types.replace(/\r\n/g, '\n').replace(POSTGREST_VERSION_BLOCK, '').replace(EMPTY_COMPUTED_FIELDS, '');
}

/**
 * Makes every view column non-null. Expects the line breaks of a generator or of Prettier, and changes
 * line lengths, so it runs before formatting. The nullability of table columns is still compared.
 */
export function ignoreViewNullability(types: string): string {
  return types.replace(/\r\n/g, '\n').replace(VIEWS_BLOCK, views => views.replace(/\s*\| null\b/g, ''));
}

function readConfig(): {projectRef: string} {
  const projectRef = process.env.SUPABASE_PROJECT_REF ?? '';
  if (!process.env.SUPABASE_ACCESS_TOKEN) {
    throw new Error('SUPABASE_ACCESS_TOKEN is not set (a Supabase personal access token with Database read access).');
  }
  if (!PROJECT_REF_PATTERN.test(projectRef)) {
    throw new Error(`SUPABASE_PROJECT_REF must be a 20-character project ref, got "${projectRef}".`);
  }
  return {projectRef};
}

function generateProductionTypes(projectRef: string): string {
  try {
    // projectRef matches PROJECT_REF_PATTERN, so it is safe inside a shell command.
    return execSync(`npx supabase gen types typescript --schema public --remote=${projectRef}`, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe']
    });
  } catch (error) {
    const stderr = (error as {stderr?: string}).stderr ?? String(error);
    throw new Error(`The Supabase CLI failed to generate production types:\n${stderr}`);
  }
}

function printDiff(committed: string, production: string): void {
  const dir = mkdtempSync(join(tmpdir(), 'db-types-'));
  const committedPath = join(dir, 'repository.ts');
  const productionPath = join(dir, 'production.ts');
  writeFileSync(committedPath, committed);
  writeFileSync(productionPath, production);
  spawnSync('git', ['diff', '--no-index', '--no-color', committedPath, productionPath], {stdio: 'inherit'});
}

async function main(): Promise<void> {
  const {projectRef} = readConfig();
  const generated = generateProductionTypes(projectRef);
  if (!generated.includes('export type Database = {')) {
    throw new Error(`The Supabase CLI did not produce database types. It printed:\n${generated.slice(0, 500)}`);
  }

  const options = await prettier.resolveConfig(TYPES_PATH);
  // The generators break object types over lines differently; 'collapse' makes the layout depend on content only.
  const format = (source: string) =>
    prettier.format(ignoreViewNullability(source), {...options, objectWrap: 'collapse', filepath: TYPES_PATH});
  const committed = stripGeneratorDifferences(await format(readFileSync(TYPES_PATH, 'utf8')));
  const production = stripGeneratorDifferences(await format(generated));

  if (committed === production) {
    console.log('Database types match the production schema.');
    return;
  }

  printDiff(committed, production);
  console.error(
    [
      '',
      'The production schema differs from src/types/database.types.ts (- repository, + production).',
      'Either a migration in the repository is not applied to production yet (npx supabase db push --remote),',
      'or production was changed outside the migrations (capture it with a new migration).'
    ].join('\n')
  );
  process.exit(1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
