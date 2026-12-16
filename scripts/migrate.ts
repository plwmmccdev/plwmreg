import { Pool } from "pg";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { hostedConnection } from "../src/lib/hosted-tls";
const url = process.env.DATABASE_URL;
const hosted = process.argv.includes("--hosted");
if (hosted) {
  if (
    !url ||
    !process.env.REG_HOSTED_ORIGIN?.startsWith("https://") ||
    process.env.REG_LOCAL_TEST_ACCESS === "1"
  )
    throw Error(
      "Hosted migration requires an HTTPS origin and disabled local test access.",
    );
  const target = new URL(url);
  if (
    target.searchParams.has("sslmode") &&
    target.searchParams.get("sslmode") !== "verify-full"
  )
    throw Error("Use verified TLS for hosted migrations.");
  if (
    !["postgres:", "postgresql:"].includes(target.protocol) ||
    ["localhost", "127.0.0.1", "[::1]"].includes(target.hostname) ||
    !process.env.REG_MIGRATION_DATABASE_NAME ||
    decodeURIComponent(target.pathname.slice(1)) !==
      process.env.REG_MIGRATION_DATABASE_NAME
  )
    throw Error(
      "Confirm the remote database name in REG_MIGRATION_DATABASE_NAME.",
    );
} else if (
  !url ||
  !/^postgresql:\/\/reg_app:[a-f0-9]+@127\.0\.0\.1:55432\/reg_(development|testing|demo|uat)$/.test(
    url,
  )
)
  throw new Error("Use a dedicated local REG database URL.");
const pool = new Pool({
  ...(hosted && url ? hostedConnection(url) : { connectionString: url }),
});
const client = await pool.connect();
try {
  await client.query("BEGIN");
  await client.query("SELECT pg_advisory_xact_lock(7236541)");
  await client.query(
    "CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())",
  );
  for (const name of (await readdir("database/migrations"))
    .filter((n) => n.endsWith(".sql"))
    .sort()) {
    if (
      (
        await client.query("SELECT 1 FROM schema_migrations WHERE name=$1", [
          name,
        ])
      ).rowCount
    )
      continue;
    await client.query(
      await readFile(join("database/migrations", name), "utf8"),
    );
    await client.query("INSERT INTO schema_migrations(name) VALUES($1)", [
      name,
    ]);
    console.log("Applied", name);
  }
  await client.query("COMMIT");
} catch (e) {
  await client.query("ROLLBACK");
  throw e;
} finally {
  client.release();
  await pool.end();
}
