"use server";

import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { COACHES, type CoachInfo } from "./coaches";

export type CoachStart = { sessionId: string; liveUrl: string; coach: CoachInfo } | { error: string };

/**
 * Starts a practice interview (backend/ai-service, POST /coach/sessions) and returns the address the browser uses
 * for the live voice connection. The ticket in it works once, for 10 minutes, and only for this member's session.
 */
export async function startCoach(input: { coach: string; role: string; minutes: number }): Promise<CoachStart> {
  const me = await requireProfile();
  const url = process.env.AI_SERVICE_URL;
  const key = process.env.AI_SERVICE_KEY;
  if (!url || !key) return { error: "The AI service is not set up (AI_SERVICE_URL and AI_SERVICE_KEY)." };
  const coach = COACHES.find((c) => c.id === input.coach);
  const role = String(input.role ?? "").replace(/\s+/g, " ").trim();
  const minutes = [5, 10, 15].includes(Number(input.minutes)) ? Number(input.minutes) : 10;
  if (!coach) return { error: "Choose a coach." };
  if (role.length < 2 || role.length > 80) return { error: "Write the job you are practising for (2 to 80 characters)." };
  try {
    const res = await fetch(`${url}/coach/sessions`, {
      method: "POST",
      headers: { "X-Service-Key": key, "Content-Type": "application/json" },
      body: JSON.stringify({ profile_id: me.id, coach: coach.id, role, minutes }),
      signal: AbortSignal.timeout(30000),
      cache: "no-store",
    });
    if (!res.ok) {
      const detail = ((await res.json().catch(() => null)) as { detail?: unknown } | null)?.detail;
      return { error: typeof detail === "string" ? detail : `The coach could not start (${res.status}).` };
    }
    const body = (await res.json()) as { session_id: string; ticket: string; coach: CoachInfo };
    // The browser talks to the AI service directly (a WebSocket); in production that is its public address.
    const base = (process.env.AI_SERVICE_PUBLIC_URL || url).replace(/^http/, "ws").replace(/\/$/, "");
    return {
      sessionId: body.session_id,
      liveUrl: `${base}/coach/live?ticket=${encodeURIComponent(body.ticket)}`,
      coach: body.coach,
    };
  } catch {
    return { error: "The AI service could not be reached. Is it running?" };
  }
}

export async function deleteCoachSession(formData: FormData): Promise<void> {
  await requireProfile();
  const id = String(formData.get("id") ?? "");
  const supabase = await createClient();
  await supabase.from("coach_sessions").delete().eq("id", id); // the database lets members delete only their own
  redirect("/coach");
}
