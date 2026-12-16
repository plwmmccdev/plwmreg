export {};
const origin = process.env.REG_HOSTED_ORIGIN,
  db = process.env.DATABASE_URL,
  secret = process.env.AUTH_SECRET;
const errors: string[] = [];
try {
  const u = new URL(origin || "");
  if (u.protocol !== "https:" || u.pathname !== "/" || u.username || u.password)
    errors.push("REG_HOSTED_ORIGIN must be an HTTPS origin.");
} catch {
  errors.push("REG_HOSTED_ORIGIN is required.");
}
try {
  const u = new URL(db || "");
  if (
    u.searchParams.has("sslmode") &&
    u.searchParams.get("sslmode") !== "verify-full"
  )
    errors.push("Hosted database must use verified TLS.");
  if (
    !["postgres:", "postgresql:"].includes(u.protocol) ||
    ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname)
  )
    errors.push("Use a dedicated hosted PostgreSQL database.");
} catch {
  errors.push("DATABASE_URL is required.");
}
if (origin && process.env.AUTH_URL !== origin)
  errors.push("AUTH_URL must match REG_HOSTED_ORIGIN.");
if (process.env.REG_LOCAL_TEST_ACCESS === "1")
  errors.push("Disable local test access.");
if (!secret || secret.length < 32)
  errors.push("Configure a strong AUTH_SECRET.");
if (
  process.env.REG_AI_MODE === "gemini" &&
  (!process.env.GEMINI_API_KEY || !process.env.GEMINI_MODEL)
)
  errors.push("Gemini mode needs a key and model.");
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log("Hosted configuration checks passed. No services were changed.");
