import type { Metadata } from "next";
import Link from "next/link";
import { refresh } from "next/cache";
import { Suspense } from "react";
import { Icon, type IconName } from "@/components/icons";
import { SubmitButton } from "@/components/submit-button";
import { EmptyState, PageHeader } from "@/components/ui";
import { requireProfile } from "@/lib/auth";
import { timeAgo } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Notifications" };

const ICON: Record<string, IconName> = {
  message: "message",
  answer: "help",
  comment: "comment",
  referral: "handshake",
  event: "calendar",
  mentor: "compass",
  account: "shield",
  warning: "flag",
};

async function markAllRead() {
  "use server";
  const supabase = await createClient();
  await supabase.rpc("mark_notifications_read");
  refresh();
}

export default function NotificationsPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Suspense fallback={<div className="card h-64 animate-pulse" />}>
        <Notifications />
      </Suspense>
    </div>
  );
}

async function Notifications() {
  const me = await requireProfile();
  const supabase = await createClient();
  const { data } = await supabase
    .from("notifications")
    .select("id, type, content, link, is_read, created_at")
    .eq("profile_id", me.id)
    .order("created_at", { ascending: false })
    .limit(100);
  const rows = (data ?? []) as { id: string; type: string; content: string; link: string | null; is_read: boolean; created_at: string }[];
  const unread = rows.filter((r) => !r.is_read).length;

  return (
    <>
      <PageHeader
        icon="bell"
        title="Notifications"
        subtitle={unread ? `${unread} new` : "You are all caught up."}
        action={
          unread > 0 && (
            <form action={markAllRead}>
              <SubmitButton pending="Marking…" className="btn-outline">
                <Icon name="check" size={16} /> Mark all as read
              </SubmitButton>
            </form>
          )
        }
      />
      <div className="card">
        {rows.length ? (
          <ul className="divide-y divide-line">
            {rows.map((n) => {
              const inner = (
                <>
                  <span
                    className={`grid size-10 shrink-0 place-items-center rounded-full ${
                      n.type === "warning" ? "bg-brand-fill text-white" : n.is_read ? "bg-surface-2 text-muted" : "bg-brand-soft text-brand"
                    }`}
                  >
                    <Icon name={ICON[n.type] ?? "bell"} size={18} />
                  </span>
                  <span className={`min-w-0 flex-1 text-sm ${n.is_read ? "" : "font-semibold text-heading"}`}>{n.content}</span>
                  <span className="shrink-0 text-xs text-muted">{timeAgo(n.created_at)}</span>
                  {!n.is_read && <span className="size-2.5 shrink-0 rounded-full bg-brand-fill" aria-label="New" />}
                </>
              );
              const cls = `flex items-center gap-3 px-4 py-3 ${n.is_read ? "" : "bg-brand-soft/40"}`;
              return (
                <li key={n.id}>
                  {n.link ? (
                    <Link href={n.link} className={`${cls} hover:bg-surface-2`}>
                      {inner}
                    </Link>
                  ) : (
                    <div className={cls}>{inner}</div>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState icon="bell" title="No notifications yet" text="You will hear here about new messages, answers, comments, referrals and events." />
        )}
      </div>
    </>
  );
}
