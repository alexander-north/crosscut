import { defineConfig, devices } from '@playwright/test'

// Guest flows against the built client and a local Worker. Run `npm run build`
// first. Set CHROME_PATH to use an installed browser.
const port = Number(process.env.SMOKE_PORT) || 8791
const launchOptions = { executablePath: process.env.CHROME_PATH || undefined }

export default defineConfig({
  testDir: 'tests/smoke',
  outputDir: 'test-results/smoke',
  timeout: 45_000,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  use: { baseURL: `http://localhost:${port}`, trace: 'retain-on-failure', launchOptions },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1366, height: 768 } } },
    {
      name: 'phone',
      use: { ...devices['Desktop Chrome'], viewport: { width: 375, height: 740 }, hasTouch: true, isMobile: true },
    },
  ],
  webServer: {
    command: `npm run preview -- --port ${port}`,
    url: `http://localhost:${port}`,
    reuseExistingServer: false,
    timeout: 90_000,
  },
})
