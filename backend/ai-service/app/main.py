"""HTU NEXTSTEP AI service: the Smart Mentor Suggestion Engine.

The website server calls POST /suggestions/{profile_id} with the shared service key. The service reads the
profiles from the database, ranks them (app/matching.py), saves the list in mentor_suggestions and returns it.
Only the website server knows the key, so members cannot ask for someone else's suggestions.
"""
from __future__ import annotations

import secrets
import time
from pathlib import Path
from uuid import UUID

from fastapi import FastAPI, Header, HTTPException, Query
from pydantic_settings import BaseSettings, SettingsConfigDict

from . import db
from .matching import suggest


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=Path(__file__).resolve().parents[1] / ".env", extra="ignore")
    database_url: str = ""
    service_key: str = ""


settings = Settings()
app = FastAPI(title="HTU NEXTSTEP AI Service", version="1.0.0")


@app.get("/health")
def health() -> dict:
    """Simple check used by hosting (Render) and by our tests."""
    return {"status": "ok", "service": "htu-nextstep-ai"}


@app.post("/suggestions/{profile_id}")
def suggestions(
    profile_id: UUID,
    limit: int = Query(20, ge=1, le=50),
    x_service_key: str = Header(default=""),
) -> dict:
    if not settings.service_key or not settings.database_url:
        raise HTTPException(503, "The service is not set up (SERVICE_KEY and DATABASE_URL).")
    if not secrets.compare_digest(x_service_key, settings.service_key):
        raise HTTPException(401, "Wrong service key.")

    started = time.perf_counter()
    people = db.load_people(settings.database_url)
    me = next((p for p in people if p.id == str(profile_id)), None)
    if me is None:
        raise HTTPException(404, "Profile not found.")
    direction, matches = suggest(me, people, limit)
    db.save_suggestions(settings.database_url, me.id, matches)
    return {
        "profile_id": me.id,
        "direction": direction,
        "suggestions": [{"id": m.id, "score": m.score, "reasons": m.reasons} for m in matches],
        "compared": len(people) - 1,
        "took_ms": round((time.perf_counter() - started) * 1000),
    }
