import Link from "next/link";
import { Suspense } from "react";
import { Icon } from "@/components/icons";
import { Avatar, PersonRow, StageBadge } from "@/components/people";
import { requireProfile } from "@/lib/auth";
import { getFeed, getMentorSuggestions, getStageCounts, type FeedPost } from "@/lib/data";
import { timeAgo } from "@/lib/format";
import type { MyProfile } from "@/lib/types";
import { toggleLike } from "./actions";
import { Composer } from "./composer";

export default function HomePage() {
  return (
    <Suspense fallback={<HomeSkeleton />}>
      <Home />
    </Suspense>
  );
}

async function Home() {
  const me = await requireProfile();
  return (
    <div className="grid gap-6 md:grid-cols-[225px_1fr] lg:grid-cols-[225px_1fr_300px]">
      <aside className="space-y-4">
        <MyCard me={me} />
      </aside>

      <section className="min-w-0 space-y-4">
        <Composer avatar={<Avatar id={me.id} name={me.full_name} size={48} />} />
        <Suspense fallback={<div className="card h-40 animate-pulse" />}>
          <Feed />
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
        className="h-16 bg-brand"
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
      <Link href="/mentors" className="flex items-center gap-2 border-t border-line px-4 py-3 text-sm font-semibold hover:bg-surface-2">
        <Icon name="compass" size={16} className="text-brand" /> Find a mentor
      </Link>
    </div>
  );
}

async function Feed() {
  const posts = await getFeed();
  if (!posts.length) {
    return (
      <div className="card p-8 text-center">
        <Icon name="sparkle" size={32} className="mx-auto text-brand" />
        <p className="mt-2 font-bold text-heading">No posts yet</p>
        <p className="text-sm text-muted">Be the first: share an achievement or a tip for other HTU students.</p>
      </div>
    );
  }
  return posts.map((p) => <PostCard key={p.id} post={p} />);
}

const TYPE_LABEL: Record<string, string> = {
  achievement: "Achievement",
  tip: "Tip",
  story: "Story",
  teammate_request: "Looking for teammates",
};

function PostCard({ post }: { post: FeedPost }) {
  const a = post.author;
  const likes = post.post_likes[0]?.count ?? 0;
  const comments = post.post_comments[0]?.count ?? 0;
  return (
    <article className="card">
      <header className="flex gap-3 p-4 pb-2">
        {a && (
          <Link href={`/profile/${a.id}`}>
            <Avatar id={a.id} name={a.full_name} size={48} />
          </Link>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            {a && (
              <Link href={`/profile/${a.id}`} className="font-bold text-heading hover:text-brand hover:underline">
                {a.full_name}
              </Link>
            )}
            {a && <StageBadge stage={a.stage} />}
          </div>
          <p className="truncate text-xs text-muted">{a?.headline ?? a?.major}</p>
          <p className="text-xs text-muted">{timeAgo(post.created_at)}</p>
        </div>
        {TYPE_LABEL[post.type] && <span className="chip hidden h-fit border-brand/30 text-brand sm:inline-flex">{TYPE_LABEL[post.type]}</span>}
      </header>
      <p className="px-4 pb-3 whitespace-pre-line">{post.body}</p>
      <footer className="flex items-center gap-1 border-t border-line px-2 py-1 text-sm">
        <form action={toggleLike.bind(null, post.id)}>
          <button type="submit" className="btn-ghost">
            <Icon name="heart" size={18} /> Like{likes ? ` · ${likes}` : ""}
          </button>
        </form>
        <span className="btn-ghost cursor-default">
          <Icon name="comment" size={18} /> {comments} comments
        </span>
      </footer>
    </article>
  );
}

async function MentorsForYou({ me }: { me: MyProfile }) {
  const mentors = await getMentorSuggestions(me, 3);
  return (
    <div className="card">
      <h2 className="flex items-center gap-2 px-4 pt-4 font-bold text-heading">
        <Icon name="compass" size={18} className="text-brand" /> Mentors for you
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
      <h2 className="font-bold text-heading">HTU on NEXTSTEP</h2>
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
