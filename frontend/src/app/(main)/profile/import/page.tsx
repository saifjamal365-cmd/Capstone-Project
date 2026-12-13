import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Icon } from "@/components/icons";
import { FormSuccess, PageHeader } from "@/components/ui";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Importer } from "./importer";

export const metadata: Metadata = { title: "Import from LinkedIn" };

export default function ImportPage({ searchParams }: PageProps<"/profile/import">) {
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Suspense fallback={<div className="card h-96 animate-pulse" />}>
        <Content searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Content({ searchParams }: { searchParams: PageProps<"/profile/import">["searchParams"] }) {
  const me = await requireProfile();
  const welcome = !!(await searchParams).welcome;
  const supabase = await createClient();
  const [exps, skills] = await Promise.all([
    supabase.from("experiences").select("title, companies(name)").eq("profile_id", me.id),
    supabase.from("profile_skills").select("skills(name)").eq("profile_id", me.id),
  ]);
  const have = {
    headline: me.headline,
    about: me.bio,
    linkedin_url: me.linkedin_url,
    experiences: (
      (exps.data ?? []) as unknown as {
        title: string;
        companies: { name: string } | null;
      }[]
    ).map((e) => `${e.title}|${e.companies?.name ?? ""}`.toLowerCase()),
    skills: ((skills.data ?? []) as unknown as { skills: { name: string } | null }[]).map((r) =>
      (r.skills?.name ?? "").toLowerCase(),
    ),
  };

  return (
    <>
      <PageHeader
        icon="upload"
        title="Import from LinkedIn"
        subtitle="Fill in your profile in one minute, from LinkedIn's own PDF of your profile."
        action={
          <Link href="/profile/edit" className="btn-outline">
            {welcome ? "Fill it in myself" : "Back to Edit profile"}
          </Link>
        }
      />
      {welcome && (
        <FormSuccess text="Your profile is created. Now add your experience and skills: import them from LinkedIn below, or fill them in yourself." />
      )}

      <section className="card p-5 sm:p-6">
        <h2 className="section-title mb-3">1. Get your LinkedIn PDF</h2>
        <ol className="list-decimal space-y-1 pl-5 text-sm">
          <li>
            Open LinkedIn on a <strong>computer</strong> (not the phone app), click <strong>Me</strong>, then{" "}
            <strong>View profile</strong>.
          </li>
          <li>
            Under your name, click <strong>More</strong> (or <strong>Resources</strong>), then <strong>Save to PDF</strong>.
          </li>
          <li>Upload that PDF below. You will see everything before anything is saved.</li>
        </ol>
        <p className="mt-3 flex items-start gap-2 text-xs text-muted">
          <Icon name="lock" size={14} className="mt-0.5 shrink-0" />
          Your PDF is read once by our AI and then thrown away: it is not stored. Your email, phone number and location are never
          imported.
        </p>
      </section>

      <Importer have={have} />
    </>
  );
}
