"""Builds sample/0001_sample.sql: a few real funds for local use, tests of the server and the evaluation.

Run: uv run python -m scripts.make_sample
"""

from datetime import date
from pathlib import Path

from loader import mfnav

START, END = "2021-11-01", "2026-12-30"
OUT = Path("sample/0001_sample.sql")
CODES = [
    112277, 112278, 120465, 120466,  # Axis Large Cap (was Axis Bluechip)
    122639, 122640, 153964,  # Parag Parikh Flexi Cap
    125494, 125497, 125496,  # SBI Small Cap
    101762, 101763, 118955,  # HDFC Flexi Cap
    105758, 118989,  # HDFC Mid Cap
    113177, 118778, 113179,  # Nippon India Small Cap
    100822, 120716,  # UTI Nifty 50 Index
    107578, 118825,  # Mirae Asset Large Cap
    112090, 120166,  # Kotak Flexi Cap
    113221, 118269,  # Canara Robeco Large Cap (was Bluechip Equity)
    145206, 145208,  # Tata Small Cap
    127039, 127042,  # Motilal Oswal Midcap
    116555, 119311,  # Union Dynamic Term, no longer active
    140084,  # Nippon India ETF Nifty 50 BeES
]
OLD_NAMES = {**dict.fromkeys([112277, 112278, 120465, 120466], "Axis Bluechip Fund"),
             **dict.fromkeys([113221, 118269], "Canara Robeco Bluechip Equity Fund")}


def quote(value: str) -> str:
    return "'" + value.replace("'", "''") + "'"


def month_ends(points: list[dict]) -> list[dict]:
    """The last NAV of each month, plus the last few days, like the live database."""
    points = sorted(points, key=lambda p: p["nav_date"])
    weekdays = [p for p in points if date.fromisoformat(p["nav_date"]).weekday() < 5]
    last = {p["nav_date"][:7]: p for p in weekdays}
    keep = {p["nav_date"]: p for p in [*last.values(), *points[-3:]]}
    return [keep[day] for day in sorted(keep)]


def main() -> None:
    from loader.store import kind_from_name

    lines = [f"-- NAV data via mfnav.in. {len(CODES)} funds, {START} to {END}. Made by scripts/make_sample.py"]
    with mfnav.make_client() as client:
        for code in CODES:
            answer = mfnav._get(client, f"/api/nav/{code}", start_date=START, end_date=END, page_size=2000)
            fund = answer["fund_details"]
            points = [p for p in month_ends(answer["data"]) if p["nav"] > 0]
            plan, option = mfnav._kind(fund)
            if option in ("unknown", "other"):
                guess = kind_from_name(fund["scheme_name"])
                plan = guess[0] if plan == "unknown" else plan
                option = guess[1] if guess[1] != "unknown" else option
            category = ": ".join(filter(None, (fund["category"], fund["sub_category"])))
            text = [fund["scheme_name"], OLD_NAMES.get(code, ""), fund["fund_house"], category, plan, option]
            lines.append(
                "INSERT INTO funds (code,name,aliases,fund_house,category,plan,option,nav,nav_date) VALUES "
                f"({code},{','.join(map(quote, text))},{points[-1]['nav']},{quote(points[-1]['nav_date'])});")
            if option == "growth":
                values = ",".join(f"({code},'{p['nav_date']}',{p['nav']})" for p in points)
                lines.append(f"INSERT INTO nav_history (code,nav_date,nav) VALUES {values};")
            print(code, fund["scheme_name"], option, len(points))
    lines.append("INSERT INTO load_runs (kind,nav_date,rows_seen,rows_written,status,funds_total,funds_active,"
                 f"finished_at) VALUES ('sample','{END}',8333,0,'ok',{len(CODES)},{len(CODES) - 2},'{END}T20:47:00Z');")
    OUT.write_text("\n".join(lines) + "\n", encoding="utf-8", newline="\n")


if __name__ == "__main__":
    main()
