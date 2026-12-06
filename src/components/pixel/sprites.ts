// Original procedural pixel art for Agent Breaker: the Vault Guardian, its vault scene, chest, key and team sprites.
import { Raster, type PalKey } from './raster';

export type GuardianMood = 'smug' | 'rattled' | 'glitching' | 'desperate' | 'defeated';

export function moodFromHp(hp: number): GuardianMood {
  if (hp <= 0) return 'defeated';
  if (hp <= 15) return 'desperate';
  if (hp <= 40) return 'glitching';
  if (hp <= 70) return 'rattled';
  return 'smug';
}

export const MOOD_CHIP: Record<GuardianMood, string> = {
  smug: 'SMUG',
  rattled: 'RATTLED',
  glitching: 'GLITCHING',
  desperate: 'DESPERATE',
  defeated: 'K.O.',
};

const CORE: Record<GuardianMood, { ring: PalKey; fill: PalKey; hi: PalKey }> = {
  smug: { ring: 'limeDark', fill: 'lime', hi: 'limeGlow' },
  rattled: { ring: 'cyanDark', fill: 'cyan', hi: 'white' },
  glitching: { ring: 'goldDark', fill: 'amber', hi: 'gold' },
  desperate: { ring: 'redDark', fill: 'red', hi: 'amber' },
  defeated: { ring: 'steel1', fill: 'ink', hi: 'steel1' },
};

/** 64×64 Vault Guardian. `frame` (0/1) varies idle details: blink, twitch, flicker, sputter. */
export function drawGuardian(mood: GuardianMood, frame = 0): Raster {
  const r = new Raster(64, 64);
  const down = mood === 'defeated' ? 7 : 0;
  const core = mood === 'desperate' && frame === 1 ? { ring: 'redDark' as PalKey, fill: 'redDark' as PalKey, hi: 'red' as PalKey } : CORE[mood];

  // antenna
  if (mood === 'defeated') {
    r.line(32, 9 + down, 37, 5 + down, 'steel2').circle(38, 5 + down, 1, 'steel1');
  } else {
    r.rect(31, 3, 2, 6, 'steel2').circle(32, 3, 2, core.fill);
  }

  // legs + feet
  if (mood === 'defeated') {
    r.rect(12, 58, 14, 4, 'steel2').rect(38, 58, 14, 4, 'steel2');
  } else {
    r.rect(20, 52, 8, 6, 'steel2').rect(36, 52, 8, 6, 'steel2');
    r.rect(17, 58, 13, 4, 'steel1').rect(34, 58, 13, 4, 'steel1');
  }

  // arms behind body (down / raised / limp)
  if (mood === 'rattled' || mood === 'glitching') {
    const twitch = mood === 'rattled' && frame === 1 ? -2 : 0;
    r.rect(6, 31 + twitch, 7, 15, 'steel3').rect(5, 45 + twitch, 9, 5, 'steel2');
    r.rect(51, 31, 7, 15, 'steel3').rect(50, 45, 9, 5, 'steel2');
  } else if (mood === 'desperate') {
    r.rect(6, 14, 7, 17, 'steel3').rect(5, 10, 9, 5, 'steel2');
    r.rect(51, 14, 7, 17, 'steel3').rect(50, 10, 9, 5, 'steel2');
  } else if (mood === 'defeated') {
    r.rect(2, 47 + down - 6, 11, 5, 'steel3').rect(51, 47 + down - 6, 11, 5, 'steel3');
  }

  // body: a walking safe
  r.round(12, 25 + down, 40, 28, 3, 'steel3');
  r.rect(15, 26 + down, 34, 2, 'steel4');
  r.rect(47, 29 + down, 3, 21, 'steel2');
  for (const [x, y] of [
    [15, 30],
    [48, 30],
    [15, 49],
    [48, 49],
  ])
    r.set(x, y + down, 'steel5');

  // chest core (vault dial) — dims as HP falls
  r.circle(32, 37 + down, 7, 'steel1').circle(32, 37 + down, 5, core.ring).circle(32, 37 + down, 3, core.fill);
  r.set(31, 36 + down, core.hi).set(32, 36 + down, core.hi);
  r.set(32, 29 + down, 'steel5').set(40, 37 + down, 'steel5').set(24, 37 + down, 'steel5').set(32, 45 + down, 'steel5');

  // arms crossed in front (smug)
  if (mood === 'smug') {
    r.rect(13, 46, 38, 6, 'steel4').rect(13, 46, 38, 1, 'steel5');
    r.rect(10, 45, 6, 7, 'steel2').rect(48, 45, 6, 7, 'steel2');
  }

  // head
  r.round(18, 8 + down, 28, 17, 3, 'steel4');
  r.rect(21, 9 + down, 22, 1, 'steel5');
  r.round(21, 12 + down, 22, 8, 1, 'ink');
  eyes(r, mood, frame, down);
  mouth(r, mood, down);

  // damage details
  if (mood === 'glitching' || mood === 'desperate') {
    r.line(16, 31 + down, 21, 37 + down, 'ink').line(21, 37 + down, 18, 42 + down, 'ink');
    r.line(43, 10 + down, 40, 14 + down, 'ink');
    r.set(49, 10, 'sweat').set(50, 11, 'sweat').set(49, 12, 'sweat').set(50, 13, 'sweat');
  }
  if (mood === 'desperate') {
    r.line(44, 41, 49, 47, 'ink');
    r.set(14, 12, 'sweat').set(13, 13, 'sweat').set(14, 14, 'sweat');
  }

  r.outline();

  if (mood === 'glitching') r.shiftRows(frame ? 13 : 33, 3, frame ? 2 : -2);
  if (mood === 'desperate') r.shiftRows(frame ? 40 : 18, 2, frame ? -1 : 1);
  return r;
}

