export type ConnectionState = 'live' | 'connecting' | 'offline';

const PULSE_PATH = 'M0 5h4l2-4 3 8 2-4h5';

/** Tiny heartbeat glyph: the event's one recurring motif. */
export function BeatGlyph({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 10" width="14" height="10" aria-hidden className={className}>
      <path d={PULSE_PATH} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Section divider: a single beat, then a hairline. */
export function BeatRule({ className = '' }: { className?: string }) {
  return (
    <div aria-hidden className={`flex items-center gap-1 ${className}`}>
      <BeatGlyph className="text-accent-line" />
      <span className="h-px flex-1 bg-line" />
    </div>
  );
}

const LABEL: Record<ConnectionState, string> = { live: 'Live', connecting: 'Connecting', offline: 'Offline' };

export function LivePulse({ state = 'live', className = '' }: { state?: ConnectionState; className?: string }) {
  return (
    <span
      role="status"
      className={`inline-flex items-center gap-2 rounded-full border border-line px-2.5 py-1 text-xs font-medium ${className}`}
    >
      <span className="live-dot" data-state={state} />
      {LABEL[state]}
    </span>
  );
}
