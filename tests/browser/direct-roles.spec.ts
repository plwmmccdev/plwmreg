import { test, expect } from "@playwright/test";
test("direct role links remain independent across tabs", async ({
  context,
  page,
}) => {
  await page.goto("/");
  test.skip(
    !(await page.getByLabel("Test role").isVisible()),
    "Local test access is disabled.",
  );
  const other = await context.newPage();
  await page.goto("/?role=receiving");
  await other.goto("/?role=payment");
  await expect(
    page.getByRole("heading", { name: "Attendance station" }),
  ).toBeVisible();
  await expect(
    other.getByRole("heading", { name: "Payment station" }),
  ).toBeVisible();
  await expect(page.getByLabel("Test role")).toHaveValue("receiving");
  await expect(other.getByLabel("Test role")).toHaveValue("payment");
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Attendance station" }),
  ).toBeVisible();
  const denied = await page.request.get(
    "/api/ops?view=users&batch=00000000-0000-4000-8000-000000000001",
    { headers: { "x-reg-test-role": "receiving" } },
  );
  expect(denied.status()).toBe(403);
  await other.close();
});
