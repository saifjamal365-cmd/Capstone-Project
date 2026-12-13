"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "@/components/icons";

export type NavCounts = { messages: number; notifications: number };

const LINKS: { href: string; label: string; icon: IconName; count?: keyof NavCounts; wide?: boolean }[] = [
  { href: "/", label: "Home", icon: "home" },
  { href: "/people", label: "People", icon: "people" },
  { href: "/mentors", label: "Mentors", icon: "compass", wide: true },
  { href: "/questions", label: "Q&A", icon: "help", wide: true },
  { href: "/coach", label: "Coach", icon: "mic", wide: true },
  { href: "/messages", label: "Messages", icon: "message", count: "messages" },
  { href: "/notifications", label: "Alerts", icon: "bell", count: "notifications" },
];

export function NavLinks({ counts }: { counts?: NavCounts }) {
  return <NavList path={usePathname()} counts={counts} />;
}

/** Same menu without the current-page highlight (shown while the page loads). */
export function NavList({ path, counts }: { path: string; counts?: NavCounts }) {
  return (
    <ul className="flex items-stretch">
      {LINKS.map((l) => {
        const active = l.href === "/" ? path === "/" : path.startsWith(l.href);
        const n = l.count && counts ? counts[l.count] : 0;
        return (
          <li key={l.href} className={l.wide ? "hidden md:block" : undefined}>
            <Link
              href={l.href}
              aria-current={active ? "page" : undefined}
              aria-label={n ? `${l.label}, ${n} new` : l.label}
              className={`relative flex h-full min-w-12 flex-col items-center justify-center gap-0.5 border-b-2 px-2 md:min-w-[4.5rem] ${
                active ? "border-brand text-heading" : "border-transparent text-muted hover:text-heading"
              }`}
            >
              <span className="relative">
                <Icon name={l.icon} size={22} />
                {n > 0 && (
                  <span className="absolute -top-1.5 -right-2.5 min-w-[18px] rounded-full bg-brand-fill px-1 text-center text-[11px] leading-[18px] font-bold text-white">
                    {n > 99 ? "99+" : n}
                  </span>
                )}
              </span>
              <span className="hidden text-xs md:block">{l.label}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
