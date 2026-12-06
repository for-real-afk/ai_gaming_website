# Performance baseline

**Status: local baseline only. Staging numbers are pending.**

The staging keys (`.env.staging.local`) are not in the repo yet. Until they arrive, nothing here touches Supabase or Cloud Run. The staging section at the end lists what to measure once the keys arrive.

- Measured on 2026-12-06 at commit `f8dd3f8`. This is the last commit before any perf fix; its only change made `next build` pass lint.
- Machine: a Windows 11 laptop running `next start` (a production build) in **mock mode**, which uses memory stores and no database.
- What mock mode can't measure:
  - Supabase latency, DB CPU and connections
  - Cloud Run instance counts
  - LLM 429s
- What mock mode can measure:
  - bundle size and page weight
  - rendering cost
  - our own server overhead under concurrency
  - SQL plans and timings, using PGlite with all 22 migrations at 1,000-person scale

## 1. Frontend: Lighthouse (mobile, simulated 4G, 4× CPU)

Source files: `perf/lighthouse/before-*.json`. Summarise them with `node perf/lighthouse/summary.cjs perf/lighthouse/before-*.json`.

| Page | Score | LCP | TBT (lab proxy for INP) | CLS | JS transferred | First Load JS (build) |
|---|---:|---:|---:|---:|---:|---:|
| Home `/` | 0.75 | **3.4 s** | **670 ms** | 0 | 243 KB | **205 KB** |
| Leaderboard | 0.89 | 0.9 s | **450 ms** | 0 | 236 KB | **200 KB** |
| Play (Agent Breaker) | 0.94 | 0.9 s | **280 ms** | 0 | 311 KB | **266 KB** |
| Live `/live` | 0.92 | 0.9 s | **260 ms** | **0.101** | 214 KB | **212 KB** |

Bold means the value is over budget:
- LCP < 2.0 s
- TBT is used as the stand-in for INP < 200 ms
- CLS < 0.05
- First-load JS < 180 KB gzip

First Load JS per route comes from `next build` (`perf/build-before.txt`). Over budget:
- `/` 205 KB
- `/awards` 201 KB
- `/challenge` 197 KB
- `/challenge/[day]` 207 KB
- `/games/[id]` 204 KB
- play 266 KB
- `/leaderboard` 200 KB
- `/live` 212 KB

Why:
1. The full `framer-motion` bundle was in every route, through `Providers` (MotionConfig) and `SiteNav`. 21 files import `motion`, and none use `LazyMotion`.
2. `@supabase/supabase-js` (38.5 KB gzip) shipped to every board page. The browser used it for only two reads: `my_profile` and `awards`.
3. The play page bundled all three games: Breaker, Heist and Escape.
4. Home LCP is the "Play now" card. It renders only after hydration because it waits for the client clock (`useIstNow` starts as null).
5. `/dev/*` mockups were served in production.

## 2. Server: k6 against the local production build (mock mode)

Scripts are in `perf/k6/`. Raw output is in `perf/runs/before-local-*.{txt,json}`. In mock mode every request is the same demo player, so these numbers show our Node overhead, not DB contention.

| Scenario | Load | Requests | p50 | p95 | p99 | max | Failed requests |
|---|---|---:|---:|---:|---:|---:|---:|
| browse | 0 → 300 VUs, 3m50s | 19,795 (110/s) | 7.7 ms | 59 ms | 139 ms | 329 ms | 20%\* |
| game-night spike | 0 → 300 VUs in 60s, 4m30s | 23,934 (80/s) | 5.8 ms | 62 ms | 238 ms | 2.3 s | 0% |
| spike, actions only | | | 5.2 ms | 50 ms | 203 ms | 2.3 s | |
| spike, board data only | | | 5.4 ms | 46 ms | 205 ms | 428 ms | |

\* Every failure is `/api/boards`, which is a 404 in mock mode on purpose: mock mode computes boards in the browser. 1.5% of Breaker answers failed a check because all 300 VUs share one mock session. That's a test artefact.

Our side has headroom: p99 stays under 250 ms at 300 VUs on one Node process. The real risk is the round trips to Supabase on every request:

| Per signed-in page view (Supabase mode) | Round trips before rendering |
|---|---:|
| middleware `auth.getUser()` (Auth server) | 1 |
| `(site)/layout` `auth.getUser()` + `profiles.onboarded` | 2 |
| `currentPlayer()` → `getUser()` + `profiles` name | 2 |
| `isDryRun()` + `getFlags()`, both reading `app_settings` | 2 |
| **Total, all sequential** | **7** |

