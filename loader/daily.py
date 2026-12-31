"""Load the last few days of NAVs. Safe to run as often as you like."""

import argparse
import sys
from datetime import date, timedelta

from loader import mfnav, store
from loader.checks import classify_day, is_full_day
from loader.d1 import D1, BudgetReached

MAX_DAYS_BACK = 31
DAYS_BACK = 5  # some funds report a day late, and holidays are only proved by a later full day
STATUS = {"load": "ok", "hold": "held", "stop": "stopped"}


def run(client, db) -> int:
    last = date.fromisoformat(mfnav.latest_date(client))
    stored = store.last_full_day(db)
    missed = (last - date.fromisoformat(stored)).days + 1 if stored else 0
    days = min(max(DAYS_BACK, missed), MAX_DAYS_BACK)
    dates = [(last - timedelta(days=n)).isoformat() for n in reversed(range(days))]
    pages = [page for page in (mfnav.fetch_day(client, d) for d in dates) if page.received or page.total]

    # Decide about every day before writing anything.
    baseline = store.baseline(db)
    plans = []
    for i, page in enumerate(pages):
        later = any(p.received == p.total and is_full_day(p.received, baseline) for p in pages[i + 1:])
        action = classify_day(received=page.received, total=page.total, baseline=baseline,
                              is_weekend=date.fromisoformat(page.nav_date).weekday() >= 5, later_full_day=later)
        plans.append((page, action))
        if action == "load" and is_full_day(page.received, baseline):
            baseline = page.received
    broken = any(action == "stop" for _, action in plans)

    full = [p.nav_date for p, action in plans if action == "load" and is_full_day(p.received, baseline)]
    newest_full = max(full, default=last.isoformat())

    known = store.known_codes(db)
    try:
        # Newest first: older days then add only history and late funds, which saves most of the writes.
        for page, action in reversed(plans):
            if broken and action != "stop":
                continue
            written = 0
            if action == "load":
                kinds = store.resolve_kinds(client, page.rows, known)
                written = store.upsert_funds(db, page.rows, kinds)
                written += store.fix_kinds(db)
                written += store.insert_history(db, page.rows, page.nav_date)
                known |= {r.code for r in page.rows}
            store.record_run(db, kind="daily", nav_date=page.nav_date, rows_seen=page.received,
                             rows_written=written, status=STATUS[action],
                             counts=store.fund_counts(db, newest_full))
            print(f"{page.nav_date}: {STATUS[action]}, {page.received} of {page.total} rows, {written} written")
        if not broken:
            store.add_aliases(db, store.read_aliases())
    except BudgetReached:
        print("Write budget reached. The next run continues from here.")
    return 1 if broken else 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--max-writes", type=int, default=50_000)
    db = D1.from_env(parser.parse_args().max_writes)
    with mfnav.make_client() as client:
        code = run(client, db)
    print(f"D1 rows read {db.read}, rows written {db.written}")
    return code


if __name__ == "__main__":
    sys.exit(main())
