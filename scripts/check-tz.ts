// Cloud Run runs in UTC; every window is IST. This proves no window, challenge day or Hot Seat close depends on the
// server's timezone:
//   1. the IST instants below (window edges, challenge unlock/close, 23:50 IST, Hot Seat close) under TZ=UTC and
//      TZ=Asia/Kolkata, in a child process each;
//   2. check-rules, check-admin, check-challenge-e2e and check-hotseat-e2e under both TZ values;
//   3. a source scan: no local-time Date getters/setters or component constructors, every date shown with
//      toLocale*String / Intl.DateTimeFormat names a timeZone, and no SQL day/time without AT TIME ZONE 'Asia/Kolkata'.
// Run: npx tsx --conditions=react-server scripts/check-tz.ts
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { dayForDate, getActivity, istNow, toMinutes, weekMinutes, windowState } from '../src/lib/event';
import { streakLength } from '../src/lib/challenge/engine';
import { closeAt, unlockAt } from '../src/lib/challenge/shared';
import { HOT_SEAT_CLOSES_AT } from '../src/lib/windows';

const TZS = ['UTC', 'Asia/Kolkata'];
const RERUN = ['check-rules', 'check-admin', 'check-challenge-e2e', 'check-hotseat-e2e'];
const TSX_CLI = join('node_modules', 'tsx', 'dist', 'cli.mjs');

/** An IST wall-clock time as a real instant (IST is UTC+05:30, no DST). */
const ist = (date: string, hhmm: string) => new Date(`${date}T${hhmm}:00+05:30`);
const at = (date: string, hhmm: string) => weekMinutes(istNow(ist(date, hhmm)));
const hhmm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

function instants(): void {
  // 23:50 IST Monday is still Monday, whatever the server's zone.
  const late = istNow(new Date('2026-12-07T18:20:00Z'));
  assert.deepEqual(late, { date: '2026-12-07', minutes: 23 * 60 + 50 });
  assert.equal(dayForDate(late.date)?.number, 1);

  // Daily challenge: day 1 unlocks 20:05 IST Mon, closes 16:00 IST Tue; day 2 unlocks 18:00 IST Tue.
  const challenge = (day: number, m: number) => (m < unlockAt(day) ? 'locked' : m < closeAt(day) ? 'open' : 'closed');
  assert.equal(challenge(1, at('2026-12-07', '20:04')), 'locked');
  assert.equal(challenge(1, at('2026-12-07', '20:05')), 'open');
  assert.equal(challenge(1, at('2026-12-07', '23:50')), 'open');
  assert.equal(challenge(2, at('2026-12-07', '23:50')), 'locked');
  assert.equal(challenge(1, at('2026-12-08', '00:10')), 'open');
  assert.equal(challenge(1, at('2026-12-08', '15:59')), 'open');
  assert.equal(challenge(1, at('2026-12-08', '16:00')), 'closed');
  assert.equal(challenge(2, at('2026-12-08', '17:59')), 'locked');
  assert.equal(challenge(2, at('2026-12-08', '18:00')), 'open');
  // Streak and the 60/day cap key on the challenge day number, never on a clock.
  assert.equal(streakLength(2, new Set([1])), 2);

  // Game windows: 21:30 IST → 16:00 IST next day.
  for (const [id, open, close] of [
    ['agent-breaker', '2026-12-08', '2026-12-09'],
    ['honeyhollow-heist', '2026-12-09', '2026-12-10'],
    ['escape-room', '2026-12-10', '2026-12-11'],
  ] as const) {
    const a = getActivity(id)!;
    assert.equal(windowState(a, at(open, '21:29')), 'before', id);
    assert.equal(windowState(a, at(open, '21:30')), 'open', id);
    assert.equal(windowState(a, at(close, '15:59')), 'open', id);
    assert.equal(windowState(a, at(close, '16:00')), 'closed', id);
  }

  // Hot Seat: Fri 21:30 IST → HOT_SEAT_CLOSES_AT IST, same night.
  const hot = getActivity('hot-seat')!;
  assert.equal(windowState(hot, at('2026-12-11', '21:30')), 'open');
  assert.equal(windowState(hot, at('2026-12-11', hhmm(toMinutes(HOT_SEAT_CLOSES_AT) - 1))), 'open');
  assert.equal(windowState(hot, at('2026-12-11', HOT_SEAT_CLOSES_AT)), 'closed');

  // What the client shows is IST on any device.
  const shown = new Date('2026-12-07T18:20:00Z').toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  assert.equal(shown, '23:50');
}

function walk(dir: string, ext: RegExp): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p, ext) : ext.test(f) ? [p] : [];
  });
}

function scan(): string[] {
  const bad: string[] = [];
  for (const f of walk('src', /\.tsx?$/)) {
    const lines = readFileSync(f, 'utf8').split('\n');
    lines.forEach((line, i) => {
      const where = `${f}:${i + 1}`;
      if (/\.(get|set)(Hours|Minutes|Date|Day|Month|FullYear)\(/.test(line)) bad.push(`${where} local-time Date getter/setter`);
      if (/new Date\([^)'"`]*,/.test(line)) bad.push(`${where} new Date(y, m, d…) is local time`);
      const shown = /toLocale(Date|Time)String\(/.test(line) || /Date\([^)]*\)\.toLocaleString\(/.test(line) || /Intl\.DateTimeFormat\(/.test(line);
      if (shown && !/timeZone/.test(line + (lines[i + 1] ?? ''))) bad.push(`${where} date shown without timeZone`);
    });
  }
  for (const f of walk('supabase', /\.sql$/)) {
    readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
      const code = line.replace(/--.*$/, '');
      if (/now\(\)::(date|time)|current_date|current_time|localtime|date_trunc\(/i.test(code) && !/Asia\/Kolkata/.test(code)) bad.push(`${f}:${i + 1} SQL day/time without AT TIME ZONE 'Asia/Kolkata'`);
    });
  }
  return bad;
}

if (process.env.CHECK_TZ_CHILD) {
  instants();
  console.log(`instants ok under TZ=${process.env.TZ}`);
} else {
  const bad = scan();
  assert.deepEqual(bad, [], `timezone-dependent code:\n${bad.join('\n')}`);
  for (const tz of TZS) {
    for (const [label, file] of [['instants', 'check-tz'], ...RERUN.map((c) => [c, c])]) {
      const env = { ...process.env, TZ: tz, CHECK_TZ_CHILD: label === 'instants' ? '1' : '' };
      const r = spawnSync(process.execPath, [TSX_CLI, '--conditions=react-server', `scripts/${file}.ts`], { encoding: 'utf8', env });
      assert.equal(r.status, 0, `${label} failed under TZ=${tz}:\n${`${r.stdout}${r.stderr}`.trim().split('\n').slice(-15).join('\n')}`);
    }
  }
  console.log(`tz ok (instants + ${RERUN.length} checks under ${TZS.join(' and ')}, source scan clean)`);
}
