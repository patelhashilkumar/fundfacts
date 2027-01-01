"""Works out the 20 returns again, in exact decimals and without the server's code.

Reads results/returns-check.csv, fills the three check_ columns from the dates and prices of each row,
and stops with an error when one does not match the server's answer.
It checks the calculation. The prices themselves are AMFI's.
"""

import csv
from datetime import date
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path

FILE = Path(__file__).parent.parent / "results" / "returns-check.csv"


def rounded(value: Decimal) -> Decimal:
    return value.quantize(Decimal("0.01"), ROUND_HALF_UP)


def main() -> None:
    with FILE.open(newline="") as file:
        rows = list(csv.DictReader(file))
    wrong = []
    for row in rows:
        days = (date.fromisoformat(row["used_to"]) - date.fromisoformat(row["used_from"])).days
        growth = Decimal(row["end_nav"]) / Decimal(row["start_nav"])
        change = rounded((growth - 1) * 100)
        yearly = (
            rounded((growth ** (Decimal(365) / days) - 1) * 100) if row["cagr_percent"] else None
        )
        row |= {
            "check_days": days,
            "check_change": change,
            "check_cagr": "" if yearly is None else yearly,
        }
        pairs = [(days, row["days"]), (change, row["change_percent"])]
        if yearly is not None:
            pairs.append((yearly, row["cagr_percent"]))
        if any(Decimal(ours) != Decimal(theirs) for ours, theirs in pairs):
            wrong.append(row)
    with FILE.open("w", newline="") as file:
        writer = csv.DictWriter(file, rows[0].keys(), lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)
    print(f"{len(rows) - len(wrong)} of {len(rows)} match")
    if wrong:
        raise SystemExit(str(wrong))


if __name__ == "__main__":
    main()
