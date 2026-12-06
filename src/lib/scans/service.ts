import 'server-only';
// QR booth scans (§6). Public scan submit (no login) + organiser tools (solutions, QR codes, adoption).
// All rules are enforced here: token, allowed levels, one scan per person per solution, rate limits, idempotency.
import { timingSafeEqual } from 'node:crypto';
import { BreakerError } from '@/lib/breaker/service';
import { toCsv } from '@/lib/csv';
import { getFlags, setFlags } from '@/lib/flags';
import { isDryRun } from '@/lib/gameWindow';
import { isEmail, normEmail, type Person } from '@/lib/people/model';
import { peopleStore } from '@/lib/people/store';
import { fromIndex, indexPeople, resolveVp } from '@/lib/people/vp';
import { VP_POINTS } from '@/lib/points';
import { LIMITS, rateLimit } from '@/lib/rateLimit';
import { SCAN_CHOICE_LABEL, SCAN_CHOICES, SCAN_COMMENT_MAX, checkScanner, parseSolutionsCsv, solutionFrom, type Scan, type ScanChoice, type Solution, type SolutionInput } from './model';
import { scanStore } from './store';

const TEN_MIN = 10 * 60_000;
const PER_EMAIL = 15;

/* ---------- public: the scan page ---------- */

export interface PublicSolution {
  id: string;
  name: string;
  description: string;
  team: string;
}

const sameToken = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

/** The solution a QR link points at, or null when the id/token don't match (no hint which one failed). */
export async function solutionForScan(id: string, token: string): Promise<PublicSolution | null> {
  const s = await scanStore().getSolution(id);
  if (!s || !s.active || !sameToken(s.qrToken, token)) return null;
  return { id: s.id, name: s.name, description: s.description, team: s.team };
}

export interface ScanInput {
  solutionId: string;
  token: string;
  email: string;
  choice: ScanChoice;
  comment: string;
  /** Client-generated per submit; a retry with the same key gets the same answer. */
  key: string;
}

export interface ScanResult {
  /** Points this submission gave the VP (0 for a repeat scan). */
  points: number;
  repeat: boolean;
  vpName: string | null;
  solutionName: string;
}

const vpName = (vp: Person | null) => vp?.name ?? null;

export async function submitScan(input: ScanInput, ip: string): Promise<ScanResult> {
  rateLimit(`scan-ip:${ip}`, LIMITS.scan.max, LIMITS.scan.windowMs, 'Lots of scans from this network. Wait a minute and try again.');
  const email = normEmail(input.email);
  if (!isEmail(email)) throw new BreakerError(400, 'bad_email', 'Enter your work email.');
  rateLimit(`scan-email:${email}`, PER_EMAIL, TEN_MIN);
  if (!SCAN_CHOICES.includes(input.choice)) throw new BreakerError(400, 'bad_choice', 'Pick Adopt, Adopt with changes or Do not adopt.');
  const comment = input.comment.trim().slice(0, SCAN_COMMENT_MAX);

  const store = scanStore();
  const solution = await store.getSolution(input.solutionId);
  if (!solution || !solution.active || !sameToken(solution.qrToken, input.token))
    throw new BreakerError(404, 'bad_link', 'This QR link is not valid. Scan the code on the slide again.');

  const people = peopleStore();
  const scanner = checkScanner(await people.get(email));
  if (!scanner.ok) throw new BreakerError(403, scanner.code, scanner.message);
  const vp = await resolveVp(email, (e) => people.get(e));
  const result = (points: number, repeat: boolean): ScanResult => ({ points, repeat, vpName: vp.vpEmail ? vpName(vp.vp) : null, solutionName: solution.name });

  const now = new Date().toISOString();
  const existing = await store.getScan(solution.id, email);
  if (existing) {
    if (existing.createdKey === input.key) return result(VP_POINTS.scan, false); // retried submit: same answer
    await store.updateScan(solution.id, email, { choice: input.choice, comment, updatedAt: now });
    return result(0, true);
  }
  const scan: Scan = { solutionId: solution.id, scannerEmail: email, choice: input.choice, comment, vpEmailAtScan: vp.vpEmail, createdAt: now, updatedAt: now, isTest: (await isDryRun()), createdKey: input.key };
  if (await store.insertScan(scan)) return result(VP_POINTS.scan, false);
  // Lost a race with this person's other tab: the scan exists now, so this one only updates.
  await store.updateScan(solution.id, email, { choice: input.choice, comment, updatedAt: now });
  return result(0, true);
}

