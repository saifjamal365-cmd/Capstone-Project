import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Icon } from "@/components/icons";
import { SubmitButton } from "@/components/submit-button";
import { Field, FormError, FormSuccess, PageHeader } from "@/components/ui";
import { requireProfile } from "@/lib/auth";
import { getMajors } from "@/lib/data";
import { dateRange } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import type { MyProfile } from "@/lib/types";
import {
  addMySkills,
  addProject,
  deleteExperience,
  deleteProject,
  removeSkill,
  requestVerification,
  saveBasics,
  saveExperience,
} from "./actions";

export const metadata: Metadata = { title: "Edit profile" };

const TOPICS = ["Internships", "Career advice", "Interview prep", "Choosing a track", "Projects", "Studying abroad"];
const EXP_TYPES = [
  ["internship", "Internship"],
  ["apprenticeship", "Apprenticeship"],
  ["job", "Job"],
  ["volunteer", "Volunteer"],
  ["other", "Other"],
] as const;

export default function EditProfilePage({ searchParams }: PageProps<"/profile/edit">) {
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Suspense fallback={<div className="card h-96 animate-pulse" />}>
        <Editor searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

type Row = Record<string, unknown>;

async function Editor({ searchParams }: { searchParams: PageProps<"/profile/edit">["searchParams"] }) {
  const me = await requireProfile();
  const sp = await searchParams;
  const section = typeof sp.s === "string" ? sp.s : "";
  const error = typeof sp.error === "string" ? sp.error : undefined;
  const note = (s: string) =>
    section === s ? (
      <div className="mb-4">
        <FormError error={error} />
        {!error && sp.saved && (
          <FormSuccess
            text={sp.saved === "intern" ? "Saved. You are now an Intern on HTU NEXTSTEP. You can change this under Stage above." : "Saved."}
          />
        )}
      </div>
    ) : null;

  const supabase = await createClient();
  const [majors, skills, exps, projects] = await Promise.all([
    getMajors(),
    supabase.from("profile_skills").select("skills(id, name)").eq("profile_id", me.id),
    supabase
      .from("experiences")
      .select("id, title, type, start_date, end_date, description, companies(name)")
      .eq("profile_id", me.id)
      .order("start_date", { ascending: false, nullsFirst: false }),
    supabase.from("projects").select("id, title, description, url, technologies").eq("profile_id", me.id).order("created_at"),
  ]);
  const skillRows = ((skills.data ?? []) as unknown as { skills: { id: string; name: string } | null }[])
    .map((r) => r.skills)
    .filter((s): s is { id: string; name: string } => !!s)
    .sort((a, b) => a.name.localeCompare(b.name));
  const expRows = (exps.data ?? []) as unknown as (Row & {
    id: string;
    title: string;
    type: string;
    start_date: string | null;
    end_date: string | null;
    description: string | null;
    companies: { name: string } | null;
  })[];
  const projectRows = (projects.data ?? []) as { id: string; title: string; description: string | null; url: string | null; technologies: string[] }[];

  return (
    <>
      <PageHeader
        icon="edit"
        title="Edit your profile"
        subtitle="Keep it up to date: your journey from first year to your career."
        action={
          <div className="flex flex-wrap gap-2">
            <Link href="/profile/import" className="btn-outline">
              <Icon name="upload" size={16} /> Import from LinkedIn
            </Link>
            <Link href={`/profile/${me.id}`} className="btn-outline">
              View profile
            </Link>
          </div>
        }
      />
      <nav className="card flex gap-1 overflow-x-auto p-2 text-sm font-semibold" aria-label="Sections">
        {[
          ["basics", "Basics"],
          ["skills", "Skills"],
          ["experience", "Experience"],
          ["projects", "Projects"],
          ["verification", "Verification"],
        ].map(([id, label]) => (
          <a key={id} href={`#${id}`} className="px-3 py-1.5 whitespace-nowrap text-muted hover:bg-surface-2 hover:text-heading">
            {label}
          </a>
        ))}
      </nav>

      <section id="basics" className="card scroll-mt-20 p-5 sm:p-6">
        <h2 className="section-title mb-4">Basics and goals</h2>
        {note("basics")}
        <Basics me={me} majors={majors} />
      </section>

      <section id="skills" className="card scroll-mt-20 p-5 sm:p-6">
        <h2 className="section-title mb-4">Skills</h2>
        {note("skills")}
        {skillRows.length ? (
          <ul className="mb-4 flex flex-wrap gap-2">
            {skillRows.map((s) => (
              <li key={s.id}>
                <form action={removeSkill.bind(null, s.id)} className="chip gap-1 pr-1 text-sm">
                  {s.name}
                  <button type="submit" className="text-muted hover:text-danger" aria-label={`Remove ${s.name}`}>
                    <Icon name="close" size={14} />
                  </button>
                </form>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mb-4 text-sm text-muted">No skills yet. Skills help us suggest mentors for you.</p>
        )}
        <form action={addMySkills} className="flex gap-2">
          <label className="flex-1">
            <span className="sr-only">New skills</span>
            <input name="skills" required className="input" placeholder="Add skills, separated by commas (e.g. Python, SQL)" />
          </label>
          <SubmitButton pending="Adding…">Add</SubmitButton>
        </form>
      </section>

      <section id="experience" className="card scroll-mt-20 p-5 sm:p-6">
        <h2 className="section-title mb-1">Internships and jobs</h2>
        <p className="mb-4 text-sm text-muted">New internships and jobs are also added to your journey timeline.</p>
        {note("experience")}
        <ul className="mb-4 divide-y divide-line border border-line">
          {expRows.map((e) => (
            <li key={e.id} className="p-3">
              <details>
                <summary className="flex cursor-pointer list-none items-start gap-3">
                  <Icon name="briefcase" size={20} className="mt-0.5 text-muted" />
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-heading">{e.title}</span>
                    <span className="block text-sm text-muted">
                      {[e.companies?.name, dateRange(e.start_date, e.end_date)].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  <span className="text-sm font-semibold text-brand">Edit</span>
                </summary>
                <div className="mt-3 border-t border-line pt-3">
                  <ExperienceForm exp={e} />
                  <form action={deleteExperience.bind(null, e.id)} className="mt-2">
                    <button type="submit" className="btn-ghost px-0 text-sm text-danger">
                      <Icon name="trash" size={14} /> Delete this experience
                    </button>
                  </form>
                </div>
              </details>
            </li>
          ))}
          {!expRows.length && <li className="p-3 text-sm text-muted">Nothing yet.</li>}
        </ul>
        <details className="border border-dashed border-line p-3" open={!expRows.length}>
          <summary className="cursor-pointer list-none font-semibold text-brand">
            <Icon name="plus" size={16} className="inline" /> Add internship or job
          </summary>
          <div className="mt-3">
            <ExperienceForm />
          </div>
        </details>
      </section>

      <section id="projects" className="card scroll-mt-20 p-5 sm:p-6">
        <h2 className="section-title mb-4">Projects</h2>
        {note("projects")}
        <ul className="mb-4 divide-y divide-line border border-line">
          {projectRows.map((p) => (
            <li key={p.id} className="flex items-start gap-3 p-3">
              <Icon name="folder" size={20} className="mt-0.5 text-muted" />
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-heading">{p.title}</p>
                {p.technologies.length > 0 && <p className="text-xs text-muted">{p.technologies.join(" · ")}</p>}
              </div>
              <form action={deleteProject.bind(null, p.id)}>
                <button type="submit" className="btn-ghost px-2 text-sm text-danger" aria-label={`Delete ${p.title}`}>
                  <Icon name="trash" size={14} />
                </button>
              </form>
            </li>
          ))}
          {!projectRows.length && <li className="p-3 text-sm text-muted">Nothing yet.</li>}
        </ul>
        <details className="border border-dashed border-line p-3">
          <summary className="cursor-pointer list-none font-semibold text-brand">
            <Icon name="plus" size={16} className="inline" /> Add project
          </summary>
          <form action={addProject} className="mt-3 space-y-3">
            <Field label="Title">
              <input name="title" required maxLength={150} className="input" />
            </Field>
            <Field label="What did you build?">
              <textarea name="description" rows={3} maxLength={1500} className="input" />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Link (optional)">
                <input name="url" type="url" placeholder="https://github.com/…" className="input" />
              </Field>
              <Field label="Technologies" hint="Separate with commas.">
                <input name="technologies" placeholder="Python, React" className="input" />
              </Field>
            </div>
            <SubmitButton pending="Saving…">Add project</SubmitButton>
          </form>
        </details>
      </section>

      <section id="verification" className="card scroll-mt-20 p-5 sm:p-6">
        <h2 className="section-title mb-4">Verification</h2>
        {note("verification")}
        <Verification me={me} />
      </section>
    </>
  );
}

function Basics({ me, majors }: { me: MyProfile; majors: string[] }) {
  return (
    <form action={saveBasics} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Full name">
          <input name="full_name" required defaultValue={me.full_name} className="input" />
        </Field>
        <Field label="Headline">
          <input name="headline" defaultValue={me.headline ?? ""} maxLength={220} className="input" />
        </Field>
      </div>
      <Field label="About">
        <textarea name="bio" rows={4} defaultValue={me.bio ?? ""} maxLength={2000} className="input" />
      </Field>
      <Field label="LinkedIn profile link (optional)" hint="Shown as a LinkedIn button on your profile.">
        <input
          name="linkedin_url"
          type="url"
          defaultValue={me.linkedin_url ?? ""}
          maxLength={200}
          placeholder="https://www.linkedin.com/in/your-name"
          className="input"
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Stage" hint="Changing it adds a step to your journey.">
          <select name="stage" defaultValue={me.stage} className="input">
            <option value="student">Student</option>
            <option value="intern">Intern</option>
            <option value="graduate">Graduate</option>
          </select>
        </Field>
        <Field label="Major">
          <select name="major" defaultValue={me.major ?? ""} className="input">
            <option value="">Choose…</option>
            {[...new Set([...(me.major ? [me.major] : []), ...majors])].map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </Field>
        <Field label="Graduation year">
          <input name="graduation_year" type="number" min={2015} max={2035} defaultValue={me.graduation_year ?? ""} className="input" />
        </Field>
      </div>
      <Field label="Career goal">
        <textarea name="career_goal" rows={2} defaultValue={me.career_goal ?? ""} maxLength={300} className="input" />
      </Field>
      <Field label="Roles you are aiming for" hint="Separate with commas.">
        <input name="target_roles" defaultValue={me.target_roles.join(", ")} className="input" />
      </Field>
      <fieldset className="space-y-2">
        <legend className="label">Mentorship</legend>
        <label className="flex items-center gap-2">
          <input type="checkbox" name="seeking_mentor" defaultChecked={me.seeking_mentor} className="size-4 accent-brand" />
          I am looking for a mentor
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" name="open_to_mentor" defaultChecked={me.open_to_mentor} className="size-4 accent-brand" />
          I am open to mentoring others
        </label>
        <div className="flex flex-wrap gap-1.5 pt-1">
          {TOPICS.map((t) => (
            <label key={t} className="chip cursor-pointer has-checked:border-brand has-checked:bg-brand-soft has-checked:text-brand">
              <input type="checkbox" name="mentor_topics" value={t} defaultChecked={me.mentor_topics.includes(t)} className="sr-only" />
              {t}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset id="privacy" className="scroll-mt-20 space-y-1">
        <legend className="label">Privacy</legend>
        <label className="flex items-start gap-2">
          <input type="checkbox" name="restricted" defaultChecked={me.restricted} className="mt-1 size-4 accent-brand" />
          <span>
            Restrict my profile
            <span className="block text-xs text-muted">
              Members you have not talked with see only your name, stage, major and headline. They can still message you.
            </span>
          </span>
        </label>
      </fieldset>
      <SubmitButton pending="Saving…">Save changes</SubmitButton>
    </form>
  );
}

function ExperienceForm({
  exp,
}: {
  exp?: { id: string; title: string; type: string; start_date: string | null; end_date: string | null; description: string | null; companies: { name: string } | null };
}) {
  const ym = (d: string | null | undefined) => (d ? d.slice(0, 7) : "");
  return (
    <form action={saveExperience.bind(null, exp?.id ?? null)} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Title">
          <input name="title" required defaultValue={exp?.title} maxLength={150} placeholder="Data Analyst Intern" className="input" />
        </Field>
        <Field label="Company">
          <input name="company" defaultValue={exp?.companies?.name ?? ""} maxLength={120} placeholder="Zain Jordan" className="input" />
        </Field>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Type">
          <select name="type" defaultValue={exp?.type ?? "internship"} className="input">
            {EXP_TYPES.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Start">
          <input name="start" type="month" defaultValue={ym(exp?.start_date)} className="input" />
        </Field>
        <Field label="End">
          <input name="end" type="month" defaultValue={ym(exp?.end_date)} className="input" />
        </Field>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="current" defaultChecked={!!exp && !exp.end_date} className="size-4 accent-brand" /> I work here now
      </label>
      <Field label="Description">
        <textarea name="description" rows={2} defaultValue={exp?.description ?? ""} maxLength={1500} className="input" />
      </Field>
      <SubmitButton pending="Saving…">{exp ? "Save" : "Add"}</SubmitButton>
    </form>
  );
}

function Verification({ me }: { me: MyProfile }) {
  const STATUS: Record<MyProfile["verification"], [string, string]> = {
    verified: ["Verified", "Your HTU membership is confirmed."],
    pending: ["Waiting for review", "The HTU NEXTSTEP team will check your account soon."],
    flagged: ["Claim under review", "You claimed an imported profile. The team will confirm it is you."],
    unverified: ["Not verified", "Sign up with your @htu.edu.jo email, or give another email below."],
    rejected: ["Not approved", "Contact HTU Career Services to appeal."],
  };
  const [label, text] = STATUS[me.verification];
  return (
    <div className="space-y-4">
      <div className={`flex items-start gap-3 border-l-4 p-3 ${me.verification === "verified" ? "border-accent bg-accent-soft" : "border-brand bg-brand-soft"}`}>
        <Icon name="shield" size={22} className={me.verification === "verified" ? "text-accent" : "text-brand"} />
        <div>
          <p className="font-bold text-heading">{label}</p>
          <p className="text-sm">{text}</p>
          {me.university_email && <p className="mt-1 text-xs text-muted">University email: {me.university_email}</p>}
          {me.verified_alt_email && <p className="mt-1 text-xs text-muted">Other email: {me.verified_alt_email}</p>}
        </div>
      </div>
      {me.verification !== "verified" && (
        <form action={requestVerification} className="space-y-2">
          <Field label="Graduated and your university email is closed?" hint="Give an email we can check (for example, the one HTU has on record).">
            <input name="alt_email" type="email" required className="input" placeholder="name@example.com" />
          </Field>
          <SubmitButton pending="Sending…" className="btn-outline">
            Ask for verification
          </SubmitButton>
        </form>
      )}
    </div>
  );
}
