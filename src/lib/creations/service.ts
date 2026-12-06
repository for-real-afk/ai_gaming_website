import 'server-only';
// Solution Creation (§7): signed-in people log something they built with AI this week. Points go to their VP
// (resolved from public.people when the VP board is read, so unmapped people's points attach once mapped).
import { randomUUID } from 'node:crypto';
import { BreakerError } from '@/lib/breaker/service';
import { IS_SUPABASE, type Player } from '@/lib/breaker/team';
import { toCsv } from '@/lib/csv';
import { istNow } from '@/lib/event';
import { isDryRun } from '@/lib/gameWindow';
import { DEV_OWNER_EMAIL } from '@/lib/people/dev';
import { peopleStore } from '@/lib/people/store';
import { fromIndex, indexPeople, resolveVp } from '@/lib/people/vp';
import { SOLUTION_TOOL_LABEL, SOLUTION_TOOLS, VP_POINTS, type SolutionTool } from '@/lib/points';
import { creationStore, type Creation } from './store';

export const CREATION_DESCRIPTION_MAX = 280;
export const CREATIONS_PER_DAY = 5;
const FIELD_MAX = 80;
const LINK_MAX = 500;
const REASON_MAX = 200;

/** VP points a logged solution is worth right now (0 once rejected). */
export const creationPoints = (c: Pick<Creation, 'status' | 'tool'>): number => (c.status === 'active' ? VP_POINTS.solution[c.tool] : 0);

const signedIn = (p: Player | null): Player => {
  if (!p) throw new BreakerError(401, 'auth', 'Sign in first.');
  return p;
};
// Mock mode has no signed-in email: the demo user stands in as the organiser on the dev people list.
const emailOf = (p: Player): string => p.email ?? (IS_SUPABASE ? '' : DEV_OWNER_EMAIL);
const organiser = (p: Player | null): void => {
  if (!signedIn(p).isAdmin) throw new BreakerError(403, 'admin', 'Organisers only.');
};
const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');

export interface MyCreation {
  id: string;
  description: string;
  tool: SolutionTool;
  link: string;
  status: Creation['status'];
  rejectReason: string;
  points: number;
  createdAt: string;
}
export interface CreationsPage {
  prefill: { name: string; team: string; manager: string };
  mine: MyCreation[];
}

const mineView = (c: Creation): MyCreation => ({
  id: c.id,
  description: c.description,
  tool: c.tool,
  link: c.link,
  status: c.status,
  rejectReason: c.rejectReason,
  points: creationPoints(c),
  createdAt: c.createdAt,
});

export async function myCreations(player: Player | null): Promise<CreationsPage> {
  const p = signedIn(player);
  const email = emailOf(p);
  const people = peopleStore();
  const me = await people.get(email);
  const manager = me?.managerEmail ? await people.get(me.managerEmail) : null;
  const mine = await creationStore().list(email);
  return {
    prefill: { name: me?.name ?? p.displayName, team: me?.department ?? '', manager: manager?.name ?? me?.managerEmail ?? '' },
    mine: mine.map(mineView).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
  };
}

export interface CreationInput {
  name: string;
  team: string;
  manager: string;
  description: string;
  tool: SolutionTool;
  link: string;
  key: string;
}

function validLink(link: string): string {
  const l = link.trim();
  if (!l) return '';
  try {
    const u = new URL(l);
    if ((u.protocol === 'https:' || u.protocol === 'http:') && l.length <= LINK_MAX) return l;
  } catch {
    /* falls through */
  }
  throw new BreakerError(400, 'bad_link', 'The link must be a full web address starting with https://');
}

