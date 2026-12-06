import 'server-only';
// Solutions + booth scans storage. Mock: memory, seeded with demo booths and a few demo scans. Supabase: 0017 tables.
import { serviceClient } from '@/lib/breaker/store-supabase';
import { IS_SUPABASE } from '@/lib/breaker/team';
import { devPeople } from '@/lib/people/dev';
import { newQrToken, type Scan, type ScanChoice, type Solution } from './model';

export interface ScanStore {
  listSolutions(): Promise<Solution[]>;
  getSolution(id: string): Promise<Solution | null>;
  /** Insert or update by id. */
  saveSolution(s: Solution): Promise<void>;
  listScans(solutionId?: string): Promise<Scan[]>;
  getScan(solutionId: string, email: string): Promise<Scan | null>;
  /** false when this person already scanned this solution (unique). */
  insertScan(s: Scan): Promise<boolean>;
  updateScan(solutionId: string, email: string, patch: { choice: ScanChoice; comment: string; updatedAt: string }): Promise<void>;
}

/* ---------- memory (mock) ---------- */

function demo(): { solutions: Solution[]; scans: Scan[] } {
  const people = devPeople();
  const vps = people.filter((p) => p.roleLevel === 'vp');
  const names: [string, string, string][] = [
    ['MIA Briefs', 'Turns a client email into a campaign brief in seconds.', 'Ad Ops'],
    ['Pacing Pal', 'Flags under-delivering line items every morning.', 'Ad Ops'],
    ['Report Robot', 'Builds the weekly client report from the warehouse.', 'Analytics'],
    ['QA Sweeper', 'Checks tags and creatives before launch.', 'Quality'],
    ['Inbox Triage', 'Sorts the shared inbox and drafts first replies.', 'Client Services'],
    ['Deck Doctor', 'Tidies a slide deck to the brand template.', 'Marketing'],
  ];
  const solutions = names.map(([name, description, team], i) => ({
    id: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    name,
    description,
    team,
    ownerVpEmail: vps[i % vps.length]?.email ?? null,
    boothDay: 2 + (i % 3),
    active: true,
    qrToken: newQrToken(),
    preEvent: i < 4,
  }));
  const scanners = people.filter((p) => p.roleLevel === 'manager' || p.roleLevel === 'lead' || p.roleLevel === 'director');
  const choices: ScanChoice[] = ['adopt', 'adopt', 'adopt_changes', 'no'];
  const t0 = Date.parse('2026-12-08T13:00:00Z');
  const scans: Scan[] = scanners.flatMap((p, i) =>
    solutions.slice(0, 1 + (i % 3)).map((s, j) => {
      const at = new Date(t0 + (i * 7 + j * 3) * 60_000).toISOString();
      return { solutionId: s.id, scannerEmail: p.email, choice: choices[(i + j) % choices.length], comment: j === 0 && i % 4 === 0 ? 'Would save my team an hour a day.' : '', vpEmailAtScan: p.vpEmail, createdAt: at, updatedAt: at, isTest: false, createdKey: `demo-${i}-${j}` };
    }),
  );
  return { solutions, scans };
}

const g = globalThis as unknown as { __scans?: { solutions: Map<string, Solution>; scans: Map<string, Scan> } };
const mem = (g.__scans ??= (() => {
  const d = demo();
  return { solutions: new Map(d.solutions.map((s) => [s.id, s])), scans: new Map(d.scans.map((s) => [`${s.solutionId}|${s.scannerEmail}`, s])) };
})());

const memoryStore: ScanStore = {
  async listSolutions() {
    return [...mem.solutions.values()];
  },
  async getSolution(id) {
    return mem.solutions.get(id) ?? null;
  },
  async saveSolution(s) {
    mem.solutions.set(s.id, s);
  },
  async listScans(solutionId) {
    return [...mem.scans.values()].filter((s) => !solutionId || s.solutionId === solutionId);
  },
  async getScan(solutionId, email) {
    return mem.scans.get(`${solutionId}|${email}`) ?? null;
  },
  async insertScan(s) {
    const key = `${s.solutionId}|${s.scannerEmail}`;
    if (mem.scans.has(key)) return false;
    mem.scans.set(key, s);
    return true;
  },
  async updateScan(solutionId, email, patch) {
    const key = `${solutionId}|${email}`;
    const cur = mem.scans.get(key);
    if (cur) mem.scans.set(key, { ...cur, ...patch });
  },
};

