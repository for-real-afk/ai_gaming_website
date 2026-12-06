// Cheap, deterministic answer matching. Runs before the LLM grader; only a confident match short-circuits it.

const STOP = new Set(['a', 'an', 'the', 'is', 'it', 'its', 'its', 'answer', 'my', 'our', 'i', 'think', 'we', 'hai', 'toh', 'ka', 'ki', 'ke']);

export function normalise(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w && !STOP.has(w))
    .join(' ');
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length];
}

const similarity = (a: string, b: string): number => (a.length || b.length ? 1 - levenshtein(a, b) / Math.max(a.length, b.length) : 1);

const NEGATION = /\b(not|no|never|nahi|nahin)\b/;

/**
 * true  = confidently correct (exact / near-exact / short answer that contains a variant)
 * false = not confidently correct → ask the LLM grader
 */
export function matchesAnswer(answer: string, accepted: readonly string[]): boolean {
  const a = normalise(answer);
  if (!a || NEGATION.test(a)) return false;
  return accepted.some((variant) => {
    const v = normalise(variant);
    if (!v) return false;
    if (a === v || similarity(a, v) >= 0.85) return true;
    const extraWords = a.split(' ').length - v.split(' ').length;
    return v.length >= 4 && extraWords <= 3 && new RegExp(`(^| )${v}( |$)`).test(a);
  });
}
