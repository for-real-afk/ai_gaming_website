// Secret scan of a commit or tree (default HEAD), or with --history of every commit's added lines. Prints masked
// hits only, never a full value. Exit 1 when a blocking hit or a forbidden path is found.
// Extra patterns (names, mailboxes: anything that must not be in this script either) go one regex per line in the
// git-ignored private/scan-patterns.txt.
// Usage: node scripts/scan-secrets.mjs [ref] [--history]
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

const args = process.argv.slice(2);
const history = args.includes('--history');
const ref = args.find((a) => !a.startsWith('--')) ?? 'HEAD';
const git = (...a) => execFileSync('git', a, { maxBuffer: 1 << 30, encoding: 'utf8' });

// [name, regex, blocking]
const RULES = [
  ['jwt', /eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, true],
  ['supabase key', /sb_(secret|publishable)_[A-Za-z0-9_-]{8,}/g, true],
  ['db url', /postgres(ql)?:\/\/[^\s'"`]+/g, true],
  ['anthropic key', /sk-ant-[A-Za-z0-9_-]{8,}/g, true],
  ['openai-style key', /\bsk-[A-Za-z0-9]{20,}/g, true],
  ['google key', /AIza[0-9A-Za-z_-]{30,}/g, true],
  ['private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/g, true],
  ['cloud run url', /\b[a-z0-9-]+\.run\.app\b/g, true],
  ['service account', /[a-z0-9-]+@[a-z0-9-]+\.iam\.gserviceaccount\.com/g, true],
  ['windows user path', /[A-Za-z]:[\\/]+Users[\\/]+[^\\/\s'"`<]+/gi, true],
  ['supabase project url', /\b[a-z0-9]{20}\.supabase\.(co|in)\b/g, false],
  ['password assignment', /(PASSWORD|password|passwd|secret|token)\s*[:=]\s*['"]?[^\s'"<>$`{}]{8,}/g, false],
  ['gcp project flag', /(--project[= ]|project_id\s*[:=]\s*|gcloud config set project )['"]?[a-z][a-z0-9-]{4,}/g, false],
  ['admin emails value', /ADMIN_EMAILS\s*=\s*\S+/g, false],
  ['email', /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, false],
  ['phone', /(\+91[\s-]?)?\b[6-9]\d{9}\b/g, false],
];
const PRIVATE = 'private/scan-patterns.txt';
if (existsSync(PRIVATE)) {
  for (const line of readFileSync(PRIVATE, 'utf8').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))) {
    RULES.push(['private pattern', new RegExp(line, 'gi'), true]);
  }
}
// Fake / documentation values that are fine to publish.
const SAFE_EMAIL = /@(example\.(org|com|net)|[a-z0-9.-]+\.example|x|[a-z0-9.-]+\.invalid|[a-z0-9.-]+\.test|anthropic\.com|users\.noreply\.github\.com)$/i;
const SAFE_VALUE = /PLACEHOLDER|<<|\$\{|\$[A-Z_]+|process\.env|example|changeme|not-a-real|your-|xxxx|<[A-Za-z_-]+>|\*\*\*/i;
const ALWAYS = new Set(['windows user path', 'private pattern']); // no "safe" context excuses these
// Paths that must never be committed.
const FORBIDDEN_PATH = [/^review\//, /^private\//, /^_design-ref\//, /(^|\/)\.env(?!\.example$)/, /^deploy\/(?!example\.env$)[^/]*\.env$/, /\.(pem|p12|har)$/i, /\.csv$/i];
const ALLOWED_PATH = new Set(['docs/hot-seat-questions-template.csv', 'public/templates/hot-seat-questions-template.csv']);

const mask = (v) => (v.length <= 8 ? `${v.slice(0, 2)}…` : `${v.slice(0, 6)}…${v.slice(-2)} (${v.length} chars)`);
const hits = [];
let blocking = 0;

function scanText(text, where) {
  text.split(/\r?\n/).forEach((line, i) => {
    for (const [name, re, block] of RULES) {
      for (const m of line.matchAll(re)) {
        const v = m[0];
        if (name === 'email' && SAFE_EMAIL.test(v)) continue;
        if (!ALWAYS.has(name) && name !== 'email' && SAFE_VALUE.test(line.slice(Math.max(0, m.index - 20), m.index + v.length + 20))) continue;
        if (block) blocking++;
        hits.push(`${block ? 'BLOCK' : 'info '}  ${where(i)}  [${name}]  ${mask(v)}`);
      }
    }
  });
}

if (!history) {
  for (const f of git('ls-tree', '-r', '--name-only', '-z', ref).split('\0').filter(Boolean)) {
    if (FORBIDDEN_PATH.some((re) => re.test(f)) && !ALLOWED_PATH.has(f)) {
      blocking++;
      hits.push(`BLOCK  ${f}  [forbidden path]`);
    }
    if (/\.(png|jpg|jpeg|gif|webp|ico|woff2?|ttf|otf|pdf|zip)$/i.test(f)) continue;
    scanText(git('show', `${ref}:${f}`), (i) => `${f}:${i + 1}`);
  }
} else {
  const log = git('log', '-p', ref === 'HEAD' ? '--all' : ref, '--format=@@COMMIT %h', '--no-color', '-U0');
  let commit = '';
  let file = '';
  let lineNo = 0;
  for (const raw of log.split('\n')) {
    if (raw.startsWith('@@COMMIT ')) commit = raw.slice(9).trim();
    else if (raw.startsWith('+++ b/')) file = raw.slice(6).trim();
    else if (raw.startsWith('@@ ')) lineNo = Number(/\+(\d+)/.exec(raw)?.[1] ?? 0) - 1;
    else if (raw.startsWith('+') && !raw.startsWith('+++')) {
      lineNo++;
      scanText(raw.slice(1), () => `${commit} ${file}:${lineNo}`);
    }
  }
}
const uniq = [...new Set(hits)];
if (uniq.length) console.log(uniq.join('\n'));
const counts = {};
for (const h of uniq) {
  const k = /\[([^\]]+)\]/.exec(h)[1];
  counts[k] = (counts[k] ?? 0) + 1;
}
console.log(`scan ${history ? 'history' : ref}: ${blocking} blocking, ${uniq.length} total ${JSON.stringify(counts)}`);
process.exit(blocking ? 1 : 0);
