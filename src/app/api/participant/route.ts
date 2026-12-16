import { z } from "zod";
import { requireUser, failure, json } from "@/lib/http";
import { pool, AppError } from "@/lib/db";
export const runtime = "nodejs";
export async function GET(req: Request) {
  try {
    const u = await requireUser(),
      q = new URL(req.url).searchParams;
    const id = z.string().uuid().parse(q.get("id")),
      batch = z.string().uuid().parse(q.get("batch"));
    if (
      ![
        "encoding",
        "payment",
        "lodging",
        "receiving",
        "printing",
        "prep",
        "distribution",
        "overall",
      ].includes(u.role)
    )
      throw new AppError(403, "Restricted participant.");
    const a = (
      await pool.query(
        "SELECT a.id,a.name,a.gender,a.category,a.membership,a.church_id,a.cell_group_id,a.lodging_pref,a.attendance,a.status,a.registration,a.transport FROM attendees a WHERE a.id=$1 AND a.batch_id=$2",
        [id, batch],
      )
    ).rows[0];
    if (!a) throw new AppError(404, "Participant not found.");
    const out: Record<string, unknown> = {
      participant: { id: a.id, name: a.name },
    };
    if (u.role === "payment" || u.role === "overall") {
      out.fees = { registration: a.registration, transport: a.transport };
      out.payments = (
        await pool.query(
          "SELECT id,component,method,amount,reversed_at,created_at FROM payment_entries WHERE attendee_id=$1 ORDER BY created_at DESC",
          [id],
        )
      ).rows;
      out.vouchers = (
        await pool.query(
          "SELECT id,type,amount,state FROM vouchers WHERE attendee_id=$1 ORDER BY created_at DESC",
          [id],
        )
      ).rows;
    }
    if (u.role === "lodging") {
      out.areas = (
        await pool.query(
          `SELECT l.id,l.name,l.type,l.gender,l.capacity,count(x.id)::int assigned
    FROM lodging_areas l LEFT JOIN lodging_assignments x ON x.area_id=l.id AND x.ended_at IS NULL
    WHERE l.batch_id=$1 AND l.active AND l.type=$2 AND (l.gender='Mixed' OR l.gender=$3) GROUP BY l.id
    HAVING count(x.id)<l.capacity OR bool_or(x.attendee_id=$4)
    ORDER BY (SELECT count(*) FROM lodging_assignments y JOIN attendees b ON b.id=y.attendee_id WHERE y.area_id=l.id AND y.ended_at IS NULL AND b.church_id=$5 AND ($6::uuid IS NULL OR b.cell_group_id=$6)) DESC,(l.capacity-count(x.id)),l.name`,
          [batch, a.lodging_pref, a.gender, id, a.church_id, a.cell_group_id],
        )
      ).rows;
    }
    return json(out);
  } catch (e) {
    return failure(e);
  }
}
