"use server";

import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { LINKEDIN_TAKEN, normalizeLinkedIn } from "@/lib/linkedin";
import { addSkills, splitList } from "@/lib/skills";
import { createClient } from "@/lib/supabase/server";

const EXP_TYPES = ["internship", "apprenticeship", "job", "volunteer", "other"] as const;
const MAX_PDF = 3 * 1024 * 1024;

export type ImportedExperience = {
  title: string;
  company: string | null;
  type: (typeof EXP_TYPES)[number];
  start: string | null; // "YYYY-MM"
  end: string | null; // null = still there
  current: boolean;
  description: string | null;
};

export type Imported = {
  headline: string | null;
  about: string | null;
  linkedin_url: string | null;
  experiences: ImportedExperience[];
  skills: string[];
};

/**
 * Step 1: sends the member's LinkedIn PDF to the AI service (POST /linkedin/import), which reads it and returns
 * the fields. Nothing is saved, and the PDF is not stored anywhere.
 */
export async function readLinkedInPdf(form: FormData): Promise<{ data: Imported } | { error: string }> {
  const me = await requireProfile();
  const file = form.get("pdf");
  if (!(file instanceof File) || !file.size) return { error: "Choose your LinkedIn PDF first." };
  if (file.size > MAX_PDF) return { error: "The file is too big (the limit is 3 MB)." };
  const url = process.env.AI_SERVICE_URL;
  const key = process.env.AI_SERVICE_KEY;
  if (!url || !key) return { error: "Import from LinkedIn is not available right now." };
  try {
    const res = await fetch(`${url}/linkedin/import`, {
      method: "POST",
      headers: { "X-Service-Key": key, "Content-Type": "application/json" },
      body: JSON.stringify({
        profile_id: me.id,
        pdf_base64: Buffer.from(await file.arrayBuffer()).toString("base64"),
      }),
      signal: AbortSignal.timeout(100000),
      cache: "no-store",
    });
    const body = (await res.json().catch(() => null)) as (Imported & { detail?: unknown }) | null;
    if (!res.ok || !body) {
      return {
        error: typeof body?.detail === "string" ? body.detail : `Your PDF could not be read (${res.status}). Please try again.`,
      };
    }
    return {
      data: {
        headline: body.headline ?? null,
        about: body.about ?? null,
        linkedin_url: body.linkedin_url ?? null,
        experiences: body.experiences ?? [],
        skills: body.skills ?? [],
      },
    };
  } catch {
    return {
      error: "The AI service did not answer. It may be waking up: please try again in a minute.",
    };
  }
}

const str = (v: unknown, max: number) =>
  typeof v === "string"
    ? v
        .trim()
        .replace(/[ \t]+/g, " ")
        .slice(0, max) || null
    : null;
const month = (v: unknown) => (typeof v === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(v) ? `${v}-01` : null);

/**
 * Step 2: saves only what the member ticked (and maybe corrected) in the preview. Everything is checked again
 * here, with the same limits as the Edit profile forms. Experiences already on the profile are not added twice.
 */
export async function saveLinkedInImport(choice: {
  headline?: string | null;
  about?: string | null;
  linkedin_url?: string | null;
  experiences?: ImportedExperience[];
  skills?: string[];
}): Promise<{ error: string }> {
  const me = await requireProfile();
  const supabase = await createClient();

  const update: Record<string, string | null> = {};
  if (choice.headline !== undefined) update.headline = str(choice.headline, 220);
  if (choice.about !== undefined) update.bio = str(choice.about, 2000);
  if (choice.linkedin_url) {
    const link = normalizeLinkedIn(String(choice.linkedin_url));
    if (link) update.linkedin_url = link;
  }
  if (Object.keys(update).length) {
    const { error } = await supabase.from("profiles").update(update).eq("id", me.id);
    if (error) return { error: error.code === "23505" ? LINKEDIN_TAKEN : error.message };
  }

  const { data: existing } = await supabase.from("experiences").select("title, companies(name)").eq("profile_id", me.id);
  const seen = new Set(
    (
      (existing ?? []) as unknown as {
        title: string;
        companies: { name: string } | null;
      }[]
    ).map((e) => `${e.title}|${e.companies?.name ?? ""}`.toLowerCase()),
  );
  const companies = new Map<string, string | null>();
  async function companyId(name: string | null) {
    if (!name) return null;
    if (companies.has(name.toLowerCase())) return companies.get(name.toLowerCase()) ?? null;
    const { data: found } = await supabase.from("companies").select("id").ilike("name", name).limit(1).maybeSingle();
    const id =
      (found?.id as string | undefined) ??
      ((await supabase.from("companies").insert({ name }).select("id").single()).data?.id as string | undefined) ??
      null;
    companies.set(name.toLowerCase(), id);
    return id;
  }

  for (const e of (Array.isArray(choice.experiences) ? choice.experiences : []).slice(0, 20)) {
    const title = str(e?.title, 150);
    if (!title) continue;
    const company = str(e.company, 120);
    const dupKey = `${title}|${company ?? ""}`.toLowerCase();
    if (seen.has(dupKey)) continue;
    seen.add(dupKey);
    const type = EXP_TYPES.includes(e.type) ? e.type : "job";
    let start = month(e.start);
    let end = e.current ? null : month(e.end);
    if (start && end && end < start) [start, end] = [end, start];
    const { error } = await supabase.from("experiences").insert({
      profile_id: me.id,
      title,
      type,
      start_date: start,
      end_date: end,
      description: str(e.description, 1500),
      company_id: await companyId(company),
      source: "linkedin",
    });
    if (error) return { error: error.message };
    // New internships and jobs also go on the journey timeline, as when they are added by hand.
    if (type === "internship" || type === "job") {
      await supabase.from("milestones").insert({
        profile_id: me.id,
        type: type === "job" ? "job_start" : "internship_start",
        title: `Started ${type === "job" ? "working" : "an internship"} as ${title}${company ? ` at ${company}` : ""}`,
        happened_on: start ?? undefined,
      });
    }
  }

  await addSkills(me.id, splitList((Array.isArray(choice.skills) ? choice.skills : []).map(String).join(","), 30));
  redirect(`/profile/${me.id}?imported=1`);
}
