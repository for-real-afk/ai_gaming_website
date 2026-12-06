// The AI Week allowlist: who may register. Built from the HRMS CSV export (column-mapped), plus people added by hand.
// Pure: parsing, column mapping, validation, role inference. Storage lives in ./store.ts.
import { normHeader, parseCsv } from '@/lib/csv';

export const ROLE_LEVELS = ['ic', 'lead', 'manager', 'director', 'vp'] as const;
export type RoleLevel = (typeof ROLE_LEVELS)[number];

/**
 * Designation keywords → role level, used when role_level is missing. EDIT ME.
 * First matching row wins (top to bottom); whole words, any case.
 */
export const ROLE_KEYWORDS: readonly { level: RoleLevel; words: readonly string[] }[] = [
  { level: 'vp', words: ['vice president', 'vp', 'svp', 'evp', 'chief', 'ceo', 'cto', 'coo', 'cfo', 'cxo'] },
  { level: 'director', words: ['director', 'avp', 'head of'] },
  { level: 'manager', words: ['manager'] },
  { level: 'lead', words: ['lead', 'team leader', 'supervisor'] },
  { level: 'ic', words: ['engineer', 'analyst', 'executive', 'associate', 'specialist', 'developer', 'designer', 'consultant', 'coordinator', 'officer', 'intern', 'trainee'] },
];

export function inferRole(designation: string | null | undefined): RoleLevel | null {
  const d = ` ${(designation ?? '').toLowerCase().replace(/[^a-z]+/g, ' ')} `;
  return ROLE_KEYWORDS.find((r) => r.words.some((w) => d.includes(` ${w} `)))?.level ?? null;
}

export interface Person {
  email: string;
  name: string;
  employeeId: string | null;
  designation: string | null;
  roleLevel: RoleLevel | null;
  /** role_level came from the designation keyword map, not the CSV. */
  roleInferred: boolean;
  managerEmail: string | null;
  directorEmail: string | null;
  vpEmail: string | null;
  vpName: string | null;
  company: string | null;
  department: string | null;
  source: 'import' | 'manual' | 'dev';
  /** Admin → People: hidden from every board like test runs (0025). Never written by an import. */
  testAccount?: boolean;
  /** Admin → People: signing in and playing refused. Never written by an import. */
  disabled?: boolean;
}

/** Target fields in CSV order, with header spellings we auto-map. */
export const PERSON_FIELDS = [
  { key: 'email', required: true, aliases: ['email', 'email_address', 'email_id', 'work_email', 'official_email', 'mail', 'e_mail'] },
  { key: 'name', required: true, aliases: ['name', 'full_name', 'employee_name', 'emp_name', 'display_name'] },
  { key: 'employee_id', required: false, aliases: ['employee_id', 'emp_id', 'employee_code', 'emp_code', 'employee_no', 'emp_no'] },
  { key: 'designation', required: false, aliases: ['designation', 'title', 'job_title', 'position'] },
  { key: 'role_level', required: false, aliases: ['role_level', 'level', 'role', 'grade_level'] },
  { key: 'manager_email', required: false, aliases: ['manager_email', 'reporting_manager_email', 'manager_email_id', 'rm_email', 'manager'] },
  { key: 'director_email', required: false, aliases: ['director_email', 'director_email_id', 'director'] },
  { key: 'vp_email', required: false, aliases: ['vp_email', 'vp_email_id', 'vice_president_email'] },
  { key: 'vp_name', required: false, aliases: ['vp_name', 'vp', 'vice_president', 'vice_president_name'] },
  { key: 'company', required: false, aliases: ['company', 'entity', 'legal_entity', 'company_name', 'organisation', 'organization'] },
  { key: 'department', required: false, aliases: ['department', 'dept', 'function', 'business_unit'] },
] as const;
export type PersonField = (typeof PERSON_FIELDS)[number]['key'];
/** Field → index of the CSV column it reads (null = not in this file). */
export type ColumnMapping = Record<PersonField, number | null>;

const EMAIL = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[a-z]{2,}$/;
export const normEmail = (e: string | null | undefined): string => (e ?? '').trim().toLowerCase();
export const isEmail = (e: string): boolean => EMAIL.test(e);

/** Best guess per field from the header names; each column is used at most once. */
export function autoMapping(headers: readonly string[]): ColumnMapping {
  const norm = headers.map(normHeader);
  const used = new Set<number>();
  const out = {} as ColumnMapping;
  for (const f of PERSON_FIELDS) {
    const i = f.aliases.map((a) => norm.indexOf(a)).find((ix) => ix >= 0 && !used.has(ix)) ?? -1;
    out[f.key] = i >= 0 ? i : null;
    if (i >= 0) used.add(i);
  }
  return out;
}

export interface PeopleIssue {
  /** 1-based data row (header not counted), or null for file-wide issues. */
  row: number | null;
  message: string;
}
export interface PeoplePreview {
  headers: string[];
  mapping: ColumnMapping;
  people: Person[];
  /** Rows whose role_level was inferred from designation. */
  inferredRows: number[];
  errors: PeopleIssue[];
  warnings: PeopleIssue[];
  /** First data rows as read, for the mapping step. */
  sample: string[][];
}

