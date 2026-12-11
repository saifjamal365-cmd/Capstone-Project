// The browser half of the Interview Coach voice agent (the AI service half is backend/ai-service/app/coach_live.py).
//
//  microphone → Silero VAD (in the browser) finds where the member starts and stops talking
//             → each finished piece of speech goes to the AI service as a 16 kHz WAV over a WebSocket
//  AI service → the coach's reply comes back sentence by sentence: text + the coach's voice (WAV)
//             → played one after another; if the member starts talking, the voice stops at once (barge-in)
//
// If Groq's voice is not available, the service says so and the coach's text is read by the browser's own voice
// for the rest of the session (same language, same gender), so the coach never changes voice mid-sentence.

import type { Language } from "./coaches";

// Pinned versions, loaded from the CDN only when a session starts (ONNX Runtime does not bundle well).
const ORT = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/";
const VAD = "https://cdn.jsdelivr.net/npm/@ricky0123/vad-web@0.0.31/dist/";

type MicVAD = { start(): void; pause(): void; destroy(): Promise<void> | void };
declare global {
  interface Window {
    vad?: { MicVAD: { new: (options: Record<string, unknown>) => Promise<MicVAD> } };
  }
}

export type CoachState = "connecting" | "listening" | "thinking" | "speaking" | "ending";
export type Measures = { words: number; fillers: number; filler_words: Record<string, number>; seconds?: number; wpm?: number };

export type LiveEvents = {
  state: (s: CoachState) => void;
  heard: (text: string, measures: Measures | null) => void;
  coachSays: (turn: number, text: string) => void;
  voiceMode: (mode: "server" | "browser") => void;
  notice: (message: string) => void;
  report: (sessionId: string, status: string) => void;
  failed: (message: string) => void;
  /** false: no microphone (blocked or missing); the member types and the coach still speaks */
  microphone: (available: boolean) => void;
};

const scripts = new Map<string, Promise<void>>();
function loadScript(src: string): Promise<void> {
  if (!scripts.has(src)) {
    scripts.set(
      src,
      new Promise((resolve, reject) => {
        const s = document.createElement("script");
        s.src = src;
        s.async = true;
        s.onload = () => resolve();
        s.onerror = () => reject(new Error(`Could not load ${src}`));
        document.head.appendChild(s);
      }),
    );
  }
  return scripts.get(src)!;
}

