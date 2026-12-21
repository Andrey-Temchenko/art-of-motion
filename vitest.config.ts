import path from 'path';

import react from '@vitejs/plugin-react';
import {defineConfig} from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: true,
    // Far from Kyiv and west of UTC, so a test fails on every machine when code uses the machine's zone.
    env: {TZ: 'America/New_York'},
    setupFiles: ['./vitest.setup.ts'],
    // The form tests take 1.5 seconds alone and over 5, the default limit, when the whole run fills every core.
    testTimeout: 15_000,
    // Same paths as tsconfig.json; '@/locales' goes first, or '@' would claim it.
    alias: {
      '@/locales': path.resolve(__dirname, './locales'),
      '@': path.resolve(__dirname, './src')
    },
    include: ['src/**/*.test.{ts,tsx}', 'scripts/**/*.test.ts', 'eslint.config.test.ts']
  }
});
