"use server";

import { refresh } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { deletePostsWithFiles } from "@/lib/post-files";
import { createClient } from "@/lib/supabase/server";

/** UC-32: approve or reject an account in the verification queue. */
export async function reviewAccount(profileId: string, approve: boolean) {
  await requireAdmin();
  const supabase = await createClient();
  await supabase.rpc("admin_review_account", { target: profileId, approve });
  refresh();
}

const TABLE: Record<string, string> = {
  post: "posts",
  comment: "post_comments",
  question: "questions",
  answer: "answers",
  message: "messages",
};

/** UC-31: remove reported content (a reported profile is suspended instead) and close the report. */
export async function removeReported(reportId: string, type: string, targetId: string) {
  const me = await requireAdmin();
  const supabase = await createClient();
  if (type === "profile") {
    if (targetId !== me.id) await supabase.from("profiles").update({ is_active: false }).eq("id", targetId);
  } else if (type === "post") {
    await deletePostsWithFiles(supabase, [targetId]);
  } else if (TABLE[type]) {
    await supabase.from(TABLE[type]).delete().eq("id", targetId);
  }
  await supabase.from("reports").update({ status: "actioned", reviewed_by: me.id }).eq("target_id", targetId).eq("status", "open");
  refresh();
}

export async function dismissReport(reportId: string) {
  const me = await requireAdmin();
  const supabase = await createClient();
  await supabase.from("reports").update({ status: "dismissed", reviewed_by: me.id }).eq("id", reportId);
  refresh();
}

/** UC-33: send a warning to the author and close the report. Can also remove the content in the same step. */
export async function warnAuthor(reportId: string, type: string, targetId: string, authorId: string, form: FormData) {
  const me = await requireAdmin();
  const msg = String(form.get("message") ?? "").trim().slice(0, 300) || "Please follow the HTU NEXTSTEP community rules.";
  const supabase = await createClient();
  await supabase.rpc("admin_warn", { target: authorId, msg });
  if (form.get("remove") === "on" && type === "post") await deletePostsWithFiles(supabase, [targetId]);
  else if (form.get("remove") === "on" && TABLE[type]) await supabase.from(TABLE[type]).delete().eq("id", targetId);
  await supabase.from("reports").update({ status: "actioned", reviewed_by: me.id }).eq("id", reportId);
  if (form.get("remove") === "on") {
    // Other open reports about the same content are settled too.
    await supabase.from("reports").update({ status: "actioned", reviewed_by: me.id }).eq("target_id", targetId).eq("status", "open");
  }
  refresh();
}

/** UC-33: manage members. Admins cannot lock themselves out. */
export async function setActive(profileId: string, active: boolean) {
  const me = await requireAdmin();
  if (profileId === me.id) return;
  const supabase = await createClient();
  await supabase.from("profiles").update({ is_active: active }).eq("id", profileId);
  if (!active) await supabase.rpc("admin_warn", { target: profileId, msg: "Your account was suspended by the HTU NEXTSTEP team." });
  refresh();
}

export async function setRole(profileId: string, role: "member" | "admin") {
  const me = await requireAdmin();
  if (profileId === me.id) return;
  const supabase = await createClient();
  await supabase.from("profiles").update({ role }).eq("id", profileId);
  refresh();
}

/** UC-33 "edit": fix a member's name, stage or verification. */
export async function editAccount(profileId: string, form: FormData) {
  await requireAdmin();
  const name = String(form.get("full_name") ?? "").trim().replace(/\s+/g, " ").slice(0, 120);
  const stage = String(form.get("stage"));
  const verification = String(form.get("verification"));
  if (name.length < 3 || !["student", "intern", "graduate"].includes(stage)) return;
  if (!["unverified", "pending", "verified", "flagged", "rejected"].includes(verification)) return;
  const supabase = await createClient();
  await supabase.from("profiles").update({ full_name: name, stage, verification }).eq("id", profileId);
  refresh();
}

export async function deleteProfile(profileId: string) {
  const me = await requireAdmin();
  if (profileId === me.id) return;
  const supabase = await createClient();
  await supabase.from("profiles").delete().eq("id", profileId);
  refresh();
}

export type RefreshState = { ok?: string; error?: string };

/** Career insights "Refresh": asks the AI service to work the totals out again from all member profiles. */
export async function refreshInsights(): Promise<RefreshState> {
  await requireAdmin();
  const url = process.env.AI_SERVICE_URL;
  const key = process.env.AI_SERVICE_KEY;
  if (!url || !key) return { error: "The AI service is not set up (AI_SERVICE_URL and AI_SERVICE_KEY)." };
  try {
    const res = await fetch(`${url}/insights/refresh`, {
      method: "POST",
      headers: { "X-Service-Key": key },
      signal: AbortSignal.timeout(30000),
      cache: "no-store",
    });
    if (!res.ok) return { error: `The AI service answered with an error (${res.status}).` };
    const body = (await res.json()) as { profiles: number; took_ms: number };
    refresh();
    return { ok: `Updated from ${body.profiles} profiles in ${(body.took_ms / 1000).toFixed(1)} s.` };
  } catch {
    return { error: "The AI service could not be reached. Is it running?" };
  }
}
