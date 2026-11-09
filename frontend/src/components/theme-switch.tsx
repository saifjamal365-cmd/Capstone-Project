"use client";

import { useSyncExternalStore } from "react";
import { Icon, type IconName } from "@/components/icons";

import { THEME_KEY as KEY } from "@/lib/theme";

type Theme = "light" | "dark" | "system";
const OPTIONS: { value: Theme; label: string; icon: IconName }[] = [
  { value: "light", label: "Light", icon: "sun" },
  { value: "dark", label: "Dark", icon: "moon" },
  { value: "system", label: "Device", icon: "monitor" },
];

function read(): Theme {
  const t = document.documentElement.dataset.theme;
  return t === "light" || t === "dark" ? t : "system";
}

const listeners = new Set<() => void>();
function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function apply(theme: Theme) {
  if (theme === "system") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
  try {
    if (theme === "system") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, theme);
  } catch {
    // Private windows can block storage; the choice still applies to this page.
  }
  listeners.forEach((fn) => fn());
}

/** Light / Dark / follow the device. Saved in this browser only. */
export function ThemeSwitch({ className = "" }: { className?: string }) {
  const theme = useSyncExternalStore(subscribe, read, () => "system" as Theme);
  return (
    <div role="radiogroup" aria-label="Colour theme" className={`flex gap-1 rounded-md bg-surface-2 p-1 ${className}`}>
      {OPTIONS.map((o) => {
        const on = theme === o.value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => apply(o.value)}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded px-2 py-1.5 text-xs font-semibold ${
              on ? "bg-surface text-heading shadow-sm" : "text-muted hover:text-heading"
            }`}
          >
            <Icon name={o.icon} size={14} /> {o.label}
          </button>
        );
      })}
    </div>
  );
}
