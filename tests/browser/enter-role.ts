import { expect, type Page } from "@playwright/test";
import type { Role } from "../../src/lib/domain";
export async function enterRole(page: Page, role: Role) {
  await page.goto("/");
  const selector = page.getByLabel("Test role");
  if (await selector.isVisible()) {
    await selector.selectOption(role);
    await expect(selector).toHaveValue(role, { timeout: 45000 });
  } else {
    await page.getByLabel("Email address").fill(role + "@reg.test");
    await page.getByLabel("Password").fill(process.env.REG_SEED_PASSWORD!);
    await page.getByRole("button", { name: "Sign in" }).click();
  }
}
