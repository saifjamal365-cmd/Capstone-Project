"""Admin Assistant community data: the SQL checks, how results reach the model, and the agent wiring.

The database parts are faked, so these run anywhere. The real read-only role is tested in two places:
backend/supabase/tests/rls_test.sql (CI), and test_real_database_blocks_everything_but_the_views below, which runs
when ASSISTANT_TEST_DATABASE_URL points at a database signed in as assistant_reader (for example local Supabase).
"""
import json
import os
from datetime import date, datetime
from decimal import Decimal
from types import SimpleNamespace as NS
from uuid import UUID

import pytest

from app import assistant, community, main
from app.assistant import run
from app.community import CommunityData, SqlRejected, check_sql, pack

TODAY = date(2026, 12, 13)


# ---------- the SQL check ----------

@pytest.mark.parametrize("sql", [
    "select 1", "SELECT count(*) FROM members;", "  with t as (select 1) select * from t  ;  ",
    "-- unanswered questions\nselect title from questions", "/* by month */ select 1", "(select 1) union (select 2)",
])
def test_one_select_is_accepted(sql):
    assert not check_sql(sql).endswith(";")


@pytest.mark.parametrize("sql, says", [
    ("", "empty"), ("delete from members", "Only SELECT"), ("update members set stage = 'x'", "Only SELECT"),
    ("select 1; drop table members", "exactly one"), ("insert into companies values (1)", "Only SELECT"),
    ("-- select\ndelete from members", "Only SELECT"), ("select " + "1," * 4000 + "1", "too long"),
])
def test_anything_else_is_rejected_with_a_clear_reason(sql, says):
    with pytest.raises(SqlRejected, match=says):
        check_sql(sql)


# ---------- results ----------

def test_values_become_plain_json():
    rows = [(UUID(int=1), Decimal("2.50"), Decimal("3"), date(2026, 1, 1), datetime(2026, 1, 1, 9, 30), ["a"], None,
             "x" * 1000, 0.123456)]
    r = pack(["id", "avg", "n", "day", "at", "tags", "empty", "long", "f"], rows, more=False)
    row = r["rows"][0]
    assert row[:7] == ["00000000-0000-0000-0000-000000000001", 2.5, 3, "2026-01-01", "2026-01-01T09:30:00", ["a"], None]
    assert len(row[7]) == community.MAX_CELL + 1 and row[8] == 0.1235
    assert r["row_count"] == 1 and r["truncated"] is False and "note" not in r
    json.dumps(r)


def test_big_results_are_cut_and_say_so():
    r = pack(["text"], [("y" * 350,)] * 200, more=True)
    assert r["truncated"] and "note" in r and r["row_count"] < 200
    assert len(json.dumps(r["rows"])) <= community.MAX_RESULT


# ---------- the agent ----------

class FakeData:
    def __init__(self):
        self.queries = []

    def describe(self):
        return {"views": {"questions": {"about": "Community questions.", "columns": "question_id uuid; title text"}}}

    def query(self, sql):
        self.queries.append(sql)
        return {"columns": ["member_id", "full_name", "answers"],
                "rows": [["m1", "Demo Graduate", 7], ["m2", "Demo Intern", 3]], "row_count": 2, "truncated": False}


def call(cid, name, args):
    return NS(id=cid, type="function", function=NS(name=name, arguments=json.dumps(args)))


def script(*replies):
    sent, it = [], iter(replies)

    def create(**kw):
        sent.append({**kw, "messages": list(kw["messages"])})
        return NS(choices=[NS(message=next(it))])
    create.sent = sent
    return create


def test_data_tools_and_rules_only_when_the_data_is_set_up():
    fake = script(NS(content="Hi", tool_calls=None))
    run([{"role": "user", "content": "Hi"}], [], fake, today=TODAY)
    assert [t["function"]["name"] for t in fake.sent[0]["tools"]] == [t["function"]["name"] for t in assistant.TOOLS]
    assert "query_data" not in fake.sent[0]["messages"][0]["content"]
    fake = script(NS(content="Hi", tool_calls=None))
    run([{"role": "user", "content": "Hi"}], [], fake, today=TODAY, data=FakeData())
    names = [t["function"]["name"] for t in fake.sent[0]["tools"]]
    assert names[-1] == "query_data" and len(names) == 7          # the data map is in the instructions
    rules = fake.sent[0]["messages"][0]["content"]
    assert "anonymous question" in rules and "13 December 2026" in rules
    assert "- questions: Community questions." in rules and "question_id uuid" in rules


