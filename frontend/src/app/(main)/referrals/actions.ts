"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export type ReferralState = { error?: string } | undefined;

/**
 * UC-28: students and interns ask a graduate for a referral; graduates offer one to a student or intern.
 * The other person gets a notification and can accept or decline.
 */
export async function createReferral(toId: string, _prev: ReferralState, form: FormData): Promise<ReferralState> {
  const me = await requireProfile();
  const supabase = await createClient();
  const { data: other } = await supabase.from("profiles").select("id, stage").eq("id", toId).maybeSingle();
  if (!other || other.id === me.id) return { error: "This person cannot receive referrals." };
  const offering = me.stage === "graduate";
  if (offering && other.stage === "graduate") return { error: "Graduates offer referrals to students and interns." };
  if (!offering && other.stage !== "graduate") return { error: "You can ask graduates for referrals." };

  const position = String(form.get("position") ?? "").trim().slice(0, 150);
  const companyName = String(form.get("company") ?? "").trim().slice(0, 120);
  const note = String(form.get("note") ?? "").trim().slice(0, 1500);
  if (position.length < 2) return { error: "Write the position." };
  if (note.length < 10) return { error: offering ? "Add a short note about the opportunity." : "Tell them briefly why you are a good fit." };

  let companyId: string | null = null;
  if (companyName) {
    const { data: found } = await supabase.from("companies").select("id").ilike("name", companyName).limit(1).maybeSingle();
    companyId = (found?.id as string | undefined) ?? null;
    if (!companyId) {
      const { data: made } = await supabase.from("companies").insert({ name: companyName }).select("id").single();
      companyId = (made?.id as string | undefined) ?? null;
    }
  }

  const { error } = await supabase.from("referrals").insert({
    requester_id: offering ? toId : me.id,
    referrer_id: offering ? me.id : toId,
    company_id: companyId,
    position,
    note,
    status: offering ? "offered" : "requested",
  });
  if (error) return { error: error.message };
  redirect("/referrals?sent=1");
}

/** Accept or decline. Only the person who did not start it answers (checked here and by row-level security). */
export async function answerReferral(id: string, accept: boolean) {
  const me = await requireProfile();
  const supabase = await createClient();
  const { data: r } = await supabase.from("referrals").select("requester_id, referrer_id, status").eq("id", id).maybeSingle();
  if (!r) return;
  const waitingOnMe =
    (r.status === "requested" && r.referrer_id === me.id) || (r.status === "offered" && r.requester_id === me.id);
  if (!waitingOnMe) return;
  await supabase.from("referrals").update({ status: accept ? "accepted" : "declined" }).eq("id", id);
  refresh();
}
