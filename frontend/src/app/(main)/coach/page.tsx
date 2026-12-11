import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { CoachRoom } from "./coach-room";
import { COACHES } from "./coaches";

export const metadata: Metadata = { title: "Interview Coach" };

export default function CoachPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <section className="card overflow-hidden">
        <div className="bg-banner p-6 text-white">
          <p className="text-sm font-bold text-white/70 uppercase">Interview Coach · voice AI</p>
          <h1 className="mt-1 text-2xl font-bold">Practise a job interview by talking</h1>
          <p className="mt-2 text-white/80">
            Your coach asks questions about your own projects and skills, listens to your answers, follows up like a
            real interviewer, and gives you a report: scores, speaking speed, filler words and what to practise next.
          </p>
        </div>
      </section>
      <Suspense fallback={<div className="card h-96 animate-pulse" />}>
        <Coach />
      </Suspense>
    </div>
  );
}

async function Coach() {
  const me = await requireProfile();
  const supabase = await createClient();
  const { data } = await supabase
    .from("coach_sessions")
    .select("id, coach, target_role, status, created_at, report")
    .order("created_at", { ascending: false })
    .limit(10);
  const past = (data ?? []).filter((s) => s.status !== "active");
  return (
    <>
      <CoachRoom firstName={me.full_name.split(" ")[0]} roles={me.target_roles} />
      <section className="card p-4">
        <h2 className="font-bold text-heading">Your practice interviews</h2>
        {past.length ? (
          <ul className="mt-2 divide-y divide-line">
            {past.map((s) => {
              const overall = (s.report as { overall?: number } | null)?.overall;
              return (
                <li key={s.id}>
                  <Link href={`/coach/${s.id}`} className="flex items-center justify-between gap-3 py-2 hover:text-brand">
                    <span>
                      <bdi className="font-semibold text-heading">{s.target_role}</bdi>{" "}
                      <span className="text-sm text-muted">
                        with <bdi>{COACHES.find((c) => c.id === s.coach)?.name ?? s.coach}</bdi> ·{" "}
                        {new Date(s.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
                      </span>
                    </span>
                    <span className="text-sm font-bold">{overall != null ? `${overall}/100` : "No answers"}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="mt-1 text-sm text-muted">Your reports will appear here. Only you can see them.</p>
        )}
      </section>
    </>
  );
}
