import { pool } from "./db";
export async function stationMetrics(batch: string, view: string) {
  if (
    !["attendance", "payments", "lodging", "production", "master"].includes(
      view,
    )
  )
    return null;
  if (view === "payments")
    return (
      await pool.query(
        `WITH p AS (SELECT a.id,a.registration,a.transport,
 COALESCE((SELECT sum(amount) FROM payment_entries WHERE attendee_id=a.id AND component='registration' AND reversed_at IS NULL),0)+COALESCE((SELECT sum(amount) FROM vouchers WHERE attendee_id=a.id AND state='confirmed'),0) reg,
 COALESCE((SELECT sum(amount) FROM payment_entries WHERE attendee_id=a.id AND component='transport' AND reversed_at IS NULL),0) trans
 FROM attendees a WHERE a.batch_id=$1 AND a.status='active')
 SELECT count(*) FILTER(WHERE reg>=registration AND trans>=transport)::int settled,
 count(*) FILTER(WHERE reg<registration OR trans<transport)::int outstanding,
 (SELECT count(*)::int FROM payment_entries e JOIN attendees a ON a.id=e.attendee_id WHERE a.batch_id=$1 AND e.component='unallocated' AND e.reversed_at IS NULL) unallocated,
 (SELECT count(*)::int FROM vouchers v JOIN attendees a ON a.id=v.attendee_id WHERE a.batch_id=$1 AND v.state='pending') pending_vouchers FROM p`,
        [batch],
      )
    ).rows[0];
  if (view === "production")
    return (
      await pool.query(
        `SELECT count(*) FILTER(WHERE p.stage='exported')::int awaiting_print,
 count(*) FILTER(WHERE p.stage='printed')::int awaiting_prep,count(*) FILTER(WHERE p.stage='prepared')::int ready,
 count(*) FILTER(WHERE p.stage='released')::int released FROM production_items p JOIN attendees a ON a.id=p.attendee_id WHERE a.batch_id=$1 AND a.status='active'`,
        [batch],
      )
    ).rows[0];
  if (view === "lodging")
    return (
      await pool.query(
        `SELECT count(*) FILTER(WHERE a.lodging_pref<>'Stay Out' AND NOT EXISTS(SELECT 1 FROM lodging_assignments x WHERE x.attendee_id=a.id AND x.ended_at IS NULL))::int unassigned,
 count(*) FILTER(WHERE a.lodging_pref='Stay Out')::int stay_out,
 count(*) FILTER(WHERE EXISTS(SELECT 1 FROM lodging_assignments x WHERE x.attendee_id=a.id AND x.ended_at IS NULL))::int assigned
 FROM attendees a WHERE a.batch_id=$1 AND a.status='active'`,
        [batch],
      )
    ).rows[0];
  return (
    await pool.query(
      `SELECT count(*) FILTER(WHERE attendance='present')::int present,count(*) FILTER(WHERE attendance='absent')::int absent,
 count(*) FILTER(WHERE attendance='pending')::int pending,count(*) FILTER(WHERE walkin)::int walkins,count(*)::int registered
 FROM attendees WHERE batch_id=$1 AND status='active'`,
      [batch],
    )
  ).rows[0];
}
