import 'server-only';
// Admin → People (§3): search the people list with company, role, VP, registration and last sign-in; change a
// person's company, role or VP; disable / enable an account; mark a test account; remove someone who never
// registered. Every write needs a reason and is audited with before/after. Only the fields of UserRow leave the
// server: never password hashes or tokens. Password resets stay in lib/people/auth.ts (temporary password shown once).
import { audit } from '@/lib/audit';
import { BreakerError } from '@/lib/breaker/service';
import { serviceClient } from '@/lib/breaker/store-supabase';
import { IS_SUPABASE, type Player } from '@/lib/breaker/team';
import { ROLE_LEVELS, normEmail, type Person, type RoleLevel } from '@/lib/people/model';
import { peopleStore } from '@/lib/people/store';
import { setFlags } from '@/lib/flags';
import { needReason, registeredEmails } from './tools';

export interface UserRow {
  email: string;
  name: string;
  company: string | null;
  roleLevel: RoleLevel | null;
  vpEmail: string | null;
  vpName: string | null;
  registered: boolean;
  /** ISO, from Supabase Auth; null = never signed in (or mock mode). */
  lastSignIn: string | null;
  disabled: boolean;
  testAccount: boolean;
}
export interface PersonEdit {
  company: string | null;
  roleLevel: RoleLevel | null;
  vpEmail: string | null;
}
export type PersonFlag = 'disabled' | 'testAccount';

const USERS_MAX = 100;
/** Far future: Supabase Auth refuses sign-in and token refresh while banned. */
const BAN = '876000h';
const AUTH_TTL_MS = 60_000;

function organiser(p: Player | null): Player {
  if (!p) throw new BreakerError(401, 'auth', 'Sign in first.');
  if (!p.isAdmin) throw new BreakerError(403, 'admin', 'Organisers only.');
  return p;
}
const actorOf = (p: Player) => p.email ?? p.playerKey;

// ponytail: one paged read of Auth users per minute; fine for a few thousand people. Query per page if it grows.
let signIns: { at: number; map: Promise<Map<string, string | null>> } | null = null;
async function readSignIns(): Promise<Map<string, string | null>> {
  const out = new Map<string, string | null>();
  for (let page = 1; ; page++) {
    const { data, error } = await serviceClient().auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw new Error(`auth users: ${error.message}`);
    for (const u of data.users) if (u.email) out.set(u.email.toLowerCase(), u.last_sign_in_at ?? null);
    if (data.users.length < 1000) return out;
  }
}
function lastSignIns(): Promise<Map<string, string | null>> {
  if (!IS_SUPABASE) return Promise.resolve(new Map());
  if (!signIns || Date.now() - signIns.at > AUTH_TTL_MS) {
    const map = readSignIns();
    signIns = { at: Date.now(), map };
    map.catch(() => (signIns = null));
  }
  return signIns.map;
}

const toRow = (x: Person, reg: ReadonlySet<string>, signIn: ReadonlyMap<string, string | null>): UserRow => ({
  email: x.email,
  name: x.name,
  company: x.company,
  roleLevel: x.roleLevel,
  vpEmail: x.vpEmail,
  vpName: x.vpName,
  registered: reg.has(x.email),
  lastSignIn: signIn.get(x.email) ?? null,
  disabled: !!x.disabled,
  testAccount: !!x.testAccount,
});

export async function searchUsers(p: Player | null, q: string): Promise<{ rows: UserRow[]; total: number }> {
  organiser(p);
  const needle = q.trim().toLowerCase();
  const [people, registered, signIn] = await Promise.all([peopleStore().list(), registeredEmails(), lastSignIns()]);
  const reg = new Set(registered);
  const hits = people.filter((x) => !needle || x.email.includes(needle) || x.name.toLowerCase().includes(needle) || (x.employeeId ?? '').toLowerCase() === needle);
  return { rows: hits.slice(0, USERS_MAX).map((x) => toRow(x, reg, signIn)), total: hits.length };
}

