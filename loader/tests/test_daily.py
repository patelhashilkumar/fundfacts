import pytest

from loader import backfill, daily, mfnav, store
from loader.tests.fakes import LocalDb, day, row


@pytest.fixture
def source(monkeypatch):
    """A fake source: pages by date. Unlisted dates are empty."""
    pages = {}
    monkeypatch.setattr(mfnav, "latest_date", lambda c: max(pages))
    monkeypatch.setattr(mfnav, "fetch_day", lambda c, d: pages.get(d, day(d, [])))
    monkeypatch.setattr(mfnav, "fetch_total", lambda c, d: pages[d].total if d in pages else 0)
    monkeypatch.setattr(mfnav, "fetch_one", lambda c, code: ("direct", "growth"))
    monkeypatch.setattr(mfnav, "fetch_catalogue", lambda c: {})
    return pages


def navs(db):
    return dict(db.all("SELECT code, nav_date FROM funds"))


def statuses(db):
    return dict(db.all("SELECT nav_date, status FROM load_runs ORDER BY id"))


def test_late_nav_is_filled_in_by_the_next_run(source):
    db = LocalDb()
    source["2026-12-29"] = day("2026-12-29", [row(1, date="2026-12-29")], received=8800)
    source["2026-12-30"] = day("2026-12-30", [row(1, date="2026-12-30")], received=8300)
    daily.run(None, db)
    assert navs(db) == {1: "2026-12-30"}
    source["2026-12-29"] = day("2026-12-29", [row(1, date="2026-12-29"), row(2, date="2026-12-29")],
                               received=8801)
    daily.run(None, db)
    assert navs(db) == {1: "2026-12-30", 2: "2026-12-29"}


def test_held_day_writes_nothing_and_records_status_held(source):
    db = LocalDb()
    source["2026-12-24"] = day("2026-12-24", [row(1, date="2026-12-24")], received=8800)
    source["2026-12-25"] = day("2026-12-25", [row(1, date="2026-12-25")], received=602)
    assert daily.run(None, db) == 0
    assert navs(db) == {1: "2026-12-24"}
    assert statuses(db)["2026-12-25"] == "held"


def test_a_holiday_loads_once_a_later_full_day_arrives(source):
    db = LocalDb()
    source["2026-01-23"] = day("2026-01-23", [row(1, date="2026-01-23")], received=8500)
    source["2026-01-26"] = day("2026-01-26", [row(2, date="2026-01-26")], received=805)
    source["2026-01-27"] = day("2026-01-27", [row(1, date="2026-01-27")], received=8561)
    assert daily.run(None, db) == 0
    assert navs(db) == {1: "2026-01-27", 2: "2026-01-26"}


def test_a_truncated_answer_stops_the_run_and_keeps_the_old_data(source):
    db = LocalDb()
    source["2026-12-29"] = day("2026-12-29", [row(1, date="2026-12-29")], received=8800)
    daily.run(None, db)
    source["2026-12-30"] = day("2026-12-30", [row(1, date="2026-12-30")], received=3000, total=8333)
    assert daily.run(None, db) == 1
    assert navs(db) == {1: "2026-12-29"}
    assert statuses(db)["2026-12-30"] == "stopped"


def test_a_20_percent_fall_from_the_last_full_day_is_held(source):
    db = LocalDb()
    source["2026-12-29"] = day("2026-12-29", [row(1, date="2026-12-29")], received=8886)
    source["2026-12-30"] = day("2026-12-30", [row(1, date="2026-12-30")], received=7108)
    daily.run(None, db)
    assert navs(db) == {1: "2026-12-29"}


def test_many_new_funds_use_the_catalogue(source, monkeypatch):
    monkeypatch.setattr(mfnav, "fetch_one", lambda c, code: pytest.fail("should use the catalogue"))
    monkeypatch.setattr(mfnav, "fetch_catalogue", lambda c: {1: ("regular", "growth")})
    kinds = store.resolve_kinds(None, [row(c) for c in range(1, 300)], known=set())
    assert kinds[1] == ("regular", "growth")


def months(source):
    source["2026-12-30"] = day("2026-12-30", [row(1)], received=8300)
    source["2026-11-30"] = day("2026-11-30", [row(1, date="2026-11-30")], received=8800)
    source["2026-10-31"] = day("2026-10-31", [row(1, date="2026-10-31")], received=1800)
    source["2026-10-30"] = day("2026-10-30", [row(1, date="2026-10-30")], received=8600)


def test_backfill_loads_the_last_full_day_of_each_month_newest_first(source):
    db = LocalDb()
    months(source)
    assert backfill.run(None, db, months=2) == 0
    assert db.all("SELECT nav_date FROM load_runs ORDER BY id") == [("2026-11-30",), ("2026-10-30",)]
    assert db.all("SELECT nav_date FROM nav_history") == [("2026-10-30",), ("2026-11-30",)]


def test_backfill_resumes_with_the_next_missing_month(source):
    months(source)
    db = LocalDb()
    backfill.run(None, db, months=1)
    source.pop("2026-11-30")  # asking for it again would fail the run
    assert backfill.run(None, db, months=2) == 0
    assert db.all("SELECT nav_date FROM load_runs ORDER BY id") == [("2026-11-30",), ("2026-10-30",)]


def test_backfill_stops_cleanly_at_the_budget(source):
    months(source)
    db = LocalDb(max_writes=1)
    assert backfill.run(None, db, months=2) == 0
    assert statuses(db) == {}
    db.max_writes = 1000
    backfill.run(None, db, months=2)
    assert len(statuses(db)) == 2


def test_backfill_refuses_a_truncated_month(source):
    months(source)
    source["2026-11-30"] = day("2026-11-30", [row(1, date="2026-11-30")], received=6000, total=8800)
    assert backfill.run(None, LocalDb(), months=1) == 1


def test_first_load_writes_the_newest_day_first(source):
    """Oldest first rewrites every fund once per day and breaks the budget on day one."""
    source["2026-12-29"] = day("2026-12-29", [row(1, date="2026-12-29")], received=8800)
    source["2026-12-30"] = day("2026-12-30", [row(1, date="2026-12-30")], received=8300)
    db = LocalDb()
    daily.run(None, db)
    assert db.all("SELECT nav_date FROM load_runs ORDER BY id") == [("2026-12-30",), ("2026-12-29",)]


def test_running_out_of_budget_keeps_and_records_the_finished_days(source):
    source["2026-12-29"] = day("2026-12-29", [row(1, date="2026-12-29")], received=8800)
    source["2026-12-30"] = day("2026-12-30", [row(1, date="2026-12-30")], received=8300)
    probe = LocalDb()
    daily.run(None, probe)
    after_one_day = probe.written - 2  # the second day adds one history row and one run record
    db = LocalDb(max_writes=after_one_day)
    assert daily.run(None, db) == 0
    assert statuses(db) == {"2026-12-30": "ok"}
    db.max_writes = 1000
    daily.run(None, db)
    assert statuses(db) == {"2026-12-30": "ok", "2026-12-29": "ok"}


def test_a_run_after_a_long_outage_fills_the_gap(source):
    db = LocalDb()
    source["2026-12-01"] = day("2026-12-01", [row(1, date="2026-12-01")], received=8800)
    daily.run(None, db)
    for d in ("2026-12-10", "2026-12-15"):
        source[d] = day(d, [row(1, date=d)], received=8800)
    daily.run(None, db)
    assert db.all("SELECT nav_date FROM nav_history") == [("2026-12-01",), ("2026-12-10",), ("2026-12-15",)]
