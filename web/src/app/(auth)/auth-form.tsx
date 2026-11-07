"use client";

import Link from "next/link";
import { useActionState } from "react";
import { signIn, signUp, type AuthState } from "./actions";

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const [state, action, pending] = useActionState<AuthState, FormData>(mode === "login" ? signIn : signUp, undefined);
  const isLogin = mode === "login";

  return (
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
          defaultValue={state?.email}
          placeholder={isLogin ? "you@example.com" : "name@htu.edu.jo"}
          className="input"
        />
        {!isLogin && (
          <p className="mt-1 text-xs text-muted">Graduates whose HTU email was closed can use a personal email.</p>
        )}
      </div>
      <div>
        <label htmlFor="password" className="label">
          Password
        </label>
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
          {state.error}
        </p>
      )}

      <button type="submit" disabled={pending} className="btn-primary w-full py-2.5 text-base">
        {pending ? "Please wait…" : isLogin ? "Sign in" : "Join NEXTSTEP"}
      </button>

      <p className="text-center text-sm text-muted">
        {isLogin ? "New to NEXTSTEP? " : "Already a member? "}
        <Link href={isLogin ? "/signup" : "/login"} className="font-bold text-brand hover:underline">
          {isLogin ? "Join now" : "Sign in"}
        </Link>
      </p>
    </form>
  );
}
