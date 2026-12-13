import { expect, test, type Page } from "@playwright/test";
import { ACCOUNTS } from "./helpers";

// The form's own error message (Next.js also has an empty, hidden "alert" for page changes).
const formError = (page: Page) => page.locator("form [role=alert]");

// UC-01 to UC-04 and the public front door: what someone who is not signed in can and cannot do.
test.describe("visitor", () => {
  test("sees the welcome page at the main address", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your next step starts with the people who took it.");
    await expect(page.getByRole("heading", { name: "What you can do here" })).toBeVisible();
    await page.getByRole("link", { name: "Create your profile" }).click();
    await expect(page).toHaveURL(/\/signup$/);
  });

  test("is sent to sign in from a members-only page", async ({ page }) => {
    await page.goto("/people");
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  });

  test("gets a clear error for a wrong password", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill(ACCOUNTS.student.email);
    await page.getByLabel("Password", { exact: true }).fill("not-the-password");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(formError(page)).toHaveText("Wrong email or password.");
    await expect(page).toHaveURL(/\/login$/);
  });

  test("can sign up and is asked to confirm the email", async ({ page }) => {
    await page.goto("/signup");
    await page.getByLabel("University email").fill(`e2e-${Date.now()}@nextstep.test`);
    const password = page.getByLabel("Password", { exact: true });
    // too short: the browser blocks it (minlength 8), so the form is not sent
    await password.fill("short");
    await page.getByRole("button", { name: "Join HTU NEXTSTEP" }).click();
    await expect(page).toHaveURL(/\/signup$/);
    expect(await password.evaluate((el: HTMLInputElement) => el.validity.tooShort)).toBe(true);

    await password.fill("E2e-Password-2026");
    await page.getByRole("button", { name: "Join HTU NEXTSTEP" }).click();
    await expect(page.getByText("Check your email")).toBeVisible();
  });

  test("cannot sign up twice with the same email", async ({ page }) => {
    await page.goto("/signup");
    await page.getByLabel("University email").fill(ACCOUNTS.student.email);
    await page.getByLabel("Password", { exact: true }).fill("E2e-Password-2026");
    await page.getByRole("button", { name: "Join HTU NEXTSTEP" }).click();
    await expect(formError(page)).toContainText("This email already has an account.");
  });
});
