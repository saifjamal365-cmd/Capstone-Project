"""One live Interview Coach conversation over a WebSocket (the browser <-> the AI service).

The browser listens with a voice activity detector (Silero VAD). When the member stops talking it sends that piece
of speech as a WAV file (binary message). JSON messages carry the rest:

  browser -> service   {"type": "start"}                     the member is ready: the coach greets and asks
                       <binary WAV>                          the member said something
                       {"type": "text", "text": "..."}       the member typed instead of talking
                       {"type": "interrupt", "heard": "..."} the member talked over the coach: stop, keep what was heard
                       {"type": "end"}                       the member ends the interview: make the report
  service -> browser   {"type": "state", "value": "listening" | "thinking" | "speaking"}
                       {"type": "heard", "text": "...", "measures": {...}}   what the member said (transcript)
                       {"type": "say", "turn": n, "index": i, "text": "...", "audio": true|false}
                       <binary WAV> right after a "say" with audio true  (false: the browser speaks it itself)
                       {"type": "turn_end", "turn": n, "ended": bool}
                       {"type": "voice", "mode": "browser"}  Groq's voice stopped working: use the browser's voice
                       {"type": "report", "session_id": "..."}  the report is saved; the page shows it
                       {"type": "error", "message": "..."}

Turn taking: if the member starts talking again while the coach is still thinking (a pause in the middle of an
answer), the coach drops its reply and waits for the whole answer. If the member talks while the coach speaks,
the browser stops the voice at once and sends "interrupt"; the coach then knows which part was heard.
"""
from __future__ import annotations

import asyncio
import logging
from collections.abc import Awaitable, Callable
from typing import Any

from . import coach
from .voice import VoiceUnavailable, speech_chunks, wav_seconds

log = logging.getLogger("uvicorn.error")

MAX_AUDIO_BYTES = 3_000_000    # about 90 seconds of 16 kHz speech
MAX_TEXT = 3000
JOINED = {"en": "[The candidate has joined and is ready.]", "ar": "[انضم المرشح وهو جاهز.]"}
NOT_HEARD = "[could not hear]"
# What Whisper "hears" in silence or noise; such pieces are ignored.
NOISE = {"", "you", "thank you", "thank you.", "thanks for watching!", "thanks for watching.", "bye.", ".",
         "شكرا", "شكرا.", "شكراً", "اشتركوا في القناة", "ترجمة نانسي قنقر", "شكرا للمشاهدة"}
BUSY = {"en": "Sorry, I need a moment. Please say that again in a minute.",
        "ar": "عذرًا، أحتاج لحظة. من فضلك أعد ما قلته بعد دقيقة."}


