"""The only file that knows where NAV data comes from: https://mfnav.in (see DATA_SOURCES.md)."""

import math
import time
from dataclasses import dataclass

import httpx

BASE_URL = "https://mfnav.in"
PAUSE_SECONDS = 0.6  # the source allows 120 requests a minute
DAY_PAGE_SIZE = 10_000
CATALOGUE_PAGE_SIZE = 500
ATTEMPTS = 4
OPTIONS = {"growth": "growth", "idcw": "idcw"}


@dataclass(frozen=True)
class NavRow:
    code: int
    name: str
    fund_house: str
    category: str
    isin: str | None
    nav: float
    nav_date: str


@dataclass(frozen=True)
class DayPage:
    nav_date: str
    total: int  # how many rows the source says it has
    received: int  # how many arrived, before missing NAVs are dropped
    rows: list[NavRow]


def make_client() -> httpx.Client:
    return httpx.Client(base_url=BASE_URL, timeout=60, headers={"User-Agent": "nav-loader/1.0"})


def _get(client: httpx.Client, path: str, **params) -> dict:
    for attempt in range(ATTEMPTS):
        time.sleep(PAUSE_SECONDS * (1 if attempt == 0 else 5 * 2**attempt))
        last = attempt == ATTEMPTS - 1
        try:
            response = client.get(path, params=params)
        except httpx.TransportError:
            if last:
                raise
            continue
        if last or (response.status_code != 429 and response.status_code < 500):
            response.raise_for_status()
            return response.json()
    raise AssertionError("unreachable")


def _nav(value) -> float | None:
    try:
        nav = float(value)
    except (TypeError, ValueError):
        return None
    return nav if math.isfinite(nav) and nav > 0 else None


def parse_day(payload: dict) -> DayPage:
    rows = []
    for item in payload["data"]:
        nav = _nav(item["nav"])
        if nav is None:
            continue
        category = ": ".join(part for part in (item["category"], item["sub_category"]) if part)
        rows.append(NavRow(int(item["scheme_code"]), item["scheme_name"].strip(), item["fund_house"],
                           category, item["isin"], nav, payload["nav_date"]))
    return DayPage(payload["nav_date"], payload["total"], len(payload["data"]), rows)


def fetch_day(client: httpx.Client, date: str) -> DayPage:
    items: list[dict] = []
    page = 1
    while True:
        payload = _get(client, f"/api/date/{date}", page=page, page_size=DAY_PAGE_SIZE)
        items += payload["data"]
        if not payload["data"] or len(items) >= payload["total"]:
            return parse_day({**payload, "nav_date": date, "data": items})
        page += 1


def fetch_total(client: httpx.Client, date: str) -> int:
    return _get(client, f"/api/date/{date}", page_size=1)["total"]


def latest_date(client: httpx.Client) -> str:
    return _get(client, "/api/date/latest")["latest_nav_date"]


def _kind(item: dict) -> tuple[str, str]:
    plan = (item.get("plan_type") or "unknown").lower()
    option = item.get("option_type")
    return (plan if plan in ("direct", "regular") else "unknown",
            OPTIONS.get(option.lower(), "other") if option else "unknown")


def fetch_catalogue(client: httpx.Client) -> dict[int, tuple[str, str]]:
    """Plan and option for every fund the source lists as direct or regular."""
    kinds: dict[int, tuple[str, str]] = {}
    for plan in ("direct", "regular"):
        page, seen = 1, 0
        while True:
            payload = _get(client, f"/api/funds/{plan}", page=page, page_size=CATALOGUE_PAGE_SIZE)
            kinds.update({int(item["scheme_code"]): _kind(item) for item in payload["results"]})
            seen += len(payload["results"])
            if not payload["results"] or seen >= payload["total"]:
                break
            page += 1
    return kinds


def fetch_one(client: httpx.Client, code: int) -> tuple[str, str]:
    return _kind(_get(client, f"/api/funds/{code}"))
