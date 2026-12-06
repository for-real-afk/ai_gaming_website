import 'server-only';
// Allowlist storage. Mock mode: memory, seeded with the dev allowlist. Supabase: public.people (service role).
import { serviceClient } from '@/lib/breaker/store-supabase';
import { IS_SUPABASE, adminEmails } from '@/lib/breaker/team';
import { devPeople } from './dev';
import { normEmail, type Person } from './model';

export interface PeopleStore {
  list(): Promise<Person[]>;
  get(email: string): Promise<Person | null>;
  /** Insert or update by email. */
  upsertMany(people: readonly Person[]): Promise<{ added: number; updated: number }>;
  /** false when the email is already on the list. */
  add(person: Person): Promise<boolean>;
  /** §10 merge (mock). Supabase merges in SQL (admin_merge_player). */
  remove(email: string): Promise<void>;
  /** Admin → People: account flags (never touched by an import). */
  setFlags(email: string, flags: { disabled?: boolean; testAccount?: boolean }): Promise<void>;
}


/* ---------- memory ---------- */

const g = globalThis as unknown as { __people?: Map<string, Person> };
const mem: Map<string, Person> = (g.__people ??= new Map(devPeople(adminEmails()).map((p) => [p.email, p])));

const memoryStore: PeopleStore = {
  async list() {
    return [...mem.values()];
  },
  async get(email) {
    return mem.get(normEmail(email)) ?? null;
  },
  async upsertMany(people) {
    let added = 0;
    for (const p of people) {
      if (!mem.has(p.email)) added++;
      mem.set(p.email, p);
    }
    return { added, updated: people.length - added };
  },
  async add(person) {
    if (mem.has(person.email)) return false;
    mem.set(person.email, person);
    return true;
  },
  async remove(email) {
    mem.delete(normEmail(email));
  },
  async setFlags(email, flags) {
    const p = mem.get(normEmail(email));
    if (p) mem.set(p.email, { ...p, ...flags });
  },
};

/* ---------- supabase ---------- */

interface Row {
  email: string;
  name: string;
  employee_id: string | null;
  designation: string | null;
  role_level: Person['roleLevel'];
  role_inferred: boolean;
  manager_email: string | null;
  director_email: string | null;
  vp_email: string | null;
  vp_name: string | null;
  company: string | null;
  department: string | null;
  source: Person['source'];
  test_account?: boolean;
  disabled?: boolean;
}
const COLS = 'email, name, employee_id, designation, role_level, role_inferred, manager_email, director_email, vp_email, vp_name, company, department, source, test_account, disabled';
const toRow = (p: Person): Row & { updated_at: string } => ({
  email: p.email,
  name: p.name,
  employee_id: p.employeeId,
  designation: p.designation,
  role_level: p.roleLevel,
  role_inferred: p.roleInferred,
  manager_email: p.managerEmail,
  director_email: p.directorEmail,
  vp_email: p.vpEmail,
  vp_name: p.vpName,
  company: p.company,
  department: p.department,
  source: p.source,
  updated_at: new Date().toISOString(),
});
const fromRow = (r: Row): Person => ({
  email: r.email,
  name: r.name,
  employeeId: r.employee_id,
  designation: r.designation,
  roleLevel: r.role_level,
  roleInferred: r.role_inferred,
  managerEmail: r.manager_email,
  directorEmail: r.director_email,
  vpEmail: r.vp_email,
  vpName: r.vp_name,
  company: r.company,
  department: r.department,
  source: r.source,
  testAccount: !!r.test_account,
  disabled: !!r.disabled,
});
const check = (what: string, error: { message: string } | null) => {
  if (error) throw new Error(`people ${what}: ${error.message}`);
};
/** PostgREST returns at most this many rows per request. */
const PAGE = 1000;
const UPSERT_CHUNK = 500;

const supabaseStore: PeopleStore = {
  async list() {
    const out: Person[] = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await serviceClient().from('people').select(COLS).order('email').range(from, from + PAGE - 1);
      check('list', error);
      out.push(...((data ?? []) as Row[]).map(fromRow));
      if ((data ?? []).length < PAGE) return out;
    }
  },
  async get(email) {
    const { data, error } = await serviceClient().from('people').select(COLS).eq('email', normEmail(email)).maybeSingle();
    check('get', error);
    return data ? fromRow(data as Row) : null;
  },
  async upsertMany(people) {
    const existing = new Set<string>();
    for (let i = 0; i < people.length; i += UPSERT_CHUNK) {
      const emails = people.slice(i, i + UPSERT_CHUNK).map((p) => p.email);
      const { data, error } = await serviceClient().from('people').select('email').in('email', emails);
      check('lookup', error);
      for (const r of (data ?? []) as { email: string }[]) existing.add(r.email);
    }
    for (let i = 0; i < people.length; i += UPSERT_CHUNK) {
      const { error } = await serviceClient().from('people').upsert(people.slice(i, i + UPSERT_CHUNK).map(toRow), { onConflict: 'email' });
      check('upsert', error);
    }
    return { added: people.length - existing.size, updated: existing.size };
  },
  async add(person) {
    const { error } = await serviceClient().from('people').insert(toRow(person));
    if (error?.code === '23505') return false;
    check('add', error);
    return true;
  },
  async remove(email) {
    const { error } = await serviceClient().from('people').delete().eq('email', normEmail(email));
    check('remove', error);
  },
  async setFlags(email, flags) {
    const row: Record<string, boolean | string> = { updated_at: new Date().toISOString() };
    if (flags.disabled !== undefined) row.disabled = flags.disabled;
    if (flags.testAccount !== undefined) row.test_account = flags.testAccount;
    const { error } = await serviceClient().from('people').update(row).eq('email', normEmail(email));
    check('flags', error);
  },
};

export const peopleStore = (): PeopleStore => (IS_SUPABASE ? supabaseStore : memoryStore);
