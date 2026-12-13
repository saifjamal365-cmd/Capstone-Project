"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "@/components/icons";

export function AdminNav({ review, reports }: { review: number; reports: number }) {
  const path = usePathname();
  const links: [string, string, IconName, number?][] = [
    ["/admin", "Overview", "chart"],
    ["/admin/insights", "Career insights", "trend"],
    ["/admin/assistant", "Assistant", "sparkle"],
    ["/admin/verification", "Verification", "shield", review],
    ["/admin/reports", "Reports", "flag", reports],
    ["/admin/users", "Members", "people"],
  ];
  return (
    <nav className="card h-fit overflow-hidden" aria-label="Admin">
      <p className="bg-banner px-4 py-3 text-sm font-bold text-white">Admin dashboard</p>
      <ul className="p-2 text-sm">
        {links.map(([href, label, icon, n]) => {
          const active = href === "/admin" ? path === href : path.startsWith(href);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={`flex items-center gap-2 border-l-4 px-3 py-2 font-semibold ${
                  active ? "border-brand bg-surface-2 text-heading" : "border-transparent text-muted hover:text-heading"
                }`}
              >
                <Icon name={icon} size={16} /> {label}
                {!!n && <span className="ml-auto rounded-full bg-brand-fill px-1.5 text-xs text-white">{n}</span>}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
