import 'server-only';
// Printable QR codes for booth slides: the code with the solution name under it. SVG (vector) and a 2000 px PNG.
import path from 'node:path';
import { Resvg } from '@resvg/resvg-js';
import { zipSync, strToU8 } from 'fflate';
import QRCode from 'qrcode';
import type { Solution } from './model';

/** Same TTF the Heist map uses (bundled with Next, traced via next.config). */
const FONT = path.join(process.cwd(), 'node_modules/next/dist/compiled/@vercel/og/noto-sans-v27-latin-regular.ttf');
const QUIET = 4; // modules of white border around the code
const PNG_WIDTH = 2000;

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const scanUrl = (origin: string, s: Pick<Solution, 'id' | 'qrToken'>): string => `${origin}/scan/${encodeURIComponent(s.id)}?k=${encodeURIComponent(s.qrToken)}`;

/** QR (error correction M) + the name in two lines at most, on white. Units = QR modules. */
export function qrSvg(url: string, name: string): string {
  const { modules } = QRCode.create(url, { errorCorrectionLevel: 'M' });
  const n = modules.size;
  const w = n + QUIET * 2;
  let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (modules.get(y, x)) d += `M${x + QUIET} ${y + QUIET}h1v1h-1z`;
  const lines: string[] = [];
  for (const word of name.split(/\s+/)) {
    const last = lines[lines.length - 1];
    if (last && `${last} ${word}`.length <= 26) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  const shown = lines.slice(0, 2);
  const font = Math.max(2.2, w / 14);
  const textH = shown.length * font * 1.25 + font * 0.6;
  const text = shown.map((l, i) => `<text x="${w / 2}" y="${(w + font * (1 + i * 1.25)).toFixed(2)}" font-size="${font.toFixed(2)}" font-weight="700" text-anchor="middle" fill="#111">${esc(l)}</text>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${(w + textH).toFixed(2)}" font-family="Noto Sans, sans-serif" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#000"/>${text}</svg>`;
}

export const qrPng = (url: string, name: string): Uint8Array =>
  new Resvg(qrSvg(url, name), { fitTo: { mode: 'width', value: PNG_WIDTH }, font: { fontFiles: [FONT], loadSystemFonts: false, defaultFontFamily: 'Noto Sans' } }).render().asPng();

/** All solutions: <id>.png and <id>.svg in one ZIP. */
export function qrZip(origin: string, solutions: readonly Solution[]): Uint8Array {
  const files: Record<string, Uint8Array> = {};
  for (const s of solutions) {
    const url = scanUrl(origin, s);
    files[`${s.id}.png`] = qrPng(url, s.name);
    files[`${s.id}.svg`] = strToU8(qrSvg(url, s.name));
  }
  return zipSync(files, { level: 0 });
}
