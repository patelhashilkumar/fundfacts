import json
from pathlib import Path

import httpx
import pytest

from loader import mfnav

DAY = json.loads((Path(__file__).parent / "fixtures" / "day.json").read_text(encoding="utf-8"))


def client(handler):
    return httpx.Client(base_url=mfnav.BASE_URL, transport=httpx.MockTransport(handler))


@pytest.fixture(autouse=True)
def no_waiting(monkeypatch):
    monkeypatch.setattr(mfnav, "PAUSE_SECONDS", 0)


def test_parse_day_drops_missing_navs_and_keeps_the_rest():
    page = mfnav.parse_day(DAY)
    assert (page.nav_date, page.total, page.received) == ("2026-12-30", 8, 8)
    assert len(page.rows) == 7
    assert all(r.nav > 0 for r in page.rows)
    assert page.rows[0].category == "Equity Scheme: Large & Mid Cap Fund"


@pytest.mark.parametrize("bad", ["N.A.", None, -1, "nan", "inf"])
def test_non_numeric_and_negative_navs_are_missing(bad):
    row = {**DAY["data"][0], "nav": bad}
    assert mfnav.parse_day({**DAY, "data": [row]}).rows == []


def test_missing_isin_and_apostrophe_are_kept():
    rows = {r.code: r for r in mfnav.parse_day(DAY).rows}
    assert rows[100325].isin is None
    assert "Children's" in rows[101127].name


def test_fetch_day_reads_every_page():
    def handler(request):
        n = int(request.url.params["page"])
        return httpx.Response(200, json={**DAY, "data": DAY["data"][:5] if n == 1 else DAY["data"][5:]})

    page = mfnav.fetch_day(client(handler), "2026-12-30")
    assert page.received == 8


def test_fetch_day_reports_a_short_answer_instead_of_looping():
    def handler(request):
        first = request.url.params["page"] == "1"
        return httpx.Response(200, json={**DAY, "data": DAY["data"][:3] if first else []})

    page = mfnav.fetch_day(client(handler), "2026-12-30")
    assert (page.received, page.total) == (3, 8)


def test_catalogue_maps_plans_and_options():
    def handler(request):
        plan = request.url.path.rsplit("/", 1)[1]
        code = {"direct": 1, "regular": 10}[plan]
        found = [{"scheme_code": code + i, "plan_type": plan.title(), "option_type": o}
                 for i, o in enumerate(["Growth", "IDCW", "Other"])]
        return httpx.Response(200, json={"results": found, "total": 3})

    kinds = mfnav.fetch_catalogue(client(handler))
    assert kinds[1] == ("direct", "growth")
    assert kinds[11] == ("regular", "idcw")
    assert kinds[12] == ("regular", "other")


def test_fetch_one_with_no_plan_is_unknown():
    c = client(lambda r: httpx.Response(200, json={"plan_type": None, "option_type": None}))
    assert mfnav.fetch_one(c, 5) == ("unknown", "unknown")


def test_a_temporary_failure_is_retried():
    answers = iter([httpx.Response(503), httpx.Response(200, json={"latest_nav_date": "2026-12-30"})])
    assert mfnav.latest_date(client(lambda r: next(answers))) == "2026-12-30"
