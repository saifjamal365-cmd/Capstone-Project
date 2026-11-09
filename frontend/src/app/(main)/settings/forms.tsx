"use client";

import { useActionState, useState } from "react";
import { Icon } from "@/components/icons";
import { FormError, FormSuccess } from "@/components/ui";
import { changePassword, deleteAccount, type SettingsState } from "./actions";

export function ChangePasswordForm() {
  const [state, action, pending] = useActionState<SettingsState, FormData>(changePassword, undefined);
  return (
    // A new key after success empties the fields.
    <form key={state?.done ? "done" : "form"} action={action} className="space-y-3">
      <label className="block">
        <span className="label">Current password</span>
        <input name="current" type="password" autoComplete="current-password" required className="input" />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="label">New password</span>
          <input name="password" type="password" autoComplete="new-password" required minLength={8} className="input" />
        </label>
        <label className="block">
          <span className="label">Type it again</span>
          <input name="again" type="password" autoComplete="new-password" required minLength={8} className="input" />
        </label>
      </div>
      <FormError error={state?.error} />
      <FormSuccess text={state?.done ? "Password changed." : undefined} />
      <button type="submit" disabled={pending} className="btn-primary">
        {pending ? "Saving…" : "Change password"}
      </button>
    </form>
  );
}

export function DeleteAccountForm() {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<SettingsState, FormData>(deleteAccount, undefined);

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="btn-outline border-danger text-danger">
        <Icon name="trash" size={15} /> Delete my account
      </button>
    );
  }
  return (
    <form action={action} className="space-y-3 border-l-4 border-brand bg-brand-soft p-4">
      <p className="text-sm text-heading">
        <span className="font-bold">This cannot be undone.</span> Your profile, posts, questions, answers, comments, events,
        resources and chats will be removed for everyone.
      </p>
      <label className="block">
        <span className="label">
          Type <span className="font-mono">DELETE</span> to confirm
        </span>
        <input name="confirm" autoComplete="off" required className="input" />
      </label>
      <FormError error={state?.error} />
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => setOpen(false)} className="btn-ghost">
          Cancel
        </button>
        <button type="submit" disabled={pending} className="btn-primary bg-danger">
          {pending ? "Deleting…" : "Delete my account for good"}
        </button>
      </div>
    </form>
  );
}
