"use client";

import { useActionState, useState } from "react";
import { editContent, type EditKind, type EditState } from "@/actions/edit";
import { Icon } from "@/components/icons";

const LIMIT: Record<EditKind, number> = { post: 3000, comment: 1000, question: 4000, answer: 4000 };
const NAME: Record<EditKind, string> = { post: "post", comment: "comment", question: "question", answer: "answer" };

/**
 * Shows a piece of text; for its author, a small pencil turns it into a form to fix it in place.
 * Questions also have a title, shown as the page heading.
 */
export function EditableText({
  kind,
  id,
  body,
  title,
  canEdit,
  className = "",
  titleClassName = "",
}: {
  kind: EditKind;
  id: string;
  body: string | null;
  title?: string;
  canEdit: boolean;
  className?: string;
  titleClassName?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [state, action, pending] = useActionState<EditState, FormData>(async (prev, form) => {
    const result = await editContent(kind, id, prev, form);
    if (result?.done) setEditing(false);
    return result;
  }, undefined);

  if (editing) {
    return (
      <form action={action} className="space-y-2">
        {title !== undefined && (
          <label className="block">
            <span className="label">Question</span>
            <input name="title" defaultValue={title} required maxLength={200} className="input" autoFocus />
          </label>
        )}
        <label className="block">
          <span className={title !== undefined ? "label" : "sr-only"}>
            {title !== undefined ? "Details (optional)" : `Edit ${NAME[kind]}`}
          </span>
          <textarea
            name="body"
            defaultValue={body ?? ""}
            required={kind !== "question"}
            maxLength={LIMIT[kind]}
            rows={kind === "comment" ? 3 : 5}
            autoFocus={title === undefined}
            className="input resize-y"
          />
        </label>
        {state?.error && <p className="text-sm text-danger">{state.error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={() => setEditing(false)} className="btn-ghost px-3 py-1 text-sm">
            Cancel
          </button>
          <button type="submit" disabled={pending} className="btn-primary px-3 py-1 text-sm">
            {pending ? "Saving…" : "Save"}
          </button>
        </div>
      </form>
    );
  }

  return (
    <div className={`group relative ${canEdit ? "pr-8" : ""}`}>
      {title !== undefined && <h1 className={titleClassName}>{title}</h1>}
      {body && <p className={`whitespace-pre-line ${className}`}>{body}</p>}
      {canEdit && (
        <button
          type="button"
          onClick={() => setEditing(true)}
          aria-label={`Edit your ${NAME[kind]}`}
          title={`Edit your ${NAME[kind]}`}
          className="absolute top-0 right-0 grid size-7 place-items-center rounded-full text-muted group-hover:opacity-100 hover:bg-surface-2 hover:text-brand focus:opacity-100 [@media(hover:hover)]:opacity-0"
        >
          <Icon name="edit" size={15} />
        </button>
      )}
    </div>
  );
}

/** "Edited" mark for the time line. */
export function EditedMark({ at }: { at?: string | null }) {
  return at ? <span title="This was edited after posting"> · Edited</span> : null;
}
