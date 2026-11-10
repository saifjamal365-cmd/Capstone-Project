"use client";

import { useActionState } from "react";
import { reportContent, type ReportState } from "@/actions/report";
import { REPORT_REASONS } from "@/lib/constants";
import { Icon } from "@/components/icons";

export type ReportTarget = "profile" | "post" | "comment" | "question" | "answer" | "message";

/** UC-14 "Report": small flag button that opens a reason form (no page change). */
export function ReportButton({ type, id, label = "Report" }: { type: ReportTarget; id: string; label?: string }) {
  return (
    <details className="relative inline-block">
      <summary className="btn-ghost cursor-pointer list-none px-2 text-xs" title="Report this to the HTU NEXTSTEP team">
        <Icon name="flag" size={14} /> {label}
      </summary>
      <div className="card absolute right-0 z-20 mt-1 w-72 p-4 text-left shadow-lg">
        <ReportForm type={type} id={id} />
      </div>
    </details>
  );
}

/** The reason form itself, also used inside the chat message menu. A reason is required (UC-14). */
export function ReportForm({ type, id, onCancel }: { type: ReportTarget; id: string; onCancel?: () => void }) {
  const [state, action, pending] = useActionState<ReportState, FormData>(reportContent, undefined);

  if (state?.done) {
    return (
      <p className="text-sm">
        <span className="font-bold text-heading">Thanks for telling us.</span> The HTU NEXTSTEP team will review it.
      </p>
    );
  }
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="target_type" value={type} />
      <input type="hidden" name="target_id" value={id} />
      <fieldset>
        <legend className="mb-2 text-sm font-bold text-heading">Why are you reporting this?</legend>
        <div className="space-y-1.5">
          {REPORT_REASONS.map((r) => (
            <label key={r} className="flex items-center gap-2 text-sm">
              <input type="radio" name="reason" value={r} className="accent-brand" /> {r}
            </label>
          ))}
        </div>
      </fieldset>
      <textarea name="details" rows={2} maxLength={300} placeholder="More details (optional)" className="input" />
      {state?.error && <p className="text-xs text-danger">{state.error}</p>}
      <div className="flex gap-2">
        {onCancel && (
          <button type="button" onClick={onCancel} className="btn-ghost flex-1">
            Cancel
          </button>
        )}
        <button type="submit" disabled={pending} className="btn-primary flex-1">
          {pending ? "Sending…" : "Send report"}
        </button>
      </div>
    </form>
  );
}
