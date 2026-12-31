import pytest

from loader import store
from loader.d1 import BudgetReached
from loader.tests.fakes import LocalDb, row

GROWTH = {120465: ("direct", "growth")}


@pytest.fixture
def db():
    return LocalDb()


def current(db):
    return db.all("SELECT nav, nav_date FROM funds WHERE code = 120465")


def find(db, words):
    return [c for (c,) in db.all("SELECT rowid FROM funds_fts WHERE funds_fts MATCH ?", words)]


def test_newer_nav_replaces_older_but_not_the_reverse(db):
    store.upsert_funds(db, [row(nav=10, date="2026-12-29")], GROWTH)
    store.upsert_funds(db, [row(nav=11, date="2026-12-30")], GROWTH)
    store.upsert_funds(db, [row(nav=10, date="2026-12-29")], GROWTH)
    assert current(db) == [(11.0, "2026-12-30")]


def test_loading_the_same_day_twice_changes_nothing(db):
    for _ in range(2):
        before = db.written
        store.upsert_funds(db, [row()], GROWTH)
        store.insert_history(db, [row()], "2026-12-30")
    assert db.written == before


def test_nav_only_update_leaves_the_search_index_alone(db):
    funds = [row(code=c) for c in range(1, 501)]
    store.upsert_funds(db, funds, {})
    before = db.written
    store.upsert_funds(db, [row(code=c, nav=12, date="2026-12-31") for c in range(1, 501)], {})
    assert db.written - before == 500


def test_rename_keeps_the_old_name_searchable(db):
    store.upsert_funds(db, [row(name="Axis Bluechip Fund", date="2026-12-29")], GROWTH)
    store.upsert_funds(db, [row(name="Axis Large Cap Fund", date="2026-12-30")], GROWTH)
    assert find(db, "bluechip") == [120465]
    assert find(db, "large") == [120465]


def test_known_old_names_are_added_once(db):
    store.upsert_funds(db, [row()], GROWTH)
    store.add_aliases(db, [(120465, "Axis Bluechip Fund"), (999, "No Such Fund")])
    before = db.written
    store.add_aliases(db, [(120465, "Axis Bluechip Fund")])
    assert db.written == before
    assert find(db, "bluechip") == [120465]


def test_history_is_stored_for_growth_only(db):
    rows = [row(), row(code=120466), row(code=5)]
    store.upsert_funds(db, rows, {**GROWTH, 120466: ("direct", "idcw")})
    store.insert_history(db, rows, "2026-12-30")
    assert db.all("SELECT code, nav_date, nav FROM nav_history") == [(120465, "2026-12-30", 10.0)]


def test_name_with_apostrophe_and_sql_is_stored_as_text(db):
    name = "Children's'); DROP TABLE funds;--"
    store.upsert_funds(db, [row(name=name)], GROWTH)
    assert db.all("SELECT name FROM funds") == [(name,)]


def test_large_loads_are_split_under_the_parameter_limit(monkeypatch, db):
    monkeypatch.setattr(store, "MAX_PARAM_BYTES", 2000)
    assert len(list(store.batches([[i, "é" * 50] for i in range(100)]))) > 1
    store.upsert_funds(db, [row(code=c) for c in range(1, 101)], {})
    assert db.all("SELECT COUNT(*) FROM funds") == [(100,)]


def test_budget_stops_before_the_next_batch(monkeypatch):
    monkeypatch.setattr(store, "MAX_PARAM_BYTES", 2000)
    db = LocalDb(max_writes=100)
    with pytest.raises(BudgetReached):
        store.upsert_funds(db, [row(code=c) for c in range(1, 1001)], {})
    assert 0 < db.all("SELECT COUNT(*) FROM funds")[0][0] < 1000


def test_month_end_skips_weekends_and_holidays():
    assert store.month_end_date({"2026-10-30": 8600, "2026-10-31": 1800}) == "2026-10-30"
    assert store.month_end_date({"2026-10-31": 1800}) is None


def test_active_means_a_nav_within_ten_days_of_the_latest_full_day(db):
    store.upsert_funds(db, [row(code=1, date="2026-12-30"), row(code=2, date="2026-12-20"),
                            row(code=3, date="2026-12-19")], {})
    assert store.fund_counts(db, "2026-12-30") == (3, 2)


