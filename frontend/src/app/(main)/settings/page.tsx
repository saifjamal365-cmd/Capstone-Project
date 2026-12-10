import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Icon } from "@/components/icons";
import { ThemeSwitch } from "@/components/theme-switch";
import { FormSuccess, PageHeader } from "@/components/ui";
import { getUser, requireProfile } from "@/lib/auth";
import { ChangePasswordForm, DeleteAccountForm } from "./forms";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage({ searchParams }: PageProps<"/settings">) {
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <PageHeader icon="settings" title="Settings" subtitle="Your sign-in, display and account." />
      <Suspense fallback={<div className="card h-96 animate-pulse" />}>
        <Settings searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

function Section({ title, text, children }: { title: string; text?: string; children: React.ReactNode }) {
  return (
    <section className="card space-y-3 p-5">
      <div>
        <h2 className="text-lg font-bold text-heading">{title}</h2>
        {text && <p className="text-sm text-muted">{text}</p>}
      </div>
      {children}
    </section>
  );
}

async function Settings({ searchParams }: { searchParams: PageProps<"/settings">["searchParams"] }) {
  const [me, user, sp] = await Promise.all([requireProfile(), getUser(), searchParams]);

  return (
    <>
      {sp.saved === "password" && <FormSuccess text="Your new password is saved. You are signed in." />}

      <Section title="Sign-in" text="The email and password you use to sign in to HTU NEXTSTEP.">
        <p className="text-sm">
          <span className="text-muted">Email: </span>
          <span className="font-semibold text-heading">{user?.email}</span>
        </p>
        <ChangePasswordForm />
      </Section>

      <Section title="Display" text="Light or dark colors. Device follows your phone or computer setting.">
        <ThemeSwitch className="max-w-sm" />
      </Section>

      <Section title="Privacy" text="Choose who can see your full profile.">
        <p className="text-sm">
          Your profile is{" "}
          <span className="font-semibold text-heading">{me.restricted ? "restricted" : "open to all HTU members"}</span>.
        </p>
        <Link href="/profile/edit#privacy" className="btn-outline">
          <Icon name="lock" size={15} /> Change privacy
        </Link>
      </Section>

      <Section title="Delete account" text="Remove your account and everything you shared on HTU NEXTSTEP.">
        {me.role === "admin" ? (
          <p className="text-sm text-muted">Admins cannot delete their own account. Ask another admin to remove it.</p>
        ) : (
          <DeleteAccountForm />
        )}
      </Section>
    </>
  );
}
