import Link from "next/link";
import { Suspense } from "react";
import { signOut } from "@/app/(auth)/actions";
import { Icon, Logo } from "@/components/icons";
import { NavLinks, NavList } from "@/components/nav-links";
import { Avatar } from "@/components/people";
import { getMyProfile } from "@/lib/auth";

export default function MainLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="sticky top-0 z-30 border-b border-line bg-surface">
        {/* thin HTU-red line on top */}
        <div className="h-1 bg-brand" />
        <nav className="mx-auto flex h-14 max-w-6xl items-stretch gap-3 px-4" aria-label="Main">
          <Link href="/" className="flex items-center" aria-label="NEXTSTEP home">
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
              <NavLinks />
            </Suspense>
            <Suspense fallback={<div className="w-16" />}>
              <MeMenu />
            </Suspense>
          </div>
        </nav>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6">{children}</main>
    </>
  );
}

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
            </span>
          </Link>
        )}
        <form action={signOut} className="mt-1 border-t border-line pt-1">
          <button type="submit" className="flex w-full items-center gap-2 p-2 text-left text-sm text-muted hover:bg-surface-2 hover:text-heading">
            <Icon name="logout" size={16} /> Sign out
          </button>
        </form>
      </div>
    </details>
  );
}
