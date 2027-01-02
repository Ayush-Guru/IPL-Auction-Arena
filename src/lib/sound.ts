import { audioGain } from './audio-levels';
let enabled = true;
let ctx: AudioContext | null = null;
export function effectsPreferred(): boolean {
  try { return localStorage.getItem('guru-effects') !== 'off'; } catch { return true; }
}
export function setEffectsPreferred(value: boolean) {
  try { localStorage.setItem('guru-effects', value ? 'on' : 'off'); } catch { /* optional */ }
}

/** Short stage cues, routed through the same mute control as bid sounds. */
export function playArenaCue(mode: import('../types').AuctionMode) {
  switch (mode) {
    case 'open': noise(0, .16, .025, 900); note(110, .02, .22, .035, 'triangle'); break;
    case 'sealed': note(392, 0, .14, .025); note(294, .13, .23, .025); break;
    case 'duel': noise(0, .12, .03, 2200); note(180, .02, .2, .035, 'triangle'); note(360, .13, .16, .02); break;
    case 'draft': note(330, 0, .15, .025); note(494, .12, .19, .025); break;
    case 'roulette': playWheelStop(); break;
  }
}

export function setSoundEnabled(value: boolean) {
  enabled = value;
}

function audio(): AudioContext | null {
  if (!enabled || !effectsPreferred()) return null;
  try {
    if (!ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      ctx = new Ctor();
    }
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

/**
 * Browsers keep audio asleep until the first tap. Wake it on that tap, so the
 * first lot already has sound.
 */
function unlock() {
  const ac = audio();
  if (ac && ac.state === 'suspended') void ac.resume();
}

if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', unlock, { once: true });
  window.addEventListener('keydown', unlock, { once: true });
}

/** A short vibration on phones. It follows the mute switch, like the sound. */
export function buzz(pattern: number | number[]) {
  if (!enabled) return;
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* no vibration on this device */
  }
}

/** A short musical note. */
function note(freq: number, start: number, dur: number, gain: number, type: OscillatorType = 'sine') {
  gain *= audioGain('effects');
  if (gain <= 0) return;
  const ac = audio();
  if (!ac) return;
  const t = ac.currentTime + start;
  const osc = ac.createOscillator();
  const vol = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  vol.gain.setValueAtTime(0.0001, t);
  vol.gain.exponentialRampToValueAtTime(gain, t + 0.012);
  vol.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(vol).connect(ac.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

/** A soft noise burst, used for the gavel and the crowd. */
function noise(start: number, dur: number, gain: number, lowpass: number, channel: 'effects' | 'crowd' = 'effects') {
  gain *= audioGain(channel);
  if (gain <= 0) return;
  const ac = audio();
  if (!ac) return;
  const t = ac.currentTime + start;
  const frames = Math.floor(ac.sampleRate * dur);
  const buffer = ac.createBuffer(1, frames, ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < frames; i += 1) {
    data[i] = (Math.random() * 2 - 1) * (1 - i / frames);
  }
  const src = ac.createBufferSource();
  src.buffer = buffer;
  const filter = ac.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = lowpass;
  const vol = ac.createGain();
  vol.gain.value = gain;
  src.connect(filter).connect(vol).connect(ac.destination);
  src.start(t);
}

/** A new player comes to the block. */
export function playLot() {
  note(523, 0, 0.16, 0.05, 'triangle');
  note(784, 0.1, 0.2, 0.05, 'triangle');
}

/** A team raises the bid. */
export function playBid() {
  note(1180, 0, 0.06, 0.035, 'square');
}

/** A fast series of soft ticks spaces out as the wheel decelerates. */
export function playWheelTick() {
  for (let i = 0; i < 22; i++) {
    const t = i / 21;
    const start = 1.5 * (0.36 * t + 0.64 * t * t);
    note(1250 - 310 * t, start, .025, .022, 'triangle');
  }
}

export function playWheelStop() {
  noise(0, .1, .035, 1500);
  note(220, 0, .22, .045, 'triangle');
  note(660, .08, .24, .035, 'sine');
  note(880, .19, .3, .025, 'sine');
}

/** The clock runs low. */
export function playTick() {
  note(900, 0, 0.045, 0.028, 'square');
}

/** Another team took the top bid from you. */
export function playOutbid() {
  note(392, 0, 0.09, 0.05, 'triangle');
  note(311, 0.09, 0.16, 0.05, 'triangle');
}

/** Hammer down, then a short cheer. */
export function playSold() {
  noise(0, 0.09, 0.13, 900);
  note(180, 0, 0.14, 0.08, 'sine');
  noise(0.16, 0.9, 0.07, 2600, 'crowd');
  note(523, 0.2, 0.22, 0.06, 'triangle');
  note(659, 0.34, 0.24, 0.06, 'triangle');
  note(784, 0.48, 0.3, 0.06, 'triangle');
}

/** A short extra flourish for a high-value signing. */
export function playMarquee() {
  note(330, .25, .24, .025, 'triangle');
  note(494, .4, .28, .025, 'triangle');
  noise(.5, .45, .025, 1800);
}

/** No takers. */
export function playUnsold() {
  note(330, 0, 0.18, 0.06, 'triangle');
  note(247, 0.16, 0.26, 0.06, 'triangle');
}

/** The host jumps past a whole set. */
export function playSkip() {
  noise(0, 0.3, 0.12, 1600);
}
