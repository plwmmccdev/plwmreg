import { spawnSync } from "node:child_process";
process.loadEnvFile(".env.local");
const url = process.env.DATABASE_URL || "";
if (
  !/^postgresql:\/\/reg_app:[a-f0-9]+@127\.0\.0\.1:55432\/reg_development$/.test(
    url,
  )
)
  throw Error("Expected dedicated REG database.");
const prep = spawnSync(
  process.execPath,
  ["--import", "tsx", "scripts/manage-db.ts", "testing"],
  { stdio: "inherit", env: process.env },
);
if (prep.status !== 0) process.exit(prep.status || 1);
const task = spawnSync(
  process.execPath,
  ["--import", "tsx", "scripts/performance.ts"],
  {
    stdio: "inherit",
    env: {
      ...process.env,
      DATABASE_URL: url.replace(/reg_development$/, "reg_testing"),
    },
  },
);
process.exit(task.status || 0);
