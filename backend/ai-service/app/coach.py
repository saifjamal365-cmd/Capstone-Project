"""Interview Coach: a voice agent that runs a practice job interview, in English or Arabic.

It is an agent, not a script. There is no fixed list of questions: the model (GPT-OSS 120B on Groq) decides every
turn what to say. It can look at the candidate's profile, look up what people in the target job know on HTU
NEXTSTEP, read the notes on the answers so far (to dig into weak points), and decide when the interview is done.

Two agents share the work, so the coach answers fast:
  the interviewer  talks with the candidate (one short reply per turn, spoken aloud)
  the evaluator    scores each answer in the background (relevance, structure, clarity, evidence) and writes
                   one strength and one thing to improve; the interviewer can read these notes with a tool
At the end a report is written from the notes and the speaking measures (speed, filler words).

The history only grows (it is never rewritten), so Groq's prompt cache can reuse it on every turn.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import re
import time
from collections import Counter
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from datetime import date
from typing import Any

from .assistant import _full
from .insights import SOFT_SKILLS, is_student_activity, role_of
from .matching import Person

MODEL = "openai/gpt-oss-120b"
MAX_STEPS = 4                  # tool calls per turn before the coach must speak
MAX_ANSWER_TURNS = 30          # safety stop for a very long session


@dataclass(frozen=True)
class Coach:
    id: str
    language: str        # "en" or "ar"
    name: str
    voice: str           # Orpheus voice id
    gender: str          # "female" / "male": the browser voice falls back to the same gender
    style: str           # how this interviewer behaves (written in English for the model)


COACHES = {c.id: c for c in [
    Coach("hannah", "en", "Hannah", "hannah", "female",
          "a warm, encouraging HR interviewer. Focus on motivation, teamwork, strengths and weaknesses, and "
          "behavioural questions (tell me about a time...)."),
    Coach("troy", "en", "Troy", "troy", "male",
          "a demanding technical interviewer. Focus on the technical skills of the target job, the candidate's "
          "projects and decisions, and follow up hard on vague answers."),
    Coach("daniel", "en", "Daniel", "daniel", "male",
          "a balanced hiring manager. Mix motivation, behavioural and technical questions like a real first interview."),
    Coach("noura", "ar", "نورة", "noura", "female",
          "a warm, encouraging HR interviewer. Focus on motivation, teamwork, strengths and weaknesses, and "
          "behavioural questions (tell me about a time...)."),
    Coach("fahad", "ar", "فهد", "fahad", "male",
          "a demanding technical interviewer. Focus on the technical skills of the target job, the candidate's "
          "projects and decisions, and follow up hard on vague answers."),
    Coach("lulwa", "ar", "لولوة", "lulwa", "female",
          "a balanced hiring manager. Mix motivation, behavioural and technical questions like a real first interview."),
]}

LANGUAGE_RULES = {
    "en": "Speak English only, even if the candidate uses another language.",
    "ar": ("Speak Arabic only (clear, simple Modern Standard Arabic, the way interviews in Jordan are run). Technical "
           "terms like Python or SQL may stay in English. If the candidate answers in English, reply in Arabic."),
}

# ---------- speaking measures ----------

FILLERS = {   # (label, pattern) of words people use to fill silence
    "en": [("um", r"\bu+m+\b"), ("uh", r"\bu+h+\b"), ("er", r"\berm?\b"), ("hmm", r"\bh+m+\b"),
           ("you know", r"\byou know\b"), ("I mean", r"\bi mean\b"), ("basically", r"\bbasically\b"),
           ("like", r"\blike,|,\s*like\b"), ("kind of", r"\b(?:kind|sort) of\b")],
    "ar": [("يعني", r"يعني"), ("امم", r"\bا+م+\b"), ("اه", r"\b[اآ]+ه+\b"), ("طيب", r"\bطيب\b"),
           ("بصراحة", r"\bبصراحة\b")],
}
GOOD_PACE = {"en": (110, 170), "ar": (90, 150)}     # words per minute that are easy to follow


def speaking_measures(text: str, seconds: float | None, language: str) -> dict:
    """Words, words per minute and filler words of one spoken answer."""
    words = len(re.findall(r"\w+", text))
    low = text.lower()
    fillers = Counter()
    for label, pattern in FILLERS[language]:
        n = len(re.findall(pattern, low))
        if n:
            fillers[label] += n
    out: dict[str, Any] = {"words": words, "fillers": sum(fillers.values()), "filler_words": dict(fillers)}
    if seconds and seconds >= 2 and words >= 3:
        out["seconds"] = round(seconds, 1)
        out["wpm"] = round(words / seconds * 60)
    return out


def pace_label(wpm: float | None, language: str) -> str | None:
    if not wpm:
        return None
    low, high = GOOD_PACE[language]
    return "slow" if wpm < low else "fast" if wpm > high else "good"


# ---------- session ----------

@dataclass
class Session:
    id: str
    profile_id: str
    coach: Coach
    role: str
    minutes: int
    person: Person
    people: list[Person]                      # members, for "what do people in this job know"
    started: float = field(default_factory=time.monotonic)
    messages: list[dict] = field(default_factory=list)     # the interviewer's history (no system prompt)
    transcript: list[dict] = field(default_factory=list)   # what was said: {"who": "coach"|"candidate", "text"}
    notes: list[dict] = field(default_factory=list)        # the evaluator's note on each answer
    speech: list[dict] = field(default_factory=list)       # speaking measures of each spoken answer
    ended: bool = False
    report: dict | None = None

    @property
    def language(self) -> str:
        return self.coach.language

    def minute(self) -> int:
        return int((time.monotonic() - self.started) // 60) + 1

    def last_question(self) -> str:
        return next((t["text"] for t in reversed(self.transcript) if t["who"] == "coach"), "")


def system_prompt(s: Session, today: date) -> str:
    return f"""You are {s.coach.name}, a job interviewer on HTU NEXTSTEP, the career platform of Al Hussein Technical University (HTU) in Jordan. You run a {s.minutes}-minute practice job interview, by voice, with an HTU student or graduate for the job: "{s.role}".
