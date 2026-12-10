import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Icon } from "@/components/icons";
import { Avatar, StageBadge } from "@/components/people";
import { EditableText, EditedMark } from "@/components/editable-text";
import { ReportButton } from "@/components/report-button";
import { SubmitButton } from "@/components/submit-button";
import { requireProfile } from "@/lib/auth";
import { timeAgo } from "@/lib/format";
import { findSimilarQuestions, getQuestion } from "@/lib/qa";
import type { ProfileSummary } from "@/lib/types";
import { acceptAnswer, answerQuestion, deleteAnswer, deleteQuestion } from "../actions";

export const metadata: Metadata = { title: "Question" };

export default function QuestionPage({ params }: PageProps<"/questions/[id]">) {
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href="/questions" className="inline-flex items-center gap-1 text-sm font-semibold text-muted hover:text-heading">
        <Icon name="chevron" size={16} className="rotate-180" /> All questions
      </Link>
      <Suspense fallback={<div className="card h-64 animate-pulse" />}>
        <Question params={params} />
      </Suspense>
      <Suspense fallback={null}>
        <Related params={params} />
      </Suspense>
    </div>
  );
}

function Byline({ person, when, label, edited }: { person: ProfileSummary | null; when: string; label?: string; edited?: string | null }) {
  if (!person) {
    return (
      <div className="flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-full bg-surface-2 text-muted">
          <Icon name="user" size={20} />
        </span>
        <div className="text-sm">
          <p className="font-semibold italic">Anonymous member</p>
          <p className="text-xs text-muted">
            {label} {timeAgo(when)} ago
            <EditedMark at={edited} />
          </p>
        </div>
      </div>
    );
  }
  return (
    <div className="flex min-w-0 max-w-full items-center gap-3">
      <Link href={`/profile/${person.id}`}>
        <Avatar id={person.id} name={person.full_name} size={40} />
      </Link>
      <div className="min-w-0 text-sm">
        <p className="flex flex-wrap items-center gap-2">
          <Link href={`/profile/${person.id}`} className="font-bold text-heading hover:underline">
            {person.full_name}
          </Link>
          <StageBadge stage={person.stage} />
        </p>
        {(person.headline ?? person.major) && <p className="truncate text-xs text-muted">{person.headline ?? person.major}</p>}
        <p className="text-xs text-muted">
          {label} {timeAgo(when)} ago
          <EditedMark at={edited} />
        </p>
      </div>
    </div>
  );
}

async function Question({ params }: { params: PageProps<"/questions/[id]">["params"] }) {
  const [{ id }, me] = await Promise.all([params, requireProfile()]);
  const data = await getQuestion(id);
  if (!data) notFound();
  const { question: q, answers, iAsked } = data;
  const isAdmin = me.role === "admin";

  return (
    <>
      <article className="card border-t-4 border-t-brand p-5 sm:p-6">
        <EditableText
          kind="question"
          id={q.id}
          title={q.title}
          body={q.body}
          canEdit={iAsked}
          titleClassName="text-2xl font-bold text-heading"
          className="mt-3"
        />
        {q.tags.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {q.tags.map((t) => (
              <Link key={t} href={`/questions?tag=${encodeURIComponent(t)}`} className="chip hover:border-brand hover:text-brand">
                {t}
              </Link>
            ))}
          </div>
        )}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
          <Byline person={q.author} when={q.created_at} label="asked" edited={q.edited_at} />
          <div className="flex items-center gap-1">
            {iAsked && q.is_anonymous && <span className="chip">You asked this anonymously</span>}
            {iAsked || isAdmin ? (
              <form action={deleteQuestion.bind(null, q.id)}>
                <button type="submit" className="btn-ghost px-2 text-xs">
                  <Icon name="trash" size={14} /> Delete
                </button>
              </form>
            ) : (
              <ReportButton type="question" id={q.id} />
            )}
          </div>
        </div>
      </article>

      <section className="card">
        <h2 className="border-b border-line px-5 py-3 font-bold text-heading">
          {answers.length} {answers.length === 1 ? "answer" : "answers"}
        </h2>
        {answers.length ? (
          <ul className="divide-y divide-line">
            {answers.map((a) => (
              <li key={a.id} className={`p-5 ${a.is_accepted ? "border-l-4 border-l-accent bg-accent-soft/40" : ""}`}>
                {a.is_accepted && (
                  <p className="mb-2 inline-flex items-center gap-1 text-sm font-bold text-accent">
                    <Icon name="check" size={16} /> Most helpful answer
                  </p>
                )}
                <EditableText kind="answer" id={a.id} body={a.body} canEdit={a.author?.id === me.id} />
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                  <Byline person={a.author} when={a.created_at} label="answered" edited={a.edited_at} />
                  <div className="flex items-center gap-1">
                    {iAsked && !a.is_accepted && (
                      <form action={acceptAnswer.bind(null, a.id)}>
                        <button type="submit" className="btn-outline px-3 py-1 text-xs">
                          <Icon name="check" size={14} /> Mark as most helpful
                        </button>
                      </form>
                    )}
                    {a.author?.id === me.id || isAdmin ? (
                      <form action={deleteAnswer.bind(null, a.id)}>
                        <button type="submit" className="btn-ghost px-2 text-xs">
                          <Icon name="trash" size={14} /> Delete
                        </button>
                      </form>
                    ) : (
                      <ReportButton type="answer" id={a.id} />
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="p-5 text-sm text-muted">No answers yet. If you know something that helps, share it.</p>
        )}
      </section>

      {!iAsked && (
        <section className="card p-5">
          <h2 className="mb-3 font-bold text-heading">Your answer</h2>
          <form action={answerQuestion.bind(null, q.id)} className="space-y-3">
            <label className="block">
              <span className="sr-only">Your answer</span>
              <textarea name="body" required rows={5} maxLength={4000} className="input" placeholder="Share what worked for you. Be specific and kind." />
            </label>
            <SubmitButton pending="Posting…">Post answer</SubmitButton>
          </form>
        </section>
      )}
    </>
  );
}

/** Questions that mean the same as this one (sentence embeddings in the AI service). Hidden if there are none. */
async function Related({ params }: { params: PageProps<"/questions/[id]">["params"] }) {
  await requireProfile();
  const { id } = await params;
  const data = await getQuestion(id);
  if (!data) return null;
  const items = await findSimilarQuestions({ title: data.question.title, body: data.question.body, exclude: id, limit: 5 });
  if (!items?.length) return null;
  return (
    <section className="card p-4">
      <h2 className="font-bold text-heading">Related questions</h2>
      <p className="mb-3 text-xs text-muted">Close in meaning to this question, found by HTU NEXTSTEP AI.</p>
      <ul className="divide-y divide-line">
        {items.map((q) => (
          <li key={q.id} className="flex items-baseline justify-between gap-3 py-2 text-sm">
            <Link href={`/questions/${q.id}`} className="font-semibold hover:text-brand hover:underline">
              {q.title}
            </Link>
            <span className={`shrink-0 text-xs ${q.accepted ? "text-accent" : "text-muted"}`}>
              {q.answers} {q.answers === 1 ? "answer" : "answers"}
              {q.accepted && " ✓"}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
