import type { Metadata } from "next";
import { Suspense } from "react";
import { BarList, ColumnChart, SplitBar, StatTile } from "@/components/charts";
import { PageHeader } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Admin" };

type Stats = {
  profiles_by_stage: Record<string, number> | null;
  members: number;
  imported: number;
  verified: number;
  waiting_review: number;
  suspended: number;
  posts: number;
  questions: number;
  answers: number;
  messages: number;
  events: number;
  resources: number;
  referrals: number;
  open_reports: number;
  majors: { major: string; n: number }[] | null;
  signups_by_week: { week: string; n: number }[];
  activity_by_week: { week: string; n: number }[];
};

export default function AdminPage() {
  return (
    <>
      <PageHeader icon="chart" title="Platform overview" subtitle="How HTU NEXTSTEP is used across the university." />
      <Suspense fallback={<div className="card h-96 animate-pulse" />}>
        <Overview />
      </Suspense>
    </>
  );
}

/** Fill the last 12 weeks so weeks with no activity still show (as zero). */
function weeks(rows: { week: string; n: number }[]) {
  const byWeek = new Map(rows.map((r) => [r.week, r.n]));
  const monday = new Date();
  monday.setUTCHours(0, 0, 0, 0);
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  return Array.from({ length: 12 }, (_, i) => {
    const d = new Date(monday.getTime() - (11 - i) * 7 * 864e5);
    const key = d.toISOString().slice(0, 10);
    return { label: d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }), value: byWeek.get(key) ?? 0 };
  });
}

async function Overview() {
  await requireAdmin();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_stats");
  if (error || !data) throw new Error(error?.message ?? "No stats");
  const s = data as Stats;
  const stage = s.profiles_by_stage ?? {};
  const majors = (s.majors ?? []).map((m) => ({ label: m.major, value: m.n }));
  const topMajors = majors.length > 8 ? [...majors.slice(0, 7), { label: "Other", value: majors.slice(7).reduce((a, b) => a + b.value, 0) }] : majors;

  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Members" value={s.members} hint="Signed-up accounts" />
        <StatTile label="Imported profiles" value={s.imported} hint="Not claimed yet" />
        <StatTile label="Waiting for review" value={s.waiting_review} tone="alert" hint="Verification queue" />
        <StatTile label="Open reports" value={s.open_reports} tone="alert" hint="Moderation queue" />
      </div>

      <section className="card p-5">
        <h2 className="mb-3 font-bold text-heading">Profiles by stage</h2>
        <SplitBar
          parts={[
            { label: "Students", value: stage.student ?? 0, barClass: "bg-chart-student" },
            { label: "Interns", value: stage.intern ?? 0, barClass: "bg-chart-intern" },
            { label: "Graduates", value: stage.graduate ?? 0, barClass: "bg-chart-graduate" },
          ]}
        />
        <p className="mt-3 text-xs text-muted">
          {s.verified} verified · {s.suspended} suspended
        </p>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card p-5">
          <h2 className="font-bold text-heading">New members per week</h2>
          <p className="mb-4 text-xs text-muted">Last 12 weeks</p>
          <ColumnChart data={weeks(s.signups_by_week)} axisLabel="Week starting" />
        </section>
        <section className="card p-5">
          <h2 className="font-bold text-heading">Activity per week</h2>
          <p className="mb-4 text-xs text-muted">Posts, questions, answers and messages · last 12 weeks</p>
          <ColumnChart data={weeks(s.activity_by_week)} barClass="bg-chart-graduate" axisLabel="Week starting" />
        </section>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_280px]">
        <section className="card p-5">
          <h2 className="mb-4 font-bold text-heading">Profiles per major</h2>
          <BarList data={topMajors} label="Major" />
        </section>
        <section className="card p-5">
          <h2 className="mb-3 font-bold text-heading">Content</h2>
          <dl className="divide-y divide-line text-sm">
            {(
              [
                ["Posts", s.posts],
                ["Questions", s.questions],
                ["Answers", s.answers],
                ["Messages", s.messages],
                ["Events", s.events],
                ["Resources", s.resources],
                ["Referrals", s.referrals],
              ] as const
            ).map(([label, n]) => (
              <div key={label} className="flex justify-between py-2">
                <dt className="text-muted">{label}</dt>
                <dd className="font-semibold text-heading tabular-nums">{n.toLocaleString()}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
    </>
  );
}
