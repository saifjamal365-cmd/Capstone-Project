import type { Metadata } from "next";
import { Suspense } from "react";
import { ForgotPasswordForm } from "../password-forms";

export const metadata: Metadata = { title: "Forgot password" };

export default function ForgotPasswordPage({ searchParams }: PageProps<"/forgot-password">) {
  return (
    <>
      <h1 className="text-3xl font-bold text-heading">Forgot your password?</h1>
      <p className="mt-1 mb-6 text-muted">Enter the email you use on HTU NEXTSTEP and we will send you a link to set a new one.</p>
      <Suspense fallback={null}>
        <LinkNotice searchParams={searchParams} />
      </Suspense>
      <ForgotPasswordForm />
    </>
  );
}

/** An old or already-used reset link sends people back here with ?link=expired. */
async function LinkNotice({ searchParams }: { searchParams: PageProps<"/forgot-password">["searchParams"] }) {
  const sp = await searchParams;
  return sp.link === "expired" ? (
    <p role="status" className="mb-4 border-l-4 border-intern bg-intern-soft px-3 py-2 text-sm text-heading">
      That reset link has expired or was already used. Ask for a new one below.
    </p>
  ) : null;
}
