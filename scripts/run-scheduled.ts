import { scheduledReports } from "../src/lib/scheduler";
import { pool } from "../src/lib/db";
if (
  !/^postgresql:\/\/reg_app:[a-f0-9]+@127\.0\.0\.1:55432\/reg_(development|demo|uat)$/.test(
    process.env.DATABASE_URL || "",
  )
)
  throw Error("Use a dedicated local REG database.");
try {
  console.log("Created", await scheduledReports(), "scheduled snapshots.");
} finally {
  await pool.end();
}
