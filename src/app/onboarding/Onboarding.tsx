'use client';
import { AnimatePresence, m as motion } from 'framer-motion';
import { useEffect, useMemo, useState, useTransition, type ReactNode } from 'react';
import { Avatar } from '@/components/Avatar';
import { Mascot, type MascotPose } from '@/components/Mascot';
import { SITE } from '@/lib/event';
import { COMPANIES, firstName, type CompanyCode, type OnboardingProfile, type OnboardingTeam } from '@/lib/onboarding';
import { DEPARTMENTS } from '@/lib/types';
import type { ActionResult } from './actions';

export interface OnboardingActions {
  saveRole: (input: { displayName: string; company: CompanyCode; department: string; jobTitle?: string }) => Promise<ActionResult>;
  joinTeam: (teamId: string, code?: string) => Promise<ActionResult>;
  joinByCode: (code: string) => Promise<ActionResult>;
  skipTeam: () => Promise<ActionResult>;
  finish: (avatarId: number) => Promise<ActionResult>;
}

type Screen = 'role' | 'team' | 'look' | 'done';
const AVATAR_COUNT = 48;

interface OnboardingProps {
  profile: OnboardingProfile;
  teams: OnboardingTeam[];
  actions: OnboardingActions;
  next: string;
}

export function Onboarding({ profile, teams, actions, next }: OnboardingProps) {
  const [screen, setScreen] = useState<Screen>(profile.step >= 2 ? 'look' : profile.step === 1 ? 'team' : 'role');
  const [name, setName] = useState(profile.displayName);
  const [company, setCompany] = useState<CompanyCode | null>(profile.company);
  const [department, setDepartment] = useState<string | null>(profile.department);
  const [jobTitle, setJobTitle] = useState(profile.jobTitle);
  const [teamId, setTeamId] = useState<string | null>(profile.teamId);
  const [avatarId, setAvatarId] = useState(profile.avatarId);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const run = (fn: () => Promise<ActionResult>, onOk: (r: Extract<ActionResult, { ok: true }>) => void) => {
    setError(null);
    start(async () => {
      const r = await fn();
      if (r.ok) onOk(r);
      else setError(r.error);
    });
  };

  const beat: { pose: MascotPose; line: string } = error
    ? { pose: 'nope', line: 'Hmm, that didn’t work.' }
    : screen === 'role'
      ? { pose: 'wave', line: `Nice to meet you, ${firstName(name) || 'friend'}!` }
      : screen === 'team'
        ? { pose: 'point', line: 'Pick your crew. Together you’ll break the Guardian.' }
        : screen === 'look'
          ? { pose: 'idle', line: 'Last thing: pick your look!' }
          : { pose: 'thumbs', line: 'You’re in!' };

  if (screen === 'done') return <Celebration avatarId={avatarId} next={next} />;

  return (
    <div className="mx-auto grid max-w-5xl gap-10 px-4 py-10 md:grid-cols-[minmax(0,1fr)_220px] md:py-16">
      <div className="min-w-0">
        <Progress screen={screen} />
        <div className="mt-2 flex items-start justify-between gap-4 md:block">
          <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">
            {screen === 'role' ? 'Your role' : screen === 'team' ? 'Your team' : 'Your look'}
          </h1>
          <div className="-mt-6 w-[72px] shrink-0 md:hidden" aria-hidden>
            <Mascot pose={beat.pose} size={72} />
          </div>
        </div>

        <AnimatePresence mode="wait">
          <motion.div key={screen} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 }} transition={{ duration: 0.2 }}>
            {screen === 'role' && (
              <RoleStep
                email={profile.email}
                name={name}
                setName={setName}
                company={company}
                companyLocked={profile.companyLocked}
                setCompany={setCompany}
                department={department}
                setDepartment={setDepartment}
                jobTitle={jobTitle}
                setJobTitle={setJobTitle}
                error={error}
                pending={pending}
                onContinue={() =>
                  company && department
                    ? run(() => actions.saveRole({ displayName: name, company, department, jobTitle }), () => setScreen('team'))
                    : setError(!company ? 'Pick your company.' : 'Pick a department.')
                }
              />
            )}
            {screen === 'team' && (
              <TeamStep
                teams={teams}
                currentTeamId={teamId}
                error={error}
                pending={pending}
                onJoin={(id, code) => run(() => actions.joinTeam(id, code), (r) => (setTeamId(r.teamId ?? id), setScreen('look')))}
                onCode={(code) => run(() => actions.joinByCode(code), (r) => (setTeamId(r.teamId ?? null), setScreen('look')))}
                onSkip={() => run(() => actions.skipTeam(), () => (setTeamId(null), setScreen('look')))}
                onBack={() => (setError(null), setScreen('role'))}
              />
            )}
            {screen === 'look' && (
              <LookStep
                avatarId={avatarId}
                setAvatarId={setAvatarId}
                teamName={teams.find((t) => t.id === teamId)?.name ?? null}
                error={error}
                pending={pending}
                onBack={() => (setError(null), setScreen('team'))}
                onFinish={() => run(() => actions.finish(avatarId), () => setScreen('done'))}
              />
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      <aside className="hidden md:block" aria-hidden>
        <div className="sticky top-24 pt-24">
          <Mascot pose={beat.pose} size={150} bubble={beat.line} bubbleSide="left" trackPointer />
        </div>
      </aside>
    </div>
  );
}

