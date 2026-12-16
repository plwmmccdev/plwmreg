import { defineConfig } from "@playwright/test";
import { existsSync } from "node:fs";
if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const db = process.env.DATABASE_URL || "";
if (
  !/^postgresql:\/\/reg_app:[a-f0-9]+@127\.0\.0\.1:55432\/reg_development$/.test(
    db,
  )
)
  throw Error("Local REG database required.");
export default defineConfig({
  testDir: "tests/browser",
  timeout: 60000,
  workers: 1,
  reporter: "list",
  use: {
    baseURL: "http://localhost:3300",
    channel: "chrome",
    headless: true,
    trace: "off",
    screenshot: "off",
  },
  outputDir: "output/playwright/auth-results",
  webServer: {
    command: "npm run start -- --port 3300",
    url: "http://localhost:3300/login",
    reuseExistingServer: false,
    timeout: 120000,
    env: {
      ...process.env,
      REG_LOCAL_TEST_ACCESS: "0",
      AUTH_URL: "http://localhost:3300",
      DATABASE_URL: db.replace(/reg_development$/, "reg_uat"),
    },
  },
});
