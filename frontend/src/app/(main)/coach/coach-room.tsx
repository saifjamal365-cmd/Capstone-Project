"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Icon } from "@/components/icons";
import { startCoach } from "./actions";
import { COACHES, LANGUAGE_NAMES, type CoachInfo, type Language } from "./coaches";
import { LiveSession, type CoachState, type Measures } from "./live-session";

type Line = { who: "coach" | "me" | "note"; text: string; turn?: number; measures?: Measures | null };

const STATUS: Record<CoachState, (name: string) => string> = {
  connecting: () => "Connecting… allow the microphone if your browser asks.",
  listening: () => "Listening. Just talk; pause when you finish your answer.",
  thinking: (n) => `${n} is thinking…`,
  speaking: (n) => `${n} is speaking. You can talk to interrupt.`,
  ending: () => "Writing your report…",
};

export function CoachRoom({ firstName, roles }: { firstName: string; roles: string[] }) {
  const [language, setLanguage] = useState<Language>("en");
  const [coachId, setCoachId] = useState<string>("hannah");
  const [role, setRole] = useState(roles[0] ?? "");
  const [minutes, setMinutes] = useState(10);
  const [error, setError] = useState<string | null>(null);
  const [starting, startTransition] = useTransition();
  const [live, setLive] = useState<RoomProps | null>(null);

  function pickLanguage(l: Language) {
    setLanguage(l);
    setCoachId(COACHES.find((c) => c.language === l)!.id);
  }

  function start() {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("This browser cannot use the microphone. Please use Chrome or Edge.");
      return;
    }
    startTransition(async () => {
      const r = await startCoach({ coach: coachId, role, minutes });
      if ("error" in r) setError(r.error);
      else setLive({ coach: r.coach, role, minutes, url: r.liveUrl, id: r.sessionId });
    });
  }

  if (live) return <Room {...live} />;

  const coaches = COACHES.filter((c) => c.language === language);
  return (
    <section className="card space-y-5 p-5">
      <div>
        <h2 className="font-bold text-heading">1. Interview language</h2>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {(["en", "ar"] as Language[]).map((l) => (
            <button
              key={l}
              type="button"
              onClick={() => pickLanguage(l)}
              aria-pressed={language === l}
              className={`rounded-lg border p-3 text-left ${language === l ? "border-brand bg-brand-fill/5" : "border-line hover:border-brand"}`}
            >
              <span className="font-bold text-heading">{LANGUAGE_NAMES[l]}</span>
              {l === "en" && <span className="ml-2 rounded bg-brand-fill px-1.5 py-0.5 text-xs font-bold text-white">Recommended</span>}
            </button>
          ))}
        </div>
        <p className="mt-2 text-sm text-muted">
          <b>Tip: English is the better choice.</b> Most tech and engineering interviews in Jordan are in English, the
          speech recognition is more accurate in English, and the English voices sound more natural. The Arabic voice
          has a Saudi accent and is still in preview.
        </p>
      </div>

      <div>
        <h2 className="font-bold text-heading">2. Choose your coach</h2>
        <div className="mt-2 grid gap-2 sm:grid-cols-3">
          {coaches.map((c) => (
            <label
              key={c.id}
              className={`cursor-pointer rounded-lg border p-3 ${coachId === c.id ? "border-brand bg-brand-fill/5" : "border-line hover:border-brand"}`}
            >
              <input type="radio" name="coach" value={c.id} checked={coachId === c.id} onChange={() => setCoachId(c.id)} className="sr-only" />
              <span className="flex items-center gap-2">
                <span className="grid size-9 place-items-center rounded-full bg-banner font-bold text-white">{c.name[0]}</span>
                <span className="font-bold text-heading">{c.name}</span>
              </span>
              <span className="mt-1 block text-sm text-muted" dir="auto">
                {c.style}
              </span>
            </label>
          ))}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
        <label>
          <span className="font-bold text-heading">3. The job you are practising for</span>
          <input
            value={role}
            onChange={(e) => setRole(e.target.value)}
            list="coach-roles"
            maxLength={80}
            placeholder="e.g. Data Analyst"
            className="input mt-2"
          />
          <datalist id="coach-roles">
            {[...new Set([...roles, "Data Analyst", "Data Scientist", "Software Engineer", "Cybersecurity Analyst", "Network Engineer", "Electrical Engineer"])].map((r) => (
              <option key={r} value={r} />
            ))}
          </datalist>
        </label>
        <fieldset>
          <legend className="font-bold text-heading">4. Length</legend>
          <div className="mt-2 flex gap-1">
            {[5, 10, 15].map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMinutes(m)}
                aria-pressed={minutes === m}
                className={`rounded-lg border px-3 py-2 text-sm ${minutes === m ? "border-brand bg-brand-fill/5 font-bold text-heading" : "border-line"}`}
              >
                {m} min
              </button>
            ))}
          </div>
        </fieldset>
      </div>

      {error && (
        <p className="rounded-lg border border-danger p-3 text-sm text-danger" role="alert">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={start} disabled={starting || role.trim().length < 2} className="btn-primary">
          <Icon name="mic" size={16} /> {starting ? "Starting…" : `Start the interview, ${firstName}`}
        </button>
        {role.trim().length < 2 ? (
          <p className="text-sm font-semibold text-brand" role="status">
            Type the job you are practising for (step 3) to start.
          </p>
        ) : (
          <p className="text-sm text-muted">Use Chrome or Edge, a quiet room and, if you can, headphones.</p>
        )}
      </div>
    </section>
  );
}

