import path from 'path';

import dotenv from 'dotenv';

// Runs once before the database tests. Without a running local stack every test
// file fails with "fetch failed"; say what to do instead.
export default async function assertLocalStackIsUp(): Promise<void> {
  dotenv.config({path: path.resolve(__dirname, '../../.env.test'), quiet: true});
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';

  try {
    await fetch(`${url}/rest/v1/`, {
      headers: {apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? ''},
      signal: AbortSignal.timeout(5000)
    });
  } catch {
    throw new Error(`The local Supabase stack is not reachable at ${url}. Start Docker, then run: npx supabase start`);
  }
}
