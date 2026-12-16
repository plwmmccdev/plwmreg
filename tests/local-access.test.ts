import { afterEach, expect, it, vi } from "vitest";
import { localTestEnabled } from "../src/lib/local-test";

afterEach(() => {
  vi.unstubAllEnvs();
});

it("keeps role switching local even if a hosted flag is misconfigured", () => {
  vi.stubEnv("REG_LOCAL_TEST_ACCESS", "1");
  vi.stubEnv("DATABASE_URL", "postgresql://reg_app:abc@127.0.0.1:55432/reg_demo");
  vi.stubEnv("REG_HOSTED_ORIGIN", undefined);
  vi.stubEnv("VERCEL", undefined);
  expect(localTestEnabled()).toBe(true);
  vi.stubEnv("VERCEL", "1");
  expect(localTestEnabled()).toBe(false);
  vi.stubEnv("VERCEL", undefined);
  vi.stubEnv("REG_HOSTED_ORIGIN", "https://example.org");
  expect(localTestEnabled()).toBe(false);
});