async function personOr404(emailRaw: string): Promise<Person> {
  const person = await peopleStore().get(normEmail(emailRaw));
  if (!person) throw new BreakerError(404, 'unknown', 'That person is not on the people list.');
  return person;
}

/** Company (free text), role level, VP (a VP on the people list, or none). */
export async function updatePerson(p: Player | null, emailRaw: string, edit: PersonEdit, reasonRaw: string): Promise<void> {
  const me = organiser(p);
  const reason = needReason(reasonRaw);
  const person = await personOr404(emailRaw);
  if (edit.roleLevel !== null && !ROLE_LEVELS.includes(edit.roleLevel)) throw new BreakerError(400, 'role', 'Unknown role level.');
  const company = edit.company?.trim().slice(0, 120) || null;
  const vpEmail = edit.vpEmail ? normEmail(edit.vpEmail) : null;
  let vpName: string | null = null;
  if (vpEmail) {
    if (vpEmail === person.email) throw new BreakerError(400, 'self', 'A person can’t be their own VP.');
    const vp = await peopleStore().get(vpEmail);
    if (!vp || vp.roleLevel !== 'vp') throw new BreakerError(400, 'not_vp', `${vpEmail} is not a VP on the people list.`);
    vpName = vp.name;
  }
  await peopleStore().upsertMany([{ ...person, company, roleLevel: edit.roleLevel, roleInferred: false, vpEmail, vpName }]);
  await audit(actorOf(me), 'people.update', person.email, {
    reason,
    before: { company: person.company, roleLevel: person.roleLevel, vpEmail: person.vpEmail },
    after: { company, roleLevel: edit.roleLevel, vpEmail },
  });
}

/** Supabase Auth user id for a registered email (profiles.user_id), or null. */
async function authUserId(email: string): Promise<string | null> {
  const { data, error } = await serviceClient().from('profiles').select('user_id').eq('email', email).maybeSingle();
  if (error) throw new Error(`profiles: ${error.message}`);
  return (data as { user_id: string | null } | null)?.user_id ?? null;
}

/** Disable / enable sign-in (people.disabled + an Auth ban), or mark / unmark a test account (hidden from boards). */
export async function setPersonFlag(p: Player | null, emailRaw: string, flag: PersonFlag, on: boolean, reasonRaw: string): Promise<void> {
  const me = organiser(p);
  const reason = needReason(reasonRaw);
  const person = await personOr404(emailRaw);
  if (flag === 'disabled' && on && me.email === person.email) throw new BreakerError(400, 'self', 'You can’t disable your own account.');
  await peopleStore().setFlags(person.email, { [flag]: on });
  // Mirror every disabled email into app_settings.flags (rebuilt from people, so it self-heals): middleware and
  // currentPlayer refuse them within the 5 s flags cache.
  if (flag === 'disabled') await setFlags({ disabled: (await peopleStore().list()).filter((x) => x.disabled).map((x) => x.email) });
  if (flag === 'disabled' && IS_SUPABASE) {
    const id = await authUserId(person.email);
    if (id) {
      const { error } = await serviceClient().auth.admin.updateUserById(id, { ban_duration: on ? BAN : 'none' });
      if (error) throw new Error(`ban: ${error.message}`);
    }
  }
  const action = flag === 'disabled' ? (on ? 'user.disable' : 'user.enable') : on ? 'user.test_account' : 'user.real_account';
  await audit(actorOf(me), action, person.email, { reason, before: !!person[flag], after: on });
}

/** Off the people list. Only for people who never registered: a registered account is disabled instead (keeps history). */
export async function removePerson(p: Player | null, emailRaw: string, reasonRaw: string): Promise<void> {
  const me = organiser(p);
  const reason = needReason(reasonRaw);
  const person = await personOr404(emailRaw);
  if ((await registeredEmails()).includes(person.email)) throw new BreakerError(409, 'registered', `${person.email} has registered. Disable the account instead; their history stays.`);
  await peopleStore().remove(person.email);
  await audit(actorOf(me), 'people.remove', person.email, { reason, name: person.name, company: person.company });
}
