"use client";

import Link from "next/link";
import { useEffect } from "react";
import { Icon } from "@/components/icons";

/** Shown inside the normal page frame when something breaks, so the member can try again or go home. */
export default function PageError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="card mx-auto max-w-md p-8 text-center">
      <span className="mx-auto grid size-12 place-items-center rounded-full bg-brand-soft text-brand">
        <Icon name="flag" size={22} />
      </span>
      <h1 className="mt-3 text-lg font-bold text-heading">Something went wrong</h1>
      <p className="mt-1 text-sm text-muted">
        This page could not load. Try again, and if it keeps happening, tell the HTU NEXTSTEP team.
      </p>
      {error.digest && <p className="mt-2 text-xs text-muted">Error code: {error.digest}</p>}
      <div className="mt-5 flex flex-wrap justify-center gap-3">
        <button type="button" onClick={reset} className="btn-primary">
          Try again
        </button>
        <Link href="/" className="btn-outline">
          Go to home
        </Link>
      </div>
    </div>
  );
}
