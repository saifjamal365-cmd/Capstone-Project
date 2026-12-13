import { expect, type Page } from "@playwright/test";

/** Local-only test accounts (also listed in frontend/.env.example and created by backend/supabase/tests/e2e_seed.sql). */
export const ACCOUNTS = {
  student: { email: "demo.student@nextstep.test", password: "LocalDemo-2026", name: "Demo Student" },
  graduate: { email: "demo.graduate@nextstep.test", password: "LocalDemo-2026", name: "Demo Graduate" },
  admin: { email: "demo.admin@nextstep.test", password: "LocalAdmin-2026", name: "Demo Admin" },
} as const;
export type Role = keyof typeof ACCOUNTS;

export const authFile = (role: Role) => `e2e/.auth/${role}.json`;

/** Everything a test writes starts with this, so global-teardown.ts can remove it even if a test fails halfway. */
export const TAG = "[e2e]";
export const tagged = (text: string) => `${TAG} ${text} ${Date.now().toString(36)}`;

export async function signIn(page: Page, role: Role) {
  const a = ACCOUNTS[role];
  await page.goto("/login");
  await page.getByLabel("Email").fill(a.email);
  await page.getByLabel("Password", { exact: true }).fill(a.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("link", { name: new RegExp(a.name) }).first()).toBeVisible();
}
