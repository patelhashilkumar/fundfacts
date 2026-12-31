# FundFacts

An MCP server that lets AI assistants look up Indian mutual fund prices, work out past returns and compare funds, with a chart that opens inside the assistant.

**Use it:** add `https://fundfacts.your-people.workers.dev/mcp` as a custom connector in an assistant that supports remote MCP servers. No login, no key. [About page](https://fundfacts.your-people.workers.dev).

![Three funds compared from December 2021 to December 2026, each starting at 100](docs/chart.png)

It gives facts, never advice: no "best fund", no ranking, no predictions.

## What it can do

| Tool | What it gives |
| --- | --- |
| `search_funds` | Funds that match a name, including old names such as "Axis Bluechip" |
| `get_nav` | The latest price (NAV) and its date |
| `calculate_return` | Change between two dates, and yearly return for a year or more |
| `compare_funds` | Two to five funds over the same dates, plus the chart |
| `get_data_status` | How fresh the data is |

It uses the [2026-07-28 MCP specification](https://modelcontextprotocol.io/specification/2026-07-28/changelog), which has no sessions, and still answers older clients.

## Results

Two small models on a laptop (about 3 to 4 billion parameters) were asked [50 questions](eval/questions.jsonl). The table counts how often they used the right tool, and the right inputs.

| | First try | After rewriting the wording | What is live now |
| --- | --- | --- | --- |
| Right tool of 50, Qwen3 4B | 38 | 35 | 38 |
| Right inputs of 50, Qwen3 4B | 38 | 34 | 38 |
| Right tool of 50, Llama 3.2 3B | 38 | 25 | 38 |
| Right inputs of 50, Llama 3.2 3B | 34 | 23 | 34 |

The rewrite told models to go straight on when the user had already named a plan. It made both of them call too many tools, so the first wording is back.

| Measure | Result |
| --- | --- |
| Time for one call, median and 95th percentile | 505 ms and 977 ms, from a laptop in India, network included |
| CPU per request once warm, 95th percentile | 6.0 ms of the 10 ms the free plan allows |
| Returns that match a separate calculation | 20 of 20 ([file](results/returns-check.csv)) |

Every number comes from a file in [`results/`](results). `npm run results` repeats them, with [Ollama](https://ollama.com) running and `npm run setup` open in another window.

## What fails

1. **Small models ask when they should act.** Asked for the NAV of "Parag Parikh Flexi Cap Fund, direct plan, growth", Qwen3 4B found the right fund and then asked which plan the user meant.
2. **Dates between month-ends move.** Older history is month-end only, so a return from 20 March 2024 starts from 29 February 2024. The answer always says which dates were used.
3. **Funds that split their units have no return across the split.** UTI Liquid Fund went from ₹4,589 to ₹459 overnight in June 2026. FundFacts refuses such a period instead of showing a false 86% loss. A split of less than about 1.7 to 1 would not be noticed.

ETFs also get no return, because the source does not say whether they pay money out.

## Run it

```sh
npm run setup
```

That installs everything, loads [33 real funds](sample) into a local database and starts the server. The loader's tests need [uv](https://docs.astral.sh/uv/): `uv run pytest`.

```text
mfnav.in > GitHub Actions (twice a day) > checks > D1
AI assistant > POST /mcp > tool > D1 > structured result + optional chart
```

## Looking after it

- New data loads at about 02:17 and 10:17 IST. `/health` answers 503 when the newest full day is more than 5 days old.
- GitHub can switch off scheduled jobs after 60 days without activity. Check the Actions page once a month.
- The daily cap is 10,000 calls. After that, tools answer with the time the limit resets.

## Data and licence

NAV data via [mfnav.in](https://mfnav.in), first published by the Association of Mutual Funds in India. FundFacts is not affiliated with either. See [DATA_SOURCES.md](DATA_SOURCES.md) for the terms. The code is under the MIT licence; the data is not.

Past returns do not predict future returns. This is not investment advice.
