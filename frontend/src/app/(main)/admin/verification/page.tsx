import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Icon } from "@/components/icons";
import { Avatar, StageBadge } from "@/components/people";
import { SubmitButton } from "@/components/submit-button";
import { EmptyState, PageHeader } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { timeAgo } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import type { PrivateFields } from "@/lib/types";
import type { Stage } from "@/lib/types";
import { reviewAccount } from "../actions";

export const metadata: Metadata = { title: "Verification · Admin" };

export default function VerificationPage() {
  return (
    <>
      <PageHeader icon="shield" title="Verification queue" subtitle="Approve real HTU members. Reject accounts that are not part of the community." />
      <Suspense fallback={<div className="card h-64 animate-pulse" />}>
        <Queue />
      </Suspense>
    </>
  );
}

type Row = {
  id: string;
  full_name: string;
  headline: string | null;
  stage: Stage;
  major: string | null;
  graduation_year: number | null;
  verification: "pending" | "flagged";
  university_email: string | null;
  verified_alt_email: string | null;
  linkedin_url: string | null;
  sources: string[];
  created_at: string;
};

async function Queue() {
  await requireAdmin();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .select("id, full_name, headline, stage, major, graduation_year, verification, sources, created_at")
    .in("verification", ["pending", "flagged"])
    .not("auth_user_id", "is", null)
    .order("created_at");
  if (error) throw new Error(error.message);
  const base = (data ?? []) as Omit<Row, "university_email" | "verified_alt_email" | "linkedin_url">[];
  // Emails are private: only the owner and admins can read them, through profile_private().
  const { data: priv } = base.length ? await supabase.rpc("profile_private", { targets: base.map((p) => p.id) }) : { data: [] };
  const extra = new Map(((priv ?? []) as PrivateFields[]).map((x) => [x.id, x]));
  const rows: Row[] = base.map((p) => ({
    ...p,
    university_email: extra.get(p.id)?.university_email ?? null,
    verified_alt_email: extra.get(p.id)?.verified_alt_email ?? null,
    linkedin_url: extra.get(p.id)?.linkedin_url ?? null,
  }));
  if (!rows.length) return <div className="card"><EmptyState icon="check" title="All done" text="No accounts are waiting for review." /></div>;

  return (
    <ul className="space-y-3">
      {rows.map((p) => {
        const claim = p.verification === "flagged" && p.sources.includes("linkedin");
        return (
          <li key={p.id} className="card p-4">
            <div className="flex flex-wrap items-start gap-3">
              <Avatar id={p.id} name={p.full_name} size={48} />
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2">
                  <Link href={`/profile/${p.id}`} className="font-bold text-heading hover:underline">
                    {p.full_name}
                  </Link>
                  <StageBadge stage={p.stage} />
                  <span className={`chip ${claim ? "border-intern text-intern" : ""}`}>{claim ? "Claimed an imported profile" : "New sign-up"}</span>
                </p>
                <p className="text-sm text-muted">
                  {[p.headline, p.major, p.graduation_year && `Class of ${p.graduation_year}`].filter(Boolean).join(" · ")}
                </p>
                <dl className="mt-2 grid gap-x-6 gap-y-1 text-xs sm:grid-cols-2">
                  <div>
                    <dt className="inline text-muted">University email: </dt>
                    <dd className="inline font-semibold">{p.university_email ?? "none"}</dd>
                  </div>
                  <div>
                    <dt className="inline text-muted">Other email to check: </dt>
                    <dd className="inline font-semibold">{p.verified_alt_email ?? "none"}</dd>
                  </div>
                  <div>
                    <dt className="inline text-muted">Waiting since: </dt>
                    <dd className="inline">{timeAgo(p.created_at)}</dd>
                  </div>
                  {p.linkedin_url && (
                    <div>
                      <a href={p.linkedin_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-brand hover:underline">
                        <Icon name="link" size={12} /> LinkedIn profile
                      </a>
                    </div>
                  )}
                </dl>
                {claim && (
                  <p className="mt-2 border-l-2 border-intern pl-2 text-xs text-muted">
                    Rejecting a claim gives the imported profile back so the real person can claim it. The account is not suspended.
                  </p>
                )}
              </div>
              <div className="flex gap-2">
                <form action={reviewAccount.bind(null, p.id, true)}>
                  <SubmitButton pending="…">
                    <Icon name="check" size={16} /> Approve
                  </SubmitButton>
                </form>
                <form action={reviewAccount.bind(null, p.id, false)}>
                  <SubmitButton pending="…" className="btn-outline">
                    Reject
                  </SubmitButton>
                </form>
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
