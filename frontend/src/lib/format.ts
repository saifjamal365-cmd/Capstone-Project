import type { CurrentRole, Experience, Stage } from "@/lib/types";

export const STAGE_LABEL: Record<Stage, string> = {
  student: "Student",
  intern: "Intern",
  graduate: "Graduate",
};

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}

/** Same person -> same avatar colour. */
export function avatarHue(id: string) {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function monthYear(iso: string | null) {
  if (!iso) return null;
  const [y, m] = iso.split("-");
  return `${MONTHS[Number(m) - 1]} ${y}`;
}

export function dateRange(start: string | null, end: string | null) {
  const s = monthYear(start);
  const e = end ? monthYear(end) : "Present";
  return s ? `${s} – ${e}` : end ? `Until ${e}` : "Present";
}

export function timeAgo(iso: string) {
  const sec = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  const steps: [number, string][] = [
    [60, "s"],
    [60, "m"],
    [24, "h"],
    [7, "d"],
    [4.35, "w"],
    [12, "mo"],
  ];
  let v = sec;
  for (const [size, unit] of steps) {
    if (v < size) return `${Math.floor(v)}${unit}`;
    v /= size;
  }
  return `${Math.floor(v)}y`;
}

/** Pick the job or internship the person holds now (latest start first). */
export function currentRole(exps: Pick<Experience, "title" | "type" | "end_date" | "start_date" | "companies">[]): CurrentRole {
  const now = exps
    .filter((e) => !e.end_date && e.type !== "volunteer")
    .sort((a, b) => (b.start_date ?? "").localeCompare(a.start_date ?? ""));
  const e = now[0];
  return e ? { title: e.title, company: e.companies?.name ?? null, type: e.type } : null;
}

/** True while a message can still be edited or deleted (1 hour, like LinkedIn). The database checks this too. */
export function withinHour(iso: string) {
  return Date.now() - new Date(iso).getTime() < 60 * 60 * 1000;
}
