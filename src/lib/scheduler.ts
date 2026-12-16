import cron from "node-cron";
import { transaction, audit } from "./db";
import { reportRows } from "./reports";
import { spawn } from "node:child_process";
export async function scheduledReports() {
  return transaction(async (c) => {
    if (
      !(await c.query("SELECT pg_try_advisory_xact_lock(7236543) locked"))
        .rows[0].locked
    )
      return 0;
    const batches = (
      await c.query(
        "SELECT id FROM batches WHERE status IN ('open','preparation','live')",
      )
    ).rows;
    let count = 0;
    for (const b of batches)
      for (const kind of ["headcount", "lodging"] as const) {
        const claim = await c.query(
          "INSERT INTO scheduled_report_runs(batch_id,kind,run_date) VALUES($1,$2,(now() AT TIME ZONE 'Asia/Manila')::date) ON CONFLICT DO NOTHING RETURNING batch_id",
          [b.id, kind],
        );
        if (!claim.rowCount) continue;
        const data = await reportRows(c, b.id, kind);
        const id = (
          await c.query(
            "INSERT INTO report_snapshots(batch_id,kind,data,actor) VALUES($1,$2,$3,$4) RETURNING id",
            [b.id, kind, JSON.stringify(data), null],
          )
        ).rows[0].id;
        await c.query(
          "UPDATE scheduled_report_runs SET snapshot_id=$3 WHERE batch_id=$1 AND kind=$2 AND run_date=(now() AT TIME ZONE 'Asia/Manila')::date",
          [b.id, kind, id],
        );
        await audit(c, null, "scheduled_snapshot", "report", id, b.id, {
          kind,
        });
        count++;
      }
    return count;
  });
}
const globalCron = globalThis as unknown as { regCron?: boolean };
export function startLocalSchedules() {
  if (process.env.REG_SCHEDULER !== "1" || globalCron.regCron) return;
  globalCron.regCron = true;
  cron.schedule(
    "0 7 * * *",
    () => {
      scheduledReports().catch(() =>
        console.error("REG scheduled report failed."),
      );
    },
    { timezone: "Asia/Manila" },
  );
  cron.schedule(
    "0 2 * * *",
    () => {
      const db = process.env.DATABASE_URL || "";
      const mode = db.match(/\/reg_(development|demo|uat)$/)?.[1];
      if (!mode) return;
      const child = spawn(
        "powershell",
        [
          "-NoProfile",
          "-ExecutionPolicy",
          "Bypass",
          "-File",
          "scripts/backup.ps1",
          "-Mode",
          mode,
        ],
        { windowsHide: true, stdio: "ignore" },
      );
      child.on("error", () =>
        console.error("REG scheduled backup could not start."),
      );
      child.on("exit", (code) => {
        if (code !== 0) console.error("REG scheduled backup failed.");
      });
    },
    { timezone: "Asia/Manila" },
  );
}
