import { z } from "zod";
import { requireUser, failure, json } from "@/lib/http";
import { pool, AppError } from "@/lib/db";
export async function GET(req: Request) {
  try {
    const u = await requireUser();
    if (!["dev", "encoding", "receiving", "payment"].includes(u.role))
      throw new AppError(403, "Restricted fee schedule.");
    const batch = z
      .string()
      .uuid()
      .parse(new URL(req.url).searchParams.get("batch"));
    return json({
      rows: (
        await pool.query(
          "SELECT category,membership,registration,transport FROM fee_rules WHERE batch_id=$1",
          [batch],
        )
      ).rows,
    });
  } catch (e) {
    return failure(e);
  }
}
