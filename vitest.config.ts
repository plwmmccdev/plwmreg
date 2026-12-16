import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";
{
  process.loadEnvFile(".env.local");
  const url = process.env.DATABASE_URL || "";
  if (
    !/^postgresql:\/\/reg_app:[a-f0-9]+@127\.0\.0\.1:55432\/reg_development$/.test(
      url,
    )
  )
    throw Error("Expected dedicated local REG database.");
  process.env.DATABASE_URL = url.replace(/reg_development$/, "reg_testing");
}
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    include: ["tests/**/*.test.ts"],
    testTimeout: 30000,
    hookTimeout: 30000,
    environment: "node",
    fileParallelism: false,
  },
});
