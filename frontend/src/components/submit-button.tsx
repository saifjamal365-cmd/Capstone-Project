"use client";

import { useFormStatus } from "react-dom";

/** Submit button that shows a waiting label while its form is being sent. */
export function SubmitButton({
  children,
  pending: pendingLabel = "Please wait…",
  className = "btn-primary",
  ...rest
}: { children: React.ReactNode; pending?: string } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={className} {...rest}>
      {pending ? pendingLabel : children}
    </button>
  );
}
