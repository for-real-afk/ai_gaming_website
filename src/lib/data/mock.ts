'use client';
// Mock source: fake data with a score change every 4 s. Same row shape and rules as the SQL RPCs.
import { useEffect, useMemo, useState } from 'react';
import type { ConnectionState } from '@/components/Beat';
import { challengeBoard, dayBoard, gameBoard, overallBoard, teamBoard } from '@/lib/boards';
import { DEMO_ME, PEOPLE, type DemoState } from '@/lib/demo/seed';
import { useDemoState } from '@/lib/demo/store';
import type { BoardRow } from '@/lib/types';
import { queryKey, type BoardQuery, type BoardResult, type DataSource, type Me } from './types';

const noop = () => {};

function compute(state: DemoState, q: BoardQuery): BoardRow[] {
  switch (q.kind) {
    case 'overall':
      return overallBoard(state);
    case 'team':
      return teamBoard(state);
    case 'day':
      return dayBoard(state, q.day);
    case 'game':
      return gameBoard(state, q.activityId);
    case 'challenge':
      return challengeBoard(state, q.day);
  }
}

function useBoard(query: BoardQuery): BoardResult {
  const state = useDemoState();
  const key = queryKey(query);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` captures the query by value
  const rows = useMemo(() => compute(state, query), [state, key]);
  return { rows, status: 'ready', refetch: noop };
}

const useConnection = (): ConnectionState => 'live';

const ME_PERSON = PEOPLE.find((p) => p.id === DEMO_ME);
const ME: Me | null = ME_PERSON ? { id: ME_PERSON.id, name: ME_PERSON.name, avatarId: ME_PERSON.avatarId, email: null } : null;
const useMe = (): Me | null => ME;

const ALL_AWARDS = ['top-3', 'daily-champion', 'game-champions', 'team-commitment'];
const NONE: ReadonlySet<string> = new Set();

/** Preview: nothing is final unless the URL says so: ?final=all or ?final=top-3,game-champions. */
function useFinalAwards(): ReadonlySet<string> {
  const [ids, setIds] = useState(NONE);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get('final');
    if (q) setIds(new Set(q === 'all' ? ALL_AWARDS : q.split(',')));
  }, []);
  return ids;
}

export const mockSource: DataSource = { useBoard, useConnection, useMe, useFinalAwards };
