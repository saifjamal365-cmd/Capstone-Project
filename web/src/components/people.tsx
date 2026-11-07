import Link from "next/link";
import { avatarHue, initials, STAGE_LABEL } from "@/lib/format";
import type { CurrentRole, Stage } from "@/lib/types";

export function Avatar({ id, name, size = 48 }: { id: string; name: string; size?: number }) {
  const hue = avatarHue(id);
  return (
    <span
      className="inline-grid shrink-0 place-items-center rounded-full font-semibold text-white select-none"
      style={{
        width: size,
        height: size,
        fontSize: size * 0.38,
        background: `linear-gradient(135deg, hsl(${hue} 45% 42%), hsl(${(hue + 40) % 360} 50% 34%))`,
      }}
      aria-hidden="true"
    >
      {initials(name)}
    </span>
  );
}

const STAGE_STYLE: Record<Stage, string> = {
  student: "bg-student-soft text-student",
  intern: "bg-intern-soft text-intern",
  graduate: "bg-graduate-soft text-graduate",
};

export function StageBadge({ stage }: { stage: Stage }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold ${STAGE_STYLE[stage]}`}>
      {STAGE_LABEL[stage]}
    </span>
  );
}

export function roleLine(role: CurrentRole, headline: string | null) {
  if (role) return role.company ? `${role.title} at ${role.company}` : role.title;
  return headline;
}

type Person = {
  id: string;
  full_name: string;
  headline: string | null;
  stage: Stage;
  major: string | null;
  graduation_year: number | null;
  role?: CurrentRole;
};

/** One person in a list: avatar, name, stage, what they do now, major and year. */
export function PersonRow({ person, children }: { person: Person; children?: React.ReactNode }) {
  const line = roleLine(person.role ?? null, person.headline);
  return (
    <div className="flex gap-3 p-4">
      <Link href={`/profile/${person.id}`} className="shrink-0">
        <Avatar id={person.id} name={person.full_name} size={56} />
      </Link>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/profile/${person.id}`} className="font-semibold hover:text-brand hover:underline">
            {person.full_name}
          </Link>
          <StageBadge stage={person.stage} />
        </div>
        {line && <p className="mt-0.5 line-clamp-2 text-sm">{line}</p>}
        <p className="mt-0.5 text-xs text-muted">
          {[person.major, person.graduation_year && `Class of ${person.graduation_year}`].filter(Boolean).join(" · ") ||
            "HTU"}
        </p>
        {children}
      </div>
    </div>
  );
}
