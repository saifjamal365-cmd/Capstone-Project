import Link from "next/link";
import { Suspense } from "react";
import { Icon } from "@/components/icons";
import { Avatar, PersonRow, StageBadge } from "@/components/people";
import { requireProfile } from "@/lib/auth";
import { PostCard } from "@/components/post-card";
import { Tabs } from "@/components/ui";
import { getFeed, getMenteeSuggestions, getMentorSuggestions, getStageCounts } from "@/lib/data";
import type { MyProfile } from "@/lib/types";
import { Composer } from "./composer";

export default function HomePage({ searchParams }: PageProps<"/">) {
  return (
    <Suspense fallback={<HomeSkeleton />}>
      <Home searchParams={searchParams} />
    </Suspense>
  );
}

const FEED_TABS = [
  { key: "all", label: "All posts" },
  { key: "achievement", label: "Achievements" },
  { key: "tip", label: "Application tips" },
  { key: "story", label: "Job stories" },
  { key: "teammate_request", label: "Teammates" },
];

async function Home({ searchParams }: { searchParams: PageProps<"/">["searchParams"] }) {
  const me = await requireProfile();
  const sp = await searchParams;
  const type = typeof sp.type === "string" && FEED_TABS.some((t) => t.key === sp.type) ? sp.type : "all";
  return (
    <div className="grid gap-6 md:grid-cols-[225px_1fr] lg:grid-cols-[225px_1fr_300px]">
      <aside className="space-y-4">
        <MyCard me={me} />
      </aside>

      <section className="min-w-0 space-y-4">
        <Composer meId={me.id} stage={me.stage} avatar={<Avatar id={me.id} name={me.full_name} size={48} />} />
        <div className="card">
          <Tabs
            active={type}
            items={FEED_TABS.map((t) => ({ ...t, href: t.key === "all" ? "/" : `/?type=${t.key}` }))}
          />
        </div>
        <Suspense key={type} fallback={<div className="card h-40 animate-pulse" />}>
          <Feed me={me} type={type === "all" ? undefined : type} />
        </Suspense>
      </section>

      <aside className="space-y-4 md:col-span-2 lg:col-span-1">
        <Suspense fallback={<div className="card h-64 animate-pulse" />}>
          <MentorsForYou me={me} />
        </Suspense>
        <Suspense fallback={null}>
          <Community />
        </Suspense>
      </aside>
    </div>
  );
}

function MyCard({ me }: { me: MyProfile }) {
  return (
    <div className="card overflow-hidden">
      <div
        className="h-16 bg-brand-fill"
        style={{ backgroundImage: "radial-gradient(circle, rgba(255,255,255,.35) 1.2px, transparent 1.4px)", backgroundSize: "14px 14px" }}
      />
      <div className="-mt-8 px-4 pb-4 text-center">
        <Link href={`/profile/${me.id}`} className="inline-block rounded-full border-4 border-surface">
          <Avatar id={me.id} name={me.full_name} size={64} />
        </Link>
        <Link href={`/profile/${me.id}`} className="mt-1 block font-bold text-heading hover:underline">
          {me.full_name}
        </Link>
        {me.headline && <p className="mt-0.5 text-xs text-muted">{me.headline}</p>}
        <div className="mt-2">
          <StageBadge stage={me.stage} />
        </div>
      </div>
      <dl className="space-y-1 border-t border-line px-4 py-3 text-xs">
        <div className="flex justify-between gap-2">
          <dt className="text-muted">Major</dt>
          <dd className="text-right font-semibold">{me.major ?? "—"}</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-muted">Class of</dt>
          <dd className="font-semibold">{me.graduation_year ?? "—"}</dd>
        </div>
      </dl>
      <nav className="border-t border-line py-1 text-sm" aria-label="Shortcuts">
        {(
          [
            ["/mentors", "Mentoring", "compass"],
            ["/progress", "My progress", "trend"],
            ["/path", "Path to your goal", "rocket"],
            ["/insights", "Career insights", "chart"],
            ["/events", "Events", "calendar"],
            ["/resources", "Resources", "book"],
            ["/referrals", "Referrals", "handshake"],
          ] as const
        ).map(([href, label, icon]) => (
          <Link key={href} href={href} className="flex items-center gap-2 px-4 py-2 font-semibold hover:bg-surface-2">
            <Icon name={icon} size={16} className="text-brand" /> {label}
          </Link>
        ))}
      </nav>
    </div>
  );
}

async function Feed({ me, type }: { me: MyProfile; type?: string }) {
  const posts = await getFeed({ meId: me.id, type });
  if (!posts.length) {
    return (
      <div className="card p-8 text-center">
        <Icon name="sparkle" size={32} className="mx-auto text-brand" />
        <p className="mt-2 font-bold text-heading">No posts here yet</p>
        <p className="text-sm text-muted">Be the first: share an achievement or a tip for other HTU students.</p>
      </div>
    );
  }
  return posts.map((p) => <PostCard key={p.id} post={p} meId={me.id} isAdmin={me.role === "admin"} />);
}

async function MentorsForYou({ me }: { me: MyProfile }) {
  const graduate = me.stage === "graduate";
  const mentors = graduate ? await getMenteeSuggestions(me, 3) : await getMentorSuggestions(me, 3);
  return (
    <div className="card">
      <h2 className="flex items-center gap-2 px-4 pt-4 font-bold text-heading">
        <Icon name="compass" size={18} className="text-brand" /> {graduate ? "People you could mentor" : "Mentors for you"}
      </h2>
      {mentors.length ? (
        <div className="divide-y divide-line">
          {mentors.map((m) => (
            <PersonRow key={m.id} person={m}>
              <p className="mt-1 text-xs text-accent">{m.reasons[0]}</p>
            </PersonRow>
          ))}
        </div>
      ) : (
        <p className="p-4 text-sm text-muted">Add your major and skills to get suggestions.</p>
      )}
      <Link href="/mentors" className="block border-t border-line px-4 py-3 text-sm font-semibold text-muted hover:bg-surface-2 hover:text-heading">
        See all suggestions →
      </Link>
    </div>
  );
}

async function Community() {
  const c = await getStageCounts();
  return (
    <div className="card p-4">
      <h2 className="font-bold text-heading">The HTU community</h2>
      <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
        {(
          [
            ["Students", c.student, "text-student"],
            ["Interns", c.intern, "text-intern"],
            ["Graduates", c.graduate, "text-graduate"],
          ] as const
        ).map(([label, n, color]) => (
          <div key={label} className="bg-surface-2 py-2">
            <dd className={`text-xl font-bold ${color}`}>{n}</dd>
            <dt className="text-xs text-muted">{label}</dt>
          </div>
        ))}
      </dl>
    </div>
  );
}

function HomeSkeleton() {
  return (
    <div className="grid gap-6 md:grid-cols-[225px_1fr] lg:grid-cols-[225px_1fr_300px]">
      <div className="card h-64 animate-pulse" />
      <div className="space-y-4">
        <div className="card h-28 animate-pulse" />
        <div className="card h-48 animate-pulse" />
      </div>
      <div className="card hidden h-72 animate-pulse lg:block" />
    </div>
  );
}
