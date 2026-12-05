"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";
import type { SimilarQuestion } from "@/lib/qa";
import { askQuestion, similarToDraft, type AskState } from "./actions";

const WAIT_MS = 700; // ask for similar questions only after the member stops typing

export function AskForm() {
  const [state, action, pending] = useActionState<AskState, FormData>(askQuestion, undefined);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [similar, setSimilar] = useState<{ for: string; items: SimilarQuestion[] } | null>(null);
  const latest = useRef(0);

  useEffect(() => {
    const draft = title.trim();
    if (draft.length < 10) return;
    const id = ++latest.current;
    const timer = setTimeout(async () => {
      const items = await similarToDraft(draft, body).catch(() => null);
      if (id === latest.current) setSimilar(items ? { for: draft, items } : null);
    }, WAIT_MS);
    return () => clearTimeout(timer);
  }, [title, body]);

  const shown = title.trim().length >= 10 && similar?.items.length ? similar.items : [];

  return (
    <form action={action} className="space-y-3">
      <label className="block">
        <span className="label">Your question</span>
        <input
          name="title"
          required
          minLength={10}
          maxLength={200}
          className="input"
          placeholder="e.g. How did you get your first data internship?"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      {shown.length > 0 && (
        <section className="rounded-lg border border-brand/40 bg-surface-2 p-3" aria-live="polite">
          <h3 className="text-sm font-bold text-heading">Similar questions already asked</h3>
          <p className="mb-2 text-xs text-muted">Your answer may already be here. They open in a new tab, so your question stays.</p>
          <ul className="space-y-1.5">
            {shown.map((q) => (
              <li key={q.id} className="text-sm">
                <Link href={`/questions/${q.id}`} target="_blank" rel="noopener" className="font-semibold hover:text-brand hover:underline">
                  {q.title}
                </Link>
                <span className={`ml-1 text-xs ${q.accepted ? "text-accent" : "text-muted"}`}>
                  · {q.answers} {q.answers === 1 ? "answer" : "answers"}
                  {q.accepted && " ✓"}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <label className="block">
        <span className="label">Details (optional)</span>
        <textarea
          name="body"
          rows={3}
          maxLength={4000}
          className="input"
          placeholder="Add context so people can give a better answer."
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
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
