import { expect, test } from "@playwright/test";
import { authFile } from "./helpers";

// University staff (UC-17 to UC-20), as Demo Admin.
test.use({ storageState: authFile("admin") });

test.describe("admin", () => {
  test("opens the dashboard and its sections", async ({ page }) => {
    await page.goto("/admin");
    await expect(page.getByText("Admin dashboard").filter({ visible: true }).first()).toBeVisible();
    for (const [link, path] of [
      ["Members", /\/admin\/users/],
      ["Verification", /\/admin\/verification/],
      ["Reports", /\/admin\/reports/],
    ] as const) {
      await page.getByRole("link", { name: link, exact: true }).first().click();
      await expect(page).toHaveURL(path);
    }
  });

  test("finds a member in the member list", async ({ page }) => {
    await page.goto("/admin/users?q=Demo%20Student");
    await expect(page.getByText("Demo Student").first()).toBeVisible();
  });
});
