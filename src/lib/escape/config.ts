// Midnight at the Lab: every tunable number in one place.
export const ESCAPE = {
  totalSec: 15 * 60,
  roomSec: 90,
  rooms: 8,
  penalty: { wrong: 15, roomTimeout: 20, hints: [20, 40] as const },
  /** One submission in flight per session; same answer within this window counts once. */
  debounceMs: 1000,
  lockTtlMs: 8000,
  grader: { maxChars: 60 }, // deadline: LLM_DEADLINE_MS.grader in lib/llm/guard.ts
  score: { escapedBase: 1000, perSecondLeft: 2, perWrong: 10, perRoomTrapped: 100 },
  activityId: 'escape-room',
  keyNumber: 3,
} as const;
