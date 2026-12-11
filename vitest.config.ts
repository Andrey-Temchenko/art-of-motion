import path from 'path';

import react from '@vitejs/plugin-react';
import {defineConfig} from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./vitest.setup.ts'],
    // Same paths as tsconfig.json; '@/locales' goes first, or '@' would claim it.
    alias: {
      '@/locales': path.resolve(__dirname, './locales'),
      '@': path.resolve(__dirname, './src')
    },
    include: ['src/**/*.test.{ts,tsx}', 'scripts/**/*.test.ts', 'eslint.config.test.ts']
  }
});
