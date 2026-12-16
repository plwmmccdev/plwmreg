import { pool, AppError } from "./db";
import { stationMetrics } from "./station-metrics";
import {
  participantConditions,
  type ParticipantFilters,
  participantFiltersSchema,
} from "./participant-filters";
import { canVisit, type Role } from "./domain";
export async function bootstrap(role: Role) {
  const [b, c, g, d, settings] = await Promise.all([
    pool.query(
      "SELECT b.*,r.name retreat_name FROM batches b JOIN retreats r ON r.id=b.retreat_id ORDER BY (b.status='live') DESC,b.year DESC,b.number",
    ),
    pool.query("SELECT id,name FROM churches ORDER BY name"),
    pool.query(
      "SELECT g.id,g.name,d.church_id,d.name district_name FROM cell_groups g JOIN districts d ON d.id=g.district_id ORDER BY g.name",
    ),
    pool.query(
      "SELECT d.id,d.name,c.name church FROM districts d JOIN churches c ON c.id=d.church_id ORDER BY c.name,d.name",
    ),
    pool.query(
      "SELECT organization_name,duplicate_threshold,refresh_seconds FROM system_settings WHERE singleton",
    ),
  ]);
  return {
    batches: b.rows,
    churches: c.rows,
    groups: g.rows,
    districts: d.rows,
    settings: settings.rows[0],
    role,
  };
}
export async function overview(batch: string) {
  const [s, churches, areas, activity, finance, queue] = await Promise.all([
    pool.query(
      `SELECT count(*) FILTER(WHERE status='active')::int registered,
   count(*) FILTER(WHERE status='active' AND attendance='present')::int present,
   count(*) FILTER(WHERE status='active' AND walkin)::int walkins,
   count(*) FILTER(WHERE status='active' AND lodging_pref<>'Stay Out')::int lodging_required,
   count(*) FILTER(WHERE status='active' AND membership='Newcomer')::int newcomers,
   count(*) FILTER(WHERE status='removed')::int removed,
   count(*) FILTER(WHERE status='active' AND attendance='absent')::int absent,
   count(*) FILTER(WHERE status='active' AND attendance='pending')::int pending
   FROM attendees WHERE batch_id=$1`,
      [batch],
    ),
    pool.query(
      `SELECT c.name,count(a.id) FILTER(WHERE a.status='active')::int registered,
   count(a.id) FILTER(WHERE a.status='active' AND a.attendance='present')::int present
   FROM batch_churches bc JOIN churches c ON c.id=bc.church_id LEFT JOIN attendees a ON a.batch_id=bc.batch_id AND a.church_id=c.id
   WHERE bc.batch_id=$1 GROUP BY c.id ORDER BY registered DESC,c.name`,
      [batch],
    ),
    pool.query(
      `SELECT l.id,l.name,l.type,l.gender,l.capacity,count(x.id)::int assigned FROM lodging_areas l
   LEFT JOIN lodging_assignments x ON x.area_id=l.id AND x.ended_at IS NULL
   WHERE l.batch_id=$1 AND l.active GROUP BY l.id ORDER BY l.name`,
      [batch],
    ),
    pool.query(
      `SELECT p.stage,count(DISTINCT p.attendee_id)::int count FROM production_items p JOIN attendees a ON a.id=p.attendee_id
   WHERE a.batch_id=$1 AND a.status='active' AND p.stage<>'cancelled' GROUP BY p.stage`,
      [batch],
    ),
    pool.query(
      `WITH per AS (SELECT a.registration,a.transport,COALESCE(p.reg,0) reg,COALESCE(p.trans,0) trans,
   COALESCE(p.cash,0) cash,COALESCE(p.bank,0) bank,COALESCE(v.credit,0) credit FROM attendees a
   LEFT JOIN LATERAL (SELECT sum(amount) FILTER(WHERE component='registration') reg,sum(amount) FILTER(WHERE component='transport') trans,
    sum(amount) FILTER(WHERE method='cash') cash,sum(amount) FILTER(WHERE method='bank') bank FROM payment_entries WHERE attendee_id=a.id AND reversed_at IS NULL) p ON true
   LEFT JOIN LATERAL (SELECT sum(amount) credit FROM vouchers WHERE attendee_id=a.id AND state='confirmed') v ON true
   WHERE a.batch_id=$1 AND a.status='active')
   SELECT COALESCE(sum(cash),0) cash,COALESCE(sum(bank),0) bank,COALESCE(sum(credit),0) credits,
   COALESCE(sum(GREATEST(registration-reg-credit,0)+GREATEST(transport-trans,0)),0) outstanding,
   count(*) FILTER(WHERE registration-reg-credit<=0 AND transport-trans<=0)::int paid FROM per`,
      [batch],
    ),
    pool.query(
      `SELECT count(*)::int pending FROM import_rows r JOIN submissions s ON s.id=r.submission_id WHERE s.batch_id=$1 AND s.state='review' AND r.decision='pending'`,
      [batch],
    ),
  ]);
  return {
    stats: s.rows[0],
    churches: churches.rows,
    areas: areas.rows,
    production: activity.rows,
    finance: finance.rows[0],
    queue: queue.rows[0],
  };
}
export async function listView(
  role: Role,
  view: string,
  batch: string,
  search: string,
  page: number,
  extra: string,
  filters: ParticipantFilters = participantFiltersSchema.parse({}),
) {
  if (!canVisit(role, view))
    throw new AppError(403, "This workspace is restricted to another role.");
  if (view === "overview") {
    const data = await overview(batch);
    if (!["overall", "payment"].includes(role))
      delete (data as Partial<typeof data>).finance;
    return data;
  }
  if (view === "users")
    return {
      rows: (
        await pool.query(
          "SELECT id,name,email,role,active FROM app_users ORDER BY name",
        )
      ).rows,
      total: 9,
    };
  if (view === "audit") {
    const r = await pool.query(
      "SELECT l.id,l.action,l.entity,l.record_id,l.details,l.created_at,u.name actor FROM audit_logs l LEFT JOIN app_users u ON u.id=l.actor WHERE ($1::uuid IS NULL OR l.batch_id=$1 OR l.batch_id IS NULL) ORDER BY l.created_at DESC LIMIT 100 OFFSET $2",
      [batch || null, page * 100],
    );
    return {
      rows: r.rows,
      total:
        r.rowCount === 100 ? (page + 2) * 100 : page * 100 + (r.rowCount || 0),
    };
  }
  if (view === "setup") {
    const [areas, fees, districts, retreats, participation] = await Promise.all(
      [
        pool.query(
          "SELECT * FROM lodging_areas WHERE batch_id=$1 ORDER BY name",
          [batch || null],
        ),
        pool.query(
          "SELECT * FROM fee_rules WHERE batch_id=$1 ORDER BY category,membership",
          [batch || null],
        ),
        pool.query(
          "SELECT d.*,c.name church FROM districts d JOIN churches c ON c.id=d.church_id ORDER BY d.name",
        ),
        pool.query("SELECT * FROM retreats ORDER BY name"),
        pool.query(
          "SELECT c.id,c.name,bc.target FROM batch_churches bc JOIN churches c ON c.id=bc.church_id WHERE bc.batch_id=$1 ORDER BY c.name",
          [batch || null],
        ),
      ],
    );
    return {
      areas: areas.rows,
      fees: fees.rows,
      districts: districts.rows,
      retreats: retreats.rows,
      participation: participation.rows,
    };
  }
  if (view === "imports") {
    const r = await pool.query(
      `SELECT s.id,s.filename,s.sheet,s.state,s.created_at,c.name church,count(ir.id)::int rows,
   count(ir.id) FILTER(WHERE ir.decision='pending')::int pending FROM submissions s JOIN churches c ON c.id=s.church_id
   LEFT JOIN import_rows ir ON ir.submission_id=s.id WHERE s.batch_id=$1 GROUP BY s.id,c.name ORDER BY s.created_at DESC`,
      [batch],
    );
    const expected = (
      await pool.query(
        `SELECT c.name,bc.target,count(s.id)::int submissions,count(s.id) FILTER(WHERE s.state='committed')::int committed FROM batch_churches bc JOIN churches c ON c.id=bc.church_id LEFT JOIN submissions s ON s.batch_id=bc.batch_id AND s.church_id=c.id WHERE bc.batch_id=$1 GROUP BY c.name,bc.target ORDER BY c.name`,
        [batch],
      )
    ).rows;
    return { rows: r.rows, total: r.rowCount, expected };
  }
  if (view === "review") {
    const [subs, rows] = await Promise.all([
      pool.query(
        "SELECT s.id,s.filename,s.state,s.revises_id,c.name church,ai.provider,ai.state ai_state,ai.waived_at FROM submissions s JOIN churches c ON c.id=s.church_id LEFT JOIN LATERAL (SELECT provider,state,waived_at FROM analysis_runs WHERE submission_id=s.id ORDER BY created_at DESC LIMIT 1) ai ON true WHERE s.batch_id=$1 ORDER BY s.created_at DESC",
        [batch],
      ),
      pool.query(
        `SELECT r.*,s.filename,s.state FROM import_rows r JOIN submissions s ON s.id=r.submission_id
    WHERE s.batch_id=$1 AND ($2::uuid IS NULL OR s.id=$2) ORDER BY s.created_at DESC,r.row_number LIMIT 50 OFFSET $3`,
        [batch, extra || null, page * 50],
      ),
    ]);
    const missing = (
      await pool.query(
        "SELECT m.*,a.name,s.filename,s.state FROM submission_missing m JOIN attendees a ON a.id=m.attendee_id JOIN submissions s ON s.id=m.submission_id WHERE s.batch_id=$1 AND ($2::uuid IS NULL OR s.id=$2) ORDER BY a.name",
        [batch, extra || null],
      )
    ).rows;
    const total = (
      await pool.query(
        "SELECT count(*)::int n FROM import_rows r JOIN submissions s ON s.id=r.submission_id WHERE s.batch_id=$1 AND ($2::uuid IS NULL OR s.id=$2)",
        [batch, extra || null],
      )
    ).rows[0].n;
    return { submissions: subs.rows, rows: rows.rows, missing, total };
  }
  if (view === "reports")
    return {
      snapshots: (
        await pool.query(
          "SELECT id,kind,created_at FROM report_snapshots WHERE batch_id=$1 ORDER BY created_at DESC",
          [batch],
        )
      ).rows,
    };
  if (
    ![
      "master",
      "overrides",
      "attendance",
      "payments",
      "lodging",
      "production",
    ].includes(view)
  )
    throw new AppError(404, "Workspace not found.");
  const selectExtra =
    view === "payments"
      ? `,a.registration,a.transport,
  COALESCE(p.reg,0) reg_paid,COALESCE(p.trans,0) trans_paid,COALESCE(p.unallocated,0) unallocated,COALESCE(v.credit,0) credit,COALESCE(v.pending,0) pending_credit`
      : view === "lodging"
        ? ",a.lodging_pref,l.name area,x.area_id"
        : view === "production"
          ? ",pitem.id item_id,pitem.job_id,pitem.stage,pitem.reprint,l.name area,a.lodging_pref"
          : (view === "master" && role === "encoding") || view === "overrides"
            ? ",a.notes,a.registration,a.transport,a.lodging_pref,a.cell_group_id,a.church_id,a.requested_lodging"
            : "";
  const joins =
    view === "payments"
      ? `LEFT JOIN LATERAL (SELECT sum(amount) FILTER(WHERE component='registration') reg,
  sum(amount) FILTER(WHERE component='transport') trans,sum(amount) FILTER(WHERE component='unallocated') unallocated FROM payment_entries WHERE attendee_id=a.id AND reversed_at IS NULL) p ON true
  LEFT JOIN LATERAL (SELECT sum(amount) FILTER(WHERE state='confirmed') credit,sum(amount) FILTER(WHERE state='pending') pending FROM vouchers WHERE attendee_id=a.id) v ON true`
      : ["lodging", "production"].includes(view)
        ? `LEFT JOIN lodging_assignments x ON x.attendee_id=a.id AND x.ended_at IS NULL LEFT JOIN lodging_areas l ON l.id=x.area_id
  ` +
          (view === "production"
            ? "LEFT JOIN LATERAL (SELECT * FROM production_items WHERE attendee_id=a.id ORDER BY updated_at DESC LIMIT 1) pitem ON true"
            : "")
        : "";
  if (filters.payment && !["overall", "payment", "encoding"].includes(role))
    throw new AppError(403, "Payment filter is restricted.");
  const args: unknown[] = [batch, search];
  const conditions = participantConditions(filters, args);
  const filter =
    `FROM attendees a JOIN churches c ON c.id=a.church_id LEFT JOIN cell_groups g ON g.id=a.cell_group_id ${joins}
 WHERE a.batch_id=$1 AND (a.name ILIKE '%'||$2||'%' OR c.name ILIKE '%'||$2||'%')` +
    ((view === "master" && role === "encoding") || view === "overrides"
      ? ""
      : " AND a.status='active'") +
    conditions.where;
  const [r, total] = await Promise.all([
    pool.query(
      `SELECT a.id,a.name,a.gender,a.category,a.membership,a.attendance,a.status,a.walkin,a.version,a.church_id,c.name church,g.name cell_group ${selectExtra} ${filter} ORDER BY ${conditions.order} LIMIT 50 OFFSET $${args.length + 1}`,
      [...args, page * 50],
    ),
    pool.query(`SELECT count(*)::int total ${filter}`, args),
  ]);
  const extraData: Record<string, unknown> = {
    metrics: await stationMetrics(batch, view),
  };
  if (view === "lodging") extraData.areas = (await overview(batch)).areas;
  return { rows: r.rows, total: total.rows[0].total, ...extraData };
}
