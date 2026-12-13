"""HTU NEXTSTEP AI service: the Smart Mentor Suggestion Engine, smart search and Career insights.

The website server calls the service with the shared service key (only the website server knows it, so members
cannot ask for someone else's suggestions):
  POST /suggestions/{profile_id}   ranks mentors (app/matching.py), saves them in mentor_suggestions
  POST /search?q=...               people closest in meaning to a sentence (embeddings + pgvector)
  POST /questions/similar          Q&A questions already asked that mean the same as a new one (app/questions.py)
  POST /assistant/chat             the Admin Assistant agent (app/assistant.py, GPT-OSS 120B on Groq)
  POST /linkedin/import           reads a member's LinkedIn PDF into profile fields to check (app/linkedin.py)
  POST /coach/sessions             starts an Interview Coach practice interview, returns a short-lived ticket
  WS   /coach/live?ticket=...      the live voice conversation (app/coach_live.py); the browser connects directly
  POST /insights/refresh           works out the career insights (app/insights.py), saves them in career_insights

Embeddings (app/embeddings.py): when the service starts, a background thread loads the model and makes sure every
profile has an up-to-date vector. Until that is done (about 30 s the first time), suggestions use TF-IDF only and
search answers 503, so the website falls back to its normal search.
"""
from __future__ import annotations

import logging
import secrets
import threading
import time
from contextlib import asynccontextmanager
from pathlib import Path
from uuid import UUID

import asyncio
import base64
import binascii
import json
from collections import defaultdict
from datetime import date

from fastapi import FastAPI, Header, HTTPException, Query, WebSocket, WebSocketDisconnect
from typing import Literal

from pydantic import BaseModel, Field
from pydantic_settings import BaseSettings, SettingsConfigDict

from . import db
from . import assistant, coach, linkedin
from .coach_live import LiveCoach
from .community import CommunityData
from .embeddings import CachedEmbedder
from .insights import build as build_insights
from .matching import Person, public_view, suggest, text_of
from .questions import question_text, similar as similar_questions

log = logging.getLogger("uvicorn.error")
SEARCH_MIN_SIMILARITY = 0.25   # below this a profile has nothing to do with the sentence


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=Path(__file__).resolve().parents[1] / ".env", extra="ignore")
    database_url: str = ""
    service_key: str = ""
    embeddings: bool = True        # EMBEDDINGS=false turns the meaning match off (TF-IDF only)
    groq_api_key: str = ""         # the Admin Assistant's model (Groq); empty = assistant off
    assistant_model: str = assistant.MODEL
    # The read-only "assistant_reader" database role (community views for the Admin Assistant); empty = people tools only
    assistant_database_url: str = ""
    # Web pages allowed to open the Interview Coach voice connection (comma separated).
    coach_origins: str = "http://127.0.0.1:3000,http://localhost:3000"
    coach_sessions_per_day: int = 5


class Meaning:
    """The embedder plus what is already saved in profile_embeddings."""

    def __init__(self) -> None:
        self.embedder = CachedEmbedder()
        self.saved: dict[str, str] = {}      # profile id -> text hash in the database
        self.ready = False
        self.error: str | None = None

    def sync(self, people: list[Person]) -> None:
        """Make sure every profile has a vector for its current text, and save new ones."""
        self.embedder([(p.id, text_of(public_view(p), with_goals=False)) for p in people])
        self.save()

    def save(self) -> None:
        rows = self.embedder.take_pending(self.saved)
        if rows:
            db.save_embeddings(settings.database_url, rows)
            self.saved.update({pid: h for pid, h, _ in rows})

    def warm_up(self) -> None:
        try:
            started = time.perf_counter()
            stored = db.load_embeddings(settings.database_url)
            self.embedder.load(stored)
            self.saved = {pid: h for pid, (h, _) in stored.items()}
            self.sync(db.load_people(settings.database_url))
            self.ready = True
            log.info("Embeddings ready in %.1f s", time.perf_counter() - started)
        except Exception as e:   # the service keeps working with TF-IDF only
            self.error = str(e)
            log.warning("Embeddings not available: %s", e)


settings = Settings()
meaning = Meaning()


@asynccontextmanager
async def lifespan(_: FastAPI):
    if settings.embeddings and settings.database_url:
        threading.Thread(target=meaning.warm_up, daemon=True).start()
    yield


app = FastAPI(title="HTU NEXTSTEP AI Service", version="1.1.0", lifespan=lifespan)


