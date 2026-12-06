import 'server-only';
// §10 admin tools: score adjustments, game control (force open/closed, reset one player's run), Unmapped, Users
// (search, merge duplicates). Every change writes the audit log. Organisers only.
import { randomUUID } from 'node:crypto';
import { audit } from '@/lib/audit';
import { memoryStore as breakerMemory } from '@/lib/breaker/store';
import { serviceClient } from '@/lib/breaker/store-supabase';
import { BreakerError } from '@/lib/breaker/service';
import { IS_SUPABASE, type Player } from '@/lib/breaker/team';
import { creationPoints } from '@/lib/creations/service';
import { creationStore } from '@/lib/creations/store';
import { escapeStore } from '@/lib/escape/store';
import { GAMES, getActivity, istNow } from '@/lib/event';
import { CHALLENGE_KEYS, defaultWindow, windowError, type WindowEdit } from '@/lib/windowEdits';
import { getFlags, setFlags } from '@/lib/flags';
import { isDryRun } from '@/lib/gameWindow';
import type { Scan } from '@/lib/scans/model';
import type { Creation } from '@/lib/creations/store';
import { heistStore } from '@/lib/heist/store';
import { hotSeatStore } from '@/lib/hotseat/store';
import { DEV_OWNER_EMAIL } from '@/lib/people/dev';
import { normEmail } from '@/lib/people/model';
import { peopleStore } from '@/lib/people/store';
import { VP_REASON_LABEL, fromIndex, indexPeople, resolveVp } from '@/lib/people/vp';
import { GAME_IDS, VP_POINTS } from '@/lib/points';
import { scanStore } from '@/lib/scans/store';
import { CHALLENGE_DAYS, challengeActivityId } from '@/lib/challenge/shared';
import { forgetMockAttempts } from '@/lib/challenge/service';
import { testIdentity, writeTestMode } from '@/lib/testMode';

const actorOf = (p: Player) => p.email ?? p.playerKey;
function organiser(p: Player | null): Player {
  if (!p) throw new BreakerError(401, 'auth', 'Sign in first.');
  if (!p.isAdmin) throw new BreakerError(403, 'admin', 'Organisers only.');
  return p;
}

/* ---------- score adjustments ---------- */

export type AdjustKind = 'person' | 'vp';
export interface Adjustment {
  id: string;
  kind: AdjustKind;
  target: string;
  delta: number;
  reason: string;
  actor: string;
  createdAt: string;
  isTest: boolean;
}
export const ADJUST_MAX = 1000;

const g = globalThis as unknown as { __adjust?: Adjustment[] };
const memAdjust = (g.__adjust ??= []);

interface AdjustRow {
  id: string;
  target_kind: AdjustKind;
  target_email: string;
  delta: number;
  reason: string;
  actor: string;
  created_at: string;
  is_test: boolean;
}
const fromAdjustRow = (r: AdjustRow): Adjustment => ({ id: r.id, kind: r.target_kind, target: r.target_email, delta: r.delta, reason: r.reason, actor: r.actor, createdAt: r.created_at, isTest: r.is_test });

export async function listAdjustments(): Promise<Adjustment[]> {
  if (!IS_SUPABASE) return [...memAdjust];
  const { data, error } = await serviceClient().from('score_adjustments').select('*').order('created_at', { ascending: false });
  if (error) throw new Error(`adjustments: ${error.message}`);
  return ((data ?? []) as AdjustRow[]).map(fromAdjustRow);
}

