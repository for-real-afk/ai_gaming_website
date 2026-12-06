// Allowlist import checks: header mapping (auto + manual), email normalising, blank/duplicate/invalid rows,
// role inference + flags, Add-one validation, dev allowlist shape. Run: npx tsx --conditions=react-server scripts/check-people.ts
import assert from 'node:assert/strict';
import { DEV_OWNER_EMAIL, devPeople } from '../src/lib/people/dev';
import { autoMapping, inferRole, personFromForm, previewPeople } from '../src/lib/people/model';

// role inference (keyword map)
assert.equal(inferRole('Vice President, Sales'), 'vp');
assert.equal(inferRole('SVP Engineering'), 'vp');
assert.equal(inferRole('Senior Director'), 'director');
assert.equal(inferRole('Head of Delivery'), 'director');
assert.equal(inferRole('Assistant Manager'), 'manager');
assert.equal(inferRole('Team Lead - Ops'), 'lead');
assert.equal(inferRole('Senior Analyst'), 'ic');
assert.equal(inferRole('Wizard'), null);
assert.equal(inferRole('Developer Advocate'), 'ic');

// HRMS headers that differ slightly are auto-mapped
const headers = ['Employee Code', 'Full Name', 'Email Address', 'Designation', 'Reporting Manager Email', 'VP Email', 'VP Name', 'Legal Entity', 'Dept'];
const m = autoMapping(headers);
assert.equal(m.email, 2);
assert.equal(m.name, 1);
assert.equal(m.employee_id, 0);
assert.equal(m.manager_email, 4);
assert.equal(m.company, 7);
assert.equal(m.department, 8);
assert.equal(m.role_level, null);

const csv = [
  headers.join(','),
  'E1,Asha Rao,  Asha.Rao@MediaMint.com ,Vice President,,asha.rao@mediamint.com,Asha Rao,MediaMint,Sales',
  'E2,Bo Lee,bo.lee@mediamint.com,Senior Manager,asha.rao@mediamint.com,asha.rao@mediamint.com,Asha Rao,MediaMint,Sales',
  ',,,,,,,,',
  'E3,Bo Again,BO.LEE@mediamint.com,Analyst,,,,MediaMint,Sales',
  'E4,No Mail,,Analyst,,,,MediaMint,Sales',
  'E5,Bad Mail,not-an-email,Analyst,,,,MediaMint,Sales',
  'E6,Cy Dee,cy@mediamint.com,Wizard,nobody,,,MediaMint,Sales',
].join('\n');
const p = previewPeople(csv);
assert.deepEqual(p.errors, []);
assert.deepEqual(
  p.people.map((x) => x.email),
  ['asha.rao@mediamint.com', 'bo.lee@mediamint.com', 'cy@mediamint.com'],
  'trimmed + lowercased, bad rows skipped',
);
assert.equal(p.people[0].roleLevel, 'vp');
assert.equal(p.people[0].roleInferred, true);
assert.equal(p.people[1].roleLevel, 'manager');
assert.deepEqual(p.inferredRows, [1, 2]);
assert.equal(p.people[2].roleLevel, null);
assert.equal(p.people[2].managerEmail, null, 'bad manager email left blank');
const w = p.warnings.map((x) => `${x.row}:${x.message}`).join(' | ');
// The blank row (",,,,") is dropped by the parser, so later rows count from 3.
assert.match(w, /3:Duplicate of row 2/);
assert.match(w, /4:No email/);
assert.match(w, /5:“not-an-email” is not an email/);
assert.match(w, /6:.*none could be inferred/);
assert.match(w, /6:manager_email “nobody”/);

// manual mapping: role_level column given explicitly wins over inference
const p2 = previewPeople('mail,who,lvl\nx@y.com,X,director\nz@y.com,Z,boss', { email: 0, name: 1, role_level: 2 });
assert.deepEqual(p2.errors, []);
assert.equal(p2.people[0].roleLevel, 'director');
assert.equal(p2.people[0].roleInferred, false);
assert.match(p2.warnings.map((x) => x.message).join(), /role_level “boss”/);
// missing required mapping blocks the import
assert.match(previewPeople('foo,bar\n1,2').errors.map((e) => e.message).join(), /“email” \(required\)/);

// Add one person
assert.equal(personFromForm({ email: 'nope', name: 'X' }), 'Enter a valid email.');
const added = personFromForm({ email: ' New.Person@MediaMint.com ', name: 'New Person', designation: 'Director, Ops' });
assert.ok(typeof added !== 'string');
assert.equal(added.email, 'new.person@mediamint.com');
assert.equal(added.roleLevel, 'director');
assert.equal(added.roleInferred, true);
assert.equal(added.source, 'manual');

// dev allowlist: 30 demo people, 3 VPs, owner + admins included, every vp_email is on the list
const dev = devPeople(['Admin@MediaMint.com']);
const emails = new Set(dev.map((x) => x.email));
assert.equal(dev.length, 32);
assert.equal(new Set(dev.map((x) => x.vpEmail)).size, 3);
assert.ok(emails.has(DEV_OWNER_EMAIL) && emails.has('admin@mediamint.com'));
assert.ok(dev.every((x) => x.vpEmail && emails.has(x.vpEmail)));
assert.equal(dev.filter((x) => x.roleLevel === 'vp').length, 3);
console.log('people ok');
