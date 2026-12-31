import { defineConfig, devices } from "@playwright/test"

const url = process.env.E2E_DATABASE_URL ?? "postgresql://postgres:postgres@localhost:55439/cashflow_e2e"
const port = 3210
// A fresh address per run, so repeated local runs don't trip the rate limits.
const ip = `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 256)).join(".")}`

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  workers: 3,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: { baseURL: `http://localhost:${port}`, trace: "on-first-retry", extraHTTPHeaders: { "x-forwarded-for": ip } },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  // Runs against the production build: `npm run build` first.
  webServer: {
    command: `npx prisma migrate deploy && npx next start -p ${port}`,
    url: `http://localhost:${port}/api/health`,
    env: {
      DATABASE_URL: url,
      DIRECT_URL: url,
      NEXTAUTH_URL: `http://localhost:${port}`,
      NEXTAUTH_SECRET: "e2e-only-secret-not-used-anywhere-else",
      GOOGLE_CLIENT_ID: "e2e-client.apps.googleusercontent.com",
      GOOGLE_CLIENT_SECRET: "e2e-only",
    },
  },
})
