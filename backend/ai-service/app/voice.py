"""Voice for the Interview Coach: speech to text (Whisper on Groq) and text to speech (Orpheus on Groq).

The coach is a "cascaded" voice agent: the browser detects when the member stops talking (Silero VAD), sends that
piece of speech as a WAV file, Whisper turns it into text, the coach agent (app/coach.py) answers in text, and the
answer is spoken sentence by sentence, so the first sentence plays while the next one is still being made.
"""
from __future__ import annotations

import io
import re
import struct

STT_MODEL = "whisper-large-v3-turbo"
TTS_MODELS = {"en": "canopylabs/orpheus-v1-english", "ar": "canopylabs/orpheus-arabic-saudi"}
TTS_MAX_CHARS = 200            # Orpheus reads at most 200 characters per request

# A prompt full of filler words makes Whisper write what was said ("um", "يعني") instead of a cleaned-up version,
# so the coach can count filler words.
STT_PROMPTS = {
    "en": "Umm, so, uh, I think, like, my main project was, hmm, a dashboard for the team.",
    "ar": "امم، يعني، أنا اشتغلت، اه، على مشروع، يعني، تحليل بيانات للفريق.",
}


class VoiceUnavailable(Exception):
    """Groq could not make speech (no key, the model's terms not accepted, daily limit reached...)."""


def wav_seconds(wav: bytes) -> float:
    """Length of a PCM WAV file in seconds (0 if it is not one)."""
    try:
        if wav[:4] != b"RIFF" or wav[8:12] != b"WAVE":
            return 0.0
        i, byte_rate, data = 12, 0, 0
        while i + 8 <= len(wav):
            chunk, size = wav[i:i + 4], struct.unpack("<I", wav[i + 4:i + 8])[0]
            if chunk == b"fmt ":
                byte_rate = struct.unpack("<I", wav[i + 16:i + 20])[0]
            elif chunk == b"data":
                data = min(size, len(wav) - i - 8)
                break
            i += 8 + size + (size % 2)
        return data / byte_rate if byte_rate else 0.0
    except struct.error:
        return 0.0


# A sentence ends after . ! ? ؟ … and a space, or right after ! ? ؟ when the model forgot the space ("BI?Could").
_SENTENCE_END = re.compile(r"(?<=[.!?؟…])(?<!e\.g\.)(?<!i\.e\.)(?<!Mr\.)(?<!Ms\.)(?<!Dr\.)\s+|(?<=[!?؟])(?=\w)|\n+")
_SOFT_BREAK = re.compile(r"(?<=[,،;:])\s+")


def _hard_split(text: str, limit: int) -> list[str]:
    """Cuts a too-long sentence at commas, then at spaces, so every piece fits in one speech request."""
    pieces, out = _SOFT_BREAK.split(text), []
    for p in pieces:
        while len(p) > limit:
            cut = p.rfind(" ", 0, limit)
            cut = cut if cut > limit // 2 else limit
            out.append(p[:cut].strip())
            p = p[cut:].strip()
        out.append(p)
    return _pack([x for x in out if x], limit)


def _pack(parts: list[str], limit: int) -> list[str]:
    """Joins short parts while they fit, so one answer needs as few speech requests as possible."""
    out: list[str] = []
    for p in parts:
        if out and len(out[-1]) + 1 + len(p) <= limit:
            out[-1] = f"{out[-1]} {p}"
        else:
            out.append(p)
    return out


def speech_chunks(text: str, limit: int = TTS_MAX_CHARS) -> list[str]:
    """Splits an answer into pieces of whole sentences, each at most `limit` characters. The first sentence is
    its own piece (short, so the coach starts talking sooner); the rest are packed into as few pieces as fit."""
    parts: list[str] = []
    for s in _SENTENCE_END.split(text.strip()):
        s = s.strip()
        if s:
            parts.extend([s] if len(s) <= limit else _hard_split(s, limit))
    return parts[:1] + _pack(parts[1:], limit)


class GroqVoice:
    """Speech to text and text to speech with one async Groq client."""

    def __init__(self, api_key: str) -> None:
        from groq import AsyncGroq
        self.client = AsyncGroq(api_key=api_key, timeout=30, max_retries=1)

    async def transcribe(self, wav: bytes, language: str, prompt: str = "") -> str:
        result = await self.client.audio.transcriptions.create(
            file=("speech.wav", io.BytesIO(wav)), model=STT_MODEL, language=language,
            prompt=(prompt or STT_PROMPTS.get(language, ""))[:800], response_format="json", temperature=0.0)
        return (getattr(result, "text", "") or "").strip()

    async def speak(self, text: str, language: str, voice: str) -> bytes:
        try:
            response = await self.client.audio.speech.create(
                model=TTS_MODELS[language], voice=voice, input=text[:TTS_MAX_CHARS], response_format="wav")
            return await response.read()
        except Exception as e:   # rate limit, terms not accepted, model off: the coach switches to the browser voice
            raise VoiceUnavailable(str(e)) from e
