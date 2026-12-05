"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { findSimilarQuestions, type SimilarQuestion } from "@/lib/qa";
import { splitList } from "@/lib/skills";
import { createClient } from "@/lib/supabase/server";

export type AskState = { error?: string } | undefined;

/** UC-10: ask a question, optionally without showing my name. */
export async function askQuestion(_prev: AskState, form: FormData): Promise<AskState> {
  const me = await requireProfile();
  const title = String(form.get("title") ?? "").trim();
  if (title.length < 10) return { error: "Write a clear question (at least 10 characters)." };
  if (title.length > 200) return { error: "Keep the question under 200 characters. Put details below." };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("questions")
    .insert({
      author_id: me.id,
      title,
      body: String(form.get("body") ?? "").trim().slice(0, 4000) || null,
      tags: splitList(form.get("tags"), 5).map((t) => t.toLowerCase()),
      is_anonymous: form.get("anonymous") === "on",
    })
    .select("id")
    .single();
  if (error || !data) return { error: error?.message ?? "Could not post the question." };
  redirect(`/questions/${data.id}`);
}

/** While a member types a new question: questions already asked that mean the same (null = not available now). */
export async function similarToDraft(title: string, body: string): Promise<SimilarQuestion[] | null> {
  await requireProfile();
  if (typeof title !== "string" || title.trim().length < 10) return [];
  return findSimilarQuestions({ title: title.slice(0, 200), body: typeof body === "string" ? body.slice(0, 4000) : null });
}

/** UC-11: answer a question. */
export async function answerQuestion(questionId: string, form: FormData) {
  const me = await requireProfile();
  const body = String(form.get("body") ?? "").trim().slice(0, 4000);
  if (body.length < 2) return;
  const supabase = await createClient();
  await supabase.from("answers").insert({ question_id: questionId, author_id: me.id, body });
  refresh();
}

/** UC-12: the person who asked marks the most helpful answer. */
export async function acceptAnswer(answerId: string) {
  const supabase = await createClient();
  await supabase.rpc("accept_answer", { answer: answerId });
  refresh();
}

export async function deleteAnswer(answerId: string) {
  const supabase = await createClient();
  await supabase.from("answers").delete().eq("id", answerId);
  refresh();
}

export async function deleteQuestion(questionId: string) {
  const supabase = await createClient();
  await supabase.from("questions").delete().eq("id", questionId);
  redirect("/questions");
}
