// DEV allowlist until the real HRMS CSV arrives: the 30 demo people (they already have seeded scores) split
// across 3 VPs, plus the organiser's own email and the admin emails. Mock mode loads it in memory;
// supabase/seed-dev-people.sql is generated from it for staging (scripts/gen-dev-people.ts).
import { PEOPLE, demoEmail } from '@/lib/demo/seed';
import { normEmail, type Person, type RoleLevel } from './model';

/** The organiser who tests registration end to end. */
export const DEV_OWNER_EMAIL = 'organiser@databeat.example';
const GROUP = 10;
const LEVEL_BY_SLOT: readonly RoleLevel[] = ['vp', 'director', 'manager', 'manager', 'lead', 'lead', 'ic', 'ic', 'ic', 'ic'];
const DESIGNATION: Record<RoleLevel, string> = { vp: 'Vice President', director: 'Director', manager: 'Manager', lead: 'Team Lead', ic: 'Analyst' };
const COMPANIES = ['MediaMint', 'DataBeat', 'Taktical'] as const;

export function devPeople(extraEmails: readonly string[] = []): Person[] {
  const people: Person[] = PEOPLE.map((p, i) => {
    const base = i - (i % GROUP);
    const slot = i % GROUP;
    const level = LEVEL_BY_SLOT[slot];
    const vp = PEOPLE[base];
    const director = PEOPLE[base + 1];
    const manager = PEOPLE[base + (slot < 6 ? 2 : 3)];
    return {
      email: demoEmail(p.name),
      name: p.name,
      employeeId: `DEV${String(i + 1).padStart(3, '0')}`,
      designation: DESIGNATION[level],
      roleLevel: level,
      roleInferred: false,
      managerEmail: slot >= 4 ? demoEmail(manager.name) : slot >= 2 ? demoEmail(director.name) : slot === 1 ? demoEmail(vp.name) : null,
      directorEmail: slot >= 2 ? demoEmail(director.name) : null,
      vpEmail: demoEmail(vp.name),
      vpName: vp.name,
      company: COMPANIES[Math.floor(i / GROUP)],
      department: p.department,
      source: 'dev',
    };
  });
  const vp1 = PEOPLE[0];
  const known = new Set(people.map((p) => p.email));
  for (const e of [DEV_OWNER_EMAIL, ...extraEmails].map(normEmail).filter(Boolean)) {
    if (known.has(e)) continue;
    known.add(e);
    people.push({
      email: e,
      name: e.split('@')[0].replace(/[._]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
      employeeId: null,
      designation: 'Organiser',
      roleLevel: 'ic',
      roleInferred: false,
      managerEmail: demoEmail(PEOPLE[2].name),
      directorEmail: demoEmail(PEOPLE[1].name),
      vpEmail: demoEmail(vp1.name),
      vpName: vp1.name,
      company: 'MediaMint',
      department: 'Other',
      source: 'dev',
    });
  }
  return people;
}
