import { z } from "zod";
import { categories } from "./domain";
export const participantFiltersSchema = z.object({
  church: z.string().uuid().optional(),
  district: z.string().uuid().optional(),
  group: z.string().uuid().optional(),
  gender: z.enum(["Male", "Female"]).optional(),
  membership: z.enum(["Member", "Newcomer"]).optional(),
  category: z.enum(categories).optional(),
  attendance: z.enum(["pending", "present", "absent"]).optional(),
  status: z.enum(["active", "removed"]).optional(),
  lodging: z.enum(["assigned", "unassigned", "Stay Out"]).optional(),
  production: z
    .enum(["exported", "printed", "prepared", "released", "none"])
    .optional(),
  payment: z.enum(["Paid", "Partial", "Unpaid", "No fee due"]).optional(),
  sort: z
    .enum(["name", "church", "category", "membership", "attendance", "created"])
    .default("name"),
  direction: z.enum(["asc", "desc"]).default("asc"),
});
export type ParticipantFilters = z.infer<typeof participantFiltersSchema>;
export function participantConditions(f: ParticipantFilters, args: unknown[]) {
  const conditions: string[] = [];
  const bind = (v: unknown) => {
    args.push(v);
    return "$" + args.length;
  };
  if (f.church) conditions.push("a.church_id=" + bind(f.church));
  if (f.district) conditions.push("g.district_id=" + bind(f.district));
  if (f.group) conditions.push("a.cell_group_id=" + bind(f.group));
  for (const key of [
    "gender",
    "membership",
    "category",
    "attendance",
    "status",
  ] as const)
    if (f[key]) conditions.push("a." + key + "=" + bind(f[key]));
  if (f.lodging) {
    if (f.lodging === "Stay Out") conditions.push("a.lodging_pref='Stay Out'");
    else
      conditions.push(
        (f.lodging === "unassigned" ? "NOT " : "") +
          "EXISTS(SELECT 1 FROM lodging_assignments lf WHERE lf.attendee_id=a.id AND lf.ended_at IS NULL) AND a.lodging_pref<>'Stay Out'",
      );
  }
  if (f.production) {
    const stage =
      "(SELECT pf.stage FROM production_items pf WHERE pf.attendee_id=a.id AND pf.stage<>'cancelled' ORDER BY pf.updated_at DESC LIMIT 1)";
    conditions.push(
      f.production === "none"
        ? stage + " IS NULL"
        : stage + "=" + bind(f.production),
    );
  }
  if (f.payment) {
    const paid =
      "COALESCE((SELECT sum(amount) FROM payment_entries WHERE attendee_id=a.id AND component='registration' AND reversed_at IS NULL),0)+COALESCE((SELECT sum(amount) FROM vouchers WHERE attendee_id=a.id AND state='confirmed'),0)";
    const trans =
      "COALESCE((SELECT sum(amount) FROM payment_entries WHERE attendee_id=a.id AND component='transport' AND reversed_at IS NULL),0)";
    const status =
      "CASE WHEN a.registration+a.transport=0 THEN 'No fee due' WHEN (" +
      paid +
      ")>=a.registration AND (" +
      trans +
      ")>=a.transport THEN 'Paid' WHEN (" +
      paid +
      ")+(" +
      trans +
      ")>0 THEN 'Partial' ELSE 'Unpaid' END";
    conditions.push("(" + status + ")=" + bind(f.payment));
  }
  const sorts = {
    name: "a.name",
    church: "c.name",
    category: "a.category",
    membership: "a.membership",
    attendance: "a.attendance",
    created: "a.created_at",
  };
  return {
    where: conditions.map((c) => " AND (" + c + ")").join(""),
    order: sorts[f.sort] + " " + f.direction.toUpperCase() + ",a.id",
  };
}
