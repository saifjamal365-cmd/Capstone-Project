import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Logo } from "@/components/icons";
import { getMyProfile, getUser } from "@/lib/auth";
import { getMajors } from "@/lib/data";
import { OnboardingForm } from "./onboarding-form";

export const metadata: Metadata = { title: "Set up your profile" };

export default function OnboardingPage() {
  return (
    <div className="min-h-screen">
      <header className="border-b border-line bg-surface px-6 py-3">
        <Logo />
      </header>
      <main className="mx-auto max-w-2xl px-4 py-10">
        <div className="card p-6 sm:p-8">
          <h1 className="text-2xl font-bold text-heading">Set up your profile</h1>
          <p className="mt-1 mb-8 text-muted">This takes one minute. You can change everything later.</p>
          <Suspense fallback={<p className="text-muted">Loading…</p>}>
            <Form />
          </Suspense>
        </div>
      </main>
    </div>
  );
}

async function Form() {
  if (!(await getUser())) redirect("/login");
  const me = await getMyProfile();
  if (me) redirect(`/profile/${me.id}`);
  return <OnboardingForm majors={await getMajors()} />;
}
