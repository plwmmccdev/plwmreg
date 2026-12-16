import { pool, transaction, audit, AppError, requireValue } from "./db";
import {
  parseWorkbook,
  fingerprint,
  findDuplicates,
  analyzeAnomalies,
  participantSchema,
  type Issue,
  type WorkbookMapping,
} from "./importer";
import { normalizedName } from "./domain";
import type { PoolClient } from "pg";
export async function writableBatch(c: PoolClient, id: string) {
  const b = requireValue(
    (await c.query("SELECT * FROM batches WHERE id=$1 FOR UPDATE", [id]))
      .rows[0],
    "Batch not found",
  );
  if (["closed", "archived"].includes(b.status))
    throw new AppError(
      409,
      "This batch is closed. Reopen it before making changes.",
    );
  return b;
}
export async function checkChurch(
  c: PoolClient,
  batch: string,
  church: string,
  group?: string | null,
) {
  if (
    !(
      await c.query(
        "SELECT 1 FROM batch_churches WHERE batch_id=$1 AND church_id=$2",
        [batch, church],
      )
    ).rowCount
  )
    throw new AppError(400, "Church does not participate in this batch.");
  if (
    group &&
    !(
      await c.query(
        "SELECT 1 FROM cell_groups g JOIN districts d ON d.id=g.district_id WHERE g.id=$1 AND d.church_id=$2",
        [group, church],
      )
    ).rowCount
  )
    throw new AppError(
      400,
      "Cell group does not belong to the selected church.",
    );
}
export async function insertAttendee(
  c: PoolClient,
  batch: string,
  church: string,
  input: ReturnType<typeof participantSchema.parse>,
  walkin: boolean,
  source: string | null,
  row: number | null,
  actor: string,
) {
  await checkChurch(c, batch, church, input.cell_group_id);
  const capacity = (
    await c.query(
      "SELECT b.capacity,count(a.id) FILTER(WHERE a.status='active')::int used FROM batches b LEFT JOIN attendees a ON a.batch_id=b.id WHERE b.id=$1 GROUP BY b.id",
      [batch],
    )
  ).rows[0];
  if (capacity.used >= capacity.capacity)
    throw new AppError(409, "Batch capacity has been reached.");
  const r = await c.query(
    `INSERT INTO attendees(batch_id,church_id,cell_group_id,name,gender,category,membership,lodging_pref,notes,registration,transport,walkin,registration_source,source_row,attendance,requested_lodging)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) RETURNING id`,
    [
      batch,
      church,
      input.cell_group_id || null,
      input.name,
      input.gender,
      input.category,
      input.membership,
      input.lodging_pref,
      input.notes || null,
      input.registration,
      input.transport,
      walkin,
      source,
      row,
      walkin ? "present" : "pending",
      input.requested_lodging || null,
    ],
  );
  const id = r.rows[0].id;
  if (input.imported_paid && input.imported_paid > 0)
    await c.query(
      "INSERT INTO payment_entries(attendee_id,component,method,amount,actor,reason) VALUES($1,'unallocated','unspecified',$2,$3,'Imported amount; allocation requires review')",
      [id, input.imported_paid, actor],
    );
  if (walkin)
    await c.query(
      "INSERT INTO attendance_events(attendee_id,state,actor) VALUES($1,'present',$2)",
      [id, actor],
    );
  await audit(c, actor, walkin ? "walkin" : "create", "attendee", id, batch);
  return id as string;
}
export async function prepareImport(
  buffer: Buffer,
  filename: string,
  batch: string,
  church: string,
  actor: string,
  group: string | null = null,
  revises: string | null = null,
  mapping?: WorkbookMapping,
) {
  const parsed = parseWorkbook(buffer, mapping),
    fp = fingerprint(buffer);
  const existing = (
    await pool.query(
      "SELECT id,name,church_id,gender,category,membership FROM attendees WHERE batch_id=$1 AND status='active'",
      [batch],
    )
  ).rows;
  const threshold = Number(
    (
      await pool.query(
        "SELECT duplicate_threshold FROM system_settings WHERE singleton",
      )
    ).rows[0]?.duplicate_threshold ?? 0.2,
  );
  const duplicates = findDuplicates(
    parsed.rows.map((r) => String(r.data.name)),
    existing,
    threshold,
    parsed.rows.map((r) => ({
      church_id: church,
      gender: String(r.data.gender),
      category: String(r.data.category),
      membership: String(r.data.membership),
    })),
  );
  const feeContext = (
    await pool.query(
      "SELECT category,membership,registration,transport FROM fee_rules WHERE batch_id=$1",
      [batch],
    )
  ).rows;
  const previous = revises
    ? (
        await pool.query(
          "SELECT r.data FROM import_rows r JOIN submissions s ON s.id=r.submission_id WHERE s.id=$1 AND s.batch_id=$2 AND s.church_id=$3 AND s.state='committed'",
          [revises, batch, church],
        )
      ).rows.map((r) => r.data)
    : [];
  const ai = await analyzeAnomalies(parsed.rows, {
    fees: feeContext,
    previous,
  });
  return transaction(async (c) => {
    await writableBatch(c, batch);
    await checkChurch(c, batch, church, group);
    if (
      revises &&
      !(
        await c.query(
          "SELECT 1 FROM submissions WHERE id=$1 AND batch_id=$2 AND church_id=$3 AND state='committed'",
          [revises, batch, church],
        )
      ).rowCount
    )
      throw new AppError(
        400,
        "Select a committed submission for this church and batch.",
      );
    if (
      (
        await c.query(
          "SELECT 1 FROM submissions WHERE batch_id=$1 AND church_id=$2 AND fingerprint=$3",
          [batch, church, fp],
        )
      ).rowCount
    )
      throw new AppError(
        409,
        "This exact workbook has already been submitted.",
      );
    const s = (
      await c.query(
        "INSERT INTO submissions(batch_id,church_id,filename,fingerprint,sheet,created_by,revises_id) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id",
        [
          batch,
          church,
          filename.slice(0, 180),
          fp,
          parsed.sheet,
          actor,
          revises,
        ],
      )
    ).rows[0].id;
    await c.query(
      "INSERT INTO analysis_runs(submission_id,provider,state,findings) VALUES($1,$2,$3,$4)",
      [s, ai.provider, ai.state, JSON.stringify(ai.findings)],
    );
    const fees = (
      await c.query(
        "SELECT category,membership,registration,transport FROM fee_rules WHERE batch_id=$1",
        [batch],
      )
    ).rows;
    const records = parsed.rows.map((r, i) => {
      const issues: Issue[] = [
        ...r.issues,
        ...duplicates[i],
        ...ai.findings
          .filter((f) => f.row === i)
          .map((f) => ({
            kind: "anomaly",
            severity: "warning" as const,
            message: f.explanation,
          })),
      ];
      const data: Record<string, unknown> = { ...r.data, cell_group_id: group };
      const fee = fees.find(
        (f) => f.category === data.category && f.membership === data.membership,
      );
      if (r.registrationMissing && fee)
        data.registration = Number(fee.registration);
      if (r.transportMissing && fee) data.transport = Number(fee.transport);
      if ((r.registrationMissing || r.transportMissing) && !fee)
        issues.push({
          kind: "fee",
          severity: "warning",
          message: "No matching fee schedule. Verify both charges.",
        });
      return {
        row_number: r.row,
        data,
        issues,
        decision: issues.length ? "pending" : "accept",
      };
    });
    await c.query(
      `INSERT INTO import_rows(submission_id,row_number,data,issues,decision)
   SELECT $1,x.row_number,x.data,x.issues,x.decision FROM jsonb_to_recordset($2::jsonb) AS x(row_number integer,data jsonb,issues jsonb,decision text)`,
      [s, JSON.stringify(records)],
    );
    if (revises) {
      const names = new Set(
        parsed.rows.map((r) => normalizedName(String(r.data.name))),
      );
      const previous = (
        await c.query(
          "SELECT a.id,a.name FROM submission_attendees sa JOIN attendees a ON a.id=sa.attendee_id WHERE sa.submission_id=$1 AND a.status='active'",
          [revises],
        )
      ).rows;
      for (const a of previous)
        if (!names.has(normalizedName(a.name)))
          await c.query(
            "INSERT INTO submission_missing(submission_id,attendee_id) VALUES($1,$2)",
            [s, a.id],
          );
    }
    await audit(c, actor, "upload", "submission", s, batch, {
      rows: parsed.rows.length,
      provider: ai.provider,
      revises,
    });
    return {
      id: s,
      rows: parsed.rows.length,
      provider: ai.provider,
      state: ai.state,
    };
  });
}
export async function reviewRow(
  id: string,
  decision: string,
  data: unknown,
  reason: string,
  linked: string | null,
  updateLinked: boolean,
  actor: string,
) {
  return transaction(async (c) => {
    const initial = requireValue(
      (
        await c.query(
          "SELECT s.batch_id FROM import_rows r JOIN submissions s ON s.id=r.submission_id WHERE r.id=$1",
          [id],
        )
      ).rows[0],
    );
    await writableBatch(c, initial.batch_id);
    const r = requireValue(
      (
        await c.query(
          "SELECT r.*,s.batch_id,s.church_id,s.state,s.revises_id FROM import_rows r JOIN submissions s ON s.id=r.submission_id WHERE r.id=$1 FOR UPDATE OF r,s",
          [id],
        )
      ).rows[0],
    );
    if (r.state !== "review")
      throw new AppError(409, "Submission has already been processed.");
    const input =
      decision === "skip" ? r.data : participantSchema.parse(data || r.data);
    if (decision === "link") {
      if (
        !linked ||
        !(
          await c.query(
            "SELECT 1 FROM attendees WHERE id=$1 AND batch_id=$2 AND church_id=$3 AND status='active'",
            [linked, r.batch_id, r.church_id],
          )
        ).rowCount
      )
        throw new AppError(
          400,
          "Select an active participant in this church and batch.",
        );
      if (r.revises_id)
        await c.query(
          "UPDATE submission_missing SET decision='retain',reason='Linked in revised submission',reviewed_by=$3 WHERE submission_id=$1 AND attendee_id=$2",
          [r.submission_id, linked, actor],
        );
    }
    await c.query(
      "UPDATE import_rows SET decision=$2,data=$3,linked_attendee_id=$4,update_linked=$5 WHERE id=$1",
      [
        id,
        decision,
        JSON.stringify(input),
        linked,
        updateLinked && !!r.revises_id,
      ],
    );
    await c.query(
      "INSERT INTO review_decisions(row_id,actor,decision,reason) VALUES($1,$2,$3,$4)",
      [id, actor, decision, reason],
    );
    await audit(c, actor, "review", "import_row", id, r.batch_id, {
      decision,
      reason,
    });
    return { ok: true };
  });
}
export async function reviewMissing(
  submission: string,
  attendee: string,
  decision: string,
  reason: string,
  actor: string,
) {
  return transaction(async (c) => {
    const s = requireValue(
      (await c.query("SELECT * FROM submissions WHERE id=$1", [submission]))
        .rows[0],
    );
    await writableBatch(c, s.batch_id);
    if (s.state !== "review")
      throw new AppError(409, "Submission has already been processed.");
    const r = await c.query(
      "UPDATE submission_missing SET decision=$3,reason=$4,reviewed_by=$5 WHERE submission_id=$1 AND attendee_id=$2",
      [submission, attendee, decision, reason, actor],
    );
    if (!r.rowCount) throw new AppError(404, "Removal candidate not found.");
    await audit(c, actor, "review_missing", "attendee", attendee, s.batch_id, {
      decision,
      reason,
      submission,
    });
    return { ok: true };
  });
}
export async function waiveAnalysis(id: string, reason: string, actor: string) {
  return transaction(async (c) => {
    const s = requireValue(
      (await c.query("SELECT * FROM submissions WHERE id=$1", [id])).rows[0],
    );
    await writableBatch(c, s.batch_id);
    if (s.state !== "review")
      throw new AppError(409, "Submission has been processed.");
    const r = await c.query(
      "UPDATE analysis_runs SET waived_at=now(),waived_by=$2,waiver_reason=$3 WHERE submission_id=$1 AND state=\u0027unavailable\u0027 AND waived_at IS NULL",
      [id, actor, reason],
    );
    if (!r.rowCount)
      throw new AppError(409, "No unavailable analysis to waive.");
    await audit(c, actor, "waive_ai", "submission", id, s.batch_id, { reason });
    return { ok: true };
  });
}
export async function retryAnalysis(id: string, actor: string) {
  const s = requireValue(
    (await pool.query("SELECT * FROM submissions WHERE id=$1", [id])).rows[0],
  );
  if (s.state !== "review")
    throw new AppError(409, "Submission has been processed.");
  const rows = (
    await pool.query(
      "SELECT id,data FROM import_rows WHERE submission_id=$1 ORDER BY row_number",
      [id],
    )
  ).rows;
  const fees = (
    await pool.query(
      "SELECT category,membership,registration,transport FROM fee_rules WHERE batch_id=$1",
      [s.batch_id],
    )
  ).rows;
  const result = await analyzeAnomalies(rows, { fees });
  return transaction(async (c) => {
    await writableBatch(c, s.batch_id);
    if (
      !(
        await c.query(
          "SELECT 1 FROM submissions WHERE id=$1 AND state=\u0027review\u0027 FOR UPDATE",
          [id],
        )
      ).rowCount
    )
      throw new AppError(409, "Submission has been processed.");
    await c.query(
      "INSERT INTO analysis_runs(submission_id,provider,state,findings) VALUES($1,$2,$3,$4)",
      [id, result.provider, result.state, JSON.stringify(result.findings)],
    );
    for (const f of result.findings) {
      const row = rows[f.row];
      if (!row) continue;
      await c.query(
        "UPDATE import_rows SET issues=issues||$2::jsonb,decision=\u0027pending\u0027 WHERE id=$1",
        [
          row.id,
          JSON.stringify([
            { kind: "anomaly", severity: "warning", message: f.explanation },
          ]),
        ],
      );
    }
    await audit(c, actor, "retry_ai", "submission", id, s.batch_id, {
      provider: result.provider,
      state: result.state,
    });
    return { state: result.state };
  });
}
export async function commitImport(id: string, actor: string) {
  return transaction(async (c) => {
    const initial = requireValue(
      (await c.query("SELECT batch_id FROM submissions WHERE id=$1", [id]))
        .rows[0],
    );
    await writableBatch(c, initial.batch_id);
    const s = requireValue(
      (await c.query("SELECT * FROM submissions WHERE id=$1 FOR UPDATE", [id]))
        .rows[0],
    );
    if (s.state !== "review")
      throw new AppError(409, "Submission is not awaiting review.");
    const ai = (
      await c.query(
        "SELECT state,waived_at FROM analysis_runs WHERE submission_id=$1 ORDER BY created_at DESC LIMIT 1",
        [id],
      )
    ).rows[0];
    if (ai?.state === "unavailable" && !ai.waived_at)
      throw new AppError(
        409,
        "Retry the unavailable AI review or record a waiver before committing.",
      );
    const rows = (
      await c.query(
        "SELECT * FROM import_rows WHERE submission_id=$1 ORDER BY row_number",
        [id],
      )
    ).rows;
    const missing = (
      await c.query("SELECT * FROM submission_missing WHERE submission_id=$1", [
        id,
      ])
    ).rows;
    if (
      rows.some((r) => r.decision === "pending") ||
      missing.some((r) => r.decision === "pending")
    )
      throw new AppError(
        409,
        "Resolve all pending rows and removal candidates before committing.",
      );
    let created = 0,
      linked = 0;
    for (const r of rows) {
      let attendee: string | undefined;
      if (r.decision === "accept") {
        attendee = await insertAttendee(
          c,
          s.batch_id,
          s.church_id,
          participantSchema.parse(r.data),
          false,
          id,
          r.row_number,
          actor,
        );
        created++;
      } else if (r.decision === "link") {
        attendee = r.linked_attendee_id;
        linked++;
        if (r.update_linked) {
          const v = participantSchema.parse(r.data);
          const a = requireValue(
            (
              await c.query(
                "SELECT * FROM attendees WHERE id=$1 AND batch_id=$2 AND church_id=$3 AND status='active' FOR UPDATE",
                [attendee, s.batch_id, s.church_id],
              )
            ).rows[0],
          );
          if (
            (a.gender !== v.gender || a.lodging_pref !== v.lodging_pref) &&
            (
              await c.query(
                "SELECT 1 FROM lodging_assignments WHERE attendee_id=$1 AND ended_at IS NULL",
                [attendee],
              )
            ).rowCount
          )
            throw new AppError(
              409,
              "Unassign lodging before changing gender or accommodation.",
            );
          await c.query(
            "UPDATE attendees SET name=$2,gender=$3,category=$4,membership=$5,lodging_pref=$6,notes=$7,registration=$8,transport=$9,requested_lodging=$10,version=version+1,updated_at=now() WHERE id=$1",
            [
              attendee,
              v.name,
              v.gender,
              v.category,
              v.membership,
              v.lodging_pref,
              v.notes || null,
              v.registration,
              v.transport,
              v.requested_lodging || null,
            ],
          );
          await audit(
            c,
            actor,
            "revision_update",
            "attendee",
            attendee || null,
            s.batch_id,
            { submission: id },
          );
        }
        await audit(
          c,
          actor,
          "link_submission",
          "attendee",
          attendee || null,
          s.batch_id,
          { submission: id, row: r.row_number },
        );
      }
      if (attendee)
        await c.query(
          "INSERT INTO submission_attendees(submission_id,attendee_id) VALUES($1,$2) ON CONFLICT DO NOTHING",
          [id, attendee],
        );
    }
    for (const m of missing)
      if (m.decision === "remove") {
        if (
          (
            await c.query(
              "SELECT 1 FROM submission_attendees WHERE submission_id=$1 AND attendee_id=$2",
              [id, m.attendee_id],
            )
          ).rowCount
        )
          continue;
        const changed = await c.query(
          "UPDATE attendees SET status='removed',version=version+1,updated_at=now() WHERE id=$1 AND batch_id=$2 AND status='active' RETURNING id",
          [m.attendee_id, s.batch_id],
        );
        if (changed.rowCount) {
          await c.query(
            "INSERT INTO removal_logs(attendee_id,actor,reason) VALUES($1,$2,$3)",
            [m.attendee_id, actor, m.reason],
          );
          await c.query(
            "UPDATE lodging_assignments SET ended_at=now() WHERE attendee_id=$1 AND ended_at IS NULL",
            [m.attendee_id],
          );
          await c.query(
            "UPDATE production_items SET stage='cancelled',updated_at=now() WHERE attendee_id=$1 AND stage NOT IN ('released','cancelled')",
            [m.attendee_id],
          );
          await audit(
            c,
            actor,
            "remove",
            "attendee",
            m.attendee_id,
            s.batch_id,
            { reason: m.reason, submission: id },
          );
        }
      }
    await c.query("UPDATE submissions SET state='committed' WHERE id=$1", [id]);
    await audit(c, actor, "commit", "submission", id, s.batch_id, {
      created,
      linked,
      skipped: rows.length - created - linked,
    });
    return { created, linked };
  });
}
