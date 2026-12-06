// The Hot Seat's one endpoint. GET: your run (after the server clock). POST: one action, with an idempotency key.
import { writeHeaders } from '@/lib/writeHeaders';
import type { HotSeatState } from '@/lib/hotseat/service';

export type { HotSeatState };
export type HotSeatBody = { type: 'start' | 'next' | 'walk' | 'reset' } | { type: 'lock'; optionId: string } | { type: 'lifeline'; id: string };

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export async function hotSeatCall(body?: HotSeatBody): Promise<HotSeatState> {
  const res = await fetch('/api/hotseat', {
    method: body ? 'POST' : 'GET',
    headers: body ? writeHeaders() : undefined,
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  });
  const json: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const err = (json as { error?: { code?: string; message?: string } } | null)?.error;
    throw new ApiError(res.status, err?.code ?? 'server', err?.message ?? 'Something went wrong. Try again.');
  }
  return json as HotSeatState;
}
