import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { timeAgo } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { AssistantChat, type SavedChat, type Turn } from "./chat";

export const metadata: Metadata = { title: "Assistant · Admin" };

export default function AdminAssistantPage({ searchParams }: PageProps<"/admin/assistant">) {
  return (
    <>
      <PageHeader
        icon="sparkle"
        title="Admin Assistant"
        subtitle="Ask about HTU students, interns and graduates, and everything on the platform: careers, mentoring, questions, events, referrals and activity. The assistant only reads the data and asks you back when something is unclear. Your chats are saved for you only. Private messages, coach sessions and anonymous askers stay private."
      />
      <Suspense fallback={<div className="card h-96 animate-pulse" />}>
        <Gate searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Gate({ searchParams }: { searchParams: PageProps<"/admin/assistant">["searchParams"] }) {
  await requireAdmin();
  const { chat } = await searchParams;
  const supabase = await createClient();
  // Row-level security returns this admin's own chats only.
  const { data: chats } = await supabase
    .from("assistant_chats")
    .select("id, title, updated_at")
    .order("updated_at", { ascending: false })
    .limit(50);
  const open = typeof chat === "string" && (chats ?? []).some((c) => c.id === chat) ? chat : null;
  let turns: Turn[] = [];
  if (open) {
    // Not the notes: how the answers were found stays on the server.
    const { data } = await supabase
      .from("assistant_chat_messages")
      .select("role, content, people")
      .eq("chat_id", open)
      .order("id");
    turns = (data ?? []) as Turn[];
  }
  return (
    <AssistantChat
      key={open ?? "new"}
      chatId={open}
      chats={(chats ?? []).map((c): SavedChat => ({ id: c.id, title: c.title, ago: timeAgo(c.updated_at) }))}
      initial={turns}
    />
  );
}
