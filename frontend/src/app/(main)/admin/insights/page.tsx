import type { Metadata } from "next";
import { Suspense } from "react";
import { PercentList, StackedRows } from "@/components/charts";
import { InsightsView, pickMajor } from "@/components/insights-view";
import { EmptyState, PageHeader } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { type AdminInsights, getInsights } from "@/lib/insights";
import { RefreshButton } from "./refresh-button";

export const metadata: Metadata = { title: "Career insights · Admin" };

export default function AdminInsightsPage({ searchParams }: PageProps<"/admin/insights">) {
  return (
    <>
      <PageHeader icon="chart" title="Career insights" subtitle="Job outcomes of HTU students and graduates. Members see the same view without the admin sections." />
      <Suspense fallback={<div className="card h-96 animate-pulse" />}>
        <Insights searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Insights({ searchParams }: { searchParams: PageProps<"/admin/insights">["searchParams"] }) {
  await requireAdmin();
  const { major } = await searchParams;
  const insights = await getInsights("admin");
  const updated = insights
    ? new Date(insights.at).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })
    : null;

  return (
    <>
      <section className="card flex flex-wrap items-start justify-between gap-3 p-5">
        <div className="text-sm">
          <p className="font-bold text-heading">{updated ? `Last updated ${updated}` : "Not worked out yet"}</p>
          <p className="text-muted">Refresh after importing new profiles. The download has totals only, never individual people.</p>
        </div>
        <RefreshButton />
      </section>
      {insights ? (
        <>
          <Outcomes data={insights.data} />
          <Quality data={insights.data} />
          <h2 className="pt-2 text-lg font-bold text-heading">What members see</h2>
          <InsightsView data={insights.data} major={pickMajor(insights.data, typeof major === "string" ? major : undefined)} baseHref="/admin/insights" />
        </>
      ) : (
        <section className="card">
          <EmptyState icon="chart" title="No insights yet" text="Press “Refresh insights” to work them out from the profiles (the AI service must be running)." />
        </section>
      )}
    </>
  );
}

function Outcomes({ data }: { data: AdminInsights }) {
  return (
    <section className="card p-5">
      <h2 className="font-bold text-heading">Outcomes by graduation year</h2>
      <p className="mb-3 text-xs text-muted">
        What graduates list on their profile. Years with fewer than {data.min_group} graduates are joined into “Other years”.
      </p>
      {data.outcomes_by_year.length ? (
        <StackedRows
          label="Graduation year"
          parts={[
            { label: "Job now", barClass: "bg-chart-graduate" },
            { label: "Had a job", barClass: "bg-chart-student" },
            { label: "Internship only", barClass: "bg-chart-intern" },
            { label: "Nothing listed", barClass: "bg-chart-grid" },
          ]}
          rows={data.outcomes_by_year.map((y) => ({
            label: y.year,
            values: [y.current_job, y.past_job, y.internship_only, y.none_listed],
          }))}
        />
      ) : (
        <p className="py-6 text-center text-sm text-muted">Not enough graduates with a graduation year yet.</p>
      )}
    </section>
  );
}

function Quality({ data }: { data: AdminInsights }) {
  const q = data.quality;
  const share = (k: number, n: number) => (n ? k / n : 0);
  return (
    <section className="card p-5">
      <h2 className="font-bold text-heading">Data quality</h2>
      <p className="mb-3 text-xs text-muted">
        How complete the {q.profiles} profiles are ({q.graduates} graduates, {q.joined} signed-up members, {q.restricted} with limited
        visibility). Low bars mean the matching numbers above rest on less data. {q.student_activities} roles in student clubs
        and teams are not counted as jobs or employers.
      </p>
      <div className="grid gap-5 md:grid-cols-2">
        <PercentList
          label="Profiles with"
          barClass="bg-chart-graduate"
          data={[
            { label: "A major", share: share(q.with_major, q.profiles) },
            { label: "A graduation year", share: share(q.with_graduation_year, q.profiles) },
            { label: "Skills (open profiles)", share: share(q.with_skills, q.profiles - q.restricted) },
            { label: "A job or internship (open profiles)", share: share(q.with_work, q.profiles - q.restricted) },
          ]}
        />
        <PercentList
          label={`Of ${q.work_entries} jobs and internships`}
          barClass="bg-chart-student"
          data={[
            { label: `Have a start date (${q.work_with_start} of ${q.work_entries})`, share: share(q.work_with_start, q.work_entries) },
            { label: `Title matched to a job field (${q.titles_with_field})`, share: share(q.titles_with_field, q.work_entries) },
          ]}
        />
      </div>
    </section>
  );
}
