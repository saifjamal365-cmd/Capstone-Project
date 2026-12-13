"""Admin Assistant: the tools give the right facts, and the agent loop calls tools, asks back and answers.
The model is replaced by a script, so no Groq key is needed."""
import json
from datetime import date
from types import SimpleNamespace as NS

from fastapi.testclient import TestClient

from app import assistant, main
from app.assistant import run, run_tool
from app.matching import Experience, Person

TODAY = date(2026, 12, 9)


def person(pid, name, stage="graduate", major="Data Science and Artificial Intelligence", year=2023, exps=(), skills=()):
    return Person(id=pid, full_name=name, stage=stage, major=major, graduation_year=year,
                  experiences=list(exps), skills=list(skills))


PEOPLE = [
    person("a1", "Abdullah Mohammad", exps=[
        Experience("Data Science Intern", "internship", date(2022, 6, 1), date(2022, 9, 1), "Aspire"),
        Experience("Data Scientist", "job", date(2024, 3, 1), None, "Zain Jordan"),
    ], skills=["Python", "Machine Learning"]),
    person("a2", "Abdullah Khaled", major="Cyber Security", year=2024, exps=[
        Experience("SOC Analyst", "job", date(2024, 8, 1), None, "Arab Bank"),
        Experience("Member", "job", date(2021, 1, 1), None, "IEEE Student Branch"),
    ], skills=["Linux", "Python"]),
    person("s1", "Sara Haddad", stage="student", year=2027, exps=[
        Experience("AI Intern", "internship", date(2026, 7, 1), None, "Aspire"),
    ], skills=["Python"]),
    person("g3", "Omar Nasser", year=2022, exps=[
        Experience("Software Engineer", "job", date(2022, 9, 1), date(2025, 1, 1), "Zain Jordan"),
    ]),
]


# ---------- tools ----------

def test_find_person_lists_every_match_with_what_they_do_now():
    r = run_tool("find_person", {"name": "abdullah"}, PEOPLE)
    assert r["total"] == 2
    a1 = next(p for p in r["people"] if p["id"] == "a1")
    assert a1["now"] == "Data Scientist at Zain Jordan"          # the job, not the old internship
    a2 = next(p for p in r["people"] if p["id"] == "a2")
    assert a2["now"] == "SOC Analyst at Arab Bank"               # the student club is not a job
    assert run_tool("find_person", {"name": "Abdullah Kh"}, PEOPLE)["total"] == 1
    assert run_tool("find_person", {"name": "abdullah", "graduation_year": 2024}, PEOPLE)["people"][0]["id"] == "a2"


def test_find_person_puts_first_name_matches_first():
    people = [person("m1", "Mohammad Abdullah"), *PEOPLE]
    ids = [p["id"] for p in run_tool("find_person", {"name": "Abdullah"}, people)["people"]]
    assert set(ids[:2]) == {"a1", "a2"} and ids[2] == "m1"


def test_find_person_offers_close_spellings():
    r = run_tool("find_person", {"name": "Abdallah Mohamad"}, PEOPLE)
    assert r["total"] == 1 and r["people"][0]["id"] == "a1" and "note" in r
    assert run_tool("find_person", {"name": "Zzzz"}, PEOPLE)["total"] == 0


def test_get_person_and_the_last_job_of_someone_without_one_now():
    r = run_tool("get_person", {"person_id": "a1"}, PEOPLE)
    assert [e["company"] for e in r["experience"]] == ["Zain Jordan", "Aspire"] and r["experience"][0]["to"] == "present"
    assert r["skills"] == ["Python", "Machine Learning"]
    omar = run_tool("get_person", {"person_id": "g3"}, PEOPLE)
    assert omar["now"] is None and omar["last_job"] == "Software Engineer at Zain Jordan (until 2025-01)"
    assert "error" in run_tool("get_person", {"person_id": "nope"}, PEOPLE)


def test_filters_counts_and_skills():
    assert run_tool("count_people", {"company": "zain"}, PEOPLE)["count"] == 1              # works there NOW
    assert run_tool("count_people", {"worked_at": "zain"}, PEOPLE)["count"] == 2            # at any time
    assert run_tool("count_people", {"job_field": "Data & AI"}, PEOPLE)["count"] == 2      # Abdullah M. and Sara
    assert run_tool("search_people", {"has_job": False}, PEOPLE)["total"] == 2              # Sara (intern), Omar (left)
    split = run_tool("count_people", {"group_by": "graduation_year"}, PEOPLE)["groups"]
    assert {g["value"]: g["count"] for g in split} == {"2023": 1, "2024": 1, "2027": 1, "2022": 1}
    skills = run_tool("top_skills", {}, PEOPLE)["skills"]
    assert skills[0] == {"skill": "Python", "people": 3}
    ov = run_tool("overview", {}, PEOPLE)
    assert ov["members"] == 4 and ov["by_stage"]["graduate"] == 3 and "Data & AI" in ov["job_fields"]
    assert "error" in run_tool("delete_everything", {}, PEOPLE)


