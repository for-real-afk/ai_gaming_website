import { NextResponse } from 'next/server';
import { errorResponse } from '@/lib/breaker/service';
import { publicId } from '@/lib/publicId';
import { vpBoard } from '@/lib/vpBoard';

export const dynamic = 'force-dynamic';

/** §5 VP board, computed on the server and shared by everyone for 15s (no per-user realtime). */
export async function GET() {
  try {
    const board = await vpBoard();
    // VPs' emails stay on the server: vpEmail goes out as an opaque id (the client only uses it as a list key).
    const rows = board.rows.map((r) => ({ ...r, vpEmail: publicId(r.vpEmail) }));
    return NextResponse.json({ ...board, rows }, { headers: { 'cache-control': 'private, max-age=15' } });
  } catch (e) {
    return errorResponse(e);
  }
}
