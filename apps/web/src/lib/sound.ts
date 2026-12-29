import { getSettings } from './settings';

/** Tiny synthesised sound effects — no audio files to download. */
let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  if (typeof window === 'undefined' || !getSettings().sound) return null;
  try {
    ctx ??= new (window.AudioContext || (window as any).webkitAudioContext)();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function tone(freq: number, start: number, dur: number, type: OscillatorType = 'sine', gain = 0.08, slideTo?: number) {
  const ac = audio();
  if (!ac) return;
  const t = ac.currentTime + start;
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(ac.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

export const sfx = {
  dice() {
    for (let i = 0; i < 6; i++) tone(180 + Math.random() * 240, i * 0.06, 0.05, 'square', 0.035);
  },
  move() {
    tone(520, 0, 0.07, 'triangle', 0.07);
  },
  capture() {
    tone(420, 0, 0.22, 'sawtooth', 0.06, 90);
  },
  home() {
    tone(660, 0, 0.1, 'triangle');
    tone(880, 0.09, 0.16, 'triangle');
  },
  deal() {
    for (let i = 0; i < 4; i++) tone(900 - i * 60, i * 0.07, 0.04, 'triangle', 0.04);
  },
  card() {
    tone(700, 0, 0.05, 'triangle', 0.06, 380);
  },
  select() {
    tone(980, 0, 0.03, 'sine', 0.04);
  },
  special() {
    tone(330, 0, 0.09, 'square', 0.05);
    tone(495, 0.08, 0.12, 'square', 0.05);
  },
  correct() {
    tone(660, 0, 0.09);
    tone(990, 0.08, 0.18);
  },
  wrong() {
    tone(220, 0, 0.2, 'sawtooth', 0.05, 140);
  },
  tick() {
    tone(1200, 0, 0.03, 'square', 0.025);
  },
  timeup() {
    tone(300, 0, 0.3, 'square', 0.05, 150);
  },
  turn() {
    tone(740, 0, 0.08, 'sine', 0.05);
  },
  win() {
    [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.11, 0.26, 'triangle', 0.08));
  },
  lose() {
    [392, 330, 262].forEach((f, i) => tone(f, i * 0.14, 0.26, 'sine', 0.06));
  },
};
