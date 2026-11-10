import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthForm, ExpiredLinkNotice } from "../auth-form";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <>
      <h1 className="text-3xl font-bold text-heading">Sign in</h1>
      <p className="mt-1 mb-6 text-muted">Welcome back to the HTU community.</p>
      <Suspense fallback={null}>
        <LinkNotice searchParams={searchParams} />
      </Suspense>
      <AuthForm mode="login" />
    </>
  );
}

/** UC-04: an old or already-used verification link sends people here with ?link=expired. */
async function LinkNotice({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const sp = await searchParams;
  if (sp.account === "deleted") {
    return (
      <p role="status" className="mb-4 border-l-4 border-accent bg-accent-soft px-3 py-2 text-sm text-heading">
        Your account was deleted. Thank you for being part of HTU NEXTSTEP.
      </p>
    );
  }
  return sp.link === "expired" ? <ExpiredLinkNotice /> : null;
}
