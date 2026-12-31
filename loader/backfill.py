"""Load month-end NAVs, newest month first. Stops at the write budget and resumes next time."""

import argparse
import sys
from datetime import date, timedelta

from loader import mfnav, store
from loader.d1 import D1, BudgetReached

LOOK_BACK_DAYS = 10


def month_ends(latest: date, months: int):
    """The last calendar day of each finished month, newest first."""
    first = latest.replace(day=1)
    for _ in range(months):
        end = first - timedelta(days=1)
        yield end
        first = end.replace(day=1)


def last_full_day(client, end: date) -> str | None:
    counts: dict[str, int] = {}
    for n in range(LOOK_BACK_DAYS):
        day = (end - timedelta(days=n)).isoformat()
        counts[day] = mfnav.fetch_total(client, day)
        if found := store.month_end_date(counts):
            return found
    return None


def run(client, db, months: int) -> int:
    latest = date.fromisoformat(mfnav.latest_date(client))
    done = {r["nav_date"][:7] for r in
            db.run("SELECT nav_date FROM load_runs WHERE kind = 'backfill' AND status = 'ok'").rows}
    waiting = [end for end in month_ends(latest, months) if end.isoformat()[:7] not in done]
    known = store.known_codes(db)
    kinds: dict[int, tuple[str, str]] = {}
    try:
        for end in waiting:
            day = last_full_day(client, end)
            if day is None:
                print(f"{end:%Y-%m}: no full trading day found")
                return 1
            page = mfnav.fetch_day(client, day)
            if page.received != page.total:
                print(f"{day}: stopped, only {page.received} of {page.total} rows arrived")
                return 1
            kinds.update(store.resolve_kinds(client, page.rows, known | kinds.keys()))
            written = store.upsert_funds(db, page.rows, kinds)
            written += store.fill_unknown_kinds(db)
            written += store.insert_history(db, page.rows, day)
            store.record_run(db, kind="backfill", nav_date=day, rows_seen=page.received, rows_written=written,
                             status="ok", counts=store.fund_counts(db, latest.isoformat()))
            print(f"{day}: ok, {written} written")
    except BudgetReached:
        print("Write budget reached. The next run continues from here.")
        return 0
    print("Backfill complete.")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--months", type=int, default=61)
    parser.add_argument("--max-writes", type=int, default=50_000)
    args = parser.parse_args()
    db = D1.from_env(args.max_writes)
    with mfnav.make_client() as client:
        code = run(client, db, args.months)
    print(f"D1 rows read {db.read}, rows written {db.written}")
    return code


if __name__ == "__main__":
    sys.exit(main())
