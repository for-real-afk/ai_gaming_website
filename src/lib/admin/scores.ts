import 'server-only';
// Admin → Scores (§4, 0026): runs per game with filters, a player drill-down (runs + ledger entries), void / un-void a
// run (the ledger is computed from scores, so voiding reverses it), CSV export of runs and of the ledger, recompute
// (drop this instance's board memos) and the reconcile checks. Point changes stay in tools.ts addAdjustment (0021);
// allow replay is tools.ts resetRun. Supabase only: mock mode keeps boards in the browser.
import { audit } from '@/lib/audit';
import { boardCache } from '@/lib/boardCache';
import { BreakerError } from '@/lib/breaker/service';
import { serviceClient } from '@/lib/breaker/store-supabase';
import { IS_SUPABASE, type Player } from '@/lib/breaker/team';
import { toCsv } from '@/lib/csv';
import { getActivity } from '@/lib/event';
import { normEmail } from '@/lib/people/model';
import { clearVpBoardCache } from '@/lib/vpBoard';
import { needReason } from './tools';

export interface RunRow {
  activityId: string;
  playerEmail: string;
  score: number;
  reachedAt: string;
  isTest: boolean;
  voided: boolean;
  rank: number | null;
  /** On the ledger right now (0 when voided or not counted). */
  points: number;
}
export interface LedgerRow {
  playerEmail: string;
  source: 'game' | 'challenge' | 'adjustment';
  activityId: string | null;
  dayNumber: number | null;
  points: number;
  at: string;
  note: string | null;
}
export interface ReconcileRow {
  check: string;
  problems: number;
  sample: string | null;
}
export interface RunFilter {
  activityId: string | null;
  player: string | null;
  includeTest: boolean;
}

function organiser(p: Player | null): Player {
  if (!p) throw new BreakerError(401, 'auth', 'Sign in first.');
  if (!p.isAdmin) throw new BreakerError(403, 'admin', 'Organisers only.');
  if (!IS_SUPABASE) throw new BreakerError(404, 'mock', 'Scores need the database: mock mode keeps the boards in the browser.');
  return p;
}
const actorOf = (p: Player) => p.email ?? p.playerKey;

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T[]> {
  const { data, error } = await serviceClient().rpc(fn, args);
  if (error) throw new Error(`${fn}: ${error.message}`);
  return (data ?? []) as T[];
}

type RunDb = { activity_id: string; player_email: string; score: number; reached_at: string; is_test: boolean; voided: boolean; rank: number | null; points: number };
const toRun = (r: RunDb): RunRow => ({
  activityId: r.activity_id,
  playerEmail: r.player_email,
  score: Number(r.score),
  reachedAt: r.reached_at,
  isTest: r.is_test,
  voided: r.voided,
  rank: r.rank,
  points: Number(r.points),
});
const runs = async (f: RunFilter) =>
  (await rpc<RunDb>('admin_runs', { p_activity_id: f.activityId, p_player: f.player?.trim().toLowerCase() || null, p_include_test: f.includeTest })).map(toRun);

type LedgerDb = { player_email: string; source: LedgerRow['source']; activity_id: string | null; day_number: number | null; points: number; at: string; note: string | null };
const ledger = async (email: string | null) =>
  (await rpc<LedgerDb>('admin_ledger', { p_player: email })).map(
    (r): LedgerRow => ({ playerEmail: r.player_email, source: r.source, activityId: r.activity_id, dayNumber: r.day_number, points: Number(r.points), at: r.at, note: r.note }),
  );

export async function listRuns(p: Player | null, f: RunFilter): Promise<RunRow[]> {
  organiser(p);
  return runs(f);
}

/** Everything one person has on the boards: every run (test and voided too) and every ledger entry. */
export async function playerDetail(p: Player | null, emailRaw: string): Promise<{ runs: RunRow[]; ledger: LedgerRow[]; total: number }> {
  organiser(p);
  const email = normEmail(emailRaw);
  const [all, entries] = await Promise.all([runs({ activityId: null, player: email, includeTest: true }), ledger(email)]);
  return { runs: all.filter((r) => r.playerEmail === email), ledger: entries, total: entries.reduce((s, e) => s + e.points, 0) };
}

function dropBoardMemos(): void {
  boardCache.clear();
  clearVpBoardCache();
}

/** Void (or un-void) one run: off every board and the ledger; the run row stays, so no replay unless allowed. */
export async function voidRun(p: Player | null, activityId: string, playerRaw: string, voided: boolean, reasonRaw: string): Promise<{ points: number }> {
  const me = organiser(p);
  const reason = needReason(reasonRaw);
  const game = getActivity(activityId);
  if (!game) throw new BreakerError(404, 'game', 'Unknown game.');
  const player = normEmail(playerRaw);
  const { data, error } = await serviceClient().rpc('admin_void_run', { p_activity_id: activityId, p_player_email: player, p_void: voided });
  if (error) {
    if (/no run/.test(error.message)) throw new BreakerError(404, 'no_run', `${player} has no ${game.name} run.`);
    throw new Error(`void run: ${error.message}`);
  }
  dropBoardMemos();
  const points = Number(data ?? 0);
  await audit(actorOf(me), voided ? 'score.void' : 'score.unvoid', player, { reason, game: activityId, pointsBefore: points });
  return { points };
}

const reconcileRows = async (): Promise<ReconcileRow[]> =>
  (await rpc<{ check_name: string; problems: number; sample: string | null }>('admin_reconcile', {})).map((r) => ({ check: r.check_name, problems: r.problems, sample: r.sample }));

export async function reconcile(p: Player | null): Promise<ReconcileRow[]> {
  organiser(p);
  return reconcileRows();
}

/** Boards are SQL computed on read; this drops this instance's 15 s memos (others refresh within 15 s) and reconciles. */
export async function recompute(p: Player | null): Promise<ReconcileRow[]> {
  const me = organiser(p);
  dropBoardMemos();
  const rows = await reconcileRows();
  await audit(actorOf(me), 'scores.recompute', null, { problems: rows.reduce((s, r) => s + r.problems, 0) });
  return rows;
}

/** CSV of every run (test and voided included, flagged) or of every ledger entry. The export itself is audited. */
export async function exportCsv(p: Player | null, what: 'runs' | 'ledger'): Promise<string> {
  const me = organiser(p);
  const body =
    what === 'runs'
      ? toCsv([
          ['game', 'player_email', 'score', 'reached_at', 'rank', 'points', 'test', 'voided'],
          ...(await runs({ activityId: null, player: null, includeTest: true })).map((r) => [r.activityId, r.playerEmail, r.score, r.reachedAt, r.rank, r.points, r.isTest, r.voided]),
        ])
      : toCsv([['player_email', 'source', 'game', 'day', 'points', 'at', 'note'], ...(await ledger(null)).map((r) => [r.playerEmail, r.source, r.activityId, r.dayNumber, r.points, r.at, r.note])]);
  await audit(actorOf(me), 'scores.export', null, { what });
  return body;
}
