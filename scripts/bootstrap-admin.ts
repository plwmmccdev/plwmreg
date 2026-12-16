import { Pool } from "pg";
import { hostedConnection } from "../src/lib/hosted-tls";
import { hash } from "bcryptjs";
import { z } from "zod";
const url = process.env.DATABASE_URL,
  email = process.env.REG_BOOTSTRAP_EMAIL,
  password = process.env.REG_BOOTSTRAP_PASSWORD;
if (
  !url ||
  !process.env.REG_HOSTED_ORIGIN?.startsWith("https://") ||
  process.env.REG_LOCAL_TEST_ACCESS === "1" ||
  !email ||
  !z.string().email().safeParse(email).success ||
  !password ||
  password.length < 16
)
  throw Error(
    "Configure the hosted origin, runtime database and initial administrator credentials securely.",
  );
const target = new URL(url);
if (["localhost", "127.0.0.1", "[::1]"].includes(target.hostname))
  throw Error("Hosted database required.");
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
  await c.query("SELECT pg_advisory_xact_lock(7236542)");
  if ((await c.query("SELECT 1 FROM app_users LIMIT 1")).rowCount)
    throw Error("Accounts already exist. Use staff administration.");
  const pw = await hash(password, 12);
  const user = (
    await c.query(
      "INSERT INTO app_users(name,email,password_hash,role) VALUES('Dev Admin',$1,$2,'dev') RETURNING id",
      [email.toLowerCase().trim(), pw],
    )
  ).rows[0];
  await c.query(
    "INSERT INTO audit_logs(actor,action,entity,record_id,details) VALUES($1::uuid,'bootstrap','user',($1::uuid)::text,'{}')",
    [user.id],
  );
  await c.query("COMMIT");
  console.log("Initial administrator created.");
} catch (e) {
  await c.query("ROLLBACK");
  throw e;
} finally {
  c.release();
  await pool.end();
}
