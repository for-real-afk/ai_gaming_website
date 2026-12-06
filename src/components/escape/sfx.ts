// Midnight at the Lab sound effects: original, synthesised live with WebAudio (no audio files). Muted by default.
export type EscapeSfx = 'creak' | 'laugh' | 'whimper' | 'bark' | 'click' | 'tick' | 'escape';

const MUTE_KEY = 'lab-sound-on';
let ctx: AudioContext | null = null;
let on = false;

/** Restore the viewer's choice (per browser). Sound stays off unless they turned it on. */
export function loadSoundPref(): boolean {
  try {
    on = window.localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    on = false;
  }
  return on;
}

export function setSound(next: boolean) {
  on = next;
  try {
    window.localStorage.setItem(MUTE_KEY, next ? '1' : '0');
  } catch {
    // storage blocked: the choice lasts for this page only
  }
  if (next) playSfx('click');
}

function tone(freq: number, start: number, dur: number, type: OscillatorType = 'triangle', gain = 0.06, slideTo?: number, vibrato = 0) {
  if (!ctx) return;
  const t = ctx.currentTime + start;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  if (vibrato) {
    const lfo = ctx.createOscillator();
    const depth = ctx.createGain();
    lfo.frequency.value = vibrato;
    depth.gain.value = freq * 0.06;
    lfo.connect(depth).connect(osc.frequency);
    lfo.start(t);
    lfo.stop(t + dur + 0.02);
  }
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

function noise(start: number, dur: number, gain = 0.05, freq = 2000) {
  if (!ctx) return;
  const t = ctx.currentTime + start;
  const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * dur), ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  const src = ctx.createBufferSource();
  const filter = ctx.createBiquadFilter();
  const g = ctx.createGain();
  src.buffer = buf;
  filter.type = 'bandpass';
  filter.frequency.value = freq;
  g.gain.value = gain;
  src.connect(filter).connect(g).connect(ctx.destination);
  src.start(t);
}

export function playSfx(name: EscapeSfx): void {
  if (!on || typeof window === 'undefined') return;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    switch (name) {
      case 'creak': // slow wobbling slide, like an old hinge
        tone(140, 0, 0.7, 'sawtooth', 0.035, 260, 9);
        tone(90, 0.35, 0.5, 'sawtooth', 0.025, 70, 6);
        break;
      case 'laugh': // three descending wobbly "ha"s
        [520, 460, 400].forEach((f, i) => tone(f, i * 0.16, 0.13, 'triangle', 0.07, f * 0.8, 14));
        break;
      case 'whimper':
        tone(880, 0, 0.3, 'sine', 0.05, 520, 7);
        break;
      case 'bark':
        tone(620, 0, 0.07, 'square', 0.05, 380);
        tone(700, 0.12, 0.08, 'square', 0.05, 420);
        break;
      case 'click':
        noise(0, 0.04, 0.12, 3500);
        tone(1800, 0, 0.03, 'square', 0.03);
        break;
      case 'tick':
        noise(0, 0.02, 0.06, 5000);
        break;
      case 'escape':
        [392, 523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.11, i === 4 ? 0.5 : 0.12, 'triangle', 0.07));
        break;
    }
  } catch {
    // Audio is optional; ignore autoplay or browser failures.
  }
}
