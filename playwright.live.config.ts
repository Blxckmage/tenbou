import { defineConfig, devices } from '@playwright/test';

// Manual, non-blocking gate: real browser contexts against the deployed
// Worker (see DEPLOYMENT.md). Deliberately not part of PR CI — it depends
// on the production deployment and spends a few room creations per run.
// Run with: npm run test:live   (or dispatch the Live workflow in CI)
export default defineConfig({
  testDir: './tests/live',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: 'list',
  timeout: 180_000,
  use: {
    baseURL:
      process.env.LIVE_BASE_URL ??
      // Still the deployed worker name; switch to tenbou-rooms after the
      // #31 rename deploy (see DEPLOYMENT.md).
      'https://mochiten-rooms.fazadoang15.workers.dev',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
});
