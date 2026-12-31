"""Month-end prices of a few sample funds, for the drawing on the home page. Reads only sample/0001_sample.sql."""

import json
import re
from pathlib import Path

ROOT = Path(__file__).parent.parent
MONTHS = 60
sql = (ROOT / "sample/0001_sample.sql").read_text(encoding="utf8")
names = {int(code): name for code, name in re.findall(r"INTO funds .*?VALUES \((\d+),'((?:[^']|'')*)'", sql)}
months: dict[int, dict[str, tuple[str, float]]] = {}
for code, day, nav in re.findall(r"\((\d+),'(\d{4}-\d\d-\d\d)',([\d.]+)\)", sql):
    months.setdefault(int(code), {})[day[:7]] = (day, float(nav))  # the last price of each month
houses: dict[str, dict] = {}
for code, name in names.items():
    days = list(months.get(code, {}).values())[-MONTHS:]
    line = [nav for _, nav in days]
    if len(line) < MONTHS or "Direct" not in name or "Growth" not in name:
        continue
    if max(line) / min(line) > 20:  # a split of units, and not a real change
        continue
    houses.setdefault(name.split()[0], {"code": code, "name": name.split(" - ")[0], "day": days[-1][0], "nav": line})
funds = list(houses.values())
(ROOT / "public/funds.json").write_text(json.dumps(funds, separators=(",", ":")), encoding="utf8")
print(len(funds), [(f["code"], f["name"], f["nav"][0], f["nav"][-1]) for f in funds])
