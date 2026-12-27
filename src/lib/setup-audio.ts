import type { AuctionMode } from '../types';

type Cue = AuctionMode | 'team' | 'lock' | 'lobby' | 'countdown' | 'stadium' | 'launch';
let context: AudioContext | null = null;
let output: GainNode | null = null;
let enabled = true;
let lastCue = 0;

// Short, original stadium effects synthesized on demand after a user gesture.
function audio() {
  if (!enabled || typeof window === 'undefined') return null;
  try {
    const Audio = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Audio) return null;
    if (!context) {
      context = new Audio();
      output = context.createGain();
      output.gain.value = 1;
      output.connect(context.destination);
    }
    if (context.state === 'suspended') void context.resume().catch(() => {});
    return context && output ? { context, output } : null;
  } catch { return null; }
}

export function setSetupAudioEnabled(value: boolean) {
  enabled = value;
  if (context && output) output.gain.setTargetAtTime(value ? 1 : 0, context.currentTime, .025);
}

export function playSetupCue(cue: Cue) {
  const a = audio();
  if (!a) return;
  const { context: ctx, output: bus } = a;
  lastCue = Date.now();
  const tone = (from: number, to: number, delay: number, length: number, level: number, type: OscillatorType = 'sine') => {
    const start = ctx.currentTime + delay;
    const oscillator = ctx.createOscillator(), gain = ctx.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(from, start);
    oscillator.frequency.exponentialRampToValueAtTime(to, start + length);
    gain.gain.setValueAtTime(.0001, start);
    gain.gain.exponentialRampToValueAtTime(level, start + Math.min(.025, length / 3));
    gain.gain.exponentialRampToValueAtTime(.0001, start + length);
    oscillator.connect(gain).connect(bus);
    oscillator.start(start); oscillator.stop(start + length + .02);
  };
  const air = (delay: number, length: number, frequency: number, level: number) => {
    const start = ctx.currentTime + delay;
    const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * length), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const source = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
    source.buffer = buffer; filter.type = 'bandpass'; filter.frequency.value = frequency; filter.Q.value = .65;
    gain.gain.setValueAtTime(.0001, start);
    gain.gain.exponentialRampToValueAtTime(level, start + Math.min(.08, length / 3));
    gain.gain.exponentialRampToValueAtTime(.0001, start + length);
    source.connect(filter).connect(gain).connect(bus); source.start(start); source.stop(start + length + .01);
  };
  try {
    switch (cue) {
      case 'open': air(0, .32, 1400, .035); tone(115, 62, .15, .22, .075, 'triangle'); break;
      case 'sealed': air(0, .22, 650, .025); tone(410, 270, .08, .32, .035, 'triangle'); break;
      case 'duel': air(0, .18, 2400, .035); tone(220, 90, .02, .24, .06, 'triangle'); tone(510, 310, .16, .15, .028); break;
      case 'draft': tone(300, 740, 0, .22, .04); tone(740, 360, .19, .2, .035); break;
      case 'roulette': for (let i = 0; i < 5; i++) tone(620 - i * 45, 520 - i * 40, i * .055, .055, .025, 'triangle'); break;
      case 'team': tone(480, 640, 0, .12, .026); break;
      case 'lock': air(0, .18, 1000, .035); tone(140, 55, .02, .3, .075, 'triangle'); break;
      case 'lobby': tone(570, 710, 0, .13, .025); break;
      case 'countdown': tone(420, 340, 0, .12, .038, 'triangle'); break;
      case 'stadium': air(0, 1.15, 550, .018); break;
      case 'launch':
        air(0, .85, 780, .055); air(.08, .55, 1900, .025);
        tone(160, 44, 0, .42, .09, 'triangle'); break;
    }
  } catch { /* Audio support is optional. */ }
}

export function startSetupAmbience() {
  if (typeof window === 'undefined') return () => {};
  let interacted = false;
  let timer = 0;
  const gesture = () => { interacted = true; };
  const schedule = () => {
    timer = window.setTimeout(() => {
      if (interacted && !document.hidden && enabled && Date.now() - lastCue > 8000) playSetupCue('stadium');
      schedule();
    }, 14000 + Math.random() * 10000);
  };
  window.addEventListener('pointerdown', gesture, true);
  window.addEventListener('keydown', gesture, true);
  schedule();
  return () => {
    window.clearTimeout(timer);
    window.removeEventListener('pointerdown', gesture, true);
    window.removeEventListener('keydown', gesture, true);
    if (context && output) {
      output.gain.setTargetAtTime(0, context.currentTime, .025);
      const old = context; context = null; output = null;
      window.setTimeout(() => { void old.close().catch(() => {}); }, 100);
    }
  };
}
