import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Icon } from "@/components/icons";
import { PersonRow } from "@/components/people";
import { SubmitButton } from "@/components/submit-button";
import { requireProfile } from "@/lib/auth";
import { getMenteeSuggestions, getMentorSuggestions } from "@/lib/data";
import { startConversation } from "../messages/actions";

export const metadata: Metadata = { title: "Mentors" };

export default function MentorsPage() {
  return (
    <Suspense fallback={<div className="card h-96 animate-pulse" />}>
      <Mentors />
    </Suspense>
  );
}

/** UC-15. Students and interns see people who can guide them; graduates see students and interns they could mentor. */
async function Mentors() {
  const me = await requireProfile();
  const graduate = me.stage === "graduate";
  const people = graduate ? await getMenteeSuggestions(me, 20) : await getMentorSuggestions(me, 20);

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <section className="card overflow-hidden">
        <div className="bg-navy p-6 text-white">
          <p className="text-sm font-bold text-white/70 uppercase">Smart mentor suggestions</p>
          <h1 className="mt-1 text-2xl font-bold">
            {graduate ? "Students and interns you could mentor" : "HTU graduates who can help with your next step"}
          </h1>
          <p className="mt-2 text-white/80">
            {graduate
              ? "People looking for a mentor come first, then your major and shared skills."
              : "Matched on your major, your skills and the roles you are aiming for."}
            {!graduate && !me.target_roles.length && !me.career_goal && " Add a career goal to your profile for better matches."}
          </p>
          {graduate && !me.open_to_mentor && (
            <Link href="/profile/edit#basics" className="btn mt-3 bg-white text-navy hover:bg-white/90">
              Show me as open to mentoring
            </Link>
          )}
        </div>
      </section>

      <section className="card">
        {people.length ? (
          <ol className="divide-y divide-line">
            {people.map((m, i) => (
              <li key={m.id} className="relative">
                <span className="absolute top-4 right-4 text-xs font-bold text-muted">#{i + 1}</span>
                <PersonRow person={m}>
                  <ul className="mt-2 flex flex-wrap gap-1.5">
                    {m.reasons.map((r) => (
                      <li key={r} className="inline-flex items-center gap-1 bg-accent-soft px-2 py-0.5 text-xs font-semibold text-accent">
                        <Icon name="check" size={12} /> {r}
                      </li>
                    ))}
                  </ul>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Link href={`/profile/${m.id}`} className="btn-outline">
                      View profile
                    </Link>
                    <form action={startConversation.bind(null, m.id, !graduate)}>
                      <SubmitButton pending="Opening…">
                        <Icon name="message" size={16} /> {graduate ? "Offer help" : "Ask for advice"}
                      </SubmitButton>
                    </form>
                  </div>
                </PersonRow>
              </li>
            ))}
          </ol>
        ) : (
          <div className="p-10 text-center">
            <Icon name="compass" size={32} className="mx-auto text-muted" />
            <p className="mt-2 font-bold text-heading">No suggestions yet</p>
            <p className="text-sm text-muted">Add your major and a few skills to your profile so we can match you.</p>
          </div>
        )}
      </section>
    </div>
  );
}
