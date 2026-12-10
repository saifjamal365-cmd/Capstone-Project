"use client";

import { useActionState } from "react";
import { Icon } from "@/components/icons";
import { SubmitButton } from "@/components/submit-button";
import { FormError, FormSuccess } from "@/components/ui";
import { refreshInsights, type RefreshState } from "../actions";

/** Re-runs the career insights analysis (after new profiles are imported). */
export function RefreshButton() {
  const [state, action] = useActionState<RefreshState, FormData>(refreshInsights, {});
  return (
    <form action={action} className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <SubmitButton pending="Working it out…">Refresh insights</SubmitButton>
        <a href="/admin/insights/export" className="btn-outline" download>
          <Icon name="file" size={16} /> Download CSV
        </a>
      </div>
      <FormSuccess text={state.ok} />
      <FormError error={state.error} />
    </form>
  );
}
