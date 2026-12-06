// Leaderboard builders. Mirrors the planned SQL RPCs (game/day/overall/team_leaderboard)
// so pages already consume the final row shape.
import { SCORED, TEAM_TYPE_LABEL, formatScore, getActivity } from './event';
import { gamePoints } from './points';
import { competitionRank, rankWithTimeTiebreak } from './ranking';
import { PEOPLE, TEAMS, type DemoState } from './demo/seed';
import type { Activity, BoardRow, ParticipantKind, Score } from './types';

// Point values live in ./points (POINTS). Individual-first: every source credits a person.

const personById = new Map(PEOPLE.map((p) => [p.id, p]));
const teamById = new Map(TEAMS.map((t) => [t.id, t]));

type Identity = Pick<BoardRow, 'id' | 'kind' | 'name' | 'avatarId' | 'meta'>;

function identity(kind: ParticipantKind, id: string): Identity {
  if (kind === 'user') {
    const p = personById.get(id);
    return { id, kind, name: p?.name ?? 'Unknown', avatarId: p?.avatarId ?? 0, meta: p?.department ?? '' };
  }
  const t = teamById.get(id);
  return {
    id,
    kind,
    name: t?.name ?? 'Unknown team',
    avatarId: t?.avatarId ?? 0,
    meta: t ? `${TEAM_TYPE_LABEL[t.type]} · ${t.memberIds.length} members` : '',
  };
}

interface Placement {
  score: Score;
  rank: number;
  points: number;
}

/** Game board: ranked by raw score, ties broken by who reached it first. Event points come from performance, not rank. */
function placements(state: DemoState, activity: Activity): Placement[] {
  const entries = state.scores.filter((s) => s.activityId === activity.id);
  return rankWithTimeTiebreak(entries, (s) => s.value, (s) => s.at ?? '', activity.scoringType, (s) => identity(s.kind, s.participantId).name).map(
    ({ item, rank }) => ({ score: item, rank, points: gamePoints(activity.id, item.value, item.heist) }),
  );
}

function rankTotals(totals: ReadonlyMap<string, number>, kind: ParticipantKind): BoardRow[] {
  const entries = [...totals].map(([id, points]) => ({ id, points }));
  return competitionRank(entries, (e) => e.points, 'higher_is_better', (e) => identity(kind, e.id).name).map(
    ({ item, rank }) => ({ ...identity(kind, item.id), rank, points: item.points }),
  );
}

/** Points ledger for one day (or the whole week when `day` is null): game event points + daily challenge points. */
function pointsFor(state: DemoState, day: number | null): Map<string, number> {
  const totals = new Map<string, number>();
  const add = (id: string, pts: number) => totals.set(id, (totals.get(id) ?? 0) + pts);
  const onDay = (d: number | null) => day === null || d === day;
  for (const a of SCORED.filter((x) => onDay(x.dayNumber))) {
    for (const p of placements(state, a)) {
      if (p.score.kind === 'user') add(p.score.participantId, p.points);
      else teamById.get(p.score.participantId)?.memberIds.forEach((m) => add(m, p.points));
    }
  }
  for (const c of state.challengeScores) if (onDay(c.dayNumber)) add(c.userId, c.points);
  return totals;
}

export function gameBoard(state: DemoState, activityId: string): BoardRow[] {
  const activity = getActivity(activityId);
  if (!activity) return [];
  return placements(state, activity).map((p) => ({
    ...identity(p.score.kind, p.score.participantId),
    rank: p.rank,
    points: p.points,
    value: formatScore(activity.unit, p.score.value),
  }));
}

/** Points earned on one day (the "Today" tab and the Daily Champion front-runner). */
export function dayBoard(state: DemoState, dayNumber: number): BoardRow[] {
  return rankTotals(pointsFor(state, dayNumber), 'user');
}

/** Daily challenge scores: one day, or the week's total when `day` is null. Equal scores: who finished first. */
export function challengeBoard(state: DemoState, day: number | null): BoardRow[] {
  const totals = new Map<string, { points: number; at: string }>();
  for (const c of state.challengeScores) {
    if (day !== null && c.dayNumber !== day) continue;
    const t = totals.get(c.userId) ?? { points: 0, at: '' };
    totals.set(c.userId, { points: t.points + c.points, at: c.at > t.at ? c.at : t.at });
  }
  const entries = [...totals].map(([id, t]) => ({ id, ...t }));
  return rankWithTimeTiebreak(entries, (e) => e.points, (e) => e.at, 'higher_is_better', (e) => identity('user', e.id).name).map(({ item, rank }) => ({
    ...identity('user', item.id),
    rank,
    points: item.points,
  }));
}

/** The week: the official "Top 3 on the leaderboard" award is decided here. */
export function overallBoard(state: DemoState): BoardRow[] {
  return rankTotals(pointsFor(state, null), 'user');
}


/** Secondary view only: average individual points per team member (awards are individual). */
export function teamBoard(state: DemoState): BoardRow[] {
  const people = pointsFor(state, null);
  const totals = new Map(
    TEAMS.map((t) => {
      const sum = t.memberIds.reduce((s, m) => s + (people.get(m) ?? 0), 0);
      return [t.id, t.memberIds.length ? Math.round((sum / t.memberIds.length) * 10) / 10 : 0];
    }),
  );
  return rankTotals(totals, 'team');
}
