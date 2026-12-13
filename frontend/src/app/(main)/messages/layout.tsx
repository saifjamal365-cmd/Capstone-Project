import Link from "next/link";
import { Suspense } from "react";
import { Icon } from "@/components/icons";
import { Avatar } from "@/components/people";
import { requireProfile } from "@/lib/auth";
import { timeAgo } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { InboxItem, MessagesShell } from "./shell";

export default function MessagesLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<div className="card h-[70vh] animate-pulse" />}>
      <MessagesShell
        inbox={
          <Suspense fallback={<p className="p-4 text-sm text-muted">Loading…</p>}>
            <Inbox />
          </Suspense>
        }
      >
        {children}
      </MessagesShell>
    </Suspense>
  );
}

type InboxRow = {
  conversation_id: string;
  other_id: string;
  other_name: string;
  other_headline: string | null;
  last_body: string | null;
  last_at: string | null;
  last_sender: string | null;
  unread: boolean;
};

async function Inbox() {
  const me = await requireProfile();
  const supabase = await createClient();
  const { data } = await supabase.rpc("my_inbox");
  const rows = (data ?? []) as InboxRow[];
  if (!rows.length) {
    return (
      <div className="p-6 text-center text-sm text-muted">
        <Icon name="message" size={28} className="mx-auto" />
        <p className="mt-2">No conversations yet.</p>
        <p>
          Open someone&apos;s profile and press <span className="font-semibold">Message</span>.
        </p>
        <Link href="/mentors" className="btn-outline mt-3">
          Find a mentor
        </Link>
      </div>
    );
  }
  return (
    <ul className="divide-y divide-line">
      {rows.map((c) => (
        <li key={c.conversation_id}>
          <InboxItem href={`/messages/${c.conversation_id}`}>
            <Avatar id={c.other_id} name={c.other_name} size={48} />
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline gap-2">
                <span className={`truncate ${c.unread ? "font-bold text-heading" : "font-semibold"}`}>{c.other_name}</span>
                {c.last_at && <span className="ml-auto shrink-0 text-xs text-muted">{timeAgo(c.last_at)}</span>}
              </span>
              <span className={`block truncate text-sm ${c.unread ? "font-semibold text-heading" : "text-muted"}`}>
                {c.last_body ? `${c.last_sender === me.id ? "You: " : ""}${c.last_body}` : "No messages yet"}
              </span>
            </span>
            {c.unread && <span className="size-2.5 shrink-0 rounded-full bg-brand-fill" aria-label="Unread" />}
          </InboxItem>
        </li>
      ))}
    </ul>
  );
}
