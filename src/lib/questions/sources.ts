// Where each question's correct answer comes from. Reviewed 6 Dec 2026 against "MediaMint AI Week: 7 to 11 December
// 2026" (the "at a glance" doc, 30 Nov). No answers here: only the source class and the evidence for it.
//   doc         the doc says it (quote in evidence)
//   general     general AI knowledge, or a self-contained scenario whose facts are all on the question's own card
//   app         a rule of this app (points, windows, characters), set in code and checked by scripts
//   unsupported a company fact with no source: must not be in a live pool
export type Source = 'doc' | 'general' | 'app' | 'unsupported';
export interface SourceNote {
  source: Source;
  evidence: string;
}

const doc = (quote: string): SourceNote => ({ source: 'doc', evidence: `Doc: "${quote}"` });
const app = (where: string): SourceNote => ({ source: 'app', evidence: `App rule: ${where}` });

const GAME_NIGHT = 'A game night opens at 21:30 and stays open until 16:00 the next day.';
const AWARDS = 'Top 3 on the leaderboard … Daily Champion: one winner each day, Monday to Thursday … Game Champions: the top scorer on each of the 3 games';

/** Agent Breaker, live and drafts. Ids not listed are general AI knowledge. */
export const BREAKER_SOURCES: Readonly<Record<string, SourceNote>> = {
  'aw-01': doc('The week has four parts: See, Learn, Play and Adopt.'),
  'aw-02': doc('every MediaMint, DataBeat and Taktical team'),
  'aw-03': doc('Each evening, Tuesday to Thursday, 6 booths each show one AI solution'),
  'aw-04': doc(GAME_NIGHT),
  'aw-05': doc('Bring your own work … AI Help Desk. Monday to Thursday, 22:00 to 23:00.'),
  'aw-06': app('daily challenge capped at 60 a day (src/lib/points.ts CHALLENGE_DAY_MAX)'),
  'aw-07': doc('We announce the winners on Friday 11 December.'),
  'aw-08': doc('Game Champions: The top scorer on each of the 3 games'),
  'aw-09': doc(GAME_NIGHT),
  'aw-10': doc('Briefing Room: MIA origins, Tue 8 Dec, 21:00 to 21:45'),
  'aw-11': app('points come only from the daily challenge and the game nights (src/lib/points.ts; owner decision 5 Dec)'),
  'aw-12': doc('At the 30-day check in January, we award the team that moved the most adopted solutions into use.'),
  'db-01': doc('every MediaMint, DataBeat and Taktical team'),
  'db-02': doc('AI Help Desk … The Business Excellence team runs it.'),
  'db-03': doc('A live demo of an agent built in MIA Studio'),
  'fn-02': app('the accent colour is lime (#c7f064, src/app/globals.css)'),
  'fn-03': app('three AI Adventure keys, one per chapter (src/lib/adventure/keys.ts)'),
  'fn-08': app('the guardian introduces itself as "Guardian of the AI Week Treasure" (src/lib/breaker/prompts.ts)'),
  'fn-09': app('Beat is green (src/components/Mascot.tsx)'),
  // drafts (not live)
  'tw-01': app('Agent Breaker window 21:30 to 16:00 next day (src/lib/windows.ts)'),
  'tw-02': app('Hot Seat closes 23:30 the same night (src/lib/windows.ts)'),
  'tw-03': app('challenge unlock times (src/lib/windows.ts)'),
  'tw-04': app('challenge scoring (src/lib/points.ts), recomputed in check-breaker-drafts'),
  'tw-05': app('challenge scoring (src/lib/points.ts), recomputed in check-breaker-drafts'),
  'tw-06': app('4 game nights × 60 + 4 challenges × 60 (src/lib/points.ts)'),
  'tw-07': app('streak bonus (src/lib/points.ts), recomputed in check-breaker-drafts'),
  'tw-08': doc('Adopt: AI Help Desk and the floor walk. Bring your own work.'),
  'tw-09': doc('MIA origins covers what MIA is and where it is heading. (Tue 8 Dec)'),
  'tw-10': app('Game Champion tie-break: whoever got there first (src/lib/faq.ts)'),
  'tw-11': app('Daily Champion tie-break: whoever finished first (src/lib/points.ts DAILY_CHAMPION). The doc says the rule is shared before the week.'),
  'tw-12': doc('every MediaMint, DataBeat and Taktical team … 7 to 11 December 2026'),
  'dw-01': doc('Kickoff: Monday 7 December, 19:00 … In 65 minutes … The first daily AI challenge goes live when the kickoff ends.'),
  'dw-02': doc('Each evening, Tuesday to Thursday, 6 booths … Your team can visit up to 6 booths in one evening'),
  'dw-03': doc('Monday floor 1, Tuesday floor 2, Wednesday floor 4, Thursday floor 5'),
  'dw-04': doc('Briefing Room: Implementation, Thu 10 Dec, 21:00 to 21:45 … AI Help Desk. Monday to Thursday, 22:00 to 23:00'),
  'dw-05': doc('Business 101, Wed 9 Dec … In person, by invite: delivery directors, directors and client partners'),
  'dw-06': doc('MIA origins … In person: leads and managers. Online: everyone.'),
  'dw-07': doc('Implementation walks through two real MIA client projects, from scoping to hypercare.'),
  'dw-08': doc('Learning: AI basics, Tue 8 Dec, 18:00 to 19:00, Everyone'),
  'dw-09': doc('Daily Champion: One winner each day, Monday to Thursday.'),
  'dw-10': doc(AWARDS),
  'dw-11': doc('At the 30-day check in January, we award the team that moved the most adopted solutions into use.'),
  'dw-12': doc(GAME_NIGHT),
};

/** Daily challenge. Ids not listed are general (safe-use and prompting scenarios; every fact is on the card). */
export const CHALLENGE_SOURCES: Readonly<Record<string, SourceNote>> = {
  'c1-7': doc('Kickoff: Monday 7 December, 19:00 … In 65 minutes'),
  'c3-5': app('challenge scoring: 6 per right answer, +8 for 5/5, +4 for finishing (src/lib/points.ts)'),
};

export const GENERAL: SourceNote = { source: 'general', evidence: 'General AI knowledge' };
export const SELF_CONTAINED: SourceNote = { source: 'general', evidence: 'Self-contained scenario: every fact needed is on the question card (fictional names)' };

/** Changed or added in the 6 Dec accuracy review: reviewers should look at these first. */
export const CHANGED_6_DEC: ReadonlySet<string> = new Set(['db-01', 'db-02', 'db-03', 'aw-12', 'ac-06', 'h9-3', 'c4-2']);
