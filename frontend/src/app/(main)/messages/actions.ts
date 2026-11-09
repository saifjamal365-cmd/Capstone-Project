"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { getMyProfile } from "@/lib/auth";
import { REACTIONS } from "@/lib/constants";
import { createClient } from "@/lib/supabase/server";

/** UC-08 / UC-24: open (or reuse) the chat with someone. `guidance` pre-fills a mentoring request. */
export async function startConversation(otherId: string, guidance = false) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("start_conversation", { other: otherId });
  if (error || !data) redirect(`/profile/${otherId}?error=message`);
  const me = guidance ? await getMyProfile() : null;
  redirect(`/messages/${data}${me && me.stage !== "graduate" ? "?draft=guidance" : ""}`);
}

export type SendState = { error?: string; ok?: number } | undefined;

export async function sendMessage(conversationId: string, _prev: SendState, form: FormData): Promise<SendState> {
  const me = await getMyProfile();
  if (!me) return { error: "Sign in first." };
  const body = String(form.get("body") ?? "").trim();
  if (!body) return { error: "Write a message first." };
  if (body.length > 4000) return { error: "Messages can be up to 4000 characters." };
  const supabase = await createClient();
  const { error } = await supabase.from("messages").insert({ conversation_id: conversationId, sender_id: me.id, body });
  if (error) return { error: "Could not send. Try again." };
  await supabase.rpc("mark_conversation_read", { conv: conversationId });
  refresh();
  return { ok: Date.now() };
}

/** React to a message. The same reaction again removes it; another one replaces it. */
export async function toggleReaction(messageId: string, emoji: string) {
  if (!REACTIONS.includes(emoji)) return;
  const supabase = await createClient();
  await supabase.rpc("toggle_reaction", { msg: messageId, pick: emoji });
  refresh();
}

/** Edit your own message (within 1 hour of sending; the database checks this too). */
export async function editMessage(messageId: string, form: FormData) {
  const body = String(form.get("body") ?? "").trim();
  if (!body || body.length > 4000) return;
  const supabase = await createClient();
  await supabase.rpc("edit_message", { msg: messageId, new_body: body });
  refresh();
}

/** Delete your own message (within 1 hour). It stays in the chat as "This message was deleted". */
export async function deleteMessage(messageId: string) {
  const supabase = await createClient();
  await supabase.rpc("delete_message", { msg: messageId });
  refresh();
}