@app.get("/health")
def health() -> dict:
    """Simple check used by hosting (Render) and by our tests."""
    return {"status": "ok", "service": "htu-nextstep-ai", "embeddings": "ready" if meaning.ready else "off",
            "assistant_data": "on" if settings.assistant_database_url else "off"}


def _check_key(given: str) -> None:
    if not settings.service_key or not settings.database_url:
        raise HTTPException(503, "The service is not set up (SERVICE_KEY and DATABASE_URL).")
    if not secrets.compare_digest(given, settings.service_key):
        raise HTTPException(401, "Wrong service key.")


@app.post("/insights/refresh")
def refresh_insights(x_service_key: str = Header(default="")) -> dict:
    """Works out the career insights again from all member profiles and saves them (admin "Refresh" button)."""
    _check_key(x_service_key)
    started = time.perf_counter()
    people = db.load_members(settings.database_url)
    members, admin = build_insights(people)
    db.save_insights(settings.database_url, members, admin)
    return {"profiles": len(people), "took_ms": round((time.perf_counter() - started) * 1000)}


@app.post("/suggestions/{profile_id}")
def suggestions(
    profile_id: UUID,
    limit: int = Query(20, ge=1, le=50),
    x_service_key: str = Header(default=""),
) -> dict:
    _check_key(x_service_key)
    started = time.perf_counter()
    people = db.load_people(settings.database_url)
    me = next((p for p in people if p.id == str(profile_id)), None)
    if me is None:
        raise HTTPException(404, "Profile not found.")
    embed = meaning.embedder if meaning.ready else None
    direction, matches = suggest(me, people, limit, embed=embed)
    if embed is not None:
        meaning.save()       # vectors of profiles that changed since the last request
    db.save_suggestions(settings.database_url, me.id, matches)
    return {
        "profile_id": me.id,
        "direction": direction,
        "method": "rules + TF-IDF + embeddings" if embed is not None else "rules + TF-IDF",
        "suggestions": [{"id": m.id, "score": m.score, "reasons": m.reasons} for m in matches],
        "compared": len(people) - 1,
        "took_ms": round((time.perf_counter() - started) * 1000),
    }


@app.post("/search")
def search(
    q: str = Query(..., min_length=3, max_length=200),
    limit: int = Query(20, ge=1, le=50),
    x_service_key: str = Header(default=""),
) -> dict:
    """Smart search: the profiles closest in meaning to a sentence such as "people who built chatbots"."""
    _check_key(x_service_key)
    if not meaning.ready:
        raise HTTPException(503, "Search by meaning is starting up. Please try again in a minute.")
    started = time.perf_counter()
    meaning.sync(db.load_people(settings.database_url))       # new or edited profiles get a vector first
    vector = meaning.embedder([(None, q.strip().lower())])[0]
    hits = db.search_by_meaning(settings.database_url, vector, limit, SEARCH_MIN_SIMILARITY)
    return {
        "query": q,
        "results": [{"id": pid, "similarity": s} for pid, s in hits],
        "took_ms": round((time.perf_counter() - started) * 1000),
    }


class SimilarRequest(BaseModel):
    title: str = Field(min_length=10, max_length=200)
    body: str | None = Field(default=None, max_length=4000)
    exclude: UUID | None = None          # the question being viewed, so it does not match itself
    limit: int = Field(5, ge=1, le=10)


@app.post("/questions/similar")
def questions_similar(req: SimilarRequest, x_service_key: str = Header(default="")) -> dict:
    """Questions already asked that mean the same as this one (shown while asking, and as "Related questions")."""
    _check_key(x_service_key)
    if not meaning.ready:
        raise HTTPException(503, "Similar questions are starting up. Please try again in a minute.")
    started = time.perf_counter()
    questions = db.load_questions(settings.database_url)
    hits = similar_questions(question_text(req.title, req.body), questions, meaning.embedder,
                             exclude=str(req.exclude) if req.exclude else None, limit=req.limit)
    return {
        "results": [{"id": qid, "similarity": s} for qid, s in hits],
        "compared": len(questions),
        "took_ms": round((time.perf_counter() - started) * 1000),
    }


class ChatTurn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=8000)
    notes: str = Field(default="", max_length=4000)     # how an earlier answer was found (never shown to the admin)


