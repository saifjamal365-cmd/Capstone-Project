import { Suspense } from "react";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { AdminNav } from "./nav";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid gap-6 md:grid-cols-[220px_1fr]">
      <Suspense fallback={<div className="card h-48 animate-pulse" />}>
        <Side />
      </Suspense>
      <div className="min-w-0 space-y-4">{children}</div>
    </div>
  );
}

async function Side() {
  await requireAdmin();
  const supabase = await createClient();
  const [review, reports] = await Promise.all([
    supabase.from("profiles").select("id", { count: "exact", head: true }).in("verification", ["pending", "flagged"]).not("auth_user_id", "is", null),
    supabase.from("reports").select("id", { count: "exact", head: true }).eq("status", "open"),
  ]);
  return <AdminNav review={review.count ?? 0} reports={reports.count ?? 0} />;
}
