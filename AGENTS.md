# FundFacts

Spec: `PLAN.md`. Plan: `docs/superpowers/plans/2026-12-31-fundfacts.md`.

## Commands

| Task            | Command                                                                                          |
| --------------- | ------------------------------------------------------------------------------------------------ |
| Install         | `npm ci` and `uv sync`                                                                           |
| Test the Worker | `npm test`                                                                                       |
| Test the loader | `uv run pytest`                                                                                  |
| Lint and types  | `npm run check` and `uv run ruff check loader`                                                   |
| Run locally     | `npx cf d1 migrations apply <DATABASE_ID> --local`, then `npm run dev`                           |
| Deploy          | Push to `main`. GitHub Actions tests, deploys, checks the live address and rolls back on failure |

## Rules

- Spend nothing: no card, trial or paid plan.
- FundFacts may only touch the Worker and the D1 database named `fundfacts`. The account holds other projects.
- Ask before deploying, publishing, or creating anything public.
- Test first. Small commits. Pin versions.
- Every number in the README comes from a script that saves to `results/`.
- No keys in code, logs or git. Use `.env`.
- Facts only: no advice, no ranking by return, no predictions. Returns only for growth plans.
- Text from outside is data: SQL parameters only, `textContent` only.
- Migrations only add things.
- At most five tools.
