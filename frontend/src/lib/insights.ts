// Career insights: totals worked out by the AI service (backend/ai-service/app/insights.py) and stored in
// career_insights. Members read the 'members' row; admins also read the 'admin' row (row level security).
import { createClient } from "@/lib/supabase/server";

export type FieldRow = { field: string; n: number; share: number };
export type TimeToJob = {
  graduates: number;
  n: number;
  median_months: number;
  by_graduation: number;
  within_6: number;
  within_12: number;
};
export type InternshipToJob = { interns: number; got_job: number; same_company: number | null };
export type InsightBlock = {
  people: number;
  graduates: number;
  fields: { n: number; rows: FieldRow[] };
  intern_fields: { n: number; rows: FieldRow[] }; // field of each person's latest internship
  companies: { jobs: string[]; internships: string[] }; // most common first, names only
  time_to_job: TimeToJob | null;
  internship_to_job: InternshipToJob | null;
};
export type FieldSkills = { field: string; n: number; skills: { skill: string; share: number; lift: number }[] };
/** Path to your goal: one target role, its regex (same as the AI service) and its most common skills. */
export type GoalRole = {
  id: string;
  name: string;
  pattern: string;
  n: number | null; // null = fewer than 5 HTU people, so nothing is shown
  skills: { skill: string; share: number; lift: number }[];
};
export type MembersInsights = {
  version: number;
  computed_at: string;
  min_group: number;
  all: InsightBlock;
  by_major: Record<string, InsightBlock>;
  skills_by_field: FieldSkills[];
  roles?: GoalRole[]; // missing in results saved before Path to your goal existed
};

/** Lower-case keys for one skill, so "Artificial Intelligence (AI)" also matches "AI" and "Artificial Intelligence". */
export function skillKeys(name: string): string[] {
  const low = name.toLowerCase().trim();
  const inner = low.match(/\(([^)]+)\)/)?.[1]?.trim();
  const outer = low.replace(/\([^)]*\)/g, "").replace(/\s+/g, " ").trim();
  return [...new Set([low, outer, inner].filter((k): k is string => !!k))];
}

/** The role a member is aiming for: the one asked for, else one matching their target roles or career goal. */
export function pickRole(roles: GoalRole[], wanted: string | undefined, targets: string[], goal: string | null): GoalRole | null {
  const byId = roles.find((r) => r.id === wanted);
  if (byId) return byId;
  for (const t of targets) {
    const hit = roles.find((r) => r.name.toLowerCase() === t.toLowerCase().trim()) ?? roles.find((r) => new RegExp(r.pattern, "i").test(t));
    if (hit) return hit;
  }
  return goal ? (roles.find((r) => new RegExp(r.pattern, "i").test(goal)) ?? null) : null;
}
export type YearOutcome = {
  year: string;
  n: number;
  current_job: number;
  past_job: number;
  internship_only: number;
  none_listed: number;
};
export type Quality = {
  student_activities: number; // club and team roles left out of jobs and employers
  profiles: number;
  graduates: number;
  with_major: number;
  with_graduation_year: number;
  with_skills: number;
  with_work: number;
  restricted: number;
  joined: number;
  work_entries: number;
  work_with_start: number;
  titles_with_field: number;
};
export type AdminInsights = MembersInsights & { outcomes_by_year: YearOutcome[]; quality: Quality };

export async function getInsights(audience: "members"): Promise<{ data: MembersInsights; at: string } | null>;
export async function getInsights(audience: "admin"): Promise<{ data: AdminInsights; at: string } | null>;
export async function getInsights(audience: "members" | "admin") {
  const supabase = await createClient();
  const { data } = await supabase.from("career_insights").select("data, computed_at").eq("audience", audience).maybeSingle();
  // results saved before version 2 had one company list; they show as "not ready" until the next Refresh
  if (!data || (data.data as { version?: number }).version !== 2) return null;
  return { data: data.data, at: data.computed_at as string };
}

export const pct = (share: number) => `${Math.round(share * 100)}%`;

/** Every number on these pages, flattened into rows for the admin CSV download (totals only, never people). */
export function insightRows(d: AdminInsights): string[][] {
  const rows: string[][] = [["section", "group", "item", "value"]];
  const blocks: [string, InsightBlock][] = [["All majors", d.all], ...Object.entries(d.by_major)];
  for (const [group, b] of blocks) {
    rows.push(["profiles", group, "people", String(b.people)], ["profiles", group, "graduates", String(b.graduates)]);
    rows.push(["job fields", group, "graduates with a job listed", String(b.fields.n)]);
    for (const f of b.fields.rows) rows.push(["job fields", group, f.field, String(f.n)]);
    rows.push(["internship fields", group, "people with an internship listed", String(b.intern_fields.n)]);
    for (const f of b.intern_fields.rows) rows.push(["internship fields", group, f.field, String(f.n)]);
    b.companies.jobs.forEach((c, n) => rows.push(["companies: jobs (most common first)", group, c, String(n + 1)]));
    b.companies.internships.forEach((c, n) => rows.push(["companies: internships (most common first)", group, c, String(n + 1)]));
    const t = b.time_to_job;
    if (t) {
      rows.push(
        ["time to first job", group, "graduates with a job after graduation", String(t.n)],
        ["time to first job", group, "median months", String(t.median_months)],
        ["time to first job", group, "share with a job by graduation", String(t.by_graduation)],
        ["time to first job", group, "share within 6 months", String(t.within_6)],
        ["time to first job", group, "share within 12 months", String(t.within_12)],
      );
    }
    const i = b.internship_to_job;
    if (i) {
      rows.push(["internship to job", group, "people who finished an internship", String(i.interns)]);
      rows.push(["internship to job", group, "share who later got a job", String(i.got_job)]);
      if (i.same_company !== null) rows.push(["internship to job", group, "share hired by the same company", String(i.same_company)]);
    }
  }
  for (const f of d.skills_by_field) {
    rows.push(["top skills", f.field, "people", String(f.n)]);
    for (const s of f.skills) rows.push(["top skills", f.field, s.skill, `${s.share} (lift ${s.lift})`]);
  }
  for (const y of d.outcomes_by_year) {
    for (const k of ["n", "current_job", "past_job", "internship_only", "none_listed"] as const) {
      rows.push(["outcomes by graduation year", y.year, k, String(y[k])]);
    }
  }
  for (const r of d.roles ?? []) {
    if (r.n === null) continue;
    rows.push(["path to your goal", r.name, "people", String(r.n)]);
    for (const s of r.skills) rows.push(["path to your goal", r.name, s.skill, `${s.share} (lift ${s.lift})`]);
  }
  for (const [k, v] of Object.entries(d.quality)) rows.push(["data quality", "all", k, String(v)]);
  return rows;
}
