// Q&A reads (UC-10/11/12). Names of anonymous askers never leave the database: we read the questions_public view.
import { createClient } from "@/lib/supabase/server";
import type { ProfileSummary } from "@/lib/types";

export type QuestionItem = {
  id: string;
  author_id: string | null;
  title: string;
  body: string | null;
  tags: string[];
  is_anonymous: boolean;
  created_at: string;
  edited_at?: string | null;
  author: ProfileSummary | null;
  answers: number;
  accepted: boolean;
};

const PERSON = "id, full_name, headline, stage, major, graduation_year";

async function people(ids: string[]) {
  if (!ids.length) return new Map<string, ProfileSummary>();
  const supabase = await createClient();
  const { data } = await supabase.from("profiles").select(PERSON).in("id", [...new Set(ids)]);
  return new Map(((data ?? []) as ProfileSummary[]).map((p) => [p.id, p]));
}

export async function listQuestions(f: { q?: string; tag?: string; tab?: string; meId: string }): Promise<QuestionItem[]> {
  const supabase = await createClient();
  let query = supabase.from("questions_public").select("id, author_id, title, body, tags, is_anonymous, created_at");
  const q = (f.q ?? "").replace(/[^\p{L}\p{N} .+#-]/gu, " ").trim().slice(0, 60);
  if (q) query = query.or(`title.ilike.%${q}%,body.ilike.%${q}%`);
  if (f.tag) query = query.contains("tags", [f.tag.toLowerCase().slice(0, 40)]);
  if (f.tab === "mine") {
    // my own questions, anonymous ones included (the questions table only shows me my own rows)
    const { data: mine } = await supabase.from("questions").select("id").eq("author_id", f.meId);
    query = query.in("id", (mine ?? []).map((r) => r.id as string).concat("00000000-0000-0000-0000-000000000000"));
  }
  const { data, error } = await query.order("created_at", { ascending: false }).limit(50);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as Omit<QuestionItem, "author" | "answers" | "accepted">[];

  const count = await answerCounts(rows.map((r) => r.id));
  const authors = await people(rows.map((r) => r.author_id).filter((x): x is string => !!x));
  const items = rows.map((r) => ({
    ...r,
    author: r.author_id ? (authors.get(r.author_id) ?? null) : null,
    answers: count.get(r.id)?.n ?? 0,
    accepted: count.get(r.id)?.accepted ?? false,
  }));
  return f.tab === "unanswered" ? items.filter((i) => i.answers === 0) : items;
}

/** How many answers each question has, and whether one was accepted. */
async function answerCounts(ids: string[]) {
  const count = new Map<string, { n: number; accepted: boolean }>();
  if (!ids.length) return count;
  const supabase = await createClient();
  const { data } = await supabase.from("answers").select("question_id, is_accepted").in("question_id", ids);
  for (const a of (data ?? []) as { question_id: string; is_accepted: boolean }[]) {
    const c = count.get(a.question_id) ?? { n: 0, accepted: false };
    c.n += 1;
    c.accepted ||= a.is_accepted;
    count.set(a.question_id, c);
  }
  return count;
}

export type SimilarQuestion = { id: string; title: string; answers: number; accepted: boolean; similarity: number };

/**
 * Questions already asked that mean the same as this one. The AI service compares meaning (sentence embeddings)
 * and returns only ids; the questions are then read here through questions_public, so anonymous askers stay hidden.
 * Returns null if the service is off, still starting, or slow.
 */
export async function findSimilarQuestions(input: {
  title: string;
  body?: string | null;
  exclude?: string;
  limit?: number;
}): Promise<SimilarQuestion[] | null> {
  const url = process.env.AI_SERVICE_URL;
  const key = process.env.AI_SERVICE_KEY;
  const title = input.title.trim().slice(0, 200);
  if (!url || !key || title.length < 10) return null;
  let hits: { id: string; similarity: number }[];
  try {
    const res = await fetch(`${url}/questions/similar`, {
      method: "POST",
      headers: { "X-Service-Key": key, "Content-Type": "application/json" },
      body: JSON.stringify({
        title,
        body: input.body?.slice(0, 4000) || null,
        exclude: input.exclude ?? null,
        limit: input.limit ?? 5,
      }),
      signal: AbortSignal.timeout(4000),
      cache: "no-store",
    });
    if (!res.ok) return null;
    hits = ((await res.json()) as { results: { id: string; similarity: number }[] }).results;
  } catch {
    return null;
  }
  if (!hits.length) return [];
  const supabase = await createClient();
  const ids = hits.map((h) => h.id);
  const [{ data }, count] = await Promise.all([
    supabase.from("questions_public").select("id, title").in("id", ids),
    answerCounts(ids),
  ]);
  const titles = new Map(((data ?? []) as { id: string; title: string }[]).map((r) => [r.id, r.title]));
  return hits.flatMap((h) => {
    const t = titles.get(h.id);
    if (!t) return [];
    return [{ id: h.id, title: t, similarity: h.similarity, answers: count.get(h.id)?.n ?? 0, accepted: count.get(h.id)?.accepted ?? false }];
  });
}

export async function popularTags(): Promise<string[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("questions_public").select("tags").limit(300);
  const n = new Map<string, number>();
  for (const r of (data ?? []) as { tags: string[] }[]) for (const t of r.tags) n.set(t, (n.get(t) ?? 0) + 1);
  return [...n.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([t]) => t);
}

export type AnswerItem = {
  id: string;
  body: string;
  is_accepted: boolean;
  edited_at?: string | null;
  created_at: string;
  author: ProfileSummary | null;
};

export async function getQuestion(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const supabase = await createClient();
  const { data: q } = await supabase
    .from("questions_public")
    .select("id, author_id, title, body, tags, is_anonymous, created_at, edited_at")
    .eq("id", id)
    .maybeSingle();
  if (!q) return null;
  const [{ data: ans }, { data: iAsked }] = await Promise.all([
    supabase.from("answers").select("id, body, is_accepted, created_at, edited_at, author_id").eq("question_id", id).order("created_at"),
    supabase.rpc("i_asked", { q: id }),
  ]);
  const answers = (ans ?? []) as (Omit<AnswerItem, "author"> & { author_id: string })[];
  const who = await people([...answers.map((a) => a.author_id), ...(q.author_id ? [q.author_id as string] : [])]);
  return {
    question: { ...(q as Omit<QuestionItem, "author" | "answers" | "accepted">), author: q.author_id ? (who.get(q.author_id as string) ?? null) : null },
    answers: answers
      .map((a) => ({ ...a, author: who.get(a.author_id) ?? null }))
      .sort((a, b) => Number(b.is_accepted) - Number(a.is_accepted)),
    iAsked: !!iAsked,
  };
}
