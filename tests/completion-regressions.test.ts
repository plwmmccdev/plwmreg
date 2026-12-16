import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { randomUUID } from "node:crypto";
import * as XLSX from "xlsx";
import { parseWorkbook, ruleAnomalies } from "../src/lib/importer";
import { pool } from "../src/lib/db";
import { perform } from "../src/lib/actions";
import { closureChecks } from "../src/lib/closure";
import { lodgingPlan } from "../src/lib/lodging-plan";
import { transaction } from "../src/lib/db";
import { reportRows } from "../src/lib/reports";
import { listView } from "../src/lib/views";
import { participantFiltersSchema } from "../src/lib/participant-filters";
let batch: string, church: string, actor: string;
beforeAll(async () => {
  if (
    (await pool.query("SELECT current_database() db")).rows[0].db !==
    "reg_testing"
  )
    throw Error("Isolated test database required");
  const r = (
    await pool.query(
      "SELECT b.retreat_id,c.id church,u.id actor FROM batches b CROSS JOIN churches c CROSS JOIN app_users u WHERE b.year=2026 AND b.number=1 AND c.name='Manila Central Church' AND u.role='overall' LIMIT 1",
    )
  ).rows[0];
  church = r.church;
  actor = r.actor;
  batch = (
    await pool.query(
      "INSERT INTO batches(retreat_id,year,number,start_date,end_date,capacity,status) VALUES($1,2100,$2,'2100-01-01','2100-01-03',100,'live') RETURNING id",
      [r.retreat_id, Math.floor(Math.random() * 1000000000) + 1],
    )
  ).rows[0].id;
  await pool.query(
    "INSERT INTO batch_churches(batch_id,church_id) VALUES($1,$2)",
    [batch, church],
  );
});
describe("completion regressions", () => {
  it("retains incomplete populated rows and skips empty template rows", () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.aoa_to_sheet([
        ["Full Name", "Gender", "Group", "Membership", "Amount Paid"],
        ["Example Person", "Male", "Senior", "Member", 0],
        ["", "Female", "Senior", "Member", 200],
        ["", "", "", "", ""],
      ]),
      "Registration list",
    );
    const rows = parseWorkbook(
      XLSX.write(wb, { type: "buffer", bookType: "xlsx" }),
    ).rows;
    expect(rows).toHaveLength(2);
    expect(rows[1].row).toBe(3);
    expect(rows[1].issues.some((i) => i.severity === "error")).toBe(true);
  });
  it("flags contextual anomalies without a live AI service", () => {
    const rows = Array.from({ length: 25 }, () => ({
      data: {
        gender: "Female",
        category: "Men's",
        membership: "Newcomer",
        registration: 500,
        transport: 0,
        imported_paid: 600,
      },
    }));
    const issues = ruleAnomalies(rows, {
      fees: [
        {
          category: "Men's",
          membership: "Newcomer",
          registration: 200,
          transport: 0,
        },
      ],
    });
    expect(new Set(issues.map((x) => x.category))).toEqual(
      new Set([
        "fee review",
        "category review",
        "payment review",
        "membership distribution",
        "category distribution",
      ]),
    );
  });
  it("makes payment retries idempotent and allocates imported amounts once", async () => {
    const r = await perform("receiving", actor, {
      action: "walkin",
      batch,
      data: {
        church,
        data: {
          name: "Test " + randomUUID(),
          gender: "Male",
          category: "Senior",
          membership: "Member",
          lodging_pref: "Stay Out",
          registration: 300,
          transport: 200,
          imported_paid: 100,
        },
      },
    });
    const id = String(r.id),
      op = randomUUID(),
      payload = {
        action: "payment",
        batch,
        data: {
          id,
          operationId: op,
          component: "transport",
          method: "cash",
          amount: 50,
        },
      };
    const first = await perform("payment", actor, payload),
      again = await perform("payment", actor, payload);
    expect(again.id).toBe(first.id);
    await expect(
      perform("payment", actor, {
        ...payload,
        data: { ...payload.data, amount: 51 },
      }),
    ).rejects.toMatchObject({ status: 409 });
    const source = (
      await pool.query(
        "SELECT id FROM payment_entries WHERE attendee_id=$1 AND component='unallocated'",
        [id],
      )
    ).rows[0].id;
    const allocate = {
      action: "allocatePayment",
      batch,
      data: {
        id: source,
        operationId: randomUUID(),
        component: "registration",
        method: "bank",
        reason: "Verified allocation",
      },
    };
    const allocated = await perform("payment", actor, allocate);
    expect((await perform("payment", actor, allocate)).id).toBe(allocated.id);
    expect(
      (
        await pool.query(
          "SELECT reversed_at FROM payment_entries WHERE id=$1",
          [source],
        )
      ).rows[0].reversed_at,
    ).toBeTruthy();
  });
  it("filters participants and reconciles report totals independently", async () => {
    const f = participantFiltersSchema.parse({
      gender: "Male",
      sort: "name",
      direction: "desc",
    });
    const rows = await listView("encoding", "master", batch, "", 0, "", f);
    if (!("rows" in rows) || !rows.rows)
      throw Error("Expected participant rows");
    expect(
      rows.rows.every((r: { gender: string }) => r.gender === "Male"),
    ).toBe(true);
    await transaction(async (c) => {
      const detail = await reportRows(c, batch, "billing");
      const totals = await reportRows(c, batch, "headcount");
      const count = Number(
        (
          await c.query(
            "SELECT count(*) n FROM attendees WHERE batch_id=$1 AND status='active' AND attendance='present'",
            [batch],
          )
        ).rows[0].n,
      );
      expect(detail).toHaveLength(count);
      expect(totals.reduce((n, r) => n + Number(r.confirmed), 0)).toBe(count);
      const expected = Number(
        (
          await c.query(
            "SELECT COALESCE(sum(registration+transport),0) n FROM attendees WHERE batch_id=$1 AND status='active' AND attendance='present'",
            [batch],
          )
        ).rows[0].n,
      );
      expect(detail.reduce((n, r) => n + Number(r.total_fee), 0)).toBe(
        expected,
      );
    });
  });
  it("plans compatible bulk lodging and rejects stale plans", async () => {
    await perform("dev", actor, {
      action: "setup",
      batch,
      data: {
        kind: "area",
        name: "Bulk room",
        type: "Lodging",
        gender: "Male",
        capacity: 2,
      },
    });
    for (let i = 0; i < 3; i++)
      await perform("receiving", actor, {
        action: "walkin",
        batch,
        data: {
          church,
          duplicateReason: "Distinct test participant",
          data: {
            name: "Bulk " + randomUUID(),
            gender: "Male",
            category: "Senior",
            membership: "Member",
            lodging_pref: "Lodging",
            registration: 0,
            transport: 0,
          },
        },
      });
    const plan = await lodgingPlan(batch);
    expect(plan.suggestions).toHaveLength(2);
    expect(plan.unresolved).toHaveLength(1);
    const items = plan.suggestions.map(({ id, area }) => ({ id, area }));
    await perform("lodging", actor, {
      action: "assignBulk",
      batch,
      data: { items },
    });
    await expect(
      perform("lodging", actor, {
        action: "assignBulk",
        batch,
        data: { items },
      }),
    ).rejects.toMatchObject({ status: 409 });
  });
  it("blocks closure with unresolved submissions or financial exceptions", async () => {
    const id = (
      await perform("receiving", actor, {
        action: "walkin",
        batch,
        data: {
          church,
          duplicateReason: "Distinct synthetic participant",
          data: {
            name: "Test " + randomUUID(),
            gender: "Female",
            category: "Senior",
            membership: "Member",
            lodging_pref: "Stay Out",
            registration: 200,
            transport: 0,
            imported_paid: 50,
          },
        },
      })
    ).id;
    expect((await closureChecks(batch)).blockers.unallocated).toBeGreaterThan(
      0,
    );
    await expect(
      perform("overall", actor, {
        action: "batchStatus",
        batch,
        data: { status: "closed", reason: "Test close", acknowledge: true },
      }),
    ).rejects.toMatchObject({ status: 409 });
    expect(id).toBeTruthy();
  });
});
afterAll(async () => {
  await pool.end();
});
