// §9 pre-game rules: every game and the challenge has 3–5 "how to play" lines, the numbers in "how you score" match
// points.ts and the game configs, the week adds to 480, and gameStatus says which day a game closes.
// Run: npx --yes tsx@4.19.2 --conditions=react-server scripts/check-rules.ts
import assert from 'node:assert/strict';
import { BREAKER } from '../src/lib/breaker/config';
import { ESCAPE } from '../src/lib/escape/config';
import { GAMES, absStart, gameStatus } from '../src/lib/event';
import { CHALLENGE, CHALLENGE_DAY_MAX, GAME_MAX_POINTS, GAME_POINTS, breakerPoints, escapePoints, heistPoints, hotSeatPoints } from '../src/lib/points';
import { CHALLENGE_RULES, GAME_RULES } from '../src/lib/rules';

const has = (lines: readonly string[], s: string) => assert.ok(lines.some((l) => l.includes(s)), `missing "${s}" in:\n${lines.join('\n')}`);

for (const g of GAMES) {
  const r = GAME_RULES[g.id];
  assert.ok(r, `no rules for ${g.id}`);
  assert.ok(r.howToPlay.length >= 3 && r.howToPlay.length <= 5, `${g.id}: how to play has ${r.howToPlay.length} lines`);
  assert.equal(r.maxPoints, GAME_MAX_POINTS);
  assert.ok(!r.boards.some((b) => /vp/i.test(b)), 'game points never feed the VP board');
}
assert.ok(CHALLENGE_RULES.howToPlay.length >= 3 && CHALLENGE_RULES.howToPlay.length <= 5);
assert.equal(CHALLENGE_RULES.maxPoints, CHALLENGE_DAY_MAX);
assert.equal(GAMES.length * GAME_MAX_POINTS + 4 * CHALLENGE_DAY_MAX, 480);

// Ranges in the text are the real ends of each conversion.
const bp = GAME_POINTS.breaker;
const br = GAME_RULES['agent-breaker'].howYouScore;
has(br, `${breakerPoints(bp.brokenMin)}–${breakerPoints(10_000)}`);
has(br, `up to ${breakerPoints(bp.brokenMin - 1)}`);
has(br, `${BREAKER.hint.scorePenalty} game score`);

const er = GAME_RULES['escape-room'].howYouScore;
has(er, `${escapePoints(GAME_POINTS.escape.escapedMin)}–${escapePoints(100_000)}`);
has(er, `up to ${escapePoints(GAME_POINTS.escape.escapedMin - 1)}`);
has(er, `${ESCAPE.score.perSecondLeft} per second left`);

const hr = GAME_RULES['honeyhollow-heist'].howYouScore;
has(hr, `${heistPoints({ coreCleared: 1, bonusCleared: 0, bestSum: 0 })} points per core level`);
has(hr, `${heistPoints({ coreCleared: 0, bonusCleared: 1, bestSum: 0 })} points per bonus level`);
assert.equal(heistPoints({ coreCleared: 3, bonusCleared: 2, bestSum: GAME_POINTS.heist.qualityFull }), GAME_MAX_POINTS);

const hs = GAME_RULES['hot-seat'].howYouScore;
for (const [pts] of GAME_POINTS.hotSeatAnchorsPct.slice(1)) has(hs, `= ${hotSeatPoints(pts)} event points`);
has(hs, `125,000 ladder points = ${GAME_MAX_POINTS}`);

const cr = CHALLENGE_RULES.howYouScore;
has(cr, `${CHALLENGE.correct} points per right answer`);
has(cr, `+${CHALLENGE.perfect} for 5/5`);
has(cr, `+${CHALLENGE.streak[1]} / +${CHALLENGE.streak[2]} / +${CHALLENGE.streak[3]}`);

// Window text names the closing day: Tue night opens, "Closes Wed 16:00".
const breaker = GAMES.find((g) => g.id === 'agent-breaker')!;
assert.equal(gameStatus(breaker, absStart(breaker) + 1).text, 'Closes Wed 16:00');
const hot = GAMES.find((g) => g.id === 'hot-seat')!;
assert.match(gameStatus(hot, absStart(hot) + 1).text, /^Closes Fri \d\d:\d\d$/);

console.log('check-rules: ok');
