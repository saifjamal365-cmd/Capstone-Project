"use server";

import { getMyProfile } from "@/lib/auth";
import { REPORT_REASONS } from "@/lib/constants";
import { createClient } from "@/lib/supabase/server";

export type ReportState = { error?: string; done?: boolean } | undefined;

const TARGETS = ["profile", "post", "comment", "question", "answer", "message"] as const;

/** UC-14: send content to the admin queue. */
export async function reportContent(_prev: ReportState, form: FormData): Promise<ReportState> {
  const me = await getMyProfile();
  if (!me) return { error: "Sign in first." };
  const type = String(form.get("target_type"));
  const id = String(form.get("target_id"));
  const reason = String(form.get("reason") ?? "");
  const details = String(form.get("details") ?? "").trim().slice(0, 300);
  if (!TARGETS.includes(type as (typeof TARGETS)[number]) || !/^[0-9a-f-]{36}$/i.test(id)) return { error: "Unknown content." };
  if (!REPORT_REASONS.includes(reason)) return { error: "Choose a reason first." };

  const supabase = await createClient();
  const { error } = await supabase.from("reports").insert({
    reporter_id: me.id,
    target_type: type,
    target_id: id,
    reason: details ? `${reason}: ${details}` : reason,
  });
  if (error) return { error: error.message };
  return { done: true };
}
