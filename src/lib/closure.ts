import type { PoolClient } from "pg";
import { pool, AppError } from "./db";
type Queryable = Pick<PoolClient, "query">;
export async function closureChecks(batch: string, db: Queryable = pool) {
  const r = (
    await db.query(
      `SELECT
 (SELECT count(*)::int FROM attendees WHERE batch_id=$1 AND status='active' AND attendance='pending') pending_attendance,
 (SELECT count(*)::int FROM submissions WHERE batch_id=$1 AND state='review') pending_submissions,
 (SELECT count(*)::int FROM submission_missing m JOIN submissions s ON s.id=m.submission_id WHERE s.batch_id=$1 AND s.state='review' AND m.decision='pending') missing_decisions,
 (SELECT count(*)::int FROM vouchers v JOIN attendees a ON a.id=v.attendee_id WHERE a.batch_id=$1 AND v.state='pending') pending_vouchers,
 (SELECT count(*)::int FROM payment_entries p JOIN attendees a ON a.id=p.attendee_id WHERE a.batch_id=$1 AND p.component='unallocated' AND p.reversed_at IS NULL) unallocated,
 (SELECT count(*)::int FROM attendees a WHERE a.batch_id=$1 AND a.status='active' AND a.attendance='present' AND a.lodging_pref<>'Stay Out' AND NOT EXISTS(SELECT 1 FROM lodging_assignments l WHERE l.attendee_id=a.id AND l.ended_at IS NULL)) unassigned,
 (SELECT count(*)::int FROM production_items p JOIN attendees a ON a.id=p.attendee_id WHERE a.batch_id=$1 AND a.status='active' AND a.attendance='present' AND p.stage IN ('exported','printed','prepared')) unclaimed,
 (SELECT count(*)::int FROM attendees a WHERE a.batch_id=$1 AND a.status='active' AND a.attendance='present' AND
 (COALESCE((SELECT sum(amount) FROM payment_entries WHERE attendee_id=a.id AND component='registration' AND reversed_at IS NULL),0)+COALESCE((SELECT sum(amount) FROM vouchers WHERE attendee_id=a.id AND state='confirmed'),0)>a.registration OR
 COALESCE((SELECT sum(amount) FROM payment_entries WHERE attendee_id=a.id AND component='transport' AND reversed_at IS NULL),0)>a.transport)) overpaid,
 (SELECT count(*)::int FROM attendees a WHERE a.batch_id=$1 AND a.status='active' AND a.attendance='present' AND
 a.registration+a.transport>COALESCE((SELECT sum(amount) FROM payment_entries WHERE attendee_id=a.id AND component<>'unallocated' AND reversed_at IS NULL),0)+COALESCE((SELECT sum(amount) FROM vouchers WHERE attendee_id=a.id AND state='confirmed'),0)) outstanding
 `,
      [batch],
    )
  ).rows[0] as Record<string, number>;
  return {
    blockers: {
      pending_attendance: r.pending_attendance,
      pending_submissions: r.pending_submissions,
      missing_decisions: r.missing_decisions,
      pending_vouchers: r.pending_vouchers,
      unallocated: r.unallocated,
      overpaid: r.overpaid,
    },
    warnings: {
      unassigned: r.unassigned,
      unclaimed: r.unclaimed,
      outstanding: r.outstanding,
    },
  };
}
export function validateClosure(
  checks: Awaited<ReturnType<typeof closureChecks>>,
  acknowledged: boolean,
) {
  if (Object.values(checks.blockers).some(Boolean))
    throw new AppError(
      409,
      "Resolve all blocking reconciliation issues before closing.",
    );
  if (!acknowledged && Object.values(checks.warnings).some(Boolean))
    throw new AppError(
      409,
      "Acknowledge outstanding operational exceptions before closing.",
    );
}