/* ---------- supabase ---------- */

interface SolutionRow {
  id: string;
  name: string;
  description: string;
  team: string;
  owner_vp_email: string | null;
  booth_day: number | null;
  active: boolean;
  qr_token: string;
  pre_event: boolean;
}
interface ScanRow {
  solution_id: string;
  scanner_email: string;
  choice: ScanChoice;
  comment: string;
  vp_email_at_scan: string | null;
  created_key: string;
  is_test: boolean;
  created_at: string;
  updated_at: string;
}
const SOLUTION_COLS = 'id, name, description, team, owner_vp_email, booth_day, active, qr_token, pre_event';
const SCAN_COLS = 'solution_id, scanner_email, choice, comment, vp_email_at_scan, created_key, is_test, created_at, updated_at';
const fromSolution = (r: SolutionRow): Solution => ({ id: r.id, name: r.name, description: r.description, team: r.team, ownerVpEmail: r.owner_vp_email, boothDay: r.booth_day, active: r.active, qrToken: r.qr_token, preEvent: r.pre_event });
const fromScan = (r: ScanRow): Scan => ({ solutionId: r.solution_id, scannerEmail: r.scanner_email, choice: r.choice, comment: r.comment, vpEmailAtScan: r.vp_email_at_scan, createdKey: r.created_key, isTest: r.is_test, createdAt: r.created_at, updatedAt: r.updated_at });
const check = (what: string, error: { message: string } | null) => {
  if (error) throw new Error(`scans ${what}: ${error.message}`);
};
const PAGE = 1000;

const supabaseStore: ScanStore = {
  async listSolutions() {
    const { data, error } = await serviceClient().from('solutions').select(SOLUTION_COLS).order('name');
    check('solutions', error);
    return ((data ?? []) as SolutionRow[]).map(fromSolution);
  },
  async getSolution(id) {
    const { data, error } = await serviceClient().from('solutions').select(SOLUTION_COLS).eq('id', id).maybeSingle();
    check('solution', error);
    return data ? fromSolution(data as SolutionRow) : null;
  },
  async saveSolution(s) {
    const { error } = await serviceClient()
      .from('solutions')
      .upsert(
        { id: s.id, name: s.name, description: s.description, team: s.team, owner_vp_email: s.ownerVpEmail, booth_day: s.boothDay, active: s.active, qr_token: s.qrToken, pre_event: s.preEvent, updated_at: new Date().toISOString() },
        { onConflict: 'id' },
      );
    check('save solution', error);
  },
  async listScans(solutionId) {
    const out: Scan[] = [];
    for (let from = 0; ; from += PAGE) {
      let q = serviceClient().from('booth_scans').select(SCAN_COLS).order('created_at').range(from, from + PAGE - 1);
      if (solutionId) q = q.eq('solution_id', solutionId);
      const { data, error } = await q;
      check('scans', error);
      out.push(...((data ?? []) as ScanRow[]).map(fromScan));
      if ((data ?? []).length < PAGE) return out;
    }
  },
  async getScan(solutionId, email) {
    const { data, error } = await serviceClient().from('booth_scans').select(SCAN_COLS).eq('solution_id', solutionId).eq('scanner_email', email).maybeSingle();
    check('scan', error);
    return data ? fromScan(data as ScanRow) : null;
  },
  async insertScan(s) {
    const { error } = await serviceClient().from('booth_scans').insert({
      solution_id: s.solutionId,
      scanner_email: s.scannerEmail,
      choice: s.choice,
      comment: s.comment,
      vp_email_at_scan: s.vpEmailAtScan,
      created_key: s.createdKey,
      is_test: s.isTest,
      created_at: s.createdAt,
      updated_at: s.updatedAt,
    });
    if (error?.code === '23505') return false;
    check('insert scan', error);
    return true;
  },
  async updateScan(solutionId, email, patch) {
    const { error } = await serviceClient()
      .from('booth_scans')
      .update({ choice: patch.choice, comment: patch.comment, updated_at: patch.updatedAt })
      .eq('solution_id', solutionId)
      .eq('scanner_email', email);
    check('update scan', error);
  },
};

export const scanStore = (): ScanStore => (IS_SUPABASE ? supabaseStore : memoryStore);
