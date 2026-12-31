# FundFacts MCP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task (the spec names it). Steps use checkbox (`- [ ]`) syntax for tracking. Read `PLAN.md` first.

**Goal:** A public MCP server that lets AI assistants search Indian mutual funds, calculate returns and show an interactive chart, using daily AMFI NAV data. Facts only, never advice.

**Architecture:** A Python loader runs in GitHub Actions, checks each day's NAVs and writes them to Cloudflare D1. A stateless Cloudflare Worker serves `/mcp` (five tools and one chart view) and `/health` from D1. The home page is a static file, so it still loads when the Worker's daily quota is used up.

**Tech Stack:** TypeScript, `@modelcontextprotocol/server` v2, `agents/mcp/server`, MCP Apps (`@modelcontextprotocol/ext-apps`), Cloudflare Workers and D1, Vite, Vitest, Playwright, Python 3.11, pytest, GitHub Actions.

**Spec:** [`PLAN.md`](../../../PLAN.md) (exact copy of `04-fundfacts-mcp.md`)

---

## Part A. Read this first: what the checks found

Everything here was checked on 31 December 2026 against live data or official docs.

### Decisions needed from you before Task 1

**Settled 31 December 2026:** D1 mfnav.in, D2 all growth plans, D3 `cf`. The "This plan assumes" column is now the decision.

