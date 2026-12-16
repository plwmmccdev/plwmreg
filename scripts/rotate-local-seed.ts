import { randomBytes } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { Pool } from "pg";
import { hash } from "bcryptjs";
import { roles } from "../src/lib/domain";
const url = process.env.DATABASE_URL;
if (
  !url ||
  !/^postgresql:\/\/reg_app:[a-f0-9]+@127\.0\.0\.1:55432\/reg_development$/.test(
    url,
  )
)
  throw Error("Run only against REG development.");
const secret = randomBytes(32).toString("hex"),
  hashed = await hash(secret, 12);
const env = await readFile(".env.local", "utf8");
if (!/^REG_SEED_PASSWORD=.+$/m.test(env))
  throw Error("Local seed credential missing.");
const pool = new Pool({ connectionString: url });
try {
  await pool.query(
    "UPDATE app_users SET password_hash=$1,session_version=session_version+1 WHERE email=ANY($2::text[])",
    [hashed, roles.map((r) => r + "@reg.test")],
  );
  await writeFile(
    ".env.local",
    env.replace(/^REG_SEED_PASSWORD=.+$/m, "REG_SEED_PASSWORD=" + secret),
    "utf8",
  );
  console.log("Local synthetic account credentials rotated.");
} finally {
  await pool.end();
}
