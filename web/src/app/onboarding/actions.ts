"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type OnboardingState = { error?: string } | undefined;

const STAGES = ["student", "intern", "graduate"] as const;

function list(value: FormDataEntryValue | null, max = 30) {
  return [
    ...new Set(
      String(value ?? "")
        .split(/[,\n]/)
        .map((s) => s.trim().replace(/\s+/g, " "))
        .filter((s) => s.length > 1 && s.length <= 60),
    ),
  ].slice(0, max);
}

export async function createProfile(_prev: OnboardingState, form: FormData): Promise<OnboardingState> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const fullName = String(form.get("full_name") ?? "").trim().replace(/\s+/g, " ");
  const stage = String(form.get("stage") ?? "");
  const year = Number(form.get("graduation_year")) || null;
  if (fullName.length < 3) return { error: "Please write your full name." };
  if (!STAGES.includes(stage as (typeof STAGES)[number])) return { error: "Choose your stage." };
  if (year && (year < 2015 || year > 2035)) return { error: "Graduation year must be between 2015 and 2035." };

  const email = user.email ?? "";
  const { data: profile, error } = await supabase
    .from("profiles")
    .insert({
      auth_user_id: user.id,
      full_name: fullName,
      headline: String(form.get("headline") ?? "").trim().slice(0, 220) || null,
      stage,
      major: String(form.get("major") ?? "") || null,
      graduation_year: year,
      university_email: email.endsWith("@htu.edu.jo") ? email : null,
      career_goal: String(form.get("career_goal") ?? "").trim().slice(0, 300) || null,
      target_roles: list(form.get("target_roles"), 5),
      seeking_mentor: form.get("seeking_mentor") === "on",
      open_to_mentor: form.get("open_to_mentor") === "on",
      mentor_topics: form.getAll("mentor_topics").map(String).slice(0, 10),
      sources: ["self"],
    })
    .select("id")
    .single();
  if (error || !profile) return { error: error?.message ?? "Could not save your profile." };

  const skills = list(form.get("skills"));
  if (skills.length) {
    await supabase.from("skills").upsert(
      skills.map((name) => ({ name })),
      { onConflict: "name", ignoreDuplicates: true },
    );
    const { data: rows } = await supabase.from("skills").select("id, name").in("name", skills);
    if (rows?.length) {
      await supabase.from("profile_skills").insert(rows.map((r) => ({ profile_id: profile.id, skill_id: r.id })));
    }
  }
  redirect(`/profile/${profile.id}`);
}
