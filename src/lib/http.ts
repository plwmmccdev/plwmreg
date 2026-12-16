import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AppError } from "./db";
import { currentUser } from "@/auth";
import { createLogger, format, transports } from "winston";
const logger = createLogger({
  format: format.json(),
  transports: [new transports.Console()],
  level: "info",
});
export async function requireUser() {
  const u = await currentUser();
  if (!u) throw new AppError(401, "Sign in to continue.");
  return u;
}
export function sameOrigin(req: Request) {
  const origin = req.headers.get("origin"),
    host = req.headers.get("host");
  if (!origin || !host || req.headers.get("sec-fetch-site") === "cross-site")
    throw new AppError(403, "Request origin is not allowed.");
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    throw new AppError(403, "Invalid request origin.");
  }
  if (url.host !== host || !["http:", "https:"].includes(url.protocol))
    throw new AppError(403, "Request origin is not allowed.");
}
export async function readJson(req: Request) {
  if (!req.headers.get("content-type")?.includes("application/json"))
    throw new AppError(415, "JSON is required.");
  const size = Number(req.headers.get("content-length") || 0);
  if (size > 2000000) throw new AppError(413, "Request is too large.");
  const text = await req.text();
  if (text.length > 2000000) throw new AppError(413, "Request is too large.");
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new AppError(400, "Invalid JSON.");
  }
}
export function failure(e: unknown) {
  if (e instanceof AppError)
    return NextResponse.json({ error: e.message }, { status: e.status });
  if (e instanceof ZodError)
    return NextResponse.json(
      {
        error: e.issues
          .map((i) => i.path.join(".") + ": " + i.message)
          .join("; "),
      },
      { status: 400 },
    );
  const code = (e as { code?: string })?.code;
  if (code === "23505")
    return NextResponse.json(
      { error: "This record already exists." },
      { status: 409 },
    );
  if (code === "23503" || code === "23514" || code === "22P02")
    return NextResponse.json(
      { error: "The supplied record is invalid." },
      { status: 400 },
    );
  logger.error("Request failed", {
    code: code || "internal",
    type: e instanceof Error ? e.name : "unknown",
  });
  return NextResponse.json(
    {
      error:
        "The operation could not be completed. Check the local server log.",
    },
    { status: 500 },
  );
}
export const json = (v: unknown) =>
  NextResponse.json(v, { headers: { "Cache-Control": "no-store" } });
