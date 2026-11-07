"use client";

import { useActionState, useEffect, useRef } from "react";
import { Icon } from "@/components/icons";
import { sendMessage, type SendState } from "../actions";

export function ChatComposer({ conversationId, draft }: { conversationId: string; draft: string }) {
  const [state, action, pending] = useActionState<SendState, FormData>(sendMessage.bind(null, conversationId), undefined);
  const formRef = useRef<HTMLFormElement>(null);
  const boxRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (state?.ok) {
      formRef.current?.reset();
      if (boxRef.current) boxRef.current.value = "";
      boxRef.current?.focus();
    }
  }, [state?.ok]);

  return (
    <form ref={formRef} action={action} className="border-t border-line p-3">
      {state?.error && <p className="mb-2 text-sm text-danger">{state.error}</p>}
      <div className="flex items-end gap-2">
        <label className="flex-1">
          <span className="sr-only">Write a message</span>
          <textarea
            ref={boxRef}
            name="body"
            rows={draft ? 4 : 2}
            maxLength={4000}
            defaultValue={draft}
            required
            placeholder="Write a message…"
            className="input resize-none"
            onKeyDown={(e) => {
              // Enter sends, Shift+Enter makes a new line
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                formRef.current?.requestSubmit();
              }
            }}
          />
        </label>
        <button type="submit" disabled={pending} className="btn-primary" aria-label="Send">
          <Icon name="send" size={18} /> <span className="hidden sm:inline">{pending ? "Sending…" : "Send"}</span>
        </button>
      </div>
      <p className="mt-1 text-xs text-muted">Enter to send · Shift+Enter for a new line</p>
    </form>
  );
}
