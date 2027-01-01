<div align="center">

<a href="https://fundfacts.your-people.workers.dev"><img src="docs/demo.gif" width="800" alt="An assistant window answers questions about Indian mutual funds with real prices and charts"></a>

# FundFacts

**Indian mutual fund facts, inside your AI assistant.**

<a href="https://fundfacts.your-people.workers.dev"><img alt="Open the live site" src="https://img.shields.io/badge/live_site-open-1f8f63?style=for-the-badge"></a>

<a href="https://github.com/patelhashilkumar/fundfacts/actions/workflows/ci-deploy.yml"><img alt="Tests" src="https://github.com/patelhashilkumar/fundfacts/actions/workflows/ci-deploy.yml/badge.svg"></a>
<img alt="MCP: 2026-07-28" src="https://img.shields.io/badge/MCP-2026--07--28-1f8f63">
<img alt="runs on: Cloudflare Workers" src="https://img.shields.io/badge/runs%20on-Cloudflare%20Workers-1f8f63">
<img alt="tests: 94 + 71" src="https://img.shields.io/badge/tests-94%20%2B%2071-1f8f63">
<img alt="Licence: MIT" src="https://img.shields.io/badge/licence-MIT-555">

<a href="#what-it-can-do">What it can do</a> &nbsp;•&nbsp; <a href="#results">Results</a> &nbsp;•&nbsp; <a href="#what-fails">What fails</a> &nbsp;•&nbsp; <a href="#run-it">Run it</a>

</div>

| **20 of 20** | **505 ms** | **₹0** |
| :---: | :---: | :---: |
| returns match a separate calculation | median time for one call, from a laptop in India | to run, with no login or key |

**Use it:** add `https://fundfacts.your-people.workers.dev/mcp` as a custom connector in an assistant that supports remote MCP servers. No login, no key. You can also [look up a fund on the site](https://fundfacts.your-people.workers.dev/#ask).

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
| Returns that match a separate calculation from the same prices | 20 of 20 ([file](results/returns-check.csv), [script](scripts/check_returns.py)) |

Every number comes from a file in [`results/`](results). `npm run results` repeats them, with [Ollama](https://ollama.com) running and `npm run setup` open in another window.

## What fails

1. **Small models ask when they should act.** Asked for the NAV of "Parag Parikh Flexi Cap Fund, direct plan, growth", Qwen3 4B found the right fund and then asked which plan the user meant.
2. **Older prices are still being loaded, until mid-January 2027.** The first load is spread over several days to stay inside the free limit. Until it is done, questions about past years are refused. The charts on the page use prices saved with it.
3. **Dates between month-ends move.** Older history is month-end only, so a return from 20 March 2024 starts from 29 February 2024. The answer always says which dates were used.
4. **Funds that split their units have no return across the split.** UTI Liquid Fund went from ₹4,589 to ₹459 overnight in June 2026. FundFacts refuses such a period instead of showing a false 86% loss. A split of less than about 1.7 to 1 would not be noticed.

ETFs also get no return, because the source does not say whether they pay money out.

## Run it

```sh
npm run setup
```

That installs everything, loads [33 real funds](sample) into a local database and starts the server. The loader's tests need [uv](https://docs.astral.sh/uv/): `uv run pytest`.

<img src="docs/how.svg" alt="Prices go from mfnav.in through GitHub Actions and checks into a database. An assistant asks the Worker, which reads the database and answers with facts.">

## Where things are

| Folder | What is in it |
| --- | --- |
| [`src/`](src) | The Worker: tools, limits, returns and the chart |
| [`loader/`](loader) | Python that loads and checks the prices |
| [`public/`](public) | The home page |
| [`eval/`](eval) | 50 questions for small models |
| [`results/`](results) | Every number in this file |

## Looking after it

- New data loads at about 02:17 and 10:17 IST. `/health` answers 503 when the newest full day is more than 5 days old.
- GitHub can switch off scheduled jobs after 60 days without activity. Check the Actions page once a month.
- The daily cap is 10,000 calls. After that, tools answer with the time the limit resets.

## Data and licence

NAV data via [mfnav.in](https://mfnav.in), first published by the Association of Mutual Funds in India. FundFacts is not affiliated with either. See [DATA_SOURCES.md](DATA_SOURCES.md) for the terms. The code is under the MIT licence; the data is not.

Past returns do not predict future returns. This is not investment advice.

Font: Geist by Vercel and Basement Studio (OFL). Movement: [Motion](https://motion.dev) and smooth scrolling by [Lenis](https://github.com/darkroomengineering/lenis) (both MIT).

---

**More projects:** [ModelGate](https://github.com/patelhashilkumar/modelgate) · [OrderTuner](https://github.com/patelhashilkumar/ordertuner) · [BolSeva](https://github.com/patelhashilkumar/bolseva) · [DemandOps](https://github.com/patelhashilkumar/demandops) · [InjectLab](https://github.com/patelhashilkumar/injectlab) · [SignBridge](https://github.com/patelhashilkumar/signbridge)
