import pytest

from loader.checks import classify_day


@pytest.mark.parametrize("received,total,baseline,weekend,later_full,expected", [
    (8333, 8333, 8886, False, False, "load"),  # normal weekday
    (7108, 7108, 8886, False, False, "hold"),  # just over 20% down
    (7109, 7109, 8886, False, False, "load"),  # just under 20% down
    (3000, 8333, 8886, False, True, "stop"),   # fewer rows than the source says
    (707, 707, 8886, True, False, "load"),     # Sunday
    (805, 805, 8886, False, False, "hold"),    # Republic Day, seen on the day
    (805, 805, 8886, False, True, "load"),     # proved a holiday by a later full day
    (8333, 8333, None, False, False, "load"),  # first run
    (4999, 4999, None, False, False, "hold"),
])
def test_classify_day(received, total, baseline, weekend, later_full, expected):
    assert classify_day(received=received, total=total, baseline=baseline,
                        is_weekend=weekend, later_full_day=later_full) == expected
