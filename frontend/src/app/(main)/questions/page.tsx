import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Icon } from "@/components/icons";
import { StageBadge } from "@/components/people";
import { EmptyState, PageHeader, Tabs } from "@/components/ui";
import { requireProfile } from "@/lib/auth";
import { timeAgo } from "@/lib/format";
import { listQuestions, popularTags } from "@/lib/qa";
import { AskForm } from "./ask-form";

export const metadata: Metadata = { title: "Questions & answers" };

export default function QuestionsPage({ searchParams }: PageProps<"/questions">) {
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
      <div className="min-w-0 space-y-4">
        <PageHeader icon="help" title="Questions & answers" subtitle="Ask HTU graduates and students. Answers stay for the next person." />
        <Suspense fallback={<div className="card h-64 animate-pulse" />}>
          <List searchParams={searchParams} />
        </Suspense>
      </div>
      <aside className="space-y-4">
        <section id="ask" className="card scroll-mt-20 p-4">
          <h2 className="mb-3 font-bold text-heading">Ask a question</h2>
          <AskForm />
        </section>
        <Suspense fallback={null}>
          <Tags />
        </Suspense>
      </aside>
    </div>
  );
}

async function List({ searchParams }: { searchParams: PageProps<"/questions">["searchParams"] }) {
  const me = await requireProfile();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const tag = typeof sp.tag === "string" ? sp.tag : "";
  const tab = typeof sp.tab === "string" && ["unanswered", "mine"].includes(sp.tab) ? sp.tab : "all";
  const items = await listQuestions({ q, tag, tab, meId: me.id });
  const href = (t: string) => {
    const u = new URLSearchParams();
    if (q) u.set("q", q);
    if (tag) u.set("tag", tag);
    if (t !== "all") u.set("tab", t);
    return `/questions${u.size ? `?${u}` : ""}`;
  };

  return (
    <div className="card">
      <form className="flex gap-2 p-3">
        {tag && <input type="hidden" name="tag" value={tag} />}
        <label className="relative flex-1">
          <span className="sr-only">Search questions</span>
          <Icon name="search" size={16} className="absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
          <input name="q" defaultValue={q} placeholder="Search questions" className="input pl-9" />
        </label>
        <button type="submit" className="btn-outline">
          Search
        </button>
      </form>
      <Tabs
        active={tab}
        items={[
          { key: "all", label: "Newest", href: href("all") },
          { key: "unanswered", label: "Unanswered", href: href("unanswered") },
          { key: "mine", label: "My questions", href: href("mine") },
        ]}
      />
      {tag && (
        <p className="flex items-center gap-2 border-b border-line px-4 py-2 text-sm">
          Tag: <span className="chip border-brand text-brand">{tag}</span>
          <Link href={q ? `/questions?q=${encodeURIComponent(q)}` : "/questions"} className="text-muted hover:text-heading">
            Clear
          </Link>
        </p>
      )}
      {items.length ? (
        <ul className="divide-y divide-line">
          {items.map((i) => (
            <li key={i.id} className="flex gap-4 p-4">
              <div
                className={`flex w-16 shrink-0 flex-col items-center justify-center border py-1 text-center ${
                  i.accepted ? "border-accent bg-accent-soft text-accent" : i.answers ? "border-line" : "border-line text-muted"
                }`}
              >
                <span className="text-lg leading-tight font-bold">{i.answers}</span>
                <span className="text-[11px]">{i.answers === 1 ? "answer" : "answers"}</span>
              </div>
              <div className="min-w-0 flex-1">
                <Link href={`/questions/${i.id}`} className="font-bold text-heading hover:text-brand hover:underline">
                  {i.title}
                </Link>
                {i.body && <p className="mt-0.5 line-clamp-2 text-sm text-muted">{i.body}</p>}
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted">
                  {i.tags.map((t) => (
                    <Link key={t} href={`/questions?tag=${encodeURIComponent(t)}`} className="chip hover:border-brand hover:text-brand">
                      {t}
                    </Link>
                  ))}
                  <span className="ml-auto flex items-center gap-1.5">
                    {i.author ? (
                      <>
                        <Link href={`/profile/${i.author.id}`} className="font-semibold hover:underline">
                          {i.author.full_name}
                        </Link>
                        <StageBadge stage={i.author.stage} />
                      </>
                    ) : (
                      <span className="italic">Anonymous member</span>
                    )}
                    · {timeAgo(i.created_at)}
                  </span>
                </div>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState
          icon="help"
          title={tab === "unanswered" ? "Every question has an answer" : "No questions here yet"}
          text="Ask the first one: someone who walked the same path will answer."
          action={{ href: "#ask", label: "Ask a question" }}
        />
      )}
    </div>
  );
}

async function Tags() {
  const tags = await popularTags();
  if (!tags.length) return null;
  return (
    <section className="card p-4">
      <h2 className="mb-3 font-bold text-heading">Popular topics</h2>
      <div className="flex flex-wrap gap-1.5">
        {tags.map((t) => (
          <Link key={t} href={`/questions?tag=${encodeURIComponent(t)}`} className="chip hover:border-brand hover:text-brand">
            {t}
          </Link>
        ))}
      </div>
    </section>
  );
}
