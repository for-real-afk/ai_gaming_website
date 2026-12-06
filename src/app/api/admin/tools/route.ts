import { requireAdmin, requireAdminWrite } from '@/lib/admin/guard';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { ADJUST_MAX, TEST_RESET_TARGETS, resetMyTestRuns, setTestMode, testModeStatus, addAdjustment, dryRunStatus, gameControl, goLiveReset, setDryRun, listAdjustments, mergePeople, resetRun, setGameOverride, setGameWindow, unmapped } from '@/lib/admin/tools';
import { auditLog } from '@/lib/audit';
import { confirmCloseTime } from '@/lib/admin/dashboard';
import { BreakerError, errorResponse } from '@/lib/breaker/service';
import { currentPlayer } from '@/lib/breaker/team';
import { removePerson, searchUsers, setPersonFlag, updatePerson } from '@/lib/admin/users';
import { ROLE_LEVELS } from '@/lib/people/model';

export const dynamic = 'force-dynamic';

/** §10 organiser reads: ?view=unmapped | users&q= | adjustments | games | audit&action= | dryrun | testmode */
export async function GET(req: Request) {
  try {
    await requireAdmin();
    const q = new URL(req.url).searchParams;
    const p = await currentPlayer();
    if (!p?.isAdmin) throw new BreakerError(403, 'admin', 'Organisers only.');
    switch (q.get('view')) {
      case 'unmapped':
        return NextResponse.json({ rows: await unmapped(p) });
      case 'users':
        return NextResponse.json(await searchUsers(p, (q.get('q') ?? '').slice(0, 100)));
      case 'adjustments':
        return NextResponse.json({ rows: await listAdjustments() });
      case 'games':
        return NextResponse.json(await gameControl(p));
      case 'testmode':
        return NextResponse.json(await testModeStatus(p));
      case 'dryrun':
        return NextResponse.json(await dryRunStatus(p));
      case 'audit': {
        // Filters: admin (exact), type (user → user.*), from / to as IST dates (YYYY-MM-DD, inclusive).
        const day = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
        const from = day(q.get('from'));
        const to = day(q.get('to'));
        const type = q.get('type');
        const [rows, recent] = await Promise.all([
          auditLog({
            action: q.get('action')?.slice(0, 64) || undefined,
            type: type && /^[a-z_]{1,32}$/.test(type) ? type : undefined,
            actor: q.get('actor')?.slice(0, 254) || undefined,
            from: from ? new Date(`${from}T00:00:00+05:30`).toISOString() : undefined,
            to: to ? new Date(`${to}T23:59:59.999+05:30`).toISOString() : undefined,
          }),
          auditLog({ limit: 500 }),
        ]);
        const types = [...new Set(recent.map((e) => e.action.split('.')[0]))].sort();
        return NextResponse.json({ rows, actors: [...new Set(recent.map((e) => e.actor))].sort(), types });
      }
      default:
        throw new BreakerError(400, 'view', 'Unknown view.');
    }
  } catch (e) {
    return errorResponse(e);
  }
}

const Email = z.string().trim().min(3).max(254);
const Reason = z.string().trim().min(3, 'Give a reason.').max(300);
const Time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const Body = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('adjust'), kind: z.enum(['person', 'vp']), target: Email, delta: z.number().int().min(-ADJUST_MAX).max(ADJUST_MAX), reason: z.string().max(300) }),
  z.strictObject({ action: z.literal('override'), activityId: z.string().max(64), override: z.enum(['open', 'closed']).nullable(), reason: Reason }),
  z.strictObject({
    action: z.literal('window'),
    activityId: z.string().max(64),
    window: z.strictObject({ opens: Time, closes: Time, closesNextDay: z.union([z.literal(0), z.literal(1)]) }).nullable(),
    reason: Reason,
  }),
  z.strictObject({ action: z.literal('reset_run'), activityId: z.string().max(64), player: z.string().trim().min(1).max(254), reason: Reason }),
  z.strictObject({ action: z.literal('merge'), from: Email, to: Email }),
  z.strictObject({ action: z.literal('person_update'), email: Email, company: z.string().max(120).nullable(), roleLevel: z.enum(ROLE_LEVELS).nullable(), vpEmail: Email.nullable(), reason: Reason }),
  z.strictObject({ action: z.literal('person_flag'), email: Email, flag: z.enum(['disabled', 'testAccount']), on: z.boolean(), reason: Reason }),
  z.strictObject({ action: z.literal('person_remove'), email: Email, reason: Reason }),
  z.strictObject({ action: z.literal('dry_run'), on: z.boolean(), reason: Reason }),
  z.strictObject({ action: z.literal('go_live_reset'), phrase: z.string().max(64) }),
  z.strictObject({ action: z.literal('test_mode'), on: z.boolean() }),
  z.strictObject({ action: z.literal('confirm_close'), reason: Reason }),
  z.strictObject({ action: z.literal('reset_test'), activityId: z.enum(TEST_RESET_TARGETS as [string, ...string[]]).nullable() }),
]);

export async function POST(req: Request) {
  try {
    await requireAdminWrite();
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new BreakerError(400, 'bad_request', 'Bad request.');
    const p = await currentPlayer();
    const b = parsed.data;
    if (b.action === 'adjust') return NextResponse.json({ adjustment: await addAdjustment(p, b) });
    if (b.action === 'reset_test') return NextResponse.json({ deleted: await resetMyTestRuns(p, b.activityId) });
    if (b.action === 'test_mode') {
      await setTestMode(p, b.on);
      return NextResponse.json({ ok: true, on: b.on });
    }
    if (b.action === 'go_live_reset') return NextResponse.json({ deleted: await goLiveReset(p, b.phrase) });
    if (b.action === 'confirm_close') await confirmCloseTime(p, b.reason);
    else if (b.action === 'dry_run') await setDryRun(p, b.on, b.reason);
    else if (b.action === 'override') await setGameOverride(p, b.activityId, b.override, b.reason);
    else if (b.action === 'window') await setGameWindow(p, b.activityId, b.window, b.reason);
    else if (b.action === 'reset_run') await resetRun(p, b.activityId, b.player, b.reason);
    else if (b.action === 'person_update') await updatePerson(p, b.email, { company: b.company, roleLevel: b.roleLevel, vpEmail: b.vpEmail }, b.reason);
    else if (b.action === 'person_flag') await setPersonFlag(p, b.email, b.flag, b.on, b.reason);
    else if (b.action === 'person_remove') await removePerson(p, b.email, b.reason);
    else await mergePeople(p, b.from, b.to);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
