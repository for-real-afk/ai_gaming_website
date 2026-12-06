// Organisers only: the AI Week allowlist. HRMS CSV import with a column-mapping step, "Add one person", and the
// Users panel (search, edit company / role / VP, disable, test account, remove, password reset, merge).
import { requireAdminPage } from '@/lib/admin/page-guard';
import { PERSON_FIELDS, ROLE_LEVELS } from '@/lib/people/model';
import { People } from '@/components/admin/People';
import { Users } from '@/components/admin/Users';

export const dynamic = 'force-dynamic';

export default async function PeoplePage() {
  await requireAdminPage();
  return (
    <>
      <People fields={PERSON_FIELDS.map((f) => ({ key: f.key, required: f.required }))} roleLevels={[...ROLE_LEVELS]} />
      <Users roleLevels={ROLE_LEVELS} />
    </>
  );
}
