import { createClient } from "@supabase/supabase-js";

/**
 * Removes what the tests wrote ("[e2e] ..." posts, questions, messages, and sign-up test accounts), so running the
 * tests on a local database leaves it as it was. Needs the local service key in E2E_SERVICE_ROLE_KEY
 * (`npx supabase status -o env`); without it nothing is removed.
 */
export default async function globalTeardown() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:54321";
  const key = process.env.E2E_SERVICE_ROLE_KEY;
  if (!key) {
    console.log("e2e teardown: E2E_SERVICE_ROLE_KEY not set, test data left in place");
    return;
  }
  if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(url)) throw new Error("e2e teardown only runs on a local database");
  const db = createClient(url, key, { auth: { persistSession: false } });
  await db.from("posts").delete().like("body", "[e2e]%");
  await db.from("questions").delete().like("title", "[e2e]%");
  await db.from("messages").delete().like("body", "[e2e]%");
  await db.from("profiles").update({ headline: "Data Science & AI student at HTU | Python, SQL" })
    .eq("full_name", "Demo Student").like("headline", "[e2e]%");
  const { data } = await db.auth.admin.listUsers({ perPage: 1000 });
  for (const u of data?.users ?? []) {
    if (u.email?.startsWith("e2e-") && u.email.endsWith("@nextstep.test")) await db.auth.admin.deleteUser(u.id);
  }
}
