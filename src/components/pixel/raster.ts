// Tiny pixel-art raster: draw with rects/circles into a w×h grid of palette keys, then render as crisp SVG rects.
// All art is original and procedural (no external sprite assets).

/** Original 22-colour palette for the Agent Breaker world. */
export const PAL = {
  outline: '#151424',
  ink: '#1d1b2e',
  steel1: '#2a2f48',
  steel2: '#3b4368',
  steel3: '#56628f',
  steel4: '#8592c0',
  steel5: '#c6cdea',
  lime: '#c7f064',
  limeDark: '#7fa61c',
  limeGlow: '#ecffb8',
  cyan: '#62e3e8',
  cyanDark: '#2b8d9c',
  amber: '#f4b54a',
  red: '#e4572e',
  redDark: '#962c1e',
  white: '#f4f6ee',
  sweat: '#7cc4f2',
  gold: '#ffd166',
  goldDark: '#c98b1c',
  wood: '#7a4b2a',
  woodDark: '#4c2d18',
  sky1: '#0e1430',
  sky2: '#18214a',
  sky3: '#232f63',
  floor: '#191f3a',
  grid: '#2b3564',
  lilac: '#b69cf0',
  // Ladder-avatar body colours, so team sprites match each person's avatar.
  m0: '#F2B8A2',
  m1: '#A9C7E8',
  m2: '#F1D58C',
  m3: '#B7DCAE',
  m4: '#D7C3EB',
  m5: '#EFA9B9',
  m6: '#A0D7D0',
  m7: '#E6C4A1',
} as const;

export type PalKey = keyof typeof PAL;

export class Raster {
  readonly px: (PalKey | null)[];
  constructor(
    readonly w: number,
    readonly h: number,
  ) {
    this.px = new Array<PalKey | null>(w * h).fill(null);
  }

  set(x: number, y: number, c: PalKey | null): this {
    const xi = Math.round(x);
    const yi = Math.round(y);
    if (xi >= 0 && yi >= 0 && xi < this.w && yi < this.h) this.px[yi * this.w + xi] = c;
    return this;
  }

  get(x: number, y: number): PalKey | null {
    return x >= 0 && y >= 0 && x < this.w && y < this.h ? this.px[y * this.w + x] : null;
  }

  rect(x: number, y: number, w: number, h: number, c: PalKey | null): this {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c);
    return this;
  }

  /** Rounded rect: corners cut by r pixels (stepped). */
  round(x: number, y: number, w: number, h: number, r: number, c: PalKey): this {
    for (let j = 0; j < h; j++) {
      const edge = Math.min(j, h - 1 - j);
      const inset = edge < r ? r - edge : 0;
      this.rect(x + inset, y + j, w - inset * 2, 1, c);
    }
    return this;
  }

  circle(cx: number, cy: number, r: number, c: PalKey | null): this {
    for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r + r * 0.6) this.set(cx + x, cy + y, c);
    return this;
  }

  ellipse(cx: number, cy: number, rx: number, ry: number, c: PalKey): this {
    for (let y = -ry; y <= ry; y++) for (let x = -rx; x <= rx; x++) if ((x * x) / (rx * rx) + (y * y) / (ry * ry) <= 1) this.set(cx + x, cy + y, c);
    return this;
  }

  line(x0: number, y0: number, x1: number, y1: number, c: PalKey): this {
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let s = 0; s <= steps; s++) this.set(x0 + ((x1 - x0) * s) / steps, y0 + ((y1 - y0) * s) / steps, c);
    return this;
  }

  /** Classic sprite outline: every empty pixel touching a filled one becomes `c`. */
  outline(c: PalKey = 'outline'): this {
    const edge: number[] = [];
    for (let y = 0; y < this.h; y++)
      for (let x = 0; x < this.w; x++) {
        if (this.get(x, y)) continue;
        if (this.get(x - 1, y) || this.get(x + 1, y) || this.get(x, y - 1) || this.get(x, y + 1)) edge.push(y * this.w + x);
      }
    edge.forEach((i) => (this.px[i] = c));
    return this;
  }

  /** Shift a horizontal band sideways (glitch effect). */
  shiftRows(y: number, h: number, dx: number): this {
    for (let j = y; j < y + h && j < this.h; j++) {
      const row = this.px.slice(j * this.w, (j + 1) * this.w);
      for (let x = 0; x < this.w; x++) this.px[j * this.w + x] = row[x - dx] ?? null;
    }
    return this;
  }

  /** Paste another raster at (x, y); null pixels are transparent. */
  blit(src: Raster, x: number, y: number): this {
    for (let j = 0; j < src.h; j++) for (let i = 0; i < src.w; i++) {
      const c = src.get(i, j);
      if (c) this.set(x + i, y + j, c);
    }
    return this;
  }
}

/** Run-length rects per row (keeps the SVG small). */
export function toRuns(r: Raster): { x: number; y: number; w: number; c: string }[] {
  const runs: { x: number; y: number; w: number; c: string }[] = [];
  for (let y = 0; y < r.h; y++) {
    let x = 0;
    while (x < r.w) {
      const c = r.get(x, y);
      if (!c) {
        x++;
        continue;
      }
      let w = 1;
      while (x + w < r.w && r.get(x + w, y) === c) w++;
      runs.push({ x, y, w, c: PAL[c] });
      x += w;
    }
  }
  return runs;
}
