import type { PoolClient } from "pg";
import { AppError } from "./db";
export const reportKinds = [
  "headcount",
  "billing",
  "payments",
  "lodging",
  "production",
  "master",
  "attendance",
  "kitchen",
  "tally",
  "exceptions",
  "removals",
  "goals",
  "demographics",
  "membership",
  "collections",
] as const;
export type ReportKind = (typeof reportKinds)[number];
const finance = `LEFT JOIN LATERAL (
 SELECT sum(amount) FILTER(WHERE component='registration') reg_paid,sum(amount) FILTER(WHERE component='transport') trans_paid,
 sum(amount) FILTER(WHERE component='unallocated') unallocated,sum(amount) FILTER(WHERE method='cash') cash,
 sum(amount) FILTER(WHERE method='bank') bank FROM payment_entries WHERE attendee_id=a.id AND reversed_at IS NULL
 ) p ON true LEFT JOIN LATERAL (SELECT sum(amount) FILTER(WHERE type='HS' AND state='confirmed') hs,
 sum(amount) FILTER(WHERE type='YAG' AND state='confirmed') yag,sum(amount) FILTER(WHERE type='Other' AND state='confirmed') other,
 sum(amount) FILTER(WHERE state='pending') pending FROM vouchers WHERE attendee_id=a.id) v ON true`;
const base =
  "FROM attendees a JOIN churches c ON c.id=a.church_id LEFT JOIN cell_groups g ON g.id=a.cell_group_id LEFT JOIN districts d ON d.id=g.district_id";
export async function reportRows(
  c: PoolClient,
  batch: string,
  kind: ReportKind,
): Promise<Record<string, unknown>[]> {
  let sql = "";
  if (kind === "removals")
    sql = `SELECT a.name,c.name church,g.name cell_group,r.reason,r.created_at,u.name removed_by FROM removal_logs r JOIN attendees a ON a.id=r.attendee_id JOIN churches c ON c.id=a.church_id LEFT JOIN cell_groups g ON g.id=a.cell_group_id JOIN app_users u ON u.id=r.actor WHERE a.batch_id=$1 ORDER BY r.created_at DESC`;
  else if (kind === "goals")
    sql = `SELECT c.name church,bc.target,count(a.id) FILTER(WHERE a.status='active')::int registered,count(a.id) FILTER(WHERE a.status='active' AND a.attendance='present')::int confirmed FROM batch_churches bc JOIN churches c ON c.id=bc.church_id LEFT JOIN attendees a ON a.batch_id=bc.batch_id AND a.church_id=c.id WHERE bc.batch_id=$1 GROUP BY c.name,bc.target ORDER BY c.name`;
  else if (kind === "collections")
    sql = `SELECT c.name church,p.method,p.component,sum(p.amount) amount,count(*)::int entries FROM payment_entries p JOIN attendees a ON a.id=p.attendee_id JOIN churches c ON c.id=a.church_id WHERE a.batch_id=$1 AND p.reversed_at IS NULL GROUP BY c.name,p.method,p.component ORDER BY c.name,p.method,p.component`;
  else if (kind === "master" || kind === "attendance")
    sql = `SELECT a.name,c.name church,d.name district,g.name cell_group,a.gender,a.category,a.membership,a.status,a.attendance,a.walkin,a.lodging_pref ${base} WHERE a.batch_id=$1 ORDER BY c.name,a.name`;
  else if (
    ["headcount", "kitchen", "tally", "demographics", "membership"].includes(
      kind,
    )
  )
    sql = `SELECT c.name church,d.name district,g.name cell_group,a.gender,a.category,a.membership,
 count(*)::int registered,count(*) FILTER(WHERE a.attendance='present')::int confirmed,
 count(*) FILTER(WHERE a.attendance='absent')::int absent,count(*) FILTER(WHERE a.attendance='pending')::int pending,
 count(*) FILTER(WHERE a.walkin)::int walkins ${base} WHERE a.batch_id=$1 AND a.status='active'
 GROUP BY c.name,d.name,g.name,a.gender,a.category,a.membership ORDER BY c.name,g.name,a.category`;
  else if (kind === "billing" || kind === "payments" || kind === "exceptions") {
    const detail = `SELECT a.name,c.name church,g.name cell_group,a.status,a.attendance,a.membership,
   a.registration,a.transport,(a.registration+a.transport) total_fee,COALESCE(p.reg_paid,0) registration_payment,
   COALESCE(p.trans_paid,0) transportation_payment,COALESCE(v.hs,0) hs_voucher,COALESCE(v.yag,0) yag_voucher,
   COALESCE(v.other,0) other_voucher,COALESCE(v.pending,0) pending_vouchers,COALESCE(p.unallocated,0) unallocated,
   COALESCE(p.cash,0) cash,COALESCE(p.bank,0) bank,
   a.registration-COALESCE(p.reg_paid,0)-COALESCE(v.hs,0)-COALESCE(v.yag,0)-COALESCE(v.other,0) registration_balance,
   a.transport-COALESCE(p.trans_paid,0) transportation_balance
   ${base} ${finance} WHERE a.batch_id=$1`;
    const where =
      kind === "billing"
        ? "WHERE status='active' AND attendance='present'"
        : kind === "exceptions"
          ? "WHERE unallocated>0 OR pending_vouchers>0 OR registration_balance<0 OR transportation_balance<0 OR (attendance<>'present' AND (registration_payment+transportation_payment+hs_voucher+yag_voucher+other_voucher+unallocated)>0)"
          : "";
    sql = `SELECT q.*,GREATEST(q.registration_balance,0)+GREATEST(q.transportation_balance,0) total_balance FROM (${detail}) q ${where} ORDER BY church,name`;
  } else if (kind === "lodging")
    sql = `SELECT a.name,c.name church,a.gender,a.lodging_pref,l.name area,l.type,l.gender restriction,l.capacity
  ${base} LEFT JOIN lodging_assignments x ON x.attendee_id=a.id AND x.ended_at IS NULL LEFT JOIN lodging_areas l ON l.id=x.area_id
  WHERE a.batch_id=$1 AND a.status='active' ORDER BY l.name,a.name`;
  else if (kind === "production")
    sql = `SELECT a.name,c.name church,p.stage,p.reprint,1 nametags,5 meal_stubs,p.updated_at
  ${base} JOIN production_items p ON p.attendee_id=a.id WHERE a.batch_id=$1 ORDER BY p.updated_at DESC`;
  else throw new AppError(400, "Unknown report.");
  return (await c.query(sql, [batch])).rows;
}