function Progress({ screen }: { screen: Screen }) {
  const label = screen === 'role' ? 'Step 1 of 2' : screen === 'team' ? 'Step 2 of 2' : 'Almost there';
  const filled = screen === 'role' ? 1 : 2;
  return (
    <div>
      <p className="text-xs font-medium uppercase tracking-wide text-muted">{label}</p>
      <div className="mt-2 flex w-40 gap-1.5" aria-hidden>
        {[0, 1].map((i) => (
          <span key={i} className={`h-1 flex-1 rounded-full ${i < filled ? 'bg-accent-line' : 'bg-line'}`} />
        ))}
      </div>
    </div>
  );
}

/** Errors render next to the action that caused them, so they're on screen on mobile. */
function ErrorNote({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <p role="alert" className="rounded-xl border border-danger/40 bg-danger/10 px-4 py-3 text-sm">
      {error}
    </p>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div>
      <p className="text-sm font-semibold">{label}</p>
      {hint && <p className="text-xs text-muted">{hint}</p>}
      <div className="mt-2">{children}</div>
    </div>
  );
}

const inputCls = 'block h-12 w-full rounded-xl border border-line bg-card px-4 text-base outline-none focus:border-ink';
const primaryCls = 'h-12 rounded-xl bg-ink px-6 font-semibold text-bg transition-opacity disabled:opacity-50';

interface RoleStepProps {
  email: string;
  name: string;
  setName: (v: string) => void;
  company: CompanyCode | null;
  companyLocked: boolean;
  setCompany: (v: CompanyCode) => void;
  department: string | null;
  setDepartment: (v: string) => void;
  jobTitle: string;
  setJobTitle: (v: string) => void;
  error: string | null;
  pending: boolean;
  onContinue: () => void;
}

