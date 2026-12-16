import { Pool, type PoolClient } from "pg";
import { hostedConnection } from "./hosted-tls";
const globalDb = globalThis as unknown as { regPool?: Pool };
const hosted = !!process.env.REG_HOSTED_ORIGIN;
if (hosted && process.env.DATABASE_URL) {
  const url = new URL(process.env.DATABASE_URL);
  if (
    url.searchParams.has("sslmode") &&
    url.searchParams.get("sslmode") !== "verify-full"
  )
    throw new Error("Hosted database must use certificate verification.");
}
export const pool =
  globalDb.regPool ??
  new Pool({
    ...(hosted && process.env.DATABASE_URL
      ? hostedConnection(process.env.DATABASE_URL)
      : { connectionString: process.env.DATABASE_URL }),
    max: hosted ? 1 : 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000,
  });
if (process.env.NODE_ENV !== "production") globalDb.regPool = pool;
export async function transaction<T>(
  fn: (c: PoolClient) => Promise<T>,
): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    const result = await fn(c);
    await c.query("COMMIT");
    return result;
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  } finally {
    c.release();
  }
}
export async function audit(
  c: PoolClient,
  actor: string | null,
  action: string,
  entity: string,
  id: string | null,
  batch: string | null,
  details: Record<string, unknown> = {},
) {
  await c.query(
    "INSERT INTO audit_logs(actor,action,entity,record_id,batch_id,details) VALUES($1,$2,$3,$4,$5,$6)",
    [actor, action, entity, id, batch, JSON.stringify(details)],
  );
}
export class AppError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export function requireValue<T>(
  value: T | undefined | null,
  message = "Record not found",
): T {
  if (value == null) throw new AppError(404, message);
  return value;
}
