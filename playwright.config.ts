import { defineConfig, devices } from "@playwright/test";

/**
 * Browser tests: a real browser against the real site, built and started
 * here, with its own empty practice database. See e2e/README.md.
 */

const port = Number(process.env.E2E_PORT ?? 3210);
const databaseUrl = process.env.E2E_DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/macks_e2e";

export default defineConfig({
  testDir: "e2e",
  // The tests share one database and tell one story, so they run in order.
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  globalSetup: "./e2e/global-setup.ts",
  use: {
    baseURL: `http://localhost:${port}`,
    trace: process.env.CI ? "retain-on-failure" : "off",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 860 } } }],
  webServer: {
    command: `node e2e/reset-db.mjs && npm run build && npx next start -p ${port}`,
    url: `http://localhost:${port}/api/order/config`,
    timeout: 300_000,
    reuseExistingServer: !process.env.CI,
    stdout: "ignore",
    stderr: "pipe",
    env: {
      DATABASE_URL: databaseUrl,
      E2E_DATABASE_URL: databaseUrl,
      // No Square keys: the practice site takes the test card by itself.
      SQUARE_ACCESS_TOKEN: "",
      SQUARE_APPLICATION_ID: "",
    },
  },
});
