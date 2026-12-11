/**
 * Generates src/types/database.types.ts from the LOCAL Supabase database, which is
 * built from the migrations in this repository.
 *
 *   tsx scripts/generateDbTypes.ts          write the file
 *   tsx scripts/generateDbTypes.ts --check  only compare, exit 1 when it is out of date
 *
 * The file is written only after the CLI produced real types, so a failed run
 * (stack not running, CLI error) never leaves an error message in the types file.
 */
import {execSync} from 'node:child_process';
import {readFileSync, writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

import prettier from 'prettier';

const TYPES_PATH = resolve(process.cwd(), 'src/types/database.types.ts');
const DATABASE_TYPE_OPENING = 'export type Database = {\n';
const START_STACK_HINT = 'Start Docker, then run: npx supabase start';

/**
 * The hosted generator records the PostgREST version so supabase-js enables
 * PostgREST 13+ features in its types. The local generator does not, so it is
 * added here from the local stack, in the same shape.
 */
export function withPostgrestVersion(generated: string, version: string): string {
  const source = generated.replace(/\r\n/g, '\n');
  if (!source.includes(DATABASE_TYPE_OPENING)) {
    throw new Error(`The Supabase CLI did not produce database types. It printed:\n${source.slice(0, 500)}`);
  }
  if (/^\s*__InternalSupabase:\s*\{/m.test(source)) {
    return source;
  }
  const versionBlock = [
    '  // Allows to automatically instantiate createClient with right options',
    "  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)",
    '  __InternalSupabase: {',
    `    PostgrestVersion: "${version}"`,
    '  }',
    ''
  ].join('\n');
  // The local CLI prints a whitespace-only line after the opening brace; drop it with the insert.
  return source.replace(/^export type Database = \{\n(?:[ \t]*\n)*/m, DATABASE_TYPE_OPENING + versionBlock);
}

export function parsePostgrestVersion(serverHeader: string | null): string {
  const match = serverHeader?.match(/^postgrest\/(\d+(?:\.\d+)*)/i);
  if (!match) {
    throw new Error(
      `Could not read the PostgREST version from the local API (Server header: ${serverHeader ?? 'none'}).`
    );
  }
  return match[1];
}

// Arguments are fixed strings from this file, so a single shell command is safe.
function supabase(args: string[]): string {
  return execSync(`npx supabase ${args.join(' ')}`, {encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']});
}

interface LocalStack {
  restUrl: string;
  publishableKey: string;
}

function readLocalStack(): LocalStack {
  let status: {REST_URL?: string; PUBLISHABLE_KEY?: string};
  try {
    status = JSON.parse(supabase(['status', '-o', 'json']));
  } catch {
    throw new Error(`The local Supabase stack is not running. ${START_STACK_HINT}`);
  }
  if (!status.REST_URL || !status.PUBLISHABLE_KEY) {
    throw new Error(`The local Supabase stack is not running. ${START_STACK_HINT}`);
  }
  return {restUrl: status.REST_URL, publishableKey: status.PUBLISHABLE_KEY};
}

async function readPostgrestVersion({restUrl, publishableKey}: LocalStack): Promise<string> {
  const response = await fetch(`${restUrl}/`, {headers: {apikey: publishableKey}});
  return parsePostgrestVersion(response.headers.get('server'));
}

async function generateTypes(): Promise<string> {
  const stack = readLocalStack();
  let generated: string;
  try {
    generated = supabase(['gen', 'types', 'typescript', '--local', '--schema', 'public']);
  } catch (error) {
    const stderr = (error as {stderr?: string}).stderr ?? String(error);
    throw new Error(`The Supabase CLI failed to generate types:\n${stderr}`);
  }
  const typed = withPostgrestVersion(generated, await readPostgrestVersion(stack));
  const options = await prettier.resolveConfig(TYPES_PATH);
  return prettier.format(typed, {...options, filepath: TYPES_PATH});
}

async function main(): Promise<void> {
  const types = await generateTypes();

  if (!process.argv.includes('--check')) {
    writeFileSync(TYPES_PATH, types);
    console.log('Database types written to src/types/database.types.ts');
    return;
  }

  const committed = readFileSync(TYPES_PATH, 'utf8').replace(/\r\n/g, '\n');
  if (committed !== types) {
    console.error(
      [
        'src/types/database.types.ts does not match the local database.',
        'Apply your migrations locally (npx supabase migration up), then run',
        'npm run types:generate and stage src/types/database.types.ts.'
      ].join('\n')
    );
    process.exit(1);
  }
  console.log('Database types match the local database.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
