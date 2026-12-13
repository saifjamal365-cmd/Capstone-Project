"""Community data for the Admin Assistant: one read-only SQL query at a time over privacy-safe views.

The people tools in assistant.py answer questions about people and careers. Everything else on the platform
(questions and answers, posts, events, resources, referrals, company tips, mentoring, activity over time) is
reached through two more tools:

  describe_data   the views the assistant may read, with what each column means (from the database comments)
  query_data      runs one SELECT that the model writes, and returns at most MAX_ROWS rows

Safety does not depend on the model behaving. The service signs in to the database as "assistant_reader"
(ASSISTANT_DATABASE_URL), a role that can read only the views in the "assistant" schema (migration
20261213000003_assistant_data.sql). Those views leave out private things: emails, message text, who talks to whom,
who practised with the Interview Coach, and who asked an anonymous question. The role's transactions are
read-only and every statement stops after 3 seconds. The checks below only give the model clearer errors.
"""
from __future__ import annotations

import json
import re
import time
from datetime import date, datetime
from decimal import Decimal
from uuid import UUID

import psycopg

MAX_ROWS = 200            # rows a query returns to the model
MAX_CELL = 400            # characters of one text value
MAX_RESULT = 20000        # characters of the whole result (JSON)
MAX_SQL = 6000
DESCRIBE_TTL = 600        # seconds the view list is kept

_LEADING_COMMENTS = re.compile(r"^\s*(?:--[^\n]*(?:\n|$)\s*|/\*.*?\*/\s*)*", re.S)

DESCRIBE_SQL = """
select c.relname, coalesce(obj_description(c.oid, 'pg_class'), ''), a.attname,
       format_type(a.atttypid, a.atttypmod), coalesce(col_description(c.oid, a.attnum), '')
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
 where n.nspname = 'assistant' and c.relkind = 'v'
 order by c.relname, a.attnum
"""


class SqlRejected(ValueError):
    """The text is not one read-only query."""


def check_sql(sql: str) -> str:
    """Returns the query without a trailing semicolon, or raises SqlRejected with a message for the model."""
    text = (sql or "").strip()
    if not text:
        raise SqlRejected("The query is empty.")
    if len(text) > MAX_SQL:
        raise SqlRejected(f"The query is too long (over {MAX_SQL} characters). Make it simpler.")
    text = text.rstrip().rstrip(";").rstrip()
    if ";" in text:
        raise SqlRejected("Send exactly one query (no semicolons inside it).")
    start = _LEADING_COMMENTS.sub("", text).lstrip("(").lstrip().lower()
    if not (start.startswith("select") or start.startswith("with")):
        raise SqlRejected("Only SELECT queries (or WITH ... SELECT) are allowed. The data is read-only.")
    return text


def _cell(v):
    if v is None or isinstance(v, (bool, int)):
        return v
    if isinstance(v, float):
        return round(v, 4)
    if isinstance(v, Decimal):
        f = float(v)
        return int(f) if f.is_integer() else round(f, 4)
    if isinstance(v, (datetime, date)):
        return v.isoformat()
    if isinstance(v, UUID):
        return str(v)
    if isinstance(v, (list, tuple)):
        return [_cell(x) for x in v]
    if isinstance(v, dict):
        return {k: _cell(x) for k, x in v.items()}
    s = str(v)
    return s if len(s) <= MAX_CELL else s[:MAX_CELL] + "…"


def pack(columns: list[str], rows: list[tuple], more: bool) -> dict:
    """The result as the model sees it: columns, rows (lists), and whether rows were left out."""
    out = [[_cell(v) for v in r] for r in rows]
    truncated = more
    while out and len(json.dumps(out, ensure_ascii=False, default=str)) > MAX_RESULT:
        out = out[: max(1, len(out) * 2 // 3)] if len(out) > 1 else []
        truncated = True
    result = {"columns": columns, "rows": out, "row_count": len(out), "truncated": truncated}
    if truncated:
        result["note"] = ("Not all rows are shown. Use count/group by for totals, or order by and limit for a "
                          "shorter list.")
    return result


class CommunityData:
    """Read-only access through the assistant_reader role."""

    def __init__(self, dsn: str) -> None:
        self.dsn = dsn
        self._described: tuple[float, dict] | None = None

    def _connect(self) -> psycopg.Connection:
        conn = psycopg.connect(self.dsn, connect_timeout=5, prepare_threshold=None)
        conn.read_only = True
        return conn

    def describe(self) -> dict:
        if self._described and time.monotonic() - self._described[0] < DESCRIBE_TTL:
            return self._described[1]
        try:
            with self._connect() as conn:
                rows = conn.execute(DESCRIBE_SQL).fetchall()
        except psycopg.Error:
            return {"error": "The community data is not available right now."}
        views: dict[str, dict] = {}
        for view, about, col, kind, note in rows:
            v = views.setdefault(view, {"about": about, "columns": []})
            v["columns"].append(f"{col} {kind}" + (f" ({note})" if note else ""))
        result = {"views": {name: {"about": v["about"], "columns": "; ".join(v["columns"])} for name, v in views.items()},
                  "how": "Query these views by name with query_data (PostgreSQL). Join members on member_id "
                         "(author_id, requester_id, referrer_id, posted_by and uploaded_by are member ids too)."}
        self._described = (time.monotonic(), result)
        return result

    def query(self, sql: str) -> dict:
        try:
            text = check_sql(sql)
        except SqlRejected as e:
            return {"error": str(e)}
        try:
            conn = self._connect()
        except psycopg.Error:
            return {"error": "The community data is not available right now."}
        try:
            with conn, conn.cursor() as cur:
                cur.execute("set local statement_timeout = 3000")
                cur.execute(text)
                if cur.description is None:
                    return {"error": "The query returned no table."}
                columns = [d.name for d in cur.description]
                rows = cur.fetchmany(MAX_ROWS + 1)
                conn.rollback()
        except psycopg.errors.QueryCanceled:
            return {"error": "The query took too long (over 3 seconds). Make it simpler or add filters."}
        except psycopg.Error as e:
            diag = getattr(e, "diag", None)
            message = (diag.message_primary if diag and diag.message_primary else str(e)).strip()
            hint = diag.message_hint if diag and diag.message_hint else ""
            return {"error": f"SQL error: {message}" + (f" Hint: {hint}" if hint else "")}
        finally:
            conn.close()
        return pack(columns, rows[:MAX_ROWS], len(rows) > MAX_ROWS)