function clock(s: number) {
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

type RoomProps = { coach: CoachInfo; role: string; minutes: number; url: string; id: string };

function Room({ coach, role, minutes, url, id }: RoomProps) {
  const router = useRouter();
  const session = useRef<LiveSession | null>(null);
  const [state, setState] = useState<CoachState>("connecting");
  const [lines, setLines] = useState<Line[]>([]);
  const [muted, setMuted] = useState(false);
  const [microphone, setMicrophone] = useState(true);
  const [interrupt, setInterrupt] = useState(true);
  const [browserVoice, setBrowserVoice] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [seconds, setSeconds] = useState(0);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const s = new LiveSession(url, coach.language, coach.gender, {
      state: setState,
      heard: (text, measures) => setLines((l) => [...l, { who: "me", text, measures }]),
      coachSays: (turn, text) =>
        setLines((l) => {
          const last = l.at(-1);
          return last?.who === "coach" && last.turn === turn
            ? [...l.slice(0, -1), { ...last, text: `${last.text} ${text}` }]
            : [...l, { who: "coach", text, turn }];
        }),
      voiceMode: () => setBrowserVoice(true),
      notice: (text) => setLines((l) => [...l, { who: "note", text }]),
      report: (sessionId) => router.push(`/coach/${sessionId}`),
      failed: setFailed,
      microphone: (ok) => {
        setMicrophone(ok);
        if (!ok) setMuted(true);
      },
    });
    session.current = s;
    s.start().catch(() => setFailed("The coach could not start. Check your internet connection and try again."));
    const timer = setInterval(() => setSeconds((x) => x + 1), 1000);
    return () => {
      clearInterval(timer);
      s.close();
    };
  }, [url, coach.language, coach.gender, router]);

  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [lines]);

  if (failed)
    return (
      <section className="card space-y-3 p-5" role="alert">
        <p className="font-bold text-danger">{failed}</p>
        <div className="flex gap-2">
          <button type="button" className="btn-primary" onClick={() => location.reload()}>
            Try again
          </button>
          <button type="button" className="btn-ghost" onClick={() => router.push(`/coach/${id}`)}>
            See what was saved
          </button>
        </div>
      </section>
    );

  const ring =
    state === "speaking" ? "ring-brand animate-pulse" : state === "listening" ? "ring-success" : state === "thinking" ? "ring-line animate-pulse" : "ring-line";
  return (
    <section className="card flex min-h-[34rem] flex-col">
      <div className="flex items-center gap-4 border-b border-line p-4">
        <span className={`grid size-16 shrink-0 place-items-center rounded-full bg-banner text-2xl font-bold text-white ring-4 ${ring}`}>
          {coach.name[0]}
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-bold text-heading">
            {coach.name} · {role}
          </p>
          <p className="text-sm text-muted" role="status" aria-live="polite">
            {muted && state === "listening"
              ? microphone
                ? "Your microphone is off. Turn it on or type your answer."
                : "Type your answer below."
              : STATUS[state](coach.name)}
          </p>
          {browserVoice && <p className="text-xs text-muted">Using your browser&apos;s voice for the rest of this interview.</p>}
        </div>
        <span className={`font-mono text-sm ${seconds > minutes * 60 ? "text-danger" : "text-muted"}`}>
          {clock(seconds)} / {minutes}:00
        </span>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto p-4" style={{ maxHeight: "28rem" }}>
        {lines.map((l, i) =>
          l.who === "note" ? (
            <p key={i} className="text-center text-xs text-muted">
              {l.text}
            </p>
          ) : (
            <div key={i} className={l.who === "me" ? "ml-auto w-fit max-w-[85%]" : "w-fit max-w-[85%]"}>
              <p
                dir="auto"
                className={`rounded-lg px-3 py-2 text-sm whitespace-pre-wrap ${l.who === "me" ? "bg-brand-fill text-white" : "border border-line bg-surface-2"}`}
              >
                {l.text}
              </p>
              {l.measures?.wpm && (
                <p className="mt-0.5 text-right text-xs text-muted">
                  {l.measures.wpm} words/min{l.measures.fillers ? ` · ${l.measures.fillers} filler word${l.measures.fillers > 1 ? "s" : ""}` : ""}
                </p>
              )}
            </div>
          ),
        )}
        <div ref={end} />
      </div>

      <div className="space-y-2 border-t border-line p-3">
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            session.current?.type(draft);
            setDraft("");
          }}
        >
          <button
            type="button"
            disabled={!microphone}
            onClick={() => {
              session.current?.setMuted(!muted);
              setMuted(!muted);
            }}
            className={muted ? "btn-ghost text-danger" : "btn-ghost"}
            aria-pressed={muted}
            title={muted ? "Turn the microphone on" : "Turn the microphone off"}
          >
            <Icon name={muted ? "micOff" : "mic"} size={18} />
            <span className="sr-only">{muted ? "Microphone off" : "Microphone on"}</span>
          </button>
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            dir="auto"
            maxLength={3000}
            placeholder="Or type your answer here"
            className="input flex-1"
            disabled={state === "ending"}
          />
          <button type="submit" className="btn-ghost" disabled={!draft.trim() || state === "ending"} aria-label="Send">
            <Icon name="send" size={16} />
          </button>
          <button type="button" className="btn-primary" disabled={state === "ending" || state === "connecting"} onClick={() => session.current?.end()}>
            End
          </button>
        </form>
        <label className="flex items-center gap-2 text-xs text-muted">
          <input
            type="checkbox"
            checked={interrupt}
            onChange={(e) => {
              setInterrupt(e.target.checked);
              if (session.current) session.current.allowInterrupt = e.target.checked;
            }}
          />
          Let me interrupt the coach by talking (turn off if the coach stops by itself: then use headphones)
        </label>
      </div>
    </section>
  );
}
