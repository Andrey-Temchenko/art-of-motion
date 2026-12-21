import path from 'path';

import {defineConfig} from 'vitest/config';

// Integration tests that run against the LOCAL Supabase stack (`supabase start`).
// They exercise real RLS policies and triggers, so they never run against production:
// see supabase/tests/setup.ts for the guard.
export default defineConfig({
  test: {
    environment: 'node',
    // The same zone as the unit tests: what is stored must not depend on the server's zone.
    env: {TZ: 'America/New_York'},
    globalSetup: ['./supabase/tests/globalSetup.ts'],
    setupFiles: ['./supabase/tests/setup.ts'],
    // Same paths as tsconfig.json; '@/locales' goes first, or '@' would claim it.
    alias: {
      '@/locales': path.resolve(__dirname, './locales'),
      '@': path.resolve(__dirname, './src')
    },
    include: ['supabase/tests/**/*.test.ts'],
    fileParallelism: false
  }
});
