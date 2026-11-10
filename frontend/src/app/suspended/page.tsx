import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { signOut } from "@/app/(auth)/actions";
import { Icon, Logo } from "@/components/icons";
import { getMyProfile } from "@/lib/auth";

export const metadata: Metadata = { title: "Account on hold" };

export default function SuspendedPage() {
  return (
    <main className="grid min-h-screen place-items-center px-4">
      <div className="card w-full max-w-md border-t-4 border-t-brand p-8 text-center">
        <Logo className="justify-center" />
        <Icon name="shield" size={40} className="mx-auto mt-6 text-brand" />
        <Suspense fallback={null}>
          <Message />
        </Suspense>
        <form action={signOut} className="mt-6">
          <button type="submit" className="btn-outline">
            <Icon name="logout" size={16} /> Sign out
          </button>
        </form>
      </div>
    </main>
  );
}

async function Message() {
  const me = await getMyProfile();
  if (!me) redirect("/login");
  if (me.is_active) redirect("/");
  return (
    <>
      <h1 className="mt-3 text-2xl font-bold text-heading">Your account is on hold</h1>
      <p className="mt-2 text-muted">
        {me.verification === "rejected"
          ? "We could not confirm that you are part of the HTU community."
          : "The HTU NEXTSTEP team paused your account."}{" "}
        If you think this is a mistake, contact the HTU Career Services office.
      </p>
    </>
  );
}