const SAMPLE_ROWS = 3;

/** Parse an HRMS CSV with a column mapping (auto-mapped when omitted). Errors block the import; warnings skip or flag rows. */
export function previewPeople(text: string, mapping?: Partial<ColumnMapping>): PeoplePreview {
  const [headers = [], ...rows] = parseCsv(text);
  const map: ColumnMapping = { ...autoMapping(headers), ...mapping };
  const errors: PeopleIssue[] = [];
  const warnings: PeopleIssue[] = [];
  const people: Person[] = [];
  const inferredRows: number[] = [];
  const seen = new Map<string, number>();
  const result = () => ({ headers, mapping: map, people, inferredRows, errors, warnings, sample: rows.slice(0, SAMPLE_ROWS) });

  if (!headers.length) errors.push({ row: null, message: 'The file is empty.' });
  for (const f of PERSON_FIELDS) {
    const ix = map[f.key];
    if (f.required && ix === null) errors.push({ row: null, message: `Map a column to “${f.key}” (required).` });
    if (ix !== null && (ix < 0 || ix >= headers.length)) errors.push({ row: null, message: `“${f.key}” points at a column that isn’t in the file.` });
  }
  if (errors.length) return result();

  rows.forEach((r, idx) => {
    const row = idx + 1;
    const get = (k: PersonField) => {
      const ix = map[k];
      const v = ix === null ? '' : (r[ix] ?? '').trim();
      return v === '' ? null : v;
    };
    const warn = (message: string) => warnings.push({ row, message });
    const email = normEmail(get('email'));
    if (!email) return warn('No email: row skipped.');
    if (!isEmail(email)) return warn(`“${email}” is not an email: row skipped.`);
    const first = seen.get(email);
    if (first !== undefined) return warn(`Duplicate of row ${first} (${email}): row skipped.`);
    seen.set(email, row);

    const optEmail = (k: PersonField) => {
      const v = normEmail(get(k));
      if (!v) return null;
      if (isEmail(v)) return v;
      warn(`${k} “${v}” is not an email: left blank.`);
      return null;
    };
    const designation = get('designation');
    const rawLevel = (get('role_level') ?? '').toLowerCase();
    let roleLevel: RoleLevel | null = (ROLE_LEVELS as readonly string[]).includes(rawLevel) ? (rawLevel as RoleLevel) : null;
    let roleInferred = false;
    if (!roleLevel) {
      if (rawLevel) warn(`role_level “${rawLevel}” is not one of ${ROLE_LEVELS.join('|')}.`);
      roleLevel = inferRole(designation);
      if (roleLevel) {
        roleInferred = true;
        inferredRows.push(row);
      } else warn(`No role level, and none could be inferred from designation “${designation ?? ''}”.`);
    }
    const name = get('name');
    if (!name) warn('No name: using the email’s first part.');
    people.push({
      email,
      name: name ?? email.split('@')[0],
      employeeId: get('employee_id'),
      designation,
      roleLevel,
      roleInferred,
      managerEmail: optEmail('manager_email'),
      directorEmail: optEmail('director_email'),
      vpEmail: optEmail('vp_email'),
      vpName: get('vp_name'),
      company: get('company'),
      department: get('department'),
      source: 'import',
    });
  });
  if (rows.length && !people.length) errors.push({ row: null, message: 'No valid people in the file.' });
  return result();
}

/** Validates one hand-entered person ("Add one person"). Returns the person or an error message. */
export function personFromForm(f: Partial<Record<PersonField, string>>): Person | string {
  const email = normEmail(f.email);
  if (!isEmail(email)) return 'Enter a valid email.';
  const name = (f.name ?? '').trim();
  if (!name) return 'Enter a name.';
  const opt = (v?: string) => (v ?? '').trim() || null;
  const emails: Partial<Record<'managerEmail' | 'directorEmail' | 'vpEmail', string | null>> = {};
  for (const [k, field] of [['managerEmail', 'manager_email'], ['directorEmail', 'director_email'], ['vpEmail', 'vp_email']] as const) {
    const v = normEmail(f[field]);
    if (v && !isEmail(v)) return `${field} must be an email.`;
    emails[k] = v || null;
  }
  const level = (f.role_level ?? '').trim().toLowerCase();
  if (level && !(ROLE_LEVELS as readonly string[]).includes(level)) return `Role level must be one of ${ROLE_LEVELS.join(', ')}.`;
  const inferred = level ? null : inferRole(f.designation);
  return {
    email,
    name,
    employeeId: opt(f.employee_id),
    designation: opt(f.designation),
    roleLevel: level ? (level as RoleLevel) : inferred,
    roleInferred: !level && !!inferred,
    managerEmail: emails.managerEmail ?? null,
    directorEmail: emails.directorEmail ?? null,
    vpEmail: emails.vpEmail ?? null,
    vpName: opt(f.vp_name),
    company: opt(f.company),
    department: opt(f.department),
    source: 'manual',
  };
}