def test_alias_file_is_complete():
    pairs = store.read_aliases()
    assert (120465, "Axis Bluechip Fund") in pairs
    assert len(pairs) == len(set(pairs))
    lines = store.ALIASES.read_text(encoding="utf-8").splitlines()[1:]
    assert all(line.rsplit(",", 1)[1].startswith("https://") for line in lines)


@pytest.mark.parametrize("name,expected", [
    ("Motilal Oswal Midcap Fund-Direct Plan-Growth Option", ("direct", "growth")),
    ("Motilal Oswal Multi Cap Fund-Regular Plan Growth", ("regular", "growth")),
    ("HDFC NIFTY Bank ETF - GROWTH", ("unknown", "growth")),
    ("Axis Liquid Fund - Retail Plan - Daily IDCW", ("unknown", "idcw")),
    ("Example Growth Fund - Direct - Dividend Payout", ("direct", "idcw")),
    ("Example Growth Fund", ("unknown", "unknown")),  # "Growth" is the fund's name, not its option
    ("Example Growth Fund - Direct Plan", ("direct", "unknown")),
    ("NIPPON INDIA SMALL CAP FUND - Growth Plan - Bonus Option", ("unknown", "other")),
    ("Example Dividend Yield Fund - Growth", ("unknown", "growth")),  # "Dividend Yield" is a category
    ("Example Dividend Yield Fund - Growth Option - Direct Plan", ("direct", "growth")),
    ("Example Dividend Yield Fund - Direct Plan", ("direct", "unknown")),
    ("Nippon India Vision Fund - GROWTH PLAN - IDCW Option", ("unknown", "idcw")),
    ("Kotak Gold ETF", ("unknown", "unknown")),
    ("Tata Small Cap Fund-Direct Plan-Payout of Income Distribution cum capital withdrawal", ("direct", "idcw")),
])
def test_kind_is_read_from_the_name_only_when_it_is_explicit(name, expected):
    assert store.kind_from_name(name) == expected


def test_unlabelled_funds_are_fixed_before_history_is_stored(db):
    midcap = row(code=127042, name="Motilal Oswal Midcap Fund-Direct Plan-Growth Option")
    labelled_other = row(code=7, name="Example Midcap Fund - Regular Plan - Growth Option")
    store.upsert_funds(db, [midcap, labelled_other, row()], {**GROWTH, 7: ("regular", "other")})
    store.fix_kinds(db)
    store.insert_history(db, [midcap], "2026-12-30")
    assert db.all("SELECT plan, option FROM funds WHERE code = 127042") == [("direct", "growth")]
    assert db.all("SELECT code FROM nav_history") == [(127042,)]
    assert db.all("SELECT option FROM funds WHERE code = 7") == [("growth",)]
    before = db.written
    store.fix_kinds(db)
    assert db.written == before


def test_a_payout_plan_labelled_growth_is_corrected(db):
    wrong = row(code=119588, name="Sundaram Small Cap Fund - Direct Plan - Half Yearly Payout (IDCW)")
    fine = row(code=8, name="Example Dividend Yield Fund - Growth Option - Direct Plan")
    store.upsert_funds(db, [wrong, fine], {119588: ("direct", "growth"), 8: ("direct", "growth")})
    store.fix_kinds(db)
    assert db.all("SELECT code, option FROM funds ORDER BY code") == [(8, "growth"), (119588, "idcw")]


def test_a_growth_name_never_overrides_an_idcw_label(db):
    store.upsert_funds(db, [row(code=9, name="Example Fund - Growth")], {9: ("direct", "idcw")})
    store.fix_kinds(db)
    assert db.all("SELECT option FROM funds") == [("idcw",)]


def test_a_corrected_nav_replaces_the_old_one(db):
    for nav in (10, 20):
        store.upsert_funds(db, [row(nav=nav)], GROWTH)
        store.insert_history(db, [row(nav=nav)], "2026-12-30")
    assert current(db) == [(20.0, "2026-12-30")]
    assert db.all("SELECT nav FROM nav_history") == [(20.0,)]
