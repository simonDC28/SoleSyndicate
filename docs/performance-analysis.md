# SoleSyndicate – Performance and Stress Testing Analysis

Integrated IT Final Project · Workflow: **Load the marketplace catalog** · Tool: Grafana k6 v2.4.0

Test plan: [`tests/performance/test-plan.md`](../tests/performance/test-plan.md) · Script: [`performance-test.js`](../tests/performance/performance-test.js) · Raw evidence: [`tests/performance/results/`](../tests/performance/results/)

> **Status of evidence.** All numbers below come from k6 output files in the repository. Run 1 (2026-12-10, 1 / 5 / 10 VUs, explicit-column query with `limit=50`) is complete. The final run with the lab-recommended 1 / 10 / 20 VUs and the app’s real `select=*` query is produced by `run-performance-tests.ps1`; sections marked **[Final run]** are filled from `results/performance-summary.md` after it is executed. Nothing marked “Not Monitored” was measured, and no value was estimated.

## Part 7 – Results

### Task 7.1 – Recorded results (Run 1, preliminary)

Source: `tests/performance/results/run1-preliminary/json/*-summary.json`, generated table `performance-summary.md`.

| Performance metric | Baseline | Expected load | Stress |
|---|---|---|---|
| Virtual users | 1 | 5 | 10 |
| Actual test duration | 1m0s | 1m0s | 1m0s |
| Total HTTP requests | 47 | 241 | 486 |
| Successful requests | 47 | 241 | 486 |
| Failed requests | 0 | 0 | 0 |
| Average response time | 283.81 ms | 247.52 ms | 226.33 ms |
| Minimum response time | 161.05 ms | 158.05 ms | 148.12 ms |
| Maximum response time | 500.60 ms | 592.47 ms | 742.39 ms |
| p50 response time | 282.95 ms | 230.07 ms | 215.48 ms |
| p95 response time | 413.15 ms | 415.21 ms | 334.84 ms |
| p99 response time | 469.48 ms | 499.32 ms | 469.39 ms |
| Throughput (requests/sec) | 0.772 | 3.940 | 7.945 |
| HTTP error rate | 0.00% | 0.00% | 0.00% |
| Business correctness checks | 100% (141/141) | 100% (723/723) | 100% (1,458/1,458) |
| CPU utilization observations | Not Monitored | Not Monitored | Not Monitored |
| Memory utilization observations | Not Monitored | Not Monitored | Not Monitored |
| Database observations | Not Monitored (dataset: 1 row) | Not Monitored | Not Monitored |
| Threshold status | All passed | All passed | All passed |

Supporting timing breakdown from the same JSON files (average ms):

| Phase | Waiting (TTFB) | Connecting + TLS | Receiving |
|---|---:|---:|---:|
| Baseline | 282.27 | 3.91 | 1.03 |
| Load | 245.65 | 3.43 | 1.44 |
| Stress | 222.50 | 11.63 | 2.87 |

Post-stress recovery (1 VU, 10 s, `recovery-results.txt`): 7 requests, 0% errors, 100% checks, avg 364.25 ms, p95 462.60 ms.

### Task 7.1 – Recorded results [Final run, 1 / 10 / 20 VUs]

Paste `tests/performance/results/performance-summary.md` here after running `run-performance-tests.ps1` and `python generate-report.py results`. CPU and memory rows are filled automatically from `resources-*.csv`; add Supabase dashboard observations by hand from your screenshots.

### Task 7.2 – Graphs (Run 1)

![Response time](../tests/performance/evidence/graphs/run1-preliminary/response-time-comparison.png)

Average response time fell slightly as load rose and p95 stayed around 335–415 ms; the gap between average and p95 is about 130 ms at baseline and 110 ms at stress.

![Throughput](../tests/performance/evidence/graphs/run1-preliminary/throughput-comparison.png)

Throughput rose almost exactly in proportion to VUs (1× → 5.1× → 10.3×), so no saturation point was reached.

![Error rate](../tests/performance/evidence/graphs/run1-preliminary/error-rate-comparison.png)

No request failed in any condition.

Final-run graphs are written to `tests/performance/evidence/graphs/results/` by the same script.

## Part 8 – Bottlenecks

### Task 8.1 – Investigation