export async function addAdjustment(p: Player | null, input: { kind: AdjustKind; target: string; delta: number; reason: string }): Promise<Adjustment> {
  const me = organiser(p);
  const target = normEmail(input.target);
  const reason = input.reason.trim();
  if (!Number.isInteger(input.delta) || input.delta === 0 || Math.abs(input.delta) > ADJUST_MAX) throw new BreakerError(400, 'delta', `Points must be a whole number from −${ADJUST_MAX} to ${ADJUST_MAX}, not 0.`);
  if (reason.length < 3) throw new BreakerError(400, 'reason', 'Give a reason (it goes in the audit log).');
  const person = await peopleStore().get(target);
  if (!person) throw new BreakerError(404, 'unknown', `${target} is not on the people list.`);
  if (input.kind === 'vp' && person.roleLevel !== 'vp') throw new BreakerError(400, 'not_vp', `${person.name} is not a VP.`);
  const a: Adjustment = { id: randomUUID(), kind: input.kind, target, delta: input.delta, reason, actor: actorOf(me), createdAt: new Date().toISOString(), isTest: (await isDryRun()) };
  if (IS_SUPABASE) {
    const { error } = await serviceClient().from('score_adjustments').insert({ id: a.id, target_kind: a.kind, target_email: a.target, delta: a.delta, reason: a.reason, actor: a.actor, is_test: a.isTest });
    if (error) throw new Error(`adjust: ${error.message}`);
  } else memAdjust.unshift(a);
  await audit(a.actor, `adjust.${a.kind}`, a.target, { delta: a.delta, reason: a.reason });
  return a;
}

/** VP adjustments by VP email, for the VP board. */
export async function vpAdjustments(): Promise<Map<string, { count: number; points: number; at: string }>> {
  const out = new Map<string, { count: number; points: number; at: string }>();
  const dryRun = await isDryRun();
  for (const a of await listAdjustments()) {
    if (a.kind !== 'vp' || (a.isTest && !dryRun)) continue; // test adjustments count only in the rehearsal (0025)
    const cur = out.get(a.target) ?? { count: 0, points: 0, at: a.createdAt };
    out.set(a.target, { count: cur.count + 1, points: cur.points + a.delta, at: a.createdAt > cur.at ? a.createdAt : cur.at });
  }
  return out;
}

/* ---------- game control ---------- */

export type Override = 'open' | 'closed' | null;
const GAME_KEYS: Record<string, number | null> = { [GAME_IDS.breaker]: 1, [GAME_IDS.heist]: 2, [GAME_IDS.escape]: 3, [GAME_IDS.hotSeat]: null };

export interface GameRow {
  id: string;
  name: string;
  kind: 'game' | 'challenge';
  override: Override;
  /** Effective window (IST): the edit if any, else the built-in default. */
  window: WindowEdit;
  defaultWindow: WindowEdit;
  edited: boolean;
}
export interface GameControlView {
  rows: GameRow[];
  dryRun: { on: boolean; forcedByEnv: boolean };
  /** Server time, IST. */
  now: { date: string; time: string };
  /** Anything not in the normal Scheduled state (the page shows a warning badge). */
  warnings: string[];
}

const CONTROLLED = () => [
  ...GAMES.map((a) => ({ id: a.id, name: a.name, kind: 'game' as const })),
  ...CHALLENGE_KEYS.map((id, i) => ({ id, name: `Daily challenge · ${['Mon', 'Tue', 'Wed', 'Thu'][i]}`, kind: 'challenge' as const })),
];
const sameWindow = (a: WindowEdit, b: WindowEdit) => a.opens === b.opens && a.closes === b.closes && a.closesNextDay === b.closesNextDay;
export const needReason = (reason: string): string => {
  const r = reason.trim();
  if (r.length < 3) throw new BreakerError(400, 'reason', 'Give a reason (at least 3 characters).');
  return r.slice(0, 300);
};

export async function gameControl(p: Player | null): Promise<GameControlView> {
  organiser(p);
  const flags = await getFlags();
  const o = flags.gameOverride ?? {};
  const rows: GameRow[] = CONTROLLED().map((g) => {
    const def = defaultWindow(g.id)!;
    const w = flags.windows?.[g.id] ?? def;
    return { ...g, override: o[g.id] ?? null, window: w, defaultWindow: def, edited: !sameWindow(w, def) };
  });
  const dryRun = { on: await isDryRun(), forcedByEnv: process.env.DRY_RUN === 'on' };
  const warnings = [
    ...(dryRun.on ? ['Dry run is on: every window is open and everything written is test data.'] : []),
    ...rows.filter((r) => r.override).map((r) => `${r.name} is forced ${r.override}.`),
    ...rows.filter((r) => r.edited).map((r) => `${r.name} has an edited window.`),
  ];
  const n = istNow();
  return { rows, dryRun, now: { date: n.date, time: `${String(Math.floor(n.minutes / 60)).padStart(2, '0')}:${String(n.minutes % 60).padStart(2, '0')}` }, warnings };
}

