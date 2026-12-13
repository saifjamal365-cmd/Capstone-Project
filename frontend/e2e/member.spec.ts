import { expect, test } from "@playwright/test";
import { ACCOUNTS, authFile, tagged } from "./helpers";

// The main member tasks, as Demo Student (signed in by auth.setup.ts).
test.use({ storageState: authFile("student") });

test.describe("member", () => {
  test("lands on the home feed after signing in", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("textbox", { name: "Write a post" })).toBeVisible();
    await page.goto("/welcome");
    await expect(page).toHaveURL(/\/$/); // members skip the welcome page
  });

  test("edits their profile headline (UC-05)", async ({ page }) => {
    const headline = tagged("Data student who loves dashboards");
    await page.goto("/profile/edit");
    const field = page.getByRole("textbox", { name: "Headline" });
    const before = await field.inputValue();
    await field.fill(headline);
    await page.getByRole("button", { name: "Save changes" }).first().click();
    await expect(page.getByText("Saved.").first()).toBeVisible();

    const profile = await page.getByRole("link", { name: /View profile/ }).first().getAttribute("href");
    await page.goto(profile!);
    await expect(page.getByRole("heading", { name: ACCOUNTS.student.name })).toBeVisible();
    await expect(page.getByRole("main").getByText(headline).first()).toBeVisible();

    await page.goto("/profile/edit"); // put it back
    await page.getByRole("textbox", { name: "Headline" }).fill(before);
    await page.getByRole("button", { name: "Save changes" }).first().click();
    await expect(page.getByText("Saved.").first()).toBeVisible();
  });

  test("finds people by name and stage (UC-08)", async ({ page }) => {
    await page.goto("/people?q=Demo&stage=graduate");
    const results = page.getByRole("main");
    await expect(results.getByRole("link", { name: /Demo Graduate/ }).first()).toBeVisible();
    await expect(results.getByRole("link", { name: /Demo Student/ })).toHaveCount(0);
  });

  test("gets mentor suggestions (UC-15)", async ({ page }) => {
    await page.goto("/mentors");
    await expect(page.getByRole("heading", { name: "HTU graduates who can help with your next step" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Ask for advice" }).first()).toBeVisible();
  });

  test("shares a post and deletes it (UC-10)", async ({ page }) => {
    const text = tagged("Just finished my first Power BI dashboard!");
    await page.goto("/");
    await page.getByRole("textbox", { name: "Write a post" }).fill(text);
    await page.getByRole("button", { name: "Post", exact: true }).click();
    const post = page.locator("article").filter({ hasText: text });
    await expect(post).toBeVisible();
    await post.getByRole("button", { name: "Delete" }).click();
    await expect(post).toHaveCount(0);
  });

  test("asks a question, sees it, and deletes it (UC-12)", async ({ page }) => {
    const title = tagged("How do I prepare for a data analyst interview?");
    await page.goto("/questions");
    await page.getByLabel("Your question").fill(title);
    await page.getByLabel("Tags").fill("interviews, data science");
    await page.getByRole("button", { name: "Post question" }).click();
    await expect(page).toHaveURL(/\/questions\/[0-9a-f-]{36}$/);
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
    await page.getByRole("button", { name: "Delete" }).first().click();
    await expect(page).toHaveURL(/\/questions$/);
    // Next.js keeps the previous page hidden for quick "back", so only visible copies count
    await expect(page.getByText(title).filter({ visible: true })).toHaveCount(0);
  });

  test("sends a message in a conversation (UC-09)", async ({ page }) => {
    const text = tagged("Here is my portfolio link, thank you!");
    await page.goto("/messages");
    await page.getByRole("link", { name: /Demo Graduate/ }).first().click();
    await expect(page).toHaveURL(/\/messages\/[0-9a-f-]{36}$/);
    await page.getByRole("textbox", { name: "Write a message" }).fill(text);
    await page.getByRole("button", { name: "Send" }).click();
    await expect(page.getByRole("main").getByText(text).filter({ visible: true }).last()).toBeVisible();
  });

  test("Interview Coach needs a job before it starts", async ({ page }) => {
    await page.goto("/coach");
    const job = page.getByPlaceholder("e.g. Data Analyst");
    const start = page.getByRole("button", { name: /Start the interview/ });
    await job.fill("");
    await expect(start).toBeDisabled();
    await expect(page.getByRole("status").filter({ hasText: "Type the job you are practising for" })).toBeVisible();
    await job.fill("Data Analyst");
    await expect(start).toBeEnabled(); // not clicked: starting needs a microphone and the AI service
  });

  test("cannot open the admin pages", async ({ page }) => {
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("heading", { name: "Admin dashboard" }).filter({ visible: true })).toHaveCount(0);
  });
});
