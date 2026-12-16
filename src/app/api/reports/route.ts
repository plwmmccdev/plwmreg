import { z } from "zod";
import { requireUser, sameOrigin, readJson, failure } from "@/lib/http";
import { AppError, transaction, audit, pool } from "@/lib/db";
import { reportKinds, reportRows } from "@/lib/reports";
import { reportFile } from "@/lib/report-export";
export const runtime = "nodejs";
export async function POST(req: Request) {
  try {
    sameOrigin(req);
    const u = await requireUser();
    if (u.role !== "overall")
      throw new AppError(
        403,
        "Reports are restricted to the Overall In-Charge.",
      );
    const d = z
      .object({
        batch: z.string().uuid(),
        kind: z.enum(reportKinds),
        snapshot: z.boolean().default(false),
      })
      .parse(await readJson(req));
    const rows = await transaction(async (c) => {
      await c.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ");
      if (
        !(await c.query("SELECT 1 FROM batches WHERE id=$1", [d.batch]))
          .rowCount
      )
        throw new AppError(404, "Batch not found.");
      const data = await reportRows(c, d.batch, d.kind);
      if (d.snapshot)
        await c.query(
          "INSERT INTO report_snapshots(batch_id,kind,data,actor) VALUES($1,$2,$3,$4)",
          [d.batch, d.kind, JSON.stringify(data), u.id],
        );
      await audit(
        c,
        u.id,
        d.snapshot ? "snapshot" : "export",
        "report",
        d.kind,
        d.batch,
        { rows: data.length },
      );
      return data;
    });
    return new Response(new Uint8Array(reportFile(rows, d.kind)), {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": 'attachment; filename="REG-' + d.kind + '.xlsx"',
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    return failure(e);
  }
}
export async function GET(req: Request) {
  try {
    const u = await requireUser();
    if (u.role !== "overall") throw new AppError(403, "Restricted report.");
    const id = z.string().uuid().parse(new URL(req.url).searchParams.get("id"));
    const r = (
      await pool.query("SELECT kind,data FROM report_snapshots WHERE id=$1", [
        id,
      ])
    ).rows[0];
    if (!r) throw new AppError(404, "Snapshot not found.");
    return new Response(new Uint8Array(reportFile(r.data, r.kind)), {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": 'attachment; filename="REG-snapshot.xlsx"',
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    return failure(e);
  }
}
