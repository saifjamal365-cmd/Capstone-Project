"use server";

import { redirect } from "next/navigation";
import { addSkills, splitList } from "@/lib/skills";
import { createClient } from "@/lib/supabase/server";

export type OnboardingState = { error?: string } | undefined;

const STAGES = ["student", "intern", "graduate"] as const;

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
      target_roles: splitList(form.get("target_roles"), 5),
      seeking_mentor: form.get("seeking_mentor") === "on",
      open_to_mentor: form.get("open_to_mentor") === "on",
      mentor_topics: form.getAll("mentor_topics").map(String).slice(0, 10),
      sources: ["self"],
    })
    .select("id")
    .single();
  if (error || !profile) return { error: error?.message ?? "Could not save your profile." };

  await addSkills(profile.id, splitList(form.get("skills")));
  // Next: fill in experience and skills, from a LinkedIn PDF or by hand.
  redirect("/profile/import?welcome=1");
}

/** "This is me": link an imported profile to the signed-in account. The team checks it before it is verified. */
export async function claimProfile(id: string) {
  const supabase = await createClient();
  const { error } = await supabase.rpc("claim_profile", { target: id });
  if (error) redirect(`/onboarding?claim_error=${encodeURIComponent(error.message.slice(0, 120))}`);
  redirect(`/profile/${id}?claimed=1`);
}
