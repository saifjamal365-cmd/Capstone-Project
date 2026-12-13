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

  test("opens the assistant with the list of saved chats", async ({ page }) => {
    await page.goto("/admin/assistant");
    await expect(page.getByText("Ask anything about the HTU NEXTSTEP community")).toBeVisible();
    const chats = page.getByRole("navigation", { name: "Your chats" });
    await expect(chats.getByRole("link", { name: "New chat" })).toBeVisible();
    // a chat that is not yours (or does not exist) opens as a new chat
    await page.goto("/admin/assistant?chat=00000000-0000-0000-0000-000000000000");
    await expect(page.getByText("Ask anything about the HTU NEXTSTEP community")).toBeVisible();
  });

  test("finds a member in the member list", async ({ page }) => {
    await page.goto("/admin/users?q=Demo%20Student");
    await expect(page.getByText("Demo Student").first()).toBeVisible();
  });
});
