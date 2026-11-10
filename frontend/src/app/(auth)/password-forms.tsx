"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Icon } from "@/components/icons";
import { requestPasswordReset, setNewPassword, type AuthState } from "./actions";

function ErrorNote({ text }: { text?: string }) {
  return text ? (
    <p role="alert" className="border-l-4 border-brand bg-brand-soft px-3 py-2 text-sm text-danger">
      {text}
    </p>
  ) : null;
}

/** Step 1: ask for the email and send the reset link. */
export function ForgotPasswordForm() {
  const [state, action, pending] = useActionState<AuthState, FormData>(requestPasswordReset, undefined);

  if (state?.sent) {
    return (
      <div className="space-y-4">
        <div className="card flex gap-3 p-4">
          <Icon name="message" size={22} className="shrink-0 text-brand" />
          <div className="text-sm">
            <p className="font-bold text-heading">Check your email</p>
            <p className="mt-1 text-muted">
              If <span className="font-semibold text-heading">{state.email}</span> has a HTU NEXTSTEP account, we sent it a link
              to set a new password. The link works for 1 hour.
            </p>
          </div>
        </div>
        <p className="text-center text-sm text-muted">
          Remembered it?{" "}
          <Link href="/login" className="font-bold text-brand hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    );
  }

  return (
    <form action={action} className="space-y-4">
      <div>
        <label htmlFor="email" className="label">
          Email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          defaultValue={state?.email}
          placeholder="you@example.com"
          className="input"
        />
      </div>
      <ErrorNote text={state?.error} />
      <button type="submit" disabled={pending} className="btn-primary w-full py-2.5 text-base">
        {pending ? "Sending…" : "Send reset link"}
      </button>
      <p className="text-center text-sm text-muted">
        <Link href="/login" className="font-bold text-brand hover:underline">
          Back to sign in
        </Link>
      </p>
    </form>
  );
}

/** Step 2: after opening the link, choose the new password. */
export function NewPasswordForm() {
  const [state, action, pending] = useActionState<AuthState, FormData>(setNewPassword, undefined);
  return (
    <form action={action} className="space-y-4">
      <div>
        <label htmlFor="password" className="label">
          New password
        </label>
        <input id="password" name="password" type="password" autoComplete="new-password" required minLength={8} className="input" />
        <p className="mt-1 text-xs text-muted">At least 8 characters.</p>
      </div>
      <div>
        <label htmlFor="again" className="label">
          Type it again
        </label>
        <input id="again" name="again" type="password" autoComplete="new-password" required minLength={8} className="input" />
      </div>
      <ErrorNote text={state?.error} />
      {state?.error?.includes("expired") && (
        <Link href="/forgot-password" className="btn-outline w-full">
          Get a new link
        </Link>
      )}
      <button type="submit" disabled={pending} className="btn-primary w-full py-2.5 text-base">
        {pending ? "Saving…" : "Save new password"}
      </button>
    </form>
  );
}
