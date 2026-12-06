// Who is a person's VP, always resolved from the HRMS allowlist (public.people), never typed in.
// Resolved when boards are read, not when points are earned: someone unmapped today keeps their points, and they
// attach to the VP as soon as the mapping is fixed.
import { normEmail, type Person } from './model';

export type PeopleIndex = ReadonlyMap<string, Person>;

export const indexPeople = (people: readonly Person[]): PeopleIndex => new Map(people.map((p) => [p.email, p]));

/** Longest manager chain we follow before calling it broken (guards against cycles). */
const MAX_HOPS = 12;

export type VpResolution = { vpEmail: string; vp: Person } | { vpEmail: null; reason: 'not_on_list' | 'no_vp' | 'broken_chain' };

/** Looks a person up by (normalised) email: an in-memory index for boards, or the store for one-off checks. */
export type PersonLookup = (email: string) => Person | null | undefined | Promise<Person | null | undefined>;
export const fromIndex = (people: PeopleIndex): PersonLookup => (e) => people.get(e);

/**
 * A VP is their own VP. Otherwise: the person's vp_email if it is on the list, else walk up manager_email until
 * someone is a VP (or names one that is on the list).
 */
export async function resolveVp(emailRaw: string, lookup: PersonLookup): Promise<VpResolution> {
  const start = await lookup(normEmail(emailRaw));
  if (!start) return { vpEmail: null, reason: 'not_on_list' };
  let p: Person | null | undefined = start;
  const seen = new Set<string>();
  for (let hop = 0; p && hop <= MAX_HOPS && !seen.has(p.email); hop++) {
    seen.add(p.email);
    if (p.roleLevel === 'vp') return { vpEmail: p.email, vp: p };
    const named = p.vpEmail ? await lookup(p.vpEmail) : null;
    if (named) return { vpEmail: named.email, vp: named };
    p = p.managerEmail ? await lookup(p.managerEmail) : null;
  }
  return { vpEmail: null, reason: start.vpEmail || start.managerEmail ? 'broken_chain' : 'no_vp' };
}

export const VP_REASON_LABEL: Record<Exclude<VpResolution, { vp: Person }>['reason'], string> = {
  not_on_list: 'Not on the HRMS list',
  no_vp: 'No VP or manager in HRMS',
  broken_chain: 'Manager chain does not reach a VP',
};