| Observation | Possible cause | Evidence we have / still need |
|---|---|---|
| ~99% of request time is “waiting” (TTFB); minimum is ~150 ms even at 1 VU | Internet round trip to the Supabase region plus gateway/PostgREST overhead dominates; DB work on 1 row is tiny | Have: k6 timing breakdown. Need: Supabase API report (server-side latency) to split network from server time |
| Average and p95 did **not** rise with load (they fell slightly) | Load was too low to cause queueing; warm connections and server caches after the first requests | Have: Run 1 results. Need: final run at 20 VUs and a larger dataset |
| Maximum and connection setup time rose under stress (max 501 → 742 ms; connect+TLS 3.9 → 11.6 ms avg, TLS max 326 ms) | 10 VUs each opening a new TLS connection at the same moment | Have: k6 breakdown. Effect is small and only in the tail |
| Throughput scales linearly | Closed-loop test: throughput ≈ VUs ÷ (think time + response time) = 10 ÷ 1.24 s ≈ 8.1 req/s, measured 7.9 | Have: iteration_duration. Shows the limit is our think time, not the server |
| Code review: catalog is re-fetched on a timer every 8 s by every open tab, plus on focus, visibility and realtime events, with no in-flight guard | Redundant client requests multiply load on the gateway and DB per open tab | Have: `App.jsx` source. Need: browser Network-tab count per tab (before/after) |
| Code review: app query is `select=*` with no limit; no index on `created_at` | Payload and sort cost grow linearly with the number of listings | Have: source and migrations. Need: `EXPLAIN ANALYZE` on a larger dataset |
| Code review: external catalog `fetch` calls have no timeout | A slow third-party API could leave part of the catalog loading indefinitely | Have: `sneakerApis.js`. Not load-tested by design |

### Task 8.2 – Bottleneck analysis

No bottleneck was **conclusively** identified in Run 1: every threshold passed with large margins and throughput never stopped increasing. The items below are evidence-backed risks, not proven bottlenecks.

| Identified issue | Supporting evidence | Suspected cause | Affected component | Proposed improvement |
|---|---|---|---|---|
| Latency floor of ~150–280 ms per catalog request | TTFB is 99% of request time; min 148 ms | Network distance to the hosted region + gateway overhead | Network / middleware | Choose the Supabase region closest to users; cache the catalog in the client between events |
| Redundant catalog requests from every open tab | `setInterval(loadAllListings, 8000)` plus focus/visibility/realtime triggers with no de-duplication | Polling even when Realtime is active and when the tab is hidden | Frontend → middleware → DB | **Implemented:** 30 s poll, visible tabs only, in-flight guard (Part 9) |
| Unbounded `select=*` sorted by `created_at` | App query in `supabaseClient.js`; only `owner_id` indexed | Full-table read and sort per request; payload grows with listings | Custom API / database | **Implemented:** `created_at desc` index. **Proposed:** select only needed columns and paginate |
| Test-validity gap in Run 1 | Run 1 script used explicit columns + `limit=50`, unlike the app | Script written before the app query was checked | Test design | **Fixed:** script now defaults to the app’s exact query (`QUERY=app`) |

## Part 9 – Improvement and retest

### Task 9.1 – Selected improvements

| Area | Improvement |
|---|---|
| API communication / frontend | Reduce redundant catalog requests: poll every 30 s instead of 8 s, only while the tab is visible, and skip a fetch while one is already running (`frontend/src/App.jsx`) |
| Database | Add index `listings_created_at_desc_idx` for the catalog’s `ORDER BY created_at DESC` (`supabase/migrations/202612100001_listings_created_at_index.sql`) |
| Test design | Script now reproduces the app’s real request |

### Task 9.2 – Implementation

**Implemented in code.** Realtime already reloads the catalog the moment a listing changes, so the 8-second timer was a backup that duplicated work. Expected effect, calculated from the code (not measured): one visible idle tab drops from 7.5 to 2 timer requests per minute (−73%), and hidden tabs drop to 0. The index has no measurable effect with 1 row; it is preventive for a growing catalog.

**Proposed, not implemented:** select only the columns `mapRowToProduct()` uses and paginate the catalog. Not done now because the listings table schema is not in our migrations, so a wrong column name would break the store. Validation: confirm the column list in Supabase, change the query, then rerun `QUERY=app` at 10 and 20 VUs and compare `data_received` and p95.

### Task 9.3 – Comparable retest [to run]

Same PC, network, dataset, 20 VUs, 120 s. Each VU models one open browser tab, with think time equal to the app’s poll interval:

```powershell
.\run-performance-tests.ps1 -Phases stress -ThinkTime 8  -Duration 120s -OutDir results\retest-before
.\run-performance-tests.ps1 -Phases stress -ThinkTime 30 -Duration 120s -OutDir results\retest-after
python generate-report.py results\retest-after --before results\retest-before --phase stress
```

Paste `results/retest-after/before-after.md` below and add a browser Network-tab screenshot counting `listings` requests from one idle tab over 2 minutes before and after.

| Performance metric | Before improvement | After improvement | Observed change |
|---|---|---|---|
| Average response time | [Final run] | [Final run] | |
| p95 response time | [Final run] | [Final run] | |
| Throughput (server requests/sec from 20 tabs) | [Final run] | [Final run] | |
| Error rate | [Final run] | [Final run] | |
| Business correctness checks | [Final run] | [Final run] | |
| Resource utilization | [Final run] | [Final run] | |

## Part 10 – Answers

### A. Testing environment and design

**1. Why k6?** The catalog workflow is a REST call to Supabase, which k6 reproduces exactly with headers and checks. It gives percentile metrics, thresholds that auto-abort, and JSON output we can commit, while using little CPU on a PC that also runs Vite and the browser. JMeter’s GUI and Postman’s runner were heavier or gave fewer metrics for the same test.

