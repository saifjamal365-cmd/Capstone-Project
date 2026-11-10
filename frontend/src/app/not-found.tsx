import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/icons";

export const metadata: Metadata = { title: "Page not found" };

/** Any wrong or old link on the site lands here. */
export default function NotFound() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center bg-surface-2 px-6 py-16 text-center">
      <Link href="/" aria-label="HTU NEXTSTEP home">
        <Logo />
      </Link>
      <p className="mt-10 text-7xl font-bold text-brand">404</p>
      <h1 className="mt-2 text-2xl font-bold text-heading">This page is not here</h1>
      <p className="mt-2 max-w-sm text-muted">The link may be old, or the page was moved or removed.</p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <Link href="/" className="btn-primary">
          Go to home
        </Link>
        <Link href="/people" className="btn-outline">
          Search people
        </Link>
      </div>
    </main>
  );
}
