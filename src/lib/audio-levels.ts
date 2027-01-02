export type AudioChannel = 'voice' | 'effects' | 'crowd' | 'music';
const KEY = 'guru-audio-levels';
const defaults = { voice: 100, effects: 100, crowd: 100, music: 100 };
let levels = { ...defaults };
try {
  const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}');
  for (const channel of Object.keys(defaults) as AudioChannel[]) {
    if (typeof saved[channel] === 'number' && Number.isFinite(saved[channel])) levels[channel] = Math.max(0, Math.min(100, saved[channel]));
  }
} catch { /* Storage may be unavailable. */ }

export const audioLevel = (channel: AudioChannel) => levels[channel];
export const audioGain = (channel: AudioChannel) => levels[channel] / 100;
export function setAudioLevel(channel: AudioChannel, value: number) {
  if (!Number.isFinite(value)) return;
  levels = { ...levels, [channel]: Math.max(0, Math.min(100, value)) };
  try { localStorage.setItem(KEY, JSON.stringify(levels)); } catch { /* optional storage */ }
}
