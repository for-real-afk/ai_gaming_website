import { requireAdmin, requireAdminWrite } from '@/lib/admin/guard';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { BreakerError, errorResponse } from '@/lib/breaker/service';
import {
  GAMES,
  checkRow,
  exportQuestions,
  importQuestions,
  listQuestions,
  questionHistory,
  revertQuestion,
  saveQuestion,
  setLive,
  setTreasure,
  treasureStatus,
} from '@/lib/questions/editor';
import { EDITABLE_GAMES } from '@/lib/questions/versions';

export const dynamic = 'force-dynamic';

const Game = z.enum(GAMES);
const Versioned = z.enum(EDITABLE_GAMES);
const Id = z.string().trim().min(1).max(40);
const Reason = z.string().trim().min(3, 'Give a reason.').max(300);
const RowBody = z.record(z.string().max(40), z.string().max(2000));
/** 1 MB is a few thousand questions; anything bigger is a mistake. */
const MAX_UPLOAD_CHARS = 1_000_000;

/** ?game= (list) · ?game=&id= (history) · ?treasure=1 · ?export=<game> (CSV, audited). Answers inside: organisers only. */
export async function GET(req: Request) {
  try {
    const p = await requireAdmin();
    const q = new URL(req.url).searchParams;
    if (q.get('treasure')) return NextResponse.json(await treasureStatus(p));
    const exp = Game.safeParse(q.get('export'));
    if (exp.success) {
      return new NextResponse(await exportQuestions(p, exp.data), {
        headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="aiweek-questions-${exp.data}.csv"`, 'cache-control': 'no-store' },
      });
    }
    const game = Game.safeParse(q.get('game'));
    if (!game.success) throw new BreakerError(400, 'game', 'Which game?');
    const id = q.get('id');
    if (id) {
      const v = Versioned.safeParse(game.data);
      if (!v.success) throw new BreakerError(400, 'hotseat', 'Hot Seat history is its bank versions (Admin → Question banks).');
      return NextResponse.json(await questionHistory(p, v.data, id.slice(0, 40)));
    }
    return NextResponse.json(await listQuestions(p, game.data));
  } catch (e) {
    return errorResponse(e);
  }
}

const Body = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('check'), game: Game, id: Id, row: RowBody }),
  z.strictObject({ action: z.literal('save'), game: Game, id: Id, row: RowBody, live: z.boolean(), reason: Reason }),
  z.strictObject({ action: z.literal('live'), game: Versioned, id: Id, live: z.boolean(), reason: Reason }),
  z.strictObject({ action: z.literal('revert'), game: Versioned, id: Id, version: z.number().int().min(0), reason: Reason }),
  z.strictObject({ action: z.literal('import'), game: Game, text: z.string().max(MAX_UPLOAD_CHARS), apply: z.boolean(), reason: z.string().max(300) }),
  z.strictObject({ action: z.literal('treasure'), clue: z.string().max(300), key: z.string().max(40), reason: Reason }),
]);

/** check (the editor's preview: errors + warnings, saves nothing) · save · live · revert · import (report, or apply) · treasure. */
export async function POST(req: Request) {
  try {
    const p = await requireAdminWrite();
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new BreakerError(400, 'bad_request', parsed.error.issues[0]?.message ?? 'Bad request.');
    const b = parsed.data;
    switch (b.action) {
      case 'check':
        return NextResponse.json(checkRow(b.game, b.id, b.row));
      case 'save':
        return NextResponse.json(await saveQuestion(p, b.game, b.id, b.row, b.live, b.reason));
      case 'live':
        return NextResponse.json(await setLive(p, b.game, b.id, b.live, b.reason));
      case 'revert':
        return NextResponse.json(await revertQuestion(p, b.game, b.id, b.version, b.reason));
      case 'import':
        return NextResponse.json(await importQuestions(p, b.game, b.text, b.apply, b.reason));
      case 'treasure':
        await setTreasure(p, b.clue, b.key, b.reason);
        return NextResponse.json({ ok: true });
    }
  } catch (e) {
    return errorResponse(e);
  }
}