export async function setGameOverride(p: Player | null, activityId: string, override: Override, reasonRaw: string): Promise<void> {
  const me = organiser(p);
  const reason = needReason(reasonRaw);
  if (!CONTROLLED().some((a) => a.id === activityId)) throw new BreakerError(404, 'game', 'Unknown game.');
  const cur = { ...((await getFlags()).gameOverride ?? {}) };
  const before = cur[activityId] ?? 'scheduled';
  if (override) cur[activityId] = override;
  else delete cur[activityId];
  await setFlags({ gameOverride: cur });
  await audit(actorOf(me), 'game.override', activityId, { reason, before, after: override ?? 'scheduled' });
}

/** Edit one game's or challenge day's window (IST); null = back to the built-in default. */
export async function setGameWindow(p: Player | null, id: string, w: WindowEdit | null, reasonRaw: string): Promise<void> {
  const me = organiser(p);
  const reason = needReason(reasonRaw);
  const def = defaultWindow(id);
  if (!def || !CONTROLLED().some((a) => a.id === id)) throw new BreakerError(404, 'game', 'Unknown game.');
  if (w) {
    const err = windowError(w);
    if (err) throw new BreakerError(400, 'window', err);
  }
  const cur = { ...((await getFlags()).windows ?? {}) };
  const before = cur[id] ?? def;
  if (w && !sameWindow(w, def)) cur[id] = w;
  else delete cur[id];
  await setFlags({ windows: cur });
  await audit(actorOf(me), 'game.window', id, { reason, before, after: w ?? def });
}

/** Allow replay: deletes one player's run of one game or challenge day (session, attempts, score, key). */
export async function resetRun(p: Player | null, activityId: string, playerRaw: string, reasonRaw: string): Promise<void> {
  const me = organiser(p);
  const reason = needReason(reasonRaw);
  if (!(activityId in GAME_KEYS) && !(CHALLENGE_KEYS as readonly string[]).includes(activityId)) throw new BreakerError(404, 'game', 'Unknown game.');
  const player = IS_SUPABASE ? normEmail(playerRaw) : playerRaw.trim();
  if (!player) throw new BreakerError(400, 'player', 'Which player?');
  await resetRunFor(activityId, player);
  await audit(actorOf(me), 'game.reset_run', player, { reason, game: getActivity(activityId)?.name ?? activityId });
}

async function resetRunFor(activityId: string, player: string): Promise<void> {
  const challengeDay = (CHALLENGE_KEYS as readonly string[]).indexOf(activityId) + 1;
  if (IS_SUPABASE) {
    const { error } = await serviceClient().rpc('admin_reset_run', { p_activity_id: activityId, p_player_email: player, p_key_number: GAME_KEYS[activityId] ?? null });
    if (error) throw new Error(`reset run: ${error.message}`);
  } else if (challengeDay) forgetMockAttempts(player, challengeDay);
  else if (activityId === GAME_IDS.breaker) await breakerMemory().resetPlayer(player);
  else if (activityId === GAME_IDS.escape) await (await escapeStore()).reset(player);
  else if (activityId === GAME_IDS.heist) await (await heistStore()).reset(player);
  else await hotSeatStore().resetPlayer(player);
}

/* ---------- test mode (0025) ---------- */

/** Every game and challenge day an organiser can reset their test runs for. */
export const TEST_RESET_TARGETS: readonly string[] = [...Object.keys(GAME_KEYS), ...CHALLENGE_DAYS.map(challengeActivityId)];

export async function testModeStatus(p: Player | null): Promise<{ on: boolean; testKey: string }> {
  const me = organiser(p);
  const real = me.realKey ?? me.playerKey;
  return { on: !!me.testMode, testKey: testIdentity(real) };
}

export async function setTestMode(p: Player | null, on: boolean): Promise<void> {
  const me = organiser(p);
  await writeTestMode(me.realKey ?? me.playerKey, on);
  await audit(actorOf(me), 'test_mode.set', me.realKey ?? me.playerKey, { on });
}

