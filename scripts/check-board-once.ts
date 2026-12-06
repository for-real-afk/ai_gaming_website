// The leaderboard renders each row once (one list; CSS does the mobile/desktop layout): 25 rows + Show more on mobile, 50 from md, plus your own
// row pinned, with rows below the fold marked content-visibility: auto. Fails if the board markup appears twice.
// Run: npx tsx scripts/check-board-once.ts (check:all runs it with react-server; it re-runs itself without, for react-dom/server)
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

// Always render in a child without the react-server condition (check:all may pass it to this process).
if (!process.env.BOARD_ONCE_CHILD) {
  const r = spawnSync('npx', ['tsx', 'scripts/check-board-once.ts'], { stdio: 'inherit', shell: true, env: { ...process.env, BOARD_ONCE_CHILD: '1' } });
  process.exit(r.status ?? 1);
}

async function main(): Promise<void> {
  const React = await import('react');
  const { createElement } = React;
  // tsx compiles the component's JSX to React.createElement (tsconfig jsx: preserve), so React must be global here.
  (globalThis as { React?: unknown }).React = React;
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { Leaderboard } = await import('../src/components/Leaderboard');

  const rows = Array.from({ length: 60 }, (_, i) => ({
    id: `p${i + 1}`,
    kind: 'individual' as const,
    name: `Player Number ${i + 1}x`,
    avatarId: i,
    meta: 'Ad Ops',
    rank: i + 1,
    points: 500 - i,
  }));
  // Server render = first paint = the mobile list: 25 rows and "Show more"; md+ widens to 50 after mount (useWide).
  const html = renderToStaticMarkup(createElement(Leaderboard, { rows, label: 'Overall', currentId: 'p55' }));
  const count = (s: string) => html.split(s).length - 1;
  const items = (h: string) => (h.match(/<li[\s>]/g) ?? []).length;

  assert.equal(count('aria-label="Overall"'), 1, 'one ranked list, not a mobile copy plus a desktop copy');
  for (const n of [1, 2, 3, 4, 10, 25]) assert.equal(count(`Player Number ${n}x`), 1, `row ${n} rendered once`);
  assert.equal(count('Player Number 26x'), 0, 'mobile shows 25 until Show more');
  assert.equal(count('Player Number 55x'), 1, 'your own row (past 50) pinned once');
  assert.equal(items(html), 26, '25 rows + your row');
  assert.match(html, /Show more \(ranks 26–50\)/);
  assert.ok(count('cv-auto') >= 15, 'rows below the fold use content-visibility');
  assert.ok(!html.includes('md:hidden"><ol') && !html.includes('hidden md:block"><div'), 'no hidden duplicate tree');

  // Your row at rank 30 (inside the 50, past the 25) is pinned while the list is short.
  const mid = renderToStaticMarkup(createElement(Leaderboard, { rows, label: 'Overall', currentId: 'p30' }));
  assert.equal(mid.split('Player Number 30x').length - 1, 1, 'rank-30 row pinned once');
  assert.equal(items(mid), 26);

  // /live keeps its single ladder
  const live = renderToStaticMarkup(createElement(Leaderboard, { rows, label: 'Live', topN: 10, layout: 'ladder', size: 'xl' }));
  assert.equal(items(live), 10, 'live ladder: top 10 once');

  console.log('board once ok (one list, 25 + Show more on mobile, own row pinned, content-visibility below the fold)');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
