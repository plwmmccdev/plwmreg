import { test, expect } from "@playwright/test";
test("staff can sign in and view the operations dashboard", async ({
  page,
}) => {
  await page.goto("/login");
  await page.getByLabel("Email address").fill("overall@reg.test");
  await page.getByLabel("Password").fill(process.env.REG_SEED_PASSWORD!);
  await page.getByRole("button", { name: "Sign in" }).click();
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
  await page
    .getByRole("button", { name: "Reports and billing" })
    .count()
    .catch(() => 0);
});
test("receiving sees its station and cannot access account administration", async ({
  page,
}) => {
  await page.goto("/login");
  await page.getByLabel("Email address").fill("receiving@reg.test");
  await page.getByLabel("Password").fill(process.env.REG_SEED_PASSWORD!);
  await page.getByRole("button", { name: "Sign in" }).click();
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
