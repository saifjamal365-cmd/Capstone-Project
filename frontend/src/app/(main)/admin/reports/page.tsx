import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Icon } from "@/components/icons";
import { SubmitButton } from "@/components/submit-button";
import { EmptyState, PageHeader, Tabs } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { timeAgo } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { dismissReport, removeReported, warnAuthor } from "../actions";

export const metadata: Metadata = { title: "Reports · Admin" };

export default function ReportsPage({ searchParams }: PageProps<"/admin/reports">) {
  return (
    <>
      <PageHeader icon="flag" title="Reported content" subtitle="Check what members reported, then remove it, warn the author, or dismiss." />
      <Suspense fallback={<div className="card h-64 animate-pulse" />}>
        <Reports searchParams={searchParams} />
      </Suspense>
    </>
  );
}

type Report = {
  id: string;
  target_type: "profile" | "post" | "comment" | "question" | "answer" | "message";
  target_id: string;
  reason: string;
  status: "open" | "dismissed" | "actioned";
  created_at: string;
  reporter: { id: string; full_name: string } | null;
};

type Target = { text: string; authorId: string | null; authorName: string | null; href: string | null } | null;

/** What was reported, and who wrote it. */
async function loadTarget(type: Report["target_type"], id: string): Promise<Target> {
  const supabase = await createClient();
  const author = "author:profiles(id, full_name)";
  switch (type) {
    case "profile": {
      const { data } = await supabase.from("profiles").select("id, full_name, headline, is_active").eq("id", id).maybeSingle();
      return data
        ? { text: `${data.full_name}${data.headline ? ` · ${data.headline}` : ""}${data.is_active ? "" : " (suspended)"}`, authorId: data.id, authorName: data.full_name, href: `/profile/${data.id}` }
        : null;
    }
    case "post": {
      const { data } = await supabase.from("posts").select("body, author:profiles!posts_author_id_fkey(id, full_name)").eq("id", id).maybeSingle();
      const a = data?.author as unknown as { id: string; full_name: string } | null;
      return data ? { text: data.body || "(Only pictures, videos or files. Open the post to see them.)", authorId: a?.id ?? null, authorName: a?.full_name ?? null, href: `/#post-${id}` } : null;
    }
    case "comment": {
      const { data } = await supabase.from("post_comments").select(`body, post_id, ${author}`).eq("id", id).maybeSingle();
      const a = data?.author as unknown as { id: string; full_name: string } | null;
      return data ? { text: data.body, authorId: a?.id ?? null, authorName: a?.full_name ?? null, href: `/#post-${data.post_id}` } : null;
    }
    case "question": {
      const { data } = await supabase.from("questions").select(`title, body, ${author}`).eq("id", id).maybeSingle();
      const a = data?.author as unknown as { id: string; full_name: string } | null;
      return data ? { text: `${data.title}${data.body ? `\n${data.body}` : ""}`, authorId: a?.id ?? null, authorName: a?.full_name ?? null, href: `/questions/${id}` } : null;
    }
    case "answer": {
      const { data } = await supabase.from("answers").select(`body, question_id, ${author}`).eq("id", id).maybeSingle();
      const a = data?.author as unknown as { id: string; full_name: string } | null;
      return data ? { text: data.body, authorId: a?.id ?? null, authorName: a?.full_name ?? null, href: `/questions/${data.question_id}` } : null;
    }
    case "message": {
      const { data } = await supabase.from("messages").select("body, deleted_at, sender:profiles!messages_sender_id_fkey(id, full_name)").eq("id", id).maybeSingle();
      const a = data?.sender as unknown as { id: string; full_name: string } | null;
      // A message its author already deleted counts as removed.
      return data && !data.deleted_at ? { text: data.body, authorId: a?.id ?? null, authorName: a?.full_name ?? null, href: null } : null;
    }
  }
}

