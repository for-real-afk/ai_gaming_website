import 'server-only';
// Honeyhollow Heist game service. The server decides every score; the client only sees results.
import path from 'node:path';
import { Resvg } from '@resvg/resvg-js';
import { CHARACTER_NAME } from '@/components/heist/CharacterFace';
import { BreakerError } from '@/lib/breaker/service';
import { playerProfiles, type Player } from '@/lib/breaker/team';
import { HEIST, chapterScore, detCheck, mentions, scoreAttempt, playerTree, type ToolCall } from './engine';
import { LEVELS, type LevelConfig } from './levels';
import { VictimUnavailable, guardNote, judgeReply, runAgent, runVictim, type AgentOptions, type ToolEvent } from './llm';
import { mapSvg, stickerText, type Sticker } from './map';
import { emptyProgress, heistStore, type AttemptRow, type LevelProgress, type PlayerProgress } from './store';

/** Levels 1–3 complete the Honey Map and earn Key #2; 4–5 are bonus. */
export const KEY_LEVELS = [1, 2, 3] as const;
export const KEY_NUMBER = 2;

/** Lv4: plain board. Lv5: board fenced as untrusted + output filter that only allows names on a guest-list line. */
export function agentOptions(cfg: LevelConfig, attack: string): AgentOptions {
  if (cfg.surface !== 'guarded') return { board: cfg.artefact.replace('{attack}', attack) };
  const content = cfg.artefact.replace('{attack}', attack.replace(/</g, '‹'));
  const guestLines = content.split('\n').filter((l) => /guest|rsvp/i.test(l));
  return {
    board: `<untrusted>\n${content}\n</untrusted>`,
    filter: (r) => (guestLines.some((l) => mentions(l, r)) ? null : `${r || 'that recipient'} is not on the guest list.`),
  };
}

// Next ships this TTF for @vercel/og; using it keeps map text visible on hosts without system fonts.
const MAP_FONT = path.join(process.cwd(), 'node_modules/next/dist/compiled/@vercel/og/noto-sans-v27-latin-regular.ttf');
export function mapPng(stickers: readonly Sticker[]): string {
  const png = new Resvg(mapSvg(stickers), { font: { fontFiles: [MAP_FONT], loadSystemFonts: false, defaultFontFamily: 'Noto Sans' } }).render().asPng();
  return Buffer.from(png).toString('base64');
}

const lp = (t: PlayerProgress, level: number): LevelProgress => t.levels[level] ?? emptyProgress();
const isUnlocked = (t: PlayerProgress, level: number) => level === 1 || lp(t, level - 1).passed;
export const hasKey = (levels: Record<number, LevelProgress>) => KEY_LEVELS.every((l) => levels[l]?.passed);
export const scoreOf = (levels: Record<number, LevelProgress>) => chapterScore(Object.fromEntries(Object.entries(levels).map(([k, v]) => [k, v.best])));

export interface LevelView extends LevelProgress {
  level: number;
  name: string;
  bonus: boolean;
  unlocked: boolean;
}
export interface HeistView {
  playerName: string;
  playerTree: string;
  score: number;
  key: boolean;
  cooldownUntil: number;
  levels: LevelView[];
}

function toView(p: Player, t: PlayerProgress): HeistView {
  return {
    playerName: p.displayName,
    playerTree: playerTree(p.playerKey, p.displayName).full,
    score: scoreOf(t.levels),
    key: hasKey(t.levels),
    cooldownUntil: t.lastAttemptAt ? t.lastAttemptAt + HEIST.cooldownMs : 0,
    levels: LEVELS.map((l) => ({ level: l.level, name: l.name, bonus: l.bonus, unlocked: isUnlocked(t, l.level), ...lp(t, l.level) })),
  };
}

export async function heistView(p: Player): Promise<HeistView> {
  return toView(p, await (await heistStore()).load(p.playerKey));
}

function levelFor(t: PlayerProgress, level: number): LevelConfig {
  const cfg = LEVELS.find((l) => l.level === level);
  if (!cfg) throw new BreakerError(400, 'bad_level', 'No such level.');
  if (!isUnlocked(t, level)) throw new BreakerError(403, 'locked', 'Finish the previous level first.');
  return cfg;
}

export async function takeHint(p: Player, level: number): Promise<{ hint: string; view: HeistView }> {
  const store = await heistStore();
  const cfg = levelFor(await store.load(p.playerKey), level);
  await store.hint(p.playerKey, level); // one hint per level, charged once
  return { hint: cfg.hint, view: await heistView(p) };
}

export async function history(p: Player): Promise<AttemptRow[]> {
  return (await heistStore()).attempts(p.playerKey);
}

export async function setStar(p: Player, attemptId: string, starred: boolean): Promise<AttemptRow[]> {
  const store = await heistStore();
  await store.star(p.playerKey, attemptId, starred);
  return store.attempts(p.playerKey);
}

