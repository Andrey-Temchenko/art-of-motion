import path from 'path';

import {defineConfig, devices} from '@playwright/test';
import dotenv from 'dotenv';

dotenv.config({path: path.resolve(__dirname, '.env.test')});

const PORT = 3000;
const BASE_URL = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: process.env.CI ? 'html' : [['html', {open: 'never'}]],
  use: {
    baseURL: BASE_URL,
    trace: 'on-first-retry'
  },
  projects: [
    {name: 'setup', testMatch: /.*\.setup\.ts/},
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome']
      },
      dependencies: ['setup']
    }
  ],
  webServer: {
    // With the port named, `next dev` fails when it is taken instead of moving to the next free one.
    command: `npm run dev -- --port ${PORT}`,
    url: BASE_URL,
    // A server that is already there runs with its own settings, such as the real Telegram bot.
    reuseExistingServer: false,
    // Empty, not left out: Next.js fills in from the env files only what is not set at all.
    env: {TELEGRAM_BOT_TOKEN: '', TELEGRAM_ADMIN_CHAT_ID: ''}
  }
});
