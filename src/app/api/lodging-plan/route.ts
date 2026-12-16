import { z } from "zod";
import { requireUser, failure, json } from "@/lib/http";
import { AppError } from "@/lib/db";
import { lodgingPlan } from "@/lib/lodging-plan";
export async function GET(req: Request) {
  try {
    const u = await requireUser();
    if (u.role !== "lodging")
      throw new AppError(403, "Restricted lodging plan.");
    const batch = z
      .string()
      .uuid()
      .parse(new URL(req.url).searchParams.get("batch"));
    return json(await lodgingPlan(batch));
  } catch (e) {
    return failure(e);
  }
}
