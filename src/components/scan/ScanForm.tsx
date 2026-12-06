'use client';
// Booth scan form: work email, three big adoption buttons, optional comment. Remembers the email on this phone
// so a manager scanning several booths types it once.
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { m as motion, useReducedMotion } from 'framer-motion';
import type { ScanChoice } from '@/lib/scans/model';

interface Props {
  solution: { id: string; name: string; description: string; team: string };
  token: string;
}
interface Result {
  points: number;
  repeat: boolean;
  vpName: string | null;
  solutionName: string;
}

const CHOICES: readonly { id: ScanChoice; label: string; style: string }[] = [
  { id: 'adopt', label: 'Adopt', style: 'border-accent-line' },
  { id: 'adopt_changes', label: 'Adopt with changes', style: 'border-line' },
  { id: 'no', label: 'Do not adopt', style: 'border-line' },
];
const EMAIL_KEY = 'aiweek-scan-email';
const COMMENT_MAX = 200;

export function ScanForm({ solution, token }: Props) {
  const [email, setEmail] = useState('');
  const [choice, setChoice] = useState<ScanChoice | null>(null);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  // One key per intended submit: a network retry reuses it, so the server answers the same way.
  const key = useRef<string>('');

  useEffect(() => {
    setEmail(localStorage.getItem(EMAIL_KEY) ?? '');
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!choice) return setError('Pick Adopt, Adopt with changes or Do not adopt.');
    setBusy(true);
    setError(null);
    key.current ||= crypto.randomUUID();
    try {
      const res = await fetch('/api/scan', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ solutionId: solution.id, token, email, choice, comment, key: key.current }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setError(body?.error?.message ?? 'Something went wrong. Try again.');
        if (res.status !== 429 && res.status < 500) key.current = ''; // fixed input = a new submit
        return;
      }
      localStorage.setItem(EMAIL_KEY, email.trim());
      setResult(body as Result);
    } catch {
      setError('No connection. Check your signal and tap Send again.');
    } finally {
      setBusy(false);
    }
  }

  if (result) return <Thanks result={result} />;

  return (
    <form onSubmit={submit} className="mt-4 flex flex-1 flex-col">
      <h1 className="text-2xl font-semibold leading-tight">{solution.name}</h1>
      {solution.team && <p className="mt-1 text-sm text-muted">{solution.team}</p>}
      {solution.description && <p className="mt-3 text-base">{solution.description}</p>}

      <label className="mt-7 block text-sm font-medium" htmlFor="scan-email">
        Your work email
      </label>
      <input
        id="scan-email"
        type="email"
        inputMode="email"
        autoComplete="email"
        required
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        className="mt-2 h-12 w-full rounded-xl border border-line bg-card px-4 text-base"
        placeholder="name@mediamint.com"
      />

      <fieldset className="mt-6">
        <legend className="text-sm font-medium">Should your team adopt this?</legend>
        <div className="mt-2 grid gap-3">
          {CHOICES.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-pressed={choice === c.id}
              onClick={() => setChoice(c.id)}
              className={`h-14 rounded-2xl border-2 text-lg font-semibold transition-colors ${choice === c.id ? 'border-ink bg-ink text-bg' : `${c.style} bg-card`}`}
            >
              {c.label}
            </button>
          ))}
        </div>
      </fieldset>

      <label className="mt-6 block text-sm font-medium" htmlFor="scan-comment">
        One line for the team <span className="font-normal text-muted">(optional)</span>
      </label>
      <input
        id="scan-comment"
        maxLength={COMMENT_MAX}
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        className="mt-2 h-12 w-full rounded-xl border border-line bg-card px-4 text-base"
        placeholder="What would you use it for?"
      />

      {error && (
        <p role="alert" className="mt-4 text-danger">
          {error}
        </p>
      )}
      <button type="submit" disabled={busy} className="mt-6 h-14 rounded-2xl bg-accent text-lg font-semibold text-accent-ink disabled:opacity-50">
        {busy ? 'Sending…' : 'Send'}
      </button>
    </form>
  );
}

function Thanks({ result }: { result: Result }) {
  const reduce = useReducedMotion() ?? false;
  const headline = result.repeat
    ? 'Updated. Thanks!'
    : result.vpName
      ? `Thanks! ${result.points} points for ${result.vpName}’s team`
      : 'Thanks! Your points are saved';
  const note = result.repeat
    ? 'You had already scanned this booth, so we saved your new answer. Points count once per booth.'
    : result.vpName
      ? `Your feedback on ${result.solutionName} is in.`
      : 'We couldn’t match you to a VP yet. Your points will count for your VP as soon as HR records are fixed.';
  return (
    <div className="relative mt-10 text-center" role="status">
      {!result.repeat && !reduce && <Burst />}
      <motion.div initial={reduce ? false : { scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 16 }} className="text-6xl" aria-hidden>
        {result.repeat ? '✅' : '🎉'}
      </motion.div>
      <h1 className="mt-4 text-2xl font-semibold">{headline}</h1>
      <p className="mt-2 text-muted">{note}</p>
      <p className="mt-8 text-sm text-muted">You can close this page.</p>
    </div>
  );
}

const DOTS = Array.from({ length: 18 }, (_, i) => i);
function Burst() {
  return (
    <div className="pointer-events-none absolute inset-x-0 top-8 flex justify-center" aria-hidden>
      {DOTS.map((i) => {
        const angle = (i / DOTS.length) * Math.PI * 2;
        return (
          <motion.span
            key={i}
            className={`absolute h-2.5 w-2.5 rounded-full ${i % 3 === 0 ? 'bg-accent' : i % 3 === 1 ? 'bg-you' : 'bg-ink'}`}
            initial={{ x: 0, y: 0, opacity: 1 }}
            animate={{ x: Math.cos(angle) * 120, y: Math.sin(angle) * 90, opacity: 0 }}
            transition={{ duration: 0.9, ease: 'easeOut' }}
          />
        );
      })}
    </div>
  );
}
