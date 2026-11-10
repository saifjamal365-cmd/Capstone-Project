"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Icon } from "@/components/icons";
import { resendVerification, signIn, signUp, type AuthState } from "./actions";

/** UC-04: shown on the sign-in page when a verification link was old or already used. */
export function ExpiredLinkNotice() {
  const [resent, resend, resending] = useActionState<AuthState, FormData>(resendVerification, undefined);
  return (
    <div className="mb-4 space-y-2">
      <p role="status" className="border-l-4 border-intern bg-intern-soft px-3 py-2 text-sm text-heading">
        That verification link has expired or was already used. Get a new one here.
      </p>
      <ResendForm action={resend} pending={resending} state={resent} askEmail />
    </div>
  );
}

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const [state, action, pending] = useActionState<AuthState, FormData>(mode === "login" ? signIn : signUp, undefined);
  const [resent, resend, resending] = useActionState<AuthState, FormData>(resendVerification, undefined);
  const isLogin = mode === "login";
  const email = resent?.email ?? state?.email;

  // UC-04: after joining, the person confirms their email before signing in.
  if (state?.sent) {
    return (
      <div className="space-y-4">
        <div className="card flex gap-3 p-4">
          <Icon name="message" size={22} className="shrink-0 text-brand" />
          <div className="text-sm">
            <p className="font-bold text-heading">Check your email</p>
            <p className="mt-1 text-muted">
              We sent a verification link to <span className="font-semibold text-heading">{state.email}</span>. Open it to
              confirm your email and set up your profile. The link works for 1 hour.
            </p>
          </div>
        </div>
        <ResendForm email={state.email} action={resend} pending={resending} state={resent} />
        <p className="text-center text-sm text-muted">
          Confirmed already?{" "}
          <Link href="/login" className="font-bold text-brand hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <form action={action} className="space-y-4">
        <div>
          <label htmlFor="email" className="label">
            {isLogin ? "Email" : "University email"}
          </label>
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            required
            defaultValue={email}
            placeholder={isLogin ? "you@example.com" : "name@htu.edu.jo"}
            className="input"
          />
          {!isLogin && (
            <p className="mt-1 text-xs text-muted">Graduates whose HTU email was closed can use a personal email.</p>
          )}
        </div>
        <div>
          <div className="flex items-baseline justify-between">
            <label htmlFor="password" className="label">
              Password
            </label>
            {isLogin && (
              <Link href="/forgot-password" className="text-sm font-semibold text-brand hover:underline">
                Forgot password?
              </Link>
            )}
          </div>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete={isLogin ? "current-password" : "new-password"}
            required
            minLength={isLogin ? undefined : 8}
            className="input"
          />
        </div>

        {state?.error && (
          <p role="alert" className="border-l-4 border-brand bg-brand-soft px-3 py-2 text-sm text-danger">
            {state.error}{" "}
            {state.exists && (
              <Link href="/login" className="font-bold underline">
                Go to sign in
              </Link>
            )}
          </p>
        )}

        <button type="submit" disabled={pending} className="btn-primary w-full py-2.5 text-base">
          {pending ? "Please wait…" : isLogin ? "Sign in" : "Join HTU NEXTSTEP"}
        </button>
      </form>

      {state?.unconfirmed && <ResendForm email={state.email} action={resend} pending={resending} state={resent} />}

      <p className="text-center text-sm text-muted">
        {isLogin ? "New to HTU NEXTSTEP? " : "Already a member? "}
        <Link href={isLogin ? "/signup" : "/login"} className="font-bold text-brand hover:underline">
          {isLogin ? "Join now" : "Sign in"}
        </Link>
      </p>
    </div>
  );
}

/** "Send the link again" (UC-04 alternate flow). */
function ResendForm({
  email,
  action,
  pending,
  state,
  askEmail = false,
}: {
  email?: string;
  action: (form: FormData) => void;
  pending: boolean;
  state: AuthState;
  askEmail?: boolean;
}) {
  return (
    <form action={action} className="flex flex-wrap items-center gap-2 text-sm">
      {askEmail ? (
        <label className="min-w-0 flex-1">
          <span className="sr-only">Email for the new link</span>
          <input name="email" type="email" required placeholder="Your email" className="input py-1.5" />
        </label>
      ) : (
        <input type="hidden" name="email" value={email ?? ""} />
      )}
      <button type="submit" disabled={pending} className="btn-outline py-1.5">
        {pending ? "Sending…" : "Send the link again"}
      </button>
      {state?.sent && <span className="text-accent">New link sent.</span>}
      {state?.error && <span className="text-danger">{state.error}</span>}
    </form>
  );
}
