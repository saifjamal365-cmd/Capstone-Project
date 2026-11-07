import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageHeader } from "@/components/ui";
import { requireProfile } from "@/lib/auth";
import { EventForm } from "./form";

export const metadata: Metadata = { title: "Create event" };

export default function NewEventPage() {
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <PageHeader
        icon="calendar"
        title="Create an event"
        subtitle="Career talk, workshop, study group or meetup."
        action={
          <Link href="/events" className="btn-outline">
            Cancel
          </Link>
        }
      />
      <section className="card p-5 sm:p-6">
        <Suspense fallback={null}>
          <Gate />
        </Suspense>
        <EventForm />
      </section>
    </div>
  );
}

async function Gate() {
  await requireProfile();
  return null;
}