Every game action also made the `currentPlayer` and flags trips: about 4 before any game work.

## 3. Database: PGlite at 1,000 people

Run it with `npx --yes tsx@4.19.2 --conditions=react-server scripts/perf-explain.ts --plans`. Raw output is in `perf/runs/before-db.md`.

The data: 1,000 people, 70% of them playing each game night and 60% playing each daily challenge, which comes to about 5,300 `scores` rows. PGlite is single-threaded WASM, so read the ms as relative; Supabase Postgres will be faster.

| # | Query (board RPC behind `/api/boards`) | Median ms | Rows returned | JSON size |
|---:|---|---:|---:|---:|
| 1 | `overall_leaderboard()` (The Ladder) | 77.5 | 1,030 | 152 KB |
| 2 | `day_leaderboard(5)` | 59.9 | 692 | 102 KB |
| 3 | `team_leaderboard()` | 48.2 | 17 | 3 KB |
| 4 | `game_leaderboard('agent-breaker')` | 45.6 | 761 | 111 KB |
| 5 | `game_leaderboard('honeyhollow-heist')` | 38.8 | 694 | 110 KB |
| 6 | `challenge_leaderboard(null)` (week) | 35.6 | 1,007 | 148 KB |
| 7 | `challenge_leaderboard(1)` | 25.4 | 641 | 92 KB |
| 8 | own scores by player (indexed) | 0.9 | 4 | 1 KB |

From the plans:
- Every board call recomputes `game_placements` (a window `rank()` over all of `scores`) and aggregates all of `heist_progress`. It does this even for non-Heist games, where a join filter drops those rows afterwards.
- All of these are full scans of `scores` (about 5k rows, which is fine at this size). The board cost grows with the number of rows, not with traffic, because `/api/boards` already single-flights each board for 15 s per instance.
- At ≤ 8 instances and about 3 hot boards, the DB sees 1.6 board queries per second at most. That's under 10% of one core even at PGlite speed.
- The real cost was the payload. Each client poll (every 30 s) downloaded the whole board: 100–150 KB. At 300 clients that's about 1.5 MB/s out of one instance.

## 4. The ten slowest things, worst first

| # | What | Why it matters at 21:30 |
|---:|---|---|
| 1 | 7 sequential Supabase round trips per page view (3 of them to the Auth server) | Each costs network RTT. At 300 users that's about 2,100 calls a minute just to say "who are you" |
| 2 | LLM calls: 20 s timeout with a retry (Heist, up to about 40 s), 10 s (Breaker), no concurrency cap, no circuit breaker, a new client per call | A 429 storm queues every player for 20–40 s |
| 3 | `/api/boards` sends the whole board (1,030 rows, 152 KB) on every poll | Bandwidth and JSON parsing on phones |
| 4 | Home LCP 3.4 s: the main card renders only after hydration | Over the 2.0 s budget |
| 5 | First-load JS of 197–266 KB on 8 routes | Over the 180 KB budget |
| 6 | `overall_leaderboard` 77 ms per compute (PGlite) | Fine behind the 15 s cache. It would hurt if the cache were bypassed |
| 7 | Leaderboard TBT 450 ms: about 1,800 DOM nodes, framer `layout` on every row | INP risk on low-end phones |
| 8 | `day_leaderboard` and `team_leaderboard` re-run `ledger_points()` over everything | Same as row 6 |
| 9 | `/live` CLS 0.101 | Over the 0.05 budget |
| 10 | `game_results` aggregates all of `heist_progress` for every game board | Wasted work, small |

## 5. Staging: still to measure (once `.env.staging.local` arrives)

- [ ] k6: every scenario in `perf/k6/` against staging, signing in about 300 test users in `setup()` (`-e LOADTEST_USERS=300 -e LOADTEST_PASSWORD=…`, users from `scripts/loadtest-users-create.ts`)
- [ ] p50/p95/p99 per endpoint, error rate, Cloud Run instance count (Cloud Monitoring)
- [ ] Supabase DB CPU and active connections (dashboard → Reports), Realtime connections (expected 0)
- [ ] LLM 429s: count `{"evt":"llm","status":429}` log lines
- [ ] `EXPLAIN ANALYZE` of the same queries on staging Postgres with seeded data
