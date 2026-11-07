"use client";

import { useActionState, useEffect, useRef } from "react";
import { POST_TYPE_LABEL, POST_TYPES_BY_STAGE } from "@/lib/constants";
import type { Stage } from "@/lib/types";
import { createPost, type PostState } from "./actions";

const PLACEHOLDER: Record<Stage, string> = {
  student: "Share an achievement, or ask for teammates for a project or competition…",
  intern: "Share an application tip for students, or an update from your internship…",
  graduate: "Share how you got your job, or an application tip for students and interns…",
};

/** The post types offered depend on the person's stage (students, interns and graduates each have their own). */
export function Composer({ avatar, stage }: { avatar: React.ReactNode; stage: Stage }) {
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
          <textarea name="body" rows={2} maxLength={3000} placeholder={PLACEHOLDER[stage]} className="input min-h-12 resize-y text-base" />
        </label>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 pl-15">
        <fieldset className="flex flex-wrap gap-1.5">
          <legend className="sr-only">Post type</legend>
          {POST_TYPES_BY_STAGE[stage].map((t, i) => (
            <label key={t} className="chip cursor-pointer has-checked:border-brand has-checked:bg-brand-soft has-checked:text-brand">
              <input type="radio" name="type" value={t} defaultChecked={i === 0} className="sr-only" />
              {POST_TYPE_LABEL[t]}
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
