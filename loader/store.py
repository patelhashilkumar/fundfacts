"""The SQL that writes funds and history.

Each batch travels as one JSON parameter, so outside text is never pasted into SQL
and D1's limit of 100 parameters does not matter.
"""

import csv
import json
import re
from datetime import UTC, datetime
from pathlib import Path

from loader import mfnav
from loader.checks import FULL_DAY_MIN_ROWS
from loader.mfnav import NavRow

MAX_PARAM_BYTES = 1_500_000  # D1 allows 2 MB
ACTIVE_DAYS = 10
BULK_LOOKUP_ABOVE = 200
ALIASES = Path(__file__).with_name("aliases.csv")
UNKNOWN = ("unknown", "unknown")

UPSERT_FUNDS = """
INSERT INTO funds (code, name, fund_house, category, plan, option, isin, nav, nav_date)
SELECT value->>0, value->>1, value->>2, value->>3, value->>4, value->>5, value->>6, value->>7, value->>8
FROM json_each(?1) WHERE true
ON CONFLICT(code) DO UPDATE SET
  aliases = CASE WHEN excluded.name <> funds.name
                 THEN trim(funds.aliases || ' | ' || funds.name, ' |') ELSE funds.aliases END,
  name = excluded.name, category = excluded.category,
  nav = excluded.nav, nav_date = excluded.nav_date
WHERE excluded.nav_date > funds.nav_date
   OR (excluded.nav_date = funds.nav_date AND excluded.nav <> funds.nav)
"""

INSERT_HISTORY = """
INSERT INTO nav_history (code, nav_date, nav)
SELECT f.code, ?2, j.value->>1
FROM json_each(?1) AS j JOIN funds AS f ON f.code = j.value->>0
WHERE f.option = 'growth'
ON CONFLICT(code, nav_date) DO UPDATE SET nav = excluded.nav WHERE excluded.nav <> nav_history.nav
"""

SET_KINDS = """
UPDATE funds SET plan = j.value->>1, option = j.value->>2
FROM json_each(?1) AS j WHERE funds.code = j.value->>0
"""

# The last of these words in a name states its option. "Growth" counts only where an option can stand,
# because "Example Growth Fund" is just a name.
OPTION_WORDS = re.compile(r"\b(?:(?P<growth>growth)(?=\s*(?:plan|option|[-–()/]|$))"
                          r"|(?P<idcw>idcw|dividend(?!\s+yield)|payout|income distribution)"
                          r"|(?P<other>bonus))\b", re.IGNORECASE)
PLAN = re.compile(r"\b(direct|regular)\b", re.IGNORECASE)

ADD_ALIAS = """
UPDATE funds SET aliases = trim(aliases || ' | ' || ?2, ' |')
WHERE code = CAST(?1 AS INTEGER) AND name <> ?2 AND instr(aliases, ?2) = 0
"""


def batches(items: list[list]):
    """JSON arrays, each below the parameter size limit."""
    batch, size = [], 2
    for item in items:
        text = json.dumps(item, ensure_ascii=False)
        length = len(text.encode()) + 1
        if batch and size + length > MAX_PARAM_BYTES:
            yield f"[{','.join(batch)}]"
            batch, size = [], 2
        batch.append(text)
        size += length
    if batch:
        yield f"[{','.join(batch)}]"


def upsert_funds(db, rows: list[NavRow], kinds: dict[int, tuple[str, str]]) -> int:
    items = [[r.code, r.name, r.fund_house, r.category, *kinds.get(r.code, UNKNOWN), r.isin, r.nav, r.nav_date]
             for r in rows]
    return sum(db.run(UPSERT_FUNDS, [batch]).rows_written for batch in batches(items))


def insert_history(db, rows: list[NavRow], nav_date: str) -> int:
    items = [[r.code, r.nav] for r in rows]
    return sum(db.run(INSERT_HISTORY, [batch, nav_date]).rows_written for batch in batches(items))


def known_codes(db) -> set[int]:
    return {r["code"] for r in db.run("SELECT code FROM funds").rows}


def resolve_kinds(client, rows: list[NavRow], known: set[int]) -> dict[int, tuple[str, str]]:
    """Plan and option for funds that are not stored yet."""
    new = {r.code for r in rows} - known
    if len(new) > BULK_LOOKUP_ABOVE:
        catalogue = mfnav.fetch_catalogue(client)
        return {code: catalogue.get(code, UNKNOWN) for code in new}
    return {code: mfnav.fetch_one(client, code) for code in sorted(new)}


def kind_from_name(name: str) -> tuple[str, str]:
    """Plan and option as the name states them."""
    plan = PLAN.search(name)
    words = [match.lastgroup for match in OPTION_WORDS.finditer(name)]
    return plan.group(1).lower() if plan else "unknown", words[-1] if words else "unknown"


def fix_kinds(db) -> int:
    """The source leaves some funds unlabelled and calls a few payout plans growth. Trust the name there.

    An IDCW label is never changed: refusing a return is safer than showing a wrong one.
    """
    fixes = []
    for fund in db.run("SELECT code, name, plan, option FROM funds WHERE option <> 'idcw'").rows:
        plan, option = kind_from_name(fund["name"])
        if option not in ("unknown", fund["option"]):
            fixes.append([fund["code"], plan if fund["plan"] == "unknown" else fund["plan"], option])
    return sum(db.run(SET_KINDS, [batch]).rows_written for batch in batches(fixes))


def add_aliases(db, pairs: list[tuple[int, str]]) -> None:
    for code, old_name in pairs:
        db.run(ADD_ALIAS, [str(code), old_name])


def read_aliases() -> list[tuple[int, str]]:
    with ALIASES.open(encoding="utf-8", newline="") as file:
        return [(int(r["code"]), r["old_name"]) for r in csv.DictReader(file)]


def month_end_date(counts: dict[str, int]) -> str | None:
    full = [date for date, count in counts.items() if count >= FULL_DAY_MIN_ROWS]
    return max(full, default=None)


def baseline(db) -> int | None:
    rows = db.run("SELECT rows_seen FROM load_runs WHERE kind = 'daily' AND status = 'ok' "
                  f"AND rows_seen >= {FULL_DAY_MIN_ROWS} ORDER BY nav_date DESC, id DESC LIMIT 1").rows
    return rows[0]["rows_seen"] if rows else None


def last_full_day(db) -> str | None:
    return db.run("SELECT MAX(nav_date) AS day FROM load_runs WHERE kind = 'daily' AND status = 'ok' "
                  f"AND rows_seen >= {FULL_DAY_MIN_ROWS}").rows[0]["day"]


def fund_counts(db, latest_full_day: str) -> tuple[int, int]:
    counts = db.run(f"SELECT COUNT(*) AS total, COALESCE(SUM(nav_date >= date(?1, '-{ACTIVE_DAYS} day')), 0) "
                    "AS active FROM funds", [latest_full_day]).rows[0]
    return counts["total"], counts["active"]


def record_run(db, *, kind: str, nav_date: str, rows_seen: int, rows_written: int, status: str,
               counts: tuple[int, int]) -> None:
    db.run("INSERT INTO load_runs (kind, nav_date, rows_seen, rows_written, status, funds_total, "
           "funds_active, finished_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
           [kind, nav_date, str(rows_seen), str(rows_written), status, str(counts[0]), str(counts[1]),
            datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")])
