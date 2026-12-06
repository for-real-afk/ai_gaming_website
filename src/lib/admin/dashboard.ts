import 'server-only';
// §7 Admin dashboard: every game's state right now, the server time (IST), test mode, the counts, and the pre-event
// checklist. Reads only, except confirming the Hot Seat close time (a flag, audited). An item that can't be checked
// here (mock mode has no database for reconcile) shows "can't check" instead of failing the page.
import { audit } from '@/lib/audit';
import { BreakerError } from '@/lib/breaker/service';
import type { Player } from '@/lib/breaker/team';
import { getActivity, istNow, weekMinutes, windowState } from '@/lib/event';
import { getFlags, setFlags } from '@/lib/flags';
import { peopleStore } from '@/lib/people/store';
import { GAMES as QUESTION_GAMES, listQuestions, treasureStatus } from '@/lib/questions/editor';
import { CHALLENGE_KEYS, challengeWindow, withWindow } from '@/lib/windowEdits';
import { listRuns, reconcile } from './scores';
import { gameControl, needReason, registeredEmails } from './tools';

export interface DashGame {
  id: string;
  name: string;
  /** "open", "before", "closed", "forced open", "forced closed", "open (dry run)". */
  state: string;
}
export interface Check {
  label: string;
  /** null = can't check here. */
  ok: boolean | null;
  detail: string;
  href: string;
}
export interface DashboardView {
  now: { date: string; time: string };
  testMode: boolean;
  games: DashGame[];
  counts: { people: number; registered: number; runsToday: number | null };
  checklist: Check[];
}

function organiser(p: Player | null): Player {
  if (!p) throw new BreakerError(401, 'auth', 'Sign in first.');
  if (!p.isAdmin) throw new BreakerError(403, 'admin', 'Organisers only.');
  return p;
}
const why = (e: unknown) => (e instanceof Error ? e.message : String(e));
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

async function questionsCheck(me: Player): Promise<Check> {
  const all = (await Promise.all(QUESTION_GAMES.map((g) => listQuestions(me, g)))).flatMap((l) => l.questions);
  const flagged = all.filter((q) => q.live && q.warnings.length);
  const drafts = all.filter((q) => !q.live).length;
  return {
    label: 'Questions reviewed',
    ok: flagged.length === 0,
    detail: flagged.length
      ? `${plural(flagged.length, 'live question')} with source warnings: ${flagged.slice(0, 5).map((q) => q.id).join(', ')}`
      : `No live question has a source warning. ${plural(drafts, 'draft')} not live.`,
    href: '/admin/questions',
  };
}

async function reconcileCheck(me: Player): Promise<Check> {
  try {
    const problems = (await reconcile(me)).reduce((s, r) => s + r.problems, 0);
    return { label: 'Reconcile shows 0', ok: problems === 0, detail: plural(problems, 'problem'), href: '/admin/scores' };
  } catch (e) {
    return { label: 'Reconcile shows 0', ok: null, detail: `Can't check: ${why(e)}`, href: '/admin/scores' };
  }
}

async function runsToday(me: Player, today: string): Promise<number | null> {
  try {
    const rows = await listRuns(me, { activityId: null, player: null, includeTest: false });
    return rows.filter((r) => istNow(new Date(r.reachedAt)).date === today).length;
  } catch {
    return null; // mock mode: runs live in the browser
  }
}

export async function dashboard(p: Player | null): Promise<DashboardView> {
  const me = organiser(p);
  const now = istNow();
  const at = weekMinutes(now);
  const [gc, flags, people, registered, treasure, questions, recon, runs] = await Promise.all([
    gameControl(me),
    getFlags(),
    peopleStore().list(),
    registeredEmails(),
    treasureStatus(me),
    questionsCheck(me),
    reconcileCheck(me),
    runsToday(me, now.date),
  ]);

  const games: DashGame[] = gc.rows.map((r) => {
    const state = (() => {
      if (r.override) return `forced ${r.override}`;
      if (gc.dryRun.on) return 'open (dry run)';
      if (r.kind === 'challenge') {
        const w = challengeWindow(CHALLENGE_KEYS.indexOf(r.id as (typeof CHALLENGE_KEYS)[number]) + 1, flags.windows);
        return at < w.unlockAt ? 'before' : at < w.closeAt ? 'open' : 'closed';
      }
      const base = getActivity(r.id);
      return base ? windowState(withWindow(base, flags.windows), at) : 'unknown';
    })();
    return { id: r.id, name: r.name, state };
  });

  const close = gc.rows.find((r) => r.id === 'hot-seat')?.window.closes ?? null;
  const confirmed = flags.closeTimeConfirmed;
  const forced = gc.rows.filter((r) => r.override);
  const checklist: Check[] = [
    treasure.set
      ? { label: 'Treasure set', ok: true, detail: 'Real clue and key saved.', href: '/admin/questions' }
      : { label: 'Treasure not set', ok: false, detail: 'Missing, a placeholder or the demo one: Agent Breaker refuses to start in production.', href: '/admin/questions' },
    questions,
    {
      label: 'Hot Seat close time confirmed',
      ok: !!close && confirmed?.closes === close,
      detail: confirmed?.closes === close ? `${close} IST, confirmed by ${confirmed.by}.` : `Closes ${close ?? '?'} IST: not confirmed${confirmed ? ` (${confirmed.closes} was)` : ''}.`,
      href: '/admin/games',
    },
    { label: 'Dry run off', ok: !gc.dryRun.on, detail: gc.dryRun.on ? `Dry run is on${gc.dryRun.forcedByEnv ? ' (DRY_RUN=on on the server)' : ''}.` : 'Off.', href: '/admin/dry-run' },
    { label: 'No game forced open or closed', ok: forced.length === 0, detail: forced.length ? forced.map((r) => `${r.name}: ${r.override}`).join(', ') : 'Every game follows its window.', href: '/admin/games' },
    { label: 'Your test mode off', ok: !me.testMode, detail: me.testMode ? 'You are playing as your test identity.' : 'Off.', href: '/admin' },
    recon,
  ];

  return { now: gc.now, testMode: !!me.testMode, games, counts: { people: people.length, registered: registered.length, runsToday: runs }, checklist };
}

/** Confirms the Hot Seat close time as it is now. Changing the window later shows it unconfirmed again. */
export async function confirmCloseTime(p: Player | null, reasonRaw: string): Promise<void> {
  const me = organiser(p);
  const reason = needReason(reasonRaw);
  const closes = (await gameControl(me)).rows.find((r) => r.id === 'hot-seat')?.window.closes;
  if (!closes) throw new BreakerError(404, 'hot_seat', 'No Hot Seat window.');
  const by = me.email ?? me.playerKey;
  await setFlags({ closeTimeConfirmed: { closes, by, at: new Date().toISOString() } });
  await audit(by, 'checklist.close_time', 'hot-seat', { reason, closes });
}