/* ---------- organisers ---------- */

function organiser(p: { isAdmin: boolean } | null): void {
  if (!p) throw new BreakerError(401, 'auth', 'Sign in first.');
  if (!p.isAdmin) throw new BreakerError(403, 'admin', 'Organisers only.');
}

export interface AdminSolution extends Solution {
  scans: number;
  ownerVpName: string | null;
}

export async function adminSolutions(p: { isAdmin: boolean } | null): Promise<AdminSolution[]> {
  organiser(p);
  const store = scanStore();
  const [solutions, scans, people] = await Promise.all([store.listSolutions(), store.listScans(), peopleStore().list()]);
  const byEmail = indexPeople(people);
  const count = new Map<string, number>();
  for (const s of scans) count.set(s.solutionId, (count.get(s.solutionId) ?? 0) + 1);
  return solutions
    .map((s) => ({ ...s, scans: count.get(s.id) ?? 0, ownerVpName: s.ownerVpEmail ? (byEmail.get(s.ownerVpEmail)?.name ?? null) : null }))
    .sort((a, b) => (a.boothDay ?? 9) - (b.boothDay ?? 9) || a.name.localeCompare(b.name));
}

/** Add (no `editing`) or edit one solution. Editing keeps its id and QR token. */
export async function saveSolution(p: { isAdmin: boolean } | null, input: SolutionInput, editing: string | null): Promise<Solution> {
  organiser(p);
  const store = scanStore();
  const existing = editing ? await store.getSolution(editing) : null;
  if (editing && !existing) throw new BreakerError(404, 'missing', 'That solution no longer exists.');
  const s = solutionFrom(existing ? { ...input, id: existing.id } : input, existing ?? undefined);
  if (typeof s === 'string') throw new BreakerError(400, 'invalid', s);
  if (!existing && (await store.getSolution(s.id))) throw new BreakerError(409, 'exists', `A solution with id “${s.id}” already exists. Edit it instead.`);
  await store.saveSolution(s);
  return s;
}

/** CSV bulk import: rows with an existing id update it (token kept); new ids are added. Bad rows are reported, not saved. */
export async function importSolutions(p: { isAdmin: boolean } | null, text: string): Promise<{ added: number; updated: number; errors: string[] }> {
  organiser(p);
  const parsed = parseSolutionsCsv(text);
  if (parsed.errors.length) throw new BreakerError(400, 'invalid', parsed.errors[0]);
  const store = scanStore();
  const known = new Map((await store.listSolutions()).map((s) => [s.id, s]));
  const errors: string[] = [];
  let added = 0;
  let updated = 0;
  for (const [i, row] of parsed.solutions.entries()) {
    const id = (row.id ?? '').trim().toLowerCase();
    const existing = id ? known.get(id) : undefined;
    const s = solutionFrom(row, existing);
    if (typeof s === 'string') {
      errors.push(`Row ${i + 2}: ${s}`);
      continue;
    }
    await store.saveSolution(s);
    if (known.has(s.id)) updated++;
    else added++;
    known.set(s.id, s);
  }
  return { added, updated, errors };
}

export async function solutionsForQr(p: { isAdmin: boolean } | null, id?: string): Promise<Solution[]> {
  organiser(p);
  const all = await scanStore().listSolutions();
  const out = id ? all.filter((s) => s.id === id) : all;
  if (id && !out.length) throw new BreakerError(404, 'missing', 'No such solution.');
  return out;
}

/* ---------- adoption ---------- */

export interface AdoptionRow {
  id: string;
  name: string;
  team: string;
  total: number;
  counts: Record<ScanChoice, number>;
}

export interface ScanDetail {
  name: string;
  email: string;
  role: string;
  vp: string;
  choice: ScanChoice;
  comment: string;
  at: string;
  isTest: boolean;
}

export async function adoption(p: { isAdmin: boolean } | null): Promise<AdoptionRow[]> {
  organiser(p);
  const store = scanStore();
  const [solutions, scans] = await Promise.all([store.listSolutions(), store.listScans()]);
  return solutions
    .map((s) => {
      const mine = scans.filter((x) => x.solutionId === s.id);
      const counts = Object.fromEntries(SCAN_CHOICES.map((c) => [c, mine.filter((x) => x.choice === c).length])) as Record<ScanChoice, number>;
      return { id: s.id, name: s.name, team: s.team, total: mine.length, counts };
    })
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
}

