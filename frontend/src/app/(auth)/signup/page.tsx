import type { Metadata } from "next";
import { AuthForm } from "../auth-form";

export const metadata: Metadata = { title: "Join" };

export default function SignupPage() {
  return (
    <>
      <h1 className="text-3xl font-bold text-heading">Join HTU NEXTSTEP</h1>
      <p className="mt-1 mb-6 text-muted">Make the most of your HTU network.</p>
      <AuthForm mode="signup" />
    </>
  );
}
