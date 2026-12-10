import type { Metadata } from "next";
import { Suspense } from "react";
import { InsightsView, pickMajor } from "@/components/insights-view";
import { EmptyState, PageHeader } from "@/components/ui";
import { requireProfile } from "@/lib/auth";
import { getInsights } from "@/lib/insights";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Career insights" };

export default function InsightsPage({ searchParams }: PageProps<"/insights">) {
  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <PageHeader icon="chart" title="Career insights" subtitle="Where HTU people go after university, from the profiles on HTU NEXTSTEP." />
      <Suspense fallback={<div className="card h-96 animate-pulse" />}>
        <Insights searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Insights({ searchParams }: { searchParams: PageProps<"/insights">["searchParams"] }) {
  const me = await requireProfile();
  const { major } = await searchParams;
  const supabase = await createClient();
  const [insights, skills] = await Promise.all([
    getInsights("members"),
    supabase.from("profile_skills").select("skills(name)").eq("profile_id", me.id),
  ]);
  if (!insights) {
    return (
      <section className="card">
        <EmptyState icon="chart" title="Career insights are not ready yet" text="The university team has not run the analysis yet. Please check back soon." />
      </section>
    );
  }
  type Row = { skills: { name: string } | null };
  const mySkills = new Set(((skills.data ?? []) as unknown as Row[]).flatMap((r) => (r.skills ? [r.skills.name.toLowerCase()] : [])));
  const selected = pickMajor(insights.data, typeof major === "string" ? major : undefined, me.major);
  return <InsightsView data={insights.data} major={selected} baseHref="/insights" mySkills={mySkills} />;
}