# ---------- the agent loop ----------

def call(cid, name, args):
    return NS(id=cid, type="function", function=NS(name=name, arguments=json.dumps(args)))


def script(*messages):
    """A fake model: returns the given assistant messages in order and keeps what it was sent."""
    sent = []

    def create(**kw):
        sent.append({**kw, "messages": list(kw["messages"])})      # a copy: the loop keeps adding to the list
        return NS(choices=[NS(message=messages[len(sent) - 1])])
    create.sent = sent
    return create


def test_agent_asks_back_when_a_name_matches_two_people():
    fake = script(
        NS(content=None, tool_calls=[call("c1", "find_person", {"name": "Abdullah"})]),
        NS(content="I found 2 people named Abdullah: Abdullah Mohammad (2023) and Abdullah Khaled (2024). Which one?",
           tool_calls=None),
    )
    r = run([{"role": "user", "content": "Where is Abdullah now?"}], PEOPLE, fake, today=TODAY)
    assert r.text.endswith("Which one?") and r.steps == [{"tool": "find_person", "args": {"name": "Abdullah"},
                                                          "result": "2 found"}]
    tool_msg = fake.sent[1]["messages"][-1]
    assert tool_msg["role"] == "tool" and tool_msg["tool_call_id"] == "c1"
    assert json.loads(tool_msg["content"])["total"] == 2              # the model saw both matches
    assert "9 December 2026" in fake.sent[0]["messages"][0]["content"]


def test_agent_chains_tools_and_reports_who_was_opened():
    fake = script(
        NS(content=None, tool_calls=[call("c1", "find_person", {"name": "Abdullah Mohammad"})]),
        NS(content=None, tool_calls=[call("c2", "get_person", {"person_id": "a1"})]),
        NS(content="He works as a Data Scientist at Zain Jordan since March 2024.", tool_calls=None),
    )
    history = [{"role": "user", "content": "Where is Abdullah now?"},
               {"role": "assistant", "content": "Which Abdullah?"},
               {"role": "user", "content": "Abdullah Mohammad"}]
    r = run(history, PEOPLE, fake, today=TODAY)
    assert [s["tool"] for s in r.steps] == ["find_person", "get_person"]
    assert r.people == [{"id": "a1", "name": "Abdullah Mohammad"}] and "Zain" in r.text
    assert fake.sent[0]["messages"][1:-1] == history                   # the whole chat is sent, after the rules
    assert fake.sent[0]["messages"][-1]["role"] == "system"            # then the language to answer in


def test_agent_must_answer_after_too_many_steps_and_survives_bad_arguments():
    bad = NS(id="x", type="function", function=NS(name="count_people", arguments="{not json"))
    fake = script(*[NS(content=None, tool_calls=[bad])] * 2, NS(content="Here is what I found.", tool_calls=None))
    r = run([{"role": "user", "content": "How many?"}], PEOPLE, fake, today=TODAY, max_steps=2)
    assert r.text == "Here is what I found." and fake.sent[-1]["tool_choice"] == "none"
    assert all(s["result"] == "not found" for s in r.steps)


# ---------- the API ----------

client = TestClient(main.app)
ADMIN = "00000000-0000-0000-0000-0000000000aa"


def test_api_checks_key_setup_admin_and_logs(monkeypatch):
    monkeypatch.setattr(main.settings, "service_key", "secret")
    monkeypatch.setattr(main.settings, "database_url", "postgresql://stub")
    body = {"admin_id": ADMIN, "messages": [{"role": "user", "content": "Where is Abdullah now?"}]}
    h = {"X-Service-Key": "secret"}
    assert client.post("/assistant/chat", json=body).status_code == 401
    monkeypatch.setattr(main.settings, "groq_api_key", "")
    assert client.post("/assistant/chat", json=body, headers=h).status_code == 503
    monkeypatch.setattr(main.settings, "groq_api_key", "test")
    monkeypatch.setattr(main.db, "is_admin", lambda dsn, pid: False)
    assert client.post("/assistant/chat", json=body, headers=h).status_code == 403
    monkeypatch.setattr(main.db, "is_admin", lambda dsn, pid: True)
    monkeypatch.setattr(main.db, "load_members", lambda dsn: PEOPLE)
    logged = []
    monkeypatch.setattr(main.db, "save_assistant_log", lambda dsn, a, q, s: logged.append((a, q, s)))
    monkeypatch.setattr(main, "_chat_create", lambda: script(
        NS(content=None, tool_calls=[call("c1", "find_person", {"name": "Abdullah"})]),
        NS(content="Which Abdullah?", tool_calls=None)))
    r = client.post("/assistant/chat", json=body, headers=h)
    assert r.status_code == 200 and r.json()["reply"] == "Which Abdullah?" and r.json()["steps"][0]["tool"] == "find_person"
    assert logged == [(ADMIN, "Where is Abdullah now?", r.json()["steps"])]
    last_is_answer = {**body, "messages": [*body["messages"], {"role": "assistant", "content": "Which?"}]}
    assert client.post("/assistant/chat", json=last_is_answer, headers=h).status_code == 422


