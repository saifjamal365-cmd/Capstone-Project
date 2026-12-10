// The Career insights sections shared by the member page (/insights) and the admin page (/admin/insights).
import Link from "next/link";
import { BarList, PercentList, StatTile } from "@/components/charts";
import { CompanyList } from "@/components/company-list";
import { Icon } from "@/components/icons";
import { Tabs } from "@/components/ui";
import { type InsightBlock, type MembersInsights, pct } from "@/lib/insights";

const ALL = "all";

export function pickMajor(data: MembersInsights, wanted: string | undefined, fallback?: string | null) {
  if (wanted && (wanted === ALL || data.by_major[wanted])) return wanted;
  if (fallback && data.by_major[fallback]) return fallback;
  return ALL;
}

export function InsightsView({
  data,
  major,
  baseHref,
  mySkills,
}: {
  data: MembersInsights;
  major: string;
  baseHref: string;
  mySkills?: Set<string>;
}) {
  const block = major === ALL ? data.all : data.by_major[major]!;
  const tabs = [
    { key: ALL, label: "All majors", href: `${baseHref}?major=${ALL}` },
    ...Object.keys(data.by_major).map((m) => ({ key: m, label: m, href: `${baseHref}?major=${encodeURIComponent(m)}` })),
  ];
  const t = block.time_to_job;
  const i = block.internship_to_job;

  return (
    <>
      <section className="card overflow-hidden">
        <Tabs items={tabs} active={major} />
        <p className="px-5 py-3 text-xs text-muted">
          Majors are listed when at least {data.min_group} of their graduates are on HTU NEXTSTEP.
        </p>
      </section>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Profiles" value={block.people} hint={`${block.graduates} graduates`} />
        <StatTile label="With a job listed" value={block.fields.n} hint="Graduates, now or most recent" />
        <StatTile
          label="First job"
          value={t ? `${t.median_months} mo` : "—"}
          hint={t ? "Median time after graduation" : "Not enough data yet"}
        />
        <StatTile label="Internship → job" value={i ? pct(i.got_job) : "—"} hint={i ? `Of ${i.interns} who finished one` : "Not enough data yet"} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Fields block={block} />
        <InternFields block={block} />
        <TimeToJob block={block} />
        <Internships block={block} />
      </div>

      <Companies block={block} />

      <Skills data={data} mySkills={mySkills} />
      <About data={data} />
    </>
  );
}

function Card({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <section className="card p-5">
      <h2 className="font-bold text-heading">{title}</h2>
      {subtitle && <p className="mb-3 text-xs text-muted">{subtitle}</p>}
      {children}
    </section>
  );
}

function NotEnough({ what }: { what: string }) {
  return <p className="py-6 text-center text-sm text-muted">Not enough people yet to show {what} without pointing to individuals.</p>;
}

function Fields({ block }: { block: InsightBlock }) {
  const rows = block.fields.rows;
  const onlyOther = rows.length === 1 && rows[0]!.field === "Other fields";
  return (
    <Card title="Where graduates work" subtitle={`Job field of the current (or last) job of ${block.fields.n} graduates`}>
      {rows.length && !onlyOther ? (
        <BarList data={rows.map((r) => ({ label: `${r.field} · ${pct(r.share)}`, value: r.n }))} barClass="bg-chart-graduate" label="Job field" />
      ) : (
        <NotEnough what="job fields for this major" />
      )}
    </Card>
  );
}

function InternFields({ block }: { block: InsightBlock }) {
  const rows = block.intern_fields.rows;
  const onlyOther = rows.length === 1 && rows[0]!.field === "Other fields";
  return (
    <Card title="Where students intern" subtitle={`Field of the latest internship of ${block.intern_fields.n} students, interns and graduates`}>
      {rows.length && !onlyOther ? (
        <BarList data={rows.map((r) => ({ label: `${r.field} · ${pct(r.share)}`, value: r.n }))} barClass="bg-chart-intern" label="Internship field" />
      ) : (
        <NotEnough what="internship fields for this major" />
      )}
    </Card>
  );
}

function TimeToJob({ block }: { block: InsightBlock }) {
  const t = block.time_to_job;
  return (
    <Card
      title="Time to first job"
      subtitle={t ? `${t.n} of ${t.graduates} graduates list a full-time job after graduation` : "Months from graduation (July) to the first full-time job"}
    >
      {t ? (
        <>
          <p className="mb-3 text-sm">
            Half found their first job within <strong className="text-heading">{t.median_months} months</strong> of graduating.
          </p>
          <PercentList
            label="Had a full-time job"
            barClass="bg-chart-student"
            data={[
              { label: "By graduation", share: t.by_graduation },
              { label: "Within 6 months", share: t.within_6 },
              { label: "Within 12 months", share: t.within_12 },
            ]}
          />
        </>
      ) : (
        <NotEnough what="time to first job" />
      )}
    </Card>
  );
}

