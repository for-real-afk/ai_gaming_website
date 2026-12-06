// Onboarding company comes only from the HRMS allowlist (people.company), never from the email domain.
// Mixed-company sample: every person's onboarding company must equal their HR company, or null (player picks).
// Run: npx tsx --conditions=react-server scripts/check-company.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as onboarding from '../src/lib/onboarding';
import { companyFromHr, type CompanyCode } from '../src/lib/onboarding';
import type { Person } from '../src/lib/people/model';
import { peopleStore } from '../src/lib/people/store';

const person = (email: string, company: string | null): Person => ({
  email, name: email, employeeId: null, designation: null, roleLevel: null, roleInferred: false,
  managerEmail: null, directorEmail: null, vpEmail: null, vpName: null, company, department: null, source: 'manual',
});

// [email, HR company text, expected]. Emails deliberately disagree with the HR company where they can.
const SAMPLE: [string, string | null, CompanyCode | null][] = [
  ['cc-a@mediamint.com', 'MediaMint', 'mm'],
  ['cc-b@mediamint.com', 'MediaMint Pvt Ltd', 'mm'],
  ['cc-c@mediamint.com', 'Media Mint', 'mm'],
  ['cc-d@mediamint.com', 'DataBeat', 'db'],
  ['cc-e@mediamint.com', 'DATABEAT INC.', 'db'],
  ['cc-f@mediamint.com', 'Taktical', 'tk'],
  ['cc-g@example.org', 'Taktical Solutions', 'tk'],
  ['cc-h@example.org', 'MediaMint', 'mm'],
  ['cc-i@mediamint.com', null, null],
  ['cc-j@mediamint.com', '', null],
  ['cc-k@mediamint.com', 'Acme Corp', null],
  ['cc-l@mediamint.com', 'MediaMint / DataBeat shared services', null],
];

async function main() {
  assert.ok(!('companyFromEmail' in onboarding), 'companyFromEmail must not exist');
  await peopleStore().upsertMany(SAMPLE.map(([e, c]) => person(e, c)));
  for (const [email, hr, want] of SAMPLE) {
    // Same lookup the onboarding page and saveRole use.
    const got = companyFromHr((await peopleStore().get(email.toUpperCase()))?.company);
    assert.equal(got, want, `${email} (HR "${hr}"): got ${got}, want ${want}`);
  }
  assert.equal(companyFromHr((await peopleStore().get('cc-nobody@mediamint.com'))?.company), null, 'unknown person');

  for (const f of ['src/app/onboarding/page.tsx', 'src/app/onboarding/actions.ts']) {
    const src = readFileSync(f, 'utf8');
    assert.match(src, /companyFromHr\(\(await peopleStore\(\)\.get\(/, `${f} must take company from the HR list`);
    assert.doesNotMatch(src, /COMPANY_DOMAINS|split\('@'\)/, `${f} must not guess from the email`);
  }
  console.log(`company ok (${SAMPLE.length} people, HR list only, never the email)`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
