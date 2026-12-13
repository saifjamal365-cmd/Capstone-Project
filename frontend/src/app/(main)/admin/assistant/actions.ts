"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export type Person = { id: string; name: string };
export type AssistantAnswer = { chatId: string; reply: string; people: Person[] } | { error: string };

const HISTORY = 12; // earlier messages sent with a new question

/**
 * Asks the Admin Assistant (backend/ai-service, POST /assistant/chat) inside one of the admin's saved chats.
 * With no chatId, a new chat is started. The chat so far is read from the database (each admin sees only their own
 * chats), including the hidden notes on how earlier answers were found, so the assistant can build on them.
 * The question and answer are saved only when the answer arrives. The notes never go to the browser.
 */
export async function askAssistant(chatId: string | null, question: string): Promise<AssistantAnswer> {
  const me = await requireAdmin();
  const url = process.env.AI_SERVICE_URL;
  const key = process.env.AI_SERVICE_KEY;
  if (!url || !key)
    return {
      error: "The AI service is not set up (AI_SERVICE_URL and AI_SERVICE_KEY).",
    };
  const text = typeof question === "string" ? question.trim().slice(0, 2000) : "";
  if (!text) return { error: "Type a question first." };

  const supabase = await createClient();
  let earlier: {
    role: "user" | "assistant";
    content: string;
    notes: string;
  }[] = [];
  if (chatId) {
    const { data, error } = await supabase
      .from("assistant_chat_messages")
      .select("role, content, notes")
      .eq("chat_id", chatId)
      .order("id", { ascending: false })
      .limit(HISTORY);
    if (error) return { error: "This chat could not be opened." };
    earlier = (data ?? []).reverse();
  }

  let body: { reply: string; people?: Person[]; notes?: string };
  try {
    const res = await fetch(`${url}/assistant/chat`, {
      method: "POST",
      headers: { "X-Service-Key": key, "Content-Type": "application/json" },
      body: JSON.stringify({
        admin_id: me.id,
        messages: [...earlier, { role: "user", content: text }],
      }),
      signal: AbortSignal.timeout(90000),
      cache: "no-store",
    });
    if (!res.ok) {
      const detail = ((await res.json().catch(() => null)) as { detail?: unknown } | null)?.detail;
      return {
        error: typeof detail === "string" ? detail : `The assistant answered with an error (${res.status}).`,
      };
    }
    body = await res.json();
  } catch {
    return { error: "The AI service could not be reached. Is it running?" };
  }
  const reply = (body.reply || "").replace(/\*\*/g, "").slice(0, 8000);
  const people = (body.people ?? []).slice(0, 30);

  let id = chatId;
  if (!id) {
    const title = text.length > 80 ? `${text.slice(0, 77)}…` : text;
    const { data, error } = await supabase.from("assistant_chats").insert({ title }).select("id").single();
    if (error || !data) return { error: "The answer arrived but the chat could not be saved." };
    id = data.id as string;
  }
  const { error } = await supabase.from("assistant_chat_messages").insert([
    { chat_id: id, role: "user", content: text, people: [], notes: "" }, // every row names every column
    {
      chat_id: id,
      role: "assistant",
      content: reply,
      people,
      notes: (body.notes ?? "").slice(0, 4000),
    },
  ]);
  if (error) return { error: "The answer arrived but could not be saved to this chat." };
  revalidatePath("/admin/assistant");
  return { chatId: id, reply, people };
}

/** Deletes one of the admin's chats with all its messages. */
export async function deleteAssistantChat(chatId: string): Promise<{ error?: string }> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.from("assistant_chats").delete().eq("id", chatId);
  if (error) return { error: "The chat could not be deleted." };
  revalidatePath("/admin/assistant");
  return {};
}
