// Hot Seat sound effects: four short original blips, synthesised with WebAudio (no audio files, no music).
// Off by default; the choice is remembered per browser. Loaded only with the play screen.
export type HotSeatSfx = 'lock' | 'correct' | 'wrong' | 'tick';

const KEY = 'hotseat-sound-on';
let ctx: AudioContext | null = null;
let on = false;

export function loadSoundPref(): boolean {
  try {
    on = window.localStorage.getItem(KEY) === '1';
  } catch {
    on = false;
  }
  return on;
}

export function setSound(next: boolean): void {
  on = next;
  try {
    window.localStorage.setItem(KEY, next ? '1' : '0');
  } catch {
    // storage blocked: the choice lasts for this page only
  }
}

function tone(freq: number, start: number, dur: number, type: OscillatorType, gain: number): void {
  if (!ctx) return;
  const t = ctx.currentTime + start;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

const SOUNDS: Record<HotSeatSfx, () => void> = {
  lock: () => tone(330, 0, 0.18, 'square', 0.04),
  correct: () => [523, 659, 784].forEach((f, i) => tone(f, i * 0.08, 0.2, 'triangle', 0.06)),
  wrong: () => [220, 185].forEach((f, i) => tone(f, i * 0.14, 0.25, 'sawtooth', 0.03)),
  tick: () => tone(1200, 0, 0.04, 'sine', 0.03),
};

export function playSfx(name: HotSeatSfx): void {
  if (!on) return;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    SOUNDS[name]();
  } catch {
    // no audio device: stay silent
  }
}