class AssistantRequest(BaseModel):
    admin_id: UUID
    messages: list[ChatTurn] = Field(min_length=1, max_length=30)


_groq = None


def _chat_create():
    """The Groq chat-completions call (the client is made once, on first use)."""
    global _groq
    if _groq is None:
        from groq import Groq
        _groq = Groq(api_key=settings.groq_api_key, timeout=40, max_retries=1)
    return _groq.chat.completions.create


_community_data: CommunityData | None = None


def _community() -> CommunityData | None:
    """The read-only community views, when ASSISTANT_DATABASE_URL is set."""
    global _community_data
    if not settings.assistant_database_url:
        return None
    if _community_data is None or _community_data.dsn != settings.assistant_database_url:
        _community_data = CommunityData(settings.assistant_database_url)
    return _community_data


@app.post("/assistant/chat")
def assistant_chat(req: AssistantRequest, x_service_key: str = Header(default="")) -> dict:
    """The Admin Assistant: answers an admin's question with tools over the member profiles, or asks one back."""
    _check_key(x_service_key)
    if not settings.groq_api_key:
        raise HTTPException(503, "The Admin Assistant is not set up (GROQ_API_KEY).")
    if req.messages[-1].role != "user":
        raise HTTPException(422, "The last message must be the admin's question.")
    if not db.is_admin(settings.database_url, str(req.admin_id)):
        raise HTTPException(403, "Only admins can use the assistant.")
    started = time.perf_counter()
    people = db.load_members(settings.database_url)
    history = [t.model_dump() for t in req.messages[-12:]]
    try:
        reply = assistant.run(history, people, _chat_create(), model=settings.assistant_model, data=_community())
    except Exception as e:   # the model provider is busy, down or refused the key
        status = getattr(e, "status_code", None)
        log.warning("Assistant failed: %s", e)
        if status == 429:
            raise HTTPException(429, "The assistant is busy (rate limit). Please try again in a minute.")
        raise HTTPException(502, "The assistant could not reach its AI model. Please try again.")
    db.save_assistant_log(settings.database_url, str(req.admin_id), req.messages[-1].content, reply.steps)
    return {
        "reply": reply.text,
        "steps": reply.steps,
        "people": reply.people,
        "notes": reply.notes,
        "model": settings.assistant_model,
        "took_ms": round((time.perf_counter() - started) * 1000),
    }


# ---------- Import from LinkedIn ----------

class LinkedInRequest(BaseModel):
    profile_id: UUID
    pdf_base64: str = Field(min_length=10, max_length=4_300_000)


LINKEDIN_IMPORTS_PER_DAY = 10
_linkedin_used: dict[tuple[str, date], int] = defaultdict(int)


@app.post("/linkedin/import")
def linkedin_import(req: LinkedInRequest, x_service_key: str = Header(default="")) -> dict:
    """Reads the member's own LinkedIn PDF and returns the fields to preview. Nothing is saved, and the PDF is
    not kept: the website saves only what the member ticks."""
    _check_key(x_service_key)
    if not settings.groq_api_key:
        raise HTTPException(503, "Import from LinkedIn is not set up (GROQ_API_KEY).")
    key = (str(req.profile_id), date.today())
    if _linkedin_used[key] >= LINKEDIN_IMPORTS_PER_DAY:
        raise HTTPException(429, "You have imported many times today. Please try again tomorrow.")
    try:
        data = base64.b64decode(req.pdf_base64, validate=True)
    except (binascii.Error, ValueError):
        raise HTTPException(422, "The file could not be read.")
    started = time.perf_counter()
    try:
        text = linkedin.pdf_text(data)
    except linkedin.NotReadable as e:
        raise HTTPException(422, str(e))
    _linkedin_used[key] += 1
    try:
        fields = linkedin.extract(text, _chat_create(), model=settings.assistant_model)
    except Exception as e:   # the model provider is busy or down, or the answer was not JSON
        log.warning("LinkedIn import failed: %s", type(e).__name__)
        if getattr(e, "status_code", None) == 429:
            raise HTTPException(429, "The AI is busy right now. Please try again in a minute.")
        raise HTTPException(502, "The AI could not read your profile. Please try again.")
    if not fields["experiences"] and not fields["skills"] and not fields["about"]:
        raise HTTPException(422, "We could not find a LinkedIn profile in this PDF. Use LinkedIn's own Save to PDF.")
    return {**fields, "linkedin_url": linkedin.linkedin_link(text),
            "took_ms": round((time.perf_counter() - started) * 1000)}


