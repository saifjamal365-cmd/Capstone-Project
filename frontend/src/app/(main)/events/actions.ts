"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export type EventState = { error?: string } | undefined;

/** UC-17: create an event. Times are entered in Amman time (UTC+3). */
export async function createEvent(_prev: EventState, form: FormData): Promise<EventState> {
  const me = await requireProfile();
  const title = String(form.get("title") ?? "").trim().slice(0, 150);
  const date = String(form.get("date") ?? "");
  const time = String(form.get("time") ?? "");
  const capacity = Number(form.get("capacity")) || null;
  if (title.length < 4) return { error: "Give the event a clear title." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return { error: "Choose a date and time." };
  const startsAt = new Date(`${date}T${time}:00+03:00`);
  if (Number.isNaN(startsAt.getTime()) || startsAt.getTime() < Date.now()) return { error: "The event must be in the future." };
  if (capacity !== null && (capacity < 1 || capacity > 5000)) return { error: "Capacity must be between 1 and 5000." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("events")
    .insert({
      created_by: me.id,
      title,
      description: String(form.get("description") ?? "").trim().slice(0, 3000) || null,
      starts_at: startsAt.toISOString(),
      location: String(form.get("location") ?? "").trim().slice(0, 200) || null,
      capacity,
    })
    .select("id")
    .single();
  if (error || !data) return { error: error?.message ?? "Could not create the event." };
  redirect(`/events/${data.id}`);
}

/** UC-18 / UC-19: register or cancel. Full and past events cannot take new people. */
export async function toggleRsvp(eventId: string) {
  const me = await requireProfile();
  const supabase = await createClient();
  const { data: mine } = await supabase
    .from("event_rsvps")
    .select("event_id")
    .eq("event_id", eventId)
    .eq("profile_id", me.id)
    .maybeSingle();
  if (mine) {
    await supabase.from("event_rsvps").delete().eq("event_id", eventId).eq("profile_id", me.id);
  } else {
    const { data: ev } = await supabase.from("events").select("starts_at, capacity, event_rsvps(count)").eq("id", eventId).single();
    const going = (ev?.event_rsvps as unknown as { count: number }[] | undefined)?.[0]?.count ?? 0;
    if (!ev || new Date(ev.starts_at).getTime() < Date.now() || (ev.capacity && going >= ev.capacity)) {
      redirect(`/events/${eventId}?full=1`);
    }
    await supabase.from("event_rsvps").insert({ event_id: eventId, profile_id: me.id });
  }
  refresh();
}

export async function deleteEvent(eventId: string) {
  const supabase = await createClient();
  await supabase.from("events").delete().eq("id", eventId);
  redirect("/events");
}
