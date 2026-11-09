"use server";

import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const TYPES = ["achievement", "competition", "certificate", "project", "education"];

/** UC-16: add a step to my journey. */
export async function addMilestone(form: FormData) {
  const me = await requireProfile();
  const type = String(form.get("type"));
  const title = String(form.get("title") ?? "").trim().slice(0, 150);
  const date = String(form.get("happened_on") ?? "");
  if (!TYPES.includes(type) || !title) redirect(`/progress?error=${encodeURIComponent("Write a title and choose a type.")}`);
  const supabase = await createClient();
  const { error } = await supabase.from("milestones").insert({
    profile_id: me.id,
    type,
    title,
    description: String(form.get("description") ?? "").trim().slice(0, 500) || null,
    happened_on: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : undefined,
  });
  if (error) redirect(`/progress?error=${encodeURIComponent(error.message)}`);
  redirect("/progress?saved=1");
}

export async function deleteMilestone(id: string) {
  const me = await requireProfile();
  const supabase = await createClient();
  await supabase.from("milestones").delete().eq("id", id).eq("profile_id", me.id);
  redirect("/progress");
}
