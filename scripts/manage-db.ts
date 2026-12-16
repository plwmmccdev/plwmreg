import { spawnSync } from "node:child_process";
const env = process.argv[2];
if (!["development", "testing", "demo", "uat"].includes(env))
  throw Error("Choose development, testing, demo or uat.");
const url = process.env.DATABASE_URL;
if (
  !url ||
  !/^postgresql:\/\/reg_app:[a-f0-9]+@127\.0\.0\.1:55432\/reg_development$/.test(
    url,
  )
)
  throw Error("Expected the local REG development URL.");
const target = url.replace(/reg_development$/, "reg_" + env);
for (const script of ["scripts/migrate.ts", "scripts/seed.ts"]) {
  const p = spawnSync(process.execPath, ["--import", "tsx", script], {
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL: target },
  });
  if (p.status !== 0) process.exit(p.status || 1);
}
