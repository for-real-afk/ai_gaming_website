import { requireAdmin, requireAdminWrite } from '@/lib/admin/guard';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { audit } from '@/lib/audit';
import { BreakerError, errorResponse } from '@/lib/breaker/service';
import { resetPassword } from '@/lib/people/auth';
import { PERSON_FIELDS, personFromForm, previewPeople, type ColumnMapping } from '@/lib/people/model';
import { peopleStore } from '@/lib/people/store';

export const dynamic = 'force-dynamic';

/** An HRMS export of a few thousand people is well under this. */
const MAX_UPLOAD_CHARS = 5_000_000;

const organiser = requireAdmin;

/** The allowlist. */
export async function GET() {
  try {
    await requireAdmin();
    await organiser();
    const people = await peopleStore().list();
    return NextResponse.json({ people: people.sort((a, b) => a.name.localeCompare(b.name)) });
  } catch (e) {
    return errorResponse(e);
  }
}

const fieldKeys = PERSON_FIELDS.map((f) => f.key) as [string, ...string[]];
const Mapping = z.record(z.enum(fieldKeys), z.number().int().min(0).nullable()).optional();
const Body = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('preview'), text: z.string().max(MAX_UPLOAD_CHARS), mapping: Mapping }),
  z.strictObject({ action: z.literal('import'), text: z.string().max(MAX_UPLOAD_CHARS), mapping: Mapping }),
  z.strictObject({ action: z.literal('add'), person: z.record(z.enum(fieldKeys), z.string().max(254)) }),
  z.strictObject({ action: z.literal('reset'), email: z.string().max(254) }),
]);

/** preview (mapping + report, nothing saved) · import (upsert by email) · add one person · reset a password. */
export async function POST(req: Request) {
  try {
    await requireAdminWrite();
    const me = await organiser();
    const actor = me.email ?? me.playerKey;
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new BreakerError(400, 'bad_request', 'Send { action: preview | import | add | reset, … }.');
    const body = parsed.data;
    const store = peopleStore();

    if (body.action === 'reset') {
      const out = await resetPassword(body.email);
      await audit(actor, 'user.reset_password', body.email.trim().toLowerCase());
      return NextResponse.json(out);
    }

    if (body.action === 'add') {
      const person = personFromForm(body.person);
      if (typeof person === 'string') throw new BreakerError(400, 'invalid', person);
      if (!(await store.add(person))) throw new BreakerError(409, 'exists', `${person.email} is already on the list.`);
      await audit(actor, 'people.add', person.email, { name: person.name });
      return NextResponse.json({ person });
    }

    const preview = previewPeople(body.text, body.mapping as Partial<ColumnMapping> | undefined);
    if (body.action === 'preview') return NextResponse.json({ preview: { ...preview, people: preview.people.slice(0, 50), total: preview.people.length } });
    if (preview.errors.length) throw new BreakerError(422, 'invalid', preview.errors[0].message);
    const result = await store.upsertMany(preview.people);
    await audit(actor, 'people.import', null, { added: result.added, updated: result.updated });
    return NextResponse.json({ ...result, warnings: preview.warnings.length, inferred: preview.inferredRows.length });
  } catch (e) {
    return errorResponse(e);
  }
}
