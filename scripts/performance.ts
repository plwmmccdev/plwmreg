import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import { writeFile } from "node:fs/promises";
import { pool, transaction } from "../src/lib/db";
import { perform } from "../src/lib/actions";
import { reportRows } from "../src/lib/reports";
import { overview } from "../src/lib/views";
if (
  !/^postgresql:\/\/reg_app:[a-f0-9]+@127\.0\.0\.1:55432\/reg_testing$/.test(
    process.env.DATABASE_URL || "",
  )
)
  throw Error("Performance tests require reg_testing.");
const tag = randomUUID().slice(0, 8),
  created: string[] = [];
const result: Record<string, unknown> = {
  date: new Date().toISOString(),
  dataset: "3 batches × 3,000 synthetic attendees",
};
const timed = async <T>(fn: () => Promise<T>) => {
  const t = performance.now();
  const value = await fn();
  return { value, ms: Math.round(performance.now() - t) };
};
const percentile = (a: number[], p: number) =>
  [...a].sort((x, y) => x - y)[
    Math.min(a.length - 1, Math.ceil(a.length * p) - 1)
  ];
try {
  const fixture = await transaction(async (c) => {
    const retreat = (
      await c.query("INSERT INTO retreats(name) VALUES($1) RETURNING id", [
        "Performance " + tag,
      ])
    ).rows[0].id;
    const church = (
      await c.query("SELECT id FROM churches ORDER BY name LIMIT 1")
    ).rows[0].id;
    const actor = (
      await c.query("SELECT id FROM app_users WHERE role='receiving' LIMIT 1")
    ).rows[0].id;
    for (let n = 1; n <= 3; n++) {
      const batch = (
        await c.query(
          "INSERT INTO batches(retreat_id,year,number,start_date,end_date,capacity,status) VALUES($1,2099,$2,'2099-06-01','2099-06-03',3000,'live') RETURNING id",
          [retreat, n],
        )
      ).rows[0].id;
      created.push(batch);
      await c.query(
        "INSERT INTO batch_churches(batch_id,church_id,target) VALUES($1,$2,3000)",
        [batch, church],
      );
      await c.query(
        `INSERT INTO attendees(batch_id,church_id,name,gender,category,membership,lodging_pref,registration,transport)
    SELECT $1,$2,'Synthetic '||lpad(i::text,5,'0'),CASE WHEN i%2=0 THEN 'Male' ELSE 'Female' END,'Senior','Member','Lodging',300,200 FROM generate_series(1,3000) i`,
        [batch, church],
      );
    }
    return { actor };
  });
  const batch = created[0];
  const searches: number[] = [];
  for (let i = 0; i < 30; i++) {
    const r = await timed(() =>
      pool.query(
        "SELECT id,name FROM attendees WHERE batch_id=$1 AND name ILIKE '%'||$2||'%' LIMIT 50",
        [batch, String(100 + i)],
      ),
    );
    searches.push(r.ms);
  }
  result.search_p95_ms = percentile(searches, 0.95);
  result.dashboard_ms = (await timed(() => overview(batch))).ms;
  result.headcount_report_ms = (
    await timed(() => transaction((c) => reportRows(c, batch, "headcount")))
  ).ms;
  const ids = (
    await pool.query(
      "SELECT id FROM attendees WHERE batch_id=$1 ORDER BY name LIMIT 20",
      [batch],
    )
  ).rows.map((r) => r.id as string);
  const checks = await Promise.all(
    ids.map((id) =>
      timed(() =>
        perform("receiving", fixture.actor, {
          action: "attendance",
          batch,
          data: { id, state: "present" },
        }),
      ),
    ),
  );
  result.concurrent_checkin_p95_ms = percentile(
    checks.map((r) => r.ms),
    0.95,
  );
  result.concurrent_checkin_count = checks.length;
  await writeFile(".local/performance.json", JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
} finally {
  if (created.length)
    await pool.query(
      "UPDATE batches SET status='archived' WHERE id=ANY($1::uuid[])",
      [created],
    );
  await pool.end();
}