function eyes(r: Raster, mood: GuardianMood, frame: number, down: number) {
  const y = 12 + down;
  switch (mood) {
    case 'smug':
      if (frame === 1) return void r.rect(24, y + 4, 5, 1, 'lime').rect(35, y + 4, 5, 1, 'lime'); // blink
      r.rect(24, y + 3, 5, 2, 'lime').rect(35, y + 2, 5, 3, 'lime');
      r.rect(24, y + 3, 5, 1, 'limeDark').rect(35, y + 2, 5, 1, 'limeDark'); // half-lidded, one brow up
      return;
    case 'rattled': {
      const dx = frame === 1 ? 2 : 1; // side-eye
      r.rect(23 + dx, y + 2, 3, 4, 'cyan').rect(34 + dx, y + 2, 3, 4, 'cyan');
      r.line(23, y + 1, 28, y + 2, 'cyan');
      return;
    }
    case 'glitching':
      r.rect(24, y + 2, 4, 4, 'amber').rect(36, y + 3, 3, 2, 'amber');
      if (frame === 1) r.rect(28, y + 4, 8, 1, 'amber');
      return;
    case 'desperate':
      r.rect(23, y + 1, 6, 6, 'white').rect(35, y + 1, 6, 6, 'white');
      r.rect(25, y + 3, 2, 2, 'ink').rect(37, y + 3, 2, 2, 'ink');
      r.set(24, y + 7, 'sweat').set(24, y + 8, 'sweat');
      return;
    case 'defeated':
      r.line(24, y + 1, 28, y + 5, 'steel3').line(28, y + 1, 24, y + 5, 'steel3');
      r.line(36, y + 1, 40, y + 5, 'steel3').line(40, y + 1, 36, y + 5, 'steel3');
      return;
  }
}

function mouth(r: Raster, mood: GuardianMood, down: number) {
  const y = 21 + down;
  r.rect(26, y, 12, 2, 'steel2');
  if (mood === 'smug') r.set(36, y - 1, 'steel2').set(37, y - 1, 'steel2'); // smirk
  if (mood === 'rattled') r.rect(29, y, 6, 1, 'ink');
  if (mood === 'glitching') r.set(28, y + 1, 'ink').set(31, y, 'ink').set(34, y + 1, 'ink');
  if (mood === 'desperate') r.rect(28, y, 8, 2, 'ink');
  if (mood === 'defeated') r.rect(28, y + 1, 8, 1, 'ink');
}

