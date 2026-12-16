import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { scheduledReports } from "@/lib/scheduler";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  const secret = process.env.REG_CRON_SECRET,
    supplied = req.headers.get("authorization") || "";
  if (!process.env.REG_HOSTED_ORIGIN || !secret || secret.length < 32)
    return new NextResponse(null, { status: 404 });
  const expected = Buffer.from("Bearer " + secret),
    actual = Buffer.from(supplied);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected))
    return new NextResponse(null, { status: 401 });
  try {
    return NextResponse.json(
      { created: await scheduledReports() },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json(
      { error: "Scheduled report failed." },
      { status: 500 },
    );
  }
}
