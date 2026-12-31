import sqlite3
from pathlib import Path

from loader.d1 import BudgetReached, Result
from loader.mfnav import DayPage, NavRow

MIGRATION = Path(__file__).parents[2] / "migrations" / "0001_init.sql"


class LocalDb:
    """Same interface as loader.d1.D1, backed by SQLite and the real migration."""

    def __init__(self, max_writes=1_000_000):
        self.db = sqlite3.connect(":memory:")
        self.db.executescript(MIGRATION.read_text(encoding="utf-8"))
        self.max_writes, self.written = max_writes, 0

    def run(self, sql, params=()):
        is_read = sql.lstrip().upper().startswith("SELECT")
        if not is_read and self.written >= self.max_writes:
            raise BudgetReached
        before = self.db.total_changes
        cursor = self.db.execute(sql, params)
        names = [c[0] for c in cursor.description or []]
        rows = [dict(zip(names, r)) for r in cursor.fetchall()]
        self.db.commit()
        changed = self.db.total_changes - before
        self.written += changed
        return Result(rows, 0, changed)

    def all(self, sql, *params):
        return [tuple(r.values()) for r in self.run(sql, params).rows]


def row(code=120465, nav=10.0, date="2026-12-30", name="Axis Large Cap Fund - Direct Plan - Growth"):
    return NavRow(code, name, "Axis Mutual Fund", "Equity Scheme: Large Cap Fund", None, nav, date)


def day(date, rows, received=None, total=None):
    received = len(rows) if received is None else received
    return DayPage(date, received if total is None else total, received, rows)
