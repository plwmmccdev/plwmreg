import { Pool } from "pg";
import { hash } from "bcryptjs";
import { roles, roleNames, categories } from "../src/lib/domain";
const url = process.env.DATABASE_URL;
if (
  !url ||
  !/^postgresql:\/\/reg_app:[a-f0-9]+@127\.0\.0\.1:55432\/reg_(development|testing|demo|uat)$/.test(
    url,
  )
)
  throw Error("Dedicated local REG database required");
const password = process.env.REG_SEED_PASSWORD;
if (!password || password.length < 24)
  throw Error("Local seed password required");
const pool = new Pool({ connectionString: url });
const c = await pool.connect();
try {
  await c.query("BEGIN");
  await c.query("SELECT pg_advisory_xact_lock(7236542)");
  if ((await c.query("SELECT 1 FROM app_users LIMIT 1")).rowCount) {
    console.log("Seed skipped: database already contains accounts.");
  } else {
    const pw = await hash(password, 12);
    const users: Record<string, string> = {};
    for (const role of roles) {
      const r = await c.query(
        "INSERT INTO app_users(name,email,password_hash,role) VALUES($1,$2,$3,$4) RETURNING id",
        [roleNames[role], role + "@reg.test", pw, role],
      );
      users[role] = r.rows[0].id;
    }
    const retreat = (
      await c.query(
        "INSERT INTO retreats(name) VALUES('MCC Bible Retreat') RETURNING id",
      )
    ).rows[0].id;
    const church = (
      await c.query(
        "INSERT INTO churches(name) VALUES('Manila Central Church'),('Grace Fellowship Church'),('Living Word Church') RETURNING id",
      )
    ).rows.map((r) => r.id);
    const district = (
      await c.query(
        "INSERT INTO districts(church_id,name) VALUES($1,'District 1') RETURNING id",
        [church[0]],
      )
    ).rows[0].id;
    const groups = (
      await c.query(
        "INSERT INTO cell_groups(district_id,name) VALUES($1,'CG11 – UPS 5'),($1,'CG12 – Sucat') RETURNING id",
        [district],
      )
    ).rows.map((r) => r.id);
    for (let b = 1; b <= 3; b++) {
      const batch = (
        await c.query(
          "INSERT INTO batches(retreat_id,year,number,start_date,end_date,capacity,status) VALUES($1,2026,$2,$3,$4,3000,$5) RETURNING id",
          [
            retreat,
            b,
            "2026-06-" + String(10 + b * 3).padStart(2, "0"),
            "2026-06-" + String(12 + b * 3).padStart(2, "0"),
            b === 1 ? "live" : "open",
          ],
        )
      ).rows[0].id;
      for (const ch of church)
        await c.query(
          "INSERT INTO batch_churches(batch_id,church_id,target) VALUES($1,$2,100)",
          [batch, ch],
        );
      for (const cat of categories)
        for (const membership of ["Member", "Newcomer"])
          await c.query(
            "INSERT INTO fee_rules(batch_id,category,membership,registration,transport) VALUES($1,$2,$3,$4,0)",
            [
              batch,
              cat,
              membership,
              membership === "Newcomer" ? 200 : cat === "Minister" ? 550 : 300,
            ],
          );
      const areas = (
        await c.query(
          "INSERT INTO lodging_areas(batch_id,name,type,gender,capacity) VALUES($1,'Building A · Room 101','Lodging','Male',60),($1,'Building A · Room 102','Lodging','Female',60),($1,'Outdoor Tent Area','Tent','Mixed',80) RETURNING id",
          [batch],
        )
      ).rows.map((r) => r.id);
      const first = [
        "Alex",
        "Jamie",
        "Sam",
        "Taylor",
        "Morgan",
        "Casey",
        "Jordan",
        "Avery",
        "Robin",
        "Drew",
        "Cameron",
        "Reese",
      ];
      const last = [
        "Reyes",
        "Santos",
        "Cruz",
        "Ramos",
        "Garcia",
        "Torres",
        "Flores",
        "Mendoza",
        "Rivera",
        "Bautista",
      ];
      for (let i = 0; i < (b === 1 ? 96 : 24); i++) {
        const gender = i % 2 ? "Female" : "Male",
          membership = i % 5 ? "Member" : "Newcomer";
        const name =
          first[i % first.length] +
          " " +
          last[Math.floor(i / first.length) % last.length];
        const id = (
          await c.query(
            "INSERT INTO attendees(batch_id,church_id,cell_group_id,name,gender,category,membership,lodging_pref,registration,transport,attendance) VALUES($1,$2,$3,$4,$5,$6,$7,'Lodging',$8,200,$9) RETURNING id",
            [
              batch,
              church[i % 3],
              i % 3 === 0 ? groups[i % 2] : null,
              name,
              gender,
              categories[i % categories.length],
              membership,
              membership === "Newcomer" ? 200 : 300,
              b === 1 && i < 42 ? "present" : "pending",
            ],
          )
        ).rows[0].id;
        if (i < 58)
          await c.query(
            "INSERT INTO lodging_assignments(attendee_id,area_id,assigned_by) VALUES($1,$2,$3)",
            [id, areas[i % 2], users.lodging],
          );
        if (i < 35)
          await c.query(
            "INSERT INTO payment_entries(attendee_id,component,method,amount,actor) VALUES($1,'registration','cash',$2,$3)",
            [id, membership === "Newcomer" ? 200 : 300, users.payment],
          );
      }
    }
    await c.query(
      "INSERT INTO audit_logs(actor,action,entity,details) VALUES($1,'seed','environment','{\"data\":\"synthetic\"}')",
      [users.dev],
    );
    console.log("Created synthetic REG accounts and retreat data.");
  }
  await c.query("COMMIT");
} catch (e) {
  await c.query("ROLLBACK");
  throw e;
} finally {
  c.release();
  await pool.end();
}
