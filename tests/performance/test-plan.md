# SoleSyndicate – Performance Test Plan

Integrated IT Final Project · Performance and Stress Testing laboratory (LO2 primary, LO1 and LO3 supporting)

## Part 1 – Testing environment

### Task 1.1 – Integrated application readiness

SoleSyndicate is a React 19 / Vite single-page sneaker marketplace. It has no separate custom backend server: the browser talks directly to Supabase (API gateway → PostgREST → PostgreSQL with Row Level Security, plus Realtime), and the storefront also merges product feeds from external APIs (DummyJSON, Platzi Fake Store, and The Sneaker Database on RapidAPI when a key is set). The listings workflow was confirmed functional with a 1-VU smoke test before any measured test (see `results/run1-preliminary/smoke-results.txt`).

### Task 1.2 – Testing environment

Values below come from `results/run1-preliminary/environment.txt`, recorded on the test PC. The runner writes a fresh `results/environment.txt` on every run.

| Environment information | Group response |
|---|---|
| Application name | SoleSyndicate |
| Application version / Git commit | `e6db2eb6` (main) |
| Operating system | Microsoft Windows 11 Home Single Language |
| Processor | Intel Core i5-10300H @ 2.50 GHz |
| RAM | 15.8 GB |
| Web server | Vite 8.3.8 dev server (frontend only, `http://127.0.0.1:5173`); the API under test is served by Supabase’s hosted API gateway + PostgREST |
| Programming language and runtime | JavaScript; Node.js (Vite) for the frontend; k6 JavaScript runtime for the tests |
| Application framework | React 19.3.1, `@supabase/supabase-js` 2.x |
| Database management system | Supabase hosted PostgreSQL |
| Database record count / dataset size | 1 row in `public.listings` at Run 1 (PostgREST `Content-Range: 0-0/1`); ≈ 765 bytes per response |
| Testing tool and version | Grafana k6 v2.4.0 |
| Testing environment URL | `https://<project-ref>.supabase.co/rest/v1/listings` (project URL read from `frontend/.env`, not committed) |
| External dependency configuration | Read-only. No inserts, updates, purchases, uploads, AI (Gemini/Roboflow) or Cloudinary calls. External catalog APIs (DummyJSON, Platzi, RapidAPI) are **excluded** from load so no unauthorized third-party traffic is generated |
| Load generator location | Same Windows PC that runs Vite and the browser |
| Date and time of testing | Run 1: 2026-12-10 (≈13:00 local). Final run: see `results/environment.txt` |

**Limitations to note.** k6 shares the PC with Vite and the browser, so local CPU/memory readings include all three. The server under test is hosted remotely, so every measurement includes internet latency between the PC and the Supabase region; results will differ on another network, at another time of day, or with a larger dataset. The Supabase project is on a shared hosted plan whose exact CPU/connection limits are not visible to us.

## Part 2 – Testing tool

### Task 2.1 – Justification

| Selection factor | Explanation |
|---|---|
| Selected testing tool | Grafana k6 (v2.4.0), plus PowerShell `Get-Counter` for CPU/memory and the Supabase dashboard for database observations |
| Compatibility with the application | The catalog workflow is an HTTPS GET to Supabase’s REST API with `apikey` and `Authorization` headers – exactly what k6’s `http` module sends. The script reproduces the app’s own query from `fetchListingsFromSupabase()` |
| Supported testing capabilities | Virtual users, fixed durations, think time, checks, thresholds with auto-abort, custom metrics, JSON summary export |
| Ability to simulate workloads | `VUS` 1–20 and `THINK_TIME` are environment variables, so baseline/load/stress/retest use one script with different parameters |
| Available performance metrics | avg/min/med/max/p90/p95/p99 response time, request rate, failed-request rate, check pass rate, bytes received, iteration duration |
| Reproducibility | Script and runner are versioned in Git; the runner reads the target from `frontend/.env`, records the environment, and runs phases in a fixed order with fixed cooldowns |
| Advantages | Lightweight CLI, low overhead on the shared PC, thresholds give a clear PASS/FAIL, output is plain text and JSON that can be committed as evidence |
| Limitations | Does not run the browser, so React rendering, three.js/GLB assets and the external catalog feeds are not measured; it cannot see inside Supabase (DB CPU, query plans) |
| Final justification | k6 is the only option among k6/JMeter/Postman that gives scripted, repeatable, threshold-checked API load from the command line with minimal setup. JMeter’s GUI adds overhead on an already shared PC, and Postman’s performance runner gives fewer percentile metrics |

