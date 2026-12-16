import { z } from "zod";
import { hash } from "bcryptjs";
import { transaction, audit, AppError, requireValue } from "./db";
import { authorize } from "./permissions";
import { roles } from "./domain";
import { participantSchema, findDuplicates } from "./importer";
import {
  writableBatch,
  checkChurch,
  insertAttendee,
  reviewRow,
  reviewMissing,
  waiveAnalysis,
  retryAnalysis,
  commitImport,
} from "./import-service";
import type { PoolClient } from "pg";
import { closureChecks, validateClosure } from "./closure";
import { reportRows } from "./reports";
import { confirmLodgingPlan } from "./lodging-plan";
const id = z.string().uuid(),
  reason = z.string().trim().min(3).max(500);
const amount = z.coerce
  .number()
  .finite()
  .positive()
  .max(1000000)
  .refine(
    (n) =>
      Math.round(n * 100) === Math.round(n * 100) &&
      Math.abs(n * 100 - Math.round(n * 100)) < 0.00001,
    "Use at most two decimals",
  );
const base = z.object({ action: z.string(), batch: id.nullable().optional() });
const attendee = z.object({
  id: id.optional(),
  version: z.number().int().positive().optional(),
  church: id,
  data: participantSchema,
  reason: reason.optional(),
  duplicateReason: reason.optional(),
});
const schemas: Record<string, z.ZodType> = {
  attendee: attendee,
  override: attendee,
  walkin: attendee.omit({ id: true, version: true }),
  remove: z.object({ id, reason }),
  restore: z.object({ id, reason }),
  review: z.object({
    id,
    decision: z.enum(["accept", "skip", "link"]),
    data: participantSchema.optional(),
    reason,
    linked: id.nullable().optional(),
    updateLinked: z.boolean().optional(),
  }),
  reviewMissing: z.object({
    submission: id,
    id,
    decision: z.enum(["retain", "remove"]),
    reason,
  }),
  waiveAI: z.object({ id, reason }),
  retryAI: z.object({ id }),
  commit: z.object({ id }),
  attendance: z.object({
    id,
    state: z.enum(["pending", "present", "absent"]),
    reason: reason.optional(),
  }),
  payment: z.object({
    operationId: id,
    id,
    component: z.enum(["registration", "transport", "unallocated"]),
    method: z.enum(["cash", "bank", "unspecified"]),
    amount,
    reason: reason.optional(),
  }),
  allocatePayment: z.object({
    operationId: id,
    id,
    component: z.enum(["registration", "transport"]),
    method: z.enum(["cash", "bank", "unspecified"]),
    reason,
  }),
  reversePayment: z.object({ id, reason }),
  voucher: z.object({
    id,
    type: z.enum(["HS", "YAG", "Other"]),
    amount,
    reason: reason.optional(),
  }),
  voucherReview: z.object({
    id,
    state: z.enum(["confirmed", "rejected"]),
    reason,
  }),
  assign: z.object({ id, area: id.nullable(), reason: reason.optional() }),
  assignBulk: z.object({
    items: z
      .array(z.object({ id, area: id }))
      .min(1)
      .max(4000),
  }),
  exportProduction: z
    .object({
      ids: z.array(id).min(1).max(4000).optional(),
      all: z.boolean().optional(),
      church: id.optional(),
      district: id.optional(),
      group: id.optional(),
    })
    .refine(
      (d) => !!d.ids?.length || d.all === true,
      "Select participants or export all eligible.",
    ),
  reprint: z.object({ id, reason }),
  productionIssue: z.object({
    id,
    kind: z.enum(["damaged", "incomplete"]),
    reason,
  }),
  productionStage: z
    .object({
      ids: z.array(id).min(1).max(4000).optional(),
      all: z.boolean().optional(),
      reason: reason.optional(),
      stage: z.enum(["printed", "prepared", "released"]),
    })
    .refine(
      (d) => !!d.ids?.length || (d.all && !!d.reason),
      "Select items or confirm a batch with a reason.",
    ),
  user: z.object({
    name: z.string().trim().min(2).max(100),
    email: z.string().email().max(254),
    role: z.enum(roles),
    password: z.string().min(12).max(200),
  }),
  userUpdate: z.object({
    id,
    role: z.enum(roles),
    active: z.boolean(),
    password: z.string().min(12).max(200).optional(),
  }),
  setup: z.discriminatedUnion("kind", [
    z.object({
      kind: z.literal("areaUpdate"),
      id,
      name: z.string().trim().min(1).max(100),
      type: z.enum(["Lodging", "Tent"]),
      gender: z.enum(["Male", "Female", "Mixed"]),
      capacity: z.coerce.number().int().positive(),
      active: z.boolean(),
    }),
    z.object({
      kind: z.literal("churchUpdate"),
      id,
      name: z.string().trim().min(2).max(150),
    }),
    z.object({
      kind: z.literal("batchUpdate"),
      id,
      start: z.string().date(),
      end: z.string().date(),
      capacity: z.coerce.number().int().positive().max(100000),
    }),
    z.object({
      kind: z.literal("groupUpdate"),
      id,
      name: z.string().trim().min(1).max(100),
    }),
    z.object({
      kind: z.literal("districtUpdate"),
      id,
      name: z.string().trim().min(1).max(100),
    }),
    z.object({
      kind: z.literal("settings"),
      organization: z.string().trim().min(2).max(120),
      threshold: z.coerce.number().min(0.05).max(0.6),
      refresh: z.coerce.number().int().min(4).max(60),
    }),
    z.object({
      kind: z.literal("retreat"),
      name: z.string().trim().min(2).max(120),
    }),
    z.object({
      kind: z.literal("batch"),
      retreat: id,
      year: z.coerce.number().int().min(2000).max(2100),
      number: z.coerce.number().int().positive(),
      start: z.string().date(),
      end: z.string().date(),
      capacity: z.coerce.number().int().positive().max(100000),
    }),
    z.object({
      kind: z.literal("church"),
      name: z.string().trim().min(2).max(150),
    }),
    z.object({
      kind: z.literal("participation"),
      church: id,
      target: z.coerce.number().int().min(0),
    }),
    z.object({
      kind: z.literal("district"),
      church: id,
      name: z.string().trim().min(1).max(100),
    }),
    z.object({
      kind: z.literal("group"),
      district: id,
      name: z.string().trim().min(1).max(100),
    }),
    z.object({
      kind: z.literal("area"),
      name: z.string().trim().min(1).max(100),
      type: z.enum(["Lodging", "Tent"]),
      gender: z.enum(["Male", "Female", "Mixed"]),
      capacity: z.coerce.number().int().positive(),
    }),
    z.object({
      kind: z.literal("fee"),
      category: z.string().min(1).max(80),
      membership: z.enum(["Member", "Newcomer"]),
      registration: z.coerce.number().min(0).max(1000000),
      transport: z.coerce.number().min(0).max(1000000),
    }),
  ]),
  batchStatus: z.object({
    acknowledge: z.boolean().optional(),
    status: z.enum([
      "draft",
      "open",
      "preparation",
      "live",
      "reconciliation",
      "closed",
      "archived",
    ]),
    reason,
  }),
  snapshot: z.object({
    kind: z.enum([
      "headcount",
      "billing",
      "lodging",
      "payments",
      "production",
      "master",
    ]),
  }),
};
async function freezeExport(c: PoolClient, job: string) {
  await c.query(
    `UPDATE production_items p SET export_data=jsonb_build_object(\u0027name\u0027,a.name,\u0027church\u0027,c.name,\u0027membership\u0027,a.membership,\u0027area\u0027,COALESCE((SELECT l.name FROM lodging_assignments x JOIN lodging_areas l ON l.id=x.area_id WHERE x.attendee_id=a.id AND x.ended_at IS NULL),a.lodging_pref)) FROM attendees a JOIN churches c ON c.id=a.church_id WHERE p.attendee_id=a.id AND p.job_id=$1`,
    [job],
  );
}
async function attendeeLock(c: PoolClient, att: string, batch: string) {
  return requireValue(
    (
      await c.query(
        "SELECT * FROM attendees WHERE id=$1 AND batch_id=$2 FOR UPDATE",
        [att, batch],
      )
    ).rows[0],
    "Participant not found in this batch.",
  );
}
function active(a: { status: string }) {
  if (a.status !== "active")
    throw new AppError(409, "This registration has been removed.");
}
export async function perform(
  role: (typeof roles)[number],
  actor: string,
  body: unknown,
): Promise<Record<string, unknown>> {
  const envelope = base.parse(body);
  const { action } = envelope;
  const batch = envelope.batch || "";
  authorize(role, action);
  if (!batch && !["setup", "user", "userUpdate"].includes(action))
    throw new AppError(400, "Select a batch first.");
  const schema = schemas[action];
  if (!schema) throw new AppError(400, "Unknown action.");
  // Each branch validates its own input before the transaction.
  const raw = (body as { data?: unknown }).data;
  if (action === "review") {
    const d = schemas.review.parse(raw) as {
      id: string;
      decision: string;
      data?: unknown;
      reason: string;
      linked?: string | null;
      updateLinked?: boolean;
    };
    return reviewRow(
      d.id,
      d.decision,
      d.data,
      d.reason,
      d.linked || null,
      !!d.updateLinked,
      actor,
    );
  }
  if (action === "reviewMissing") {
    const d = schemas.reviewMissing.parse(raw) as {
      submission: string;
      id: string;
      decision: string;
      reason: string;
    };
    return reviewMissing(d.submission, d.id, d.decision, d.reason, actor);
  }
  if (action === "waiveAI") {
    const d = schemas.waiveAI.parse(raw) as { id: string; reason: string };
    return waiveAnalysis(d.id, d.reason, actor);
  }
  if (action === "retryAI") {
    const d = schemas.retryAI.parse(raw) as { id: string };
    return retryAnalysis(d.id, actor);
  }
  if (action === "commit") {
    const d = schemas.commit.parse(raw) as { id: string };
    return commitImport(d.id, actor);
  }
  return transaction(async (c) => {
    if (
      !["user", "userUpdate", "setup", "batchStatus", "snapshot"].includes(
        action,
      )
    )
      await writableBatch(c, batch);
    const result: Record<string, unknown> = { ok: true };
    switch (action) {
      case "attendee":
      case "override":
      case "walkin": {
        const d = attendee.parse(raw);
        await checkChurch(c, batch, d.church, d.data.cell_group_id);
        if (action === "override" && (!d.id || !d.reason))
          throw new AppError(
            400,
            "A participant and reason are required for an override.",
          );
        if (d.id && (action === "attendee" || action === "override")) {
          const a = await attendeeLock(c, d.id, batch);
          active(a);
          if (a.version !== d.version)
            throw new AppError(
              409,
              "This participant changed. Refresh and try again.",
            );
          if (
            (a.gender !== d.data.gender ||
              a.lodging_pref !== d.data.lodging_pref) &&
            (
              await c.query(
                "SELECT 1 FROM lodging_assignments WHERE attendee_id=$1 AND ended_at IS NULL",
                [d.id],
              )
            ).rowCount
          )
            throw new AppError(
              409,
              "Unassign lodging before changing gender or accommodation.",
            );
          if (
            (Number(a.registration) !== d.data.registration ||
              Number(a.transport) !== d.data.transport) &&
            !d.reason
          )
            throw new AppError(
              400,
              "A reason is required to change assessed fees.",
            );
          await c.query(
            "UPDATE attendees SET church_id=$2,cell_group_id=$3,name=$4,gender=$5,category=$6,membership=$7,lodging_pref=$8,notes=$9,registration=$10,transport=$11,requested_lodging=$12,version=version+1,updated_at=now() WHERE id=$1",
            [
              d.id,
              d.church,
              d.data.cell_group_id || null,
              d.data.name,
              d.data.gender,
              d.data.category,
              d.data.membership,
              d.data.lodging_pref,
              d.data.notes || null,
              d.data.registration,
              d.data.transport,
              d.data.requested_lodging || null,
            ],
          );
          await audit(
            c,
            actor,
            action === "override" ? "override" : "edit",
            "attendee",
            d.id,
            batch,
            {
              reason: d.reason,
              before: {
                name: a.name,
                gender: a.gender,
                category: a.category,
                membership: a.membership,
                church_id: a.church_id,
                cell_group_id: a.cell_group_id,
                lodging_pref: a.lodging_pref,
                registration: a.registration,
                transport: a.transport,
              },
              after: {
                name: d.data.name,
                gender: d.data.gender,
                category: d.data.category,
                membership: d.data.membership,
                church_id: d.church,
                cell_group_id: d.data.cell_group_id,
                lodging_pref: d.data.lodging_pref,
                registration: d.data.registration,
                transport: d.data.transport,
              },
              notesChanged: (a.notes || null) !== (d.data.notes || null),
            },
          );
        } else {
          const existing = (
            await c.query(
              "SELECT id,name,church_id,gender,category,membership FROM attendees WHERE batch_id=$1 AND status=\u0027active\u0027",
              [batch],
            )
          ).rows;
          const threshold = Number(
            (
              await c.query(
                "SELECT duplicate_threshold FROM system_settings WHERE singleton",
              )
            ).rows[0]?.duplicate_threshold ?? 0.2,
          );
          const matches = findDuplicates([d.data.name], existing, threshold, [
            {
              church_id: d.church,
              gender: d.data.gender,
              category: d.data.category,
              membership: d.data.membership,
            },
          ])[0];
          if (matches.length && !d.duplicateReason)
            throw new AppError(
              409,
              "Possible duplicate found. Enter a reason to register a distinct participant, or search the Masterfile first.",
            );
          result.id = await insertAttendee(
            c,
            batch,
            d.church,
            d.data,
            action === "walkin",
            null,
            null,
            actor,
          );
          if (matches.length)
            await audit(
              c,
              actor,
              "duplicate_override",
              "attendee",
              String(result.id),
              batch,
              {
                reason: d.duplicateReason,
                candidates: matches.map((m) => m.candidate),
              },
            );
        }
        break;
      }
      case "remove":
      case "restore": {
        const d = schemas[action].parse(raw) as { id: string; reason: string };
        const a = await attendeeLock(c, d.id, batch);
        if (action === "remove") {
          active(a);
          await c.query(
            "UPDATE attendees SET status='removed',version=version+1,updated_at=now() WHERE id=$1",
            [d.id],
          );
          await c.query(
            "INSERT INTO removal_logs(attendee_id,actor,reason) VALUES($1,$2,$3)",
            [d.id, actor, d.reason],
          );
          await c.query(
            "UPDATE lodging_assignments SET ended_at=now() WHERE attendee_id=$1 AND ended_at IS NULL",
            [d.id],
          );
          await c.query(
            "UPDATE production_items SET stage='cancelled',updated_at=now() WHERE attendee_id=$1 AND stage NOT IN ('released','cancelled')",
            [d.id],
          );
        } else {
          if (a.status !== "removed")
            throw new AppError(409, "Registration is already active.");
          const cap = (
            await c.query(
              "SELECT b.capacity,count(a.id) FILTER(WHERE a.status='active')::int used FROM batches b LEFT JOIN attendees a ON a.batch_id=b.id WHERE b.id=$1 GROUP BY b.id",
              [batch],
            )
          ).rows[0];
          if (cap.used >= cap.capacity)
            throw new AppError(409, "Batch capacity reached.");
          await c.query(
            "UPDATE attendees SET status='active',version=version+1,updated_at=now() WHERE id=$1",
            [d.id],
          );
        }
        await audit(c, actor, action, "attendee", d.id, batch, {
          reason: d.reason,
        });
        break;
      }
      case "attendance": {
        const d = schemas.attendance.parse(raw) as {
          id: string;
          state: string;
          reason?: string;
        };
        const a = await attendeeLock(c, d.id, batch);
        active(a);
        if (a.attendance !== d.state) {
          if (a.attendance !== "pending" && !d.reason)
            throw new AppError(
              400,
              "A reason is required to correct attendance.",
            );
          await c.query(
            "UPDATE attendees SET attendance=$2,version=version+1,updated_at=now() WHERE id=$1",
            [d.id, d.state],
          );
          await c.query(
            "INSERT INTO attendance_events(attendee_id,state,actor,reason) VALUES($1,$2,$3,$4)",
            [d.id, d.state, actor, d.reason || null],
          );
          await audit(c, actor, "attendance", "attendee", d.id, batch, {
            state: d.state,
            reason: d.reason,
          });
        }
        break;
      }
      case "payment":
      case "allocatePayment": {
        const d = schemas[action].parse(raw) as {
          operationId: string;
          id: string;
          component: string;
          method: string;
          amount?: number;
          reason?: string;
        };
        const existing = (
          await c.query(
            "SELECT p.*,a.batch_id FROM payment_entries p JOIN attendees a ON a.id=p.attendee_id WHERE operation_id=$1",
            [d.operationId],
          )
        ).rows[0];
        if (existing) {
          const same =
            existing.batch_id === batch &&
            existing.component === d.component &&
            existing.method === d.method &&
            (existing.reason || null) === (d.reason || null) &&
            (action === "payment"
              ? existing.attendee_id === d.id &&
                Number(existing.amount) === d.amount &&
                !existing.source_entry_id
              : existing.source_entry_id === d.id);
          if (!same)
            throw new AppError(
              409,
              "This operation identifier was already used for different payment data.",
            );
          result.id = existing.id;
          result.replayed = true;
          break;
        }
        let attendeeId = d.id,
          amountValue = d.amount,
          source: string | null = null;
        if (action === "allocatePayment") {
          const p = requireValue(
            (
              await c.query(
                "SELECT p.*,a.batch_id FROM payment_entries p JOIN attendees a ON a.id=p.attendee_id WHERE p.id=$1 AND a.batch_id=$2 FOR UPDATE OF p",
                [d.id, batch],
              )
            ).rows[0],
          );
          if (p.component !== "unallocated" || p.reversed_at)
            throw new AppError(
              409,
              "Only an active unallocated payment can be allocated.",
            );
          attendeeId = p.attendee_id;
          amountValue = Number(p.amount);
          source = p.id;
        }
        active(await attendeeLock(c, attendeeId, batch));
        if (source)
          await c.query(
            "UPDATE payment_entries SET reversed_at=now(),reversal_reason=$2 WHERE id=$1",
            [source, d.reason],
          );
        const p = (
          await c.query(
            "INSERT INTO payment_entries(attendee_id,component,method,amount,actor,reason,operation_id,source_entry_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id",
            [
              attendeeId,
              d.component,
              d.method,
              amountValue,
              actor,
              d.reason || null,
              d.operationId,
              source,
            ],
          )
        ).rows[0];
        await audit(c, actor, action, "payment_entry", p.id, batch, {
          attendee: attendeeId,
          component: d.component,
          amount: amountValue,
          method: d.method,
          source,
        });
        result.id = p.id;
        break;
      }
      case "reversePayment": {
        const d = schemas.reversePayment.parse(raw) as {
          id: string;
          reason: string;
        };
        const p = requireValue(
          (
            await c.query(
              "SELECT p.* FROM payment_entries p JOIN attendees a ON a.id=p.attendee_id WHERE p.id=$1 AND a.batch_id=$2 FOR UPDATE OF p",
              [d.id, batch],
            )
          ).rows[0],
        );
        if (p.reversed_at) throw new AppError(409, "Payment already reversed.");
        await c.query(
          "UPDATE payment_entries SET reversed_at=now(),reversal_reason=$2 WHERE id=$1",
          [d.id, d.reason],
        );
        await audit(c, actor, "reverse", "payment_entry", d.id, batch, {
          reason: d.reason,
        });
        break;
      }
      case "voucher": {
        const d = schemas.voucher.parse(raw) as {
          id: string;
          type: string;
          amount: number;
          reason?: string;
        };
        active(await attendeeLock(c, d.id, batch));
        const v = (
          await c.query(
            "INSERT INTO vouchers(attendee_id,type,amount,actor,reason) VALUES($1,$2,$3,$4,$5) RETURNING id",
            [d.id, d.type, d.amount, actor, d.reason || null],
          )
        ).rows[0];
        await audit(c, actor, "voucher", "voucher", v.id, batch, {
          attendee: d.id,
          type: d.type,
          amount: d.amount,
        });
        break;
      }
      case "voucherReview": {
        const d = schemas.voucherReview.parse(raw) as {
          id: string;
          state: string;
          reason: string;
        };
        const v = requireValue(
          (
            await c.query(
              "SELECT v.* FROM vouchers v JOIN attendees a ON a.id=v.attendee_id WHERE v.id=$1 AND a.batch_id=$2 FOR UPDATE OF v,a",
              [d.id, batch],
            )
          ).rows[0],
        );
        if (v.state !== "pending")
          throw new AppError(409, "Voucher has already been reviewed.");
        if (d.state === "confirmed") {
          const r = (
            await c.query(
              `SELECT a.registration,COALESCE((SELECT sum(amount) FROM payment_entries WHERE attendee_id=a.id AND component='registration' AND reversed_at IS NULL),0) paid,
     COALESCE((SELECT sum(amount) FROM vouchers WHERE attendee_id=a.id AND state='confirmed'),0) credit FROM attendees a WHERE a.id=$1`,
              [v.attendee_id],
            )
          ).rows[0];
          if (
            Math.round(
              (Number(r.paid) + Number(r.credit) + Number(v.amount)) * 100,
            ) > Math.round(Number(r.registration) * 100)
          )
            throw new AppError(
              409,
              "Credit exceeds the remaining registration fee. Reconcile payments first.",
            );
        }
        await c.query(
          "UPDATE vouchers SET state=$2,reviewed_by=$3,reason=$4 WHERE id=$1",
          [d.id, d.state, actor, d.reason],
        );
        await audit(c, actor, "voucher_review", "voucher", d.id, batch, {
          state: d.state,
          reason: d.reason,
        });
        break;
      }
      case "assignBulk": {
        const d = schemas.assignBulk.parse(raw) as {
          items: { id: string; area: string }[];
        };
        Object.assign(
          result,
          await confirmLodgingPlan(c, batch, d.items, actor),
        );
        break;
      }
      case "assign": {
        const d = schemas.assign.parse(raw) as {
          id: string;
          area: string | null;
          reason?: string;
        };
        const a = await attendeeLock(c, d.id, batch);
        active(a);
        if (d.area) {
          const l = requireValue(
            (
              await c.query(
                "SELECT * FROM lodging_areas WHERE id=$1 AND batch_id=$2 AND active FOR UPDATE",
                [d.area, batch],
              )
            ).rows[0],
            "Area unavailable.",
          );
          if (
            a.lodging_pref === "Stay Out" ||
            a.lodging_pref !== l.type ||
            (l.gender !== "Mixed" && l.gender !== a.gender)
          )
            throw new AppError(
              409,
              "Area does not match the participant's accommodation or gender.",
            );
          const count = (
            await c.query(
              "SELECT count(*)::int n FROM lodging_assignments WHERE area_id=$1 AND ended_at IS NULL AND attendee_id<>$2",
              [d.area, d.id],
            )
          ).rows[0].n;
          if (count >= l.capacity) throw new AppError(409, "Area is full.");
        }
        const old = (
          await c.query(
            "SELECT area_id FROM lodging_assignments WHERE attendee_id=$1 AND ended_at IS NULL",
            [d.id],
          )
        ).rows[0];
        if (old && !d.reason)
          throw new AppError(
            400,
            "A reason is required for an assignment change.",
          );
        await c.query(
          "UPDATE lodging_assignments SET ended_at=now() WHERE attendee_id=$1 AND ended_at IS NULL",
          [d.id],
        );
        if (d.area)
          await c.query(
            "INSERT INTO lodging_assignments(attendee_id,area_id,assigned_by) VALUES($1,$2,$3)",
            [d.id, d.area, actor],
          );
        await audit(c, actor, "assign", "attendee", d.id, batch, {
          from: old?.area_id || null,
          to: d.area,
          reason: d.reason,
        });
        break;
      }
      case "exportProduction": {
        const d = schemas.exportProduction.parse(raw) as {
          ids?: string[];
          all?: boolean;
          church?: string;
          district?: string;
          group?: string;
        };
        const selected = d.ids ? [...new Set(d.ids)] : null;
        const valid = (
          await c.query(
            `SELECT a.id FROM attendees a LEFT JOIN lodging_assignments l ON l.attendee_id=a.id AND l.ended_at IS NULL
     LEFT JOIN cell_groups g ON g.id=a.cell_group_id
     WHERE ($1::uuid[] IS NULL OR a.id=ANY($1)) AND a.batch_id=$2 AND a.status='active'
     AND ($3::uuid IS NULL OR a.church_id=$3) AND ($4::uuid IS NULL OR g.district_id=$4) AND ($5::uuid IS NULL OR a.cell_group_id=$5)
     AND (a.lodging_pref='Stay Out' OR l.id IS NOT NULL)
     AND NOT EXISTS(SELECT 1 FROM production_items p WHERE p.attendee_id=a.id AND NOT p.reprint AND p.stage<>'cancelled')
     ORDER BY a.id LIMIT 4001`,
            [
              selected,
              batch,
              d.church || null,
              d.district || null,
              d.group || null,
            ],
          )
        ).rows;
        const ids: string[] = valid.map((r) => r.id);
        if (
          !ids.length ||
          ids.length > 4000 ||
          (selected && ids.length !== selected.length)
        )
          throw new AppError(
            409,
            "No eligible participants, too many records, or some selected participants already have a job or lack lodging.",
          );
        const job = (
          await c.query(
            "INSERT INTO production_jobs(batch_id,actor) VALUES($1,$2) RETURNING id",
            [batch, actor],
          )
        ).rows[0].id;
        await c.query(
          "INSERT INTO production_items(job_id,attendee_id,updated_by) SELECT $1,unnest($2::uuid[]),$3",
          [job, ids, actor],
        );
        await freezeExport(c, job);
        await audit(c, actor, "export", "production_job", job, batch, {
          count: ids.length,
        });
        result.job = job;
        break;
      }
      case "reprint": {
        const d = schemas.reprint.parse(raw) as { id: string; reason: string };
        active(await attendeeLock(c, d.id, batch));
        if (
          !(
            await c.query(
              "SELECT 1 FROM production_items WHERE attendee_id=$1 AND stage IN (\u0027printed\u0027,\u0027prepared\u0027,\u0027released\u0027)",
              [d.id],
            )
          ).rowCount
        )
          throw new AppError(
            409,
            "A reprint requires a previously printed item.",
          );
        const job = (
          await c.query(
            "INSERT INTO production_jobs(batch_id,actor) VALUES($1,$2) RETURNING id",
            [batch, actor],
          )
        ).rows[0].id;
        await c.query(
          "INSERT INTO production_items(job_id,attendee_id,reprint,reason,updated_by) VALUES($1,$2,true,$3,$4)",
          [job, d.id, d.reason, actor],
        );
        await freezeExport(c, job);
        await audit(c, actor, "reprint", "production_job", job, batch, {
          attendee: d.id,
          reason: d.reason,
        });
        result.job = job;
        break;
      }
      case "productionIssue": {
        const d = schemas.productionIssue.parse(raw) as {
          id: string;
          kind: string;
          reason: string;
        };
        const item = requireValue(
          (
            await c.query(
              "SELECT p.*,a.batch_id FROM production_items p JOIN attendees a ON a.id=p.attendee_id WHERE p.id=$1 AND a.batch_id=$2 FOR UPDATE OF p",
              [d.id, batch],
            )
          ).rows[0],
        );
        const allowed: Record<string, string> = {
          printing: "exported",
          prep: "printed",
          distribution: "prepared",
        };
        if (item.stage !== allowed[role])
          throw new AppError(409, "This bundle is not at your station.");
        await c.query(
          "UPDATE production_items SET stage='cancelled',updated_by=$2,updated_at=now(),reason=$3 WHERE id=$1",
          [d.id, actor, d.reason],
        );
        await c.query(
          "INSERT INTO production_events(item_id,stage,actor,reason) VALUES($1,'cancelled',$2,$3)",
          [d.id, actor, d.kind + ": " + d.reason],
        );
        await audit(
          c,
          actor,
          "production_issue",
          "production_item",
          d.id,
          batch,
          { kind: d.kind, reason: d.reason },
        );
        break;
      }
      case "productionStage": {
        const d = schemas.productionStage.parse(raw) as {
          ids?: string[];
          all?: boolean;
          reason?: string;
          stage: string;
        };
        const required: Record<string, string> = {
          printing: "printed",
          prep: "prepared",
          distribution: "released",
        };
        const previous: Record<string, string> = {
          printed: "exported",
          prepared: "printed",
          released: "prepared",
        };
        if (required[role] !== d.stage)
          throw new AppError(403, "This stage belongs to another team.");
        if (d.all) {
          d.ids = (
            await c.query(
              `SELECT p.id FROM production_items p JOIN attendees a ON a.id=p.attendee_id WHERE a.batch_id=$1 AND a.status=\u0027active\u0027 AND p.stage=$2 AND ($3::boolean=false OR a.attendance=\u0027present\u0027) LIMIT 4001`,
              [batch, previous[d.stage], d.stage === "released"],
            )
          ).rows.map((r) => r.id);
        }
        if (!d.ids?.length || d.ids.length > 4000)
          throw new AppError(409, "No eligible items or too many items.");
        const items = (
          await c.query(
            `SELECT p.*,a.attendance,a.status FROM production_items p JOIN attendees a ON a.id=p.attendee_id
     WHERE p.id=ANY($1::uuid[]) AND a.batch_id=$2 FOR UPDATE OF p,a`,
            [d.ids, batch],
          )
        ).rows;
        if (
          items.length !== new Set(d.ids).size ||
          items.some(
            (p) =>
              p.stage !== previous[d.stage] ||
              p.status !== "active" ||
              (d.stage === "released" && p.attendance !== "present"),
          )
        )
          throw new AppError(
            409,
            "Items must be at the previous stage; release also requires confirmed attendance.",
          );
        await c.query(
          "UPDATE production_items SET stage=$2,updated_by=$3,updated_at=now() WHERE id=ANY($1::uuid[])",
          [d.ids, d.stage, actor],
        );
        await c.query(
          "INSERT INTO production_events(item_id,stage,actor,reason) SELECT unnest($1::uuid[]),$2,$3,$4",
          [d.ids, d.stage, actor, d.reason || null],
        );
        await audit(c, actor, d.stage, "production", "batch", batch, {
          count: items.length,
          reason: d.reason,
        });
        break;
      }
      case "user": {
        const d = schemas.user.parse(raw) as {
          name: string;
          email: string;
          role: string;
          password: string;
        };
        const pw = await hash(d.password, 12);
        const u = (
          await c.query(
            "INSERT INTO app_users(name,email,role,password_hash) VALUES($1,$2,$3,$4) RETURNING id",
            [d.name, d.email.toLowerCase(), d.role, pw],
          )
        ).rows[0];
        await audit(c, actor, "create", "user", u.id, null, { role: d.role });
        result.id = u.id;
        break;
      }
      case "userUpdate": {
        const d = schemas.userUpdate.parse(raw) as {
          id: string;
          role: string;
          active: boolean;
          password?: string;
        };
        if (d.id === actor && (!d.active || d.role !== "dev"))
          throw new AppError(
            400,
            "You cannot deactivate or demote your own account.",
          );
        const pw = d.password ? await hash(d.password, 12) : null;
        const r = await c.query(
          "UPDATE app_users SET role=$2,active=$3,password_hash=COALESCE($4,password_hash),session_version=session_version+1 WHERE id=$1",
          [d.id, d.role, d.active, pw],
        );
        if (!r.rowCount) throw new AppError(404, "Account not found.");
        await audit(c, actor, "update", "user", d.id, null, {
          role: d.role,
          active: d.active,
        });
        break;
      }
      case "setup": {
        const d = schemas.setup.parse(raw) as Record<string, any>;
        if (!batch && ["participation", "area", "fee"].includes(d.kind))
          throw new AppError(400, "Create and select a batch first.");
        switch (d.kind) {
          case "areaUpdate": {
            if (!batch) throw new AppError(400, "Select a batch first.");
            await writableBatch(c, batch);
            const area = requireValue(
              (
                await c.query(
                  "SELECT * FROM lodging_areas WHERE id=$1 AND batch_id=$2 FOR UPDATE",
                  [d.id, batch],
                )
              ).rows[0],
            );
            const occupants = (
              await c.query(
                "SELECT a.gender,a.lodging_pref FROM lodging_assignments x JOIN attendees a ON a.id=x.attendee_id WHERE x.area_id=$1 AND x.ended_at IS NULL",
                [d.id],
              )
            ).rows;
            if (
              occupants.length > d.capacity ||
              (!d.active && occupants.length > 0) ||
              occupants.some(
                (o) =>
                  o.lodging_pref !== d.type ||
                  (d.gender !== "Mixed" && o.gender !== d.gender),
              )
            )
              throw new AppError(
                409,
                "Existing assignments conflict with these area settings. Transfer occupants first.",
              );
            await c.query(
              "UPDATE lodging_areas SET name=$2,type=$3,gender=$4,capacity=$5,active=$6 WHERE id=$1",
              [area.id, d.name, d.type, d.gender, d.capacity, d.active],
            );
            break;
          }
          case "churchUpdate":
            await c.query("UPDATE churches SET name=$2 WHERE id=$1", [
              d.id,
              d.name,
            ]);
            break;
          case "batchUpdate": {
            const b = requireValue(
              (
                await c.query("SELECT * FROM batches WHERE id=$1 FOR UPDATE", [
                  d.id,
                ])
              ).rows[0],
            );
            if (["closed", "archived"].includes(b.status))
              throw new AppError(409, "Reopen the batch before editing.");
            const n = (
              await c.query(
                "SELECT count(*)::int n FROM attendees WHERE batch_id=$1 AND status='active'",
                [d.id],
              )
            ).rows[0].n;
            if (n > d.capacity)
              throw new AppError(
                409,
                "Capacity is below the active registration count.",
              );
            await c.query(
              "UPDATE batches SET start_date=$2,end_date=$3,capacity=$4 WHERE id=$1",
              [d.id, d.start, d.end, d.capacity],
            );
            break;
          }
          case "groupUpdate":
            await c.query("UPDATE cell_groups SET name=$2 WHERE id=$1", [
              d.id,
              d.name,
            ]);
            break;
          case "districtUpdate":
            await c.query("UPDATE districts SET name=$2 WHERE id=$1", [
              d.id,
              d.name,
            ]);
            break;
          case "settings":
            await c.query(
              "UPDATE system_settings SET organization_name=$1,duplicate_threshold=$2,refresh_seconds=$3,updated_at=now() WHERE singleton",
              [d.organization, d.threshold, d.refresh],
            );
            break;
          case "retreat":
            await c.query("INSERT INTO retreats(name) VALUES($1)", [d.name]);
            break;
          case "batch":
            await c.query(
              "INSERT INTO batches(retreat_id,year,number,start_date,end_date,capacity) VALUES($1,$2,$3,$4,$5,$6)",
              [d.retreat, d.year, d.number, d.start, d.end, d.capacity],
            );
            break;
          case "church":
            await c.query("INSERT INTO churches(name) VALUES($1)", [d.name]);
            break;
          case "participation":
            await c.query(
              "INSERT INTO batch_churches(batch_id,church_id,target) VALUES($1,$2,$3) ON CONFLICT(batch_id,church_id) DO UPDATE SET target=excluded.target",
              [batch, d.church, d.target],
            );
            break;
          case "district":
            await c.query(
              "INSERT INTO districts(church_id,name) VALUES($1,$2)",
              [d.church, d.name],
            );
            break;
          case "group":
            await c.query(
              "INSERT INTO cell_groups(district_id,name) VALUES($1,$2)",
              [d.district, d.name],
            );
            break;
          case "area":
            await writableBatch(c, batch);
            await c.query(
              "INSERT INTO lodging_areas(batch_id,name,type,gender,capacity) VALUES($1,$2,$3,$4,$5)",
              [batch, d.name, d.type, d.gender, d.capacity],
            );
            break;
          case "fee":
            await writableBatch(c, batch);
            await c.query(
              "INSERT INTO fee_rules(batch_id,category,membership,registration,transport) VALUES($1,$2,$3,$4,$5) ON CONFLICT(batch_id,category,membership) DO UPDATE SET registration=excluded.registration,transport=excluded.transport",
              [batch, d.category, d.membership, d.registration, d.transport],
            );
            break;
        }
        await audit(c, actor, "configure", d.kind, null, batch || null);
        break;
      }
      case "batchStatus": {
        const d = schemas.batchStatus.parse(raw) as {
          status: string;
          reason: string;
          acknowledge?: boolean;
        };
        const b = requireValue(
          (
            await c.query("SELECT * FROM batches WHERE id=$1 FOR UPDATE", [
              batch,
            ])
          ).rows[0],
        );
        if (["closed", "archived"].includes(b.status) && role !== "dev")
          throw new AppError(403, "A Dev Admin must reopen a closed batch.");
        if (
          d.status === "archived" &&
          b.status !== "closed" &&
          b.status !== "archived"
        )
          throw new AppError(
            409,
            "Close and reconcile the batch before archiving.",
          );
        if (d.status === "closed" && b.status !== "closed") {
          const checks = await closureChecks(batch, c);
          validateClosure(checks, !!d.acknowledge);
          for (const kind of ["headcount", "billing"] as const) {
            const data = await reportRows(c, batch, kind);
            await c.query(
              "INSERT INTO report_snapshots(batch_id,kind,data,actor) VALUES($1,$2,$3,$4)",
              [batch, kind, JSON.stringify(data), actor],
            );
          }
          await audit(
            c,
            actor,
            "closure_reconciliation",
            "batch",
            batch,
            batch,
            { checks, acknowledged: !!d.acknowledge, reason: d.reason },
          );
        }
        await c.query("UPDATE batches SET status=$2 WHERE id=$1", [
          batch,
          d.status,
        ]);
        await audit(c, actor, "batch_status", "batch", batch, batch, {
          from: b.status,
          to: d.status,
          reason: d.reason,
        });
        break;
      }
      case "snapshot":
        throw new AppError(
          400,
          "Use the report export to generate a report snapshot.",
        );
    }
    return result;
  });
}
