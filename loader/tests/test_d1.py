import json

import httpx
import pytest

from loader.d1 import D1, BudgetReached, D1Error


def make(handler, **kw):
    return D1("acc", "db", "secret-token", transport=httpx.MockTransport(handler), **kw)


def answer(written=0, rows=()):
    return httpx.Response(200, json={"success": True, "result": [
        {"results": list(rows), "meta": {"rows_read": 7, "rows_written": written}}]})


def test_verify_name_refuses_any_other_database():
    sent = []

    def handler(request):
        sent.append(request.method)
        return httpx.Response(200, json={"success": True, "result": {"name": "mindwell"}})

    with pytest.raises(SystemExit):
        make(handler).verify_name()
    assert sent == ["GET"]


def test_no_query_is_sent_before_the_name_is_verified():
    with pytest.raises(D1Error, match="verify_name"):
        make(lambda r: answer()).run("SELECT 1")


def ready(handler, **kw):
    def route(request):
        if request.method == "GET":
            return httpx.Response(200, json={"success": True, "result": {"name": "fundfacts"}})
        return handler(request)

    db = make(route, **kw)
    db.verify_name()
    return db


def test_run_sends_parameters_and_counts_usage():
    def handler(request):
        body = json.loads(request.content)
        assert body == {"sql": "INSERT ?1", "params": ["it's"]}
        assert request.url.path == "/client/v4/accounts/acc/d1/database/db/query"
        return answer(written=3)

    db = ready(handler)
    assert db.run("INSERT ?1", ["it's"]).rows_written == 3
    assert (db.written, db.read) == (3, 7)


def test_writes_stop_at_the_budget_but_reads_still_work():
    db = ready(lambda r: answer(written=5), max_writes=5)
    db.run("INSERT 1")
    with pytest.raises(BudgetReached):
        db.run("INSERT 2")
    db.run("SELECT 1")


def test_errors_never_contain_the_token():
    bad = httpx.Response(400, json={"success": False, "errors": [{"message": "no such table"}]})
    with pytest.raises(D1Error, match="no such table") as error:
        ready(lambda r: bad).run("SELECT 1")
    assert "secret-token" not in str(error.value)
