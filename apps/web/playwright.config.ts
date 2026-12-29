import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests drive real browsers against the real game server.
 * Both servers are started automatically (or reused if already running).
 */
/** Override when port 3000 is taken by another project: E2E_WEB_PORT=3100 npx playwright test */
const WEB_PORT = process.env.E2E_WEB_PORT ?? '3000';

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: { baseURL: `http://localhost:${WEB_PORT}`, trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] }, grep: /@responsive/ },
  ],
  webServer: [
    {
      command: 'npm run start:dev -w @playverse/server',
      cwd: '../..',
      url: 'http://localhost:4000/health',
      reuseExistingServer: true,
      timeout: 120_000,
      env: { RATE_LIMIT: 'off', PGLITE_DATA_DIR: './.data/pglite-e2e' },
    },
    { command: `npx next dev -p ${WEB_PORT}`, url: `http://localhost:${WEB_PORT}`, reuseExistingServer: true, timeout: 120_000 },
  ],
});