## Part 3 – Integrated workflow

### Task 3.1 – System under test

**Business operation: “Load the marketplace catalog.”** Every shopper who opens SoleSyndicate triggers it, and it keeps running while the tab is open (realtime events, window focus, tab visibility and a background poll). It crosses client → Supabase gateway → PostgREST → RLS → PostgreSQL, so it exercises the integration path that every other feature depends on. A health check alone would not show this.

Request under test (identical to the app):

```
GET /rest/v1/listings?select=*&order=created_at.desc
apikey: <anon key>        Authorization: Bearer <anon key>
```

Expected business response: HTTP 200, a JSON array of listing rows, each with `id`, `brand`, `name` and a valid non-negative `price`, newest first.

### Task 3.2 – Integration dependencies

| Component | Role in the workflow | Possible performance concern |
|---|---|---|
| Frontend / Client | React SPA (`App.jsx`) calls `fetchListingsFromSupabase()` on load, on every Realtime change, on window focus, on tab visibility, and on an 8-second background timer; compares results with `JSON.stringify` before re-rendering | Each open tab generates its own stream of requests (7.5 per minute from the timer alone); stringify/compare cost grows with row count; 3D GLB assets and rendering are not covered by k6 |
| Application service | No custom server – business logic runs in the browser and in Supabase (RLS, SQL functions) | No server-side cache; every client hits the database directly |
| Custom API | Supabase PostgREST auto-generated REST API on `public.listings` (plus RPCs `purchase_listing_stock`, `delete_my_listing` outside this workflow) | `select=*` with no limit returns every column of every row, so payload and DB work grow linearly with listings |
| Middleware | Supabase API gateway (key validation, routing) → PostgREST (query building, RLS context); Supabase Realtime for change events | Gateway latency, connection pool and rate limits of the hosted plan; one Realtime channel per open tab |
| Operational database | PostgreSQL `public.listings`; RLS policy “Listings are public” (`using (true)`); indexes only on `owner_id` before this lab | `ORDER BY created_at DESC` with no index sorts the whole table each request; JSONB columns (`images`, `specs`, `option_stocks`) inflate row size |
| External API | DummyJSON (3 requests), Platzi Fake Store and The Sneaker Database (RapidAPI, if keyed), fetched once at page load in `loadAllExternalSneakers()` and merged into the catalog | No timeouts on `fetch`; third-party latency and rate limits. Each call catches errors and returns `[]`, so failures degrade gracefully. **Excluded from load testing** (not ours to load) |
| AI or analytics component | Gemini / Roboflow sneaker scanner and AI image detector | Not part of this workflow – **Not Applicable** |

## Part 4 – Test plan

### Task 4.1 – Performance requirements

| Metric | Target | Justification |
|---|---|---|
| Average response time | < 1,000 ms | A catalog should appear within about a second; the request crosses the internet to a hosted region |
| p95 response time | < 2,000 ms | Allows for network variance while still keeping 95% of shoppers under 2 s |
| HTTP error rate | < 1% | Catalog failure means an empty store |
| Business correctness checks | > 99% | The returned rows must be renderable product cards |
| Expected workload | 10 virtual users | See Task 4.2 |
| Recovery after stress | 1-VU recovery run has 0% errors, 100% checks, and p95 within 25% of the baseline p95 | Shows the service returned to normal, not just “still up” |

These targets are encoded as k6 thresholds (`avg<1000`, `p(95)<2000`, `rate<0.01`, `checks rate>0.99`).

### Task 4.2 – Workload conditions

