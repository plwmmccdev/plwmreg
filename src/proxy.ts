import { NextResponse, type NextRequest } from "next/server";
export function permittedHost(host: string, configuredOrigin?: string) {
  try {
    if (configuredOrigin) {
      const origin = new URL(configuredOrigin);
      return (
        origin.protocol === "https:" &&
        host.toLowerCase() === origin.host.toLowerCase()
      );
    }
    const parsed = new URL("http://" + host);
    return (
      ["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname) &&
      parsed.host === host.toLowerCase()
    );
  } catch {
    return false;
  }
}
export function proxy(req: NextRequest) {
  if (
    !permittedHost(req.headers.get("host") || "", process.env.REG_HOSTED_ORIGIN)
  )
    return new NextResponse("Access denied.", { status: 403 });
  return NextResponse.next();
}
export const config = { matcher: ["/((?!_next/static|_next/image).*)"] };
