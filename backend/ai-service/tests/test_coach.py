"""Interview Coach: speaking measures, speech pieces, the agent turn, the evaluator, the report, the ticket, the live
conversation and the API. The model and the voice are fakes, so no Groq key or microphone is needed."""
import asyncio
import io
import json
import struct
import time
import wave
from datetime import date
from types import SimpleNamespace as NS

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from app import coach, coach_live, main
from app.coach import COACHES, Session, interviewer_turn
from app.matching import Experience, Person
from app.voice import VoiceUnavailable, speech_chunks, wav_seconds

TODAY = date(2026, 12, 11)


def call(cid, name, args):
    return NS(id=cid, type="function", function=NS(name=name, arguments=json.dumps(args)))


def say(text):
    return NS(content=text, tool_calls=None)


def script(*messages):
    """A fake async model: returns the given messages in order (then repeats the last) and keeps what it got."""
    sent = []

    async def create(**kw):
        sent.append({**kw, "messages": list(kw["messages"])})
        return NS(choices=[NS(message=messages[min(len(sent), len(messages)) - 1])])
    create.sent = sent
    return create


def wav(seconds=2.0, rate=16000):
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1), w.setsampwidth(2), w.setframerate(rate)
        w.writeframes(b"\0\0" * int(seconds * rate))
    return buf.getvalue()


ME = Person(id="me", full_name="Sara Haddad", stage="graduate", major="Data Science", skills=["Python", "SQL"],
            experiences=[Experience("Data Analyst Intern", "internship", date(2025, 6, 1), date(2025, 9, 1), "Aspire")],
            projects=["Sales dashboard"], target_roles=["Data Analyst"])
OTHERS = [
    Person(id="p1", full_name="Omar", stage="graduate", skills=["Power BI", "SQL", "Teamwork"],
           experiences=[Experience("Data Analyst", "job", date(2024, 1, 1), None, "Zain")]),
    Person(id="p2", full_name="Lina", stage="graduate", skills=["SQL", "Tableau"],
           experiences=[Experience("BI Analyst", "job", date(2023, 1, 1), None, "Arab Bank")]),
    Person(id="p3", full_name="Ali", stage="graduate", skills=["Java"],
           experiences=[Experience("Software Engineer", "job", date(2023, 1, 1), None, "Orange")]),
    Person(id="p4", full_name="Club", stage="student", skills=["SQL"],
           experiences=[Experience("Data Analyst", "job", date(2023, 1, 1), None, "IEEE Student Branch")]),
]


def session(coach_id="hannah", minutes=10):
    return Session(id="s1", profile_id="me", coach=COACHES[coach_id], role="Data Analyst", minutes=minutes,
                   person=ME, people=[ME, *OTHERS])


# ---------- measures and speech pieces ----------

def test_speaking_measures_count_fillers_and_pace_in_both_languages():
    m = coach.speaking_measures("Umm, so, like, I uh built a dashboard, you know, basically for sales.", 6, "en")
    assert m["fillers"] == 5 and m["filler_words"]["um"] == 1 and m["wpm"] == 130
    a = coach.speaking_measures("امم يعني أنا اشتغلت على مشروع، اه، يعني تحليل بيانات", 5, "ar")
    assert a["filler_words"] == {"يعني": 2, "امم": 1, "اه": 1}
    assert "wpm" not in coach.speaking_measures("Yes.", 1, "en")          # too short to measure speed
    assert coach.pace_label(190, "en") == "fast" and coach.pace_label(140, "en") == "good"
    assert coach.pace_label(95, "ar") == "good" and coach.pace_label(80, "ar") == "slow"


def test_speech_pieces_fit_the_voice_and_the_first_sentence_comes_alone():
    text = ("Hello Sara! I am Hannah, and today we practise for the Data Analyst job. Tell me, what made you choose "
            "data analysis, and what was the first project where you really used it?")
    pieces = speech_chunks(text)
    assert pieces[0] == "Hello Sara!" and len(pieces) == 2 and all(len(p) <= 200 for p in pieces)
    assert all(len(p) <= 200 for p in speech_chunks("word " * 120))
    assert speech_chunks("That's impressive. Which tools did you use in Power BI?Could you say more?") == [
        "That's impressive.", "Which tools did you use in Power BI? Could you say more?"]   # no space after "?"
    assert speech_chunks("It took 2.5 hours, e.g. on Monday.") == ["It took 2.5 hours, e.g. on Monday."]
    ar = speech_chunks("مرحبا سارة! أنا نورة. ما الذي جعلك تختارين تحليل البيانات؟ وما أول مشروع؟")
    assert ar[0] == "مرحبا سارة!" and ar[1].startswith("أنا نورة.")


def test_wav_length():
    assert wav_seconds(wav(2.5)) == pytest.approx(2.5) and wav_seconds(b"not audio") == 0


