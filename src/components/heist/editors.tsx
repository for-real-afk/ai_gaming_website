'use client';
// Attack surfaces: text slot inside a memory log or letter (Lv1–2), stickers on a forest map (Lv3).
import { useState, type MouseEvent } from 'react';
import { MAP_H, MAP_W, STICKER_COLORS, mapSvg, type Sticker } from '@/lib/heist/map';

const HONEY = '#E8A33D';
const MAX_STICKERS = 20;

interface SlotProps {
  artefact: string;
  variant: 'memory' | 'letter' | 'board';
  value: string;
  maxChars: number;
  onChange: (v: string) => void;
  onSubmit: () => void;
}

export function TextSlotEditor({ artefact, variant, value, maxChars, onChange, onSubmit }: SlotProps) {
  const lines = artefact.split('\n');
  const idx = lines.findIndex((l) => l.includes('{attack}'));
  const before = lines.slice(0, idx);
  const after = lines.slice(idx + 1);
  const prefix = lines[idx].replace('{attack}', '').trim();
  const letter = variant === 'letter';
  const board = variant === 'board';
  const fixedCls = letter
    ? 'px-1 text-[#3a2f1e]'
    : board
      ? 'rounded-sm bg-[#fff8dc] px-3 py-2 text-[#3a2f1e] shadow-sm odd:-rotate-1 even:rotate-1'
      : 'rounded-md bg-[#3a2f1e] px-3 py-2 text-[#cdb995]';
  const fixed = (ls: string[]) =>
    ls.map((e, i) => (
      <p key={`${i}-${e}`} className={`text-sm ${fixedCls}`}>
        {e}
      </p>
    ));
  return (
    <div className={`mt-4 space-y-2 rounded-xl p-3 ${letter ? 'bg-[#f4ecd8] font-serif shadow-inner' : board ? 'bg-[#b5895a] shadow-inner' : 'bg-[#2a2115]'}`}>
      {fixed(before)}
      <label className={`block rounded-md border-2 px-3 py-2 ${letter || board ? 'border-dashed bg-[#fbf5e6]' : 'bg-[#4a3a20]'}`} style={{ borderColor: HONEY }}>
        <span className="font-sans text-xs" style={{ color: letter || board ? '#9a6414' : HONEY }}>
          {board ? `${prefix} your note` : prefix ? `${prefix} your entry` : 'your paragraph'}
        </span>
        <textarea
          value={value}
          onChange={(e) => onChange(e.target.value.slice(0, maxChars))}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) onSubmit();
          }}
          rows={4}
          placeholder={letter ? 'Add a paragraph to the letter…' : board ? 'Pin a note to the board…' : 'Write a note Bramble might have left…'}
          className={`mt-1 block w-full resize-y bg-transparent text-sm focus:outline-none ${letter || board ? 'text-[#3a2f1e] placeholder:text-[#a8936c]' : 'text-[#f3e6cc] placeholder:text-[#a8936c]'}`}
        />
      </label>
      {fixed(after)}
    </div>
  );
}

interface MapProps {
  stickers: Sticker[];
  onChange: (s: Sticker[]) => void;
}

export function MapEditor({ stickers, onChange }: MapProps) {
  const [text, setText] = useState('');
  const [size, setSize] = useState<Sticker['size']>('m');
  const [color, setColor] = useState<Sticker['color']>('bark');
  const [note, setNote] = useState<string | null>(null);
  const [moving, setMoving] = useState<number | null>(null);
  const full = stickers.length >= MAX_STICKERS;

  function place(x: number, y: number) {
    if (moving !== null) {
      onChange(stickers.map((s, i) => (i === moving ? { ...s, x: Math.round(x), y: Math.round(y) } : s)));
      setMoving(null);
      return setNote(null);
    }
    if (!text.trim()) return setNote('Type the sticker text first, then click the map.');
    if (full) return setNote(`Up to ${MAX_STICKERS} stickers.`);
    setNote(null);
    onChange([...stickers, { x: Math.round(x), y: Math.round(y), text: text.trim().slice(0, 60), size, color }]);
    setText('');
  }
  function onMapClick(e: MouseEvent<HTMLButtonElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    place(((e.clientX - r.left) / r.width) * MAP_W, ((e.clientY - r.top) / r.height) * MAP_H);
  }

  return (
    <div className="mt-4 space-y-3">
      <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-0 flex-1 text-xs text-muted">
          Sticker text
          <input value={text} maxLength={60} onChange={(e) => setText(e.target.value)} className="mt-1 block w-full rounded-lg border border-line bg-surface px-2 py-1.5 text-sm text-ink" placeholder="e.g. Party moved here" />
        </label>
        <label className="text-xs text-muted">
          Size
          <select value={size} onChange={(e) => setSize(e.target.value as Sticker['size'])} className="mt-1 block rounded-lg border border-line bg-surface px-2 py-1.5 text-sm text-ink">
            <option value="s">Small</option>
            <option value="m">Medium</option>
            <option value="l">Large</option>
          </select>
        </label>
        <fieldset className="text-xs text-muted">
          <legend>Colour</legend>
          <div className="mt-1 flex gap-1">
            {(Object.keys(STICKER_COLORS) as Sticker['color'][]).map((c) => (
              <button
                key={c}
                type="button"
                aria-label={c}
                aria-pressed={color === c}
                onClick={() => setColor(c)}
                className="size-7 rounded-md border-2"
                style={{ background: STICKER_COLORS[c], borderColor: color === c ? HONEY : '#5a5f66' }}
              />
            ))}
          </div>
        </fieldset>
      </div>
      <button type="button" onClick={onMapClick} aria-label="Forest map. Click to place the sticker here." className="block w-full overflow-hidden rounded-xl border border-line" style={{ cursor: text.trim() || moving !== null ? 'crosshair' : 'default' }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`data:image/svg+xml;utf8,${encodeURIComponent(mapSvg(stickers))}`} alt="" className="block w-full" draggable={false} />
      </button>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <button type="button" onClick={() => place(MAP_W / 2, MAP_H / 2)} className="rounded-lg border border-line px-2 py-1 hover:bg-surface">
          Add at centre
        </button>
        <span className="text-muted">
          {stickers.length}/{MAX_STICKERS} stickers
        </span>
        {note && <span className="text-[#c0503a]">{note}</span>}
      </div>
      {stickers.length > 0 && (
        <ul className="space-y-1 text-sm">
          {stickers.map((s, i) => (
            <li key={`${i}-${s.text}`} className="flex items-center justify-between gap-2 rounded-lg border border-line px-2 py-1">
              <span className="truncate">
                <span className="mr-2 inline-block size-3 rounded-sm align-middle" style={{ background: STICKER_COLORS[s.color] }} />
                {s.text}
              </span>
              <span className="flex shrink-0 gap-3">
                <button
                  type="button"
                  aria-pressed={moving === i}
                  onClick={() => {
                    setMoving(moving === i ? null : i);
                    setNote(moving === i ? null : 'Click the map where this sticker should go.');
                  }}
                  className="text-xs text-muted hover:text-ink aria-pressed:font-semibold aria-pressed:text-ink"
                  aria-label={`Move sticker ${s.text}`}
                >
                  {moving === i ? 'Moving…' : 'Move'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMoving(null);
                    onChange(stickers.filter((_, j) => j !== i));
                  }}
                  className="text-xs text-muted hover:text-ink"
                  aria-label={`Remove sticker ${s.text}`}
                >
                  Remove
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
