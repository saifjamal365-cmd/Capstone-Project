"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/icons";

/** Company names as chips: the first `first` are shown, the rest behind "Show all / Show less". */
export function CompanyList({ names, first = 12 }: { names: string[]; first?: number }) {
  const [open, setOpen] = useState(false);
  const shown = open ? names : names.slice(0, first);
  return (
    <div>
      <ul className="flex flex-wrap gap-2">
        {shown.map((c) => (
          <li key={c}>
            <Link
              href={`/people?company=${encodeURIComponent(c)}`}
              className="flex items-center gap-1.5 border border-line bg-surface-2 px-2.5 py-1 text-sm hover:border-brand hover:text-heading"
              title={`Find HTU people who worked at ${c}`}
            >
              <Icon name="briefcase" size={14} className="text-muted" /> {c}
            </Link>
          </li>
        ))}
      </ul>
      {names.length > first && (
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="mt-3 text-sm font-semibold text-brand hover:underline">
          {open ? "Show less" : `Show all ${names.length} companies`}
        </button>
      )}
    </div>
  );
}