async function Reports({ searchParams }: { searchParams: PageProps<"/admin/reports">["searchParams"] }) {
  await requireAdmin();
  const sp = await searchParams;
  const status = sp.status === "closed" ? "closed" : "open";
  const supabase = await createClient();
  let query = supabase
    .from("reports")
    .select("id, target_type, target_id, reason, status, created_at, reporter:profiles!reports_reporter_id_fkey(id, full_name)")
    .order("created_at", { ascending: status === "open" })
    .limit(50);
  query = status === "open" ? query.eq("status", "open") : query.neq("status", "open");
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  const reports = (data ?? []) as unknown as Report[];
  const targets = await Promise.all(reports.map((r) => loadTarget(r.target_type, r.target_id)));

  return (
    <div className="card">
      <Tabs
        active={status}
        items={[
          { key: "open", label: "Open", href: "/admin/reports" },
          { key: "closed", label: "Closed", href: "/admin/reports?status=closed" },
        ]}
      />
      {reports.length ? (
        <ul className="divide-y divide-line">
          {reports.map((r, i) => {
            const t = targets[i];
            return (
              <li key={r.id} className="p-4">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="chip border-brand text-brand capitalize">{r.target_type}</span>
                  <span className="font-semibold text-heading">{r.reason}</span>
                  <span className="ml-auto text-xs text-muted">
                    by {r.reporter?.full_name ?? "a member"} · {timeAgo(r.created_at)}
                    {r.status !== "open" && <span className="ml-2 chip capitalize">{r.status}</span>}
                  </span>
                </div>
                <blockquote className="mt-2 border-l-4 border-line bg-surface-2 px-3 py-2 text-sm whitespace-pre-line">
                  {t ? t.text.slice(0, 600) : <span className="italic text-muted">Already removed.</span>}
                </blockquote>
                {t && (
                  <p className="mt-1 text-xs text-muted">
                    {r.target_type === "profile" ? "Profile" : "Written by"}{" "}
                    {t.authorId ? (
                      <Link href={`/profile/${t.authorId}`} className="font-semibold hover:underline">
                        {t.authorName}
                      </Link>
                    ) : (
                      "unknown"
                    )}
                    {t.href && (
                      <>
                        {" · "}
                        <Link href={t.href} className="font-semibold text-brand hover:underline">
                          Open
                        </Link>
                      </>
                    )}
                  </p>
                )}
                {r.status === "open" && (
                  <div className="mt-3 flex flex-wrap items-start gap-2">
                    {t && (
                      <form action={removeReported.bind(null, r.id, r.target_type, r.target_id)}>
                        <SubmitButton pending="…" className="btn-primary">
                          <Icon name="trash" size={14} /> {r.target_type === "profile" ? "Suspend account" : "Remove content"}
                        </SubmitButton>
                      </form>
                    )}
                    {t?.authorId && (
                      <details className="relative">
                        <summary className="btn-outline cursor-pointer list-none">
                          <Icon name="flag" size={14} /> Warn author
                        </summary>
                        <form
                          action={warnAuthor.bind(null, r.id, r.target_type, r.target_id, t.authorId)}
                          className="card absolute z-10 mt-1 w-72 max-w-[calc(100vw-2rem)] space-y-2 p-3 shadow-lg"
                        >
                          <label className="block text-xs font-semibold text-muted">
                            Warning sent to {t.authorName ?? "the author"}
                            <textarea
                              name="message"
                              rows={3}
                              maxLength={300}
                              className="input mt-1 font-normal text-ink"
                              defaultValue="Please follow the HTU NEXTSTEP community rules."
                            />
                          </label>
                          {r.target_type !== "profile" && (
                            <label className="flex items-center gap-2 text-sm">
                              <input type="checkbox" name="remove" defaultChecked className="accent-brand" /> Also remove the content
                            </label>
                          )}
                          <SubmitButton pending="Sending…" className="btn-primary w-full">
                            Send warning
                          </SubmitButton>
                        </form>
                      </details>
                    )}
                    <form action={dismissReport.bind(null, r.id)}>
                      <SubmitButton pending="…" className="btn-ghost">
                        Dismiss
                      </SubmitButton>
                    </form>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState icon="check" title={status === "open" ? "No open reports" : "No closed reports yet"} text="The community is behaving well." />
      )}
    </div>
  );
}
