// Database reads used by the pages. Server only. Row-level security decides what each user may see.
import { POST_MEDIA_BUCKET } from "@/lib/attachments";
import { createClient } from "@/lib/supabase/server";
import { currentRole } from "@/lib/format";
import type { CurrentRole, Experience, FullProfile, MyProfile, PrivateFields, ProfileSummary, Stage } from "@/lib/types";

const SUMMARY = "id, full_name, headline, stage, major, graduation_year";
const EXP_LITE = "experiences(title, type, start_date, end_date, companies(name))";

type ExpLite = Pick<Experience, "title" | "type" | "start_date" | "end_date" | "companies">;
export type PersonCard = ProfileSummary & { role: CurrentRole };

function toCard(row: ProfileSummary & { experiences?: ExpLite[] }): PersonCard {
  const { experiences, ...rest } = row;
  return { ...rest, role: currentRole(experiences ?? []) };
}

/** Keep only letters, digits, spaces and a few safe symbols (the text goes into a PostgREST filter). */
function safe(text: string) {
  return text.replace(/[^\p{L}\p{N} .+#-]/gu, " ").trim().slice(0, 60);
}

/** UC-05: a restricted profile only shows its basics, unless you are the owner, an admin, or already talking with them. */
export async function getProfile(id: string): Promise<FullProfile | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const supabase = await createClient();
  const { data: full } = await supabase.rpc("can_see_full_profile", { target: id });
  if (full === false) {
    const { data } = await supabase
      .from("profiles")
      .select(`${SUMMARY}, auth_user_id, verification, restricted`)
      .eq("id", id)
      .maybeSingle();
    if (!data) return null;
    return {
      ...(data as Pick<FullProfile, "id" | "full_name" | "headline" | "stage" | "major" | "graduation_year" | "auth_user_id" | "verification" | "restricted">),
      bio: null,
      linkedin_url: null,
      open_to_mentor: false,
      seeking_mentor: false,
      mentor_topics: [],
      career_goal: null,
      experiences: [],
      projects: [],
      milestones: [],
      profile_skills: [],
      limited: true,
    };
  }
  const [{ data }, { data: priv }] = await Promise.all([
    supabase
    .from("profiles")
    .select(
      `${SUMMARY}, auth_user_id, open_to_mentor, seeking_mentor, mentor_topics, verification, restricted,
       experiences(id, title, type, start_date, end_date, description, companies(name)),
       projects(id, title, description, technologies),
       milestones(id, type, title, description, happened_on),
       profile_skills(skills(name))`,
    )
    .eq("id", id)
    .maybeSingle(),
    supabase.rpc("profile_private", { targets: [id] }),
  ]);
  if (!data) return null;
  const extra = ((priv ?? []) as PrivateFields[])[0];
  return {
    ...data,
    bio: extra?.bio ?? null,
    linkedin_url: extra?.linkedin_url ?? null,
    career_goal: extra?.career_goal ?? null,
  } as unknown as FullProfile;
}

export type PeopleFilters = {
  q?: string;
  stage?: string;
  major?: string;
  year?: string;
  skill?: string;
  company?: string;
  mode?: string;
  page?: number;
};

export const PAGE_SIZE = 20;

/** The filter part of a people search (shared by normal search and search by meaning). */
function peopleQuery(supabase: Awaited<ReturnType<typeof createClient>>, f: PeopleFilters) {
  const skill = f.skill ? safe(f.skill) : "";
  const company = f.company ? safe(f.company) : "";
  const select = [
    SUMMARY,
    company
      ? "experiences!inner(title, type, start_date, end_date, companies!inner(name))"
      : EXP_LITE,
    skill ? "profile_skills!inner(skills!inner(name))" : null,
  ]
    .filter(Boolean)
    .join(", ");

  let query = supabase.from("profiles").select(select, { count: "exact" });
  if (f.stage && ["student", "intern", "graduate"].includes(f.stage)) query = query.eq("stage", f.stage as Stage);
  if (f.major) query = query.eq("major", f.major);
  if (f.year && /^\d{4}$/.test(f.year)) query = query.eq("graduation_year", Number(f.year));
  if (skill) query = query.ilike("profile_skills.skills.name", skill);
  if (company) query = query.ilike("experiences.companies.name", `%${company}%`);
  return query; // not awaited here: the caller adds its own parts first
}

type CardRow = ProfileSummary & { experiences?: ExpLite[] };

export async function searchPeople(f: PeopleFilters) {
  let query = peopleQuery(await createClient(), f);
  const q = f.q ? safe(f.q) : "";
  if (q) query = query.or(`full_name.ilike.%${q}%,headline.ilike.%${q}%,major.ilike.%${q}%`);
  const page = Math.max(1, f.page ?? 1);
  const { data, count, error } = await query
    .order("full_name")
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as unknown as CardRow[];
  return { people: rows.map(toCard), total: count ?? 0, page };
}

export const MEANING_LIMIT = 20;
export type MeaningCard = PersonCard & { similarity: number };

/**
 * Smart search: the AI service finds the profiles closest in meaning to a sentence ("people who built chatbots"),
 * then the cards are read with the member's own access rules and the other filters, in the service's order.
 * Returns null if the service is off, still starting, or slow, so the page can fall back to normal search.
 */
export async function searchByMeaning(f: PeopleFilters): Promise<MeaningCard[] | null> {
  const url = process.env.AI_SERVICE_URL;
  const key = process.env.AI_SERVICE_KEY;
  const q = f.q?.trim().slice(0, 200) ?? "";
  if (!url || !key || q.length < 3) return null;
  let hits: { id: string; similarity: number }[];
  try {
    // With other filters on, ask for more so that enough are left after filtering.
    const filtered = Boolean(f.stage || f.major || f.year || f.skill || f.company);
    const limit = String(filtered ? 50 : MEANING_LIMIT);
    const res = await fetch(`${url}/search?${new URLSearchParams({ q, limit })}`, {
      method: "POST",
      headers: { "X-Service-Key": key },
      signal: AbortSignal.timeout(6000),
      cache: "no-store",
    });
    if (!res.ok) return null;
    hits = ((await res.json()) as { results: { id: string; similarity: number }[] }).results;
  } catch {
    return null;
  }
  if (!hits.length) return [];
  const { data, error } = await peopleQuery(await createClient(), f).in("id", hits.map((h) => h.id));
  if (error) throw new Error(error.message);
  const byId = new Map(((data ?? []) as unknown as CardRow[]).map((r) => [r.id, r]));
  return hits
    .flatMap((h) => {
      const r = byId.get(h.id);
      return r ? [{ ...toCard(r), similarity: h.similarity }] : [];
    })
    .slice(0, MEANING_LIMIT);
}

export async function getMajors(): Promise<string[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("profiles").select("major").not("major", "is", null);
  return [...new Set((data ?? []).map((r) => r.major as string))].sort();
}

export async function getStageCounts() {
  const supabase = await createClient();
  const stages: Stage[] = ["student", "intern", "graduate"];
  const counts = await Promise.all(
    stages.map((s) => supabase.from("profiles").select("id", { count: "exact", head: true }).eq("stage", s)),
  );
  return Object.fromEntries(stages.map((s, i) => [s, counts[i].count ?? 0])) as Record<Stage, number>;
}

export async function getMySkills(profileId: string): Promise<string[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("profile_skills").select("skills(name)").eq("profile_id", profileId);
  return ((data ?? []) as unknown as { skills: { name: string } | null }[])
    .map((r) => r.skills?.name)
    .filter((n): n is string => !!n);
}

// ---------- Mentor suggestions: simple rules, used when the AI service (getSmartSuggestions) is not reachable ----------

export type MentorMatch = PersonCard & { score: number; reasons: string[]; open_to_mentor: boolean };

export async function getMentorSuggestions(me: MyProfile, limit = 12): Promise<MentorMatch[]> {
  const supabase = await createClient();
  const mySkills = new Set((await getMySkills(me.id)).map((s) => s.toLowerCase()));
  // a match needs a whole target role ("data scientist") or 2+ meaningful words from the goal
  // "Data Scientist / AI Engineer" (a Path to your goal role) counts as two phrases
  const targetPhrases = me.target_roles.flatMap((r) => r.toLowerCase().split("/")).map((r) => r.trim()).filter(Boolean);
  const STOP = new Set(["become", "want", "work", "working", "with", "the", "and", "for", "job", "role", "career", "company", "field"]);
  const goalWords = [
    ...new Set((me.career_goal ?? "").toLowerCase().split(/[^a-z0-9+#]+/).filter((w) => w.length > 2 && !STOP.has(w))),
  ];

  const { data } = await supabase
    .from("profiles")
    .select(`${SUMMARY}, open_to_mentor, ${EXP_LITE}, profile_skills(skills(name))`)
    .in("stage", ["graduate", "intern"])
    .neq("id", me.id)
    .limit(1000);

  type Row = ProfileSummary & {
    open_to_mentor: boolean;
    experiences: ExpLite[];
    profile_skills: { skills: { name: string } | null }[];
  };
  const thisYear = new Date().getFullYear();

  const scored = ((data ?? []) as unknown as Row[]).map((r) => {
    const reasons: string[] = [];
    let score = 0;
    if (me.major && r.major === me.major) {
      score += 3;
      reasons.push(`Same major: ${r.major}`);
    }
    const shared = r.profile_skills
      .map((ps) => ps.skills?.name)
      .filter((n): n is string => !!n && mySkills.has(n.toLowerCase()));
    if (shared.length) {
      score += Math.min(shared.length, 5);
      reasons.push(`${shared.length} shared skill${shared.length > 1 ? "s" : ""}: ${shared.slice(0, 3).join(", ")}`);
    }
    const role = currentRole(r.experiences);
    const roleText = `${role?.title ?? ""} ${r.headline ?? ""}`.toLowerCase();
    const wordHits = goalWords.filter((w) => new RegExp(`\\b${w.replace(/[+#]/g, "\\$&")}\\b`).test(roleText));
    if (targetPhrases.some((t) => roleText.includes(t)) || wordHits.length >= 2) {
      score += 3;
      reasons.push("Works in the role you are aiming for");
    }
    if (role && role.type === "job") {
      score += 1;
      reasons.push(role.company ? `Works at ${role.company}` : `Works as ${role.title}`);
    }
    if (r.open_to_mentor) {
      score += 2;
      reasons.push("Open to mentoring");
    }
    if (r.graduation_year && thisYear - r.graduation_year <= 4) score += 1;
    // strongest reason first: target role, shared skills, mentoring, workplace, major
    const rank = (s: string) =>
      ["Works in the role", "shared skill", "Open to", "Works ", "Same major"].findIndex((k) => s.includes(k));
    reasons.sort((a, b) => rank(a) - rank(b));
    return {
      id: r.id,
      full_name: r.full_name,
      headline: r.headline,
      stage: r.stage,
      major: r.major,
      graduation_year: r.graduation_year,
      open_to_mentor: r.open_to_mentor,
      role,
      score,
      reasons,
    };
  });

  return scored
    .filter((m) => m.score >= 3)
    .sort((a, b) => b.score - a.score || a.full_name.localeCompare(b.full_name))
    .slice(0, limit);
}

// ---------- Feed ----------

export type FeedComment = {
  id: string;
  body: string;
  created_at: string;
  edited_at: string | null;
  author: Pick<ProfileSummary, "id" | "full_name" | "stage"> | null;
};

export type FeedAttachment = {
  id: string;
  path: string;
  kind: "image" | "video" | "file";
  mime: string;
  name: string;
  size: number;
  position: number;
  url: string | null; // a short-lived signed link; the files are private to signed-in members
};

export type FeedPost = {
  id: string;
  body: string;
  type: string;
  created_at: string;
  edited_at: string | null;
  author: ProfileSummary | null;
  post_likes: { count: number }[];
  comments: FeedComment[];
  attachments: FeedAttachment[];
  liked: boolean;
};

export const POST_TYPES = ["general", "achievement", "tip", "story", "teammate_request"] as const;

export async function getFeed(opts: { meId: string; type?: string; authorId?: string; limit?: number }): Promise<FeedPost[]> {
  const supabase = await createClient();
  let query = supabase
    .from("posts")
    .select(
      `id, body, type, created_at, edited_at, author:profiles!posts_author_id_fkey(${SUMMARY}), post_likes(count),
       comments:post_comments(id, body, created_at, edited_at, author:profiles(id, full_name, stage)),
       attachments:post_attachments(id, path, kind, mime, name, size, position)`,
    )
    .order("created_at", { ascending: false })
    .order("created_at", { referencedTable: "post_comments", ascending: true })
    .order("position", { referencedTable: "post_attachments", ascending: true })
    .limit(opts.limit ?? 30);
  if (opts.type && (POST_TYPES as readonly string[]).includes(opts.type)) query = query.eq("type", opts.type);
  if (opts.authorId) query = query.eq("author_id", opts.authorId);
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  const posts = (data ?? []) as unknown as Omit<FeedPost, "liked">[];
  // One request signs the links for every picture, video and file on this page (valid for one hour).
  const paths = posts.flatMap((p) => p.attachments.map((a) => a.path));
  const urls = new Map<string, string>();
  if (paths.length) {
    const { data: signed } = await supabase.storage.from(POST_MEDIA_BUCKET).createSignedUrls(paths, 3600);
    for (const s of signed ?? []) if (s.path && s.signedUrl) urls.set(s.path, s.signedUrl);
  }
  for (const p of posts) p.attachments = p.attachments.map((a) => ({ ...a, url: urls.get(a.path) ?? null }));
  const { data: mine } = posts.length
    ? await supabase.from("post_likes").select("post_id").eq("profile_id", opts.meId).in("post_id", posts.map((p) => p.id))
    : { data: [] };
  const liked = new Set((mine ?? []).map((r) => r.post_id as string));
  return posts.map((p) => ({ ...p, liked: liked.has(p.id) }));
}

// ---------- Header counts ----------

export async function getNavCounts(meId: string) {
  const supabase = await createClient();
  const [inbox, notes] = await Promise.all([
    supabase.rpc("my_inbox"),
    supabase.from("notifications").select("id", { count: "exact", head: true }).eq("profile_id", meId).eq("is_read", false).neq("type", "message"),
  ]);
  const messages = ((inbox.data ?? []) as { unread: number }[]).filter((c) => c.unread > 0).length;
  return { messages, notifications: notes.count ?? 0 };
}

// ---------- Smart suggestions from the AI service (UC-15) ----------

export type Suggestion = PersonCard & { score: number; reasons: string[] };
type AiSuggestion = { id: string; score: number; reasons: string[] };

/** Asks the Python AI service (backend/ai-service) to rank people. Returns null if it is off or slow. */
async function askAiService(profileId: string, limit: number): Promise<AiSuggestion[] | null> {
  const url = process.env.AI_SERVICE_URL;
  const key = process.env.AI_SERVICE_KEY;
  if (!url || !key) return null;
  try {
    const res = await fetch(`${url}/suggestions/${profileId}?limit=${limit}`, {
      method: "POST",
      headers: { "X-Service-Key": key },
      signal: AbortSignal.timeout(4000),
      cache: "no-store",
    });
    if (!res.ok) return null;
    return ((await res.json()) as { suggestions: AiSuggestion[] }).suggestions;
  } catch {
    return null;
  }
}

/**
 * Mentors for students and interns, people to help for graduates.
 * The AI service ranks them; the person cards are then read with the member's own access rules.
 * If the service cannot be reached, the simple rules in this file are used instead.
 */
export async function getSmartSuggestions(me: MyProfile, limit = 20): Promise<{ people: Suggestion[]; source: "ai" | "rules" }> {
  const ai = await askAiService(me.id, limit);
  if (!ai) {
    const people = me.stage === "graduate" ? await getMenteeSuggestions(me, limit) : await getMentorSuggestions(me, limit);
    return { people, source: "rules" };
  }
  if (!ai.length) return { people: [], source: "ai" };
  const supabase = await createClient();
  const { data } = await supabase.from("profiles").select(`${SUMMARY}, ${EXP_LITE}`).in("id", ai.map((s) => s.id));
  type Row = ProfileSummary & { experiences: ExpLite[] };
  const byId = new Map(((data ?? []) as unknown as Row[]).map((r) => [r.id, r]));
  const people = ai.flatMap((s) => {
    const r = byId.get(s.id);
    if (!r) return [];
    const { experiences, ...summary } = r;
    return [{ ...summary, role: currentRole(experiences), score: s.score, reasons: s.reasons }];
  });
  return { people, source: "ai" };
}

// ---------- Mentees for graduates (UC-15 from the graduate side) ----------

export type MenteeMatch = PersonCard & { score: number; reasons: string[]; seeking_mentor: boolean };

/** Students and interns a graduate could help: same major, shared skills, and people asking for a mentor first. */
export async function getMenteeSuggestions(me: MyProfile, limit = 12): Promise<MenteeMatch[]> {
  const supabase = await createClient();
  const mySkills = new Set((await getMySkills(me.id)).map((s) => s.toLowerCase()));
  const myTopics = new Set(me.mentor_topics.map((t) => t.toLowerCase()));
  const { data } = await supabase
    .from("profiles")
    .select(`${SUMMARY}, seeking_mentor, mentor_topics, ${EXP_LITE}, profile_skills(skills(name))`)
    .in("stage", ["student", "intern"])
    .neq("id", me.id)
    .limit(1000);
  type Row = ProfileSummary & {
    seeking_mentor: boolean;
    mentor_topics: string[];
    experiences: ExpLite[];
    profile_skills: { skills: { name: string } | null }[];
  };
  return ((data ?? []) as unknown as Row[])
    .map((r) => {
      const reasons: string[] = [];
      let score = 0;
      if (r.seeking_mentor) {
        score += 3;
        reasons.push("Looking for a mentor");
      }
      if (me.major && r.major === me.major) {
        score += 3;
        reasons.push(`Same major: ${r.major}`);
      }
      const shared = r.profile_skills
        .map((ps) => ps.skills?.name)
        .filter((n): n is string => !!n && mySkills.has(n.toLowerCase()));
      if (shared.length) {
        score += Math.min(shared.length, 5);
        reasons.push(`${shared.length} shared skill${shared.length > 1 ? "s" : ""}: ${shared.slice(0, 3).join(", ")}`);
      }
      const topics = r.mentor_topics.filter((t) => myTopics.has(t.toLowerCase()));
      if (topics.length) {
        score += 1;
        reasons.push(`Wants help with ${topics.slice(0, 2).join(", ").toLowerCase()}`);
      }
      return {
        id: r.id,
        full_name: r.full_name,
        headline: r.headline,
        stage: r.stage,
        major: r.major,
        graduation_year: r.graduation_year,
        seeking_mentor: r.seeking_mentor,
        role: currentRole(r.experiences),
        score,
        reasons,
      };
    })
    .filter((m) => m.score >= 3)
    .sort((a, b) => b.score - a.score || a.full_name.localeCompare(b.full_name))
    .slice(0, limit);
}
