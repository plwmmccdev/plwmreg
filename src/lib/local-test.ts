import { roles, type Role } from "./domain";
export const localRoleCookie = "reg-local-test-role";
export function localTestEnabled() {
  return (
    !process.env.VERCEL &&
    !process.env.REG_HOSTED_ORIGIN &&
    process.env.REG_LOCAL_TEST_ACCESS === "1" &&
    /^postgresql:\/\/reg_app:[a-f0-9]+@127\.0\.0\.1:55432\/reg_(development|demo|uat)$/.test(
      process.env.DATABASE_URL || "",
    )
  );
}
export function localRole(value: string | undefined): Role {
  return roles.includes(value as Role) ? (value as Role) : "overall";
}
