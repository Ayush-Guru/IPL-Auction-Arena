import { audioGain } from './audio-levels';
/** Local, optional background music. It never changes the multiplayer game state. */
const MUSIC_KEY = 'ipl-auction-music-v1';
const NORMAL_VOLUME = 0.14;
const DUCKED_VOLUME = 0.035;
let track: HTMLAudioElement | null = null;
let active = false;
let masterEnabled = true;
let ducked = false;
let preference: boolean | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());
export const musicPlaying = () => Boolean(track && !track.paused);
export function subscribeMusic(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function musicEnabled(): boolean {
  if (preference !== null) return preference;
  try { preference = localStorage.getItem(MUSIC_KEY) !== 'off'; }
  catch { preference = true; }
  return preference;
}

function sync() {
  if (typeof window === 'undefined') return;
  const shouldPlay = active && masterEnabled && musicEnabled() && !document.hidden;
  if (!shouldPlay) {
    track?.pause();
    return;
  }
  if (!track) {
    track = new Audio(`${import.meta.env.BASE_URL}audio/auction-bed.mp3`);
    track.loop = true;
    track.preload = 'auto';
    track.addEventListener('play', notify);
    track.addEventListener('pause', notify);
  }
  refreshMusicVolume();
  // A browser may require a gesture. The pointer/keyboard listener below retries.
  if (track.paused) void track.play().then(notify).catch(notify);
}

const retry = (event: Event) => {
  // The music button decides whether this gesture starts or mutes the track.
  if (event.target instanceof Element && event.target.closest('.music-toggle')) return;
  sync();
};
export function retryMusic() { sync(); }

export function setMusicActive(value: boolean) {
  if (typeof window === 'undefined' || active === value) return;
  active = value;
  if (active) {
    window.addEventListener('pointerdown', retry);
    window.addEventListener('keydown', retry);
    document.addEventListener('visibilitychange', retry);
  } else {
    window.removeEventListener('pointerdown', retry);
    window.removeEventListener('keydown', retry);
    document.removeEventListener('visibilitychange', retry);
  }
  sync();
}

export function setMusicEnabled(value: boolean) {
  preference = value;
  try { localStorage.setItem(MUSIC_KEY, value ? 'on' : 'off'); } catch { /* optional */ }
  sync();
}

export function setMusicMasterEnabled(value: boolean) {
  masterEnabled = value;
  sync();
}

export function setMusicDucked(value: boolean) {
  ducked = value;
  refreshMusicVolume();
}

export function refreshMusicVolume() {
  if (track) track.volume = (ducked ? DUCKED_VOLUME : NORMAL_VOLUME) * audioGain('music');
}
