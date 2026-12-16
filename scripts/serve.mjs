import { spawn } from "node:child_process";
import {
  existsSync,
  writeFileSync,
  readFileSync,
  unlinkSync,
  openSync,
  closeSync,
} from "node:fs";
import { resolve } from "node:path";
process.loadEnvFile(".env.local");
const mode = process.argv[2];
const ports = { development: 3000, demo: 3100, uat: 3200 };
if (!(mode in ports)) throw Error("Choose development, demo or uat.");
if (
  !/^postgresql:\/\/reg_app:[a-f0-9]+@127\.0\.0\.1:55432\/reg_development$/.test(
    process.env.DATABASE_URL || "",
  )
)
  throw Error("Dedicated local REG database required.");
const port = ports[mode],
  stop = resolve(".local", "stop-" + mode),
  pid = resolve(".local", "run-" + mode + ".pid");
if (existsSync(stop)) unlinkSync(stop);
writeFileSync(pid, String(process.pid));
const env = {
  ...process.env,
  DATABASE_URL: process.env.DATABASE_URL.replace(
    /reg_development$/,
    "reg_" + mode,
  ),
  AUTH_URL: "http://localhost:" + port,
  REG_SCHEDULER: mode === "development" ? "1" : "0",
};
const next = resolve("node_modules/next/dist/bin/next");
const out = openSync(resolve(".local", "server-" + mode + ".log"), "a"),
  err = openSync(resolve(".local", "server-" + mode + "-error.log"), "a");
const child = spawn(
  process.execPath,
  [
    next,
    mode === "development" ? "dev" : "start",
    "--hostname",
    "127.0.0.1",
    "--port",
    String(port),
  ],
  { env, stdio: ["ignore", out, err], windowsHide: true },
);
closeSync(out);
closeSync(err);
const timer = setInterval(() => {
  if (existsSync(stop)) {
    clearInterval(timer);
    child.kill();
  }
}, 500);
child.on("exit", (code) => {
  clearInterval(timer);
  if (
    existsSync(pid) &&
    readFileSync(pid, "utf8").trim() === String(process.pid)
  )
    unlinkSync(pid);
  process.exit(code || 0);
});
child.on("error", () => {
  clearInterval(timer);
  process.exit(1);
});