# ---------- tools and the agent ----------

def test_role_insights_uses_other_members_jobs_not_clubs():
    r = coach.role_insights("Data Analyst", [ME, *OTHERS], "me")
    assert r["members_found"] == 2                       # Omar and Lina; not the candidate, not the club
    assert r["top_skills"][0] == "SQL" and "Teamwork" not in r["top_skills"]
    assert coach.role_insights("Astronaut", OTHERS, "me")["note"]


def test_the_coach_looks_at_the_profile_then_asks_one_spoken_question():
    s = session()
    fake = script(NS(content=None, tool_calls=[call("c1", "get_candidate_profile", {}),
                                               call("c2", "role_insights", {"role": "Data Analyst"})]),
                  say("**Hi Sara!** I'm Hannah. Tell me about your sales dashboard:\n- what did you build?"))
    turn = asyncio.run(interviewer_turn(s, coach_live.JOINED["en"], fake, today=TODAY))
    assert turn.steps == ["get_candidate_profile", "role_insights"]
    assert turn.text == "Hi Sara! I'm Hannah. Tell me about your sales dashboard: what did you build?"   # speakable
    first = fake.sent[0]
    assert first["messages"][0]["role"] == "system" and "Sara" in first["messages"][0]["content"]
    assert first["messages"][1]["content"].startswith("[minute 1 of 10]")
    profile = json.loads(fake.sent[1]["messages"][3]["content"])
    assert profile["skills"] == ["Python", "SQL"] and "Sales dashboard" in profile["projects"]
    assert [m["role"] for m in s.messages] == ["user", "assistant", "tool", "tool", "assistant"]


def test_the_system_prompt_is_the_same_every_turn_so_it_can_be_cached():
    s = session()
    fake = script(say("First question?"), say("Second question?"))
    asyncio.run(interviewer_turn(s, "hello", fake, today=TODAY))
    asyncio.run(interviewer_turn(s, "my answer", fake, today=TODAY))
    a, b = fake.sent[0]["messages"], fake.sent[1]["messages"]
    assert a[0] == b[0] and b[:len(a)] == a                # the second request starts with the first: cache hit


def test_the_coach_decides_to_end_the_interview():
    s = session()
    fake = script(NS(content=None, tool_calls=[call("c1", "end_interview", {"reason": "time is up"})]),
                  say("Thank you Sara, that's all for today. Your report is ready."))
    turn = asyncio.run(interviewer_turn(s, "That's my answer.", fake, today=TODAY))
    assert s.ended and "Thank you" in turn.text


def test_arabic_coach_speaks_arabic_and_has_a_fallback_line():
    s = session("noura")
    assert "Arabic" in coach.system_prompt(s, TODAY)
    turn = asyncio.run(interviewer_turn(s, "مرحبا", script(say("")), today=TODAY))
    assert turn.text == "عذرًا، هل يمكنك أن تعيد ذلك؟"


def test_an_interruption_keeps_only_what_the_candidate_heard():
    s = session()
    asyncio.run(interviewer_turn(s, "hi", script(say("Welcome! Tell me about a project you are proud of.")),
                                 today=TODAY))
    s.transcript.append({"who": "coach", "text": "Welcome! Tell me about a project you are proud of."})
    coach.interrupted(s, "Welcome!")
    assert s.messages[-1]["content"] == "Welcome! [the candidate interrupted you here]"
    assert s.transcript[-1]["text"] == "Welcome!"


# ---------- evaluator and report ----------

def test_the_evaluator_scores_answers_and_skips_greetings():
    s = session()
    good = script(say(json.dumps({"answer": True, "topic": "dashboard project", "relevance": 5, "structure": 9,
                                  "clarity": 4, "evidence": 0, "strength": "Clear goal.", "improve": "Add numbers."})))
    note = asyncio.run(coach.evaluate(s, "Tell me about a project.", "I built a sales dashboard...", good))
    assert note["structure"] == 5 and note["evidence"] == 1 and s.notes == [note]      # scores kept in 1..5
    assert asyncio.run(coach.evaluate(s, "Ready?", "Yes!", script(say('{"answer": false}')))) is None
    assert asyncio.run(coach.evaluate(s, "Q", "A", script(say("not json")))) is None
    assert len(s.notes) == 1


