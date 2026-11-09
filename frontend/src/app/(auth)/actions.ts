"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type AuthState =
  | {
      error?: string;
      email?: string;
      /** The email exists but is not confirmed yet: offer to send the link again. */
      unconfirmed?: boolean;
      /** The account already exists: point to sign in. */
      exists?: boolean;
      /** A verification email was sent (or sent again). */
      sent?: boolean;
    }
  | undefined;

/** Where the link in the verification email should come back to. */
async function confirmUrl() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "127.0.0.1:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  return `${proto}://${host}/auth/confirm`;
}

/** UC-02 */
export async function signIn(_prev: AuthState, form: FormData): Promise<AuthState> {
  const email = String(form.get("email") ?? "").trim();
  const password = String(form.get("password") ?? "");
  if (!email || !password) return { error: "Enter your email and password.", email };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error?.code === "email_not_confirmed") {
    return { error: "Please confirm your email first. Open the link we sent you.", email, unconfirmed: true };
  }
  if (error) return { error: "Wrong email or password.", email };
  redirect("/");
}

/** UC-01 + UC-04: create the account and send the verification email. */
export async function signUp(_prev: AuthState, form: FormData): Promise<AuthState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { error: "Enter a valid email.", email };
  if (password.length < 8) return { error: "Use at least 8 characters for the password.", email };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: await confirmUrl() } });
  const exists = error?.code === "user_already_exists" || (data.user && data.user.identities?.length === 0);
  if (exists) return { error: "This email already has an account. Sign in instead.", email, exists: true };
  if (error) return { error: error.message, email };
  // Email confirmation turned off (e.g. some test setups): the person is already signed in.
  if (data.session) redirect("/onboarding");
  return { sent: true, email };
}

/** UC-04 alternate flow: the link expired or the email got lost, so send a new one. */
export async function resendVerification(_prev: AuthState, form: FormData): Promise<AuthState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  if (!email) return { error: "Enter your email.", email };
  const supabase = await createClient();
  const { error } = await supabase.auth.resend({ type: "signup", email, options: { emailRedirectTo: await confirmUrl() } });
  if (error) return { error: "Could not send the email. Wait a minute and try again.", email, unconfirmed: true };
  return { sent: true, email };
}

/** Forgot password: email a link to set a new one. The answer is the same whether or not the email has an account. */
export async function requestPasswordReset(_prev: AuthState, form: FormData): Promise<AuthState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { error: "Enter a valid email.", email };
  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${await confirmUrl()}?next=/reset-password` });
  if (error?.status === 429) return { error: "Too many tries. Wait a minute and try again.", email };
  return { sent: true, email };
}

/** The reset link signed the person in; now they pick a new password. */
export async function setNewPassword(_prev: AuthState, form: FormData): Promise<AuthState> {
  const password = String(form.get("password") ?? "");
  const again = String(form.get("again") ?? "");
  if (password.length < 8) return { error: "Use at least 8 characters for the password." };
  if (password !== again) return { error: "The two passwords do not match." };
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password });
  if (error?.code === "same_password") return { error: "Choose a password you have not used here before." };
  if (error) return { error: "The reset link has expired. Ask for a new one." };
  redirect("/settings?saved=password");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