export async function submitCreation(player: Player | null, input: CreationInput, now = new Date()): Promise<MyCreation> {
  const p = signedIn(player);
  const email = emailOf(p);
  if (!email) throw new BreakerError(401, 'auth', 'Sign in first.');
  const description = input.description.trim().replace(/\s+/g, ' ');
  if (!description) throw new BreakerError(400, 'bad_description', 'Describe what you built in one or two lines.');
  if (description.length > CREATION_DESCRIPTION_MAX) throw new BreakerError(400, 'bad_description', `Keep the description under ${CREATION_DESCRIPTION_MAX} characters.`);
  if (!SOLUTION_TOOLS.includes(input.tool)) throw new BreakerError(400, 'bad_tool', 'Pick the tool you built it with.');
  const link = validLink(input.link);

  const store = creationStore();
  const mine = await store.list(email);
  const retried = mine.find((c) => c.createdKey === input.key);
  if (retried) return mineView(retried); // same submit sent twice: same answer, one row
  if (mine.some((c) => c.status === 'active' && norm(c.description) === norm(description)))
    throw new BreakerError(409, 'duplicate', 'You already logged this solution.');
  const today = istNow(now).date;
  if (mine.filter((c) => istNow(new Date(c.createdAt)).date === today).length >= CREATIONS_PER_DAY)
    throw new BreakerError(429, 'daily_limit', `That’s ${CREATIONS_PER_DAY} solutions today, the daily limit. Log more tomorrow.`);

  const c: Creation = {
    id: randomUUID(),
    submitterEmail: email,
    submitterName: input.name.trim().slice(0, FIELD_MAX) || p.displayName,
    team: input.team.trim().slice(0, FIELD_MAX),
    manager: input.manager.trim().slice(0, FIELD_MAX),
    description,
    tool: input.tool,
    link,
    status: 'active',
    rejectReason: '',
    createdKey: input.key,
    isTest: (await isDryRun()) || !!p.testMode, // test mode: off the VP board
    createdAt: now.toISOString(),
  };
  if (!(await store.insert(c))) {
    const again = (await store.list(email)).find((x) => x.createdKey === input.key);
    if (again) return mineView(again);
  }
  return mineView(c);
}

/* ---------- organisers: Solutions log ---------- */

export interface CreationFilter {
  vp?: string;
  tool?: string;
  from?: string; // YYYY-MM-DD (IST), inclusive
  to?: string;
}
export interface AdminCreation extends Creation {
  vpEmail: string | null;
  vpName: string;
  points: number;
  day: string;
}

export async function adminCreations(p: Player | null, f: CreationFilter = {}): Promise<{ rows: AdminCreation[]; vps: { email: string; name: string }[] }> {
  organiser(p);
  const [all, people] = await Promise.all([creationStore().list(), peopleStore().list()]);
  const lookup = fromIndex(indexPeople(people));
  const rows = await Promise.all(
    all.map(async (c) => {
      const vp = await resolveVp(c.submitterEmail, lookup);
      return { ...c, vpEmail: vp.vpEmail, vpName: vp.vpEmail ? vp.vp.name : 'Unmapped', points: creationPoints(c), day: istNow(new Date(c.createdAt)).date };
    }),
  );
  const vps = [...new Map(rows.filter((r) => r.vpEmail).map((r) => [r.vpEmail as string, r.vpName])).entries()].map(([email, name]) => ({ email, name })).sort((a, b) => a.name.localeCompare(b.name));
  const keep = rows.filter(
    (r) =>
      (!f.vp || (f.vp === 'unmapped' ? !r.vpEmail : r.vpEmail === f.vp)) &&
      (!f.tool || r.tool === f.tool) &&
      (!f.from || r.day >= f.from) &&
      (!f.to || r.day <= f.to),
  );
  return { rows: keep.sort((a, b) => b.createdAt.localeCompare(a.createdAt)), vps };
}

async function existing(id: string): Promise<Creation> {
  const c = await creationStore().get(id);
  if (!c) throw new BreakerError(404, 'missing', 'That solution no longer exists.');
  return c;
}

/** Reject with a reason: the solution stays in the log but earns 0. */
export async function rejectCreation(p: Player | null, id: string, reason: string): Promise<void> {
  organiser(p);
  const why = reason.trim().slice(0, REASON_MAX);
  if (!why) throw new BreakerError(400, 'reason', 'Give a reason for rejecting it.');
  await existing(id);
  await creationStore().update(id, { status: 'rejected', rejectReason: why });
}

export async function restoreCreation(p: Player | null, id: string): Promise<void> {
  organiser(p);
  await existing(id);
  await creationStore().update(id, { status: 'active', rejectReason: '' });
}

/** Change the tool; points follow automatically (they are computed from the tool on read). */
export async function setCreationTool(p: Player | null, id: string, tool: SolutionTool): Promise<void> {
  organiser(p);
  if (!SOLUTION_TOOLS.includes(tool)) throw new BreakerError(400, 'bad_tool', 'Unknown tool.');
  await existing(id);
  await creationStore().update(id, { tool });
}

export const creationsCsv = (rows: readonly AdminCreation[]): string =>
  toCsv([
    ['id', 'logged_at', 'name', 'email', 'team', 'manager', 'vp', 'tool', 'points', 'status', 'reject_reason', 'description', 'link', 'test'],
    ...rows.map((r) => [r.id, r.createdAt, r.submitterName, r.submitterEmail, r.team, r.manager, r.vpName, SOLUTION_TOOL_LABEL[r.tool], r.points, r.status, r.rejectReason, r.description, r.link, r.isTest]),
  ]);