def test_report_averages_scores_and_speech_and_adds_the_models_advice():
    s = session()
    s.notes = [{"relevance": 4, "structure": 3, "clarity": 4, "evidence": 2},
               {"relevance": 5, "structure": 4, "clarity": 4, "evidence": 3}]
    s.speech = [coach.speaking_measures("Umm I think, like, data is fun and useful for teams", 4, "en"),
                coach.speaking_measures("I built a dashboard with Power BI for the sales team at Aspire", 5, "en")]
    advice = say(json.dumps({"summary": "Good start.", "strengths": ["Motivated"], "improve": ["Use STAR"],
                             "next_steps": ["Practise SQL"]}))
    r = asyncio.run(coach.final_report(s, script(advice)))
    assert r["scores"]["relevance"] == 4.5 and r["overall"] == round((4.5 + 3.5 + 4 + 2.5) / 4 * 20)
    assert r["pace"]["label"] in {"good", "slow", "fast"} and r["fillers"]["total"] == 2
    assert r["summary"] == "Good start." and r["next_steps"] == ["Practise SQL"] and s.report is r


def test_ticket_is_signed_expires_and_cannot_be_changed():
    t = coach.sign_ticket("abc", "key", ttl=60)
    assert coach.check_ticket(t, "key") == "abc"
    assert coach.check_ticket(t, "other key") is None
    assert coach.check_ticket(t.replace("abc", "xyz", 1), "key") is None
    assert coach.check_ticket(coach.sign_ticket("abc", "key", ttl=-1), "key") is None
    assert coach.check_ticket("rubbish", "key") is None


# ---------- the live conversation ----------

class FakeVoice:
    def __init__(self, heard=("I built a sales dashboard in Power BI.",), fail_speech=False):
        self.heard, self.fail, self.spoken = list(heard), fail_speech, []

    async def transcribe(self, audio, language, prompt=""):
        await asyncio.sleep(0)
        return self.heard.pop(0) if self.heard else ""

    async def speak(self, text, language, voice):
        if self.fail:
            raise VoiceUnavailable("daily limit")
        self.spoken.append((text, voice))
        return b"RIFF-audio"


def live(model, voice):
    out, saved = [], []

    async def send_json(d):
        out.append(d)

    async def send_bytes(b):
        out.append(b)

    async def save(s, status):
        saved.append(status)
    return coach_live.LiveCoach(session(), send_json, send_bytes, model, voice, save), out, saved


async def settle():
    for _ in range(20):
        await asyncio.sleep(0)


def test_live_turns_greet_listen_answer_and_report():
    evaluation = json.dumps({"answer": True, "topic": "project", "relevance": 4, "structure": 3, "clarity": 4,
                             "evidence": 3, "strength": "Real example.", "improve": "Give the result."})
    model = script(say("Hi Sara! I'm Hannah. Tell me about a project you are proud of."),
                   say("Nice. What was the result for the sales team?"), say(evaluation),   # reply first, score after
                   say(json.dumps({"summary": "Well done."})))
    voice = FakeVoice()

    async def run():
        lc, out, saved = live(model, voice)
        await lc.on_start()
        await lc.task
        await lc.on_audio(wav(3))
        await lc.task
        await settle()
        await lc.on_end()
        return lc, out, saved
    lc, out, saved = asyncio.run(run())
    says = [m for m in out if isinstance(m, dict) and m["type"] == "say"]
    assert says[0] == {"type": "say", "turn": 1, "index": 0, "text": "Hi Sara!", "audio": True}
    assert out[out.index(says[0]) + 1] == b"RIFF-audio"                       # the voice follows its text
    assert {"type": "heard", "text": "I built a sales dashboard in Power BI.",
            "measures": coach.speaking_measures("I built a sales dashboard in Power BI.", 3.0, "en")} in out
    assert voice.spoken[0] == ("Hi Sara!", "hannah")                            # the coach's own voice every time
    assert [t["who"] for t in lc.s.transcript] == ["coach", "candidate", "coach"]
    assert len(lc.s.notes) == 1 and lc.s.notes[0]["question"].startswith("Hi Sara!")
    assert saved == ["finished"] and out[-1]["type"] == "report" and lc.s.report["summary"] == "Well done."


def test_live_switches_to_the_browser_voice_for_the_rest_of_the_session():
    async def run():
        lc, out, _ = live(script(say("Hello! First question?")), FakeVoice(fail_speech=True))
        await lc.on_start()
        await lc.task
        return lc, out
    lc, out = asyncio.run(run())
    assert {"type": "voice", "mode": "browser"} in out and lc.voice_mode == "browser"
    assert all(m["audio"] is False for m in out if isinstance(m, dict) and m["type"] == "say")
    assert not any(isinstance(m, bytes) for m in out)


def test_live_waits_for_the_whole_answer_when_the_candidate_pauses():
    gate = asyncio.Event()
    calls = []

    async def slow_model(**kw):
        calls.append(kw["messages"][-1]["content"])
        if len(calls) == 1:
            await gate.wait()                              # the coach is still thinking...
        return NS(choices=[NS(message=say("Go on, what happened next?"))])

    async def run():
        lc, out, _ = live(slow_model, FakeVoice(heard=["I led the project,", "and we cut costs by 20%."]))
        await lc.on_audio(wav(2))
        await settle()                                     # ...when the candidate goes on talking
        await lc.on_audio(wav(2))
        await lc.task
        return lc
    lc = asyncio.run(run())
    assert calls[-1].endswith("I led the project, and we cut costs by 20%.")    # one answer, not two
    assert lc.s.transcript[0] == {"who": "candidate", "text": "I led the project, and we cut costs by 20%."}


