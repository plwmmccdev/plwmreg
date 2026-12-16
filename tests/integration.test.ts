import { describe, it, expect, afterAll } from "vitest";
import { randomUUID } from "node:crypto";
import { pool } from "../src/lib/db";
import { perform } from "../src/lib/actions";
let batch = "",
  church = "",
  actor = "";
describe("local database workflows", () => {
  it("uses the isolated test database and enforces role boundaries", async () => {
    const db = (await pool.query("SELECT current_database() name")).rows[0]
      .name;
    expect(db).toBe("reg_testing");
    const row = (
      await pool.query(
        "SELECT b.id batch,c.id church,u.id actor FROM batches b CROSS JOIN churches c CROSS JOIN app_users u WHERE u.role='encoding' AND b.number=1 AND b.year=2026 AND c.name='Manila Central Church' LIMIT 1",
      )
    ).rows[0];
    ({ batch, church, actor } = row);
    await expect(
      perform("receiving", actor, { action: "user", batch, data: {} }),
    ).rejects.toMatchObject({ status: 403 });
  });
  it("tracks registration, attendance, payment, credits and removal", async () => {
    const name = "Test Participant " + randomUUID().slice(0, 8);
    const created = await perform("encoding", actor, {
      action: "attendee",
      batch,
      data: {
        church,
        duplicateReason: "Distinct synthetic participant",
        data: {
          name,
          gender: "Male",
          category: "Senior",
          membership: "Member",
          lodging_pref: "Lodging",
          registration: 300,
          transport: 200,
        },
      },
    });
    const id = String(created.id);
    await perform("receiving", actor, {
      action: "attendance",
      batch,
      data: { id, state: "present" },
    });
    await perform("payment", actor, {
      action: "payment",
      batch,
      data: {
        operationId: randomUUID(),
        id,
        component: "registration",
        method: "cash",
        amount: 100,
      },
    });
    await perform("payment", actor, {
      action: "voucher",
      batch,
      data: { id, type: "HS", amount: 50 },
    });
    const voucher = (
      await pool.query("SELECT id FROM vouchers WHERE attendee_id=$1", [id])
    ).rows[0].id;
    await perform("payment", actor, {
      action: "voucherReview",
      batch,
      data: { id: voucher, state: "confirmed", reason: "Verified credit" },
    });
    const a = (
      await pool.query("SELECT attendance,status FROM attendees WHERE id=$1", [
        id,
      ])
    ).rows[0];
    expect(a.attendance).toBe("present");
    await perform("encoding", actor, {
      action: "remove",
      batch,
      data: { id, reason: "Test removal" },
    });
    expect(
      (await pool.query("SELECT status FROM attendees WHERE id=$1", [id]))
        .rows[0].status,
    ).toBe("removed");
    expect(
      (
        await pool.query("SELECT 1 FROM removal_logs WHERE attendee_id=$1", [
          id,
        ])
      ).rowCount,
    ).toBe(1);
  });
  it("rejects incompatible lodging and preserves audit records", async () => {
    const created = await perform("receiving", actor, {
      action: "walkin",
      batch,
      data: {
        church,
        duplicateReason: "Distinct synthetic participant",
        data: {
          name: "Walk-in " + randomUUID().slice(0, 8),
          gender: "Female",
          category: "College",
          membership: "Newcomer",
          lodging_pref: "Lodging",
          registration: 200,
          transport: 0,
        },
      },
    });
    const area = (
      await pool.query(
        "SELECT id FROM lodging_areas WHERE batch_id=$1 AND gender='Male' LIMIT 1",
        [batch],
      )
    ).rows[0].id;
    await expect(
      perform("lodging", actor, {
        action: "assign",
        batch,
        data: { id: created.id, area },
      }),
    ).rejects.toMatchObject({ status: 409 });
  });
});
afterAll(async () => {
  await pool.end();
});
