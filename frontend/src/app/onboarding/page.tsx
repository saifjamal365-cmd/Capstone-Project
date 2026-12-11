import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { signOut } from "@/app/(auth)/actions";
import { Icon, Logo } from "@/components/icons";
import { Avatar, StageBadge } from "@/components/people";
import { SubmitButton } from "@/components/submit-button";
import { FormError } from "@/components/ui";
import { getMyProfile, getUser } from "@/lib/auth";
import { getMajors } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import { claimProfile } from "./actions";
import { OnboardingForm } from "./onboarding-form";

export const metadata: Metadata = { title: "Set up your profile" };

export default function OnboardingPage({ searchParams }: PageProps<"/onboarding">) {
  return (
    <div className="min-h-screen">
      <header className="flex items-center justify-between gap-4 border-t-4 border-b border-t-brand border-b-line bg-surface px-6 py-3">
        <Logo />
        {/* Without this, someone who does not want to finish now has no way out: every page sends them back here. */}
        <form action={signOut}>
          <button type="submit" className="btn-outline">
            <Icon name="logout" size={16} /> Sign out
          </button>
        </form>
      </header>
      <main className="mx-auto max-w-2xl space-y-6 px-4 py-10">
        <Suspense fallback={<p className="text-muted">Loading…</p>}>
          <Steps searchParams={searchParams} />
        </Suspense>
      </main>
    </div>
  );
}

async function Steps({ searchParams }: { searchParams: PageProps<"/onboarding">["searchParams"] }) {
  if (!(await getUser())) redirect("/login");
  const me = await getMyProfile();
  if (me) redirect(`/profile/${me.id}`);
  const sp = await searchParams;
  const name = typeof sp.name === "string" ? sp.name.trim().slice(0, 60) : "";
  const claimError = typeof sp.claim_error === "string" ? sp.claim_error : undefined;

  return (
    <>
      <section className="card border-t-4 border-t-brand p-6 sm:p-8">
        <h1 className="text-2xl font-bold text-heading">Are you already on HTU NEXTSTEP?</h1>
        <p className="mt-1 text-muted">
          We added many HTU graduates and students from their public LinkedIn profiles. Search your name: if you find
          yourself, claim the profile instead of starting from zero.
        </p>
        <form className="mt-4 flex gap-2">
          <label className="flex-1">
            <span className="sr-only">Your full name</span>
            <input name="name" defaultValue={name} minLength={3} placeholder="Your full name" className="input" />
          </label>
          <button type="submit" className="btn-outline">
            Search
          </button>
        </form>
        <div className="mt-3">
          <FormError error={claimError} />
        </div>
        {name.length >= 3 && <ClaimResults name={name} />}
      </section>

      <section className="card p-6 sm:p-8">
        <h2 className="text-2xl font-bold text-heading">{name ? "Not you? Start a new profile" : "Or set up a new profile"}</h2>
        <p className="mt-1 mb-8 text-muted">This takes one minute. You can change everything later.</p>
        <OnboardingForm majors={await getMajors()} />
      </section>
    </>
  );
}

async function ClaimResults({ name }: { name: string }) {
  const supabase = await createClient();
  const safe = name.replace(/[^\p{L}\p{N} .-]/gu, " ").trim();
  const { data } = await supabase
    .from("profiles")
    .select("id, full_name, headline, stage, major, graduation_year")
    .is("auth_user_id", null)
    .ilike("full_name", `%${safe}%`)
    .order("full_name")
    .limit(8);
  if (!data?.length) return <p className="mt-4 text-sm text-muted">No imported profile matches “{name}”.</p>;
  return (
    <ul className="mt-4 divide-y divide-line border border-line">
      {data.map((p) => (
        <li key={p.id} className="flex flex-wrap items-center gap-3 p-3">
          <Avatar id={p.id} name={p.full_name} size={44} />
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-2 font-semibold text-heading">
              {p.full_name} <StageBadge stage={p.stage} />
            </p>
            <p className="truncate text-sm text-muted">
              {[p.headline, p.major, p.graduation_year && `Class of ${p.graduation_year}`].filter(Boolean).join(" · ")}
            </p>
          </div>
          <form action={claimProfile.bind(null, p.id)}>
            <SubmitButton pending="Claiming…" className="btn-primary">
              This is me
            </SubmitButton>
          </form>
        </li>
      ))}
      <li className="bg-surface-2 p-3 text-xs text-muted">
        The HTU NEXTSTEP team checks every claim before the profile shows as verified.
      </li>
    </ul>
  );
}