def test_api_turns_a_rate_limit_into_429(monkeypatch):
    monkeypatch.setattr(main.settings, "service_key", "secret")
    monkeypatch.setattr(main.settings, "database_url", "postgresql://stub")
    monkeypatch.setattr(main.settings, "groq_api_key", "test")
    monkeypatch.setattr(main.db, "is_admin", lambda dsn, pid: True)
    monkeypatch.setattr(main.db, "load_members", lambda dsn: PEOPLE)

    class Busy(Exception):
        status_code = 429

    def create(**kw):
        raise Busy("rate limited")
    monkeypatch.setattr(main, "_chat_create", lambda: create)
    body = {"admin_id": ADMIN, "messages": [{"role": "user", "content": "Hi"}]}
    assert client.post("/assistant/chat", json=body, headers={"X-Service-Key": "secret"}).status_code == 429


def test_every_tool_has_a_valid_schema():
    names = [t["function"]["name"] for t in assistant.TOOLS]
    assert len(names) == len(set(names)) == 6
    for t in assistant.TOOLS:
        params = t["function"]["parameters"]
        assert params["type"] == "object" and set(params["required"]) <= set(params["properties"])


# ---------- names in other spellings, notes and retries ----------

SAIFS = [person("n1", "Saif Damra"), person("n2", "Seif Hamadah", stage="student"), person("n3", "Sayf Ali"),
         person("n4", "Omar Saifan"), person("n5", "Safa Nasser"), person("n6", "Sufyan Hadi")]


def test_find_person_understands_arabic_and_other_spellings():
    found = run_tool("find_person", {"name": "سيف"}, SAIFS)
    assert {p["name"] for p in found["people"]} == {"Saif Damra", "Seif Hamadah", "Sayf Ali"}
    assert found["total"] == 3 and all(p["match"] == "similar spelling" for p in found["people"])
    found = run_tool("find_person", {"name": "Saif"}, SAIFS)
    assert [p["name"] for p in found["people"]][:2] == ["Saif Damra", "Omar Saifan"]   # as written first
    assert {p["name"] for p in found["people"]} == {"Saif Damra", "Omar Saifan", "Seif Hamadah", "Sayf Ali"}
    assert "Include them" in found["note"]                                              # Safa and Sufyan are not Saif
    assert [p["name"] for p in run_tool("find_person", {"name": "سيف حمادة"}, SAIFS)["people"]] == ["Seif Hamadah"]


def test_spellings_that_sound_alike():
    alike = [("محمد", "Mohammad"), ("Muhammed", "Mohamed"), ("عبدالله", "Abdullah"), ("Abdalla", "Abdullah"),
             ("حمادة", "Hamadah"), ("خالد", "Khaled"), ("علي", "Ali"), ("Abdel", "Abdelrahman"),
             ("يوسف", "Yousef"), ("Yousif", "Yusuf"), ("وائل", "Wael"), ("أيمن", "Ayman")]
    different = [("Saif", "Safa"), ("Saif", "Sufyan"), ("Ahmad", "Mohammad"), ("سيف", "Saifan"),
                 ("Saif", "Yousef"), ("سيف", "يوسف"), ("سيف", "Yousif")]
    assert all(assistant._sounds_alike(a, b) for a, b in alike)
    assert not any(assistant._sounds_alike(a, b) for a, b in different)


def test_name_search_lists_many_matches_and_says_how_many():
    many = [person(f"m{i}", f"Mohammad Person{i}") for i in range(20)]
    found = run_tool("find_person", {"name": "محمد"}, many)
    assert found["total"] == 20 and found["shown"] == len(found["people"]) == assistant.NAME_LIMIT
    assert "family name" in found["note_more"]


