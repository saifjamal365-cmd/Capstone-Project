import { defineConfig, devices } from "@playwright/test";

/**
 * Website tests (e2e): a real Chrome browser clicks through the main tasks of HTU NEXTSTEP.
 * They run against a LOCAL stack only: the local Supabase with test accounts, and the website on port 3000.
 * In CI (.github/workflows/ci.yml) the database is fresh and filled with backend/supabase/tests/e2e_seed.sql.
 * Run locally: start Supabase and the website, then `npm run test:e2e`.
 */
const baseURL = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1, // the tests share the demo accounts, so they run one after another
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : [["list"]],
  globalTeardown: "./e2e/global-teardown.ts",
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "setup", testMatch: /auth\.setup\.ts/ },
    { name: "chromium", use: { ...devices["Desktop Chrome"] }, dependencies: ["setup"] },
  ],
  webServer: {
    // CI builds first, then serves the production build; locally an already running `npm run dev` is reused.
    command: process.env.CI ? "npm run start -- -p 3000" : "npm run dev",
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
