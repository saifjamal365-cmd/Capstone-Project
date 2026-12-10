import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { Icon } from "@/components/icons";
import { Avatar, StageBadge } from "@/components/people";
import { SubmitButton } from "@/components/submit-button";
import { FormError } from "@/components/ui";
import { requireProfile } from "@/lib/auth";
import { eventDate, isPast } from "@/lib/events";
import { createClient } from "@/lib/supabase/server";
import type { ProfileSummary } from "@/lib/types";
import { deleteEvent, toggleRsvp } from "../actions";

export const metadata: Metadata = { title: "Event" };

export default function EventPage({ params, searchParams }: PageProps<"/events/[id]">) {
  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <Link href="/events" className="inline-flex items-center gap-1 text-sm font-semibold text-muted hover:text-heading">
        <Icon name="chevron" size={16} className="rotate-180" /> All events
      </Link>
      <Suspense fallback={<div className="card h-64 animate-pulse" />}>
        <Event params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Event({ params, searchParams }: PageProps<"/events/[id]">) {
  await connection();
  const [{ id }, sp, me] = await Promise.all([params, searchParams, requireProfile()]);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const { data } = await supabase
    .from("events")
    .select(
      "id, title, description, starts_at, location, capacity, created_by, host:profiles!events_created_by_fkey(id, full_name, headline, stage, major, graduation_year), event_rsvps(profile_id, profiles(id, full_name, headline, stage, major, graduation_year))",
    )
    .eq("id", id)
    .maybeSingle();
  if (!data) notFound();
  type Row = {
    id: string;
    title: string;
    description: string | null;
    starts_at: string;
    location: string | null;
    capacity: number | null;
    created_by: string;
    host: ProfileSummary | null;
    event_rsvps: { profile_id: string; profiles: ProfileSummary | null }[];
  };
  const e = data as unknown as Row;
  const going = e.event_rsvps.length;
  const mine = e.event_rsvps.some((r) => r.profile_id === me.id);
  const past = isPast(e.starts_at);
  const full = e.capacity !== null && going >= e.capacity;
  const canManage = e.created_by === me.id || me.role === "admin";

  return (
    <div className="grid gap-4 md:grid-cols-[1fr_300px]">
      <article className="card overflow-hidden">
        <div
          className="flex h-32 items-end bg-banner p-5 text-white"
          style={{ backgroundImage: "radial-gradient(circle, rgba(255,255,255,.18) 1.2px, transparent 1.4px)", backgroundSize: "16px 16px" }}
        >
          <p className="text-sm font-bold tracking-wide uppercase">
            {eventDate(e.starts_at, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
          </p>
        </div>
        <div className="p-5 sm:p-6">
          <h1 className="text-2xl font-bold text-heading">{e.title}</h1>
          <ul className="mt-3 space-y-1.5 text-sm">
            <li className="flex items-center gap-2">
              <Icon name="clock" size={16} className="text-brand" />
              {eventDate(e.starts_at, { hour: "2-digit", minute: "2-digit" })} (Amman time)
            </li>
            {e.location && (
              <li className="flex items-center gap-2">
                <Icon name="pin" size={16} className="text-brand" /> {e.location}
              </li>
            )}
            <li className="flex items-center gap-2">
              <Icon name="people" size={16} className="text-brand" />
              {going} going{e.capacity ? ` · ${e.capacity} seats` : ""}
            </li>
          </ul>
          {sp.full && !mine && (
            <div className="mt-4">
              <FormError error={past ? "This event has already happened." : "Sorry, the event is full."} />
            </div>
          )}
          <div className="mt-5 flex flex-wrap items-center gap-2">
            {past ? (
              <span className="chip">This event has ended</span>
            ) : mine ? (
              <>
                <span className="inline-flex items-center gap-1 font-semibold text-accent">
                  <Icon name="check" size={18} /> You are going
                </span>
                <form action={toggleRsvp.bind(null, e.id)}>
                  <SubmitButton pending="Cancelling…" className="btn-outline">
                    Cancel my place
                  </SubmitButton>
                </form>
              </>
            ) : full ? (
              <span className="btn-primary cursor-not-allowed opacity-60">Event full</span>
            ) : (
              <form action={toggleRsvp.bind(null, e.id)}>
                <SubmitButton pending="Saving…">
                  <Icon name="check" size={16} /> I&apos;m going
                </SubmitButton>
              </form>
            )}
            {canManage && (
              <form action={deleteEvent.bind(null, e.id)} className="ml-auto">
                <button type="submit" className="btn-ghost text-sm text-danger">
                  <Icon name="trash" size={14} /> Delete event
                </button>
              </form>
            )}
          </div>
          {e.description && (
            <div className="mt-6 border-t border-line pt-4">
              <h2 className="section-title mb-2">About this event</h2>
              <p className="whitespace-pre-line">{e.description}</p>
            </div>
          )}
        </div>
      </article>

      <aside className="space-y-4">
        {e.host && (
          <section className="card p-4">
            <h2 className="mb-3 font-bold text-heading">Hosted by</h2>
            <Link href={`/profile/${e.host.id}`} className="flex items-center gap-3">
              <Avatar id={e.host.id} name={e.host.full_name} size={44} />
              <span className="min-w-0">
                <span className="block font-semibold hover:underline">{e.host.full_name}</span>
                <span className="block truncate text-xs text-muted">{e.host.headline ?? e.host.major}</span>
              </span>
            </Link>
          </section>
        )}
        <section className="card p-4">
          <h2 className="mb-3 font-bold text-heading">Going ({going})</h2>
          {going ? (
            <ul className="space-y-2">
              {e.event_rsvps
                .filter((r) => r.profiles)
                .slice(0, 20)
                .map((r) => (
                  <li key={r.profile_id}>
                    <Link href={`/profile/${r.profile_id}`} className="flex items-center gap-2 text-sm hover:underline">
                      <Avatar id={r.profile_id} name={r.profiles!.full_name} size={28} />
                      <span className="truncate">{r.profiles!.full_name}</span>
                      <StageBadge stage={r.profiles!.stage} />
                    </Link>
                  </li>
                ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">Nobody yet. Be the first!</p>
          )}
        </section>
      </aside>
    </div>
  );
}