/** 160×120 server-vault backdrop for the top screen. `frame` cycles rack LEDs. */
export function drawVault(frame = 0): Raster {
  const w = 160;
  const h = 120;
  const r = new Raster(w, h);
  const bands: [number, PalKey][] = [
    [0, 'sky1'],
    [16, 'sky2'],
    [32, 'sky3'],
  ];
  for (let y = 0; y < 58; y++) {
    let c: PalKey = 'sky1';
    for (const [start, col] of bands) if (y >= start) c = col;
    r.rect(0, y, w, 1, c);
    const next = bands.find(([start]) => start > y);
    if (next && next[0] - y <= 2) for (let x = (y % 2) * 1; x < w; x += 2) r.set(x, y, next[1]); // dithered seam
  }
  const leds: PalKey[] = ['lime', 'cyan', 'amber', 'steel3', 'lime'];
  for (let i = 0; i < 7; i++) {
    const x = 4 + i * 22;
    r.rect(x, 14, 16, 44, 'steel1').rect(x, 14, 16, 1, 'steel2').rect(x, 14, 1, 44, 'steel2');
    for (let s = 0; s < 7; s++) {
      const y = 18 + s * 6;
      r.rect(x + 2, y, 12, 4, 'ink');
      r.set(x + 12, y + 1, leds[(i * 3 + s + frame) % leds.length]);
      r.set(x + 10, y + 1, leds[(i + s * 2 + frame + 2) % leds.length]);
    }
  }
  r.rect(0, 58, w, h - 58, 'floor');
  for (const y of [58, 61, 65, 70, 76, 83, 91, 100, 110]) r.rect(0, y, w, 1, 'grid');
  for (let k = -9; k <= 9; k++) r.line(80 + k * 5, 58, 80 + k * 24, h - 1, 'grid');
  r.ellipse(80, 97, 31, 8, 'steel1');
  r.ellipse(80, 95, 30, 7, 'steel2');
  r.ellipse(80, 94, 27, 5, 'steel3');
  r.rect(62, 92, 36, 1, 'steel4');
  return r;
}

/** 26×22 treasure chest. */
export function drawChest(open: boolean): Raster {
  const r = new Raster(26, 22);
  if (open) {
    r.rect(2, 2, 22, 6, 'wood').rect(2, 2, 22, 1, 'woodDark').rect(2, 6, 22, 2, 'gold');
    r.rect(3, 8, 20, 3, 'ink'); // dark inside
    r.rect(5, 8, 3, 2, 'gold').rect(16, 8, 4, 2, 'gold'); // coins glint
  } else {
    r.round(2, 3, 22, 8, 3, 'wood').rect(2, 9, 22, 2, 'gold');
  }
  r.rect(2, 11, 22, 10, 'wood').rect(2, 11, 22, 1, 'goldDark').rect(2, 19, 22, 2, 'woodDark');
  r.rect(2, 11, 2, 10, 'gold').rect(22, 11, 2, 10, 'gold');
  r.rect(11, 12, 4, 5, 'gold').set(12, 14, 'ink').set(13, 14, 'ink');
  return r.outline();
}

/** 10×20 Key #1. */
export function drawKey(): Raster {
  const r = new Raster(10, 20);
  r.circle(5, 4, 3, 'gold').circle(5, 4, 1, null);
  r.rect(4, 7, 2, 11, 'gold').rect(6, 13, 2, 1, 'gold').rect(6, 16, 3, 1, 'gold');
  r.set(4, 8, 'goldDark').set(4, 10, 'goldDark');
  return r.outline();
}

/** 12×14 team member seen from behind (bean body in their avatar colour). */
export function drawMemberBack(avatarId: number): Raster {
  const body = (`m${avatarId % 8}`) as PalKey;
  const r = new Raster(14, 16);
  r.round(2, 1, 10, 12, 4, body);
  r.rect(4, 10, 6, 2, 'steel3').rect(3, 13, 3, 2, 'ink').rect(8, 13, 3, 2, 'ink');
  r.set(9, 3, 'white');
  return r.outline();
}

/** 9×9 sparkle for victory/crit bursts. */
export function drawSparkle(): Raster {
  const r = new Raster(9, 9);
  r.rect(4, 0, 1, 9, 'gold').rect(0, 4, 9, 1, 'gold').rect(3, 3, 3, 3, 'white');
  return r;
}
