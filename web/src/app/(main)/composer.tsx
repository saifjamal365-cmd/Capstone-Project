"use client";

import { useActionState, useEffect, useRef } from "react";
import { createPost, type PostState } from "./actions";

const TYPES = [
  { value: "general", label: "Update" },
  { value: "achievement", label: "Achievement" },
  { value: "tip", label: "Tip" },
  { value: "story", label: "Story" },
  { value: "teammate_request", label: "Looking for teammates" },
];

export function Composer({ avatar }: { avatar: React.ReactNode }) {
  const [state, action, pending] = useActionState<PostState, FormData>(createPost, undefined);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state?.ok) formRef.current?.reset();
  }, [state?.ok]);

  return (
    <form ref={formRef} action={action} className="card p-4">
      <div className="flex gap-3">
        {avatar}
        <label className="flex-1">
          <span className="sr-only">Write a post</span>
          <textarea
            name="body"
            rows={2}
            maxLength={3000}
            placeholder="Share an achievement, a tip, or ask for teammates…"
            className="input min-h-12 resize-y text-base"
          />
        </label>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 pl-15">
        <fieldset className="flex flex-wrap gap-1.5">
          <legend className="sr-only">Post type</legend>
          {TYPES.map((t, i) => (
            <label
              key={t.value}
              className="chip cursor-pointer has-checked:border-brand has-checked:bg-brand-soft has-checked:text-brand"
            >
              <input type="radio" name="type" value={t.value} defaultChecked={i === 0} className="sr-only" />
              {t.label}
            </label>
          ))}
        </fieldset>
        <button type="submit" disabled={pending} className="btn-primary">
          {pending ? "Posting…" : "Post"}
        </button>
      </div>
      {state?.error && <p className="mt-2 text-sm text-danger">{state.error}</p>}
    </form>
  );
}
