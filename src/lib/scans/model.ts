// QR booth scans: solutions (the booths), scans (adoption choices) and their rules. Pure; storage in ./store.ts.
import { normHeader, parseCsv } from '@/lib/csv';
import { isEmail, normEmail, type Person, type RoleLevel } from '@/lib/people/model';

/** Who may scan (and earn their VP points). Configurable. */
export const SCANNER_LEVELS: readonly RoleLevel[] = ['lead', 'manager', 'director', 'vp'];

export const SCAN_CHOICES = ['adopt', 'adopt_changes', 'no'] as const;
export type ScanChoice = (typeof SCAN_CHOICES)[number];
export const SCAN_CHOICE_LABEL: Record<ScanChoice, string> = { adopt: 'Adopt', adopt_changes: 'Adopt with changes', no: 'Do not adopt' };
export const SCAN_COMMENT_MAX = 200;

export interface Solution {
  /** Short slug, e.g. "mia-briefs". In the QR URL. */
  id: string;
  name: string;
  description: string;
  team: string;
  /** The VP who owns the solution (booth baseline goes here). */
  ownerVpEmail: string | null;
  /** Bazaar evening (2–4) or null. */
  boothDay: number | null;
  active: boolean;
  /** Random, unguessable; must match the QR link's ?k=. */
  qrToken: string;
  /** Built before AI Week (booth baseline, §8). */
  preEvent: boolean;
}

export interface Scan {
  solutionId: string;
  scannerEmail: string;
  choice: ScanChoice;
  comment: string;
  /** The scanner's VP when they scanned (for the log). Boards re-resolve from HRMS, so later mapping fixes count. */
  vpEmailAtScan: string | null;
  createdAt: string;
  updatedAt: string;
  isTest: boolean;
  /** Idempotency key of the request that created the scan: a retry with the same key gets the same answer. */
  createdKey: string;
}

export type ScannerCheck = { ok: true; person: Person } | { ok: false; code: 'not_on_list' | 'not_allowed'; message: string };

export function checkScanner(person: Person | null, levels: readonly RoleLevel[] = SCANNER_LEVELS): ScannerCheck {
  if (!person) return { ok: false, code: 'not_on_list', message: 'We couldn’t find that work email. Check the spelling and try again.' };
  if (!person.roleLevel || !levels.includes(person.roleLevel))
    return { ok: false, code: 'not_allowed', message: 'Scans are for leads and managers. Thanks for visiting!' };
  return { ok: true, person };
}

/** 24 random bytes, URL-safe. */
export function newQrToken(): string {
  const b = new Uint8Array(24);
  crypto.getRandomValues(b);
  return Buffer.from(b).toString('base64url');
}

export const slugify = (s: string): string =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
export const SOLUTION_ID = /^[a-z0-9][a-z0-9-]{0,39}$/;

/* ---------- admin form + CSV import ---------- */

export const SOLUTION_COLUMNS = ['id', 'name', 'description', 'presenting_team', 'owner_vp_email', 'booth_day', 'pre_event', 'active'] as const;
export type SolutionInput = Partial<Record<(typeof SOLUTION_COLUMNS)[number], string>>;
const yes = (v: string | undefined, dflt: boolean) => (v === undefined || v.trim() === '' ? dflt : /^(1|true|yes|y)$/i.test(v.trim()));

/** Validates one solution from the form or a CSV row. Keeps the existing token (or makes one). */
export function solutionFrom(input: SolutionInput, existing?: Solution): Solution | string {
  const name = (input.name ?? '').trim();
  if (!name) return 'Name is required.';
  if (name.length > 80) return 'Name: 80 characters at most.';
  const id = (input.id ?? '').trim().toLowerCase() || existing?.id || slugify(name);
  if (!SOLUTION_ID.test(id)) return `Id “${id}”: lowercase letters, digits and dashes only.`;
  const description = (input.description ?? '').trim();
  if (description.length > 280) return 'Description: 280 characters at most.';
  const owner = normEmail(input.owner_vp_email);
  if (owner && !isEmail(owner)) return `Owner VP email “${owner}” is not an email.`;
  const dayText = (input.booth_day ?? '').trim();
  const boothDay = dayText ? Number(dayText) : null;
  if (boothDay !== null && !(Number.isInteger(boothDay) && boothDay >= 1 && boothDay <= 5)) return `Booth day “${dayText}”: 1–5 or blank.`;
  return {
    id,
    name,
    description,
    team: (input.presenting_team ?? '').trim().slice(0, 80),
    ownerVpEmail: owner || null,
    boothDay,
    active: yes(input.active, existing?.active ?? true),
    qrToken: existing?.qrToken ?? newQrToken(),
    preEvent: yes(input.pre_event, existing?.preEvent ?? false),
  };
}

export interface SolutionImport {
  solutions: SolutionInput[];
  errors: string[];
}

/** CSV with a header row; columns by name (any order, any case). Row validation happens on save. */
export function parseSolutionsCsv(text: string): SolutionImport {
  const rows = parseCsv(text);
  if (rows.length < 2) return { solutions: [], errors: ['The file needs a header row and at least one solution.'] };
  const header = rows[0].map(normHeader);
  const idx = Object.fromEntries(SOLUTION_COLUMNS.map((c) => [c, header.indexOf(c)]));
  if (idx.name < 0) return { solutions: [], errors: ['Missing column “name”.'] };
  return {
    solutions: rows.slice(1).map((r) => Object.fromEntries(SOLUTION_COLUMNS.filter((c) => idx[c] >= 0).map((c) => [c, r[idx[c]] ?? '']))),
    errors: [],
  };
}

export const SOLUTIONS_CSV_TEMPLATE = `${SOLUTION_COLUMNS.join(',')}\nmia-briefs,MIA Briefs,Turns a client email into a campaign brief in seconds.,Ad Ops,vp.name@mediamint.com,2,true,true\n`;
