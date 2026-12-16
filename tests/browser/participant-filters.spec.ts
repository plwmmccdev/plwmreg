import { test, expect } from "@playwright/test";
import { enterRole } from "./enter-role";
test("encoding can filter and inspect a participant", async ({ page }) => {
  await enterRole(page, "encoding");
  await expect(
    page.getByRole("heading", { name: "Participant Masterfile" }),
  ).toBeVisible();
  await page.getByText("Filters and sorting").click();
  await page.getByLabel("Gender", { exact: true }).selectOption("Female");
  await expect(page.getByRole("table").first()).toBeVisible();
  await expect
    .poll(async () => await page.getByRole("row").count())
    .toBeGreaterThan(1);
  await page.locator("tbody tr").first().getByRole("button").first().click();
  await expect(
    page.getByText("Participant profile", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Close" }).click();
});
