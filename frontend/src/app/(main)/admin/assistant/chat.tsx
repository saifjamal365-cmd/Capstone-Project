"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Icon } from "@/components/icons";
import { askAssistant, deleteAssistantChat, type Person } from "./actions";

export type Turn = {
  role: "user" | "assistant";
  content: string;
  people?: Person[];
  error?: boolean;
};
export type SavedChat = { id: string; title: string; ago: string }; // "ago" is worked out on the server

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

export function AssistantChat({
  chatId,
  chats,
  initial,
}: {
  chatId: string | null;
  chats: SavedChat[];
  initial: Turn[];
}) {
  const router = useRouter();
  const [turns, setTurns] = useState<Turn[]>(initial);
  const [draft, setDraft] = useState("");
  const [pending, start] = useTransition();
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [turns, pending]);

  function send(text: string) {
    const question = text.trim();
    if (!question || pending) return;
    setTurns([...turns, { role: "user", content: question }]);
    setDraft("");
    start(async () => {
      const answer = await askAssistant(chatId, question);
      if ("error" in answer) {
        setTurns((now) => [...now, { role: "assistant", content: answer.error, error: true }]);
        return;
      }
      setTurns((now) => [...now, { role: "assistant", content: answer.reply, people: answer.people }]);
      if (!chatId)
        router.replace(`/admin/assistant?chat=${answer.chatId}`, {
          scroll: false,
        });
    });
  }

  return (
    <div className="grid gap-4 xl:grid-cols-[15rem_1fr]">
      <ChatList chats={chats} openId={chatId} busy={pending} />
      <section className="card flex min-h-[32rem] flex-col">
        <div className="flex-1 space-y-4 p-4" aria-live="polite">
          {!turns.length && (
            <div className="py-6 text-center">
              <Icon name="sparkle" size={32} className="mx-auto text-brand" />
              <p className="mt-2 font-bold text-heading">Ask anything about the HTU NEXTSTEP community</p>
              <p className="text-sm text-muted">For example:</p>
              <div className="mt-3 flex flex-wrap justify-center gap-2">
                {EXAMPLES.map((e) => (
                  <button
                    key={e}
                    type="button"
                    onClick={() => send(e)}
                    className="chip hover:border-brand hover:text-brand"
                  >
                    {e}
                  </button>
                ))}
              </div>
            </div>
          )}
          {turns.map((t, i) =>
            t.role === "user" ? (
              <div
                key={i}
                dir="auto"
                className="ml-auto w-fit max-w-[85%] rounded-lg bg-brand-fill px-3 py-2 text-sm whitespace-pre-wrap text-white"
              >
                {t.content}
              </div>
            ) : (
              <div key={i} className="max-w-[90%] space-y-2">
                <div
                  dir="auto"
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
              dir="auto"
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
        </form>
        <p className="px-3 pb-3 text-xs text-muted">
          Answers come only from HTU NEXTSTEP data, looked up by the assistant (GPT-OSS 120B). Each question is logged.
        </p>
      </section>
    </div>
  );
}

/** The admin's saved chats, newest first. */
function ChatList({ chats, openId, busy }: { chats: SavedChat[]; openId: string | null; busy: boolean }) {
  const router = useRouter();
  const [asking, setAsking] = useState<string | null>(null); // chat waiting for "delete?" to be confirmed
  const [deleting, startDelete] = useTransition();

  function remove(id: string) {
    startDelete(async () => {
      const res = await deleteAssistantChat(id);
      setAsking(null);
      if (!res.error && id === openId) router.replace("/admin/assistant", { scroll: false });
    });
  }

  return (
    <nav aria-label="Your chats" className="card flex max-h-56 flex-col p-2 xl:max-h-[36rem]">
      <Link
        href="/admin/assistant"
        aria-disabled={busy}
        className={`btn-primary mb-2 justify-center ${busy ? "pointer-events-none opacity-60" : ""}`}
      >
        <Icon name="plus" size={16} /> New chat
      </Link>
      <p className="px-2 pt-1 pb-1 text-xs font-semibold text-muted uppercase">Your chats</p>
      {!chats.length && <p className="px-2 py-3 text-sm text-muted">Your chats will appear here.</p>}
      <ul className="-mx-1 flex-1 space-y-0.5 overflow-y-auto px-1">
        {chats.map((c) => (
          <li
            key={c.id}
            className={`group flex items-center rounded-md ${c.id === openId ? "bg-surface-2" : "hover:bg-surface-2"}`}
          >
            <Link
              href={`/admin/assistant?chat=${c.id}`}
              aria-current={c.id === openId ? "page" : undefined}
              className={`min-w-0 flex-1 px-2 py-1.5 text-sm ${busy ? "pointer-events-none" : ""}`}
            >
              <span dir="auto" className={`block truncate ${c.id === openId ? "font-semibold text-heading" : ""}`}>
                {c.title}
              </span>
              <span className="text-xs text-muted">{c.ago}</span>
            </Link>
            {asking === c.id ? (
              <span className="flex shrink-0 items-center gap-1 pr-1">
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => remove(c.id)}
                  className="text-xs font-semibold text-danger hover:underline"
                >
                  Delete
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => setAsking(null)}
                  className="text-xs text-muted hover:underline"
                >
                  Keep
                </button>
              </span>
            ) : (
              <button
                type="button"
                disabled={busy || deleting}
                onClick={() => setAsking(c.id)}
                className="shrink-0 p-1.5 text-muted opacity-0 group-hover:opacity-100 hover:text-danger focus:opacity-100"
                aria-label={`Delete the chat "${c.title}"`}
                title="Delete this chat"
              >
                <Icon name="trash" size={14} />
              </button>
            )}
          </li>
        ))}
      </ul>
    </nav>
  );
}
