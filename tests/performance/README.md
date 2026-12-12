# SoleSyndicate – Performance Tests

Grafana k6 tests for the **“Load the marketplace catalog”** workflow
(client → Supabase gateway → PostgREST → RLS → PostgreSQL `listings`).

| File | Purpose |
|---|---|
| `performance-test.js` | k6 script – sends the same request as `fetchListingsFromSupabase()` and checks the business response |
| `run-performance-tests.ps1` | Runs smoke → baseline → load → stress → recovery, saves UTF-8 logs, JSON summaries and CPU/memory samples |
| `generate-report.py` | Builds `performance-summary.csv`, the Task 7.1 table and the three Task 7.2 graphs from the k6 JSON |
| `test-plan.md` | Environment, tool justification, workflow, requirements, workloads, stopping and recovery rules |
| `results/` | Final run outputs (`baseline-results.txt`, `load-results.txt`, `stress-results.txt`, `recovery-results.txt`, `json/`, `resources-*.csv`, `performance-summary.csv`) |
| `results/run1-preliminary/` | Real results of the first run on 2026-12-10 (1/5/10 VUs) |
| `evidence/graphs/` | Generated graphs, one folder per run |
| `evidence/screenshots/` | Put Task Manager / Supabase dashboard / browser Network screenshots here |
| `../../docs/performance-analysis.md` | Results, bottleneck analysis, improvement, answers to Part 10 |

## Prerequisites

- k6 (`winget install k6 --source winget`), check with `k6 version`
- Python 3 with matplotlib (`pip install matplotlib`) for the graphs
- `frontend/.env` containing `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (never commit it)

## Run

From `tests/performance` in PowerShell:

```powershell
# 1. Smoke test only – must pass first
.\run-performance-tests.ps1 -Phases smoke

# 2. Full sequence: baseline 1 VU, load 10 VUs, stress 20 VUs, recovery 1 VU
.\run-performance-tests.ps1

# 3. Tables + graphs
python generate-report.py results
```

Keep Task Manager open during the run and take a screenshot during each phase. Open the Supabase dashboard (Reports → API / Database) and screenshot the request and CPU charts for the test window.

If PowerShell blocks the script: `Set-ExecutionPolicy -Scope Process Bypass`.

Manual single run (same as the course starter):

```powershell
k6 run -e SUPABASE_URL="https://<ref>.supabase.co" -e SUPABASE_ANON_KEY="<anon key>" -e VUS=10 -e DURATION=60s performance-test.js
```

## Comparable retest (Part 9)

The implemented improvement changes how often each open tab requests the catalog (8 s → 30 s, visible tabs only). To measure it with the same VUs, duration and environment, model each VU as one open browser tab and set the think time to the app’s poll interval:

```powershell
.\run-performance-tests.ps1 -Phases stress -ThinkTime 8  -Duration 120s -OutDir results\retest-before
.\run-performance-tests.ps1 -Phases stress -ThinkTime 30 -Duration 120s -OutDir results\retest-after
python generate-report.py results\retest-after --before results\retest-before --phase stress
```

This writes `results/retest-after/before-after.md` for the Part 9 table. Also record, in the browser DevTools Network tab, how many `listings` requests one idle tab makes in 2 minutes before and after the change.

## Safety

The script only accepts a `https://<ref>.supabase.co` URL, at most 20 VUs, and only sends GET requests. It aborts if more than 10% of requests fail. External APIs (DummyJSON, Platzi, RapidAPI, Gemini, Roboflow, Cloudinary) are never called by the tests.

## Evidence note

Run 1 console logs were saved by PowerShell 5.1 `Tee-Object` as UTF-16. They were converted to UTF-8 without changing content; the original files remain in the old `performance-testing/evidence/` folder in Git history. Never edit numbers in these files – regenerate them by re-running k6.