/** Deletes only this organiser's test-identity rows (one game, or every game when activityId is null). */
export async function resetMyTestRuns(p: Player | null, activityId: string | null): Promise<Record<string, number>> {
  const me = organiser(p);
  if (activityId !== null && !TEST_RESET_TARGETS.includes(activityId)) throw new BreakerError(404, 'game', 'Unknown game.');
  const key = testIdentity(me.realKey ?? me.playerKey);
  let out: Record<string, number> = {};
  if (IS_SUPABASE) {
    const { data, error } = await serviceClient().rpc('admin_reset_test_runs', { p_email: key, p_activity_id: activityId });
    if (error) throw new Error(`reset test runs: ${error.message}`);
    out = (data ?? {}) as Record<string, number>;
  } else {
    for (const g of activityId === null ? Object.keys(GAME_KEYS) : activityId in GAME_KEYS ? [activityId] : []) await resetRunFor(g, key);
    const day = activityId === null ? null : CHALLENGE_DAYS.find((d) => challengeActivityId(d) === activityId) ?? -1;
    if (day !== -1) out.challenge_attempts = forgetMockAttempts(key, day);
  }
  await audit(actorOf(me), 'test_mode.reset', key, { game: activityId ? getActivity(activityId)?.name ?? activityId : 'all', ...out });
  return out;
}

/* ---------- Unmapped ---------- */

export type UnmappedSource = 'registered' | 'scanner' | 'submitter';
export interface UnmappedRow {
  email: string;
  name: string | null;
  sources: UnmappedSource[];
  reason: string;
  /** VP points waiting for a VP: they attach as soon as the person is mapped. */
  pendingPoints: number;
}

export async function registeredEmails(): Promise<string[]> {
  if (!IS_SUPABASE) return [DEV_OWNER_EMAIL];
  const { data, error } = await serviceClient().from('profiles').select('email').not('user_id', 'is', null);
  if (error) throw new Error(`profiles: ${error.message}`);
  return ((data ?? []) as { email: string }[]).map((r) => r.email);
}

export async function unmapped(p: Player | null): Promise<UnmappedRow[]> {
  organiser(p);
  const [people, registered, scans, creations] = await Promise.all([peopleStore().list(), registeredEmails(), scanStore().listScans(), creationStore().list()]);
  const index = indexPeople(people);
  const lookup = fromIndex(index);
  const rows = new Map<string, { sources: Set<UnmappedSource>; points: number }>();
  const add = (email: string, src: UnmappedSource, points: number) => {
    const r = rows.get(email) ?? { sources: new Set<UnmappedSource>(), points: 0 };
    r.sources.add(src);
    rows.set(email, { sources: r.sources, points: r.points + points });
  };
  registered.forEach((e) => add(e, 'registered', 0));
  scans.forEach((s) => add(s.scannerEmail, 'scanner', VP_POINTS.scan));
  creations.forEach((c) => add(c.submitterEmail, 'submitter', creationPoints(c)));

  const out: UnmappedRow[] = [];
  for (const [email, r] of rows) {
    const v = await resolveVp(email, lookup);
    if (v.vpEmail !== null) continue;
    out.push({ email, name: index.get(email)?.name ?? null, sources: [...r.sources], reason: VP_REASON_LABEL[v.reason], pendingPoints: r.points });
  }
  return out.sort((a, b) => b.pendingPoints - a.pendingPoints || a.email.localeCompare(b.email));
}

/* ---------- Users: search and edits live in ./users.ts ---------- */

/** Folds a duplicate person into the right one: their points, runs, scans and solutions move; the duplicate is removed. */
export async function mergePeople(p: Player | null, fromRaw: string, toRaw: string): Promise<void> {
  const me = organiser(p);
  const from = normEmail(fromRaw);
  const to = normEmail(toRaw);
  if (from === to) throw new BreakerError(400, 'same', 'Pick two different people.');
  const [a, b] = await Promise.all([peopleStore().get(from), peopleStore().get(to)]);
  if (!a || !b) throw new BreakerError(404, 'unknown', `${!a ? from : to} is not on the people list.`);
  if (IS_SUPABASE) {
    const { data: prof } = await serviceClient().from('profiles').select('user_id').eq('email', from).maybeSingle();
    const { error } = await serviceClient().rpc('admin_merge_player', { p_from: from, p_to: to });
    if (error) throw new Error(`merge: ${error.message}`);
    const uid = (prof as { user_id: string | null } | null)?.user_id;
    if (uid) await serviceClient().auth.admin.deleteUser(uid); // the duplicate login stops working
  } else {
    // ponytail: preview moves only the people list and adjustments; scans, solutions and runs merge in SQL (Supabase).
    memAdjust.splice(0, memAdjust.length, ...memAdjust.map((x) => (x.kind === 'person' && x.target === from ? { ...x, target: to } : x)));
    await peopleStore().upsertMany(
      (await peopleStore().list())
        .filter((x) => x.managerEmail === from || x.directorEmail === from || x.vpEmail === from)
        .map((x) => ({ ...x, managerEmail: x.managerEmail === from ? to : x.managerEmail, directorEmail: x.directorEmail === from ? to : x.directorEmail, vpEmail: x.vpEmail === from ? to : x.vpEmail })),
    );
    await peopleStore().remove(from);
  }
  await audit(actorOf(me), 'user.merge', to, { from, fromName: a.name, toName: b.name });
}