def test_live_interrupt_stops_the_coach_and_ignores_noise():
    async def run():
        lc, out, _ = live(script(say("Hello there! Here is a long question about your projects?")),
                          FakeVoice(heard=["Thank you."]))
        await lc.on_start()
        await lc.task
        await lc.on_interrupt("Hello there!")
        await lc.on_audio(wav(1))                      # Whisper's "Thank you." in silence: ignored
        return lc, out
    lc, out = asyncio.run(run())
    assert lc.s.messages[-1]["content"] == "Hello there! [the candidate interrupted you here]"
    assert not any(isinstance(m, dict) and m["type"] == "heard" for m in out) and not lc.pending


# ---------- API ----------

client = TestClient(main.app)


def set_up(monkeypatch, today=0):
    monkeypatch.setattr(main.settings, "service_key", "secret")
    monkeypatch.setattr(main.settings, "database_url", "postgresql://stub")
    monkeypatch.setattr(main.settings, "groq_api_key", "test")
    monkeypatch.setattr(main.db, "coach_sessions_today", lambda dsn, pid: today)
    monkeypatch.setattr(main.db, "load_members", lambda dsn: [ME, *OTHERS])
    monkeypatch.setattr(main.db, "load_people", lambda dsn: [ME, *OTHERS])
    monkeypatch.setattr(main.db, "create_coach_session", lambda *a: "sess-1")


BODY = {"profile_id": "00000000-0000-0000-0000-000000000001", "coach": "hannah", "role": "Data Analyst", "minutes": 5}


def test_start_checks_the_key_the_coach_and_the_daily_limit(monkeypatch):
    set_up(monkeypatch)
    assert client.post("/coach/sessions", json=BODY).status_code == 401
    h = {"X-Service-Key": "secret"}
    assert client.post("/coach/sessions", json={**BODY, "coach": "nobody"}, headers=h).status_code == 422
    assert client.post("/coach/sessions", json=BODY, headers=h).status_code == 404       # no such account
    admin = Person(id=BODY["profile_id"], full_name="Demo Admin", stage="graduate")
    monkeypatch.setattr(main.db, "load_people", lambda dsn: [ME, admin])                # staff, not a member
    r = client.post("/coach/sessions", json=BODY, headers=h)
    assert r.status_code == 200 and main._coach_waiting.pop(r.json()["session_id"]).person is admin
    set_up(monkeypatch, today=5)
    assert client.post("/coach/sessions", json=BODY, headers=h).status_code == 429
    monkeypatch.setattr(main.settings, "groq_api_key", "")
    assert client.post("/coach/sessions", json=BODY, headers=h).status_code == 503


def test_start_then_the_browser_connects_once_with_its_ticket(monkeypatch):
    set_up(monkeypatch)
    ME_ID = BODY["profile_id"]
    monkeypatch.setattr(main.db, "load_members", lambda dsn: [Person(id=ME_ID, full_name="Sara H", stage="student")])
    r = client.post("/coach/sessions", json=BODY, headers={"X-Service-Key": "secret"})
    assert r.status_code == 200 and r.json()["coach"] == {"id": "hannah", "name": "Hannah", "language": "en",
                                                          "gender": "female"}
    ticket = r.json()["ticket"]
    saved = []

    async def save(s, status):
        saved.append(status)
    monkeypatch.setattr(main, "_save_coach", save)
    monkeypatch.setattr(main, "_coach_clients", lambda: (script(say("Hello Sara! Ready?")), FakeVoice()))
    with pytest.raises(WebSocketDisconnect):          # another web site cannot connect
        with client.websocket_connect(f"/coach/live?ticket={ticket}", headers={"origin": "https://evil.example"}) as ws:
            ws.receive_json()
    with client.websocket_connect(f"/coach/live?ticket={ticket}", headers={"origin": "http://localhost:3000"}) as ws:
        assert ws.receive_json() == {"type": "state", "value": "ready"}
        ws.send_json({"type": "start"})
        got = [ws.receive_json() for _ in range(3)]
        assert [g.get("value") for g in got[:2]] == ["thinking", "speaking"] and got[2]["text"] == "Hello Sara!"
        assert ws.receive_bytes() == b"RIFF-audio"
    assert saved == ["abandoned"]                         # left before answering anything
    with pytest.raises(WebSocketDisconnect):          # the ticket worked once
        with client.websocket_connect(f"/coach/live?ticket={ticket}", headers={"origin": "http://localhost:3000"}) as ws:
            ws.receive_json()
