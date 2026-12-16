import { z } from "zod";
import { requireUser, sameOrigin, readJson, failure, json } from "@/lib/http";
import { bootstrap, listView } from "@/lib/views";
import { perform } from "@/lib/actions";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  try {
    const u = await requireUser(),
      q = new URL(req.url).searchParams;
    if (q.get("view") === "bootstrap") return json(await bootstrap(u.role));
    const view = q.get("view") || "";
    const batch =
      !q.get("batch") && ["setup", "users", "audit"].includes(view)
        ? ""
        : z.string().uuid().parse(q.get("batch"));
    const page = z.coerce
      .number()
      .int()
      .min(0)
      .max(100000)
      .parse(q.get("page") || 0);
    const extra = q.get("extra") || "";
    if (extra) z.string().uuid().parse(extra);
    return json(
      await listView(
        u.role,
        q.get("view") || "",
        batch,
        (q.get("search") || "").slice(0, 120),
        page,
        extra,
      ),
    );
  } catch (e) {
    return failure(e);
  }
}
export async function POST(req: Request) {
  try {
    sameOrigin(req);
    const u = await requireUser();
    return json(await perform(u.role, u.id, await readJson(req)));
  } catch (e) {
    return failure(e);
  }
}
