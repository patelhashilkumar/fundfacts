"""Is a day's data complete, a normal quiet day, or broken?"""

from typing import Literal

FULL_DAY_MIN_ROWS = 5000
MIN_SHARE_OF_BASELINE = 0.8


def is_full_day(received: int, baseline: int | None) -> bool:
    if baseline is None:
        return received >= FULL_DAY_MIN_ROWS
    return received >= MIN_SHARE_OF_BASELINE * baseline


def classify_day(*, received: int, total: int, baseline: int | None, is_weekend: bool,
                 later_full_day: bool) -> Literal["load", "hold", "stop"]:
    """hold: write nothing yet, look again next run. stop: the answer is broken."""
    if received != total:
        return "stop"
    if is_full_day(received, baseline) or is_weekend or later_full_day:
        return "load"
    return "hold"
