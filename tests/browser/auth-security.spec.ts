import { test, expect } from "@playwright/test";
import { randomUUID, randomBytes } from "node:crypto";
test("normal authentication invalidates deactivated staff sessions", async ({
  browser,
  page,
}) => {
  await page.goto("/");
  test.skip(
    await page.getByLabel("Test role").isVisible(),
    "Normal authentication only.",
  );
  await page.getByLabel("Email address").fill("dev@reg.test");
  await page.getByLabel("Password").fill(process.env.REG_SEED_PASSWORD!);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(
    page.getByRole("heading", { name: "Retreat overview" }),
  ).toBeVisible();
  const origin = new URL(page.url()).origin,
    headers = { Origin: origin };
  const email = "uat-" + randomUUID() + "@reg.test",
    password = randomBytes(24).toString("hex");
  const created = await page.request.post("/api/ops", {
    headers,
    data: {
      action: "user",
      data: {
        name: "Synthetic security test",
        email,
        role: "receiving",
        password,
      },
    },
  });
  expect(created.ok()).toBeTruthy();
  const id = (await created.json()).id;
  const context = await browser.newContext();
  const other = await context.newPage();
  try {
    await other.goto(origin + "/login");
    await other.getByLabel("Email address").fill(email);
    await other.getByLabel("Password").fill(password);
    await other.getByRole("button", { name: "Sign in" }).click();
    await expect(
      other.getByRole("heading", { name: "Attendance station" }),
    ).toBeVisible();
    const disabled = await page.request.post("/api/ops", {
      headers,
      data: {
        action: "userUpdate",
        data: { id, role: "receiving", active: false },
      },
    });
    expect(disabled.ok()).toBeTruthy();
    expect(
      (await other.request.get(origin + "/api/ops?view=bootstrap")).status(),
    ).toBe(401);
  } finally {
    await context.close();
  }
});