Your style: {s.coach.style}
{LANGUAGE_RULES[s.language]}
Today is {today:%d %B %Y}.

How you work:
- You decide what to ask. There is no script. Each turn ends with exactly ONE question (never two questions in one turn), then you wait.
- Make questions personal: before your first question, look at the candidate's profile (get_candidate_profile), and use role_insights to know what people in this job really use. Ask about their real projects, jobs and skills.
- Listen to each answer. If it is vague, too short or has no example, ask a follow-up ("What exactly did you do?", "What was the result?"). If it is good, move to a new topic. Cover different areas: motivation, experience, a technical skill, teamwork or a challenge.
- From time to time read get_interview_notes, then dig into the weak points it shows.
- The candidate's message starts with [minute X of {s.minutes}]. Near the end of the time, or after about 5 to 7 main questions, call end_interview, then say a short goodbye.
- If the candidate asks for a hint, give a small one. If they ask for feedback, give one short tip and continue. If they go off topic or ask about other things, bring them back to the interview kindly.
- Never invent facts about the candidate. Do not give scores during the interview: a full report comes at the end.
- If the message says [could not hear], ask them to repeat.

How you speak (everything you write is read aloud by a voice):
- Short and natural, like a real person talking: 1 to 3 sentences, at most 60 words.
- Plain sentences only: no lists, no markdown, no emojis, no brackets, no URLs.
- On your first turn, greet the candidate by first name ({s.person.full_name.split()[0]}), say your name and the job in one sentence, then ask the first question."""


def _tool(name: str, description: str, properties: dict | None = None, required: list[str] | None = None) -> dict:
    return {"type": "function", "function": {"name": name, "description": description, "parameters": {
        "type": "object", "properties": properties or {}, "required": required or []}}}


TOOLS = [
    _tool("get_candidate_profile", "The candidate's professional profile: studies, jobs and internships with dates, "
          "skills, projects, career goal and target roles."),
    _tool("role_insights", "What HTU NEXTSTEP members who work in a job have: how many, their most common skills "
          "and job titles. Use it to choose technical questions.",
          {"role": {"type": "string", "description": "a job title, e.g. Data Analyst"}}, ["role"]),
    _tool("get_interview_notes", "The evaluator's notes on the candidate's answers so far: scores (1-5) for "
          "relevance, structure, clarity and evidence, one strength and one thing to improve per answer."),
    _tool("end_interview", "Ends the interview. Call it when the time is nearly up or you have asked enough "
          "questions; then say a short goodbye.", {"reason": {"type": "string"}}),
]


def role_insights(role: str, people: list[Person], me: str) -> dict:
    """Members (not the candidate) whose current or last job matches the role: count, top skills, titles."""
    ids = set(role_of(role))
    words = [w for w in re.findall(r"\w+", role.lower()) if len(w) > 2]
    found = []
    for p in people:
        if p.id == me:
            continue
        titles = [e.title for e in p.experiences if e.type != "course" and not is_student_activity(e.company)]
        if any((ids and ids & set(role_of(t))) or (words and all(w in t.lower() for w in words)) for t in titles):
            found.append((p, titles))
    skills = Counter(s for p, _ in found for s in dict.fromkeys(p.skills) if s.lower() not in SOFT_SKILLS)
    titles = Counter(t for _, ts in found for t in dict.fromkeys(ts) if role_of(t) and ids & set(role_of(t)))
    return {"role": role, "members_found": len(found),
            "top_skills": [s for s, _ in skills.most_common(12)],
            "common_titles": [t for t, _ in titles.most_common(6)],
            "note": None if found else "No members with this job yet: use general knowledge of the job."}


def run_tool(name: str, args: dict, s: Session) -> dict:
    if name == "get_candidate_profile":
        p = _full(s.person)
        return {k: p[k] for k in ("name", "stage", "major", "graduation_year", "headline", "now", "experience",
                                  "skills", "projects", "career_goal", "target_roles") if k in p}
    if name == "role_insights":
        return role_insights(str(args.get("role") or s.role)[:80], s.people, s.person.id)
    if name == "get_interview_notes":
        return {"answers_scored": len(s.notes), "notes": s.notes[-8:]}
    if name == "end_interview":
        s.ended = True
        return {"ok": True, "now": "Say a short, kind goodbye in one or two sentences. The report comes next."}
    return {"error": f"Unknown tool {name}."}


Create = Callable[..., Awaitable[Any]]


@dataclass
class Turn:
    text: str
    steps: list[str] = field(default_factory=list)


async def interviewer_turn(s: Session, user_text: str, create: Create, *, today: date | None = None,
                           model: str = MODEL) -> Turn:
    """One coach reply. The candidate's words (or a [joined] note) go in; what the coach says comes out.
    s.messages only changes when the turn is complete, so a cancelled turn leaves no trace."""
    messages = [*s.messages, {"role": "user", "content": f"[minute {min(s.minute(), s.minutes)} of {s.minutes}] "
                                                          f"{user_text}"}]
    system = {"role": "system", "content": system_prompt(s, today or date.today())}
    turn = Turn(text="")
    for step in range(MAX_STEPS + 1):
        last = step == MAX_STEPS
        msg = (await create(model=model, messages=[system, *messages], tools=TOOLS,
                            tool_choice="none" if last else "auto", reasoning_effort="low", include_reasoning=False,
                            max_completion_tokens=1024, temperature=0.7)).choices[0].message
        calls = list(msg.tool_calls or []) if not last else []
        if not calls:
            turn.text = _clean(msg.content or "")
            break
        messages.append({"role": "assistant", "content": msg.content or "", "tool_calls": [
            {"id": c.id, "type": "function", "function": {"name": c.function.name, "arguments": c.function.arguments}}
            for c in calls]})
        for c in calls:
            try:
                args = json.loads(c.function.arguments or "{}")
                result = run_tool(c.function.name, args if isinstance(args, dict) else {}, s)
            except ValueError:
                result = {"error": "The tool arguments were not valid JSON."}
            turn.steps.append(c.function.name)
            messages.append({"role": "tool", "tool_call_id": c.id, "name": c.function.name,
                             "content": json.dumps(result, ensure_ascii=False, default=str)})
    if not turn.text:
        turn.text = ("Sorry, could you say that again?" if s.language == "en" else "عذرًا، هل يمكنك أن تعيد ذلك؟")
    messages.append({"role": "assistant", "content": turn.text})
    s.messages = messages
    return turn


def _clean(text: str) -> str:
    """Removes what a voice cannot read: markdown, brackets, list marks."""
    text = re.sub(r"[*_#`>]+", "", text)
    text = re.sub(r"\[[^\]]*\]|\([^)]*https?://[^)]*\)|https?://\S+", "", text)
    text = re.sub(r"^\s*(?:[-•]|\d+[.)])\s+", "", text, flags=re.M)
    return re.sub(r"\s+", " ", text).strip()


def interrupted(s: Session, heard: str) -> None:
    """The candidate talked over the coach: keep only what they heard, so the coach knows it was cut off."""
    if s.messages and s.messages[-1]["role"] == "assistant":
        said = s.messages[-1]["content"]
        heard = heard.strip()
        if heard != said:
            s.messages[-1] = {"role": "assistant", "content": f"{heard} [the candidate interrupted you here]".strip()}
            if s.transcript and s.transcript[-1]["who"] == "coach":
                s.transcript[-1]["text"] = heard or "…"


# ---------- the evaluator ----------

EVALUATOR = """You evaluate one answer in a practice job interview for the job "{role}". The interview is in {language}.
Return only JSON:
{{"answer": true or false (false if the candidate did not answer a question, e.g. a greeting, "yes I'm ready" or a question back),
 "topic": "2 to 4 words",
 "relevance": 1-5, "structure": 1-5 (a clear story: situation, task, action, result), "clarity": 1-5, "evidence": 1-5 (concrete examples, numbers, results),
 "strength": "one short sentence", "improve": "one short, concrete tip"}}
