import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Icon } from "@/components/icons";
import { SubmitButton } from "@/components/submit-button";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { deleteCoachSession } from "../actions";
import { COACHES } from "../coaches";

export const metadata: Metadata = { title: "Interview report · Coach" };

type Note = { question: string; topic: string; relevance: number; structure: number; clarity: number; evidence: number; strength: string; improve: string };
type Report = {
  answers?: number;
  overall?: number;
  scores?: Record<"relevance" | "structure" | "clarity" | "evidence", number>;
  pace?: { wpm: number; label: "slow" | "good" | "fast"; good_range: [number, number] };
  fillers?: { total: number; per_100_words: number; most_used: string[] };
  summary?: string;
  strengths?: string[];
  improve?: string[];
  next_steps?: string[];
};

const SCORE_NAMES = {
  relevance: ["Relevance", "Did you answer the question asked?"],
  structure: ["Structure", "A clear story: situation, task, action, result"],
  clarity: ["Clarity", "Easy to follow"],
  evidence: ["Evidence", "Real examples, numbers and results"],
} as const;

export default function CoachReportPage(props: PageProps<"/coach/[id]">) {
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Suspense fallback={<div className="card h-96 animate-pulse" />}>
        <ReportView params={props.params} />
      </Suspense>
    </div>
  );
}

async function ReportView({ params }: { params: Promise<{ id: string }> }) {
  await requireProfile();
  const { id } = await params;
  const supabase = await createClient();
  const { data: s } = await supabase
    .from("coach_sessions")
    .select("id, coach, language, target_role, minutes, status, transcript, notes, report, created_at")
    .eq("id", id)
    .maybeSingle(); // only the member's own sessions are visible
  if (!s) notFound();
  const report = (s.report ?? {}) as Report;
  const notes = (s.notes ?? []) as Note[];
  const transcript = (s.transcript ?? []) as { who: "coach" | "candidate"; text: string }[];
  const coach = COACHES.find((c) => c.id === s.coach);
  const rtl = s.language === "ar";

  return (
    <>
      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-center gap-4 bg-banner p-6 text-white">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-white/70 uppercase">Interview report</p>
            <h1 className="mt-1 text-2xl font-bold" dir="auto">{s.target_role}</h1>
            <p className="text-white/80">
              With <bdi>{coach?.name ?? s.coach}</bdi> ·{" "}
              {new Date(s.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}
            </p>
          </div>
          {report.overall != null && (
            <p className="text-center">
              <span className="block text-4xl font-bold">{report.overall}</span>
              <span className="text-sm text-white/70">out of 100</span>
            </p>
          )}
        </div>
        {report.summary && (
          <p className="p-5" dir={rtl ? "rtl" : undefined}>
            {report.summary}
          </p>
        )}
        {!notes.length && (
          <p className="p-5 text-muted">
            No answers were scored in this interview, so there is no report. Try again and answer at least one question.
          </p>
        )}
      </section>

      {report.scores && (
        <section className="card grid gap-4 p-5 sm:grid-cols-2">
          {(Object.keys(SCORE_NAMES) as (keyof typeof SCORE_NAMES)[]).map((k) => (
            <div key={k}>
              <p className="flex justify-between text-sm">
                <span className="font-bold text-heading">{SCORE_NAMES[k][0]}</span>
                <span className="font-mono">{report.scores![k]} / 5</span>
              </p>
              <div className="mt-1 h-2 rounded-full bg-surface-2" aria-hidden>
                <div className="h-2 rounded-full bg-brand-fill" style={{ width: `${(report.scores![k] / 5) * 100}%` }} />
              </div>
              <p className="mt-0.5 text-xs text-muted">{SCORE_NAMES[k][1]}</p>
            </div>
          ))}
        </section>
      )}

      {(report.pace || report.fillers) && (
        <section className="card grid gap-4 p-5 sm:grid-cols-2">
          {report.pace && (
            <div>
              <p className="font-bold text-heading">Speaking speed</p>
              <p className="text-2xl font-bold">
                {report.pace.wpm} <span className="text-sm font-normal text-muted">words per minute</span>
              </p>
              <p className="text-sm text-muted">
                {report.pace.label === "good"
                  ? "A good, easy-to-follow speed."
                  : report.pace.label === "fast"
                    ? "A bit fast. Slow down and pause between ideas."
                    : "A bit slow. Practise your main stories so they flow."}{" "}
                (Easy to follow: {report.pace.good_range[0]}–{report.pace.good_range[1]}.)
              </p>
            </div>
          )}
          {report.fillers && (
            <div>
              <p className="font-bold text-heading">Filler words</p>
              <p className="text-2xl font-bold">
                {report.fillers.total} <span className="text-sm font-normal text-muted">({report.fillers.per_100_words} per 100 words)</span>
              </p>
              <p className="text-sm text-muted" dir="auto">
                {report.fillers.most_used.length ? `Most used: ${report.fillers.most_used.join(", ")}. A short pause is better than a filler.` : "Great: almost none."}
              </p>
            </div>
          )}
        </section>
      )}

      {[
        ["What went well", report.strengths, "check"],
        ["What to improve", report.improve, "trend"],
        ["Practise next", report.next_steps, "rocket"],
      ].map(([title, items, icon]) =>
        Array.isArray(items) && items.length ? (
          <section key={title as string} className="card p-5">
            <h2 className="flex items-center gap-2 font-bold text-heading">
              <Icon name={icon as "check"} size={18} /> {title as string}
            </h2>
            <ul className="mt-2 list-disc space-y-1 ps-5" dir={rtl ? "rtl" : undefined}>
              {(items as string[]).map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          </section>
        ) : null,
      )}

      {notes.length > 0 && (
        <section className="card p-5">
          <h2 className="font-bold text-heading">Answer by answer</h2>
          <ol className="mt-2 space-y-3">
            {notes.map((n, i) => (
              <li key={i} className="rounded-lg border border-line p-3">
                <p className="text-sm text-muted" dir="auto">
                  {n.question}
                </p>
                <p className="mt-1 text-xs font-mono">
                  <bdi>{n.topic}</bdi> · relevance {n.relevance} · structure {n.structure} · clarity {n.clarity} · evidence {n.evidence}
                </p>
                <p className="mt-1 text-sm" dir="auto">
                  ✓ <bdi>{n.strength}</bdi>
                </p>
                <p className="text-sm" dir="auto">
                  → <bdi>{n.improve}</bdi>
                </p>
              </li>
            ))}
          </ol>
        </section>
      )}

      {transcript.length > 0 && (
        <details className="card p-5">
          <summary className="cursor-pointer font-bold text-heading">The full conversation</summary>
          <div className="mt-3 space-y-2">
            {transcript.map((t, i) => (
              <p key={i} dir="auto" className="text-sm">
                <b>{t.who === "coach" ? (coach?.name ?? "Coach") : "You"}:</b> {t.text}
              </p>
            ))}
          </div>
        </details>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Link href="/coach" className="btn-primary">
          <Icon name="mic" size={16} /> Practise again
        </Link>
        <form action={deleteCoachSession}>
          <input type="hidden" name="id" value={s.id} />
          <SubmitButton className="btn-ghost text-danger">Delete this report</SubmitButton>
        </form>
        <p className="text-xs text-muted">Only you can see this report. The recording itself is never saved.</p>
      </div>
    </>
  );
}
