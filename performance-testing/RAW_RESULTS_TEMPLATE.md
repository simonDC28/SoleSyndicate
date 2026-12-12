# Performance Results

Replace every `Not Available` only with measured evidence. Do not estimate or fabricate results.

## Test metadata

| Item | Smoke | Baseline | Load | Stress | Recovery |
|---|---|---|---|---|---|
| Date/time | 2026-12-10 | 2026-12-10 | 2026-12-10 | 2026-12-10 | 2026-12-10 |
| Virtual users | 1 | 1 | 5 | 10 | 1 |
| Actual duration | 10 s | 60 s | 60 s | 60 s | 10 s |

## Core metrics

| Metric | Baseline | Expected Load | Controlled Stress |
|---|---|---|---|
| Virtual users | 1 | 5 | 10 |
| Total HTTP requests | 47 | 241 | 486 |
| Successful requests | 47 | 241 | 486 |
| Failed requests | 0 | 0 | 0 |
| Average response time | 283.81 ms | 247.52 ms | 226.33 ms |
| Minimum response time | 161.05 ms | 158.05 ms | 148.12 ms |
| Maximum response time | 500.60 ms | 592.47 ms | 742.39 ms |
| p50 response time | 282.95 ms | 230.07 ms | 215.48 ms |
| p95 response time | 413.15 ms | 415.21 ms | 334.84 ms |
| p99 response time | 469.48 ms | 499.32 ms | 469.39 ms |
| Throughput | 0.772 req/s | 3.940 req/s | 7.945 req/s |
| HTTP error rate | 0.00% | 0.00% | 0.00% |
| Business correctness checks | 100.00% | 100.00% | 100.00% |
| CPU utilization | Not Monitored | Not Monitored | Not Monitored |
| Memory utilization | Not Monitored | Not Monitored | Not Monitored |
| Database observations | Not Monitored | Not Monitored | Not Monitored |
| Threshold status | Passed | Passed | Passed |

## Observed behavior

| Area | Baseline | Load | Stress | Recovery |
|---|---|---|---|---|
| Response trend | 283.81 ms avg | 247.52 ms avg | 226.33 ms avg | 364.25 ms avg |
| Throughput trend | 0.772 req/s | 3.940 req/s | 7.945 req/s | 0.696 req/s |
| Error rate | 0% | 0% | 0% | 0% |
| Timeout/dependency failure | None | None | None | None |
| Resource saturation | Not Monitored | Not Monitored | Not Monitored | Not Monitored |

## Bottleneck and improvement analysis

| Identified issue | Supporting evidence | Suspected cause | Affected component | Proposed improvement |
|---|---|---|---|---|
| No confirmed capacity bottleneck under approved 10-VU test | p95 remained 334.84 ms or less, errors remained 0%, and throughput increased | Not applicable from this evidence | Not confirmed | Repeat the test with higher approved concurrency and database monitoring |
| Dataset is too small for capacity conclusion | Supabase returned only 1 listing record | Small operational dataset | Database/query behavior | Populate a representative production-size dataset and retest |

Do not call an issue a confirmed bottleneck unless logs, resource observations, or comparable measurements support that conclusion.
