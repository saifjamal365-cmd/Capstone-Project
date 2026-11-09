"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** Two panes like LinkedIn: inbox on the left, the open chat on the right. On phones only one shows at a time. */
export function MessagesShell({ inbox, children }: { inbox: React.ReactNode; children: React.ReactNode }) {
  const path = usePathname();
  const inChat = path !== "/messages";
  return (
    <div className="card grid h-[calc(100vh-9rem)] min-h-[480px] grid-cols-1 overflow-hidden md:grid-cols-[320px_minmax(0,1fr)]">
      <section className={`flex min-h-0 flex-col border-line md:flex md:border-r ${inChat ? "hidden" : "flex"}`} aria-label="Conversations">
        <h1 className="border-b border-line px-4 py-3 text-lg font-bold text-heading">Messaging</h1>
        <div className="min-h-0 flex-1 overflow-y-auto">{inbox}</div>
      </section>
      <section className={`min-h-0 min-w-0 flex-col md:flex ${inChat ? "flex" : "hidden"}`}>{children}</section>
    </div>
  );
}

export function InboxItem({ href, children }: { href: string; children: React.ReactNode }) {
  const active = usePathname() === href;
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`flex items-center gap-3 border-l-4 px-3 py-3 hover:bg-surface-2 ${active ? "border-brand bg-surface-2" : "border-transparent"}`}
    >
      {children}
    </Link>
  );
}
