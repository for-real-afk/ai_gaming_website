// Original chiptune sound effects, synthesised with WebAudio square/triangle waves (no audio files).
export type Sfx = 'select' | 'hit' | 'crit' | 'heal' | 'miss' | 'victory';

let ctx: AudioContext | null = null;

function tone(freq: number, start: number, dur: number, type: OscillatorType = 'square', gain = 0.06, slideTo?: number) {
  if (!ctx) return;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, ctx.currentTime + start);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + start + dur);
  g.gain.setValueAtTime(gain, ctx.currentTime + start);
  g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + start + dur);
  osc.connect(g).connect(ctx.destination);
  osc.start(ctx.currentTime + start);
  osc.stop(ctx.currentTime + start + dur + 0.02);
}

export function playSfx(name: Sfx): void {
  if (typeof window === 'undefined') return;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    switch (name) {
      case 'select':
        tone(988, 0, 0.05);
        tone(1319, 0.05, 0.06);
        break;
      case 'hit':
        tone(330, 0, 0.16, 'square', 0.08, 70);
        break;
      case 'crit':
        tone(523, 0, 0.07);
        tone(784, 0.07, 0.07);
        tone(1047, 0.14, 0.16, 'square', 0.08, 220);
        break;
      case 'heal':
        tone(392, 0, 0.1, 'triangle', 0.08, 784);
        tone(587, 0.12, 0.14, 'triangle', 0.08, 1175);
        break;
      case 'miss':
        tone(160, 0, 0.18, 'triangle', 0.08, 90);
        break;
      case 'victory':
        [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, i * 0.12, i === 5 ? 0.4 : 0.11));
        break;
    }
  } catch {
    // Audio is optional; ignore failures (autoplay policies, old browsers).
  }
}
