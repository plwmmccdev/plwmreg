import { Pool } from "pg";
import { readFile } from "node:fs/promises";
const url = (process.env.DATABASE_URL || "").replace(
  /\/reg_development$/,
  "/reg_testing",
);
if (
  !/^postgresql:\/\/reg_app:[a-f0-9]+@127\.0\.0\.1:55432\/reg_testing$/.test(
    url,
  )
)
  throw Error("Use the isolated REG testing database.");
const ownerPassword = (
  await readFile(".local/owner-password.txt", "utf8")
).trim();
const pool = new Pool({
  host: "127.0.0.1",
  port: 55432,
  database: "reg_testing",
  user: "reg_owner",
  password: ownerPassword,
});
const c = await pool.connect();
try {
  await c.query("BEGIN");
  if (
    (
      await c.query(
        "SELECT 1 FROM pg_roles WHERE rolname IN ('reg_runtime','reg_security_probe')",
      )
    ).rowCount
  )
    throw Error("Test roles already exist; inspect the local cluster.");
  await c.query("CREATE ROLE reg_security_probe NOLOGIN");
  await c.query(await readFile("database/hosted/runtime-role.sql", "utf8"));
  const checks = (
    await c.query(
      "SELECT has_table_privilege('reg_security_probe','public.attendees','SELECT') public_read,has_table_privilege('reg_runtime','public.audit_logs','UPDATE') audit_update,has_table_privilege('reg_runtime','public.login_attempts','DELETE') login_delete",
    )
  ).rows[0];
  if (checks.public_read || checks.audit_update || !checks.login_delete)
    throw Error("Unexpected hosted grants.");
  await c.query("SET LOCAL ROLE reg_runtime");
  await c.query("SELECT count(*) FROM attendees");
  await c.query(
    "INSERT INTO login_attempts(email) VALUES('security-probe@reg.test')",
  );
  await c.query(
    "DELETE FROM login_attempts WHERE email='security-probe@reg.test'",
  );
  console.log(
    "Hosted-role grants and RLS verified in a rolled-back local transaction.",
  );
} finally {
  await c.query("ROLLBACK");
  c.release();
  await pool.end();
}
