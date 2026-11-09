"""NEXTSTEP AI service.

Runs the Smart Mentor Suggestion Engine. The website calls this service;
the service reads profiles from Supabase and writes suggestions back.
"""
from fastapi import FastAPI

app = FastAPI(title="NEXTSTEP AI Service", version="0.1.0")


@app.get("/health")
def health() -> dict:
    """Simple check used by hosting (Render) and by our tests."""
    return {"status": "ok", "service": "nextstep-ai"}


@app.post("/suggestions/{profile_id}")
def suggest_mentors(profile_id: str) -> dict:
    """Placeholder. Week 5: embed profiles, rank by similarity + stage rules."""
    return {"profile_id": profile_id, "suggestions": [], "note": "engine not built yet"}
