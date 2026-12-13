import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Icon } from "@/components/icons";
import { EmptyState, PageHeader } from "@/components/ui";
import { requireProfile } from "@/lib/auth";
import { ammanMidnight, ammanParts, eventDate, listEvents, type EventItem } from "@/lib/events";

export const metadata: Metadata = { title: "Events" };

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export default function EventsPage({ searchParams }: PageProps<"/events">) {
  return (
    <div className="space-y-4">
      <PageHeader
        icon="calendar"
        title="Events"
        subtitle="Workshops, career talks and meetups for the HTU community."
        action={
          <Link href="/events/new" className="btn-primary">
            <Icon name="plus" size={16} /> Create event
          </Link>
        }
      />
      <Suspense fallback={<div className="card h-96 animate-pulse" />}>
        <Calendar searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Calendar({ searchParams }: { searchParams: PageProps<"/events">["searchParams"] }) {
  await connection();
  const me = await requireProfile();
  const sp = await searchParams;
  const today = ammanParts(new Date());
  const match = typeof sp.m === "string" ? /^(\d{4})-(\d{2})$/.exec(sp.m) : null;
  const y = match ? Number(match[1]) : today.y;
  const m = match && Number(match[2]) >= 1 && Number(match[2]) <= 12 ? Number(match[2]) : today.m;

  const first = ammanMidnight(y, m, 1);
  const next = m === 12 ? ammanMidnight(y + 1, 1, 1) : ammanMidnight(y, m + 1, 1);
  const prevKey = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
  const nextKey = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
  const now = new Date();
  const [monthEvents, upcoming] = await Promise.all([
    listEvents(me.id, first, next),
    listEvents(me.id, now, new Date(now.getTime() + 120 * 864e5)),
  ]);

  const byDay = new Map<number, EventItem[]>();
  for (const e of monthEvents) {
    const d = ammanParts(new Date(e.starts_at)).d;
    byDay.set(d, [...(byDay.get(d) ?? []), e]);
  }
  const startWeekday = ammanParts(first).weekday;
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells = [...Array(startWeekday).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
      <section className="card min-w-0" aria-label="Calendar">
        <header className="flex items-center justify-between border-b border-line px-4 py-3">
          <Link href={`/events?m=${prevKey}`} className="btn-ghost px-2" aria-label="Previous month">
            <Icon name="chevron" size={18} className="rotate-180" />
          </Link>
          <h2 className="text-lg font-bold text-heading">
            {MONTHS[m - 1]} {y}
          </h2>
          <Link href={`/events?m=${nextKey}`} className="btn-ghost px-2" aria-label="Next month">
            <Icon name="chevron" size={18} />
          </Link>
        </header>
        <div className="grid grid-cols-7 border-b border-line bg-surface-2 text-center text-xs font-semibold text-muted">
          {DAYS.map((d) => (
            <div key={d} className="py-2">
              {d}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {cells.map((d, i) => {
            const isToday = d === today.d && m === today.m && y === today.y;
            const list = d ? (byDay.get(d) ?? []) : [];
            return (
              <div key={i} className={`min-h-20 border-r border-b border-line p-1 text-xs sm:min-h-24 ${d ? "" : "bg-surface-2/60"} ${(i + 1) % 7 === 0 ? "border-r-0" : ""}`}>
                {d && (
                  <span className={`inline-grid size-6 place-items-center font-semibold ${isToday ? "rounded-full bg-brand-fill text-white" : "text-muted"}`}>
                    {d}
                  </span>
                )}
                <ul className="mt-0.5 space-y-0.5">
                  {list.slice(0, 3).map((e) => (
                    <li key={e.id}>
                      <Link
                        href={`/events/${e.id}`}
                        title={e.title}
                        className={`block truncate px-1 py-0.5 font-semibold ${e.mine ? "bg-brand-fill text-white" : "bg-brand-soft text-brand"} hover:underline`}
                      >
                        <span className="hidden sm:inline">{eventDate(e.starts_at, { hour: "2-digit", minute: "2-digit" })} </span>
                        {e.title}
                      </Link>
                    </li>
                  ))}
                  {list.length > 3 && <li className="px-1 text-muted">+{list.length - 3} more</li>}
                </ul>
              </div>
            );
          })}
        </div>
        <p className="flex gap-4 px-4 py-2 text-xs text-muted">
          <span className="inline-flex items-center gap-1">
            <span className="size-3 bg-brand-fill" /> You are going
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="size-3 bg-brand-soft" /> Event
          </span>
          <span className="ml-auto">Times in Amman (UTC+3)</span>
        </p>
      </section>

      <section className="card" aria-label="Upcoming events">
        <h2 className="border-b border-line px-4 py-3 font-bold text-heading">Coming up</h2>
        {upcoming.length ? (
          <ul className="divide-y divide-line">
            {upcoming.map((e) => (
              <li key={e.id}>
                <EventRow e={e} />
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon="calendar" title="No upcoming events" text="Host a workshop or a meetup for other HTU students." action={{ href: "/events/new", label: "Create event" }} />
        )}
      </section>
    </div>
  );
}

function EventRow({ e }: { e: EventItem }) {
  const full = e.capacity !== null && e.going >= e.capacity;
  return (
    <Link href={`/events/${e.id}`} className="flex gap-3 px-4 py-3 hover:bg-surface-2">
      <span className="flex w-12 shrink-0 flex-col items-center border border-line text-center">
        <span className="w-full bg-brand-fill text-[10px] font-bold text-white uppercase">{eventDate(e.starts_at, { month: "short" })}</span>
        <span className="py-0.5 text-lg leading-tight font-bold text-heading">{eventDate(e.starts_at, { day: "numeric" })}</span>
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold text-heading">{e.title}</span>
        <span className="block truncate text-xs text-muted">
          {eventDate(e.starts_at, { weekday: "short", hour: "2-digit", minute: "2-digit" })}
          {e.location && ` · ${e.location}`}
        </span>
        <span className="mt-0.5 block text-xs">
          {e.mine ? (
            <span className="font-semibold text-accent">✓ You are going</span>
          ) : full ? (
            <span className="font-semibold text-danger">Full</span>
          ) : (
            <span className="text-muted">
              {e.going} going{e.capacity ? ` · ${e.capacity - e.going} seats left` : ""}
            </span>
          )}
        </span>
      </span>
    </Link>
  );
}