| # | Question | This plan assumes |
| --- | --- | --- |
| **D1** | **Where does the NAV data come from?** AMFI's [terms of use](https://www.amfiindia.com/terms-of-use) allow "personal and non-commercial use only" and forbid storing or publishing the data without written agreement. A public server does both. [mfnav.in](https://mfnav.in/terms) republishes the same AMFI numbers, back to April 2006, and allows any use, including showing them to your own users, if you credit it. | **mfnav.in**, with a visible credit. This lowers the risk but does not remove it: mfnav.in says the data still belongs to AMFI. I am not a lawyer. Also email AMFI for written permission. If they agree, switching means replacing one file (see "If you choose AMFI directly"). |
| **D2** | **How many funds get history?** The spec says 1,000 growth schemes, but not which 1,000. There are about 3,700 active growth plans, so about 7 in 10 would answer "no history". | **All growth plans.** About 185,000–230,000 rows, loaded over 4–5 daily runs. It also avoids having to choose funds, which could look like a recommendation. |
| **D3** | **CLI:** the spec does not name one. Cloudflare now recommends its new [`cf` CLI](https://developers.cloudflare.com/cf/) for new projects; Wrangler is for existing ones. | **`cf`**, with `cloudflare.config.ts`. |

### What is out of date or wrong in the spec

| Spec says | What is true now | What this plan does |
| --- | --- | --- |
| Account has `mindwell` and two databases | Workers: `evalgate`, `mindwell`, `renu-consultations`, `schemecite`. Databases: `mindwell`, `renuchaudhary-bookings`, `schemecite` | Protects all of them. They share the same free limits. FundFacts becomes database 4 of 10 |
| Stop if rows fall more than 20% from yesterday | Normal weekdays have 8,300–8,900 rows. Christmas had 602, Republic Day 805, and Saturday 31 October 1,800. The rule would trip on every holiday | Keeps the rule, but tells a holiday from a broken file (Task 1.1) |
| Load month-end NAVs | A month-end can fall on a weekend, when most funds have no NAV | Uses the last **full trading day** of the month (5,000 rows or more) |
| "3 funds match 'axis blue'" | Axis Bluechip is now "Axis Large Cap Fund". Both sources rewrite old records with the new name, so "axis blue" finds nothing | Adds searchable old names (Tasks 1.2 and 3.1) |
| NAV can be "N.A." | None today, but 247 schemes have a NAV of `0.0000` | Treats zero, negative and non-numeric NAVs as missing |
| `schema.sql` | The D1 tools read numbered files from `migrations/` | Uses `migrations/0001_init.sql` |
| Limit each visitor by IP | [Claude connects from Anthropic's servers](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp), so many users share a few addresses | Sets a generous visitor limit and relies on the daily cap |
| Cache | Cloudflare's Cache API does nothing on `workers.dev` addresses | Uses the protocol's own `ttlMs` hint for the tool list |
| Test the parser with a fund house heading, a blank line and "N.A." | mfnav.in returns JSON, so those cases do not exist | Tests the JSON equivalents. The text-file cases apply only if you choose AMFI |

**Confirmed as written:** `McpAgent` is deprecated; `createMcpHandler` is stateless; sessions and `initialize` are gone; D1 allows 5 million reads and 100,000 writes a day, and index writes count; 10 ms of CPU per request; the address `fundfacts.your-people.workers.dev` matches your account.

### Only you can do these

- [ ] Answer D1, D2 and D3.
- [ ] Create an empty public GitHub repo `fundfacts` under `patelhashilkumar` (the `gh` tool is not installed here, so use the website). Task 1.3 needs it.
- [ ] Run `npx cf auth login` once. Create two Cloudflare API tokens and paste them into GitHub secrets yourself (Task 1.3 lists the permissions).
- [ ] Task 5: paste free Groq and Gemini keys into `.env` yourself.
- [ ] Check 20 returns in a spreadsheet, use the server in an assistant for a day, record the 2-minute video, and add the address to your Upptime repo and portfolio.

---

## Global Constraints

- **Spend ₹0.** No card, trial, credits or paid plan. No R2.
- **Never touch** the Workers `evalgate`, `mindwell`, `renu-consultations`, `schemecite` or the databases `mindwell`, `renuchaudhary-bookings`, `schemecite`.
- **Ask before** creating a public repo, deploying, publishing a package or posting anything.
- **Test first**, small commits with real dates, versions pinned exactly.
- **Never invent results.** Every README number comes from a script that saves to `results/`. Leave blanks until measured.
- **No keys** in code, chat, logs or git. `.env` is git-ignored; `.env.example` is committed.
- **No advice.** No "best fund", no ranking by return, no prediction. Every tool result includes the data date and "Past returns do not predict future returns."
- **Five tools at most.** Returns only for growth plans.
- **Yearly return:** `(end / start) ^ (365 / days) - 1`. Under 365 days, `cagr` is `null`.
- **Outside text is data.** Fund names are passed to SQL as parameters and shown with `textContent`, never `innerHTML`.
- **Migrations only add things**, so rolling the Worker back never breaks the database.
- The project path contains spaces. Quote it in every command.
- **At each STOP:** run all tests, show the output, commit, explain what was built in five plain sentences, ask one interview-style question, and wait for the answer and for "next".

### Pinned versions (checked 31 December 2026)

| Package | Version | Note |
| --- | --- | --- |
| `agents` | 0.39.0 | Needs `@modelcontextprotocol/server` and `client` `^2.4.0`. Cloudflare's page still shows 2.3.1, which is too old |
| `@modelcontextprotocol/server`, `client`, `core` | 2.6.0 | `core` is required by `ext-apps` |
| `@modelcontextprotocol/ext-apps` | 2.2.0 | MCP Apps |
| `zod` | 4.6.7 | |
| `cf` | 1.4.0 | |
| `@cloudflare/vite-plugin` / `vite` | 2.2.3 / 8.4.6 | |
| `@cloudflare/vitest-plugin` / `vitest` | 1.13.2 / 5.1.2 | Replaces `vitest-pool-workers`, which does not support Vitest 5 |
| `vite-plugin-singlefile` | 2.3.4 | Bundles the chart into one HTML file |
| `typescript` | 7.1.2 | `typescript-eslint` does not support it yet, so lint with the checker that `cf init` sets up |
| `@playwright/test` | 1.66.1 | |
| `@modelcontextprotocol/inspector` | 2.21.0 | Needs Node 22.23.4 or later; this laptop has 22.24.0 |
| `@modelcontextprotocol/sdk` | 1.32.3 | Test only: a real older client |
| `pytest` / `ruff` | 9.2.0 / 0.17.8 | Installed with `uv`, which writes `uv.lock` |

### Daily budget (free limits are shared with your other projects)

| Use | Writes a day | Reads a day |
| --- | --- | --- |
| Daily load (latest NAVs plus growth history) | about 13,000 | about 150,000 |
| Backfill, first 4–5 days only | 50,000 at most | about 100,000 |
| Tool calls (cap: 10,000 calls) | 10,000 at most | 2,000,000 at most |
| **FundFacts total** | **73,000 at most, then about 23,000** | **about 2.3 million** |
| **Free limit for the whole account** | **100,000** | **5 million** |

These are estimates. Task 1.3 measures the real numbers from D1's own `rows_written` and `rows_read`.

**Day one is different.** Filling the search index makes the first load cost about 3 writes per fund (measured in local SQLite), plus history for five days. Replaying the first real load locally took 38,495 row changes when the newest day goes first, and 55,774 when the oldest goes first, so the loader starts with the newest. Run only the daily load that day and start the backfill the next day.

## Review Focus

Five situations the spec implies but does not test. Each has a test in the task named.

1. **Both dates fall between the same two month-ends** (for example 15 and 28 March 2024). Both would use the February NAV and show a false 0%. Expect a clear message instead. *(Task 3.2)*
2. **An old fund name** ("axis bluechip"). Expect the renamed fund. *(Tasks 1.2, 3.1)*
3. **A closed or merged fund** with an end date after its last NAV. Expect a note giving the last NAV date, not a silent stale result. *(Task 3.2)*
4. **Punctuation or search operators in a query** (`axis "blue* OR (`). Expect normal results or none, never a database error. *(Task 3.1)*
5. **NAVs that arrive a day late.** 487 funds were one day behind on 31 December. Expect the next run to fill them in. *(Task 1.2)*

---

## File Structure

```text
PLAN.md                      the spec
AGENTS.md                    setup, test and deploy commands, and the rules in short form
README.md  LICENSE  DATA_SOURCES.md
cloudflare.config.ts  vite.config.ts  vitest.config.ts  playwright.config.ts
migrations/0001_init.sql     tables, search index, triggers
loader/
  mfnav.py                   the only file that knows the data source
  checks.py                  is this day complete, a holiday or broken?
  d1.py                      D1 REST client with a write budget and a database-name guard
  store.py                   the SQL that writes funds and history
  daily.py  backfill.py      the two commands
  aliases.csv                old fund names, each with a source link
  tests/                     tests and saved samples
src/
  index.ts                   routes: /mcp and /health
  server.ts                  registers the tools and the chart
  queries.ts                 every D1 read
  returns.ts                 pure maths
  text.ts                    all wording: disclaimer, errors, notes
  limits.ts                  visitor limit, daily cap, quota errors
  chart/{index.html,view.ts,model.ts}
public/index.html            static home page
test/                        Vitest tests that run in the Workers runtime
e2e/                         Playwright and older-client tests
eval/{questions.jsonl,run.ts,complete.ts}
scripts/{returns_check.ts,latency.ts}
skill/SKILL.md   server.json   results/
.github/workflows/{ci-deploy,load,backfill,publish}.yml
```

---

# Task 1: Load the data

### Task 1.1: Project setup, reading the source, and the daily check

**Files:**
- Create: project scaffold, `AGENTS.md`, `.env.example`, `DATA_SOURCES.md`, `loader/mfnav.py`, `loader/checks.py`, `pyproject.toml`
- Test: `loader/tests/test_mfnav.py`, `loader/tests/test_checks.py`, `loader/tests/fixtures/day.json`

**Interfaces:**
- Produces:
  - `NavRow(code: int, name: str, fund_house: str, category: str, isin: str | None, nav: float, nav_date: str)` (frozen dataclass, ISO dates)
  - `DayPage(nav_date: str, total: int, received: int, rows: list[NavRow])`
  - `parse_day(payload: dict) -> DayPage`; `fetch_day(client, date) -> DayPage`; `latest_date(client) -> str`
  - `fetch_catalogue(client) -> dict[int, tuple[str, str]]` (code to plan and option); `fetch_one(client, code) -> tuple[str, str]`
  - `classify_day(*, received: int, total: int, baseline: int | None, is_weekend: bool, later_full_day: bool) -> Literal["load", "hold", "stop"]`
  - `FULL_DAY_MIN_ROWS = 5000`

- [ ] **Step 1: Set up the project.** Run `git init`. `cf init` wants a new folder, so run `npx cf@1.4.0 init scaffold-tmp`, move its files to the root and delete the empty folder. Pin the versions above with `npm i -E`. Set up Python with `uv init --bare` and `uv add httpx`, then `uv add --dev pytest==9.2.0 ruff==0.17.8`.
- [ ] **Step 2: Write `AGENTS.md`, `.env.example` and `.gitignore`.** `AGENTS.md` holds the commands and the Global Constraints in short form. `.gitignore` covers `.env*` (except `.env.example`), `.cloudflare/`, `node_modules/` and `eval/cache/`.
- [ ] **Step 3: Write `DATA_SOURCES.md`.** Record the source, its terms link, the date checked, the required credit "NAV data via mfnav.in" linked to `https://mfnav.in`, and the AMFI position from D1.
- [ ] **Step 4: Save a small sample** as `day.json`: 8 real rows from `GET https://mfnav.in/api/date/2026-12-30`, edited so one NAV is `0.0`, one ISIN is `null` and one name contains an apostrophe.
- [ ] **Step 5: Write the failing tests.**

```python
def test_parse_day_drops_missing_navs_and_keeps_the_rest():
    page = parse_day(load("day.json"))
    assert page.received == 8            # counted before dropping, for the truncation check
    assert len(page.rows) == 7
    assert all(r.nav > 0 for r in page.rows)
    assert page.rows[0].category == "Equity Scheme: Large & Mid Cap Fund"   # category + sub_category

@pytest.mark.parametrize("received,total,baseline,weekend,later_full,expected", [
    (8333, 8333, 8886, False, False, "load"),   # normal weekday
    (7108, 7108, 8886, False, False, "hold"),   # just over 20% down
    (7109, 7109, 8886, False, False, "load"),   # just under 20% down
    (3000, 8333, 8886, False, True,  "stop"),   # truncated: fewer rows than the source says
    (707,  707,  8886, True,  False, "load"),   # Sunday: small is normal
    (805,  805,  8886, False, False, "hold"),   # Republic Day, seen on the day
    (805,  805,  8886, False, True,  "load"),   # same day, once a later full day proves a holiday
    (8333, 8333, None, False, False, "load"),   # first ever run
    (4999, 4999, None, False, False, "hold"),
])
def test_classify_day(received, total, baseline, weekend, later_full, expected): ...
```

- [ ] **Step 6: Run** `uv run pytest loader/tests -v`. Expected: FAIL (module not found).
- [ ] **Step 7: Implement `mfnav.py` and `checks.py`.** A day is full if it has at least 80% of the baseline, or at least `FULL_DAY_MIN_ROWS` when there is no baseline. "hold" and "stop" both write nothing and keep the old data; "stop" also exits with code 1. Request `page_size=10000`, send a generic User-Agent with no personal details, and wait at least 0.6 s between calls (the source allows 120 a minute). Catalogue: `/api/funds/direct` and `/api/funds/regular`, 500 rows a page. Map `option_type` `Growth` to `growth`, `IDCW` to `idcw` and anything else to `other`.
- [ ] **Step 8: Run** `uv run pytest loader/tests -v` and `uv run ruff check loader`. Expected: PASS, no lint errors.
- [ ] **Step 9: Commit** `feat: read and check daily NAV pages`.

### Task 1.2: Store the data in D1

**Files:**
- Create: `migrations/0001_init.sql`, `loader/d1.py`, `loader/store.py`, `loader/daily.py`, `loader/backfill.py`, `loader/aliases.csv`
- Test: `loader/tests/test_store.py` (Python's `sqlite3` with the real migration file), `loader/tests/test_d1.py`, `loader/tests/test_daily.py`

**Interfaces:**
- Consumes: everything from Task 1.1
- Produces:
  - `class D1(account_id, database_id, token, max_writes)` with `verify_name(expected="fundfacts")` and `run(sql, params) -> Meta(rows_read, rows_written)`; raises `BudgetReached` when the total passes `max_writes`
  - `upsert_funds(db, rows, kinds)`, `insert_history(db, rows, nav_date)`, `add_aliases(db, pairs)`, `record_run(db, ...)`
  - `month_end_date(counts: dict[str, int]) -> str | None`
  - Commands: `python -m loader.daily`, `python -m loader.backfill --months 61 --max-writes 50000`
  - The tables below, which the Worker reads

- [ ] **Step 1: Write the migration.**

```sql
CREATE TABLE funds (
  code INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  aliases TEXT NOT NULL DEFAULT '',
  fund_house TEXT NOT NULL,
  category TEXT NOT NULL,
  plan TEXT NOT NULL CHECK (plan IN ('direct','regular','unknown')),
  option TEXT NOT NULL CHECK (option IN ('growth','idcw','other','unknown')),
  isin TEXT,
  nav REAL NOT NULL,
  nav_date TEXT NOT NULL
);
CREATE TABLE nav_history (
  code INTEGER NOT NULL, nav_date TEXT NOT NULL, nav REAL NOT NULL,
  PRIMARY KEY (code, nav_date)
) WITHOUT ROWID;
CREATE TABLE load_runs (
  id INTEGER PRIMARY KEY, kind TEXT NOT NULL, nav_date TEXT NOT NULL,
  rows_seen INTEGER NOT NULL, rows_written INTEGER NOT NULL, status TEXT NOT NULL,
  funds_total INTEGER NOT NULL, funds_active INTEGER NOT NULL, finished_at TEXT NOT NULL
);
CREATE TABLE usage (
  day TEXT PRIMARY KEY, calls INTEGER NOT NULL, rows_read INTEGER NOT NULL
) WITHOUT ROWID;
CREATE VIRTUAL TABLE funds_fts USING fts5(
  name, aliases, fund_house, content='funds', content_rowid='code', tokenize='unicode61');
-- plus insert, update and delete triggers that keep funds_fts in step
```

The update trigger needs `WHEN old.name <> new.name OR old.aliases <> new.aliases`. Without it, SQLite fires the trigger on every daily NAV change. In a local test with 2,000 funds, a NAV-only update cost 2,000 writes with the guard and 10,023 without it. Fund counts are stored in `load_runs` because `COUNT(*)` would read about 10,000 rows on every status call.

- [ ] **Step 2: Write the failing tests.**

```python
def test_newer_nav_replaces_older_but_not_the_reverse()       # load 30 Dec, then 29 Dec: 30 Dec stays
def test_loading_the_same_day_twice_changes_nothing()         # second run: 0 changed rows
def test_nav_only_update_leaves_the_search_index_alone()      # funds_fts write count unchanged
def test_rename_keeps_the_old_name_searchable()               # new name arrives; MATCH on the old one still finds the code
def test_late_nav_is_filled_in_by_the_next_run()              # fund missing on 30 Dec appears after a refetch
def test_history_is_stored_for_growth_only()                  # an idcw row adds nothing to nav_history
def test_name_with_apostrophe_and_sql_is_stored_as_text()     # "Children's'); DROP TABLE funds;--"
def test_verify_name_refuses_any_other_database()             # "mindwell" -> SystemExit, no query sent
def test_budget_stops_before_the_next_batch()                 # max_writes=100 -> BudgetReached, progress kept
def test_month_end_skips_weekends_and_holidays():
    assert month_end_date({"2026-10-30": 8600, "2026-10-31": 1800}) == "2026-10-30"
def test_backfill_resumes_with_the_next_missing_month()       # newest month first; finished months skipped
def test_held_day_writes_nothing_and_records_status_held()
```

- [ ] **Step 3: Run** `uv run pytest loader/tests -v`. Expected: FAIL.
- [ ] **Step 4: Implement `store.py` with this SQL.** Send each batch as **one JSON parameter**. That avoids D1's limits on parameters and statement length, and nothing from outside is ever pasted into SQL. Keep each parameter under 1.5 MB (D1's limit is 2 MB).

```sql
INSERT INTO funds (code,name,fund_house,category,plan,option,isin,nav,nav_date)
SELECT value->>0,value->>1,value->>2,value->>3,value->>4,value->>5,value->>6,value->>7,value->>8
FROM json_each(?1) WHERE true
ON CONFLICT(code) DO UPDATE SET
  aliases = CASE WHEN excluded.name <> funds.name
                 THEN trim(funds.aliases || ' | ' || funds.name, ' |') ELSE funds.aliases END,
  name = excluded.name, category = excluded.category,
  nav = excluded.nav, nav_date = excluded.nav_date
WHERE excluded.nav_date > funds.nav_date;

INSERT INTO nav_history (code,nav_date,nav)
SELECT f.code, ?2, j.value->>1
FROM json_each(?1) AS j JOIN funds AS f ON f.code = j.value->>0
WHERE f.option = 'growth'
ON CONFLICT DO NOTHING;
```

- [ ] **Step 5: Implement `d1.py`.** Use the REST endpoint `POST /accounts/{id}/d1/database/{id}/query`. Call `verify_name()` before anything else: a D1 token covers every database in the account, so this check is what protects your other projects.
- [ ] **Step 6: Implement `daily.py`.** Refetch the last 5 calendar days, oldest first, so late NAVs and holidays sort themselves out. The baseline is `rows_seen` from the latest `ok` daily run with at least 5,000 rows. For codes not yet in `funds`, use `fetch_one`, or `fetch_catalogue` if there are more than 200.
- [ ] **Step 7: Implement `backfill.py`.** For each month, newest first, step back from the last calendar day to the first full trading day. Load funds and history, record the run, and stop cleanly at the write budget.
- [ ] **Step 8: Start `aliases.csv`** with columns `code,old_name,source_url`. Begin with Axis Bluechip (codes 120465 and 112277). Add nine more well-known renames, each only with a public source link. Later renames are caught automatically by the SQL above.
- [ ] **Step 9: Run** `uv run pytest loader/tests -v`. Expected: PASS.
- [ ] **Step 10: Commit** `feat: store NAVs in D1 with a write budget`.

### Task 1.3: Go live on day one

**Files:**
- Create: `src/index.ts`, `public/index.html`, `cloudflare.config.ts`, `e2e/live.spec.ts`, `playwright.config.ts`, `.github/workflows/ci-deploy.yml`, `load.yml`, `backfill.yml`
- Test: `test/health.test.ts`

**Interfaces:**
- Consumes: the `load_runs` table
- Produces: `GET /health` returning `{ status: "ok" | "stale" | "empty" | "quota", latestNavDate: string | null, ageDays: number | null, lastLoad: string | null }`; binding `DB` (D1); `latestFullDay(db): Promise<string | null>` in `src/queries.ts`

- [ ] **Step 1: Write the failing tests** using `readD1Migrations` and `applyD1Migrations`: 5 days old gives 200 `ok`; 6 days old gives 503 `stale`; an empty table gives 503 `empty`; a D1 daily-limit error gives 503 `quota`. An unknown path gives 404.
- [ ] **Step 2: Run** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement `/health`.** A 503 lets Upptime raise the alert with no extra setup. It also covers the case where GitHub switches off the schedule after 60 quiet days.
- [ ] **Step 4: Build the home page** as a static file, so it does not use Worker requests: one sentence, how to add the server, the live data date from `/health`, one saved example, the credit "NAV data via mfnav.in", and "Facts only, not investment advice". It must work at 360 px wide.
- [ ] **Step 5: Run** `npm test && npx cf build`. Expected: PASS.
- [ ] **Step 6: STOP and ask** for the go-ahead to create the database, push to the public repo and deploy.
- [ ] **Step 7: After a yes:** run `npx cf d1 create --name fundfacts`, put its ID in `cloudflare.config.ts`, then `npx cf d1 migrations apply <ID>`. You add these GitHub secrets: `CLOUDFLARE_ACCOUNT_ID`; `CLOUDFLARE_API_TOKEN` (Workers Scripts: Edit); `D1_LOADER_TOKEN` (D1: Edit).
- [ ] **Step 8: Write the workflows.**
  - `ci-deploy.yml`: on every push, run the Python and TypeScript tests, lint and `cf build`. On `main` only, save the current version ID, run `npx cf deploy --prebuilt`, then the live browser test. If that test fails, run `npx cf workers deployments create --worker fundfacts --strategy percentage --versions '[{"version_id":"<previous>","percentage":100}]'` and fail the job.
  - `load.yml`: `python -m loader.daily` at 20:47 and 04:47 UTC (02:17 and 10:17 IST). The source updates at about 01:00 IST; the second run is a catch-up and costs almost nothing if there is no new data.
  - `backfill.yml`: daily at 06:17 UTC and on demand, 50,000 writes at most. Remove its schedule once all 61 months are done.
- [ ] **Step 9: Write `e2e/live.spec.ts`:** at 360 px the page loads with no sideways scroll, shows a data date and the credit, and `/health` returns 200.
- [ ] **Step 10: Push, then check** that the deploy and daily load pass. Start the backfill the next day and check that too. Save the measured `rows_written` and `rows_read` to `results/load-cost.json` and compare them with the budget table. **If a daily load after the first one writes more than 25,000 rows, stop and tell me before continuing.**
- [ ] **Step 11: Commit** `feat: first live version`. **STOP: teach, ask one question, wait for "next".**

---

# Task 2: Calculations

**Files:**
- Create: `src/returns.ts`
- Test: `test/returns.test.ts`

**Interfaces:**
- Produces:

```ts
type NavPoint = { date: string; nav: number };              // date is YYYY-MM-DD
type ReturnResult = {
  startNav: number; endNav: number; days: number;
  change: number;                                           // percent, 2 decimals: 25.99 means 25.99%
  cagr: number | null;                                      // percent a year; null under 365 days
  usedDates: { from: string; to: string };
};
function navOnOrBefore(points: NavPoint[], date: string): NavPoint | null
function computeReturn(start: NavPoint, end: NavPoint): ReturnResult
function refuseReason(option: string): string | null
function isRealDate(s: string): boolean
```

- [ ] **Step 1: Write the failing tests.**

```ts
// 2021-01-01 to 2024-01-01 is exactly 1,095 days
expect(computeReturn({ date: "2021-01-01", nav: 10 }, { date: "2024-01-01", nav: 20 }))
  .toMatchObject({ days: 1095, change: 100, cagr: 25.99 });
// one day short of a year, then exactly a year
expect(computeReturn(p("2023-01-01", 10), p("2023-12-31", 11))).toMatchObject({ days: 364, change: 10, cagr: null });
expect(computeReturn(p("2023-01-01", 10), p("2024-01-01", 11))).toMatchObject({ days: 365, change: 10, cagr: 10 });
// a loss
expect(computeReturn(p("2021-01-01", 20), p("2024-01-01", 10)).cagr).toBe(-20.63);
// a holiday uses the last earlier NAV and reports its date
expect(navOnOrBefore([p("2026-01-23", 50), p("2026-01-27", 51)], "2026-01-26")).toEqual(p("2026-01-23", 50));
expect(navOnOrBefore([p("2026-01-23", 50)], "2026-01-22")).toBeNull();
// plans that pay out are refused with a reason
expect(refuseReason("idcw")).toContain("pays money out");
expect(refuseReason("other")).toContain("cannot confirm");
expect(refuseReason("growth")).toBeNull();
expect(isRealDate("2023-02-30")).toBe(false);
```

- [ ] **Step 2: Run** `npm test -- returns`. Expected: FAIL.
- [ ] **Step 3: Implement.** `days` is counted in UTC between the **used** dates, not the requested ones. Round only at the end. No imports, no database.
- [ ] **Step 4: Run** `npm test -- returns`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: return calculations`, redeploy. **STOP: teach, ask one question, wait for "next".**

---

# Task 3: The server

### Task 3.1: Search, NAV and status tools

**Files:**
- Create: `src/server.ts`, `src/text.ts`
- Modify: `src/queries.ts`, `src/index.ts` (add `/mcp`)
- Test: `test/search.test.ts`, `test/tools.test.ts`, `test/seed.ts`

**Interfaces:**
- Consumes: `latestFullDay` and the tables from Task 1
- Produces:
  - `createServer(): McpServer`
  - `searchFunds(db, query, limit): Promise<{ funds: Fund[]; rowsRead: number }>`, `getFund(db, code): Promise<Fund | null>`
  - `Fund = { code, name, category, plan, option, active }`, plus `nav` and `navDate` from `getFund`
  - `toFtsQuery(input: string): string | null`
  - `result(data, text, dataDate)` and `toolError(text)` in `text.ts`. Every success includes `dataDate` and `notice`
- `option` is an addition to the spec's `search_funds` output. Without it, an assistant cannot tell which plan `calculate_return` will accept.

- [ ] **Step 1: Write the failing tests,** using the real client against the Worker in-process ([SDK testing guide](https://github.com/modelcontextprotocol/typescript-sdk/blob/main/docs/testing.md)).

```ts
expect(toFtsQuery('axis "blue* OR (')).toBe('"axis"* "blue"* "or"*');
expect(toFtsQuery("fund plan scheme")).toBeNull();       // only filler words
// search_funds
"axis large cap"  -> Direct and Regular plans both listed, text says "Ask the user which one"
"axis bluechip"   -> code 120465, found by its old name
'axis "blue* OR (' -> no error
"zzzz"            -> empty list and a hint to try the fund house name; not an error
query of 1 or 81 characters, or limit 21 -> isError
// active: NAV date no more than 10 days before the latest full day in the data
10 days old -> active true;  11 days old -> active false
// get_nav
120465 -> nav, navDate, dataDate, notice
999999 -> isError, "No fund has code 999999. Use search_funds to find the right code."
// get_data_status -> { latestNavDate, schemes, lastLoad }
```

- [ ] **Step 2: Run** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement.** Put schemas and the handler at module level, since each request has only 10 ms of CPU: `createMcpHandler(createServer, { responseMode: "json" })`. `toFtsQuery` lowercases, keeps letters and digits, drops the filler words `fund`, `plan`, `scheme` and `mutual`, and turns each word into a quoted prefix. Sort active funds first, then by search rank, then by code. Never sort by return.
- [ ] **Step 4: Write the tool descriptions and server `instructions`.** Say what each tool does, when to use it and what to call first. Tell the assistant to ask which fund when several match, and to give facts, not a recommendation, when asked what to buy. Mark every tool `readOnlyHint: true`. Set `cacheHints: { "tools/list": { ttlMs: 3_600_000, cacheScope: "public" } }`.
- [ ] **Step 5: Run** `npm test`. Expected: PASS.
- [ ] **Step 6: Commit** `feat: search, NAV and status tools`.

### Task 3.2: Return and comparison tools, old and new clients

**Files:**
- Modify: `src/server.ts`, `src/queries.ts`, `src/text.ts`
- Test: `test/return-tools.test.ts`, `test/protocol.test.ts`, `e2e/legacy-client.ts`

**Interfaces:**
- Consumes: `computeReturn`, `navOnOrBefore`, `refuseReason`, `isRealDate`, `getFund`
- Produces:
  - `navAt(db, code, date): Promise<NavPoint | null>` (`WHERE code=? AND nav_date<=? ORDER BY nav_date DESC LIMIT 1`, reads one row)
  - `series(db, code, from, to): Promise<NavPoint[]>` (last point of each month)
  - `CompareRow = { code, name, plan } & (ReturnResult | { error: string })`
  - `compare_funds` returns `structuredContent: { rows, dataDate, notice }` and `_meta: { series: { code, name, points }[] }`. The chart reads `_meta`, which keeps about 300 numbers out of the assistant's context

- [ ] **Step 1: Write the failing tests.**

```ts
// calculate_return
growth fund, 5 years           -> matches computeReturn; usedDates shown
IDCW plan                      -> isError with the reason, and suggests the growth plan
2024-03-15 to 2024-03-28       -> isError: both dates use the 2024-02-29 NAV; choose dates further apart
from before our data           -> isError: "FundFacts has NAVs for this fund from 2021-12-31."
closed fund, to = today        -> result, plus a note with its last NAV date
used date over 7 days earlier  -> note: older history is month-end only
from after to, or 2023-02-30   -> isError in plain words
to in the future               -> uses the latest NAV and shows its date
// compare_funds
2 to 5 codes                   -> rows in the order given, never sorted by return
same code twice                -> counted once; fewer than 2 left -> isError
one IDCW code among three      -> that row has an error, the other two have results
used dates differ              -> note that the periods are not the same
1 or 6 codes                   -> isError
```

- [ ] **Step 2: Write the protocol tests.** `tools/list` returns exactly five tools in the same order each time, all with input and output schemas. `server/discover` lists `2026-07-28`. An unknown method gives HTTP 404. A 2025-style `initialize` request gets a normal reply.
- [ ] **Step 3: Run** `npm test`. Expected: FAIL. Then implement and run again. Expected: PASS.
- [ ] **Step 4: Test a real older client.** `e2e/legacy-client.ts` uses `@modelcontextprotocol/sdk` 1.32.3 against `npx cf dev`, lists the tools and calls `search_funds`. Expected: five tools and a result.
- [ ] **Step 5: Check with the Inspector:** `npx @modelcontextprotocol/inspector@2.21.0 --cli http://localhost:<port>/mcp --method tools/list`, then one `tools/call` for each tool. Expected: no errors.
- [ ] **Step 6: Redeploy, then measure CPU** for 50 live calls to each tool and save `results/cpu.json`. **If the 95th percentile is above 8 ms, stop and fix it before Task 4,** because the limit is 10 ms.
- [ ] **Step 7: Commit** `feat: return and comparison tools`. **STOP: teach, ask one question, wait for "next".**

---

# Task 4: The chart

**Files:**
- Create: `src/chart/model.ts`, `src/chart/view.ts`, `src/chart/index.html`, `vite.chart.config.ts`
- Modify: `src/server.ts`, `package.json` (build the chart before the Worker)
- Test: `test/chart-model.test.ts`, `e2e/chart.spec.ts`

**Interfaces:**
- Consumes: `_meta.series` from `compare_funds`
- Produces: `buildChart(series, { width, height }): { lines: { name, path, last }[]; xTicks; yTicks }`; resource `ui://fundfacts/compare.html`

- [ ] **Step 1: Read the current [MCP Apps docs](https://apps.extensions.modelcontextprotocol.io/api/)** and the `dataviz` skill. List anything that differs from this task.
- [ ] **Step 2: Write the failing tests.** Every line starts at 100, so funds with different NAVs can be compared (NAV 50 to 75 gives 100 to 150). A fund that starts later begins at its own first date. One point draws a dot, not a broken line. A flat line does not divide by zero. Five funds give five lines in the order given.
- [ ] **Step 3: Implement `model.ts`** (pure functions) and `view.ts`: plain SVG with no chart library, `App` from `@modelcontextprotocol/ext-apps`, `ontoolresult` set before `connect()`, host colours for light and dark mode. Label lines directly as well as by colour. Show the data date, "Start = 100", the notice and the credit.
- [ ] **Step 4: Register it** with `registerAppTool` and `registerAppResource`, and import the built single file with `?raw`. The text result must be complete without the chart: one line per fund with dates, change and yearly return.
- [ ] **Step 5: Write `e2e/chart.spec.ts`:** at 360 px and 800 px, in light and dark, five funds draw five lines with no overflow. A fund named `<img src=x onerror=alert(1)>` appears as plain text.
- [ ] **Step 6: Run** `npm test && npx playwright test`. Expected: PASS.
- [ ] **Step 7: Try it in the ext-apps `basic-host` example,** then in a real assistant that supports MCP Apps. Save a screenshot for the README.
- [ ] **Step 8: Commit** `feat: comparison chart`, redeploy. **STOP: teach, ask one question, wait for "next".**

---

# Task 5: Limits, skill and evaluation

### Task 5.1: Limits

**Files:**
- Create: `src/limits.ts`
- Modify: `src/index.ts`, `src/server.ts`, `cloudflare.config.ts`
- Test: `test/limits.test.ts`

**Interfaces:**
- Produces: `visitorKey(request, salt): Promise<string>`; `withBudget(handler)`, which wraps every tool; `resetText(now: Date): string`
- Constants: `VISITOR_LIMIT = 120` a minute, `DAILY_CALLS = 10_000`, `DAILY_ROWS_READ = 2_000_000`, `MAX_BODY_BYTES = 16_384`

- [ ] **Step 1: Write the failing tests.**

```ts
visitorKey -> SHA-256 of salt + IP; the raw IP never appears; IPv6 uses the first 64 bits
request 121 in a minute -> HTTP 429 with Retry-After: 60
body over 16 KB -> HTTP 413
call 10,001, or 2,000,001 rows read -> isError, not an HTTP error, so the assistant can explain it
resetText(2026-12-31T20:48:00Z) -> "resets at 00:00 UTC (05:30 IST), in 3 h 12 min"
D1 error "exceeded D1's free tier daily row read limit" -> the same daily-limit message
usage counter cannot be written -> the tool still answers
new UTC day -> the count starts again
```

- [ ] **Step 2: Run** `npm test -- limits`. Expected: FAIL. Then implement with `bindings.rateLimit({ namespace, simple: { limit: 120, period: 60 } })`, the `usage` table (one write per call, after the reply is sent) and an `IP_SALT` secret. Run again. Expected: PASS.
- [ ] **Step 3: Test on the live address.** Set `DAILY_CALLS` to 3 in a preview version, make 4 calls and check the message. Load the home page and check that it still works. Restore the value.
- [ ] **Step 4: Commit** `feat: visitor limit and daily cap`.

### Task 5.2: Skill and evaluation

**Files:**
- Create: `skill/SKILL.md`, `eval/questions.jsonl`, `eval/complete.ts`, `eval/run.ts`, `scripts/returns_check.ts`, `scripts/latency.ts`
- Test: `test/eval-score.test.ts`

**Interfaces:**
- Produces: `complete(messages, schema?): Promise<unknown>`, with the provider and model set in `.env`; `score(expected, actual): { tool: boolean; inputs: boolean }`; `npm run results`, which repeats every measurement

- [ ] **Step 1: Write 50 questions** as `{ id, question, expect: [{ tool, args }] }`: 12 search, 8 NAV, 12 return, 8 comparison, 3 status, and 7 hard ones (which fund to buy, near-identical Direct and Regular names, a renamed fund, a merged fund, a date before the fund existed, an IDCW return, and a non-fund question that needs no tool). **You check the expected answers before any model runs.**
- [ ] **Step 2: Write the failing scoring tests.** Right tool and inputs, wrong tool, right tool with a wrong date, codes in a different order (still right), and no tool expected but one used. Implement and pass.
- [ ] **Step 3: Implement `run.ts`.** Give the model the live tool list and allow up to 4 steps per question against the local server with fixed test data. Save every answer in `eval/cache/`, so a rerun is free and an interrupted run continues.
- [ ] **Step 4: Pick two models** after reading the limits page in your Groq and Gemini accounts. Groq's free tier is about 200,000 tokens a day, so expect one round to be spread over two days or more. A small local model is the fallback.
- [ ] **Step 5: Run round one** and save `results/eval-1.json`. Improve the descriptions **once**, run again and save `results/eval-2.json`. Fill in the spec's table from these files, even if the second score is lower.
- [ ] **Step 6: Write `skill/SKILL.md`:** search first, ask when several match, use growth plans for returns, always give the dates used, and never recommend.
- [ ] **Step 7: Measure.** `returns_check.ts` writes 20 varied cases to `results/returns-check.csv` with an empty column for your spreadsheet answers. `latency.ts` makes 100 live calls, slowly enough to stay under the visitor limit, and saves the median and 95th percentile.
- [ ] **Step 8: Commit** `feat: skill and evaluation`, redeploy. **STOP: teach, ask one question, wait for "next".**

---

# Task 6: Publish

**Files:**
- Create: `server.json`, `README.md`, `LICENSE` (MIT, code only), `.github/workflows/publish.yml`

- [ ] **Step 1: Write the README** in the spec's order: one sentence, screenshot, link, results table, "What fails" with 3 real examples from `results/`, how to run it. Add the data credit, the terms position from `DATA_SOURCES.md`, and the monthly check that scheduled jobs are still on.
- [ ] **Step 2: Test the one-command start.** `npm run setup` installs everything, applies migrations to a local database, loads the saved sample and starts the server. Check it in a fresh clone in another folder.
- [ ] **Step 3: Write `server.json`:**

```json
{
  "$schema": "https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json",
  "name": "io.github.patelhashilkumar/fundfacts",
  "title": "FundFacts",
  "description": "Indian mutual fund NAVs, returns and comparison charts. Facts only, not advice.",
  "version": "1.0.0",
  "remotes": [{ "type": "streamable-http", "url": "https://fundfacts.your-people.workers.dev/mcp" }]
}
```

- [ ] **Step 4: Check the git history for keys** with a secret scanner. Expected: none found.
- [ ] **Step 5: Reread the [registry guide](https://modelcontextprotocol.io/registry/remote-servers).** It is still in preview. Then run `mcp-publisher validate`. Expected: valid.
- [ ] **Step 6: STOP and ask** before publishing. Confirm that D1 (the data source) is settled.
- [ ] **Step 7: After a yes,** publish from `publish.yml` on a version tag, using `mcp-publisher login github-oidc`, so no key is stored. Pin `mcp-publisher` to v1.8.63 and verify its signature, as the [guide](https://modelcontextprotocol.io/registry/github-actions) shows.
- [ ] **Step 8: Check** that the registry lists the server and that a fresh assistant can connect through it.
- [ ] **Step 9: Commit** `docs: publish FundFacts`. **STOP: teach, ask one question.**

## Finished means

- [ ] The live address works at 360 px wide with no login (`e2e/live.spec.ts`)
- [ ] The browser test, daily cap and fallback were all tested on the live address (Tasks 1.3, 5.1)
- [ ] One command starts it on a new computer; one command repeats the results (Tasks 6, 5.2)
- [ ] Tests and lint pass in GitHub Actions; no keys in the git history; licence and credits added
- [ ] Yours: status page, portfolio link, spreadsheet check, a day of real use, video, and explaining every file without notes

---

## If you choose AMFI directly (after written permission)

Only `loader/mfnav.py` and the daily check change. Replace it with `loader/amfi.py`, which produces the same `NavRow` and `DayPage`.

- **Daily file** (`NAVAll.txt`) has **8 columns**, not the 6 in older tutorials: `Scheme Code;ISIN Div Payout/ ISIN Growth;ISIN Div Reinvestment;Scheme Name;Plan;Option;Net Asset Value;Date`. Dates look like `30-Dec-2026`.
- **History report** (`DownloadNAVHistoryReport_Po.aspx?frmdt=…&todt=…`, 90 days at most) uses a **different order**: `Scheme Code;Scheme Name;Plan;Option;ISIN;ISIN;Net Asset Value;Date`. Read columns by header name, never by position.
- **Tests:** the spec's four cases (fund house heading, blank line, "N.A.", old date), plus a zero NAV and both column orders.
- **Plan and option** are free text with 353 spellings, and 5,621 rows leave both blank. Growth means it contains "growth" and none of "idcw", "dividend", "payout" or "bonus". Blank means `unknown`, which is refused for returns.
- **The 20% check becomes simple,** because the file always lists every scheme (14,579 today). Compare total rows with the last run.

## Sources

- [MCP 2026-07-28 changes](https://modelcontextprotocol.io/specification/2026-07-28/changelog) · [Stateless MCP on Workers](https://developers.cloudflare.com/agents/model-context-protocol/apis/handler-api/) · [SDK caching hints](https://github.com/modelcontextprotocol/typescript-sdk/blob/main/docs/clients/caching.md)
- [MCP Apps quickstart](https://github.com/modelcontextprotocol/ext-apps/blob/main/docs/quickstart.md) · [Inspector CLI](https://github.com/modelcontextprotocol/inspector/blob/main/clients/cli/README.md)
- [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/) · [D1 limits](https://developers.cloudflare.com/d1/platform/limits/) · [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) · [Rate limiting](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) · [Cache API](https://developers.cloudflare.com/workers/runtime-apis/cache/)
- [`cf` in CI](https://developers.cloudflare.com/cf/ci/) · [Workers Vitest plugin](https://developers.cloudflare.com/workers/testing/vitest-integration/) · [Publish a remote server](https://modelcontextprotocol.io/registry/remote-servers)
- [AMFI terms](https://www.amfiindia.com/terms-of-use) · [mfnav.in terms](https://mfnav.in/terms) · [mfnav.in API](https://mfnav.in/llms.txt)