function Internships({ block }: { block: InsightBlock }) {
  const i = block.internship_to_job;
  return (
    <Card title="From internship to job" subtitle={i ? `${i.interns} people who finished an internship` : "People who finished an internship"}>
      {i ? (
        <PercentList
          label="After the internship"
          barClass="bg-chart-intern"
          data={[
            { label: "Later got a full-time job", share: i.got_job },
            ...(i.same_company !== null ? [{ label: "Hired by the same company", share: i.same_company }] : []),
          ]}
        />
      ) : (
        <NotEnough what="internship results" />
      )}
    </Card>
  );
}

function Companies({ block }: { block: InsightBlock }) {
  const { jobs, internships } = block.companies;
  return (
    <Card title="Companies that hire HTU people" subtitle="Companies that hired the most HTU people come first. Click a company to find people who worked there.">
      <div className="grid gap-6 lg:grid-cols-2">
        <div>
          <h3 className="mb-2 text-sm font-bold text-heading">
            Jobs <span className="font-normal text-muted">· {jobs.length} companies</span>
          </h3>
          {jobs.length ? <CompanyList names={jobs} /> : <p className="text-sm text-muted">No jobs listed yet.</p>}
        </div>
        <div>
          <h3 className="mb-2 text-sm font-bold text-heading">
            Internships <span className="font-normal text-muted">· {internships.length} companies</span>
          </h3>
          {internships.length ? <CompanyList names={internships} /> : <p className="text-sm text-muted">No internships listed yet.</p>}
        </div>
      </div>
    </Card>
  );
}

function Skills({ data, mySkills }: { data: MembersInsights; mySkills?: Set<string> }) {
  return (
    <section className="card p-5">
      <h2 className="font-bold text-heading">Top skills by job field</h2>
      <p className="mb-4 text-xs text-muted">
        Across all majors. The bar shows how many people in the field list the skill; “×” shows how many times more common it is
        in that field than across everyone.{mySkills ? " Skills you already have are ticked." : ""}
        {mySkills && (
          <>
            {" "}
            <Link href="/path" className="font-semibold text-brand hover:underline">
              Compare your skills with one job in Path to your goal →
            </Link>
          </>
        )}
      </p>
      {data.skills_by_field.length ? (
        <div className="grid gap-5 md:grid-cols-2">
          {data.skills_by_field.map((f) => (
            <div key={f.field}>
              <h3 className="mb-2 text-sm font-bold text-heading">
                {f.field} <span className="font-normal text-muted">· {f.n} people</span>
              </h3>
              <PercentList
                label="Skill"
                barClass="bg-chart-student"
                data={f.skills.map((s) => ({
                  label: s.skill,
                  share: s.share,
                  extra: (
                    <>
                      {s.lift >= 1.5 && <span className="shrink-0 text-xs text-muted tabular-nums">{s.lift.toFixed(1)}×</span>}
                      {mySkills?.has(s.skill.toLowerCase()) && (
                        <span className="flex shrink-0 items-center text-xs font-semibold text-accent" title="You have this skill">
                          <Icon name="check" size={14} />
                          <span className="sr-only">You have this skill</span>
                        </span>
                      )}
                    </>
                  ),
                }))}
              />
            </div>
          ))}
        </div>
      ) : (
        <NotEnough what="skills by field" />
      )}
    </section>
  );
}

function About({ data }: { data: MembersInsights }) {
  return (
    <section className="card p-5 text-sm">
      <h2 className="mb-2 font-bold text-heading">About these numbers</h2>
      <ul className="list-disc space-y-1 pl-5 text-muted">
        <li>
          Worked out from {data.all.people} HTU profiles on HTU NEXTSTEP (imported public profiles and members). Updated{" "}
          {new Date(data.computed_at).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}.
        </li>
        <li>
          Every number is about a group of at least {data.min_group} people. Smaller groups are joined into “Other” or left out, so
          nobody can be picked out. Profiles with limited visibility only add their stage, major and graduation year.
        </li>
        <li>
          People who are active online and have good news to share are more likely to list it, so real outcomes may be a little
          lower than shown. Treat these numbers as a guide, not a promise.
        </li>
        <li>Job fields come from job titles (for example “Data Analyst” → Data &amp; AI); unusual titles are counted as “Other”.</li>
      </ul>
    </section>
  );
}
