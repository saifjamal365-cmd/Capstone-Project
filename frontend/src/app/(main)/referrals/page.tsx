import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Icon } from "@/components/icons";
import { Avatar, StageBadge } from "@/components/people";
import { SubmitButton } from "@/components/submit-button";
import { EmptyState, FormSuccess, PageHeader } from "@/components/ui";
import { requireProfile } from "@/lib/auth";
import { timeAgo } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import type { ProfileSummary } from "@/lib/types";
import { answerReferral } from "./actions";

export const metadata: Metadata = { title: "Referrals" };

export default function ReferralsPage({ searchParams }: PageProps<"/referrals">) {
  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <Suspense fallback={<div className="card h-64 animate-pulse" />}>
        <Referrals searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

type Ref = {
  id: string;
  position: string | null;
  note: string | null;
  status: "requested" | "offered" | "accepted" | "declined";
  created_at: string;
  requester_id: string;
  referrer_id: string;
  requester: ProfileSummary | null;
  referrer: ProfileSummary | null;
  companies: { name: string } | null;
};

const STATUS_STYLE: Record<Ref["status"], string> = {
  requested: "bg-intern-soft text-intern",
  offered: "bg-intern-soft text-intern",
  accepted: "bg-accent-soft text-accent",
  declined: "bg-surface-2 text-muted",
};

async function Referrals({ searchParams }: { searchParams: PageProps<"/referrals">["searchParams"] }) {
  const me = await requireProfile();
  const sp = await searchParams;
  const supabase = await createClient();
  const person = "id, full_name, headline, stage, major, graduation_year";
  const { data, error } = await supabase
    .from("referrals")
    .select(
      `id, position, note, status, created_at, requester_id, referrer_id, companies(name),
       requester:profiles!referrals_requester_id_fkey(${person}), referrer:profiles!referrals_referrer_id_fkey(${person})`,
    )
    .or(`requester_id.eq.${me.id},referrer_id.eq.${me.id}`)
    .order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as unknown as Ref[];
  const waitingOnMe = (r: Ref) =>
    (r.status === "requested" && r.referrer_id === me.id) || (r.status === "offered" && r.requester_id === me.id);
  const forMe = rows.filter(waitingOnMe);
  const rest = rows.filter((r) => !waitingOnMe(r));
  const graduate = me.stage === "graduate";

  return (
    <>
      <PageHeader
        icon="handshake"
        title="Referrals"
        subtitle={
          graduate
            ? "Help students and interns get a foot in the door at your company."
            : "Ask HTU graduates to refer you for a role at their company."
        }
        action={
          <Link href={graduate ? "/people?stage=student" : "/people?stage=graduate"} className="btn-primary">
            <Icon name="search" size={16} /> {graduate ? "Find students" : "Find graduates"}
          </Link>
        }
      />
      {sp.sent && <FormSuccess text="Sent! They will get a notification and can accept or decline." />}

      <section className="card">
        <h2 className="border-b border-line px-5 py-3 font-bold text-heading">Waiting for your answer ({forMe.length})</h2>
        {forMe.length ? (
          <ul className="divide-y divide-line">
            {forMe.map((r) => (
              <RefRow key={r.id} r={r} meId={me.id}>
                <div className="mt-3 flex gap-2">
                  <form action={answerReferral.bind(null, r.id, true)}>
                    <SubmitButton pending="Saving…">
                      <Icon name="check" size={16} /> Accept
                    </SubmitButton>
                  </form>
                  <form action={answerReferral.bind(null, r.id, false)}>
                    <SubmitButton pending="Saving…" className="btn-outline">
                      Decline
                    </SubmitButton>
                  </form>
                </div>
              </RefRow>
            ))}
          </ul>
        ) : (
          <p className="px-5 py-4 text-sm text-muted">Nothing is waiting for you.</p>
        )}
      </section>

      <section className="card">
        <h2 className="border-b border-line px-5 py-3 font-bold text-heading">All referrals</h2>
        {rest.length ? (
          <ul className="divide-y divide-line">
            {rest.map((r) => (
              <RefRow key={r.id} r={r} meId={me.id} />
            ))}
          </ul>
        ) : (
          <EmptyState
            icon="handshake"
            title="No referrals yet"
            text={
              graduate
                ? "Open a student's profile and press “Offer a referral”."
                : "Open a graduate's profile and press “Ask for a referral”."
            }
          />
        )}
      </section>
    </>
  );
}

function RefRow({ r, meId, children }: { r: Ref; meId: string; children?: React.ReactNode }) {
  const iAmRequester = r.requester_id === meId;
  const other = iAmRequester ? r.referrer : r.requester;
  const startedByMe = (r.status === "requested" && iAmRequester) || (r.status === "offered" && !iAmRequester);
  const what =
    r.status === "requested"
      ? iAmRequester
        ? "You asked for a referral"
        : "Asks you for a referral"
      : r.status === "offered"
        ? iAmRequester
          ? "Offers you a referral"
          : "You offered a referral"
        : iAmRequester
          ? "Referral with"
          : "Referral for";
  return (
    <li className="flex gap-3 px-5 py-4">
      {other && (
        <Link href={`/profile/${other.id}`}>
          <Avatar id={other.id} name={other.full_name} size={48} />
        </Link>
      )}
      <div className="min-w-0 flex-1">
        <p className="text-sm text-muted">{what}</p>
        {other && (
          <p className="flex flex-wrap items-center gap-2">
            <Link href={`/profile/${other.id}`} className="font-bold text-heading hover:underline">
              {other.full_name}
            </Link>
            <StageBadge stage={other.stage} />
          </p>
        )}
        <p className="mt-1 font-semibold">
          {r.position}
          {r.companies?.name && <span className="font-normal text-muted"> at {r.companies.name}</span>}
        </p>
        {r.note && <p className="mt-1 border-l-2 border-line pl-3 text-sm whitespace-pre-line">{r.note}</p>}
        {children}
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1 text-xs text-muted">
        <span className={`rounded-full px-2 py-0.5 font-semibold capitalize ${STATUS_STYLE[r.status]}`}>
          {r.status === "requested" || r.status === "offered" ? (startedByMe ? "Waiting" : "New") : r.status}
        </span>
        {timeAgo(r.created_at)}
      </div>
    </li>
  );
}
