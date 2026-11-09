"use client";

import { useActionState, useState } from "react";
import { shareResource, type ResourceState } from "../actions";

export function ResourceForm({ categories }: { categories: string[] }) {
  const [state, action, pending] = useActionState<ResourceState, FormData>(shareResource, undefined);
  const [kind, setKind] = useState<"link" | "file">("link");
  return (
    <form action={action} className="space-y-4">
      <label className="block">
        <span className="label">Title</span>
        <input name="title" required minLength={3} maxLength={150} className="input" placeholder="e.g. Data analyst interview questions" />
      </label>
      <label className="block">
        <span className="label">Category</span>
        <select name="category" required className="input" defaultValue="">
          <option value="" disabled>
            Choose…
          </option>
          {categories.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </label>
      <fieldset>
        <legend className="label">What are you sharing?</legend>
        <div className="flex gap-2">
          {(["link", "file"] as const).map((k) => (
            <label key={k} className="chip cursor-pointer has-checked:border-brand has-checked:bg-brand-soft has-checked:text-brand">
              <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} className="sr-only" />
              {k === "link" ? "A link" : "A file"}
            </label>
          ))}
        </div>
      </fieldset>
      {kind === "link" ? (
        <label className="block">
          <span className="label">Link</span>
          <input name="link" type="url" required className="input" placeholder="https://…" />
        </label>
      ) : (
        <label className="block">
          <span className="label">File</span>
          <input
            name="file"
            type="file"
            required
            accept=".pdf,.docx,.pptx,.xlsx,.png,.jpg,.jpeg,.txt"
            className="input file:mr-3 file:border-0 file:bg-surface-2 file:px-3 file:py-1 file:font-semibold"
          />
          <span className="mt-1 block text-xs text-muted">Up to 10 MB. Do not share files with private information.</span>
        </label>
      )}
      {state?.error && <p className="text-sm text-danger">{state.error}</p>}
      <button type="submit" disabled={pending} className="btn-primary">
        {pending ? "Sharing…" : "Share"}
      </button>
    </form>
  );
}
