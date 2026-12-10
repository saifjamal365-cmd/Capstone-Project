"use server";

import { requireAdmin } from "@/lib/auth";

export type ChatTurn = { role: "user" | "assistant"; content: string };
export type AssistantStep = { tool: string; args: Record<string, unknown>; result: string };
export type AssistantAnswer =
  | { reply: string; steps: AssistantStep[]; people: { id: string; name: string }[] }
  | { error: string };

/**
 * Sends the chat so far to the Admin Assistant (backend/ai-service, POST /assistant/chat).
 * Only admins can call it; the AI service checks the admin again and logs each question.
 */
export async function askAssistant(turns: ChatTurn[]): Promise<AssistantAnswer> {
  const me = await requireAdmin();
  const url = process.env.AI_SERVICE_URL;
  const key = process.env.AI_SERVICE_KEY;
  if (!url || !key) return { error: "The AI service is not set up (AI_SERVICE_URL and AI_SERVICE_KEY)." };
  const messages = (Array.isArray(turns) ? turns : [])
    .filter((t) => (t?.role === "user" || t?.role === "assistant") && typeof t.content === "string" && t.content.trim())
    .slice(-12)
    .map((t) => ({ role: t.role, content: t.content.trim().slice(0, 4000) }));
  if (messages.at(-1)?.role !== "user") return { error: "Type a question first." };
  try {
    const res = await fetch(`${url}/assistant/chat`, {
      method: "POST",
      headers: { "X-Service-Key": key, "Content-Type": "application/json" },
      body: JSON.stringify({ admin_id: me.id, messages }),
      signal: AbortSignal.timeout(90000),
      cache: "no-store",
    });
    if (!res.ok) {
      const detail = ((await res.json().catch(() => null)) as { detail?: unknown } | null)?.detail;
      return { error: typeof detail === "string" ? detail : `The assistant answered with an error (${res.status}).` };
    }
    const body = (await res.json()) as Extract<AssistantAnswer, { reply: string }>;
    return { reply: body.reply, steps: body.steps ?? [], people: body.people ?? [] };
  } catch {
    return { error: "The AI service could not be reached. Is it running?" };
  }
}
