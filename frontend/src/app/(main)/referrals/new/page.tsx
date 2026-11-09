import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PersonRow } from "@/components/people";
import { PageHeader } from "@/components/ui";
import { requireProfile } from "@/lib/auth";
import { getProfile } from "@/lib/data";
import { currentRole } from "@/lib/format";
import { ReferralForm } from "./form";

export const metadata: Metadata = { title: "Referral" };

export default function NewReferralPage({ searchParams }: PageProps<"/referrals/new">) {
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Suspense fallback={<div className="card h-64 animate-pulse" />}>
        <NewReferral searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function NewReferral({ searchParams }: { searchParams: PageProps<"/referrals/new">["searchParams"] }) {
  const me = await requireProfile();
  const sp = await searchParams;
  const to = typeof sp.to === "string" ? await getProfile(sp.to) : null;
  if (!to || to.id === me.id) notFound();
  const offering = me.stage === "graduate";
  const allowed = offering ? to.stage !== "graduate" : to.stage === "graduate";
  const role = currentRole(to.experiences);

  return (
    <>
      <PageHeader
        icon="handshake"
        title={offering ? "Offer a referral" : "Ask for a referral"}
        subtitle={offering ? "Tell them about the role you can refer them to." : "Be specific and polite. Graduates help most when they know what you want."}
        action={
          <Link href={`/profile/${to.id}`} className="btn-outline">
            Cancel
          </Link>
        }
      />
      <section className="card">
        <PersonRow person={{ ...to, role }} />
      </section>
      <section className="card p-5 sm:p-6">
        {allowed ? (
          <ReferralForm toId={to.id} offering={offering} company={offering ? "" : (role?.company ?? "")} />
        ) : (
          <p className="text-muted">
            {offering ? "Graduates offer referrals to students and interns." : "You can ask graduates for referrals."}
          </p>
        )}
      </section>
    </>
  );
}
