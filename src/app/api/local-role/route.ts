import { z } from "zod";
import { NextResponse } from "next/server";
import { roles } from "@/lib/domain";
import { localRoleCookie, localTestEnabled } from "@/lib/local-test";
import { pool, AppError } from "@/lib/db";
import { sameOrigin, readJson, failure } from "@/lib/http";
export const runtime = "nodejs";
export async function POST(req: Request) {
  try {
    if (!localTestEnabled())
      throw new AppError(404, "Local test access is disabled.");
    sameOrigin(req);
    const { role } = z
      .object({ role: z.enum(roles) })
      .parse(await readJson(req));
    if (
      !(
        await pool.query(
          "SELECT 1 FROM app_users WHERE role=$1 AND active LIMIT 1",
          [role],
        )
      ).rowCount
    )
      throw new AppError(
        409,
        "No active local account is available for this role.",
      );
    const response = NextResponse.json(
      { ok: true },
      { headers: { "Cache-Control": "no-store" } },
    );
    response.cookies.set(localRoleCookie, role, {
      httpOnly: true,
      sameSite: "strict",
      path: "/",
      maxAge: 8 * 60 * 60,
    });
    return response;
  } catch (e) {
    return failure(e);
  }
}
