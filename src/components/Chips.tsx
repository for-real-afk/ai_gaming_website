// Part chip (See / Learn / Play / Adopt) and audience badge, shared by every schedule view.
import { AUDIENCE_LABEL, PART_LABEL } from '@/lib/event';
import type { Audience, Part } from '@/lib/types';

const PART_STYLE: Record<Part, string> = {
  see: 'bg-[#e8f0ff] text-[#1d3f8a] dark:bg-[#1d2a44] dark:text-[#a9c4ff]',
  learn: 'bg-[#fff1dc] text-[#7a4a00] dark:bg-[#3a2a12] dark:text-[#ffcf8a]',
  play: 'bg-accent/25 text-ink',
  adopt: 'bg-[#e6f6ec] text-[#1f5c36] dark:bg-[#15301f] dark:text-[#9fe0b4]',
};

export function PartChip({ part }: { part: Part | null }) {
  if (!part) return null;
  return <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${PART_STYLE[part]}`}>{PART_LABEL[part]}</span>;
}

export function AudienceBadge({ audience }: { audience: Audience }) {
  return <span className="rounded-full border border-line px-2 py-0.5 text-xs text-muted">{AUDIENCE_LABEL[audience]}</span>;
}
