import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { AssistantChat } from "./chat";

export const metadata: Metadata = { title: "Assistant · Admin" };

export default function AdminAssistantPage() {
  return (
    <>
      <PageHeader
        icon="sparkle"
        title="Admin Assistant"
        subtitle="Ask about HTU students, interns and graduates, and everything on the platform: careers, mentoring, questions, events, referrals and activity. The assistant only reads the data, shows how it found each answer, and asks you back when something is unclear. Private messages, coach sessions and anonymous askers stay private."
      />
      <Suspense fallback={<div className="card h-96 animate-pulse" />}>
        <Gate />
      </Suspense>
    </>
  );
}

async function Gate() {
  await requireAdmin();
  return <AssistantChat />;
}
