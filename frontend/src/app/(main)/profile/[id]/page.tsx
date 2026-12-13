import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Icon, type IconName } from "@/components/icons";
import { Avatar, StageBadge } from "@/components/people";
import { ReportButton } from "@/components/report-button";
import { SubmitButton } from "@/components/submit-button";
import { FormError, FormSuccess } from "@/components/ui";
import { requireProfile } from "@/lib/auth";
import { POST_TYPE_LABEL } from "@/lib/constants";
import { getFeed, getProfile } from "@/lib/data";
import { currentRole, dateRange, monthYear, timeAgo } from "@/lib/format";
import type { Experience, FullProfile, Milestone, MyProfile } from "@/lib/types";
import { startConversation } from "../../messages/actions";

export default function ProfilePage({ params, searchParams }: PageProps<"/profile/[id]">) {
  return (
    <Suspense fallback={<div className="card h-80 animate-pulse" />}>
      <Profile params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Profile({ params, searchParams }: PageProps<"/profile/[id]">) {
  const [{ id }, sp, me] = await Promise.all([params, searchParams, requireProfile()]);
  const p = await getProfile(id);
  if (!p) notFound();
  const isMe = p.id === me.id;

  const certificates = p.milestones.filter((m) => m.type === "certificate");
  const journey = p.milestones.filter((m) => m.type !== "certificate");
  const skills = p.profile_skills.map((s) => s.skills?.name).filter((n): n is string => !!n);

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
      <div className="min-w-0 space-y-4">
        {sp.claimed && isMe && (
          <FormSuccess text="This profile is now yours. The HTU NEXTSTEP team will check the claim and verify it soon." />
        )}
        {sp.imported && isMe && <FormSuccess text="Imported from LinkedIn. You can change anything in Edit profile." />}
        {sp.error === "message" && <FormError error="Could not open the chat. Try again." />}
        <TopCard p={p} me={me} />
        {p.limited && (
          <div className="card flex gap-3 p-4 text-sm">
            <Icon name="shield" size={22} className="shrink-0 text-muted" />
            <div>
              <p className="font-bold text-heading">This profile is restricted</p>
              <p className="mt-1 text-muted">
                {p.full_name.split(" ")[0]} shares only the basics with members they have not talked with yet. Send a message
                to connect, and you will see the full profile.
              </p>
            </div>
          </div>
        )}
        {isMe && p.restricted && (
          <p className="flex items-center gap-2 text-sm text-muted">
            <Icon name="shield" size={16} /> Your profile is restricted. Others see the full version only after you talk.{" "}
            <Link href="/profile/edit#basics" className="font-semibold text-brand hover:underline">
              Change
            </Link>
          </p>
        )}
        {p.bio && (
          <Section title="About">
            <p className="whitespace-pre-line">{p.bio}</p>
          </Section>
        )}
        {journey.length > 0 && (
          <Section title="Journey" icon="flag" hint="From first year to today">
            <Timeline items={journey} />
          </Section>
        )}
        {p.experiences.length > 0 && (
          <Section title="Experience" icon="briefcase">
            <ExperienceList items={p.experiences} />
          </Section>
        )}
        {p.projects.length > 0 && (
          <Section title="Projects" icon="folder">
            <ul className="divide-y divide-line">
              {p.projects.map((pr) => (
                <li key={pr.id} className="py-3 first:pt-0 last:pb-0">
                  <p className="font-bold text-heading">{pr.title}</p>
                  {pr.description && <p className="mt-1 line-clamp-4 text-sm">{pr.description}</p>}
                  {pr.technologies.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {pr.technologies.map((t) => (
                        <span key={t} className="chip">{t}</span>
                      ))}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </Section>
        )}
        {skills.length > 0 && (
          <Section title="Skills">
            <div className="flex flex-wrap gap-2">
              {skills.map((s) => (
                <Link key={s} href={`/people?skill=${encodeURIComponent(s)}`} className="chip text-sm hover:border-brand hover:text-brand">
                  {s}
                </Link>
              ))}
            </div>
          </Section>
        )}
        {certificates.length > 0 && (
          <Section title="Licenses & certifications" icon="certificate">
            <ShowMore items={certificates} first={5} render={(m) => <Certificate m={m} />} />
          </Section>
        )}
      </div>

      <aside className="space-y-4">
        <div className="card p-4 text-sm">
          <h2 className="font-bold text-heading">Profile details</h2>
          <dl className="mt-3 space-y-2">
            <Row label="Stage"><StageBadge stage={p.stage} /></Row>
            <Row label="Major">{p.major ?? "—"}</Row>
            <Row label="Class of">{p.graduation_year ?? "—"}</Row>
            <Row label="Mentoring">
              {p.open_to_mentor ? "Open to mentor" : p.seeking_mentor ? "Looking for a mentor" : "—"}
            </Row>
          </dl>
          {p.mentor_topics.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5 border-t border-line pt-3">
              {p.mentor_topics.map((t) => (
                <span key={t} className="chip">{t}</span>
              ))}
            </div>
          )}
        </div>
        {!p.limited && (
          <Suspense fallback={null}>
            <Activity profileId={p.id} me={me} />
          </Suspense>
        )}
        {!p.auth_user_id && (
          <div className="card border-l-4 border-l-brand p-4 text-sm">
            <p className="font-bold text-heading">Imported profile</p>
            <p className="mt-1 text-muted">
              Built from public HTU career data. When this person joins, they can claim it and add their goals.
            </p>
          </div>
        )}
      </aside>
    </div>
  );
}

async function Activity({ profileId, me }: { profileId: string; me: MyProfile }) {
  const posts = await getFeed({ meId: me.id, authorId: profileId, limit: 3 });
  if (!posts.length) return null;
  return (
    <div className="card p-4 text-sm">
      <h2 className="font-bold text-heading">Recent posts</h2>
      <ul className="mt-2 divide-y divide-line">
        {posts.map((post) => (
          <li key={post.id} className="py-2">
            <Link href={`/#post-${post.id}`} className="line-clamp-3 hover:text-brand">
              {post.body}
            </Link>
            <p className="mt-1 text-xs text-muted">
              {POST_TYPE_LABEL[post.type]} · {timeAgo(post.created_at)}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}

function TopCard({ p, me }: { p: FullProfile; me: MyProfile }) {
  const isMe = p.id === me.id;
  const role = currentRole(p.experiences);
  const canAskReferral = me.stage !== "graduate" && p.stage === "graduate";
  const canOfferReferral = me.stage === "graduate" && p.stage !== "graduate";
  // UC-24: students ask interns or graduates; interns ask graduates (or anyone open to mentoring)
  const canAskGuidance =
    me.stage === "student" ? p.stage !== "student" || p.open_to_mentor : me.stage === "intern" ? p.stage === "graduate" || p.open_to_mentor : false;
  return (
    <section className="card overflow-hidden">
      <div
        className="h-28 bg-brand-fill sm:h-36"
        style={{
          backgroundImage:
            "radial-gradient(circle, rgba(255,255,255,.3) 1.4px, transparent 1.6px), linear-gradient(120deg, #e8343f, #8f1820)",
          backgroundSize: "18px 18px, 100% 100%",
        }}
      />
      <div className="px-5 pb-5 sm:px-6">
        <div className="-mt-14">
          <span className="inline-block rounded-full border-4 border-surface bg-surface">
            <Avatar id={p.id} name={p.full_name} size={112} />
          </span>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-bold text-heading">{p.full_name}</h1>
          {p.verification === "verified" && (
            <span className="inline-flex items-center gap-1 text-sm font-semibold text-accent" title="Verified HTU member">
              <Icon name="shield" size={16} /> Verified
            </span>
          )}
          <StageBadge stage={p.stage} />
        </div>
        {p.headline && <p className="mt-1 text-lg">{p.headline}</p>}
        <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
          {role && (
            <span className="inline-flex items-center gap-1">
              <Icon name="briefcase" size={15} /> {role.title}
              {role.company && ` · ${role.company}`}
            </span>
          )}
          <span className="inline-flex items-center gap-1">
            <Icon name="graduation" size={15} /> Al Hussein Technical University
            {p.major && ` · ${p.major}`}
          </span>
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          {isMe ? (
            <>
              <Link href="/profile/edit" className="btn-primary">
                <Icon name="edit" size={16} /> Edit profile
              </Link>
              <Link href="/progress" className="btn-outline">
                <Icon name="trend" size={16} /> My progress
              </Link>
            </>
          ) : (
            <>
              <form action={startConversation.bind(null, p.id, false)}>
                <SubmitButton pending="Opening…">
                  <Icon name="message" size={16} /> Message
                </SubmitButton>
              </form>
              {canAskGuidance && (
                <form action={startConversation.bind(null, p.id, true)}>
                  <SubmitButton pending="Opening…" className="btn-outline">
                    <Icon name="compass" size={16} /> Ask for guidance
                  </SubmitButton>
                </form>
              )}
              {canAskReferral && (
                <Link href={`/referrals/new?to=${p.id}`} className="btn-outline">
                  <Icon name="handshake" size={16} /> Ask for a referral
                </Link>
              )}
              {canOfferReferral && (
                <Link href={`/referrals/new?to=${p.id}`} className="btn-outline">
                  <Icon name="handshake" size={16} /> Offer a referral
                </Link>
              )}
            </>
          )}
          {p.linkedin_url && (
            <a href={p.linkedin_url} target="_blank" rel="noopener noreferrer" className="btn-outline">
              <Icon name="link" size={16} /> LinkedIn
            </a>
          )}
          {!isMe && (
            <span className="ml-auto self-center">
              <ReportButton type="profile" id={p.id} label="Report profile" />
            </span>
          )}
        </div>
        {!isMe && !p.auth_user_id && (
          <p className="mt-2 text-xs text-muted">
            {p.full_name.split(" ")[0]} has not joined HTU NEXTSTEP yet. They will see your message when they join.
          </p>
        )}
        {p.career_goal && (
          <p className="mt-3 border-l-4 border-accent bg-accent-soft px-3 py-2 text-sm">
            <span className="font-bold">Goal: </span>
            {p.career_goal}
          </p>
        )}
      </div>
    </section>
  );
}

function Section({ title, icon, hint, children }: { title: string; icon?: IconName; hint?: string; children: React.ReactNode }) {
  return (
    <section className="card p-5 sm:p-6">
      <h2 className="section-title mb-4 flex items-center gap-2">
        {icon && <Icon name={icon} size={20} className="text-brand" />}
        {title}
        {hint && <span className="text-sm font-normal text-muted">· {hint}</span>}
      </h2>
      {children}
    </section>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-muted">{label}</dt>
      <dd className="text-right font-semibold">{children}</dd>
    </div>
  );
}

const MILESTONE_ICON: Record<string, IconName> = {
  education: "graduation",
  job_start: "briefcase",
  internship_start: "rocket",
  competition: "award",
  achievement: "award",
  project: "folder",
  stage_change: "flag",
};

/** Newest first; items without a date go to the end. */
function sortByDate(items: Milestone[]) {
  return [...items].sort((a, b) => (b.happened_on ?? "0").localeCompare(a.happened_on ?? "0"));
}

function Timeline({ items }: { items: Milestone[] }) {
  return (
    <ol className="relative ml-4 border-l-2 border-line">
      {sortByDate(items).map((m) => (
        <li key={m.id} className="relative pb-5 pl-7 last:pb-0">
          <span className="absolute top-0 -left-[15px] grid size-7 place-items-center rounded-full border-2 border-surface bg-brand-soft text-brand">
            <Icon name={MILESTONE_ICON[m.type] ?? "flag"} size={14} />
          </span>
          <p className="text-xs font-semibold text-muted uppercase">{monthYear(m.happened_on) ?? "Date not set"}</p>
          <p className="font-semibold text-heading">{m.title}</p>
          {m.description && <p className="text-sm text-muted">{m.description}</p>}
        </li>
      ))}
    </ol>
  );
}

const EXP_LABEL: Record<Experience["type"], string> = {
  internship: "Internship",
  apprenticeship: "Apprenticeship",
  job: "",
  volunteer: "Volunteer",
  other: "",
};

function ExperienceList({ items }: { items: Experience[] }) {
  const sorted = [...items].sort(
    (a, b) => Number(!!a.end_date) - Number(!!b.end_date) || (b.start_date ?? "").localeCompare(a.start_date ?? ""),
  );
  return (
    <ShowMore
      items={sorted}
      first={5}
      render={(e) => (
        <div className="flex gap-3">
          <span className="grid size-12 shrink-0 place-items-center bg-surface-2 text-muted">
            <Icon name={e.type === "volunteer" ? "people" : "briefcase"} size={22} />
          </span>
          <div className="min-w-0">
            <p className="font-bold text-heading">{e.title}</p>
            <p className="text-sm">
              {e.companies?.name}
              {EXP_LABEL[e.type] && <span className="text-muted"> · {EXP_LABEL[e.type]}</span>}
            </p>
            <p className="text-xs text-muted">{dateRange(e.start_date, e.end_date)}</p>
            {e.description && <p className="mt-1 line-clamp-3 text-sm">{e.description}</p>}
          </div>
        </div>
      )}
    />
  );
}

function Certificate({ m }: { m: Milestone }) {
  return (
    <div className="flex gap-3">
      <span className="grid size-10 shrink-0 place-items-center bg-surface-2 text-muted">
        <Icon name="certificate" size={20} />
      </span>
      <div>
        <p className="font-semibold text-heading">{m.title.replace(/^Earned certificate:\s*/, "")}</p>
        <p className="text-xs text-muted">{[m.description, monthYear(m.happened_on)].filter(Boolean).join(" · ")}</p>
      </div>
    </div>
  );
}

/** Show the first few items, the rest behind a "Show all" toggle (no JavaScript needed). */
function ShowMore<T extends { id: string }>({ items, first, render }: { items: T[]; first: number; render: (item: T) => React.ReactNode }) {
  const list = (xs: T[]) => (
    <ul className="divide-y divide-line">
      {xs.map((x) => (
        <li key={x.id} className="py-3 first:pt-0">
          {render(x)}
        </li>
      ))}
    </ul>
  );
  if (items.length <= first) return list(items);
  return (
    <>
      {list(items.slice(0, first))}
      <details className="group">
        <summary className="cursor-pointer list-none border-t border-line pt-3 text-center text-sm font-bold text-muted hover:text-heading group-open:hidden">
          Show all {items.length} →
        </summary>
        <div className="border-t border-line pt-3">{list(items.slice(first))}</div>
      </details>
    </>
  );
}
