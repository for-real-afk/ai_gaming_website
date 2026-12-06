import 'server-only';
// Solution Creation log (§7) storage. Mock: memory with a few demo rows. Supabase: 0018 solution_creations.
import { serviceClient } from '@/lib/breaker/store-supabase';
import { IS_SUPABASE } from '@/lib/breaker/team';
import { devPeople } from '@/lib/people/dev';
import type { SolutionTool } from '@/lib/points';

export interface Creation {
  id: string;
  submitterEmail: string;
  submitterName: string;
  team: string;
  manager: string;
  description: string;
  tool: SolutionTool;
  link: string;
  status: 'active' | 'rejected';
  rejectReason: string;
  createdKey: string;
  isTest: boolean;
  createdAt: string;
}

export interface CreationStore {
  list(submitterEmail?: string): Promise<Creation[]>;
  get(id: string): Promise<Creation | null>;
  /** false when this submitter already used this idempotency key (unique). */
  insert(c: Creation): Promise<boolean>;
  update(id: string, patch: Partial<Pick<Creation, 'tool' | 'status' | 'rejectReason'>>): Promise<void>;
}

/* ---------- memory (mock) ---------- */

function demo(): Creation[] {
  const tools: SolutionTool[] = ['mia', 'apps_script', 'claude'];
  const what = ['Auto-drafts the weekly pacing note.', 'Sheet that flags missing UTM tags.', 'Summarises client calls into action items.', 'Bulk-renames creatives to the naming convention.'];
  const t0 = Date.parse('2026-12-08T06:00:00Z');
  return devPeople()
    .filter((_, i) => i % 3 === 0)
    .slice(0, 8)
    .map((p, i) => ({
      id: `demo-${i}`,
      submitterEmail: p.email,
      submitterName: p.name,
      team: p.department ?? '',
      manager: p.managerEmail ?? '',
      description: what[i % what.length],
      tool: tools[i % tools.length],
      link: '',
      status: 'active',
      rejectReason: '',
      createdKey: `demo-${i}`,
      isTest: false,
      createdAt: new Date(t0 + i * 97 * 60_000).toISOString(),
    }));
}

const g = globalThis as unknown as { __creations?: Map<string, Creation> };
const mem = (g.__creations ??= new Map(demo().map((c) => [c.id, c])));

const memoryStore: CreationStore = {
  async list(email) {
    return [...mem.values()].filter((c) => !email || c.submitterEmail === email);
  },
  async get(id) {
    return mem.get(id) ?? null;
  },
  async insert(c) {
    if ([...mem.values()].some((x) => x.submitterEmail === c.submitterEmail && x.createdKey === c.createdKey)) return false;
    mem.set(c.id, c);
    return true;
  },
  async update(id, patch) {
    const cur = mem.get(id);
    if (cur) mem.set(id, { ...cur, ...patch });
  },
};

/* ---------- supabase ---------- */

interface Row {
  id: string;
  submitter_email: string;
  submitter_name: string;
  team: string;
  manager: string;
  description: string;
  tool: SolutionTool;
  link: string;
  status: 'active' | 'rejected';
  reject_reason: string;
  created_key: string;
  is_test: boolean;
  created_at: string;
}
const COLS = 'id, submitter_email, submitter_name, team, manager, description, tool, link, status, reject_reason, created_key, is_test, created_at';
const from = (r: Row): Creation => ({
  id: r.id,
  submitterEmail: r.submitter_email,
  submitterName: r.submitter_name,
  team: r.team,
  manager: r.manager,
  description: r.description,
  tool: r.tool,
  link: r.link,
  status: r.status,
  rejectReason: r.reject_reason,
  createdKey: r.created_key,
  isTest: r.is_test,
  createdAt: r.created_at,
});
const check = (what: string, error: { message: string } | null) => {
  if (error) throw new Error(`creations ${what}: ${error.message}`);
};
const PAGE = 1000;

const supabaseStore: CreationStore = {
  async list(email) {
    const out: Creation[] = [];
    for (let at = 0; ; at += PAGE) {
      let q = serviceClient().from('solution_creations').select(COLS).order('created_at').range(at, at + PAGE - 1);
      if (email) q = q.eq('submitter_email', email);
      const { data, error } = await q;
      check('list', error);
      out.push(...((data ?? []) as Row[]).map(from));
      if ((data ?? []).length < PAGE) return out;
    }
  },
  async get(id) {
    const { data, error } = await serviceClient().from('solution_creations').select(COLS).eq('id', id).maybeSingle();
    check('get', error);
    return data ? from(data as Row) : null;
  },
  async insert(c) {
    const { error } = await serviceClient().from('solution_creations').insert({
      id: c.id,
      submitter_email: c.submitterEmail,
      submitter_name: c.submitterName,
      team: c.team,
      manager: c.manager,
      description: c.description,
      tool: c.tool,
      link: c.link,
      status: c.status,
      reject_reason: c.rejectReason,
      created_key: c.createdKey,
      is_test: c.isTest,
      created_at: c.createdAt,
    });
    if (error?.code === '23505') return false;
    check('insert', error);
    return true;
  },
  async update(id, patch) {
    const row: Record<string, string> = { updated_at: new Date().toISOString() };
    if (patch.tool) row.tool = patch.tool;
    if (patch.status) row.status = patch.status;
    if (patch.rejectReason !== undefined) row.reject_reason = patch.rejectReason;
    const { error } = await serviceClient().from('solution_creations').update(row).eq('id', id);
    check('update', error);
  },
};

export const creationStore = (): CreationStore => (IS_SUPABASE ? supabaseStore : memoryStore);
