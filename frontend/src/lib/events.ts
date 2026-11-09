// Events (UC-17/18/19). All dates are shown in Amman time.
import { createClient } from "@/lib/supabase/server";

export const TZ = "Asia/Amman";

export type EventItem = {
  id: string;
  title: string;
  description: string | null;
  starts_at: string;
  location: string | null;
  capacity: number | null;
  created_by: string;
  going: number;
  mine: boolean;
};

export async function listEvents(meId: string, from: Date, to: Date): Promise<EventItem[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("events")
    .select("id, title, description, starts_at, location, capacity, created_by, event_rsvps(profile_id)")
    .gte("starts_at", from.toISOString())
    .lt("starts_at", to.toISOString())
    .order("starts_at");
  if (error) throw new Error(error.message);
  return ((data ?? []) as unknown as (Omit<EventItem, "going" | "mine"> & { event_rsvps: { profile_id: string }[] })[]).map(
    ({ event_rsvps, ...e }) => ({ ...e, going: event_rsvps.length, mine: event_rsvps.some((r) => r.profile_id === meId) }),
  );
}

/** Parts of a date as seen in Amman: { y, m (1-12), d, weekday (0 = Sunday) }. */
export function ammanParts(d: Date) {
  const f = new Intl.DateTimeFormat("en-US", { timeZone: TZ, year: "numeric", month: "numeric", day: "numeric", weekday: "short" });
  const p = Object.fromEntries(f.formatToParts(d).map((x) => [x.type, x.value]));
  return {
    y: Number(p.year),
    m: Number(p.month),
    d: Number(p.day),
    weekday: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday!),
  };
}

/** Midnight Amman time (UTC+3, no daylight saving since 2022) of a calendar day. */
export function ammanMidnight(y: number, m: number, d: number) {
  return new Date(Date.UTC(y, m - 1, d) - 3 * 3600 * 1000);
}

export function eventDate(iso: string, opts: Intl.DateTimeFormatOptions) {
  return new Date(iso).toLocaleString("en-GB", { timeZone: TZ, ...opts });
}

/** True when the time has already passed (checked on the server at request time). */
export function isPast(iso: string) {
  return new Date(iso).getTime() < Date.now();
}
