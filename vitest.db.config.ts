import path from 'path';

import {defineConfig} from 'vitest/config';

// Integration tests that run against the LOCAL Supabase stack (`supabase start`).
// They exercise real RLS policies and triggers, so they never run against production:
// see supabase/tests/setup.ts for the guard.
export default defineConfig({
  test: {
    environment: 'node',
    globalSetup: ['./supabase/tests/globalSetup.ts'],
    setupFiles: ['./supabase/tests/setup.ts'],
    alias: {
      '@': path.resolve(__dirname, './src')
    },
    include: ['supabase/tests/**/*.test.ts'],
    fileParallelism: false
  }
});
