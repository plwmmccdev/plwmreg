import { pool, AppError, audit } from "./db";
import type { PoolClient } from "pg";
type Person = {
  id: string;
  name: string;
  gender: string;
  lodging_pref: string;
  church_id: string;
  cell_group_id: string | null;
};
type Area = {
  id: string;
  name: string;
  type: string;
  gender: string;
  capacity: number;
  assigned: number;
};
export async function lodgingPlan(batch: string) {
  const [people, areas, placements] = await Promise.all([
    pool.query(
      "SELECT a.id,a.name,a.gender,a.lodging_pref,a.church_id,a.cell_group_id FROM attendees a WHERE a.batch_id=$1 AND a.status='active' AND a.lodging_pref<>'Stay Out' AND NOT EXISTS(SELECT 1 FROM lodging_assignments l WHERE l.attendee_id=a.id AND l.ended_at IS NULL) ORDER BY a.church_id,a.cell_group_id,a.name,a.id LIMIT 4001",
      [batch],
    ),
    pool.query(
      "SELECT l.id,l.name,l.type,l.gender,l.capacity,count(x.id)::int assigned FROM lodging_areas l LEFT JOIN lodging_assignments x ON x.area_id=l.id AND x.ended_at IS NULL WHERE l.batch_id=$1 AND l.active GROUP BY l.id ORDER BY l.name",
      [batch],
    ),
    pool.query(
      "SELECT x.area_id,a.church_id,a.cell_group_id FROM lodging_assignments x JOIN attendees a ON a.id=x.attendee_id WHERE a.batch_id=$1 AND x.ended_at IS NULL",
      [batch],
    ),
  ]);
  if (people.rows.length > 4000)
    throw new AppError(
      409,
      "Split the batch into smaller groups before planning.",
    );
  const space: Area[] = areas.rows,
    affinity = new Map<string, number>();
  const key = (area: string, group: string) => area + "|" + group;
  const add = (area: string, church: string, group: string | null) => {
    for (const k of [church, group].filter(Boolean) as string[])
      affinity.set(key(area, k), (affinity.get(key(area, k)) || 0) + 1);
  };
  placements.rows.forEach((p) => add(p.area_id, p.church_id, p.cell_group_id));
  const suggestions: {
      id: string;
      name: string;
      area: string;
      areaName: string;
      reason: string;
    }[] = [],
    unresolved: { id: string; name: string }[] = [];
  for (const p of people.rows as Person[]) {
    const ranked = space
      .filter(
        (a) =>
          a.type === p.lodging_pref &&
          (a.gender === "Mixed" || a.gender === p.gender) &&
          a.assigned < a.capacity,
      )
      .map((a) => ({
        a,
        score:
          (affinity.get(key(a.id, p.cell_group_id || p.church_id)) || 0) *
            1000 +
          (affinity.get(key(a.id, p.church_id)) || 0) * 10 -
          (a.capacity - a.assigned),
      }))
      .sort((x, y) => y.score - x.score || x.a.name.localeCompare(y.a.name));
    if (!ranked.length) {
      unresolved.push({ id: p.id, name: p.name });
      continue;
    }
    const a = ranked[0].a;
    a.assigned++;
    add(a.id, p.church_id, p.cell_group_id);
    suggestions.push({
      id: p.id,
      name: p.name,
      area: a.id,
      areaName: a.name,
      reason:
        "Compatible type and gender; space available. Ranked by group proximity and remaining capacity.",
    });
  }
  return { suggestions, unresolved };
}
// Caller holds the batch lock. Recheck every constraint against current occupancy.
export async function confirmLodgingPlan(
  c: PoolClient,
  batch: string,
  items: { id: string; area: string }[],
  actor: string,
) {
  if (new Set(items.map((x) => x.id)).size !== items.length)
    throw new AppError(400, "Duplicate participants in plan.");
  const ids = items.map((x) => x.id),
    areaIds = [...new Set(items.map((x) => x.area))];
  const people = (
    await c.query(
      "SELECT * FROM attendees WHERE batch_id=$1 AND id=ANY($2::uuid[]) AND status='active' FOR UPDATE",
      [batch, ids],
    )
  ).rows;
  const areas = (
    await c.query(
      "SELECT * FROM lodging_areas WHERE batch_id=$1 AND id=ANY($2::uuid[]) AND active FOR UPDATE",
      [batch, areaIds],
    )
  ).rows;
  const occupied = (
    await c.query(
      "SELECT area_id,count(*)::int n FROM lodging_assignments WHERE area_id=ANY($1::uuid[]) AND ended_at IS NULL GROUP BY area_id",
      [areaIds],
    )
  ).rows;
  if (people.length !== ids.length || areas.length !== areaIds.length)
    throw new AppError(409, "Plan contains unavailable participants or areas.");
  if (
    (
      await c.query(
        "SELECT 1 FROM lodging_assignments WHERE attendee_id=ANY($1::uuid[]) AND ended_at IS NULL LIMIT 1",
        [ids],
      )
    ).rowCount
  )
    throw new AppError(
      409,
      "A participant has already been assigned. Refresh the plan.",
    );
  const counts = new Map<string, number>(occupied.map((r) => [r.area_id, r.n]));
  for (const x of items) {
    const p = people.find((p) => p.id === x.id)!,
      a = areas.find((a) => a.id === x.area)!;
    if (
      p.lodging_pref === "Stay Out" ||
      p.lodging_pref !== a.type ||
      (a.gender !== "Mixed" && a.gender !== p.gender)
    )
      throw new AppError(
        409,
        "A lodging constraint changed. Refresh the plan.",
      );
    const n = (counts.get(a.id) || 0) + 1;
    if (n > a.capacity)
      throw new AppError(409, "Area capacity changed. Refresh the plan.");
    counts.set(a.id, n);
  }
  await c.query(
    "INSERT INTO lodging_assignments(attendee_id,area_id,assigned_by) SELECT x.id,x.area,$2 FROM jsonb_to_recordset($1::jsonb) AS x(id uuid,area uuid)",
    [JSON.stringify(items), actor],
  );
  await audit(c, actor, "bulk_assign", "lodging_plan", null, batch, {
    count: items.length,
  });
  return { count: items.length };
}
