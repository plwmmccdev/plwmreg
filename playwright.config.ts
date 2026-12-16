import { defineConfig } from "@playwright/test";
import { existsSync } from "node:fs";
if (existsSync(".env.local")) process.loadEnvFile(".env.local");
export default defineConfig({
  testDir: "tests/browser",
  timeout: 60000,
  workers: 1,
  reporter: "list",
  use: {
    baseURL: process.env.REG_E2E_URL || "http://localhost:3000",
    channel: "chrome",
    headless: true,
    trace: "off",
    screenshot: "off",
  },
  outputDir: "output/playwright/results",
  webServer: process.env.REG_E2E_URL
    ? undefined
    : {
        command: "npm run dev",
        url: "http://localhost:3000/login",
        reuseExistingServer: true,
        timeout: 120000,
      },
});
