"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { Icon } from "@/components/icons";
import { askAssistant, type AssistantStep, type ChatTurn } from "./actions";

type Turn = ChatTurn & { steps?: AssistantStep[]; people?: { id: string; name: string }[]; error?: boolean };

const EXAMPLES = [
  "Where is Demo Graduate now?",
  "How many 2024 graduates have a job, and in which fields?",
  "Which companies employ our Cyber Security graduates right now?",
  "How long after graduating do our graduates get their first job?",
  "How many interns were later hired by the company they interned at?",
  "Which questions have no answer yet?",
  "Who are the most active mentors, and in which majors?",
  "How many new members joined each month?",
];

// What each tool did, in plain words, shown under the answer so the admin can see where it came from.
const STEP_LABEL: Record<string, string> = {
  find_person: "Searched names",
  get_person: "Opened profile",
  search_people: "Listed people",
  count_people: "Counted people",
  top_skills: "Checked skills",
  overview: "Looked at the overview",
  describe_data: "Checked what data exists",
  query_data: "Queried the data",
};

function stepText(s: AssistantStep) {
  if (s.tool === "query_data") return `${STEP_LABEL.query_data}: ${String(s.args.purpose ?? "")} → ${s.result}`;
  const shown = Object.entries(s.args)
    .filter(([k]) => k !== "person_id" && k !== "limit")
    .map(([k, v]) => (k === "name" ? `"${v}"` : `${k.replace(/_/g, " ")}: ${v}`))
    .join(", ");
  return `${STEP_LABEL[s.tool] ?? s.tool}${shown ? ` (${shown})` : ""} → ${s.result}`;
}

export function AssistantChat() {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const [pending, start] = useTransition();
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [turns, pending]);

  function send(text: string) {
    const question = text.trim();
    if (!question || pending) return;
    const history: Turn[] = [...turns.filter((t) => !t.error), { role: "user", content: question }];
    setTurns([...turns, { role: "user", content: question }]);
    setDraft("");
    start(async () => {
      const answer = await askAssistant(history.map(({ role, content }) => ({ role, content })));
      setTurns((now) => [
        ...now,
        "error" in answer
          ? { role: "assistant", content: answer.error, error: true }
          : { role: "assistant", content: answer.reply.replace(/\*\*/g, ""), steps: answer.steps, people: answer.people },
      ]);
    });
  }

  return (
    <section className="card flex min-h-[32rem] flex-col">
      <div className="flex-1 space-y-4 p-4" aria-live="polite">
        {!turns.length && (
          <div className="py-6 text-center">
            <Icon name="sparkle" size={32} className="mx-auto text-brand" />
            <p className="mt-2 font-bold text-heading">Ask anything about the HTU NEXTSTEP community</p>
            <p className="text-sm text-muted">For example:</p>
            <div className="mt-3 flex flex-wrap justify-center gap-2">
              {EXAMPLES.map((e) => (
                <button key={e} type="button" onClick={() => send(e)} className="chip hover:border-brand hover:text-brand">
                  {e}
                </button>
              ))}
            </div>
          </div>
        )}
        {turns.map((t, i) =>
          t.role === "user" ? (
            <div key={i} className="ml-auto w-fit max-w-[85%] rounded-lg bg-brand-fill px-3 py-2 text-sm whitespace-pre-wrap text-white">
              {t.content}
            </div>
          ) : (
            <div key={i} className="max-w-[90%] space-y-2">
              <div
                className={`rounded-lg border px-3 py-2 text-sm whitespace-pre-wrap ${
                  t.error ? "border-danger text-danger" : "border-line bg-surface-2"
                }`}
              >
                {t.content}
              </div>
              {!!t.people?.length && (
                <div className="flex flex-wrap gap-1.5">
                  {t.people.map((p) => (
                    <Link key={p.id} href={`/profile/${p.id}`} className="chip hover:border-brand hover:text-brand">
                      <Icon name="user" size={12} /> {p.name}
                    </Link>
                  ))}
                </div>
              )}
              {!!t.steps?.length && (
                <details className="text-xs text-muted">
                  <summary className="cursor-pointer select-none">
                    How I found this ({t.steps.length} {t.steps.length === 1 ? "step" : "steps"})
                  </summary>
                  <ol className="mt-1 list-decimal space-y-0.5 pl-5">
                    {t.steps.map((s, j) => (
                      <li key={j}>
                        {stepText(s)}
                        {typeof s.args.sql === "string" && (
                          <pre className="mt-0.5 overflow-x-auto rounded bg-surface-2 p-2 font-mono text-[11px] whitespace-pre-wrap">
                            {s.args.sql}
                          </pre>
                        )}
                      </li>
                    ))}
                  </ol>
                </details>
              )}
            </div>
          ),
        )}
        {pending && (
          <p className="flex items-center gap-2 text-sm text-muted" role="status">
            <Icon name="sparkle" size={16} className="animate-pulse text-brand" /> Looking it up…
          </p>
        )}
        <div ref={end} />
      </div>
      <form
        className="flex items-end gap-2 border-t border-line p-3"
        onSubmit={(e) => {
          e.preventDefault();
          send(draft);
        }}
      >
        <label className="flex-1">
          <span className="sr-only">Your question</span>
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send(draft);
              }
            }}
            rows={2}
            maxLength={2000}
            placeholder="e.g. Where is Abdullah now?"
            className="input resize-none"
          />
        </label>
        <button type="submit" disabled={pending || !draft.trim()} className="btn-primary" aria-label="Send">
          <Icon name="send" size={16} />
        </button>
        {!!turns.length && (
          <button type="button" disabled={pending} onClick={() => setTurns([])} className="btn-ghost" title="Start a new chat">
            New chat
          </button>
        )}
      </form>
      <p className="px-3 pb-3 text-xs text-muted">
        Answers come only from HTU NEXTSTEP data, looked up by the assistant (GPT-OSS 120B). Each question is logged.
      </p>
    </section>
  );
}
