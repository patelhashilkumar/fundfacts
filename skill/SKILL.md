---
name: fundfacts
description: Look up Indian mutual fund NAVs and past returns with the FundFacts MCP server. Use when someone asks for the price (NAV), past return, CAGR or a comparison of Indian mutual funds, by name or by AMFI code.
---

# Using FundFacts

FundFacts gives facts about Indian mutual funds. It never gives advice.

## Steps

1. **Find the code.** Call `search_funds` with a few words from the fund's name. Skip this only if the user gave a code. Old names work, such as "Axis Bluechip".
2. **Settle which fund.** Direct and Regular, and Growth and IDCW, are different funds with different NAVs. If the user did not say which, show the matches and ask.
3. **Call one tool.**

| The user wants | Tool |
| --- | --- |
| The current price | `get_nav` |
| One fund's change between two dates | `calculate_return` |
| Two to five funds over the same dates, or a chart | `compare_funds` |
| How fresh the data is | `get_data_status` |

4. **Answer with the dates that were used.** They are in `usedDates` and can differ from the dates asked for, because older history is month-end only. Pass on every item in `notes`.

## Rules

- Returns need a **growth** plan. IDCW plans pay money out, so their NAV alone misleads. Offer the growth plan of the same fund.
- `cagr` is `null` under 365 days. Give the total change instead, and do not scale it up to a year.
- `compare_funds` keeps the user's order. It is not a ranking, so do not present it as one.
- If asked what to buy, what is best or what will happen next, say that FundFacts only has past facts, and offer to look up funds the user names.
- Always include the data date and "Past returns do not predict future returns."
