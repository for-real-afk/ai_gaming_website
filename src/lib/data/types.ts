import type { ConnectionState } from '@/components/Beat';
import type { BoardRow, BoardStatus } from '@/lib/types';

export type DataSourceName = 'mock' | 'supabase';

export type BoardQuery =
  | { kind: 'overall' }
  | { kind: 'team' }
  | { kind: 'day'; day: number }
  | { kind: 'game'; activityId: string }
  /** Daily AI challenge points: one day, or the week when day is null. */
  | { kind: 'challenge'; day: number | null };

export interface BoardResult {
  rows: BoardRow[];
  status: BoardStatus;
  refetch: () => void;
}

/** The signed-in viewer, in the same id space as BoardRow.id for individuals. */
export interface Me {
  id: string;
  name: string;
  avatarId: number;
  email: string | null;
  /** Main team. null = unassigned; undefined = unknown (mock mode). */
  teamId?: string | null;
}

export interface DataSource {
  useBoard: (query: BoardQuery) => BoardResult;
  useConnection: () => ConnectionState;
  useMe: () => Me | null;
  /** Ids of awards whose winners are confirmed (`awards.is_final`), e.g. 'top-3', 'game-champions', 'daily-champion'. */
  useFinalAwards: () => ReadonlySet<string>;
}

export const queryKey = (q: BoardQuery): string =>
  q.kind === 'day' ? `day:${q.day}` : q.kind === 'game' ? `game:${q.activityId}` : q.kind === 'challenge' ? `challenge:${q.day ?? 'week'}` : q.kind;