**2. How was expected workload chosen?** About 10 concurrent shoppers is a realistic busy period for a small community marketplace and matches the course recommendation. Because each VU requests every ~1.3 s, 10 VUs generate the request rate of roughly 60 open tabs on the old 8-second poll, so the model errs on the heavy side.

**3. Why is the third condition a stress test?** 20 VUs is twice the expected load, so it deliberately exceeds the operating condition we designed for, while staying at the approved ceiling. Run 1’s third condition (10 VUs) was only 2× its own expected load of 5 and did not produce any stress symptoms, which is why the final run raises it to 20.

**4. Limitations.** The load generator shares the PC with Vite and the browser; the server is a shared hosted Supabase plan whose limits we cannot see; all latency includes internet distance; the dataset is 1 listing, so DB cost is unrealistically small; k6 does not measure browser rendering or external APIs; CPU/memory and DB metrics were not captured in Run 1.

### B. Performance analysis

**5. Response time vs workload (Run 1).** It did not increase: average went 284 → 248 → 226 ms. Only the maximum grew (501 → 742 ms), showing occasional slower requests when 10 connections opened together. [Final run: compare 1 / 10 / 20.]

**6. Average vs p95.** p95 was 110–170 ms above the average in every condition (e.g. 284 vs 413 ms at baseline), meaning 1 in 20 shoppers waits noticeably longer than typical, mostly due to network variance. p95 stayed under 420 ms, far below the 2,000 ms target.

**7. Throughput.** 0.77 → 3.94 → 7.95 requests/s, proportional to VUs. It is bounded by think time, so the server never became the limit.

**8. Requirements met?** Yes in Run 1: averages under 300 ms (target 1,000), p95 under 420 ms (target 2,000), 0% errors (target < 1%), 100% checks (target > 99%). [Final run: confirm at 10 and 20 VUs.]

**9. Error rate under stress.** 0.00% (0 of 486 requests failed).

**10. Recovery.** Yes. The 1-VU recovery run had 0% errors, 100% checks and p95 of 462.6 ms, 12% above baseline p95 (413.2 ms), within our 25% recovery criterion. Its average (364 ms) was based on only 7 requests, so the final run extends recovery to 30 s.

### C. Systems integration analysis

**11. Which component contributed most?** The network path to Supabase and its gateway: 99% of each request was time-to-first-byte with a ~150 ms floor, while sending and receiving took about 1–3 ms.

**12. Middleware and external dependencies.** The Supabase gateway and PostgREST handled 10 concurrent users with no errors and no queueing. External catalog APIs were deliberately excluded from load; in the app they load once at startup and return an empty list on failure, so they cannot break the Supabase catalog, but they have no timeout.

**13. Evidence for suspected bottlenecks.** k6 timing breakdown (latency is network-dominated), linear throughput (no saturation), and source code (8-second polling by every tab, unbounded `select=*`, no `created_at` index). We do not have server-side DB metrics, so DB bottlenecks remain unconfirmed.

**14. Handling failures.** k6 aborts if failures exceed 10%. In the app, `fetchListingsFromSupabase()` throws on error and `App.jsx` logs it and still marks listings as loaded so the page renders; external API helpers catch errors and return `[]`. No failures occurred during the tests, so these paths were not exercised under load.

**15. Alternative technology or integration?** Yes, for scale: a server-side or edge cache (e.g. a Supabase Edge Function or CDN in front of a read-only catalog view) would remove repeated DB reads; relying on Realtime events instead of polling, and paginated queries, would cut traffic further. Hosting the project in the region nearest to users would lower the latency floor. For the current dataset these are not needed – the in-sourced Supabase backend already meets the targets.

### D. Continuous improvement

**16. Improvement.** Implemented reduced, visibility-aware, de-duplicated polling and a `created_at` index; fixed the test script to match the app query. Proposed column selection and pagination.

**17. Evidence it worked.** [Final run: before/after table from the retest and Network-tab screenshots.] From the code alone, timer requests per visible tab fall by 73% and hidden tabs stop polling.

**18. Further testing before real deployment.** Repeat with a realistic dataset (hundreds of listings with images); run from a machine separate from the app; capture Supabase dashboard CPU, connections and slow-query logs; test write workflows (create listing, checkout/`purchase_listing_stock`) with test data; soak test (30–60 min) for leaks; browser performance tests (Lighthouse) for the 3D/GLB assets; and confirm Supabase plan rate limits.

## Technical conclusion

The SoleSyndicate catalog workflow met every performance requirement in Run 1, with no errors, 100% correct business responses, and p95 latency below 420 ms up to 10 concurrent users. Response time was dominated by network distance to the hosted Supabase region, not by server processing, and throughput scaled linearly, so no capacity limit was reached. The main risks are architectural rather than observed: each open tab polled the database every 8 seconds and the catalog query is unbounded and unindexed. We reduced the polling, added an index, and corrected the test script to mirror the real query. The final 1 / 10 / 20-VU run and the polling retest will confirm these findings under the lab-recommended workload; results should be read with the limitations above, chiefly the single-row dataset and shared load-generator PC.
