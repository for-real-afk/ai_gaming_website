// Pure ranking rules. The SQL RPCs implement the same rules; this mirror powers the preview.

export type Direction = 'higher_is_better' | 'lower_is_better';

export interface Ranked<T> {
  item: T;
  rank: number;
}

/**
 * Standard competition ranking ("1224"): equal scores share a rank,
 * and the next distinct score skips the shared places.
 * `tiebreak` only fixes display order inside a tie; it never changes rank.
 */
export function competitionRank<T>(
  items: readonly T[],
  score: (item: T) => number,
  direction: Direction,
  tiebreak: (item: T) => string,
): Ranked<T>[] {
  const sign = direction === 'higher_is_better' ? -1 : 1;
  const sorted = [...items].sort(
    (a, b) => sign * (score(a) - score(b)) || tiebreak(a).localeCompare(tiebreak(b)),
  );
  const ranked: Ranked<T>[] = [];
  sorted.forEach((item, i) => {
    const prev = ranked[i - 1];
    const rank = prev && score(prev.item) === score(item) ? prev.rank : i + 1;
    ranked.push({ item, rank });
  });
  return ranked;
}

/**
 * Game boards: best score first; on equal scores, whoever reached it first (`at`, ISO) ranks higher.
 * Only identical score and time share a rank. Missing times sort last.
 */
export function rankWithTimeTiebreak<T>(
  items: readonly T[],
  score: (item: T) => number,
  at: (item: T) => string,
  direction: Direction,
  tiebreak: (item: T) => string,
): Ranked<T>[] {
  const sign = direction === 'higher_is_better' ? -1 : 1;
  const time = (x: T) => at(x) || '￿';
  const sorted = [...items].sort(
    (a, b) => sign * (score(a) - score(b)) || time(a).localeCompare(time(b)) || tiebreak(a).localeCompare(tiebreak(b)),
  );
  const ranked: Ranked<T>[] = [];
  sorted.forEach((item, i) => {
    const prev = ranked[i - 1];
    const same = prev && score(prev.item) === score(item) && time(prev.item) === time(item);
    ranked.push({ item, rank: same ? prev.rank : i + 1 });
  });
  return ranked;
}