export async function adoptionDetail(p: { isAdmin: boolean } | null, solutionId: string): Promise<ScanDetail[]> {
  organiser(p);
  const [scans, people] = await Promise.all([scanStore().listScans(solutionId), peopleStore().list()]);
  const idx = indexPeople(people);
  const lookup = fromIndex(idx);
  const rows = await Promise.all(
    scans.map(async (s) => {
      const person = idx.get(s.scannerEmail);
      const vp = await resolveVp(s.scannerEmail, lookup);
      return {
        name: person?.name ?? s.scannerEmail,
        email: s.scannerEmail,
        role: person?.roleLevel ?? '',
        vp: vp.vpEmail ? vp.vp.name : 'Unmapped',
        choice: s.choice,
        comment: s.comment,
        at: s.updatedAt,
        isTest: s.isTest,
      };
    }),
  );
  return rows.sort((a, b) => b.at.localeCompare(a.at));
}

export const adoptionCsv = (rows: readonly AdoptionRow[]): string =>
  toCsv([
    ['solution_id', 'solution', 'team', 'total', ...SCAN_CHOICES.map((c) => SCAN_CHOICE_LABEL[c])],
    ...rows.map((r) => [r.id, r.name, r.team, r.total, ...SCAN_CHOICES.map((c) => r.counts[c])]),
  ]);

export const detailCsv = (solutionId: string, rows: readonly ScanDetail[]): string =>
  toCsv([
    ['solution_id', 'name', 'email', 'role', 'vp', 'choice', 'comment', 'time', 'test'],
    ...rows.map((r) => [solutionId, r.name, r.email, r.role, r.vp, SCAN_CHOICE_LABEL[r.choice], r.comment, r.at, r.isTest]),
  ]);

/* ---------- §8 booth baseline ---------- */

export interface BaselineVp {
  vpEmail: string;
  points: number;
  solutions: string[];
}
export interface BaselineStatus {
  on: boolean;
  appliedAt: string | null;
  /** Pre-event solutions with no owner VP (or one that doesn't resolve to a VP): they earn nothing until fixed. */
  unowned: string[];
  vps: (BaselineVp & { name: string })[];
}

/** Baseline points per VP from the CURRENT pre-event solutions (so edits recalculate). Empty when the toggle is off. */
export async function boothBaseline(): Promise<Map<string, BaselineVp>> {
  return (await computeBaseline()).byVp;
}

async function computeBaseline(force = false) {
  const flags = await getFlags();
  const byVp = new Map<string, BaselineVp>();
  const unowned: string[] = [];
  if (!flags.boothBaseline && !force) return { flags, byVp, unowned, lookup: null };
  const [solutions, people] = await Promise.all([scanStore().listSolutions(), peopleStore().list()]);
  const lookup = fromIndex(indexPeople(people));
  for (const s of solutions.filter((x) => x.preEvent && x.active)) {
    const vp = s.ownerVpEmail ? await resolveVp(s.ownerVpEmail, lookup) : null;
    if (!vp?.vpEmail) {
      unowned.push(s.name);
      continue;
    }
    const row = byVp.get(vp.vpEmail) ?? { vpEmail: vp.vpEmail, points: 0, solutions: [] };
    byVp.set(vp.vpEmail, { ...row, points: row.points + VP_POINTS.baseline, solutions: [...row.solutions, s.name] });
  }
  return { flags, byVp, unowned, lookup };
}

export async function baselineStatus(p: { isAdmin: boolean } | null): Promise<BaselineStatus> {
  organiser(p);
  const { flags, byVp, unowned, lookup } = await computeBaseline(true);
  const vps = await Promise.all(
    [...byVp.values()].map(async (v) => ({ ...v, name: (await lookup?.(v.vpEmail))?.name ?? v.vpEmail })),
  );
  return { on: !!flags.boothBaseline, appliedAt: flags.boothBaselineAt ?? null, unowned, vps: vps.sort((a, b) => b.points - a.points || a.name.localeCompare(b.name)) };
}

/** Apply (or re-apply = recalculate stamp) / remove the baseline. */
export async function setBaseline(p: { isAdmin: boolean } | null, on: boolean): Promise<BaselineStatus> {
  organiser(p);
  await setFlags({ boothBaseline: on, boothBaselineAt: on ? new Date().toISOString() : undefined });
  return baselineStatus(p);
}
