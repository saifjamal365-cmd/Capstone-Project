"use server";

import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { LINKEDIN_HINT, LINKEDIN_TAKEN, normalizeLinkedIn } from "@/lib/linkedin";
import { addSkills, splitList } from "@/lib/skills";
import { createClient } from "@/lib/supabase/server";

const STAGES = ["student", "intern", "graduate"];
const EXP_TYPES = ["internship", "apprenticeship", "job", "volunteer", "other"];

function back(section: string, error?: string, saved = "1"): never {
  redirect(`/profile/edit?${error ? `error=${encodeURIComponent(error)}` : `saved=${saved}`}&s=${section}#${section}`);
}

function text(form: FormData, key: string, max: number) {
  return String(form.get(key) ?? "").trim().slice(0, max) || null;
}

/** "2025-03" from a month box -> "2025-03-01". */
function month(form: FormData, key: string) {
  const v = String(form.get(key) ?? "");
  return /^\d{4}-\d{2}$/.test(v) ? `${v}-01` : null;
}

/** UC-03 / UC-25: basics, stage, goals and mentoring. A stage change is logged on the timeline by the database. */
export async function saveBasics(form: FormData) {
  const me = await requireProfile();
  const fullName = String(form.get("full_name") ?? "").trim().replace(/\s+/g, " ");
  const stage = String(form.get("stage"));
  const year = Number(form.get("graduation_year")) || null;
  if (fullName.length < 3) back("basics", "Please write your full name.");
  if (!STAGES.includes(stage)) back("basics", "Choose your stage.");
  if (year && (year < 2015 || year > 2035)) back("basics", "Graduation year must be between 2015 and 2035.");
  const linkedin = normalizeLinkedIn(String(form.get("linkedin_url") ?? ""));
  if (linkedin === false) back("basics", LINKEDIN_HINT);

  const supabase = await createClient();
  const { error } = await supabase
    .from("profiles")
    .update({
      full_name: fullName,
      headline: text(form, "headline", 220),
      bio: text(form, "bio", 2000),
      stage,
      major: text(form, "major", 120),
      graduation_year: year,
      career_goal: text(form, "career_goal", 300),
      target_roles: splitList(form.get("target_roles"), 5),
      open_to_mentor: form.get("open_to_mentor") === "on",
      seeking_mentor: form.get("seeking_mentor") === "on",
      mentor_topics: form.getAll("mentor_topics").map(String).slice(0, 10),
      restricted: form.get("restricted") === "on",
      linkedin_url: linkedin,
    })
    .eq("id", me.id);
  if (error) back("basics", error.code === "23505" ? LINKEDIN_TAKEN : error.message);
  back("basics");
}

/** UC-06: skills. */
export async function addMySkills(form: FormData) {
  const me = await requireProfile();
  const names = splitList(form.get("skills"));
  if (!names.length) back("skills", "Write at least one skill.");
  await addSkills(me.id, names);
  back("skills");
}

export async function removeSkill(skillId: string) {
  const me = await requireProfile();
  const supabase = await createClient();
  await supabase.from("profile_skills").delete().eq("profile_id", me.id).eq("skill_id", skillId);
  back("skills");
}

async function companyId(name: string | null) {
  if (!name) return null;
  const supabase = await createClient();
  const { data: found } = await supabase.from("companies").select("id").ilike("name", name).limit(1).maybeSingle();
  if (found) return found.id as string;
  const { data: made } = await supabase.from("companies").insert({ name }).select("id").single();
  return (made?.id as string | undefined) ?? null;
}

/** UC-27: add or update an internship / job. New internships and jobs also go on the timeline. */
export async function saveExperience(id: string | null, form: FormData) {
  const me = await requireProfile();
  const title = text(form, "title", 150);
  const type = String(form.get("type"));
  const start = month(form, "start");
  const end = form.get("current") === "on" ? null : month(form, "end");
  if (!title) back("experience", "Write the job title.");
  if (!EXP_TYPES.includes(type)) back("experience", "Choose the type.");
  if (start && end && end < start) back("experience", "The end date is before the start date.");

  const row = {
    profile_id: me.id,
    title,
    type,
    start_date: start,
    end_date: end,
    description: text(form, "description", 1500),
    company_id: await companyId(text(form, "company", 120)),
  };
  const supabase = await createClient();
  if (id) {
    const { error } = await supabase.from("experiences").update(row).eq("id", id).eq("profile_id", me.id);
    if (error) back("experience", error.message);
  } else {
    const { error } = await supabase.from("experiences").insert(row);
    if (error) back("experience", error.message);
    if (type === "internship" || type === "job") {
      const company = text(form, "company", 120);
      await supabase.from("milestones").insert({
        profile_id: me.id,
        type: type === "job" ? "job_start" : "internship_start",
        title: `Started ${type === "job" ? "working" : "an internship"} as ${title}${company ? ` at ${company}` : ""}`,
        happened_on: start ?? undefined,
      });
    }
  }

  // One profile that moves forward: a student who is doing an internship now becomes an intern.
  // The database adds "Became an intern" to their timeline.
  const thisMonth = new Date().toISOString().slice(0, 7) + "-01";
  const ongoing = (!start || start <= thisMonth) && (!end || end >= thisMonth);
  if (me.stage === "student" && type === "internship" && ongoing) {
    const company = text(form, "company", 120);
    await supabase
      .from("profiles")
      .update({
        stage: "intern",
        // Show the company and role on the profile, unless the person wrote their own (non-student) headline.
        ...(me.headline && !/student/i.test(me.headline) ? {} : { headline: `${title}${company ? ` at ${company}` : ""}`.slice(0, 220) }),
      })
      .eq("id", me.id);
    back("experience", undefined, "intern");
  }
  back("experience");
}

export async function deleteExperience(id: string) {
  const me = await requireProfile();
  const supabase = await createClient();
  await supabase.from("experiences").delete().eq("id", id).eq("profile_id", me.id);
  back("experience");
}

export async function addProject(form: FormData) {
  const me = await requireProfile();
  const title = text(form, "title", 150);
  if (!title) back("projects", "Write the project title.");
  const url = text(form, "url", 300);
  if (url && !/^https?:\/\//i.test(url)) back("projects", "The link must start with http:// or https://");
  const supabase = await createClient();
  const { error } = await supabase.from("projects").insert({
    profile_id: me.id,
    title,
    description: text(form, "description", 1500),
    url,
    technologies: splitList(form.get("technologies"), 12),
  });
  if (error) back("projects", error.message);
  back("projects");
}

export async function deleteProject(id: string) {
  const me = await requireProfile();
  const supabase = await createClient();
  await supabase.from("projects").delete().eq("id", id).eq("profile_id", me.id);
  back("projects");
}

/** UC-04: graduates whose university email was closed give another email; the team reviews it. */
export async function requestVerification(form: FormData) {
  await requireProfile();
  const email = String(form.get("alt_email") ?? "").trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) back("verification", "Write a valid email address.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("request_verification", { alt_email: email });
  if (error) back("verification", error.message);
  back("verification");
}
