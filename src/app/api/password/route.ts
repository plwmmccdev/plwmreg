import { z } from "zod";
import { compare, hash } from "bcryptjs";
import { requireUser, sameOrigin, readJson, failure, json } from "@/lib/http";
import { transaction, audit, AppError } from "@/lib/db";
export const runtime = "nodejs";
export async function POST(req: Request) {
  try {
    sameOrigin(req);
    const u = await requireUser();
    const d = z
      .object({
        current: z.string().min(1).max(200),
        next: z.string().min(12).max(200),
      })
      .parse(await readJson(req));
    await transaction(async (c) => {
      const row = (
        await c.query(
          "SELECT password_hash FROM app_users WHERE id=$1 FOR UPDATE",
          [u.id],
        )
      ).rows[0];
      if (!row || !(await compare(d.current, row.password_hash)))
        throw new AppError(400, "Current password is incorrect.");
      const pw = await hash(d.next, 12);
      await c.query(
        "UPDATE app_users SET password_hash=$2,session_version=session_version+1 WHERE id=$1",
        [u.id, pw],
      );
      await audit(c, u.id, "password_change", "user", u.id, null);
    });
    return json({ ok: true });
  } catch (e) {
    return failure(e);
  }
}