class LiveCoach:
    def __init__(self, s: coach.Session, send_json: Callable[[dict], Awaitable[None]],
                 send_bytes: Callable[[bytes], Awaitable[None]], create: coach.Create, voice: Any | None,
                 save: Callable[[coach.Session, str], Awaitable[None]], *, model: str = coach.MODEL) -> None:
        self.s, self._send_json, self._send_bytes = s, send_json, send_bytes
        self.create, self.voice, self.save, self.model = create, voice, save, model
        self.voice_mode = "server" if voice else "browser"
        self.pending: list[str] = []          # what the member said that the coach has not answered yet
        self.task: asyncio.Task | None = None  # the coach's current reply
        self.speaking = False
        self.turns = 0
        self.background: set[asyncio.Task] = set()
        self.stt_lock = asyncio.Lock()
        self.finished = False
        self.gone = False                     # the browser disconnected
        self.listening: set[asyncio.Task] = set()

    async def send_json(self, data: dict) -> None:
        if not self.gone:
            try:
                await self._send_json(data)
            except Exception:   # the connection closed while the coach was talking
                self.gone = True

    async def send_bytes(self, data: bytes) -> None:
        if not self.gone:
            try:
                await self._send_bytes(data)
            except Exception:
                self.gone = True

    def hear(self, wav: bytes) -> None:
        """A piece of speech arrived: handle it without blocking the next message (e.g. an interrupt)."""
        task = asyncio.create_task(self.on_audio(wav))
        self.listening.add(task)
        task.add_done_callback(self.listening.discard)

    # ----- messages from the browser -----

    async def on_start(self) -> None:
        if self.turns == 0 and not self.task:
            self._reply(JOINED[self.s.language])

    async def on_audio(self, wav: bytes) -> None:
        if self.finished:
            return
        if len(wav) > MAX_AUDIO_BYTES:
            await self.send_json({"type": "error", "message": "That answer was too long to send. Please answer in "
                                                              "shorter parts."})
            return
        self._drop_unspoken_reply()     # the member is still talking: wait for the whole answer
        seconds = wav_seconds(wav)
        async with self.stt_lock:        # keeps pieces of one answer in order
            try:
                text = await self.voice.transcribe(wav, self.s.language) if self.voice else ""
            except Exception as e:
                log.warning("Coach transcription failed: %s", e)
                text = NOT_HEARD
        if self.finished:
            return
        if text.strip().lower() in NOISE or seconds < 0.5:
            if not self.pending and not self.task:
                await self.send_json({"type": "state", "value": "listening"})
            return
        measures = coach.speaking_measures(text, seconds, self.s.language) if text != NOT_HEARD else None
        if measures:
            self.s.speech.append(measures)
        await self.send_json({"type": "heard", "text": text, "measures": measures})
        self._drop_unspoken_reply()
        self._reply(text)

    async def on_text(self, text: str) -> None:
        text = (text or "").strip()[:MAX_TEXT]
        if text and not self.finished:
            self._drop_unspoken_reply()
            await self.send_json({"type": "heard", "text": text, "measures": None})
            self._reply(text)

    async def on_interrupt(self, heard: str) -> None:
        if self.task and not self.task.done():
            self.task.cancel()
        if self.speaking or (self.s.messages and self.s.messages[-1]["role"] == "assistant"):
            coach.interrupted(self.s, str(heard or "")[:2000])
        self.speaking = False
        await self.send_json({"type": "state", "value": "listening"})

    async def on_end(self) -> None:
        if self.task and not self.task.done():
            self.task.cancel()
        await self.finish()

    async def close(self) -> None:
        """The browser left. Saves what there is (with a report if at least one answer was scored)."""
        self.gone = True
        for t in [*self.listening, *([self.task] if self.task else [])]:
            if not t.done():
                t.cancel()
        if not self.finished:
            await self.finish(send=False)

    # ----- the coach's reply -----

    def _drop_unspoken_reply(self) -> None:
        if self.task and not self.task.done() and not self.speaking:
            self.task.cancel()

    def _reply(self, text: str) -> None:
        self.pending.append(text)
        self.task = asyncio.create_task(self._respond())

    async def _respond(self) -> None:
        await self.send_json({"type": "state", "value": "thinking"})
        taken = len(self.pending)
        said = " ".join(self.pending)
        question = self.s.last_question()
        try:
            turn = await coach.interviewer_turn(self.s, said, self.create, model=self.model)
        except asyncio.CancelledError:
            raise
        except Exception as e:   # rate limit or the model is down: say so, keep the answer for the next try
            log.warning("Coach turn failed: %s", e)
            await self.send_json({"type": "error", "message": BUSY[self.s.language]})
            await self.send_json({"type": "state", "value": "listening"})
            return
        del self.pending[:taken]
        self.turns += 1
        if said not in JOINED.values():
            self.s.transcript.append({"who": "candidate", "text": said})
            if said != NOT_HEARD and question:
                self._background(coach.evaluate(self.s, question, said, self.create, model=self.model))
        self.s.transcript.append({"who": "coach", "text": turn.text})
        if self.turns >= coach.MAX_ANSWER_TURNS or self.s.minute() > self.s.minutes + 3:
            self.s.ended = True
        await self._speak(turn.text)
        if self.s.ended:
            await self.finish()

    async def _speak(self, text: str) -> None:
        self.speaking = True
        await self.send_json({"type": "state", "value": "speaking"})
        chunks = speech_chunks(text)
        jobs: list[asyncio.Task] = []
        if self.voice_mode == "server":   # all pieces are made at once; each is sent as soon as it is ready
            jobs = [asyncio.create_task(self.voice.speak(c, self.s.language, self.s.coach.voice)) for c in chunks]
        try:
            for i, chunk in enumerate(chunks):
                audio = None
                if self.voice_mode == "server":
                    try:
                        audio = await jobs[i]
                    except VoiceUnavailable as e:
                        log.warning("Coach voice unavailable, switching to the browser voice: %s", e)
                        self.voice_mode = "browser"
                        await self.send_json({"type": "voice", "mode": "browser"})
                await self.send_json({"type": "say", "turn": self.turns, "index": i, "text": chunk,
                                      "audio": audio is not None})
                if audio is not None:
                    await self.send_bytes(audio)
            await self.send_json({"type": "turn_end", "turn": self.turns, "ended": self.s.ended})
        finally:
            for j in jobs:
                j.cancel()
            self.speaking = False

    def _background(self, job: Awaitable) -> None:
        task = asyncio.ensure_future(job)
        self.background.add(task)
        task.add_done_callback(self.background.discard)

    # ----- the end -----

    async def finish(self, send: bool = True) -> None:
        if self.finished:
            return
        self.finished = True
        self.s.ended = True
        if self.background:   # the last answers' notes
            await asyncio.wait(self.background, timeout=20)
        status = "finished" if self.s.notes else "abandoned"
        if self.s.notes:
            await coach.final_report(self.s, self.create, model=self.model)
        await self.save(self.s, status)
        if send:
            await self.send_json({"type": "report", "session_id": self.s.id, "status": status})
