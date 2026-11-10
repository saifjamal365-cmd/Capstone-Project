import type { Metadata } from "next";
import { NewPasswordForm } from "../password-forms";

export const metadata: Metadata = { title: "Set a new password" };

/** The reset link signs the person in and brings them here (only signed-in people reach this page). */
export default function ResetPasswordPage() {
  return (
    <>
      <h1 className="text-3xl font-bold text-heading">Set a new password</h1>
      <p className="mt-1 mb-6 text-muted">Choose a new password for your HTU NEXTSTEP account.</p>
      <NewPasswordForm />
    </>
  );
}
