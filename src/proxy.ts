import { NextResponse, type NextRequest } from "next/server";
export function proxy(req: NextRequest) {
  const host = req.headers.get("host") || "";
  let hostname = "";
  try {
    hostname = new URL("http://" + host).hostname;
  } catch {}
  if (!["localhost", "127.0.0.1", "[::1]"].includes(hostname))
    return new NextResponse("Local access only.", { status: 403 });
  return NextResponse.next();
}
export const config = { matcher: ["/((?!_next/static|_next/image).*)"] };
