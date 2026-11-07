import type { Metadata } from "next";
import { AuthForm } from "../auth-form";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <>
      <h1 className="text-3xl font-bold text-heading">Sign in</h1>
      <p className="mt-1 mb-6 text-muted">Welcome back to the HTU community.</p>
      <AuthForm mode="login" />
    </>
  );
}
