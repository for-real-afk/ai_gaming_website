import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { IS_SUPABASE_MODE, safeNext } from '@/lib/auth';
import { companyFromHr, type CompanyCode, type OnboardingProfile, type OnboardingStep, type OnboardingTeam } from '@/lib/onboarding';
import { peopleStore } from '@/lib/people/store';
import { supabaseServer } from '@/lib/supabase/server';
import { DEPARTMENTS } from '@/lib/types';
import { finishOnboarding, joinByCode, joinTeam, saveRole, skipTeam } from './actions';
import { Onboarding } from './Onboarding';

export const metadata: Metadata = { title: 'Welcome' };
export const dynamic = 'force-dynamic';

interface TeamRow {
  id: string;
  name: string;
  avatar_id: number;
  member_count: number;
  max_members: number;
  requires_code: boolean;
  member_avatars: number[] | null;
}

export default async function OnboardingPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const next = safeNext(typeof sp.next === 'string' ? sp.next : null);
  if (!IS_SUPABASE_MODE) redirect('/dev/onboarding');

  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/');

  const [{ data: p }, { data: teamRows }] = await Promise.all([
    supabase
      .from('profiles')
      .select('email, display_name, company, department, job_title, team_id, avatar_id, onboarded, onboarding_step')
      .eq('user_id', user.id)
      .maybeSingle(),
    supabase.rpc('list_onboarding_teams'),
  ]);
  if (p?.onboarded) redirect(next);

  const email = (p?.email as string | undefined) ?? user.email ?? '';
  const department = DEPARTMENTS.find((d) => d === p?.department) ?? null;
  // The HRMS list is the source of truth for company; the player picks only when it has none we recognise.
  const hrCompany = companyFromHr((await peopleStore().get(email))?.company);
  const profile: OnboardingProfile = {
    email,
    displayName: (p?.display_name as string | undefined) ?? (user.user_metadata?.full_name as string | undefined) ?? '',
    company: hrCompany ?? (p?.company as CompanyCode | null) ?? null,
    companyLocked: hrCompany !== null,
    department,
    jobTitle: (p?.job_title as string | null) ?? '',
    teamId: (p?.team_id as string | null) ?? null,
    avatarId: typeof p?.avatar_id === 'number' ? p.avatar_id : 0,
    step: Math.min(2, Number(p?.onboarding_step ?? 0)) as OnboardingStep,
  };
  const teams: OnboardingTeam[] = ((teamRows as TeamRow[] | null) ?? []).map((t) => ({
    id: t.id,
    name: t.name,
    avatarId: t.avatar_id,
    memberCount: t.member_count,
    maxMembers: t.max_members,
    requiresCode: t.requires_code,
    memberAvatars: t.member_avatars ?? [],
  }));

  return (
    <main className="min-h-dvh">
      <Onboarding
        profile={profile}
        teams={teams}
        next={next}
        actions={{ saveRole, joinTeam, joinByCode, skipTeam, finish: finishOnboarding }}
      />
    </main>
  );
}