/* ---------- §11 dry run + reset for go-live ---------- */

export const GO_LIVE_PHRASE = 'RESET FOR GO-LIVE';

export async function dryRunStatus(p: Player | null): Promise<{ on: boolean; forcedByEnv: boolean }> {
  organiser(p);
  return { on: await isDryRun(), forcedByEnv: process.env.DRY_RUN === 'on' };
}

export async function setDryRun(p: Player | null, on: boolean, reasonRaw: string): Promise<void> {
  const me = organiser(p);
  const reason = needReason(reasonRaw);
  if (!on && process.env.DRY_RUN === 'on') throw new BreakerError(409, 'env', 'DRY_RUN=on is set on the server. Remove it to turn the dry run off.');
  await setFlags({ dryRun: on });
  await audit(actorOf(me), on ? 'dryrun.on' : 'dryrun.off', null, { reason });
}

/** Deletes every is_test row (users, the people list and booth solutions stay) and turns the dry run off. */
export async function goLiveReset(p: Player | null, phrase: string): Promise<Record<string, number>> {
  const me = organiser(p);
  if (phrase.trim() !== GO_LIVE_PHRASE) throw new BreakerError(400, 'confirm', `Type ${GO_LIVE_PHRASE} to confirm.`);
  if (process.env.DRY_RUN === 'on') throw new BreakerError(409, 'env', 'DRY_RUN=on is set on the server. Remove it first, or the dry run turns straight back on.');
  let deleted: Record<string, number>;
  if (IS_SUPABASE) {
    const { data, error } = await serviceClient().rpc('admin_go_live_reset');
    if (error) throw new Error(`go-live reset: ${error.message}`);
    deleted = data as Record<string, number>;
  } else deleted = await mockGoLiveReset(me.playerKey);
  await setFlags({ dryRun: false });
  await audit(actorOf(me), 'dryrun.reset_for_go_live', null, deleted);
  return deleted;
}

// ponytail: preview mode has one real player (you), so the game runs and challenge attempts cleared are yours plus
// every is_test scan, solution and adjustment. Supabase deletes by is_test in SQL (0022).
async function mockGoLiveReset(me: string): Promise<Record<string, number>> {
  const g2 = globalThis as unknown as { __scans?: { scans: Map<string, Scan> }; __creations?: Map<string, Creation>; __challengeAttempts?: Map<string, unknown> };
  const dropTest = <T extends { isTest: boolean }>(m: Map<string, T> | undefined) => {
    let n = 0;
    for (const [k, v] of m ?? []) if (v.isTest && m!.delete(k)) n++;
    return n;
  };
  const adjustments = memAdjust.filter((a) => a.isTest).length;
  memAdjust.splice(0, memAdjust.length, ...memAdjust.filter((a) => !a.isTest));
  const attempts = [...(g2.__challengeAttempts?.keys() ?? [])].filter((k) => k.startsWith(`${me}|`));
  attempts.forEach((k) => g2.__challengeAttempts!.delete(k));
  for (const id of Object.keys(GAME_KEYS)) await resetRunFor(id, me);
  return { booth_scans: dropTest(g2.__scans?.scans), solution_creations: dropTest(g2.__creations), score_adjustments: adjustments, challenge_attempts: attempts.length, game_runs: Object.keys(GAME_KEYS).length };
}
