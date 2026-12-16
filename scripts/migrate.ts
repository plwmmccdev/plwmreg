import { Pool } from "pg";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
const url = process.env.DATABASE_URL;
if (
  !url ||
  !/^postgresql:\/\/reg_app:[a-f0-9]+@127\.0\.0\.1:55432\/reg_(development|testing|demo|uat)$/.test(
    url,
  )
)
  throw new Error("Use a dedicated local REG database URL.");
const pool = new Pool({ connectionString: url });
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
