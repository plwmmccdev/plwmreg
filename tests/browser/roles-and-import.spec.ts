import { test, expect } from "@playwright/test";
import * as XLSX from "xlsx";
const homes = [
  ["dev", "Retreat overview"],
  ["encoding", "Participant Masterfile"],
  ["payment", "Payment station"],
  ["lodging", "Lodging management"],
  ["printing", "ID production"],
  ["prep", "ID production"],
  ["distribution", "ID production"],
];
for (const [role, heading] of homes)
  test(role + " opens its assigned workspace", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email address").fill(role + "@reg.test");
    await page.getByLabel("Password").fill(process.env.REG_SEED_PASSWORD!);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(
      page.getByRole("heading", { name: heading, exact: true }),
    ).toBeVisible({ timeout: 45000 });
    await expect(
      page.getByRole("button", { name: "Change password" }),
    ).toBeVisible();
  });
test("encoding can inspect and map a synthetic workbook", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email address").fill("encoding@reg.test");
  await page.getByLabel("Password").fill(process.env.REG_SEED_PASSWORD!);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(
    page.getByRole("heading", { name: "Participant Masterfile" }),
  ).toBeVisible({ timeout: 45000 });
  await page.getByRole("button", { name: "Excel submissions" }).click();
  await page.getByRole("button", { name: "Upload workbook" }).click();
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet([
      ["2026 Retreat"],
      ["Full Name", "Gender", "Group", "Membership"],
      ["Synthetic Person", "Female", "Senior", "Member"],
    ]),
    "Registration list",
  );
  const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
  await page
    .locator('input[type="file"]')
    .setInputFiles({
      name: "synthetic.xlsx",
      mimeType:
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      buffer,
    });
  await page.getByRole("button", { name: "Continue to mapping" }).click();
  await expect(
    page.getByRole("heading", { name: "Map workbook columns" }),
  ).toBeVisible();
  await expect(page.getByLabel("Full name *")).toHaveValue("0");
  await page.getByRole("button", { name: "Cancel" }).click();
});
test("navigation remains usable at mobile width", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/login");
  await page.getByLabel("Email address").fill("overall@reg.test");
  await page.getByLabel("Password").fill(process.env.REG_SEED_PASSWORD!);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(
    page.getByRole("heading", { name: "Retreat overview" }),
  ).toBeVisible({ timeout: 45000 });
  await page.getByRole("button", { name: "Open navigation" }).click();
  await page.getByRole("button", { name: "Reports", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Reports and billing" }),
  ).toBeVisible();
});
