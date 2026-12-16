import { test, expect } from "@playwright/test";
import { enterRole } from "./enter-role";
test("staff can view the operations dashboard", async ({ page }) => {
  await enterRole(page, "overall");
  await expect(
    page.getByRole("heading", { name: "Retreat overview" }),
  ).toBeVisible({ timeout: 45000 });
  await expect(
    page.getByRole("heading", { name: "Registration by church" }),
  ).toBeVisible();
  await page.screenshot({
    path: "output/playwright/overview.png",
    fullPage: true,
  });
});
test("receiving cannot access account administration", async ({ page }) => {
  await enterRole(page, "receiving");
  await expect(
    page.getByRole("heading", { name: "Attendance station" }),
  ).toBeVisible({ timeout: 45000 });
  await expect(
    page.getByRole("button", { name: "Staff accounts" }),
  ).toHaveCount(0);
  const r = await page.request.get(
    "/api/ops?view=users&batch=00000000-0000-4000-8000-000000000001",
  );
  expect(r.status()).toBe(403);
});
