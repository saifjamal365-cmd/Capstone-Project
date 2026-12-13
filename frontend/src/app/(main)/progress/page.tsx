import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Icon, type IconName } from "@/components/icons";
import { SubmitButton } from "@/components/submit-button";
import { Field, FormError, FormSuccess, PageHeader } from "@/components/ui";
import { requireProfile } from "@/lib/auth";
import { getProfile } from "@/lib/data";
import { monthYear } from "@/lib/format";
import type { Stage } from "@/lib/types";
import { addMilestone, deleteMilestone } from "./actions";

export const metadata: Metadata = { title: "My progress" };

const ICON: Record<string, IconName> = {
  education: "graduation",
  job_start: "briefcase",
  internship_start: "rocket",
  competition: "award",
  achievement: "award",
  certificate: "certificate",
  project: "folder",
  stage_change: "flag",
};

export default function ProgressPage({ searchParams }: PageProps<"/progress">) {
  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <Suspense fallback={<div className="card h-96 animate-pulse" />}>
        <Progress searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Progress({ searchParams }: { searchParams: PageProps<"/progress">["searchParams"] }) {
  const me = await requireProfile();
  const sp = await searchParams;
  const p = (await getProfile(me.id))!;
  const milestones = [...p.milestones].sort((a, b) => (b.happened_on ?? "0").localeCompare(a.happened_on ?? "0"));
  const skills = p.profile_skills.length;

  const checklist: [boolean, string, string][] = [
    [!!p.headline, "Add a headline", "/profile/edit#basics"],
    [!!p.bio, "Write a short About", "/profile/edit#basics"],
    [!!p.career_goal, "Set a career goal", "/profile/edit#basics"],
    [skills >= 3, "Add at least 3 skills", "/profile/edit#skills"],
    [p.experiences.length > 0, "Add an internship or job", "/profile/edit#experience"],
    [p.projects.length > 0, "Add a project", "/profile/edit#projects"],
    [p.verification === "verified", "Get verified", "/profile/edit#verification"],
  ];
  const done = checklist.filter((c) => c[0]).length;
  const pct = Math.round((done / checklist.length) * 100);

  return (
    <>
      <PageHeader
        icon="trend"
        title="My progress"
        subtitle="Your journey from first year to your career, in one place."
        action={
          <Link href="/path" className="btn-outline">
            <Icon name="rocket" size={16} /> Path to your goal
          </Link>
        }
      />

      <StagePath stage={p.stage} />

      <div className="grid gap-4 md:grid-cols-[1fr_280px]">
        <section className="card p-5 sm:p-6">
          <h2 className="section-title mb-4">Journey timeline</h2>
          <FormError error={typeof sp.error === "string" ? sp.error : undefined} />
          {sp.saved && <FormSuccess text="Added to your journey." />}
          {milestones.length ? (
            <ol className="relative mt-2 ml-4 border-l-2 border-line">
              {milestones.map((m) => (
                <li key={m.id} className="group relative pb-5 pl-7 last:pb-0">
                  <span className="absolute top-0 -left-[15px] grid size-7 place-items-center rounded-full border-2 border-surface bg-brand-soft text-brand">
                    <Icon name={ICON[m.type] ?? "flag"} size={14} />
                  </span>
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-muted uppercase">{monthYear(m.happened_on) ?? "Date not set"}</p>
                      <p className="font-semibold text-heading">{m.title}</p>
                      {m.description && <p className="text-sm text-muted">{m.description}</p>}
                    </div>
                    <form action={deleteMilestone.bind(null, m.id)}>
                      <button type="submit" className="p-1 text-muted hover:text-danger" aria-label={`Remove ${m.title}`}>
                        <Icon name="trash" size={14} />
                      </button>
                    </form>
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-sm text-muted">No steps yet. Add your first achievement below.</p>
          )}

          <details className="mt-6 border border-dashed border-line p-3" open={!milestones.length}>
            <summary className="cursor-pointer list-none font-semibold text-brand">
              <Icon name="plus" size={16} className="inline" /> Add a step
            </summary>
            <form action={addMilestone} className="mt-3 space-y-3">
              <div className="grid gap-3 sm:grid-cols-[180px_1fr]">
                <Field label="Type">
                  <select name="type" className="input" defaultValue="achievement">
                    <option value="achievement">Achievement</option>
                    <option value="competition">Competition</option>
                    <option value="certificate">Certificate</option>
                    <option value="project">Project</option>
                    <option value="education">Education</option>
                  </select>
                </Field>
                <Field label="Title">
                  <input name="title" required maxLength={150} placeholder="e.g. 2nd place at the HTU Hackathon" className="input" />
                </Field>
              </div>
              <div className="grid gap-3 sm:grid-cols-[180px_1fr]">
                <Field label="Date">
                  <input name="happened_on" type="date" className="input" />
                </Field>
                <Field label="Details (optional)">
                  <input name="description" maxLength={500} className="input" />
                </Field>
              </div>
              <SubmitButton pending="Adding…">Add to journey</SubmitButton>
            </form>
          </details>
        </section>

        <aside className="space-y-4">
          <section className="card p-4">
            <h2 className="font-bold text-heading">Profile strength</h2>
            <div className="mt-2 flex items-center gap-3">
              <div className="h-2 flex-1 bg-surface-2" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
                <div className="h-2 bg-brand-fill" style={{ width: `${pct}%` }} />
              </div>
              <span className="text-sm font-bold">{pct}%</span>
            </div>
            <ul className="mt-3 space-y-1.5 text-sm">
              {checklist.map(([ok, label, href]) => (
                <li key={label} className="flex items-center gap-2">
                  <Icon name={ok ? "check" : "plus"} size={16} className={ok ? "text-accent" : "text-muted"} />
                  {ok ? (
                    <span className="text-muted line-through">{label}</span>
                  ) : (
                    <Link href={href} className="font-semibold hover:text-brand hover:underline">
                      {label}
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </section>
          <section className="card p-4">
            <h2 className="font-bold text-heading">So far</h2>
            <dl className="mt-3 grid grid-cols-2 gap-2 text-center">
              {(
                [
                  ["Experiences", p.experiences.length],
                  ["Projects", p.projects.length],
                  ["Skills", skills],
                  ["Milestones", p.milestones.length],
                ] as const
              ).map(([label, n]) => (
                <div key={label} className="bg-surface-2 py-2">
                  <dd className="text-xl font-bold text-heading">{n}</dd>
                  <dt className="text-xs text-muted">{label}</dt>
                </div>
              ))}
            </dl>
          </section>
        </aside>
      </div>
    </>
  );
}

function StagePath({ stage }: { stage: Stage }) {
  const steps: [Stage, string, IconName][] = [
    ["student", "Student", "graduation"],
    ["intern", "Intern", "rocket"],
    ["graduate", "Graduate", "briefcase"],
  ];
  const at = steps.findIndex((s) => s[0] === stage);
  return (
    <section className="card p-5" aria-label="Your stage">
      <ol className="flex items-center">
        {steps.map(([key, label, icon], i) => (
          <li key={key} className={`flex items-center ${i < steps.length - 1 ? "flex-1" : ""}`}>
            <span className="flex flex-col items-center gap-1">
              <span
                className={`grid size-11 place-items-center rounded-full border-2 ${
                  i <= at ? "border-brand bg-brand-fill text-white" : "border-line bg-surface text-muted"
                }`}
              >
                <Icon name={i < at ? "check" : icon} size={20} />
              </span>
              <span className={`text-sm font-semibold ${i === at ? "text-heading" : "text-muted"}`}>
                {label}
                {i === at && <span className="sr-only"> (you are here)</span>}
              </span>
            </span>
            {i < steps.length - 1 && <span className={`mx-2 mb-6 h-0.5 flex-1 ${i < at ? "bg-brand-fill" : "bg-line"}`} />}
          </li>
        ))}
      </ol>
    </section>
  );
}
