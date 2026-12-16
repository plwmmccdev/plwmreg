import { readFileSync } from "node:fs";
import { join } from "node:path";
/** Verify the Supabase server identity using its public root CA. */
export function hostedConnection(url: string) {
  const parsed = new URL(url);
  if (
    parsed.searchParams.has("sslmode") &&
    parsed.searchParams.get("sslmode") !== "verify-full"
  )
    throw Error("Hosted PostgreSQL requires verified TLS.");
  // pg-connection-string SSL options override the explicit ssl object.
  for (const key of ["sslmode", "sslrootcert", "sslcert", "sslkey"])
    parsed.searchParams.delete(key);
  return {
    connectionString: parsed.toString(),
    ssl: {
      ca: readFileSync(
        join(process.cwd(), "src/certs/supabase-root.crt"),
        "utf8",
      ),
      rejectUnauthorized: true,
    },
  };
}