# ---------- Interview Coach ----------

class CoachRequest(BaseModel):
    profile_id: UUID
    coach: str = Field(min_length=2, max_length=20)
    role: str = Field(min_length=2, max_length=80)
    minutes: Literal[5, 10, 15] = 10


_coach_waiting: dict[str, coach.Session] = {}    # started sessions whose browser has not connected yet
_voice = None
_async_groq = None


def _coach_clients():
    global _voice, _async_groq
    if _voice is None:
        from groq import AsyncGroq
        from .voice import GroqVoice
        _voice = GroqVoice(settings.groq_api_key)
        _async_groq = AsyncGroq(api_key=settings.groq_api_key, timeout=40, max_retries=1)
    return _async_groq.chat.completions.create, _voice


@app.post("/coach/sessions")
def coach_start(req: CoachRequest, x_service_key: str = Header(default="")) -> dict:
    """Starts a practice interview for a member. The website server calls it; the browser then connects to
    /coach/live with the returned ticket (valid 10 minutes, one use)."""
    _check_key(x_service_key)
    if not settings.groq_api_key:
        raise HTTPException(503, "The Interview Coach is not set up (GROQ_API_KEY).")
    c = coach.COACHES.get(req.coach)
    if not c:
        raise HTTPException(422, "Unknown coach.")
    member = str(req.profile_id)
    if db.coach_sessions_today(settings.database_url, member) >= settings.coach_sessions_per_day:
        raise HTTPException(429, f"You can practise {settings.coach_sessions_per_day} interviews a day. "
                                 "Please come back tomorrow.")
    people = db.load_members(settings.database_url)     # "what HTU people in this job know" uses members only
    me = next((p for p in people if p.id == member), None)
    if not me:   # admins (staff) may practise too; they are just not part of the members' data
        me = next((p for p in db.load_people(settings.database_url) if p.id == member), None)
    if not me:
        raise HTTPException(404, "No active account with this id.")
    role = " ".join(req.role.split())
    session_id = db.create_coach_session(settings.database_url, member, c.id, c.language, role, req.minutes)
    now = time.monotonic()
    for old in [k for k, v in _coach_waiting.items() if now - v.started > 900]:
        _coach_waiting.pop(old, None)
    # other members count only through what any member may see (restricted profiles: basics only)
    _coach_waiting[session_id] = coach.Session(id=session_id, profile_id=member, coach=c, role=role,
                                               minutes=req.minutes, person=me,
                                               people=[public_view(p) for p in people])
    return {"session_id": session_id, "ticket": coach.sign_ticket(session_id, settings.service_key),
            "coach": {"id": c.id, "name": c.name, "language": c.language, "gender": c.gender}}


async def _save_coach(s: coach.Session, status: str) -> None:
    await asyncio.to_thread(db.save_coach_session, settings.database_url, s.id, status, s.transcript, s.notes,
                            s.speech, s.report)


@app.websocket("/coach/live")
async def coach_live(ws: WebSocket, ticket: str = "") -> None:
    allowed = {o.strip().rstrip("/") for o in settings.coach_origins.split(",") if o.strip()}
    origin = (ws.headers.get("origin") or "").rstrip("/")
    session_id = coach.check_ticket(ticket, settings.service_key) if settings.service_key else None
    s = _coach_waiting.pop(session_id, None) if session_id and origin in allowed else None
    if not s:
        await ws.close(code=4403)
        return
    await ws.accept()
    create, voice = _coach_clients()
    s.started = time.monotonic()
    live = LiveCoach(s, ws.send_json, ws.send_bytes, create, voice, _save_coach, model=settings.assistant_model)
    await ws.send_json({"type": "state", "value": "ready"})
    try:
        while True:
            msg = await ws.receive()
            if msg["type"] == "websocket.disconnect":
                break
            if msg.get("bytes"):
                live.hear(msg["bytes"])
                continue
            try:
                data = json.loads(msg.get("text") or "{}")
            except ValueError:
                continue
            kind = data.get("type")
            if kind == "start":
                await live.on_start()
            elif kind == "text":
                await live.on_text(str(data.get("text", "")))
            elif kind == "interrupt":
                await live.on_interrupt(str(data.get("heard", "")))
            elif kind == "end":
                await live.on_end()
    except WebSocketDisconnect:
        pass
    finally:
        await live.close()