| Condition | VUs | Duration | Think time | Purpose |
|---|---:|---:|---:|---|
| Smoke | 1 | 10 s | 1 s | Access, auth, JSON shape, script correctness |
| Baseline | 1 | 60 s | 1 s | Reference performance |
| Expected load | 10 | 60 s | 1 s | Expected operating workload |
| Controlled stress | 20 | 60 s | 1 s | 2× expected load, at the approved ceiling |
| Recovery | 1 | 30 s | 1 s | Confirm return to normal |

Cooldown between measured phases: 60 s.

**Why 10 VUs is “expected load”.** SoleSyndicate targets a small community marketplace; around 10 shoppers browsing at the same moment is a realistic busy period for the demo and early launch, and it is the course’s recommended expected load. Each k6 VU sends a request every ~1.3 s, which is far more aggressive than one real tab (the app’s background poll was every 8 s). So 10 VUs ≈ the request rate of about 60 open tabs polling every 8 s – a deliberately conservative model.

**Why 20 VUs is a stress test.** It doubles the expected load, i.e. it is beyond the operating condition we committed to, while staying at the approved safety ceiling enforced by the script (VUS ≤ 20). We are testing a shared hosted plan we do not control, so we do not push further.

> **Run 1 note.** The preliminary run on 2026-12-10 used 1 / 5 / 10 VUs and an explicit-column query with `limit=50` (`QUERY=limited`). Its real results are kept in `results/run1-preliminary/`. The final run uses the lab-recommended 1 / 10 / 20 VUs and the app’s real query.

### Task 4.3 – Test plan summary

| Test plan component | Group response |
|---|---|
| Test objective | Measure response time, throughput, error rate and correctness of the catalog workflow at baseline, expected load and controlled stress, find bottlenecks, and confirm recovery |
| Selected workflow | Load the marketplace catalog (client → Supabase gateway → PostgREST → RLS → PostgreSQL `listings`) |
| Target endpoint(s) | `GET {SUPABASE_URL}/rest/v1/listings?select=*&order=created_at.desc` |
| Expected business response | HTTP 200; JSON array; every row has `id`, `brand`, `name`; every `price` ≥ 0; ordered newest first |
| Workload justification | 1 VU reference; 10 VUs expected (≈ 60 polling tabs, course recommendation); 20 VUs = 2× expected at approved ceiling |
| Test data | Existing rows in `public.listings` (read-only). Row count recorded with each run |
| External dependency mode | Supabase: live, read-only, owned by our team. DummyJSON/Platzi/RapidAPI, Gemini, Roboflow, Cloudinary: excluded |
| Performance acceptance criteria | avg < 1,000 ms; p95 < 2,000 ms; errors < 1%; checks > 99%; recovery as defined in 4.1 |
| Maximum approved workload | 20 VUs, 60 s, 1 s think time |
| Stopping conditions | k6 auto-aborts if failures exceed 10% (after 15 s). Stop manually (Ctrl+C) on repeated 429/5xx responses, p95 above 5 s, a Supabase usage/health warning, or if the PC becomes unresponsive |
| Recovery procedure | 60 s cooldown → 1-VU 30 s recovery run → compare with baseline → open the app in a browser and confirm the catalog loads → check Supabase dashboard for errors |

## Part 5 – Execution checklist

### Task 5.1 – Smoke test (must pass before measured tests)

- [x] Target reachable (`HTTP status is 200`)
- [x] Responses correct (JSON array, required fields, valid price, ordering)
- [x] Authentication works (anon key accepted by the gateway)
- [x] Dependencies available or excluded (Supabase live; external APIs excluded)
- [x] Script works (no k6 errors)
- [x] No unexpected errors

Run 1 smoke: 8/8 requests succeeded, 24/24 checks passed (`results/run1-preliminary/smoke-results.txt`). The runner stops automatically if the smoke test fails.

### Tasks 5.2–5.5

Executed by `run-performance-tests.ps1` in the order smoke → baseline → load → stress → recovery, with outputs in `results/`. Analysis is in `docs/performance-analysis.md`.
