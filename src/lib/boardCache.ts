// The /api/boards per-instance memo (15 s), here so Admin → Scores can drop it after a void or a recompute.
export const boardCache = new Map<string, { at: number; rows: Promise<unknown> }>();
