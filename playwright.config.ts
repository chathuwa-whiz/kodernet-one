import { defineConfig } from '@playwright/test';
const baseURL = 'http://127.0.0.1:3187';
export default defineConfig({
  testDir: './tests/browser',
  workers: 1,
  retries: 0,
  use: { baseURL, channel: process.env.PLAYWRIGHT_CHANNEL || undefined },
  webServer: {
    command:
      'node --import ./tests/browser/google-mock.mjs node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3187',
    url: baseURL + '/sign-in',
    reuseExistingServer: false,
    timeout: 60000,
  },
});
