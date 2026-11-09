// Small shared building blocks used across pages.
import Link from "next/link";
import { Icon, type IconName } from "@/components/icons";

export function PageHeader({
  title,
  subtitle,
  action,
  icon,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  icon?: IconName;
}) {
  return (
    <header className="card flex flex-wrap items-center justify-between gap-3 border-t-4 border-t-brand p-5">
      <div className="flex items-center gap-3">
        {icon && (
          <span className="grid size-10 place-items-center bg-brand-soft text-brand">
            <Icon name={icon} size={22} />
          </span>
        )}
        <div>
          <h1 className="text-2xl font-bold text-heading">{title}</h1>
          {subtitle && <p className="text-sm text-muted">{subtitle}</p>}
        </div>
      </div>
      {action}
    </header>
  );
}

export function EmptyState({
  icon,
  title,
  text,
  action,
}: {
  icon: IconName;
  title: string;
  text?: string;
  action?: { href: string; label: string };
}) {
  return (
    <div className="p-10 text-center">
      <Icon name={icon} size={32} className="mx-auto text-muted" />
      <p className="mt-2 font-bold text-heading">{title}</p>
      {text && <p className="mx-auto max-w-sm text-sm text-muted">{text}</p>}
      {action && (
        <Link href={action.href} className="btn-primary mt-4">
          {action.label}
        </Link>
      )}
    </div>
  );
}

export function FormError({ error }: { error?: string }) {
  if (!error) return null;
  return (
    <p role="alert" className="border-l-4 border-brand bg-brand-soft px-3 py-2 text-sm text-danger">
      {error}
    </p>
  );
}

export function FormSuccess({ text }: { text?: string }) {
  if (!text) return null;
  return (
    <p role="status" className="border-l-4 border-accent bg-accent-soft px-3 py-2 text-sm text-accent">
      {text}
    </p>
  );
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  );
}

/** Small "tab" links, e.g. feed filters. */
export function Tabs({ items, active }: { items: { href: string; label: string; key: string }[]; active: string }) {
  return (
    <nav className="flex gap-1 overflow-x-auto border-b border-line px-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label="Filter">
      {items.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          aria-current={t.key === active ? "page" : undefined}
          className={`border-b-2 px-3 py-2.5 text-sm font-semibold whitespace-nowrap ${
            t.key === active ? "border-brand text-heading" : "border-transparent text-muted hover:text-heading"
          }`}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
