import { z } from "zod";
import { requireUser, failure, json } from "@/lib/http";
import { AppError } from "@/lib/db";
import { closureChecks } from "@/lib/closure";
export async function GET(req: Request) {
  try {
    const user = await requireUser();
    if (!["dev", "overall"].includes(user.role))
      throw new AppError(403, "Restricted reconciliation.");
    const batch = z
      .string()
      .uuid()
      .parse(new URL(req.url).searchParams.get("batch"));
    return json(await closureChecks(batch));
  } catch (e) {
    return failure(e);
  }
}
