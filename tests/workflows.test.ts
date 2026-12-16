import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { randomUUID } from "node:crypto";
import * as XLSX from "xlsx";
import { pool, transaction } from "../src/lib/db";
import { perform } from "../src/lib/actions";
import {
  prepareImport,
  reviewRow,
  reviewMissing,
  commitImport,
} from "../src/lib/import-service";
import { reportKinds, reportRows } from "../src/lib/reports";
import { reportFile } from "../src/lib/report-export";
let batch: string, church: string, actor: string;
beforeAll(async () => {
  const db = (await pool.query("SELECT current_database() db")).rows[0].db;
  if (db !== "reg_testing") throw Error("Tests require reg_testing.");
  const r = (
    await pool.query(
      "SELECT b.id batch,c.id church,u.id actor FROM batches b CROSS JOIN churches c CROSS JOIN app_users u WHERE b.number=1 AND b.year=2026 AND c.name='Manila Central Church' AND u.role='encoding' LIMIT 1",
    )
  ).rows[0];
  ({ batch, church, actor } = r);
});
function book(names: string[]) {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet([
      [
        "Full Name",
        "Gender",
        "Group",
        "Membership",
        "Registration Fee",
        "Transportation Fee",
        "Lodging",
      ],
      ...names.map((n) => [n, "Male", "Senior", "Member", 300, 200, "Lodging"]),
    ]),
    "Registration list",
  );
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}
describe("end-to-end local workflows", () => {
  it("reviews revisions and removes missing participants only on commit", async () => {
    const key = randomUUID(),
      names = ["A " + key, "B " + key];
    const first = await prepareImport(
      book(names),
      "first.xlsx",
      batch,
      church,
      actor,
    );
    const rows = (
      await pool.query(
        "SELECT * FROM import_rows WHERE submission_id=$1 ORDER BY row_number",
        [first.id],
      )
    ).rows;
    for (const r of rows)
      if (r.decision === "pending")
        await reviewRow(
          r.id,
          "accept",
          r.data,
          "Distinct test participant",
          null,
          false,
          actor,
        );
    await commitImport(first.id, actor);
    const original = (
      await pool.query(
        "SELECT a.* FROM submission_attendees s JOIN attendees a ON a.id=s.attendee_id WHERE s.submission_id=$1 ORDER BY a.name",
        [first.id],
      )
    ).rows;
    const second = await prepareImport(
      book([names[0]]),
      "revision.xlsx",
      batch,
      church,
      actor,
      null,
      first.id,
    );
    const revised = (
      await pool.query("SELECT * FROM import_rows WHERE submission_id=$1", [
        second.id,
      ])
    ).rows[0];
    await reviewRow(
      revised.id,
      "link",
      { ...revised.data, transport: 250 },
      "Verified revision",
      original[0].id,
      true,
      actor,
    );
    await expect(commitImport(second.id, actor)).rejects.toMatchObject({
      status: 409,
    });
    await reviewMissing(
      second.id,
      original[1].id,
      "remove",
      "Removed by coordinator",
      actor,
    );
    expect(
      (
        await pool.query("SELECT status FROM attendees WHERE id=$1", [
          original[1].id,
        ])
      ).rows[0].status,
    ).toBe("active");
    await commitImport(second.id, actor);
    const final = (
      await pool.query(
        "SELECT status,transport FROM attendees WHERE id=ANY($1::uuid[]) ORDER BY name",
        [[original[0].id, original[1].id]],
      )
    ).rows;
    expect(final[0].transport).toBe("250.00");
    expect(final[1].status).toBe("removed");
  });
  it("protects the final lodging space and tracks a full production bundle", async () => {
    const tag = randomUUID().slice(0, 8);
    await perform("dev", actor, {
      action: "setup",
      batch,
      data: {
        kind: "area",
        name: "Test room " + tag,
        type: "Lodging",
        gender: "Male",
        capacity: 1,
      },
    });
    const area = (
      await pool.query(
        "SELECT id FROM lodging_areas WHERE batch_id=$1 AND name=$2",
        [batch, "Test room " + tag],
      )
    ).rows[0].id;
    const people: string[] = [];
    for (let i = 0; i < 2; i++) {
      const r = await perform("receiving", actor, {
        action: "walkin",
        batch,
        data: {
          church,
          duplicateReason: "Distinct synthetic participant",
          data: {
            name: "Space " + tag + " " + i,
            gender: "Male",
            category: "Senior",
            membership: "Member",
            lodging_pref: "Lodging",
            registration: 300,
            transport: 0,
          },
        },
      });
      people.push(String(r.id));
    }
    const results = await Promise.allSettled(
      people.map((id) =>
        perform("lodging", actor, {
          action: "assign",
          batch,
          data: { id, area },
        }),
      ),
    );
    expect(results.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    const winner = people[results.findIndex((x) => x.status === "fulfilled")];
    const job = await perform("encoding", actor, {
      action: "exportProduction",
      batch,
      data: { ids: [winner] },
    });
    const item = (
      await pool.query(
        "SELECT id,export_data FROM production_items WHERE job_id=$1",
        [job.job],
      )
    ).rows[0];
    expect(item.export_data.area).toBe("Test room " + tag);
    for (const [role, stage] of [
      ["printing", "printed"],
      ["prep", "prepared"],
      ["distribution", "released"],
    ] as const)
      await perform(role, actor, {
        action: "productionStage",
        batch,
        data: { ids: [item.id], stage },
      });
    await expect(
      perform("distribution", actor, {
        action: "productionStage",
        batch,
        data: { ids: [item.id], stage: "released" },
      }),
    ).rejects.toMatchObject({ status: 409 });
    const reprint = await perform("printing", actor, {
      action: "reprint",
      batch,
      data: { id: winner, reason: "Damaged test bundle" },
    });
    await perform("printing", actor, {
      action: "productionStage",
      batch,
      data: { all: true, stage: "printed", reason: "Confirmed test print run" },
    });
    expect(
      (
        await pool.query("SELECT stage FROM production_items WHERE job_id=$1", [
          reprint.job,
        ])
      ).rows[0].stage,
    ).toBe("printed");
  });
  it("generates every report and opens the resulting spreadsheets", async () => {
    await transaction(async (c) => {
      for (const kind of reportKinds) {
        const rows = await reportRows(c, batch, kind);
        const wb = XLSX.read(reportFile(rows, kind), { type: "buffer" });
        expect(wb.SheetNames).toContain(kind);
      }
    });
  });
});
afterAll(async () => {
  await pool.end();
});