function RoleStep(p: RoleStepProps) {
  return (
    <form
      className="mt-8 space-y-8"
      onSubmit={(e) => {
        e.preventDefault();
        p.onContinue();
      }}
    >
      <Field label="Display name" hint={`Shown on the ladder · signed in as ${p.email}`}>
        <input value={p.name} onChange={(e) => p.setName(e.target.value)} required maxLength={60} autoComplete="name" className={inputCls} aria-label="Display name" />
      </Field>

      <fieldset>
        <legend className="text-sm font-semibold">Company{p.companyLocked && <span className="ml-2 text-xs font-normal text-muted">From the HR list</span>}</legend>
        <div className="mt-2 inline-grid grid-cols-2 rounded-xl bg-surface p-1">
          {COMPANIES.map((c) => (
            <label key={c.code} className={p.companyLocked ? 'cursor-default' : 'cursor-pointer'}>
              <input type="radio" name="company" className="peer sr-only" checked={p.company === c.code} disabled={p.companyLocked && p.company !== c.code} onChange={() => p.setCompany(c.code)} />
              <span className="block rounded-lg px-5 py-2 text-center text-sm text-muted transition-colors peer-checked:bg-card peer-checked:font-semibold peer-checked:text-ink peer-checked:shadow-sm peer-focus-visible:outline-2 peer-focus-visible:outline-ink">
                {c.short} <span className="hidden text-xs font-normal sm:inline">· {c.full}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="text-sm font-semibold">Department / function</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {DEPARTMENTS.map((d) => (
            <label key={d} className="cursor-pointer">
              <input type="radio" name="department" className="peer sr-only" checked={p.department === d} onChange={() => p.setDepartment(d)} />
              <span className="inline-block rounded-full border border-line px-4 py-2 text-sm transition-colors peer-checked:border-ink peer-checked:bg-ink peer-checked:text-bg peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ink">
                {d}
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <Field label="Role / job title" hint="Optional">
        <input value={p.jobTitle} onChange={(e) => p.setJobTitle(e.target.value)} maxLength={80} placeholder="e.g. Data Analyst" className={inputCls} aria-label="Role or job title" />
      </Field>

      <ErrorNote error={p.error} />
      <button type="submit" disabled={p.pending} className={primaryCls}>
        {p.pending ? 'Saving…' : 'Continue'}
      </button>
    </form>
  );
}

interface TeamStepProps {
  teams: OnboardingTeam[];
  currentTeamId: string | null;
  error: string | null;
  pending: boolean;
  onJoin: (teamId: string, code?: string) => void;
  onCode: (code: string) => void;
  onSkip: () => void;
  onBack: () => void;
}

function TeamStep({ teams, currentTeamId, error, pending, onJoin, onCode, onSkip, onBack }: TeamStepProps) {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string | null>(currentTeamId);
  const [code, setCode] = useState('');
  const [looseCode, setLooseCode] = useState('');
  const shown = useMemo(() => teams.filter((t) => t.name.toLowerCase().includes(query.trim().toLowerCase())), [teams, query]);
  const pick = teams.find((t) => t.id === selected) ?? null;

  return (
    <div className="mt-8 space-y-6">
      <p className="text-muted">Organisers have set up the teams. Join yours, or skip and they’ll place you.</p>
      <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search teams" aria-label="Search teams" className={inputCls} />

      {shown.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line px-5 py-8 text-sm text-muted">No teams match “{query}”.</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {shown.map((t) => {
            const full = t.memberCount >= t.maxMembers && t.id !== currentTeamId;
            const isPicked = selected === t.id;
            return (
              <li key={t.id}>
                <button
                  type="button"
                  disabled={full}
                  aria-pressed={isPicked}
                  onClick={() => (setSelected(t.id), setCode(''))}
                  className={`flex w-full items-center gap-3 rounded-2xl border p-4 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                    isPicked ? 'border-accent-line bg-accent/10' : 'border-line bg-card hover:border-ink/30'
                  }`}
                >
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2 font-semibold">
                      <span className="truncate">{t.name}</span>
                      {t.requiresCode && <LockIcon />}
                    </span>
                    <span className="mt-2 flex items-center gap-2">
                      <span className="flex -space-x-2" aria-hidden>
                        {t.memberAvatars.slice(0, 5).map((a, i) => (
                          <span key={i} className="grid size-7 place-items-center overflow-hidden rounded-full bg-surface ring-2 ring-card">
                            <Avatar id={a} size={24} />
                          </span>
                        ))}
                      </span>
                      <span className="text-xs tabular-nums text-muted">
                        {t.memberCount}/{t.maxMembers}
                        {full && ' · Full'}
                        {t.id === currentTeamId && ' · Your team'}
                      </span>
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {pick && (
        <div className="flex flex-col gap-3 rounded-2xl bg-surface p-4 sm:flex-row sm:items-center">
          {pick.requiresCode && (
            <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Team code" aria-label={`Code for ${pick.name}`} className={`${inputCls} sm:max-w-48`} />
          )}
          <button type="button" disabled={pending || (pick.requiresCode && !code.trim())} onClick={() => onJoin(pick.id, code)} className={primaryCls}>
            {pending ? 'Joining…' : `Join ${pick.name}`}
          </button>
        </div>
      )}

      <ErrorNote error={error} />

      <details className="text-sm">
        <summary className="cursor-pointer font-medium">Have a team code?</summary>
        <div className="mt-3 flex gap-2">
          <input value={looseCode} onChange={(e) => setLooseCode(e.target.value)} placeholder="e.g. BEAT42" aria-label="Team code" className={`${inputCls} max-w-48`} />
          <button type="button" disabled={pending || !looseCode.trim()} onClick={() => onCode(looseCode)} className="h-12 rounded-xl border border-line px-5 font-medium disabled:opacity-50">
            Join
          </button>
        </div>
      </details>

      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-line pt-5 text-sm">
        <button type="button" onClick={onBack} className="text-muted hover:text-ink">
          ← Back
        </button>
        <button type="button" disabled={pending} onClick={onSkip} className="font-medium underline underline-offset-4 disabled:opacity-50">
          I don’t have a team yet
        </button>
      </div>
    </div>
  );
}

interface LookStepProps {
  avatarId: number;
  setAvatarId: (v: number) => void;
  teamName: string | null;
  error: string | null;
  pending: boolean;
  onBack: () => void;
  onFinish: () => void;
}

function LookStep({ avatarId, setAvatarId, teamName, error, pending, onBack, onFinish }: LookStepProps) {
  return (
    <div className="mt-8 space-y-6">
      <div className="flex items-center gap-5 rounded-2xl bg-surface p-5">
        <Avatar id={avatarId} mood="celebrate" size={72} />
        <div>
          <p className="font-semibold">This is you on the ladder.</p>
          <p className="text-sm text-muted">{teamName ? `Crew: ${teamName}` : 'No team yet: organisers will place you.'}</p>
        </div>
      </div>
      <div className="flex items-baseline justify-between">
        <p className="text-sm font-semibold">Pick an avatar</p>
        <button type="button" onClick={() => setAvatarId(Math.floor(Math.random() * AVATAR_COUNT))} className="text-sm text-muted underline underline-offset-4 hover:text-ink">
          Surprise me
        </button>
      </div>
      <div role="radiogroup" aria-label="Avatar" className="grid grid-cols-6 gap-2 sm:grid-cols-8">
        {Array.from({ length: AVATAR_COUNT }, (_, id) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={avatarId === id}
            aria-label={`Avatar ${id + 1}`}
            onClick={() => setAvatarId(id)}
            className={`grid aspect-square place-items-center rounded-xl border-2 transition-colors ${avatarId === id ? 'border-accent-line bg-accent/15' : 'border-transparent bg-card'}`}
          >
            <Avatar id={id} size={34} />
          </button>
        ))}
      </div>
      <ErrorNote error={error} />
      <div className="flex items-center gap-6">
        <button type="button" disabled={pending} onClick={onFinish} className={primaryCls}>
          {pending ? 'Saving…' : 'Finish'}
        </button>
        <button type="button" onClick={onBack} className="text-sm text-muted hover:text-ink">
          ← Back
        </button>
      </div>
    </div>
  );
}

const CONFETTI = ['#C7F064', '#A9C7E8', '#F1D58C', '#EFA9B9', '#B7DCAE', '#D7C3EB'];

function Celebration({ avatarId, next }: { avatarId: number; next: string }) {
  useEffect(() => {
    // Full navigation so the server layout re-checks `onboarded`.
    const t = setTimeout(() => window.location.assign(next), 2200);
    return () => clearTimeout(t);
  }, [next]);
  return (
    <div className="relative grid min-h-[80dvh] place-items-center overflow-hidden px-4 text-center">
      <div aria-hidden className="pointer-events-none absolute inset-0">
        {Array.from({ length: 18 }, (_, i) => (
          <span
            key={i}
            className="confetti-piece absolute top-0 block h-2.5 w-1.5 rounded-sm"
            style={{ left: `${(i * 53) % 100}%`, background: CONFETTI[i % CONFETTI.length], animationDelay: `${(i % 6) * 0.12}s` }}
          />
        ))}
      </div>
      <div>
        <div className="mx-auto flex items-end justify-center gap-2">
          <Mascot pose="thumbs" size={130} />
          <Avatar id={avatarId} mood="celebrate" size={64} />
        </div>
        <h1 className="mt-6 text-4xl font-semibold tracking-tight">You’re in!</h1>
        <p className="mt-2 text-muted">See you on the ladder. Taking you to {SITE.name}…</p>
      </div>
    </div>
  );
}

function LockIcon() {
  return (
    <svg viewBox="0 0 16 16" width="13" height="13" aria-label="Code required" role="img" className="shrink-0 text-muted">
      <rect x="3" y="7" width="10" height="7" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" fill="none" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}
