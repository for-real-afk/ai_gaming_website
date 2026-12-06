# Performance

## Budgets

| What | Budget | Now (local `next build`, 6 Dec) |
|---|---|---|
| First-load JS, `/games/[activityId]/play` | under 180 kB | 148 kB. Each game is its own chunk, loaded after the page. The Hot Seat play screen loads only after Start, or on resume |
| First-load JS, `/leaderboard` | — | 132 kB |
| First-load JS, `/live` | — | 144 kB |
| Leaderboard TBT (mobile, Lighthouse) | under 200 ms | **320 ms**, accepted for game night by the owner on 6 Dec (median of 5; was about 428 ms). See below |
| `/live` CLS (desktop, median of 5) | under 0.1 | **0.001**. TBT 0 ms, LCP 720 ms |

Shared JS for every page: 104 kB.

## How to measure

Measure against a production build, never `next dev`. Use mock mode locally, or the staging URL once `.env.staging.local` exists.

```bash
npm run build && npx next start -p 3100     # leave running in another terminal
```

Five runs per page. Take the **median**, not the best run:

```bash
for n in 1 2 3 4 5; do
  npx lighthouse@12 http://localhost:3100/leaderboard --quiet --only-categories=performance \
    --output=json --output-path=lh-leaderboard-$n.json --chrome-flags="--headless=new"
  npx lighthouse@12 http://localhost:3100/live --preset=desktop --quiet --only-categories=performance \
    --output=json --output-path=lh-live-$n.json --chrome-flags="--headless=new"
done
node -e "
for (const p of ['leaderboard','live']) {
  const runs = [1,2,3,4,5].map(n => require('./lh-'+p+'-'+n+'.json').audits);
  const med = k => runs.map(a => a[k].numericValue).sort((x,y) => x-y)[2];
  console.log(p, 'TBT', Math.round(med('total-blocking-time')), 'ms · CLS', med('cumulative-layout-shift').toFixed(3), '· LCP', Math.round(med('largest-contentful-paint')), 'ms');
}"
```

Keep the `lh-*.json` files out of git.

## What has been done

- **`/live` CLS:** the connection pill and the clock fill in after load. They now have fixed widths, so neither moves the header. The board skeleton rows have the same height as the real rows. The board animation uses transforms only, and transforms don't count towards CLS.
- **Errors:** every page has an error boundary with **Reconnect**:
  - the site boundary keeps the nav
  - the root boundary covers `/live` and the other full-screen pages
  - `global-error` covers a broken root layout
  - Reconnect re-fetches the page; games read their state back from the server.
- **Hot Seat:** the start screen is light. The play screen, its sounds (synthesised, no audio files) and the stage load after Start.

## Measured 6 Dec (mock data, local `next start`, Lighthouse 12)

Mobile preset for `/leaderboard`, desktop preset for `/live`. Five runs each; the median is the third-best value.

| Page | Build | TBT runs (ms) | TBT median | CLS median | LCP median | DOM nodes |
|---|---|---|---|---|---|---|
| `/leaderboard` | before: two copies of the board | 476, 433, 211, 423 (one of 5 runs wrote no report) | about 428 ms | — | — | 1,776 |
| `/leaderboard` | after: one list, 50 rows + own row | 340, 397, 335, 253, 233 | **335 ms** | 0.000 | 3,286 ms | 1,068 |
| `/leaderboard` | mobile shows 25 rows + "Show more" | 320, 375, 394, 253, 211 | **320 ms** | 0.000 | 3,178 ms | 943 |
| `/live` | after | 20, 0, 0, 0, 18 | **0 ms** | **0.001** | 720 ms | 367 |

What changed on `/leaderboard`:
- It renders **one** list. CSS lays it out as a podium and rows on mobile and as a ladder from `md` up. A test (`scripts/check-board-once.ts`) fails if the board markup appears twice.
- At most 50 rows plus your own row.
- Only rows whose rank changed animate, with a CSS transform and opacity. framer-motion is no longer used on this page.
- Rows below the first 8 use `content-visibility: auto`.

**Accepted, no more tuning (owner, 6 Dec).** 335 ms under Lighthouse's 4× CPU throttle on a loaded dev machine is fine for game night. One last change: on mobile the board renders the first 25 rows and a **Show more** button for ranks 26–50; your own row stays pinned. From `md` up all 50 render after the page loads.

Re-measured once after that change: **320 ms** median, 943 DOM nodes. The mock data has only 30 players, so here it removes 5 rows; with a full board it removes 25. Runs vary a lot on this machine (an earlier run of identical code gave 266 ms), so treat the 15 ms difference as noise. Most main-thread time is style, layout and paint, not the board's script.

## Staging

Load-test numbers come from staging and are still pending: they need `.env.staging.local`. Nothing in this file was measured on staging.
