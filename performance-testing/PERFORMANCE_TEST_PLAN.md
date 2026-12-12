# SoleSyndicate Performance Test Plan

## 1. Test objective

Evaluate the responsiveness, reliability, and capacity of the SoleSyndicate integrated listing workflow by measuring repeated reads from the React/Vite client through Supabase middleware and the operational `listings` database table.

## 2. Environment

| Item | Value |
|---|---|
| Application | SoleSyndicate |
| Application version / commit | `e6db2eb6` at repository current state |
| Operating system | Microsoft Windows 11 Home Single Language |
| Processor | Intel(R) Core(TM) i5-10300H CPU @ 2.50 GHz |
| RAM | 15.8 GB |
| Web server | Vite development server for local UI testing; Supabase hosted PostgREST for API |
| Programming language and runtime | JavaScript, Node.js/Vite |
| Application framework | React 19.3.1 |
| Database management system | Supabase hosted PostgreSQL |
| Database record count / dataset size | 1 listing record returned by Supabase `Content-Range: 0-0/1` |
| Testing tool and version | Grafana k6 v2.4.0 |
| Testing environment URL | Supabase project URL from `frontend/.env`; Vite URL after `npm run dev` |
| External dependency configuration | Supabase hosted API; no mutation requests; external AI and payment services are not in the selected workflow |
| Load generator location | Same Windows PC as the Vite and browser process |
| Date and time | 2026-12-10, 13:00 local time; baseline, load, and stress completed under the 10-VU approved limit |

The load generator and application/browser share this PC, so CPU, memory, network, and scheduling observations include competition for local resources.

## 3. Tool justification

| Selection factor | Assessment |
|---|---|
| Selected testing tool | Grafana k6 |
| Compatibility | Script-based HTTP testing supports the Supabase REST/PostgREST endpoint used by the application |
| Supported capabilities | Concurrent virtual users, fixed durations, HTTP checks, custom metrics, thresholds, and JSON summary export |
| Workload simulation | 1-VU baseline, 5-VU expected load, and 10-VU controlled stress |
| Metrics | Average, minimum, median, p90, p95, p99, throughput, HTTP failures, checks, and duration |
| Reproducibility | Versioned script and PowerShell runner read environment values from `frontend/.env` |
| Advantages | Lightweight, repeatable, suitable for CI or command-line evidence |
| Limitations | Does not execute browser rendering; this PC hosts both load generation and testing dependencies |

k6 is the final selection because it provides reproducible script-based API tests and explicit thresholds without introducing another application-specific testing layer.

## 4. Selected integrated workflow

**Workflow:** Retrieve the SoleSyndicate listing catalog.

The k6 workflow sends a Supabase REST request equivalent to `fetchListingsFromSupabase()`:

1. k6 sends an HTTP GET to `/rest/v1/listings`.
2. Supabase middleware authenticates the publishable key and applies PostgREST query rules.
3. PostgreSQL reads up to 50 active listing rows ordered by `created_at`.
4. Supabase returns JSON to k6.

| Component | Role | Possible concern |
|---|---|---|
| Frontend / client | Initiates catalog retrieval and renders result cards | Browser bundle, rendering, and network latency |
| Application service | Vite serves React; Supabase JS/PostgREST handles API communication | Client-side retries or repeated rendering |
| Custom API | Supabase RPC or REST endpoints | RLS, query shape, and serialization |
| Middleware | Supabase gateway/PostgREST | Queueing, connection limits, or gateway latency |
| Operational database | `public.listings` PostgreSQL table | Row count, sorting, RLS evaluation, locking, and indexes |
| External API | None in this read-only workflow | Not applicable |

## 5. Workload and acceptance criteria

| Metric | Acceptance target |
|---|---|
| p95 response time | Below 2,000 ms |
| HTTP error rate | Below 1% |
| Business correctness | More than 99% of checks pass |
| Expected workload | 5 virtual users |
| Maximum approved workload | 10 virtual users |
| Stopping condition | Stop immediately if HTTP failures exceed 10%, the script cannot connect, or external service disruption exceeds approved scope |

| Condition | Virtual users | Duration | Think time | Purpose |
|---|---:|---:|---:|---|
| Smoke | 1 | 10 s | 1 s | Confirm access, authentication, JSON shape, and script |
| Baseline | 1 | 60 s | 1 s | Establish reference performance |
| Load | 5 | 60 s | 1 s | Verify the expected operating workload |
| Controlled stress | 10 | 60 s | 1 s | Observe behavior beyond expected demand |

The 10-VU stress condition is a controlled stress test because it doubles the 5-VU expected workload and remains below the script ceiling of 20 VUs.

## 6. Test data and dependency mode

- Test data consists of current Supabase `listings` records.
- Do not insert, update, delete, or purchase records during tests.
- External AI, Cloudinary, and payment services are excluded.
- Use the Supabase hosted dependency only if database read access is available and the project owner authorizes testing.
- Record dataset size with the execution evidence.

## 7. Smoke and recovery procedure

1. Start Vite with `npm run dev`.
2. Run `k6 run -e ... -e VUS=1 -e DURATION=10s performance-test.js`.
3. Do not continue unless status 200, valid JSON, and field checks succeed.
4. Run baseline, wait 30 seconds, load, wait 30 seconds, then stress.
5. After stress, run another 1-VU smoke test.
6. Record whether response time, throughput, and errors return to baseline.
