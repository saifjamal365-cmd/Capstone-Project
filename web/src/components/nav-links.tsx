"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "@/components/icons";

const LINKS: { href: string; label: string; icon: IconName; soon?: boolean }[] = [
  { href: "/", label: "Home", icon: "home" },
  { href: "/people", label: "People", icon: "people" },
  { href: "/mentors", label: "Mentors", icon: "compass" },
  { href: "/messages", label: "Messages", icon: "message", soon: true },
  { href: "/questions", label: "Q&A", icon: "help", soon: true },
];

export function NavLinks() {
  return <NavList path={usePathname()} />;
}

/** Same menu without the current-page highlight (shown while the page loads). */
export function NavList({ path }: { path: string }) {
  return (
    <ul className="flex items-stretch">
      {LINKS.map((l) => {
        const active = l.href === "/" ? path === "/" : path.startsWith(l.href);
        const inner = (
          <>
            <Icon name={l.icon} size={22} />
            <span className="hidden text-xs md:block">{l.label}</span>
          </>
        );
        const base = "flex h-full min-w-14 flex-col items-center justify-center gap-0.5 border-b-2 px-2 md:min-w-20";
        return (
          <li key={l.href} className={l.soon ? "hidden md:block" : undefined}>
            {l.soon ? (
              <span
                title={`${l.label}: coming soon`}
                className={`${base} cursor-not-allowed border-transparent text-muted/50`}
              >
                {inner}
              </span>
            ) : (
              <Link
                href={l.href}
                aria-current={active ? "page" : undefined}
                className={`${base} ${
                  active ? "border-brand text-heading" : "border-transparent text-muted hover:text-heading"
                }`}
              >
                {inner}
              </Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}
