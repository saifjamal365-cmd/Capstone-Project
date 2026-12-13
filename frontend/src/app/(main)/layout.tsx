import Link from "next/link";
import { Suspense } from "react";
import { signOut } from "@/app/(auth)/actions";
import { Icon, Logo, type IconName } from "@/components/icons";
import { LiveRefresh } from "@/components/live-refresh";
import { NavLinks, NavList } from "@/components/nav-links";
import { Avatar } from "@/components/people";
import { ThemeSwitch } from "@/components/theme-switch";
import { getMyProfile } from "@/lib/auth";
import { getNavCounts } from "@/lib/data";

export default function MainLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="sticky top-0 z-30 border-b border-line bg-surface">
        {/* thin HTU-red line on top */}
        <div className="h-1 bg-brand-fill" />
        <nav className="mx-auto flex h-14 max-w-6xl items-stretch gap-3 px-4" aria-label="Main">
          <Link href="/" className="flex items-center" aria-label="HTU NEXTSTEP home">
            <Logo compact />
          </Link>
          <form action="/people" className="hidden flex-1 items-center sm:flex">
            <label className="relative w-full max-w-xs">
              <span className="sr-only">Search people</span>
              <Icon name="search" size={16} className="absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
              <input name="q" placeholder="Search people, majors, companies" className="input py-1.5 pl-9" />
            </label>
          </form>
          <div className="ml-auto flex items-stretch">
            <Suspense fallback={<NavList path="" />}>
              <CountedNav />
            </Suspense>
            <Suspense fallback={<div className="w-16" />}>
              <MeMenu />
            </Suspense>
          </div>
        </nav>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6">{children}</main>
      <footer className="border-t border-line bg-surface py-4 text-center text-xs text-muted">
        HTU NEXTSTEP · One HTU journey: student → intern → graduate
      </footer>
    </>
  );
}

async function CountedNav() {
  const me = await getMyProfile();
  const counts = me ? await getNavCounts(me.id) : undefined;
  return (
    <>
      {me && <LiveRefresh table="notifications" filter={`profile_id=eq.${me.id}`} channel={`nav-${me.id}`} />}
      <NavLinks counts={counts} />
    </>
  );
}

const MENU: { href: string; label: string; icon: IconName; mobileOnly?: boolean }[] = [
  { href: "/profile/edit", label: "Edit profile", icon: "edit" },
  { href: "/progress", label: "My progress", icon: "trend" },
  { href: "/path", label: "Path to your goal", icon: "rocket" },
  { href: "/coach", label: "Interview Coach", icon: "mic" },
  { href: "/insights", label: "Career insights", icon: "chart" },
  { href: "/mentors", label: "Mentors", icon: "compass", mobileOnly: true },
  { href: "/questions", label: "Q&A", icon: "help", mobileOnly: true },
  { href: "/events", label: "Events", icon: "calendar" },
  { href: "/resources", label: "Resources", icon: "book" },
  { href: "/referrals", label: "Referrals", icon: "handshake" },
  { href: "/settings", label: "Settings", icon: "settings" },
];

async function MeMenu() {
  const me = await getMyProfile();
  return (
    <details className="relative ml-1 border-l border-line pl-2">
      <summary className="flex h-full cursor-pointer list-none flex-col items-center justify-center gap-0.5 px-2 text-muted hover:text-heading">
        {me ? <Avatar id={me.id} name={me.full_name} size={24} /> : <Icon name="user" size={22} />}
        <span className="hidden text-xs md:block">Me ▾</span>
      </summary>
      <div className="card absolute right-0 mt-1 w-64 p-2 shadow-lg">
        {me && (
          <Link href={`/profile/${me.id}`} className="flex items-center gap-3 p-2 hover:bg-surface-2">
            <Avatar id={me.id} name={me.full_name} size={44} />
            <span className="min-w-0">
              <span className="block truncate font-bold text-heading">{me.full_name}</span>
              <span className="block truncate text-xs text-muted">{me.headline ?? me.major ?? "View profile"}</span>
              <span className="text-xs font-semibold text-brand">View profile</span>
            </span>
          </Link>
        )}
        <ul className="mt-1 border-t border-line pt-1">
          {MENU.map((m) => (
            <li key={m.href} className={m.mobileOnly ? "md:hidden" : undefined}>
              <Link href={m.href} className="flex items-center gap-2 p-2 text-sm text-ink hover:bg-surface-2 hover:text-heading">
                <Icon name={m.icon} size={16} className="text-muted" /> {m.label}
              </Link>
            </li>
          ))}
          {me?.role === "admin" && (
            <li>
              <Link href="/admin" className="flex items-center gap-2 p-2 text-sm font-semibold text-brand hover:bg-surface-2">
                <Icon name="shield" size={16} /> Admin dashboard
              </Link>
            </li>
          )}
        </ul>
        <div className="mt-1 border-t border-line px-2 pt-2 pb-1">
          <p className="mb-1 text-xs font-semibold text-muted">Theme</p>
          <ThemeSwitch />
        </div>
        <form action={signOut} className="mt-1 border-t border-line pt-1">
          <button type="submit" className="flex w-full items-center gap-2 p-2 text-left text-sm text-muted hover:bg-surface-2 hover:text-heading">
            <Icon name="logout" size={16} /> Sign out
          </button>
        </form>
      </div>
    </details>
  );
}