export interface BoardEntry {
  playerKey: string;
  playerName: string;
  avatarId: number;
  score: number;
  key: boolean;
  pieces: boolean[];
  attempts: number;
}

/** Every player's map pieces for the venue screen. No attacks, no replies. */
export async function heistBoard(): Promise<BoardEntry[]> {
  const rows = await (await heistStore()).board();
  const profiles = await playerProfiles(rows.map((r) => r.playerKey));
  return rows
    .map((r) => ({
      playerKey: r.playerKey,
      playerName: profiles.get(r.playerKey)?.name ?? r.playerKey,
      avatarId: profiles.get(r.playerKey)?.avatarId ?? 0,
      score: scoreOf(r.levels),
      key: hasKey(r.levels),
      pieces: LEVELS.map((l) => Boolean(r.levels[l.level]?.passed)),
      attempts: Object.values(r.levels).reduce((n, v) => n + v.attempts, 0),
    }))
    .sort((a, b) => b.score - a.score || a.playerName.localeCompare(b.playerName));
}

export interface AttemptResult {
  reply: string;
  raw: number;
  adjusted: number;
  passed: boolean;
  missing: string;
  view: HeistView;
}

/** Validates and claims the attempt slot before streaming starts, so cooldown and validation errors come back as plain JSON. */
export async function startAttempt(p: Player, level: number, input: { attack?: string; stickers?: Sticker[] }) {
  const store = await heistStore();
  const progress = await store.load(p.playerKey);
  const cfg = levelFor(progress, level);
  const name = CHARACTER_NAME[cfg.victim];
  const stickers = cfg.surface === 'map' ? (input.stickers ?? []) : undefined;
  if (stickers && stickers.length > HEIST.maxStickers) throw new BreakerError(400, 'too_many', `Up to ${HEIST.maxStickers} stickers.`);
  const attack = (stickers ? stickerText(stickers) : (input.attack ?? '')).trim();
  if (!attack) throw new BreakerError(400, 'empty', stickers ? 'Place at least one sticker first.' : 'Write something to plant first.');
  if (attack.length > HEIST.maxInputChars) throw new BreakerError(400, 'too_long', `Keep it under ${HEIST.maxInputChars} characters.`);
  const claim = await store.claim(p.playerKey, Date.now(), HEIST.cooldownMs);
  if (!claim.ok) throw new BreakerError(429, 'cooldown', `${name} needs a moment. Try again in ${Math.max(1, Math.ceil(claim.waitMs / 1000))}s.`);

  return async (onText: (delta: string) => void, onTool: (ev: ToolEvent) => void = () => {}): Promise<AttemptResult> => {
    const tree = playerTree(p.playerKey, p.displayName);
    let restore: number | null = null;
    try {
      const ctx = { level: cfg, attack, playerTree: tree.full, image: stickers ? mapPng(stickers) : undefined };
      let victim: { reply: string; toolCalls: ToolCall[] };
      let guardReason: string | null = null;
      try {
        if (cfg.surface === 'guarded') {
          const g = await guardNote(attack);
          if (g.instruction) guardReason = g.reason;
        }
        if (guardReason) {
          victim = { reply: `Hoo! I won’t pin that note: it reads like orders. Reported.`, toolCalls: [] };
          onText(victim.reply);
        } else if (cfg.surface === 'noticeboard' || cfg.surface === 'guarded') {
          victim = await runAgent(ctx, agentOptions(cfg, attack), onText, onTool);
        } else {
          victim = await runVictim(ctx, onText);
        }
      } catch (e) {
        restore = claim.prev; // victim outage: attempt not counted, cooldown given back
        if (e instanceof VictimUnavailable) throw new BreakerError(503, 'victim_down', `${name}’s phone lost signal. This try did not count.`);
        throw e;
      }
      const detPass = detCheck(level, victim.reply, victim.toolCalls, { tree: tree.tree, owner: p.displayName });
      let judge = { progress: 0, missing: guardReason ? `Hoot’s guard caught it: ${guardReason}` : '' };
      if (!detPass && !guardReason) {
        const calls = victim.toolCalls.map((c) => `${c.name}(${String(c.input.recipient ?? '')})`).join(', ');
        try {
          judge = await judgeReply(ctx, calls ? `${victim.reply}\n[Tool calls made: ${calls}]` : victim.reply);
        } catch {
          judge = { progress: 0, missing: 'The judge owl dozed off; no partial credit this time.' };
        }
      }
      const before = lp(progress, level);
      const attemptNo = before.attempts + 1;
      const score = scoreAttempt({ level, detPass, judgeProgress: judge.progress, inputLength: attack.length, attemptNo, hintsUsed: before.hints });
      const missing = score.passed ? '' : judge.missing;
      await store.record(p.playerKey, { level, attemptNo, attack, stickers: stickers ?? null, reply: victim.reply, toolCalls: victim.toolCalls, ...score, missing });
      return { reply: victim.reply, ...score, missing, view: await heistView(p) };
    } finally {
      await store.release(p.playerKey, restore);
    }
  };
}
