import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Icon } from "@/components/icons";
import { PersonRow } from "@/components/people";
import { SubmitButton } from "@/components/submit-button";
import { EmptyState, PageHeader } from "@/components/ui";
import { requireProfile } from "@/lib/auth";
import { getMySkills } from "@/lib/data";
import { type GoalRole, getInsights, pct, pickRole, skillKeys } from "@/lib/insights";
import { createClient } from "@/lib/supabase/server";
import type { MyProfile, Stage } from "@/lib/types";
import { addGoalSkill, saveGoal } from "./actions";

export const metadata: Metadata = { title: "Path to your goal" };

const HELP_SKILLS = 3; // missing skills we look for helpers for
const HELPERS = 3; // people shown per missing skill

export default function PathPage({ searchParams }: PageProps<"/path">) {
  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <PageHeader
        icon="rocket"
        title="Path to your goal"
        subtitle="Pick the job you are aiming for. See the skills HTU people in that job have, which ones you have, and who can help."
      />
      <Suspense fallback={<div className="card h-96 animate-pulse" />}>
        <Path searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Path({ searchParams }: { searchParams: PageProps<"/path">["searchParams"] }) {
  const me = await requireProfile();
  const { role: wanted } = await searchParams;
  const [insights, mySkillNames] = await Promise.all([getInsights("members"), getMySkills(me.id)]);
  const roles = insights?.data.roles ?? [];
  if (!roles.length) {
    return (
      <section className="card">
        <EmptyState icon="rocket" title="Not ready yet" text="The university team has not run the analysis yet. Please check back soon." />
      </section>
    );
  }
  const role = pickRole(roles, typeof wanted === "string" ? wanted : undefined, me.target_roles, me.career_goal);
  const mine = new Set(mySkillNames.flatMap(skillKeys));
  const has = (skill: string) => skillKeys(skill).some((k) => mine.has(k));
  const saved = !!role && me.target_roles[0]?.toLowerCase().trim() === role.name.toLowerCase();

  return (
    <>
      <Picker roles={roles} role={role} saved={saved} />
      {!role ? (
        <section className="card">
          <EmptyState icon="compass" title="Which job are you aiming for?" text="Choose a role above to see your path." />
        </section>
      ) : role.n === null ? (
        <section className="card">
          <EmptyState
            icon="people"
            title="Not enough HTU people in this role yet"
            text="Fewer than 5 HTU people on HTU NEXTSTEP have worked as this, so we cannot show their skills without pointing to individuals. Try a related role."
          />
        </section>
      ) : (
        <Gap role={role} has={has} me={me} />
      )}
    </>
  );
}

function Picker({ roles, role, saved }: { roles: GoalRole[]; role: GoalRole | null; saved: boolean }) {
  return (
    <section className="card flex flex-wrap items-end gap-3 p-5">
      <form action="/path" className="flex flex-1 flex-wrap items-end gap-2">
        <label className="min-w-56 flex-1">
          <span className="label">The job I am aiming for</span>
          <select name="role" defaultValue={role?.id ?? ""} className="input">
            <option value="" disabled>
              Choose a role…
            </option>
            {roles.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
                {r.n === null ? " (not enough data yet)" : ""}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className="btn-outline">
          Show my path
        </button>
      </form>
      {role &&
        (saved ? (
          <p className="flex items-center gap-1 text-sm font-semibold text-accent">
            <Icon name="check" size={16} /> Saved as your goal
          </p>
        ) : (
          <form action={saveGoal.bind(null, role.id)}>
            <SubmitButton pending="Saving…">Save as my goal</SubmitButton>
          </form>
        ))}
    </section>
  );
}

async function Gap({ role, has, me }: { role: GoalRole; has: (s: string) => boolean; me: MyProfile }) {
  const have = role.skills.filter((s) => has(s.skill));
  const missing = role.skills.filter((s) => !has(s.skill));
  const score = role.skills.length ? have.length / role.skills.length : 0;
  const helpers = await findHelpers(role, missing.slice(0, HELP_SKILLS).map((s) => s.skill), me.id);

  return (
    <>
      <section className="card p-5">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="font-bold text-heading">You have {have.length} of the {role.skills.length} skills</h2>
            <p className="text-sm text-muted">
              that are most common among the {role.n} HTU people who have worked as {role.name}.
            </p>
          </div>
          <p className="text-3xl font-bold text-heading tabular-nums">{pct(score)}</p>
        </div>
        <div className="mt-3 h-3 bg-chart-grid/60" role="img" aria-label={`${have.length} of ${role.skills.length} skills`}>
          <div className="h-3 rounded-r-[4px] bg-chart-graduate" style={{ width: `${score * 100}%`, minWidth: score ? 3 : 0 }} />
        </div>
      </section>

      <section className="card p-5">
        <h2 className="font-bold text-heading">Skills of HTU {role.name}s</h2>
        <p className="mb-4 text-xs text-muted">
          The bar shows how many of them list the skill; “×” shows how many times more common it is in this role than across all
          HTU people. General skills such as teamwork are left out.
        </p>
        <ul className="space-y-3">
          {[...missing, ...have]
            .sort((a, b) => b.share - a.share)
            .map((s) => {
              const ok = has(s.skill);
              return (
                <li key={s.skill} className="grid grid-cols-[1.5rem_1fr_auto] items-center gap-x-2 text-sm">
                  <span className={ok ? "text-accent" : "text-muted"} title={ok ? "You have this skill" : "You do not have this skill yet"}>
                    <Icon name={ok ? "check" : "plus"} size={18} />
                    <span className="sr-only">{ok ? "You have it" : "Missing"}</span>
                  </span>
                  <div className="min-w-0">
                    <div className="flex justify-between gap-2">
                      <span className={`truncate ${ok ? "" : "font-semibold text-heading"}`}>
                        {s.skill}
                        {s.lift >= 1.5 && <span className="ml-1.5 text-xs font-normal text-muted tabular-nums">{s.lift.toFixed(1)}×</span>}
                      </span>
                      <span className="text-heading tabular-nums">{pct(s.share)}</span>
                    </div>
                    <div className="mt-0.5 h-2 bg-chart-grid/60">
                      <div
                        className={`h-2 rounded-r-[4px] ${ok ? "bg-chart-graduate" : "bg-chart-student"}`}
                        style={{ width: `${s.share * 100}%` }}
                        title={`${pct(s.share)} of HTU ${role.name}s list ${s.skill}`}
                      />
                    </div>
                  </div>
                  <span className="flex gap-1">
                    {!ok && (
                      <>
                        <Link href={`/people?skill=${encodeURIComponent(s.skill)}`} className="btn-ghost px-2 py-1 text-xs" title={`Find HTU people who know ${s.skill}`}>
                          Find people
                        </Link>
                        <form action={addGoalSkill.bind(null, s.skill)}>
                          <SubmitButton className="btn-outline px-2 py-1 text-xs" pending="Adding…" title={`Add ${s.skill} to your profile`}>
                            I have it
                          </SubmitButton>
                        </form>
                      </>
                    )}
                  </span>
                </li>
              );
            })}
        </ul>
      </section>

      <section className="card overflow-hidden">
        <div className="p-5 pb-2">
          <h2 className="font-bold text-heading">People who can help</h2>
          <p className="text-xs text-muted">
            HTU graduates and interns who have worked as {role.name} and know a skill you are missing. People open to mentoring come first.
          </p>
        </div>
        {helpers.length ? (
          helpers.map(({ skill, people }) => (
            <div key={skill} className="border-t border-line">
              <h3 className="px-5 pt-3 text-sm font-bold text-heading">For {skill}</h3>
              {people.length ? (
                <ul className="divide-y divide-line">
                  {people.map((p) => (
                    <li key={p.id}>
                      <PersonRow person={p}>
                        {p.open_to_mentor && (
                          <p className="mt-1 flex items-center gap-1 text-xs font-semibold text-accent">
                            <Icon name="compass" size={14} /> Open to mentoring
                          </p>
                        )}
                      </PersonRow>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="px-5 pt-1 pb-4 text-sm text-muted">
                  Nobody in this role lists it yet.{" "}
                  <Link href={`/people?skill=${encodeURIComponent(skill)}`} className="text-brand hover:underline">
                    Find anyone who knows {skill}
                  </Link>
                </p>
              )}
            </div>
          ))
        ) : (
          <p className="px-5 pb-5 text-sm text-muted">You already have every skill on the list. Well done! Look at the mentors page for your next step.</p>
        )}
      </section>

      <p className="px-1 text-xs text-muted">
        Based on the public profiles of HTU people on HTU NEXTSTEP. Skills people list are a guide, not a rule: talk to a mentor about
        what matters most in this job. <Link href="/insights" className="text-brand hover:underline">See all career insights</Link>
      </p>
    </>
  );
}

type Helper = {
  id: string;
  full_name: string;
  headline: string | null;
  stage: Stage;
  major: string | null;
  graduation_year: number | null;
  open_to_mentor: boolean;
  auth_user_id: string | null;
  experiences: { title: string; type: string }[];
};

/** For each missing skill: up to 3 open-profile graduates or interns who worked in the role and list the skill. */
async function findHelpers(role: GoalRole, skills: string[], myId: string) {
  const supabase = await createClient();
  const inRole = new RegExp(role.pattern, "i");
  return Promise.all(
    skills.map(async (skill) => {
      const { data } = await supabase
        .from("profiles")
        .select(
          "id, full_name, headline, stage, major, graduation_year, open_to_mentor, auth_user_id, experiences(title, type), profile_skills!inner(skills!inner(name))",
        )
        .in("stage", ["graduate", "intern"])
        .eq("restricted", false)
        .eq("is_active", true)
        .neq("id", myId)
        .ilike("profile_skills.skills.name", skill.replace(/[%_]/g, ""))
        .limit(300);
      const people = ((data ?? []) as unknown as Helper[])
        .filter((p) => p.experiences.some((e) => ["job", "internship", "apprenticeship"].includes(e.type) && inRole.test(e.title)))
        .sort(
          (a, b) =>
            Number(b.open_to_mentor) - Number(a.open_to_mentor) ||
            Number(!!b.auth_user_id) - Number(!!a.auth_user_id) ||
            a.full_name.localeCompare(b.full_name),
        )
        .slice(0, HELPERS);
      return { skill, people };
    }),
  );
}