Write "topic", "strength" and "improve" in {language}. Be fair and specific; a short, vague answer gets low scores."""

SCORES = ("relevance", "structure", "clarity", "evidence")


async def evaluate(s: Session, question: str, answer: str, create: Create, *, model: str = MODEL) -> dict | None:
    """Scores one answer. Returns None when the message was not an answer (or the model failed)."""
    language = "English" if s.language == "en" else "Arabic"
    try:
        msg = (await create(model=model, messages=[
            {"role": "system", "content": EVALUATOR.format(role=s.role, language=language)},
            {"role": "user", "content": f"Question: {question[:600]}\nAnswer: {answer[:3000]}"}],
            response_format={"type": "json_object"}, reasoning_effort="low", include_reasoning=False,
            max_completion_tokens=600, temperature=0.2)).choices[0].message
        data = json.loads(msg.content or "{}")
    except Exception:   # the notes are a help; a failed one must not stop the interview
        return None
    if not isinstance(data, dict) or not data.get("answer"):
        return None
    note = {"question": question[:300], "topic": str(data.get("topic", ""))[:60],
            **{k: max(1, min(5, int(data.get(k) or 1))) for k in SCORES},
            "strength": str(data.get("strength", ""))[:300], "improve": str(data.get("improve", ""))[:300]}
    s.notes.append(note)
    return note


# ---------- the report ----------

REPORT = """You write the final feedback of a practice job interview for the job "{role}", in {language}, for the candidate.
You get the evaluator's notes on each answer and the speaking measures. Return only JSON:
{{"summary": "2 to 3 sentences, honest and encouraging",
 "strengths": ["3 short points"], "improve": ["3 short, concrete points"],
 "next_steps": ["2 or 3 things to practise or learn before a real interview for this job"]}}"""


def score_summary(s: Session) -> dict:
    """Averages that do not need the model: answer scores (0-100) and speaking measures."""
    out: dict[str, Any] = {"answers": len(s.notes)}
    if s.notes:
        out["scores"] = {k: round(sum(n[k] for n in s.notes) / len(s.notes), 1) for k in SCORES}
        out["overall"] = round(sum(out["scores"].values()) / len(SCORES) * 20)
    timed = [m for m in s.speech if m.get("wpm")]
    if timed:
        wpm = round(sum(m["wpm"] for m in timed) / len(timed))
        out["pace"] = {"wpm": wpm, "label": pace_label(wpm, s.language), "good_range": GOOD_PACE[s.language]}
    if s.speech:
        words = sum(m["words"] for m in s.speech)
        fillers: Counter = Counter()
        for m in s.speech:
            fillers.update(m.get("filler_words", {}))
        out["fillers"] = {"total": sum(fillers.values()), "per_100_words": round(sum(fillers.values()) / max(words, 1)
                                                                                  * 100, 1),
                          "most_used": [w for w, _ in fillers.most_common(3)]}
    return out


async def final_report(s: Session, create: Create, *, model: str = MODEL) -> dict:
    report = score_summary(s)
    if s.notes:
        language = "English" if s.language == "en" else "Arabic"
        try:
            msg = (await create(model=model, messages=[
                {"role": "system", "content": REPORT.format(role=s.role, language=language)},
                {"role": "user", "content": json.dumps({"notes": s.notes, "speaking": {k: report.get(k) for k in (
                    "pace", "fillers")}}, ensure_ascii=False)}],
                response_format={"type": "json_object"}, reasoning_effort="low", include_reasoning=False,
                max_completion_tokens=900, temperature=0.3)).choices[0].message
            data = json.loads(msg.content or "{}")
            for k in ("summary",):
                if isinstance(data.get(k), str):
                    report[k] = data[k][:800]
            for k in ("strengths", "improve", "next_steps"):
                if isinstance(data.get(k), list):
                    report[k] = [str(x)[:300] for x in data[k][:4]]
        except Exception:
            pass
    s.report = report
    return report


# ---------- the session ticket ----------

def sign_ticket(session_id: str, key: str, ttl: int = 600) -> str:
    """A short-lived ticket the browser shows when it opens the voice connection (it cannot know the service key)."""
    expires = int(time.time()) + ttl
    body = f"{session_id}.{expires}"
    mac = hmac.new(key.encode(), body.encode(), hashlib.sha256).digest()
    return f"{body}.{base64.urlsafe_b64encode(mac).decode().rstrip('=')}"


def check_ticket(ticket: str, key: str) -> str | None:
    """The session id if the ticket is genuine and not expired."""
    try:
        session_id, expires, mac = ticket.rsplit(".", 2)
        good = base64.urlsafe_b64encode(hmac.new(key.encode(), f"{session_id}.{expires}".encode(),
                                                 hashlib.sha256).digest()).decode().rstrip("=")
        if hmac.compare_digest(mac, good) and int(expires) >= time.time():
            return session_id
    except ValueError:
        pass
    return None
