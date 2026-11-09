import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Icon } from "@/components/icons";
import { Avatar, StageBadge } from "@/components/people";
import { SubmitButton } from "@/components/submit-button";
import { PageHeader, Tabs } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { Stage, Verification } from "@/lib/types";
import { deleteProfile, editAccount, setActive, setRole } from "../actions";

export const metadata: Metadata = { title: "Members · Admin" };

export default function UsersPage({ searchParams }: PageProps<"/admin/users">) {
  return (
    <>
      <PageHeader icon="people" title="Members" subtitle="Edit, suspend, restore, change roles or remove accounts." />
      <Suspense fallback={<div className="card h-64 animate-pulse" />}>
        <Users searchParams={searchParams} />
      </Suspense>
    </>
  );
}

type Row = {
  id: string;
  full_name: string;
  stage: Stage;
  role: "member" | "admin";
  verification: Verification;
  is_active: boolean;
  auth_user_id: string | null;
  major: string | null;
};

const VER_STYLE: Record<Verification, string> = {
  verified: "text-accent",
  pending: "text-intern",
  flagged: "text-intern",
  unverified: "text-muted",
  rejected: "text-danger",
};

async function Users({ searchParams }: { searchParams: PageProps<"/admin/users">["searchParams"] }) {
  const me = await requireAdmin();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.replace(/[^\p{L}\p{N} .-]/gu, " ").trim().slice(0, 60) : "";
  const show = typeof sp.show === "string" && ["members", "suspended", "admins", "imported"].includes(sp.show) ? sp.show : "members";
  const supabase = await createClient();
  let query = supabase
    .from("profiles")
    .select("id, full_name, stage, role, verification, is_active, auth_user_id, major", { count: "exact" })
    .order("full_name")
    .limit(50);
  if (q) query = query.ilike("full_name", `%${q}%`);
  if (show === "members") query = query.not("auth_user_id", "is", null);
  if (show === "imported") query = query.is("auth_user_id", null);
  if (show === "suspended") query = query.eq("is_active", false);
  if (show === "admins") query = query.eq("role", "admin");
  const { data, count, error } = await query;
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as Row[];
  const href = (s: string) => `/admin/users?show=${s}${q ? `&q=${encodeURIComponent(q)}` : ""}`;

  return (
    <div className="card">
      <form className="flex gap-2 p-3">
        <input type="hidden" name="show" value={show} />
        <label className="relative flex-1">
          <span className="sr-only">Search by name</span>
          <Icon name="search" size={16} className="absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
          <input name="q" defaultValue={q} placeholder="Search by name" className="input pl-9" />
        </label>
        <button type="submit" className="btn-outline">
          Search
        </button>
      </form>
      <Tabs
        active={show}
        items={[
          { key: "members", label: "Signed-up", href: href("members") },
          { key: "imported", label: "Imported", href: href("imported") },
          { key: "suspended", label: "Suspended", href: href("suspended") },
          { key: "admins", label: "Admins", href: href("admins") },
        ]}
      />
      <p className="px-4 py-2 text-xs text-muted">
        {count ?? 0} found{(count ?? 0) > 50 ? " · showing the first 50" : ""}
      </p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="border-y border-line bg-surface-2 text-left text-xs text-muted">
            <tr>
              <th className="px-4 py-2 font-semibold">Name</th>
              <th className="px-2 py-2 font-semibold">Status</th>
              <th className="px-2 py-2 font-semibold">Role</th>
              <th className="px-4 py-2 text-right font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((u) => {
              const self = u.id === me.id;
              return (
                <tr key={u.id} className={u.is_active ? "" : "bg-brand-soft/30"}>
                  <td className="px-4 py-2">
                    <Link href={`/profile/${u.id}`} className="flex items-center gap-2">
                      <Avatar id={u.id} name={u.full_name} size={32} />
                      <span className="min-w-0">
                        <span className="block truncate font-semibold hover:underline">
                          {u.full_name}
                          {self && <span className="text-muted"> (you)</span>}
                        </span>
                        <span className="block truncate text-xs text-muted">{u.major ?? "—"}</span>
                      </span>
                    </Link>
                  </td>
                  <td className="px-2 py-2">
                    <div className="flex flex-col items-start gap-0.5">
                      <StageBadge stage={u.stage} />
                      <span className={`text-xs font-semibold capitalize ${VER_STYLE[u.verification]}`}>{u.verification}</span>
                      {!u.is_active && <span className="text-xs font-bold text-danger">Suspended</span>}
                    </div>
                  </td>
                  <td className="px-2 py-2 capitalize">{u.role}</td>
                  <td className="px-4 py-2">
                    {self ? (
                      <p className="text-right text-xs text-muted">You cannot change your own account here.</p>
                    ) : (
                      <div className="flex flex-wrap justify-end gap-1">
                        <form action={setActive.bind(null, u.id, !u.is_active)}>
                          <SubmitButton pending="…" className={u.is_active ? "btn-outline px-2 py-1 text-xs" : "btn-primary px-2 py-1 text-xs"}>
                            {u.is_active ? "Suspend" : "Restore"}
                          </SubmitButton>
                        </form>
                        {u.auth_user_id && (
                          <form action={setRole.bind(null, u.id, u.role === "admin" ? "member" : "admin")}>
                            <SubmitButton pending="…" className="btn-ghost px-2 py-1 text-xs">
                              {u.role === "admin" ? "Make member" : "Make admin"}
                            </SubmitButton>
                          </form>
                        )}
                        <details className="relative">
                          <summary className="btn-ghost cursor-pointer list-none px-2 py-1 text-xs">Edit</summary>
                          <form action={editAccount.bind(null, u.id)} className="card absolute right-0 z-10 mt-1 w-64 space-y-2 p-3 text-left shadow-lg">
                            <label className="block text-xs">
                              <span className="label">Full name</span>
                              <input name="full_name" required minLength={3} defaultValue={u.full_name} className="input" />
                            </label>
                            <label className="block text-xs">
                              <span className="label">Stage</span>
                              <select name="stage" defaultValue={u.stage} className="input">
                                <option value="student">Student</option>
                                <option value="intern">Intern</option>
                                <option value="graduate">Graduate</option>
                              </select>
                            </label>
                            <label className="block text-xs">
                              <span className="label">Verification</span>
                              <select name="verification" defaultValue={u.verification} className="input">
                                {["verified", "pending", "flagged", "unverified", "rejected"].map((v) => (
                                  <option key={v} value={v}>
                                    {v}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <SubmitButton pending="Saving…" className="btn-primary w-full text-xs">
                              Save
                            </SubmitButton>
                          </form>
                        </details>
                        <details className="relative">
                          <summary className="btn-ghost cursor-pointer list-none px-2 py-1 text-xs text-danger">Delete</summary>
                          <form action={deleteProfile.bind(null, u.id)} className="card absolute right-0 z-10 mt-1 w-60 p-3 text-left shadow-lg">
                            <p className="text-xs">
                              Delete <span className="font-bold">{u.full_name}</span> and all their posts, answers and messages? This cannot be undone.
                            </p>
                            <SubmitButton pending="Deleting…" className="btn-primary mt-2 w-full text-xs">
                              Yes, delete
                            </SubmitButton>
                          </form>
                        </details>
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
