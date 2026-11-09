"use client";

import { useActionState } from "react";
import { createProfile, type OnboardingState } from "./actions";

const TOPICS = ["Internships", "Career advice", "Interview prep", "Choosing a track", "Projects", "Studying abroad"];

export function OnboardingForm({ majors }: { majors: string[] }) {
  const [state, action, pending] = useActionState<OnboardingState, FormData>(createProfile, undefined);

  return (
    <form action={action} className="space-y-8">
      <fieldset className="space-y-4">
        <legend className="section-title mb-2">About you</legend>
        <div>
          <label className="label" htmlFor="full_name">Full name</label>
          <input id="full_name" name="full_name" required className="input" autoComplete="name" />
        </div>
        <div>
          <label className="label" htmlFor="headline">Headline</label>
          <input id="headline" name="headline" className="input" placeholder="e.g. Data Science student | Python, SQL" maxLength={220} />
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="label" htmlFor="stage">I am a</label>
            <select id="stage" name="stage" required className="input" defaultValue="student">
              <option value="student">Student</option>
              <option value="intern">Intern</option>
              <option value="graduate">Graduate</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="label" htmlFor="major">Major</label>
            <select id="major" name="major" className="input" defaultValue="">
              <option value="">Choose…</option>
              {majors.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="label" htmlFor="graduation_year">Graduation year</label>
            <input id="graduation_year" name="graduation_year" type="number" min={2015} max={2035} className="input" placeholder="2027" />
          </div>
          <div className="sm:col-span-2">
            <label className="label" htmlFor="skills">Skills</label>
            <input id="skills" name="skills" className="input" placeholder="Python, SQL, Power BI" />
            <p className="mt-1 text-xs text-muted">Separate with commas.</p>
          </div>
        </div>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="section-title mb-2">Your goals</legend>
        <div>
          <label className="label" htmlFor="career_goal">Career goal</label>
          <textarea id="career_goal" name="career_goal" rows={2} className="input" placeholder="e.g. Become a data scientist in fintech" maxLength={300} />
        </div>
        <div>
          <label className="label" htmlFor="target_roles">Roles you are aiming for</label>
          <input id="target_roles" name="target_roles" className="input" placeholder="Data Scientist, ML Engineer" />
        </div>
      </fieldset>

      <fieldset className="space-y-3">
        <legend className="section-title mb-2">Mentorship</legend>
        <label className="flex items-start gap-3">
          <input type="checkbox" name="seeking_mentor" defaultChecked className="mt-1 size-4 accent-brand" />
          <span>
            <span className="font-semibold">I am looking for a mentor</span>
            <span className="block text-sm text-muted">We will suggest HTU graduates who match your goals.</span>
          </span>
        </label>
        <label className="flex items-start gap-3">
          <input type="checkbox" name="open_to_mentor" className="mt-1 size-4 accent-brand" />
          <span>
            <span className="font-semibold">I am open to mentoring others</span>
            <span className="block text-sm text-muted">Students can see you in their mentor suggestions.</span>
          </span>
        </label>
        <div>
          <p className="label">Topics I can help with or want help with</p>
          <div className="flex flex-wrap gap-2">
            {TOPICS.map((t) => (
              <label key={t} className="chip cursor-pointer gap-1.5 has-checked:border-brand has-checked:bg-brand-soft has-checked:text-brand">
                <input type="checkbox" name="mentor_topics" value={t} className="sr-only" />
                {t}
              </label>
            ))}
          </div>
        </div>
      </fieldset>

      {state?.error && (
        <p role="alert" className="border-l-4 border-brand bg-brand-soft px-3 py-2 text-sm text-danger">
          {state.error}
        </p>
      )}
      <button type="submit" disabled={pending} className="btn-primary w-full py-2.5 text-base">
        {pending ? "Saving…" : "Create my profile"}
      </button>
    </form>
  );
}
