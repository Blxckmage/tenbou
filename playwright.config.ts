import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  // CI also writes the html report the workflow uploads as an artifact;
  // the list reporter alone leaves playwright-report/ empty (#51).
  reporter: process.env.CI ? [['list'], ['html']] : 'list',
  timeout: 180_000,
  use: {
    baseURL: 'http://localhost:5173',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    headed: false,
  },
  // The suite runs against the Vite dev server, never a manually started
  // one: CI failed every test with ERR_CONNECTION_REFUSED without this.
  webServer: {
    command: 'bun run dev --port 5173 --strictPort',
    url: 'http://localhost:5173',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        launchOptions: {
          executablePath: process.env.PLAYWRIGHT_LAUNCH_OPTIONS_EXECUTABLE_PATH,
        },
      },
    },
  ],
});
