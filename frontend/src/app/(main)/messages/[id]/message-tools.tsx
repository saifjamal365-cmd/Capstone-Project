"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Icon } from "@/components/icons";
import { ReportForm } from "@/components/report-button";
import { REACTION_LABEL, REACTIONS } from "@/lib/constants";
import { deleteMessage, editMessage, toggleReaction } from "../actions";

type Mode = "closed" | "menu" | "edit" | "delete" | "report";

/**
 * The small menu beside a message (LinkedIn style): react, and for your own message edit or delete it.
 * Edit and delete are offered only during the first hour; the database enforces the same rule.
 */
export function MessageTools({
  messageId,
  body,
  mine,
  canChange,
  myReaction,
}: {
  messageId: string;
  body: string;
  mine: boolean;
  canChange: boolean;
  myReaction: string | null;
}) {
  const [mode, setMode] = useState<Mode>("closed");
  const [pending, start] = useTransition();
  const box = useRef<HTMLDivElement>(null);

  // Close on outside click or Escape.
  useEffect(() => {
    if (mode === "closed") return;
    const onDown = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setMode("closed");
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMode("closed");
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [mode]);

  const run = (fn: () => Promise<void>) =>
    start(async () => {
      await fn();
      setMode("closed");
    });

  return (
    <div
      ref={box}
      // Not "relative": the menu is placed against the whole message row, so it never runs off the chat.
      className={`shrink-0 self-center ${
        mode === "closed" ? "[@media(hover:hover)]:opacity-0 group-hover:opacity-100 focus-within:opacity-100" : ""
      }`}
    >
      <button
        type="button"
        onClick={() => setMode(mode === "closed" ? "menu" : "closed")}
        aria-expanded={mode !== "closed"}
        aria-label="Message options"
        title="React, edit or delete"
        className="flex size-7 items-center justify-center rounded-full text-muted hover:bg-surface hover:text-heading"
      >
        <Icon name="dots" size={18} strokeWidth={3} />
      </button>

      {mode !== "closed" && (
        <div
          role="dialog"
          aria-label="Message options"
          className={`card absolute bottom-full z-20 mb-1 p-2 shadow-lg ${mine ? "right-0" : "left-0"} ${
            mode === "edit" || mode === "report" ? "w-72 max-w-full" : "w-auto max-w-full"
          }`}
        >
          {mode === "menu" && (
            <>
              <div className="flex gap-0.5" role="group" aria-label="React">
                {REACTIONS.map((e) => (
                  <button
                    key={e}
                    type="button"
                    disabled={pending}
                    onClick={() => run(() => toggleReaction(messageId, e))}
                    title={REACTION_LABEL[e]}
                    aria-label={REACTION_LABEL[e]}
                    aria-pressed={myReaction === e}
                    className={`flex size-9 items-center justify-center rounded-full text-xl transition-transform hover:scale-125 hover:bg-surface-2 ${
                      myReaction === e ? "bg-brand-soft" : ""
                    }`}
                  >
                    {e}
                  </button>
                ))}
              </div>
              {!mine && (
                <div className="mt-1 border-t border-line pt-1 text-sm">
                  <button type="button" onClick={() => setMode("report")} className="btn-ghost w-full justify-start px-2 py-1">
                    <Icon name="flag" size={15} /> Report this message
                  </button>
                </div>
              )}
              {mine && canChange && (
                <div className="mt-1 flex border-t border-line pt-1 text-sm">
                  <button type="button" onClick={() => setMode("edit")} className="btn-ghost flex-1 justify-start px-2 py-1">
                    <Icon name="edit" size={15} /> Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode("delete")}
                    className="btn-ghost flex-1 justify-start px-2 py-1 text-danger"
                  >
                    <Icon name="trash" size={15} /> Delete
                  </button>
                </div>
              )}
            </>
          )}

          {mode === "edit" && (
            <form
              action={(form) => run(() => editMessage(messageId, form))}
              className="space-y-2"
            >
              <label className="block text-xs font-semibold text-muted">
                Edit message
                <textarea
                  name="body"
                  defaultValue={body}
                  required
                  maxLength={4000}
                  rows={3}
                  autoFocus
                  className="input mt-1 resize-y text-sm font-normal text-ink"
                />
              </label>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setMode("closed")} className="btn-ghost px-3 py-1 text-sm">
                  Cancel
                </button>
                <button type="submit" disabled={pending} className="btn-primary px-3 py-1 text-sm">
                  {pending ? "Saving…" : "Save"}
                </button>
              </div>
            </form>
          )}

          {mode === "report" && (
            <div className="p-1">
              <ReportForm type="message" id={messageId} onCancel={() => setMode("closed")} />
            </div>
          )}

          {mode === "delete" && (
            <div className="w-60 max-w-full space-y-2 text-sm">
              <p className="font-bold text-heading">Delete this message?</p>
              <p className="text-muted">It will be removed for both of you. This cannot be undone.</p>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setMode("closed")} className="btn-ghost px-3 py-1">
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => run(() => deleteMessage(messageId))}
                  className="btn-primary px-3 py-1"
                >
                  {pending ? "Deleting…" : "Delete"}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
