// Browser tests: Safari's engine (WebKit) at the size of the iPhones the site is made for, plus desktop Chromium.
// The site runs from e2e/server.py (pages + backend checkout + fake Zitadel) on http://127.0.0.1:8000.
import { defineConfig, devices } from '@playwright/test';

const python = process.env.PYTHON || 'python';

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: false,
  workers: 1, // one database, emptied before every test
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: 'http://127.0.0.1:8000', trace: 'retain-on-failure', locale: 'it-IT', timezoneId: 'Europe/Rome' },
  projects: [
    { name: 'iphone-15', use: { ...devices['iPhone 15'] } },
    { name: 'iphone-16-pro-max', use: { ...devices['iPhone 16 Pro Max'] } },
    { name: 'desktop-chromium', use: { ...devices['Desktop Chrome'] } },
  ],
  webServer: {
    command: `${python} e2e/server.py`,
    url: 'http://127.0.0.1:8000/api/health',
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
    stdout: 'pipe',
  },
});
