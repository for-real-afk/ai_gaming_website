'use server';
// Onboarding writes. Role fields go through the user's own session (RLS + column grants);
// team membership only through the join_team / leave_team RPCs (row-locked member cap, code check).
import { z } from 'zod';
import { TEAM_ERRORS, companyFromHr } from '@/lib/onboarding';
import { peopleStore } from '@/lib/people/store';
import { supabaseServer } from '@/lib/supabase/server';
import { DEPARTMENTS } from '@/lib/types';

export type ActionResult = { ok: true; teamId?: string | null } | { ok: false; error: string };

async function session() {
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('Not signed in');
  return { supabase, user };
}

async function bumpStep(step: number): Promise<void> {
  const { supabase, user } = await session();
  const { data } = await supabase.from('profiles').select('onboarding_step').eq('user_id', user.id).maybeSingle();
  if ((data?.onboarding_step ?? 0) < step) await supabase.from('profiles').update({ onboarding_step: step }).eq('user_id', user.id);
}

const Role = z.object({
  displayName: z.string().trim().min(1, 'Add a display name.').max(60, 'Keep your name under 60 characters.'),
  company: z.enum(['mm', 'db', 'tk'], { message: 'Pick your company.' }),
  department: z.enum(DEPARTMENTS, { message: 'Pick a department.' }),
  jobTitle: z.string().trim().max(80, 'Keep the job title under 80 characters.').optional(),
});

/** Input is untrusted (it comes from the browser), so it's typed loosely and validated here. */
export async function saveRole(input: { displayName: string; company: string; department: string; jobTitle?: string }): Promise<ActionResult> {
  const parsed = Role.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? 'Check the form.' };
  const { supabase, user } = await session();
  const { displayName, department, jobTitle } = parsed.data;
  // The HRMS list wins over the form (the picker is locked then anyway).
  const company = companyFromHr((await peopleStore().get(user.email ?? ''))?.company) ?? parsed.data.company;
  const { error } = await supabase
    .from('profiles')
    .update({ display_name: displayName, company, department, job_title: jobTitle || null })
    .eq('user_id', user.id);
  if (error) return { ok: false, error: 'Couldn’t save. Please try again.' };
  await bumpStep(1);
  return { ok: true };
}

function teamError(message: string | undefined): string {
  const code = Object.keys(TEAM_ERRORS).find((k) => message?.includes(k));
  return code ? TEAM_ERRORS[code] : 'Couldn’t join that team. Please try again.';
}

export async function joinTeam(teamId: string, code?: string): Promise<ActionResult> {
  if (!/^[\w-]{1,64}$/.test(teamId)) return { ok: false, error: TEAM_ERRORS.team_not_found };
  const { supabase } = await session();
  const { data, error } = await supabase.rpc('join_team', { p_team_id: teamId, p_code: code?.trim() || null });
  if (error) return { ok: false, error: teamError(error.message) };
  await bumpStep(2);
  return { ok: true, teamId: typeof data === 'string' ? data : teamId };
}

export async function joinByCode(code: string): Promise<ActionResult> {
  const clean = code.trim();
  if (!clean || clean.length > 32) return { ok: false, error: TEAM_ERRORS.bad_code };
  const { supabase } = await session();
  const { data, error } = await supabase.rpc('join_team_by_code', { p_code: clean });
  if (error) return { ok: false, error: teamError(error.message) };
  await bumpStep(2);
  return { ok: true, teamId: typeof data === 'string' ? data : null };
}

export async function skipTeam(): Promise<ActionResult> {
  const { supabase } = await session();
  const { error } = await supabase.rpc('leave_team');
  if (error) return { ok: false, error: teamError(error.message) };
  await bumpStep(2);
  return { ok: true, teamId: null };
}

/** onboarded = true only once role and team steps are both saved. */
export async function finishOnboarding(avatarId: number): Promise<ActionResult> {
  if (!Number.isInteger(avatarId) || avatarId < 0 || avatarId > 47) return { ok: false, error: 'Pick an avatar.' };
  const { supabase, user } = await session();
  const { data } = await supabase.from('profiles').select('onboarding_step').eq('user_id', user.id).maybeSingle();
  if ((data?.onboarding_step ?? 0) < 2) return { ok: false, error: 'Finish your role and team first.' };
  const { error } = await supabase.from('profiles').update({ avatar_id: avatarId, onboarded: true, onboarding_step: 3 }).eq('user_id', user.id);
  if (error) return { ok: false, error: 'Couldn’t save. Please try again.' };
  return { ok: true };
}
