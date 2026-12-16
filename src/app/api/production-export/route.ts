import { z } from "zod";
import * as XLSX from "xlsx";
import { requireUser, failure } from "@/lib/http";
import { pool, AppError } from "@/lib/db";
import { makeWorkbook } from "@/lib/importer";
export const runtime = "nodejs";
export async function GET(req: Request) {
  try {
    const u = await requireUser();
    if (!["encoding", "printing", "overall"].includes(u.role))
      throw new AppError(403, "Restricted export.");
    const q = new URL(req.url).searchParams;
    const job = z.string().uuid().parse(q.get("id")),
      format = z
        .enum(["xlsx", "csv", "stubs"])
        .parse(q.get("format") || "xlsx");
    const r = await pool.query(
      `SELECT p.export_data,a.name,c.name church,COALESCE(l.name,a.lodging_pref) area,a.membership
   FROM production_items p JOIN attendees a ON a.id=p.attendee_id JOIN churches c ON c.id=a.church_id
   LEFT JOIN lodging_assignments x ON x.attendee_id=a.id AND x.ended_at IS NULL LEFT JOIN lodging_areas l ON l.id=x.area_id
   WHERE p.job_id=$1 ORDER BY a.name`,
      [job],
    );
    if (!r.rowCount) throw new AppError(404, "Production job not found.");
    const rows = r.rows.map((x) => {
      const d = x.export_data || x;
      return {
        NAME: d.name,
        CHURCH: d.church,
        "LODGING DETAILS": d.area,
        MEMBERSHIP: d.membership,
      };
    });
    const headers = ["NAME", "CHURCH", "LODGING DETAILS", "MEMBERSHIP"];
    if (format === "csv") {
      const wb = XLSX.read(makeWorkbook(rows, "Canva", headers), {
        type: "buffer",
      });
      const csv = XLSX.utils.sheet_to_csv(wb.Sheets.Canva);
      return new Response(csv, {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": 'attachment; filename="REG-Canva.csv"',
          "Cache-Control": "no-store",
        },
      });
    }
    const output =
      format === "stubs"
        ? rows.flatMap((r) =>
            Array.from({ length: 5 }, (_, i) => ({
              ...r,
              MEAL: "Meal " + (i + 1),
            })),
          )
        : rows;
    const buffer = makeWorkbook(
      output,
      format === "stubs" ? "Meal stubs" : "Canva",
      format === "stubs" ? [...headers, "MEAL"] : headers,
    );
    return new Response(new Uint8Array(buffer), {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition":
          'attachment; filename="REG-' +
          (format === "stubs" ? "Meal-stubs" : "Canva") +
          '.xlsx"',
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    return failure(e);
  }
}