/** 16-bit mono PCM WAV from the VAD's 16 kHz samples. */
export function toWav(samples: Float32Array, rate = 16000): ArrayBuffer {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const tag = (at: number, s: string) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  tag(0, "RIFF");
  v.setUint32(4, 36 + samples.length * 2, true);
  tag(8, "WAVE");
  tag(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  tag(36, "data");
  v.setUint32(40, samples.length * 2, true);
  samples.forEach((x, i) => {
    const s = Math.max(-1, Math.min(1, x));
    v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  });
  return buf;
}

const FEMALE = /female|zira|hoda|salma|zariyah|jenny|aria|samantha|susan|hazel|amira|laila|sana|fatima/i;
const MALE = /\bmale|david|mark|naayf|hamed|guy|george|james|tarik|omar|shakir/i;

function browserVoice(language: Language, gender: string): SpeechSynthesisVoice | null {
  const all = window.speechSynthesis?.getVoices() ?? [];
  const mine = all.filter((v) => v.lang.toLowerCase().startsWith(language));
  const byGender = mine.filter((v) => (gender === "female" ? FEMALE.test(v.name) : MALE.test(v.name) && !FEMALE.test(v.name)));
  return byGender[0] ?? mine[0] ?? null;
}

type Piece = { text: string; audio?: ArrayBuffer };

export class LiveSession {
  private ws: WebSocket | null = null;
  private vad: MicVAD | null = null;
  private ctx: AudioContext | null = null;
  private queue: Piece[] = [];
  private playing: AudioBufferSourceNode | SpeechSynthesisUtterance | null = null;
  private heard: string[] = []; // the coach's pieces the member has heard this turn
  private waitingForAudio: { text: string } | null = null;
  private turn = 0;
  private voice: "server" | "browser" = "server";
  private muted = false;
  private ending = false;
  private closed = false;
  private reportReady: { id: string; status: string } | null = null;
  allowInterrupt = true;

  private on: LiveEvents;

  constructor(
    private url: string,
    private language: Language,
    private gender: string,
    events: LiveEvents,
  ) {
    // After close() (leaving the page, or React's development double start) the session stays silent.
    this.on = Object.fromEntries(
      Object.entries(events).map(([k, f]) => [k, (...a: unknown[]) => !this.closed && (f as (...x: unknown[]) => void)(...a)]),
    ) as LiveEvents;
  }

  async start() {
    this.on.state("connecting");
    this.ctx = new AudioContext(); // made on the Start click, so the browser lets it play
    try {
      await this.listen();
    } catch (e) {
      this.vad = null;
      this.muted = true;
      this.on.microphone(false);
      this.on.notice(
        e instanceof DOMException && e.name === "NotAllowedError"
          ? "The microphone is blocked, so type your answers (allow it in the address bar to talk next time)."
          : "No microphone could be used, so type your answers. The coach still speaks.",
      );
    }
    if (this.closed) return void this.vad?.destroy();
    const ws = new WebSocket(this.url);
    ws.binaryType = "arraybuffer";
    ws.onmessage = (e) => (typeof e.data === "string" ? this.message(JSON.parse(e.data)) : this.audio(e.data));
    ws.onclose = () => {
      if (!this.closed && !this.reportReady) this.on.failed("The connection to the coach closed.");
    };
    this.ws = ws;
  }

  private async listen() {
    await loadScript(`${ORT}ort.wasm.min.js`);
    await loadScript(`${VAD}bundle.min.js`);
    if (!window.vad) throw new Error("The speech detector did not load.");
    this.vad = await window.vad.MicVAD.new({
      model: "v5",
      baseAssetPath: VAD,
      onnxWASMBasePath: ORT,
      positiveSpeechThreshold: 0.5,
      negativeSpeechThreshold: 0.35,
      redemptionMs: 800, // 0.8 s of silence ends a piece; if the member goes on, the service joins the pieces
      preSpeechPadMs: 300,
      minSpeechMs: 250,
      onSpeechRealStart: () => this.bargeIn(),
      onSpeechEnd: (audio: Float32Array) => this.send(toWav(audio)),
    });
  }

  /** The member typed instead of talking. */
  type(text: string) {
    if (text.trim()) this.ws?.send(JSON.stringify({ type: "text", text }));
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    if (muted) this.vad?.pause();
    else if (!this.playingInBrowser()) this.vad?.start();
  }

  end() {
    this.stopVoice();
    this.ending = true;
    this.on.state("ending");
    this.ws?.send(JSON.stringify({ type: "end" }));
  }

  close() {
    this.closed = true;
    this.stopVoice();
    void this.vad?.destroy();
    this.ws?.close();
    void this.ctx?.close();
  }

  // ----- from the service -----

  private message(m: Record<string, unknown>) {
    switch (m.type) {
      case "state":
        if (m.value === "ready") {
          if (!this.muted) this.vad?.start();
          this.ws?.send(JSON.stringify({ type: "start" }));
          this.on.state("thinking");
        } else if (m.value === "thinking" && !this.ending) this.on.state("thinking");
        else if (m.value === "listening" && !this.ending && !this.playing) this.on.state("listening");
        break;
      case "heard":
        this.on.heard(String(m.text), (m.measures as Measures | null) ?? null);
        break;
      case "say": {
        const turn = Number(m.turn);
        if (turn !== this.turn) {
          this.turn = turn;
          this.heard = [];
        }
        this.on.coachSays(turn, String(m.text));
        if (m.audio) this.waitingForAudio = { text: String(m.text) };
        else this.enqueue({ text: String(m.text) });
        break;
      }
      case "turn_end":
        if (m.ended) {
          this.ending = true;
          this.vad?.pause();
        }
        break;
      case "voice":
        this.voice = "browser";
        this.on.voiceMode("browser");
        break;
      case "error":
        this.on.notice(String(m.message));
        break;
      case "report":
        this.reportReady = { id: String(m.session_id), status: String(m.status) };
        this.on.state("ending");
        if (!this.playing) this.on.report(this.reportReady.id, this.reportReady.status);
        break;
    }
  }

  private audio(data: ArrayBuffer) {
    if (this.waitingForAudio) {
      this.enqueue({ text: this.waitingForAudio.text, audio: data });
      this.waitingForAudio = null;
    }
  }

  // ----- the coach's voice -----

  private enqueue(p: Piece) {
    this.queue.push(p);
    if (!this.playing) void this.playNext();
  }

  private playingInBrowser() {
    return this.playing instanceof SpeechSynthesisUtterance;
  }

  private async playNext() {
    const p = this.queue.shift();
    if (!p) {
      this.playing = null;
      if (this.reportReady) return this.on.report(this.reportReady.id, this.reportReady.status);
      if (this.ending) return;
      if (!this.muted) this.vad?.start(); // after the browser voice, listen again
      this.on.state("listening");
      return;
    }
    this.on.state("speaking");
    this.heard.push(p.text);
    if (p.audio && this.voice === "server" && this.ctx) {
      try {
        const buffer = await this.ctx.decodeAudioData(p.audio);
        const src = this.ctx.createBufferSource();
        src.buffer = buffer;
        src.connect(this.ctx.destination);
        src.onended = () => {
          if (this.playing === src) void this.playNext();
        };
        this.playing = src;
        src.start();
        return;
      } catch {
        /* a broken piece: read it with the browser voice instead */
      }
    }
    // Browser voice: the microphone would hear it (no echo cancelling for it), so listening pauses meanwhile.
    this.vad?.pause();
    const u = new SpeechSynthesisUtterance(p.text);
    u.lang = this.language === "ar" ? "ar-SA" : "en-US";
    u.voice = browserVoice(this.language, this.gender);
    u.rate = 1;
    u.onend = u.onerror = () => {
      if (this.playing === u) void this.playNext();
    };
    this.playing = u;
    window.speechSynthesis.speak(u);
  }

  private stopVoice() {
    this.queue = [];
    this.waitingForAudio = null;
    const p = this.playing;
    this.playing = null;
    if (p instanceof AudioBufferSourceNode) {
      p.onended = null;
      try {
        p.stop();
      } catch {
        /* already stopped */
      }
    } else if (p) window.speechSynthesis.cancel();
  }

  /** The member started talking while the coach was speaking: stop the voice and say what was heard. */
  private bargeIn() {
    if (!this.allowInterrupt || this.ending || !(this.playing instanceof AudioBufferSourceNode)) return;
    this.stopVoice();
    this.ws?.send(JSON.stringify({ type: "interrupt", heard: this.heard.join(" ") }));
    this.on.state("listening");
  }

  private send(wav: ArrayBuffer) {
    if (this.muted || this.ending || this.ws?.readyState !== WebSocket.OPEN) return;
    this.ws.send(wav);
    this.on.state("thinking");
  }
}
