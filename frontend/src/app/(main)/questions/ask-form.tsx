"use client";

import { useActionState } from "react";
import { askQuestion, type AskState } from "./actions";

export function AskForm() {
  const [state, action, pending] = useActionState<AskState, FormData>(askQuestion, undefined);
  return (
    <form action={action} className="space-y-3">
      <label className="block">
        <span className="label">Your question</span>
        <input name="title" required minLength={10} maxLength={200} className="input" placeholder="e.g. How did you get your first data internship?" />
      </label>
      <label className="block">
        <span className="label">Details (optional)</span>
        <textarea name="body" rows={3} maxLength={4000} className="input" placeholder="Add context so people can give a better answer." />
      </label>
      <label className="block">
        <span className="label">Tags</span>
        <input name="tags" className="input" placeholder="internships, data science" />
        <span className="mt-1 block text-xs text-muted">Up to 5, separated by commas.</span>
      </label>
      <label className="flex items-start gap-2">
        <input type="checkbox" name="anonymous" className="mt-1 size-4 accent-brand" />
        <span>
          <span className="font-semibold">Ask anonymously</span>
          <span className="block text-xs text-muted">Other members will not see your name. The HTU NEXTSTEP team can still act on misuse.</span>
        </span>
      </label>
      {state?.error && <p className="text-sm text-danger">{state.error}</p>}
      <button type="submit" disabled={pending} className="btn-primary">
        {pending ? "Posting…" : "Post question"}
      </button>
    </form>
  );
}
