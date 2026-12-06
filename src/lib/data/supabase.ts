'use client';
// Supabase source: boards from the server's cached /api/boards (no per-user Realtime); profile from /api/me and
// final awards from /api/awards/finals, so no page ships supabase-js (~38 KB gzip).
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import type { ConnectionState } from '@/components/Beat';
import type { BoardRow, BoardStatus, ParticipantKind } from '@/lib/types';
import { queryKey, type BoardQuery, type BoardResult, type DataSource, type Me } from './types';

/* ---------- Connection: did the last board fetch work? (§5: no per-user Realtime) ---------- */

const REFRESH_MS = 30_000;
let connection: ConnectionState = 'connecting';
const connectionListeners = new Set<() => void>();

function setConnection(next: ConnectionState) {
  if (next === connection) return;
  connection = next;
  connectionListeners.forEach((l) => l());
}

function useConnection(): ConnectionState {
  return useSyncExternalStore(
    (l) => {
      connectionListeners.add(l);
      return () => connectionListeners.delete(l);
    },
    () => connection,
    () => 'connecting',
  );
}

/* ---------- RPC rows (untrusted: validated before use) ---------- */

interface RpcRow {
  rank: number;
  participant_id: string;
  kind: ParticipantKind;
  display_name: string;
  avatar_id: number;
  meta: string;
  points: number;
  value_display: string | null;
}

function isRpcRow(x: unknown): x is RpcRow {
  if (typeof x !== 'object' || x === null) return false;
  const r = x as Record<string, unknown>;
  return (
    typeof r.rank === 'number' &&
    typeof r.participant_id === 'string' &&
    (r.kind === 'user' || r.kind === 'team') &&
    typeof r.display_name === 'string' &&
    typeof r.avatar_id === 'number' &&
    typeof r.points === 'number'
  );
}

export function parseRows(data: unknown): BoardRow[] {
  if (!Array.isArray(data)) throw new Error('Leaderboard RPC returned a non-array');
  return data.filter(isRpcRow).map((r) => ({
    id: r.participant_id,
    kind: r.kind,
    name: r.display_name,
    avatarId: r.avatar_id,
    meta: typeof r.meta === 'string' ? r.meta : '',
    rank: r.rank,
    points: r.points,
    value: typeof r.value_display === 'string' ? r.value_display : undefined,
  }));
}

const boardUrl = (q: BoardQuery): string => {
  const p = new URLSearchParams({ kind: q.kind });
  if (q.kind === 'game') p.set('activityId', q.activityId);
  if (q.kind === 'day') p.set('day', String(q.day));
  if (q.kind === 'challenge' && q.day !== null) p.set('day', String(q.day));
  return `/api/boards?${p}`;
};

/** Board rows from the server's shared 15s cache (/api/boards); refreshed every 30s and on refocus. */
function useBoard(query: BoardQuery): BoardResult {
  const key = queryKey(query);
  const [rows, setRows] = useState<BoardRow[]>([]);
  const [status, setStatus] = useState<BoardStatus>('loading');

  const load = useCallback(async () => {
    try {
      const res = await fetch(boardUrl(query));
      if (!res.ok) throw new Error(String(res.status));
      setRows(parseRows(await res.json()));
      setStatus('ready');
      setConnection('live');
    } catch {
      setStatus((s) => (s === 'ready' ? s : 'error'));
      setConnection('offline');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` captures the query by value
  }, [key]);

  useEffect(() => {
    void load();
    const tick = () => document.visibilityState === 'visible' && void load();
    const timer = setInterval(tick, REFRESH_MS);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [load]);

  return { rows, status, refetch: () => void load() };
}

/* ---------- Me ---------- */

function useMe(): Me | null {
  const [me, setMe] = useState<Me | null>(null);
  useEffect(() => {
    let alive = true;
    void (async () => {
      const res = await fetch('/api/me').catch(() => null);
      if (!alive || !res?.ok) return;
      const p = (await res.json()) as Record<string, unknown>;
      if (typeof p.email !== 'string') return;
      setMe({
        id: p.email,
        email: p.email,
        name: typeof p.name === 'string' ? p.name : p.email,
        avatarId: typeof p.avatarId === 'number' ? p.avatarId : 0,
        teamId: typeof p.teamId === 'string' ? p.teamId : null,
      });
    })();
    return () => {
      alive = false;
    };
  }, []);
  return me;
}

/* ---------- Final awards ---------- */

const NO_FINALS: ReadonlySet<string> = new Set();
const FINALS_REFRESH_MS = 120_000;

/** Award ids with is_final = true. Re-read every few minutes (organisers flip them once, at the awards). */
function useFinalAwards(): ReadonlySet<string> {
  const [ids, setIds] = useState(NO_FINALS);
  const load = useCallback(async () => {
    const res = await fetch('/api/awards/finals').catch(() => null);
    const data: unknown = res?.ok ? await res.json() : null;
    if (!Array.isArray(data)) return; // keep the last known flags; the page stays in live mode
    setIds(new Set(data.filter((id): id is string => typeof id === 'string')));
  }, []);
  useEffect(() => {
    void load();
    const timer = setInterval(() => document.visibilityState === 'visible' && void load(), FINALS_REFRESH_MS);
    return () => clearInterval(timer);
  }, [load]);
  return ids;
}

export const supabaseSource: DataSource = { useBoard, useConnection, useMe, useFinalAwards };
