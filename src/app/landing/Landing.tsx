'use client';
import { m as motion, useReducedMotion } from 'framer-motion';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { BeatGlyph } from '@/components/Beat';
import { Mascot, type MascotPose } from '@/components/Mascot';
import { DAYS, PARTS, SITE, formatDate } from '@/lib/event';
import { DISABLED_MESSAGE } from '@/lib/auth';

const LINES = ['Ready to beat the bot?', 'Prompt to proficient!', 'I promise I don’t bite… much.'];

/** ?error= codes from redirects (the form shows the server's own message for everything else). */
const ERRORS: Record<string, string> = {
  domain: 'That email isn’t on the AI Week list. Ask an organiser to add you.',
  denied: 'Please sign in to continue.',
  disabled: DISABLED_MESSAGE,
};
const PASSWORD_MIN = 8;

/**
 * Anchor of Beat on the final "k", in em so it scales with the title. Tuned against Geist 900:
 * the elbow rests on the top of the k's upper arm (x-height), feet on the baseline.
 */
const ANCHOR = { left: '0.36em', bottom: '-0.09em', width: '0.82em' } as const;

export function Landing({ error, next, initialMode = 'login' }: { error: string | null; next: string; initialMode?: 'login' | 'register' }) {
  const reduce = useReducedMotion() ?? false;
  const button = useRef<HTMLButtonElement>(null);
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [formError, setFormError] = useState<string | null>(error ? (ERRORS[error] ?? ERRORS.denied) : null);
  const [pose, setPose] = useState<MascotPose>(error === 'domain' ? 'nope' : 'lean');
  const [bubble, setBubble] = useState<string | null>(error === 'domain' ? 'Company accounts only!' : null);
  const [hovering, setHovering] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const settle = (ms: number) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      setPose('lean');
      setBubble(null);
    }, ms);
  };
  useEffect(() => {
    if (error === 'domain') settle(2600);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [error]);

  const onMascot = () => {
    setPose('wave');
    setBubble(LINES[Math.floor(Math.random() * LINES.length)]);
    settle(2400);
  };

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFormError(null);
    setLeaving(true);
    try {
      const res = await fetch('/api/auth', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: mode, email, password, next }) });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setLeaving(false);
        setFormError(body?.error?.message ?? 'Something went wrong. Please try again.');
        if (body?.error?.code === 'not_listed') {
          setPose('nope');
          setBubble('Not on my list!');
          settle(2600);
        }
        return;
      }
      setTimeout(() => window.location.assign(body.next ?? '/'), reduce ? 0 : 400);
    } catch {
      setLeaving(false);
      setFormError('We couldn’t reach the server. Check your connection and try again.');
    }
  };

  const shownPose: MascotPose = leaving ? 'thumbs' : hovering ? 'point' : pose;
  const shownBubble = leaving ? 'See you inside!' : hovering ? 'Sign in to join the game!' : bubble;
  const first = DAYS[0];
  const last = DAYS[DAYS.length - 1];

  return (
    <div data-theme="dark" className="flex min-h-dvh flex-col bg-bg text-ink">
      <header className="px-5 pt-5 sm:px-8 sm:pt-7">
        <span className="flex items-center gap-2 text-sm font-semibold">
          <BeatGlyph className="text-accent-line" />
          {SITE.name}
        </span>
      </header>

      <main className="flex flex-1 flex-col items-center justify-center px-4 pb-10 text-center">
        <motion.h1
          aria-label={SITE.name}
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: 'easeOut' }}
          className="relative -ml-[0.3em] font-black leading-[0.9] tracking-[-0.045em] text-[clamp(64px,18vw,180px)]"
        >
          AI Wee
          <span className="relative inline-block">
            k
            <span className="absolute" style={ANCHOR}>
              <Mascot
                pose={shownPose}
                size="100%"
                bubble={shownBubble}
                trackPointer
                glanceAt={button}
                entrance
                onClick={onMascot}
              />
            </span>
          </span>
        </motion.h1>

        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.5, delay: 0.25 }}
          className="mt-6 flex flex-col items-center"
        >
          <p className="text-sm font-medium text-muted">{SITE.subtitle}</p>
          <p className="mt-4 max-w-md text-lg">{SITE.tagline}</p>
          <p className="mt-1 text-sm tabular-nums text-muted">
            {formatDate(first.date, { day: 'numeric', month: 'short' })} – {formatDate(last.date, { day: 'numeric', month: 'short', year: 'numeric' })}
          </p>

          <form onSubmit={onSubmit} className="mt-8 w-full max-w-sm text-left" aria-busy={leaving}>
            <div role="tablist" aria-label="Sign in or create an account" className="mb-4 grid grid-cols-2 rounded-full border border-line p-1 text-sm">
              {(['login', 'register'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="tab"
                  aria-selected={mode === m}
                  onClick={() => {
                    setMode(m);
                    setFormError(null);
                  }}
                  className={`h-9 rounded-full font-medium transition-colors ${mode === m ? 'bg-accent text-accent-ink' : 'text-muted hover:text-ink'}`}
                >
                  {m === 'login' ? 'Sign in' : 'First time? Register'}
                </button>
              ))}
            </div>
            <label className="block text-sm">
              <span className="text-muted">Work email</span>
              <input
                type="email"
                required
                autoComplete="email"
                inputMode="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 h-11 w-full rounded-xl border border-line bg-transparent px-3 text-base text-ink outline-none focus:border-accent-line"
              />
            </label>
            <label className="mt-3 block text-sm">
              <span className="text-muted">{mode === 'register' ? `Choose a password (${PASSWORD_MIN}+ characters)` : 'Password'}</span>
              <input
                type="password"
                required
                minLength={PASSWORD_MIN}
                maxLength={72}
                autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 h-11 w-full rounded-xl border border-line bg-transparent px-3 text-base text-ink outline-none focus:border-accent-line"
              />
            </label>
            {formError && (
              <p role="alert" className="mt-3 rounded-xl border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-ink">
                {formError}
              </p>
            )}
            <button
              ref={button}
              type="submit"
              disabled={leaving}
              onPointerEnter={() => setHovering(true)}
              onPointerLeave={() => setHovering(false)}
              onFocus={() => setHovering(true)}
              onBlur={() => setHovering(false)}
              className="mt-4 h-11 w-full rounded-full bg-accent font-semibold text-accent-ink transition-opacity hover:opacity-90 disabled:opacity-60"
            >
              {leaving ? 'One moment…' : mode === 'login' ? 'Sign in' : 'Create my account'}
            </button>
            <p className="mt-3 text-center text-xs text-muted">
              {mode === 'login' ? 'Forgot your password? Ask an organiser to reset it.' : 'Only people on the AI Week list can register.'}
            </p>
          </form>
        </motion.div>
      </main>

      <footer className="px-4 pb-6 text-center text-xs text-muted">
        <ol className="mx-auto flex max-w-xl flex-wrap items-center justify-center gap-x-3 gap-y-1">
          {PARTS.map((p, i) => (
            <li key={p.id} className="flex items-center gap-3">
              {i > 0 && <span aria-hidden>·</span>}
              <span>
                <span className="font-semibold text-ink">{p.label}</span> {p.blurb}
              </span>
            </li>
          ))}
        </ol>
        <p className="mt-2">{SITE.contact}</p>
      </footer>
    </div>
  );
}
