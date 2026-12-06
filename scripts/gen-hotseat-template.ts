// Writes docs/ and public/templates/hot-seat-questions-template.csv: the import columns + 2 example rows from the built-in bank.
// Run: npx tsx --conditions=react-server scripts/gen-hotseat-template.ts
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { BUILTIN_BANK, OPTION_IDS, OPTIONAL_COLUMNS, REQUIRED_COLUMNS, importBank } from '../src/lib/hotseat/bank';

const cell = (v: string | number) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
const letter = (id: string) => 'ABCD'[OPTION_IDS.indexOf(id as never)];
const rows = ['h1-1', 'h7-1'].map((id) => {
  const q = BUILTIN_BANK.questions.find((x) => x.id === id)!;
  const hint = q.aiHint!.text.replace(/\{opt:(o[1-4])\}/g, (_, o: string) => `{${letter(o)}}`);
  return [q.level, q.question, ...q.options.map((o) => o.text), letter(q.correctId), q.explanation, q.evidence ?? '', Math.round(q.crowdBias * 100) + '%', hint, q.aiHint!.confidence, q.aiHint!.isWrong].map(cell).join(',');
});
const csv = [[...REQUIRED_COLUMNS, ...OPTIONAL_COLUMNS].join(','), ...rows].join('\r\n') + '\r\n';
// docs/ for Vijender; public/ so the admin page can offer it as a download.
for (const out of ['docs/hot-seat-questions-template.csv', 'public/templates/hot-seat-questions-template.csv']) writeFileSync(out, '﻿' + csv);
const r = importBank(csv, 'csv');
// Only bank-wide "level N has no questions" errors are expected: the two example rows themselves must be clean.
assert.deepEqual(r.errors.filter((e) => e.row !== null), []);
assert.equal(r.errors.length, 10);
console.log('template ok: docs/hot-seat-questions-template.csv (2 example rows parse cleanly)');
