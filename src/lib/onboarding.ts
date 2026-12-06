// Onboarding config + helpers (client-safe).
import { SITE } from './event';

export type CompanyCode = 'mm' | 'db' | 'tk';

export const COMPANIES: readonly { code: CompanyCode; short: string; full: string }[] = [
  { code: 'mm', short: SITE.partners[0].short, full: SITE.partners[0].full },
  { code: 'db', short: SITE.partners[1].short, full: SITE.partners[1].full },
  { code: 'tk', short: SITE.partners[2].short, full: SITE.partners[2].full },
];

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/**
 * The player's company from the HRMS allowlist (people.company, free text such as "MediaMint Pvt Ltd"): the one
 * company whose official name appears in it. None or more than one = null (the player picks). Never from the email.
 */
export function companyFromHr(name: string | null | undefined): CompanyCode | null {
  const text = squash(name ?? '');
  if (!text) return null;
  const hits = COMPANIES.filter((c) => text.includes(squash(c.full)));
  return hits.length === 1 ? hits[0].code : null;
}

/** Steps: 0 = nothing saved, 1 = role saved, 2 = team decided, then the avatar/finish screen sets onboarded. */
export type OnboardingStep = 0 | 1 | 2;

export interface OnboardingTeam {
  id: string;
  name: string;
  avatarId: number;
  memberCount: number;
  maxMembers: number;
  requiresCode: boolean;
  memberAvatars: number[];
}

export interface OnboardingProfile {
  email: string;
  displayName: string;
  company: CompanyCode | null;
  /** The company came from the HRMS list: shown, not editable (saveRole enforces it too). */
  companyLocked: boolean;
  department: string | null;
  jobTitle: string;
  teamId: string | null;
  avatarId: number;
  step: OnboardingStep;
}

export const TEAM_ERRORS: Record<string, string> = {
  team_full: 'That team is full. Pick another, or ask an organiser.',
  bad_code: 'That team code didn’t match. Check it with your team.',
  team_locked: 'Teams are locked now that team games have started. Ask an organiser to move you.',
  team_not_found: 'That team no longer exists.',
};

export const firstName = (name: string): string => name.trim().split(/\s+/)[0] ?? '';
