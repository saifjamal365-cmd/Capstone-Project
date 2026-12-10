"use client";

import { useActionState } from "react";
import { createReferral, type ReferralState } from "../actions";

export function ReferralForm({ toId, offering, company }: { toId: string; offering: boolean; company: string }) {
  const [state, action, pending] = useActionState<ReferralState, FormData>(createReferral.bind(null, toId), undefined);
  return (
    <form action={action} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="label">Position</span>
          <input name="position" required maxLength={150} className="input" placeholder="e.g. Junior Data Analyst" />
        </label>
        <label className="block">
          <span className="label">Company</span>
          <input name="company" defaultValue={company} maxLength={120} className="input" placeholder="e.g. Zain Jordan" />
        </label>
      </div>
      <label className="block">
        <span className="label">{offering ? "About the opportunity" : "Why you are a good fit"}</span>
        <textarea
          name="note"
          required
          minLength={10}
          rows={5}
          maxLength={1500}
          className="input"
          placeholder={
            offering
              ? "What the team does, what they look for, and how to apply."
              : "Your skills, projects and why this role. Add a link to your portfolio if you have one."
          }
        />
      </label>
      {state?.error && <p className="text-sm text-danger">{state.error}</p>}
      <button type="submit" disabled={pending} className="btn-primary">
        {pending ? "Sending…" : offering ? "Send offer" : "Send request"}
      </button>
    </form>
  );
}
