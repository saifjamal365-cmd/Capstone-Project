"use server";

import { refresh } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export type EditKind = "post" | "comment" | "question" | "answer";
export type EditState = { error?: string; done?: number } | undefined;

/** Fix your own post, comment, question or answer. The database checks it is yours and keeps the limits. */
export async function editContent(kind: EditKind, id: string, _prev: EditState, form: FormData): Promise<EditState> {
  const body = String(form.get("body") ?? "");
  const title = form.has("title") ? String(form.get("title") ?? "") : null;
  if (!body.trim() && kind !== "question") return { error: "Write something first." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("edit_my_content", { kind, target: id, new_body: body, new_title: title });
  if (error) return { error: error.message };
  refresh();
  return { done: Date.now() };
}
