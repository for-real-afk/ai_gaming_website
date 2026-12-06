import 'server-only';
// §5 VP board. VP points = booth scans (+10 per new scan by a lead/manager/director/VP under the VP)
// + logged solutions (MIA 10 / Apps Script 8 / Claude 6, to the submitter's VP) + booth baseline (5 per pre-event
// solution, to its owner VP). Game and challenge points do NOT roll up.
// Every VP is resolved from public.people at read time, so points earned while someone was unmapped attach to
// their VP as soon as HRMS is fixed. Rank by total; equal totals: whoever reached it first.
import { vpAdjustments } from '@/lib/admin/tools';
import { creationPoints } from '@/lib/creations/service';
import { creationStore } from '@/lib/creations/store';
import { getFlags } from '@/lib/flags';
import { peopleStore } from '@/lib/people/store';
import { fromIndex, indexPeople, resolveVp } from '@/lib/people/vp';
import { VP_POINTS } from '@/lib/points';
import { rankWithTimeTiebreak } from '@/lib/ranking';
import { boothBaseline } from '@/lib/scans/service';
import { scanStore } from '@/lib/scans/store';
import { isTestIdentity } from '@/lib/testMode';

export type VpSource = 'scans' | 'solutions' | 'baseline';

export interface VpPart {
  count: number;
  points: number;
}
export interface VpRow {
  rank: number;
  vpEmail: string;
  name: string;
  total: number;
  parts: Record<VpSource, VpPart>;
  /** §10 organiser adjustments (±), included in total. */
  adjustment: number;
  /** People whose scans or solutions earned points for this VP. */
  contributors: number;
  /** (scans + solutions) points / contributors; the baseline has no person behind it. */
  perContributor: number;
  /** When the VP reached the current total (ISO); null at 0. */
  reachedAt: string | null;
}
export interface VpBoard {
  rows: VpRow[];
  /** Points earned by people with no VP yet (they attach once the person is mapped: Admin → Unmapped). */
  unmapped: { points: number; people: number };
  updatedAt: string;
}

interface Event {
  person: string;
  points: number;
  at: string;
  source: VpSource;
}

const emptyParts = (): Record<VpSource, VpPart> => ({ scans: { count: 0, points: 0 }, solutions: { count: 0, points: 0 }, baseline: { count: 0, points: 0 } });

export async function computeVpBoard(): Promise<VpBoard> {
  const [people, scans, creations, baseline, flags, adjust] = await Promise.all([
    peopleStore().list(),
    scanStore().listScans(),
    creationStore().list(),
    boothBaseline(),
    getFlags(),
    vpAdjustments(),
  ]);
  // Test runs (is_test, except during the dry run rehearsal), test identities and test accounts never count (0025).
  const testers = new Set(people.filter((p) => p.testAccount).map((p) => p.email));
  const counts = (isTest: boolean, email: string) => (!isTest || !!flags.dryRun) && !testers.has(email) && !isTestIdentity(email);
  const index = indexPeople(people);
  const lookup = fromIndex(index);
  const vpOf = new Map<string, string | null>();
  const resolve = async (email: string) => {
    if (!vpOf.has(email)) {
      const r = await resolveVp(email, lookup);
      vpOf.set(email, r.vpEmail);
    }
    return vpOf.get(email) ?? null;
  };

  const events: Event[] = [
    ...scans.filter((s) => counts(s.isTest, s.scannerEmail)).map((s) => ({ person: s.scannerEmail, points: VP_POINTS.scan, at: s.createdAt, source: 'scans' as const })),
    ...creations.filter((c) => creationPoints(c) > 0 && counts(c.isTest, c.submitterEmail)).map((c) => ({ person: c.submitterEmail, points: creationPoints(c), at: c.createdAt, source: 'solutions' as const })),
  ];

  // Every VP on the list appears, even at 0.
  const byVp = new Map<string, { parts: Record<VpSource, VpPart>; people: Set<string>; reachedAt: string | null }>();
  const row = (vp: string) => {
    if (!byVp.has(vp)) byVp.set(vp, { parts: emptyParts(), people: new Set(), reachedAt: null });
    return byVp.get(vp)!;
  };
  for (const p of people) if (p.roleLevel === 'vp') row(p.email);

  const unmappedPeople = new Set<string>();
  let unmappedPoints = 0;
  for (const e of events) {
    const vp = await resolve(e.person);
    if (!vp) {
      unmappedPoints += e.points;
      unmappedPeople.add(e.person);
      continue;
    }
    const r = row(vp);
    r.parts[e.source] = { count: r.parts[e.source].count + 1, points: r.parts[e.source].points + e.points };
    r.people.add(e.person);
    if (!r.reachedAt || e.at > r.reachedAt) r.reachedAt = e.at;
  }
  for (const [vp, b] of baseline) {
    const r = row(vp);
    r.parts.baseline = { count: b.solutions.length, points: b.points };
    const at = flags.boothBaselineAt ?? null;
    if (at && (!r.reachedAt || at > r.reachedAt)) r.reachedAt = at;
  }

  for (const [vp, a] of adjust) {
    const r = row(vp);
    if (!r.reachedAt || a.at > r.reachedAt) r.reachedAt = a.at;
  }

  const rows = [...byVp.entries()].map(([vpEmail, r]) => {
    const adjustment = adjust.get(vpEmail)?.points ?? 0;
    const total = r.parts.scans.points + r.parts.solutions.points + r.parts.baseline.points + adjustment;
    const earned = r.parts.scans.points + r.parts.solutions.points;
    return {
      vpEmail,
      name: index.get(vpEmail)?.name ?? vpEmail,
      total,
      parts: r.parts,
      adjustment,
      contributors: r.people.size,
      perContributor: r.people.size ? Math.round((10 * earned) / r.people.size) / 10 : 0,
      reachedAt: total ? r.reachedAt : null,
    };
  });
  const ranked = rankWithTimeTiebreak(rows, (r) => r.total, (r) => r.reachedAt ?? '', 'higher_is_better', (r) => r.name);
  return {
    rows: ranked.map(({ item, rank }) => ({ ...item, rank })),
    unmapped: { points: unmappedPoints, people: unmappedPeople.size },
    updatedAt: new Date().toISOString(),
  };
}

// ponytail: per-instance 15s memo; boards are read by everyone at once, so one compute serves them all.
const TTL_MS = 15_000;
let cached: { at: number; board: Promise<VpBoard> } | null = null;
/** Admin → Scores: the next read recomputes (this instance; others within TTL_MS). */
export function clearVpBoardCache(): void {
  cached = null;
}
export function vpBoard(): Promise<VpBoard> {
  if (!cached || Date.now() - cached.at > TTL_MS) {
    const board = computeVpBoard();
    cached = { at: Date.now(), board };
    board.catch(() => (cached = null));
  }
  return cached.board;
}
