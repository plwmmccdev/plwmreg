import { Pool } from "pg";
import { hostedConnection } from "../src/lib/hosted-tls";
import { readFile } from "node:fs/promises";
const url = process.env.DATABASE_URL,
  password = process.env.REG_RUNTIME_PASSWORD;
if (
  !url ||
  !process.env.REG_HOSTED_ORIGIN?.startsWith("https://") ||
  process.env.REG_LOCAL_TEST_ACCESS === "1" ||
  !password ||
  password.length < 32
)
  throw Error(
    "Hosted origin, owner connection and a strong runtime password are required.",
  );
const target = new URL(url);
if (
  ["localhost", "127.0.0.1", "[::1]"].includes(target.hostname) ||
  !process.env.REG_MIGRATION_DATABASE_NAME ||
  decodeURIComponent(target.pathname.slice(1)) !==
    process.env.REG_MIGRATION_DATABASE_NAME
)
  throw Error("Confirm the dedicated hosted database name.");
if (
  target.searchParams.has("sslmode") &&
  target.searchParams.get("sslmode") !== "verify-full"
)
  throw Error("Verified TLS is required.");
const pool = new Pool({
  ...hostedConnection(url),
});
const c = await pool.connect();
try {
  await c.query("BEGIN");
  await c.query(await readFile("database/hosted/runtime-role.sql", "utf8"));
  const statement = (
    await c.query(
      "SELECT format('ALTER ROLE reg_runtime LOGIN PASSWORD %L',$1::text) sql",
      [password],
    )
  ).rows[0].sql;
  await c.query(statement);
  await c.query("COMMIT");
  console.log("Hosted runtime role configured. No credentials were printed.");
} catch (e) {
  await c.query("ROLLBACK");
  throw e;
} finally {
  c.release();
  await pool.end();
}
