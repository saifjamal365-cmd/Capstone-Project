import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Icon } from "@/components/icons";
import { SubmitButton } from "@/components/submit-button";
import { EmptyState, FormSuccess, PageHeader } from "@/components/ui";
import { requireProfile } from "@/lib/auth";
import { RESOURCE_CATEGORIES } from "@/lib/constants";
import { timeAgo } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { deleteResource } from "./actions";

export const metadata: Metadata = { title: "Resources" };

export default function ResourcesPage({ searchParams }: PageProps<"/resources">) {
  return (
    <div className="space-y-4">
      <PageHeader
        icon="book"
        title="Resources"
        subtitle="Guides, templates and notes shared by the HTU community."
        action={
          <Link href="/resources/new" className="btn-primary">
            <Icon name="upload" size={16} /> Share a resource
          </Link>
        }
      />
      <Suspense fallback={<div className="card h-64 animate-pulse" />}>
        <Library searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

const EXT_LABEL: Record<string, string> = { pdf: "PDF", docx: "Word", pptx: "PowerPoint", xlsx: "Excel", png: "Image", jpg: "Image", jpeg: "Image", txt: "Text" };

async function Library({ searchParams }: { searchParams: PageProps<"/resources">["searchParams"] }) {
  const me = await requireProfile();
  const sp = await searchParams;
  const cat = typeof sp.c === "string" && RESOURCE_CATEGORIES.includes(sp.c) ? sp.c : "";
  const q = typeof sp.q === "string" ? sp.q.replace(/[^\p{L}\p{N} .+#-]/gu, " ").trim().slice(0, 60) : "";

  const supabase = await createClient();
  let query = supabase
    .from("resources")
    .select("id, title, category, link, file_path, created_at, uploaded_by, profiles(id, full_name)")
    .order("created_at", { ascending: false })
    .limit(100);
  if (cat) query = query.eq("category", cat);
  if (q) query = query.ilike("title", `%${q}%`);
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  type Row = {
    id: string;
    title: string;
    category: string;
    link: string | null;
    file_path: string | null;
    created_at: string;
    uploaded_by: string;
    profiles: { id: string; full_name: string } | null;
  };
  const rows = (data ?? []) as unknown as Row[];
  // Files are private to members: each gets a link that works for one hour.
  const paths = rows.flatMap((r) => (r.file_path ? [r.file_path] : []));
  const { data: signed } = paths.length ? await supabase.storage.from("resources").createSignedUrls(paths, 3600) : { data: [] };
  const fileUrl = new Map((signed ?? []).map((s) => [s.path, s.signedUrl]));
  const href = (c: string) => {
    const u = new URLSearchParams();
    if (c) u.set("c", c);
    if (q) u.set("q", q);
    return `/resources${u.size ? `?${u}` : ""}`;
  };

  return (
    <div className="grid gap-4 md:grid-cols-[220px_1fr]">
      <nav className="card h-fit p-2 text-sm" aria-label="Categories">
        {["", ...RESOURCE_CATEGORIES].map((c) => (
          <Link
            key={c || "all"}
            href={href(c)}
            aria-current={c === cat ? "page" : undefined}
            className={`block border-l-4 px-3 py-2 font-semibold ${c === cat ? "border-brand bg-surface-2 text-heading" : "border-transparent text-muted hover:text-heading"}`}
          >
            {c || "All categories"}
          </Link>
        ))}
      </nav>
      <section className="min-w-0 space-y-3">
        {sp.shared && <FormSuccess text="Thanks for sharing! Your resource is now in the library." />}
        <form className="card flex gap-2 p-3">
          {cat && <input type="hidden" name="c" value={cat} />}
          <label className="relative flex-1">
            <span className="sr-only">Search resources</span>
            <Icon name="search" size={16} className="absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
            <input name="q" defaultValue={q} placeholder="Search by title" className="input pl-9" />
          </label>
          <button type="submit" className="btn-outline">
            Search
          </button>
        </form>
        {rows.length ? (
          <ul className="grid gap-3 sm:grid-cols-2">
            {rows.map((r) => {
              const ext = r.file_path?.split(".").pop()?.toLowerCase() ?? "";
              const url = r.file_path ? (fileUrl.get(r.file_path) ?? "#") : r.link!;
              return (
                <li key={r.id} className="card flex flex-col p-4">
                  <div className="flex items-start gap-3">
                    <span className="grid size-11 shrink-0 place-items-center bg-brand-soft text-brand">
                      <Icon name={r.file_path ? "folder" : "link"} size={20} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <a href={url} target="_blank" rel="noopener noreferrer" className="line-clamp-2 font-bold text-heading hover:text-brand hover:underline">
                        {r.title}
                      </a>
                      <p className="mt-0.5 text-xs text-muted">
                        {r.category} · {r.file_path ? (EXT_LABEL[ext] ?? "File") : host(url)}
                      </p>
                    </div>
                  </div>
                  <div className="mt-auto flex items-center gap-2 border-t border-line pt-2 text-xs text-muted">
                    {r.profiles && (
                      <Link href={`/profile/${r.profiles.id}`} className="hover:underline">
                        {r.profiles.full_name}
                      </Link>
                    )}
                    · {timeAgo(r.created_at)}
                    {(r.uploaded_by === me.id || me.role === "admin") && (
                      <form action={deleteResource.bind(null, r.id)} className="ml-auto">
                        <SubmitButton pending="…" className="text-muted hover:text-danger" aria-label={`Delete ${r.title}`}>
                          <Icon name="trash" size={14} />
                        </SubmitButton>
                      </form>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="card">
            <EmptyState
              icon="book"
              title="Nothing here yet"
              text="Share a guide, a template or your study notes to help the next student."
              action={{ href: "/resources/new", label: "Share a resource" }}
            />
          </div>
        )}
      </section>
    </div>
  );
}

function host(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "Link";
  }
}