def test_describe_tool_comes_back_when_the_data_map_cannot_be_read():
    class NoMap(FakeData):
        def describe(self):
            return {"error": "The community data is not available right now."}
    fake = script(NS(content="Hi", tool_calls=None))
    run([{"role": "user", "content": "Hi"}], [], fake, today=TODAY, data=NoMap())
    assert [t["function"]["name"] for t in fake.sent[0]["tools"]][-2:] == ["describe_data", "query_data"]


def test_agent_describes_queries_and_links_the_people_it_names():
    data = FakeData()
    sql = "select m.member_id, m.full_name, count(*) as answers from answers a join members m on m.member_id = a.author_id group by 1, 2 order by 3 desc limit 2"
    fake = script(
        NS(content=None, tool_calls=[call("c1", "describe_data", {})]),
        NS(content=None, tool_calls=[call("c2", "query_data", {"purpose": "Members with the most answers", "sql": sql})]),
        NS(content="Demo Graduate answered the most questions (7), then Demo Intern (3).", tool_calls=None),
    )
    r = run([{"role": "user", "content": "Who answers the most questions?"}], [], fake, today=TODAY, data=data)
    assert data.queries == [sql]
    assert r.steps == [{"tool": "describe_data", "args": {}, "result": "1 views"},
                       {"tool": "query_data", "args": {"purpose": "Members with the most answers", "sql": sql},
                        "result": "2 rows"}]
    assert r.people == [{"id": "m1", "name": "Demo Graduate"}, {"id": "m2", "name": "Demo Intern"}]
    seen = json.loads(fake.sent[2]["messages"][-1]["content"])
    assert seen["rows"][0] == ["m1", "Demo Graduate", 7]


def test_query_errors_go_back_to_the_model_so_it_can_fix_them():
    class Broken(FakeData):
        def query(self, sql):
            return {"error": 'SQL error: column "email" does not exist'}
    fake = script(
        NS(content=None, tool_calls=[call("c1", "query_data", {"purpose": "Emails", "sql": "select email from members"})]),
        NS(content="Emails are not part of the data I can see.", tool_calls=None),
    )
    r = run([{"role": "user", "content": "List member emails"}], [], fake, today=TODAY, data=Broken())
    assert r.steps[0]["result"] == "query error" and "email" in fake.sent[1]["messages"][-1]["content"]


def test_data_tools_have_valid_schemas():
    for t in assistant.DATA_TOOLS:
        params = t["function"]["parameters"]
        assert params["type"] == "object" and set(params["required"]) <= set(params["properties"])


# ---------- the service wiring ----------

def test_service_turns_the_data_on_only_with_its_own_database_url(monkeypatch):
    monkeypatch.setattr(main.settings, "assistant_database_url", "")
    assert main._community() is None
    monkeypatch.setattr(main.settings, "assistant_database_url", "postgresql://assistant_reader@db/x")
    d = main._community()
    assert isinstance(d, CommunityData) and d.dsn.startswith("postgresql://assistant_reader") and main._community() is d


def test_an_unreachable_database_is_a_plain_message():
    d = CommunityData("postgresql://assistant_reader:x@127.0.0.1:1/none")
    assert d.query("select 1") == {"error": "The community data is not available right now."}
    assert d.describe() == {"error": "The community data is not available right now."}


# ---------- the real database (optional) ----------

REAL = os.environ.get("ASSISTANT_TEST_DATABASE_URL")


@pytest.mark.skipif(not REAL, reason="set ASSISTANT_TEST_DATABASE_URL to a database signed in as assistant_reader")
def test_real_database_blocks_everything_but_the_views():
    d = CommunityData(REAL)
    views = d.describe()["views"]
    assert {"members", "career_paths", "questions", "events", "message_activity", "coach_usage"} <= set(views)
    member_columns = {c.split()[0] for c in views["members"]["columns"].split("; ")}
    assert "full_name" in member_columns and not member_columns & {"university_email", "verified_alt_email", "location"}
    assert "row_count" in d.query("select stage, count(*) from members group by stage")
    for sql, says in [
        ("select body from public.messages", "permission denied"),
        ("select * from public.profiles", "permission denied"),
        ("select * from auth.users", "permission denied"),
        ("select set_config('role', 'postgres', false)", "permission denied"),
        ("select query_to_xml('select body from public.messages', true, true, '')", "permission denied"),
        ("select pg_read_file('/etc/passwd')", "permission denied"),
        ("select pg_sleep(4)", "too long"),
        ("with x as (delete from members returning 1) select * from x", "read-only|permission denied"),
    ]:
        error = d.query(sql).get("error", "")
        assert any(part in error for part in says.split("|")), (sql, error)
