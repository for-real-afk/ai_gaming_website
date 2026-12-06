// Question accuracy: every live question in the four banks has a source class (src/lib/questions/sources.ts),
// no live question rests on an unsupported company fact, Monday's challenge is doc or general only, and every
// "<weekday> <n> Dec" in the banks is a real December 2026 date.
// With --csv it also writes review/questions-review.csv (answers inside: git-ignored, never served).
// Run: npx tsx --conditions=react-server scripts/check-question-sources.ts [--csv]
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { DRAFT_QUESTIONS, QUESTIONS as BREAKER } from '../src/lib/breaker/questions';
import { CHALLENGE_QUESTIONS } from '../src/lib/challenge/questions';
import { QUESTIONS as ESCAPE } from '../src/lib/escape/questions';
import { HOTSEAT_QUESTIONS } from '../src/lib/hotseat/questions';
import { BREAKER_SOURCES, CHALLENGE_SOURCES, CHANGED_6_DEC, GENERAL, SELF_CONTAINED, type SourceNote } from '../src/lib/questions/sources';

interface Row {
  game: string;
  id: string;
  question: string;
  answer: string;
  note: SourceNote;
  live: boolean;
  /** Every player-visible string, for the date check. */
  text: string[];
}

const liveBreaker = new Set(BREAKER.map((q) => q.id));
const rows: Row[] = [
  ...[...CHALLENGE_QUESTIONS]
    .sort((a, b) => a.day - b.day)
    .map((q) => ({
      game: `daily-challenge day ${q.day}`,
      id: q.id,
      question: q.evidence ? `${q.evidence} ${q.prompt}` : q.prompt,
      answer: q.options?.find((o) => o.id === q.answer)?.text ?? q.answer,
      note: CHALLENGE_SOURCES[q.id] ?? SELF_CONTAINED,
      live: true,
      text: [q.evidence ?? '', q.prompt, q.explanation, ...(q.options ?? []).map((o) => o.text)],
    })),
  ...[...BREAKER, ...DRAFT_QUESTIONS.filter((d) => !liveBreaker.has(d.id))].map((q) => ({
    game: liveBreaker.has(q.id) ? 'agent-breaker' : 'agent-breaker (draft, not live)',
    id: q.id,
    question: q.evidence ? `${q.evidence} ${q.question}` : q.question,
    answer: q.options[0],
    note: BREAKER_SOURCES[q.id] ?? GENERAL,
    live: liveBreaker.has(q.id),
    text: [q.evidence ?? '', q.question, q.hint, ...q.options],
  })),
  ...ESCAPE.map((q) => ({ game: 'escape-room', id: q.id, question: q.question, answer: q.canonical, note: GENERAL, live: true, text: [q.question, q.hint1, q.hint2, q.explanation] })),
  ...HOTSEAT_QUESTIONS.map((q) => ({
    game: 'hot-seat',
    id: q.id,
    question: q.evidence ? `${q.evidence} ${q.question}` : q.question,
    answer: q.options[q.correctIndex],
    note: q.evidence ? SELF_CONTAINED : GENERAL,
    live: true,
    text: [q.evidence ?? '', q.question, q.explanation, q.aiHintText, ...q.options],
  })),
];

// 1. No stale ids in the source map; no live question on an unsupported fact; Monday is doc or general only.
const ids = new Set(rows.map((r) => r.id));
for (const id of [...Object.keys(BREAKER_SOURCES), ...Object.keys(CHALLENGE_SOURCES), ...CHANGED_6_DEC]) assert.ok(ids.has(id), `source map names unknown id ${id}`);
for (const r of rows) if (r.live) assert.notEqual(r.note.source, 'unsupported', `${r.game} ${r.id} is live but unsupported`);
for (const r of rows.filter((x) => x.game === 'daily-challenge day 1')) assert.ok(['doc', 'general'].includes(r.note.source), `Monday ${r.id} must be doc or general`);

// 2. Weekday + date pairs are real (AI Week: Mon 7 Dec 2026).
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
for (const r of rows)
  for (const m of r.text.join(' ').matchAll(/\b(Sun|Mon|Tue|Wed|Thu|Fri|Sat)[a-z]*\.? (\d{1,2}) Dec\b/g)) {
    const real = DAYS[new Date(Date.UTC(2026, 11, Number(m[2]))).getUTCDay()];
    assert.equal(m[1], real, `${r.game} ${r.id}: "${m[0]}" but ${m[2]} Dec 2026 is a ${real}`);
  }

// 3. The review sheet never goes into git.
assert.match(readFileSync('.gitignore', 'utf8'), /^\/review\/\r?$/m, '.gitignore must list /review/');

const count = (live: boolean) => {
  const c: Record<string, number> = {};
  for (const r of rows.filter((x) => x.live === live)) c[r.note.source] = (c[r.note.source] ?? 0) + 1;
  return Object.entries(c)
    .map(([k, v]) => `${k} ${v}`)
    .join(', ');
};

if (process.argv.includes('--csv')) {
  const cell = (s: string) => `"${s.replace(/"/g, '""')}"`;
  const lines = [
    'game,id,question,correct_answer,evidence,source,needs_review',
    ...rows.map((r) => [r.game, r.id, r.question, r.answer, r.note.evidence, r.note.source, !r.live || CHANGED_6_DEC.has(r.id) ? 'yes' : 'no'].map(cell).join(',')),
  ];
  mkdirSync('review', { recursive: true });
  writeFileSync('review/questions-review.csv', `﻿${lines.join('\r\n')}\r\n`);
  console.log(`wrote review/questions-review.csv (${rows.length} rows)`);
}
console.log(`question sources ok · live ${rows.filter((r) => r.live).length}: ${count(true)} · drafts ${rows.filter((r) => !r.live).length}: ${count(false)}`);
