'use client';
// DEV ONLY: onboarding with fake data and fake actions, so the flow can be checked without a Google account.
// Error paths: team "Lock & Key" is full; code-only "Prompt Pirates" accepts BEAT42.
import { notFound, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { Onboarding, type OnboardingActions } from '@/app/onboarding/Onboarding';
import type { ActionResult } from '@/app/onboarding/actions';
import { TEAM_ERRORS, type OnboardingProfile, type OnboardingTeam } from '@/lib/onboarding';

const TEAMS: OnboardingTeam[] = [
  { id: 'escape_room-1', name: 'Lock & Key', avatarId: 20, memberCount: 6, maxMembers: 6, requiresCode: false, memberAvatars: [0, 5, 10, 15, 20] },
  { id: 'escape_room-2', name: 'Exit Strategy', avatarId: 27, memberCount: 4, maxMembers: 6, requiresCode: false, memberAvatars: [25, 30, 35, 40] },
  { id: 'escape_room-3', name: 'Escape Velocity', avatarId: 34, memberCount: 5, maxMembers: 6, requiresCode: false, memberAvatars: [2, 7, 12, 17, 22] },
  { id: 'escape_room-4', name: 'Red Herrings', avatarId: 41, memberCount: 2, maxMembers: 6, requiresCode: false, memberAvatars: [9, 44] },
  { id: 'escape_room-7', name: 'Prompt Pirates', avatarId: 33, memberCount: 0, maxMembers: 5, requiresCode: true, memberAvatars: [] },
];

const wait = () => new Promise((r) => setTimeout(r, 450));
const ok = (teamId?: string | null): ActionResult => ({ ok: true, teamId });

const actions: OnboardingActions = {
  saveRole: async () => (await wait(), ok()),
  joinTeam: async (id, code) => {
    await wait();
    const t = TEAMS.find((x) => x.id === id);
    if (!t) return { ok: false, error: TEAM_ERRORS.team_not_found };
    if (t.memberCount >= t.maxMembers) return { ok: false, error: TEAM_ERRORS.team_full };
    if (t.requiresCode && code?.trim().toUpperCase() !== 'BEAT42') return { ok: false, error: TEAM_ERRORS.bad_code };
    return ok(id);
  },
  joinByCode: async (code) => (await wait(), code.trim().toUpperCase() === 'BEAT42' ? ok('escape_room-7') : { ok: false, error: TEAM_ERRORS.bad_code }),
  skipTeam: async () => (await wait(), ok(null)),
  finish: async () => (await wait(), ok()),
};

function Preview() {
  const step = Number(useSearchParams().get('step') ?? 0);
  const profile: OnboardingProfile = {
    email: 'tara.fernandes@databeat.example',
    displayName: 'Tara Fernandes',
    company: 'db',
    companyLocked: true,
    department: null,
    jobTitle: '',
    teamId: null,
    avatarId: 12,
    step: (step === 1 || step === 2 ? step : 0) as 0 | 1 | 2,
  };
  return <Onboarding profile={profile} teams={TEAMS} actions={actions} next="/" />;
}

export default function DevOnboardingPage() {
  if (process.env.NODE_ENV !== 'development') notFound();
  return (
    <main className="min-h-dvh">
      <Suspense>
        <Preview />
      </Suspense>
    </main>
  );
}