def test_answers_keep_hidden_notes_that_the_next_question_sees():
    fake = script(NS(content=None, tool_calls=[call("c1", "find_person", {"name": "Saif"})]),
                  NS(content="I found 4 people named Saif. Which one?", tool_calls=None))
    r = run([{"role": "user", "content": "Where is Saif?"}], SAIFS, fake, today=TODAY)
    assert r.notes.startswith("find_person(name=Saif) -> 4 found [Saif Damra=n1, Omar Saifan=n4")
    fake = script(NS(content="Saif Damra is a graduate.", tool_calls=None))
    run([{"role": "user", "content": "Where is Saif?"}, {"role": "assistant", "content": r.text, "notes": r.notes},
         {"role": "user", "content": "Saif Damra"}], SAIFS, fake, today=TODAY)
    sent = fake.sent[0]["messages"]
    assert sent[2] == {"role": "assistant", "content": r.text + f"\n\n[Notes: {r.notes}]"}
    assert all(set(m) == {"role", "content"} for m in sent[1:])


def test_a_rejected_tool_call_is_retried_once_with_the_reason():
    calls = []

    def create(**kw):
        calls.append(kw)
        if len(calls) == 1:
            raise RuntimeError("Error code: 400 - Tool call validation failed: /stage expected string, got null")
        return NS(choices=[NS(message=NS(content="There are 4 people.", tool_calls=None))])
    r = run([{"role": "user", "content": "How many?"}], PEOPLE, create, today=TODAY)
    assert r.text == "There are 4 people." and "rejected" in calls[1]["messages"][-1]["content"]

    def other(**kw):
        raise RuntimeError("rate limited")
    try:
        run([{"role": "user", "content": "How many?"}], PEOPLE, other, today=TODAY)
        raise AssertionError("other errors must not be swallowed")
    except RuntimeError as e:
        assert "rate limited" in str(e)


def test_optional_tool_fields_may_be_null():
    for t in assistant.TOOLS:
        params = t["function"]["parameters"]
        for name, prop in params["properties"].items():
            if name not in params["required"]:
                assert "null" in prop["type"] and (None in prop["enum"] if "enum" in prop else True)
    assert run_tool("count_people", {"stage": None, "major": None}, PEOPLE)["count"] == 4


def test_notes_handle_tools_whose_people_is_a_number_and_majors_skip_unknown():
    many = [*PEOPLE, person("u1", "No Major", major=None)]
    out = run_tool("count_people", {"group_by": "major"}, many)
    assert out["different_values"] == 2 and {"value": "unknown", "count": 1} in out["groups"]
    fake = script(NS(content=None, tool_calls=[call("c1", "top_skills", {"limit": 2})]),
                  NS(content="Python is the most common skill.", tool_calls=None))
    r = run([{"role": "user", "content": "Top skills?"}], PEOPLE, fake, today=TODAY)
    assert r.notes == "top_skills(limit=2) -> 2 skills"


# ---------- no internal names in answers; the admin's language ----------

def test_internal_names_are_rewritten_out_of_the_answer():
    leaked = "6 interns were hired by the company they interned at (first_job_at_internship_company = true)."
    fake = script(NS(content=leaked, tool_calls=None),
                  NS(content="6 interns were hired by the company where they interned.", tool_calls=None))
    r = run([{"role": "user", "content": "How many interns got hired by their internship company?"}], PEOPLE, fake,
            today=TODAY)
    assert r.text == "6 interns were hired by the company where they interned."
    ask = fake.sent[1]["messages"][-1]["content"]
    assert "first_job_at_internship_company" in ask and "English" in ask and fake.sent[1]["tool_choice"] == "none"
    assert r.notes.endswith("answer rewritten without internal names")


def test_names_left_after_the_rewrite_become_plain_words():
    fake = script(NS(content="Found them with query_data (has_job = true).", tool_calls=None),
                  NS(content="I used `members` where has_job = true.", tool_calls=None))
    r = run([{"role": "user", "content": "Who has a job?"}], PEOPLE, fake, today=TODAY)
    assert not assistant._internal_names(r.text) and "has job" in r.text and "`" not in r.text
    clean = "Saif Damra works at Zain Jordan (since March 2024)."
    assert assistant._internal_names(clean) == [] and assistant._plain(clean) == clean


def test_the_answer_language_follows_the_latest_question():
    assert assistant._language("Howmany canditates get the job directly after the intern") == "English"
    assert assistant._language("وين سيف حاليا") == "Arabic"
    assert assistant._language("شو مهارات Saif Hamadah؟") == "Arabic"
    assert assistant._language("Where is سيف now?") == "English"
    fake = script(NS(content="Hi", tool_calls=None))
    run([{"role": "user", "content": "وين سيف"}, {"role": "assistant", "content": "..."},
         {"role": "user", "content": "How many graduates?"}], PEOPLE, fake, today=TODAY)
    assert "is in English" in fake.sent[0]["messages"][-1]["content"]
