import { z } from "zod";
import { requireUser, failure, json } from "@/lib/http";
import { pool, AppError } from "@/lib/db";
export async function GET(req: Request) {
  try {
    const u = await requireUser();
    if (u.role === "dev")
      throw new AppError(
        403,
        "Use record overrides for administrative corrections.",
      );
    const q = new URL(req.url).searchParams,
      id = z.string().uuid().parse(q.get("id")),
      batch = z.string().uuid().parse(q.get("batch"));
    const a = (
      await pool.query(
        `SELECT a.id,a.name,a.gender,a.category,a.membership,a.attendance,a.status,a.walkin,a.lodging_pref,c.name church,g.name cell_group,d.name district,l.name area
  FROM attendees a JOIN churches c ON c.id=a.church_id LEFT JOIN cell_groups g ON g.id=a.cell_group_id LEFT JOIN districts d ON d.id=g.district_id
  LEFT JOIN lodging_assignments x ON x.attendee_id=a.id AND x.ended_at IS NULL LEFT JOIN lodging_areas l ON l.id=x.area_id WHERE a.id=$1 AND a.batch_id=$2`,
        [id, batch],
      )
    ).rows[0];
    if (!a) throw new AppError(404, "Participant not found.");
    const [attendance, lodging, production] = await Promise.all([
      pool.query(
        "SELECT state,reason,created_at FROM attendance_events WHERE attendee_id=$1 ORDER BY created_at DESC",
        [id],
      ),
      pool.query(
        "SELECT l.name area,x.assigned_at,x.ended_at FROM lodging_assignments x JOIN lodging_areas l ON l.id=x.area_id WHERE x.attendee_id=$1 ORDER BY x.assigned_at DESC",
        [id],
      ),
      pool.query(
        "SELECT p.stage,p.reprint,p.updated_at FROM production_items p WHERE p.attendee_id=$1 ORDER BY p.updated_at DESC",
        [id],
      ),
    ]);
    const out: Record<string, unknown> = {
      participant: a,
      attendance: attendance.rows,
      lodging: lodging.rows,
      production: production.rows,
    };
    if (["overall", "encoding"].includes(u.role))
      out.history = (
        await pool.query(
          "SELECT action,created_at,details FROM audit_logs WHERE batch_id=$1 AND entity='attendee' AND record_id=$2 ORDER BY created_at DESC LIMIT 100",
          [batch, id],
        )
      ).rows;
    if (["overall", "payment"].includes(u.role))
      out.finance = (
        await pool.query(
          `SELECT a.registration,a.transport,COALESCE((SELECT sum(amount) FROM payment_entries WHERE attendee_id=a.id AND reversed_at IS NULL AND component='registration'),0) registration_paid,COALESCE((SELECT sum(amount) FROM payment_entries WHERE attendee_id=a.id AND reversed_at IS NULL AND component='transport'),0) transport_paid,COALESCE((SELECT sum(amount) FROM vouchers WHERE attendee_id=a.id AND state='confirmed'),0) credits FROM attendees a WHERE a.id=$1`,
          [id],
        )
      ).rows[0];
    return json(out);
  } catch (e) {
    return failure(e);
  }
}
