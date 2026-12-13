import { test as setup } from "@playwright/test";
import { authFile, signIn, type Role } from "./helpers";

// Signs in once per account and saves the session, so the other tests start signed in.
for (const role of ["student", "graduate", "admin"] as Role[]) {
  setup(`sign in as ${role}`, async ({ page }) => {
    await signIn(page, role);
    await page.context().storageState({ path: authFile(role) });
  });
}
