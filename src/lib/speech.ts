import { setMusicDucked } from './music';
import voicedPlayerIds from '../data/voiced-players.json';

let enabled = true;
let cue: HTMLAudioElement | null = null;
let generation = 0;
const recordedNames = new Set(voicedPlayerIds);

type SpeechKind = 'talk' | 'bid';
type AuctionCue = 'welcome' | 'sold' | 'unsold';

export function hasRecordedName(playerId: string): boolean {
  return recordedNames.has(playerId.replace(/-ipl$/, ''));
}

export function setSpeechEnabled(value: boolean) {
  enabled = value;
  if (!value) cancelSpeech();
}

export function cancelSpeech() {
  generation += 1;
  setMusicDucked(false);
  if (cue) {
    cue.pause();
    try { cue.currentTime = 0; } catch { /* audio has not loaded yet */ }
    cue = null;
  }
  try {
    window.speechSynthesis?.cancel();
  } catch {
    /* speech is optional */
  }
}

/** Play one clip; stale callbacks can never announce an earlier lot. */
function playClip(path: string, current: number, finished: (ok: boolean) => void) {
  if (!enabled || current !== generation) return;
  const audio = new Audio(`${import.meta.env.BASE_URL}${path}`);
  audio.volume = 1;
  audio.preload = 'auto';
  cue = audio;
  let settled = false;
  const finish = (ok: boolean) => {
    if (settled || current !== generation) return;
    settled = true;
    if (cue === audio) cue = null;
    finished(ok);
  };
  audio.onended = () => finish(true);
  audio.onerror = () => finish(false);
  try { void audio.play().catch(() => finish(false)); }
  catch { finish(false); }
}

/**
 * A recorded Indian-English auctioneer says the player's name. Optional sale
 * cues play first. Unknown players or blocked recordings use system speech.
 */
export function announcePlayer(playerId: string, name: string, kind?: AuctionCue) {
  if (!enabled) return;
  cancelSpeech();
  const current = generation;
  setMusicDucked(true);
  const sayName = () => {
    if (!enabled || generation !== current) return;
    if (!hasRecordedName(playerId)) {
      setMusicDucked(false);
      speak(`Next player. ${name}.`);
      return;
    }
    playClip(`audio/players/${playerId.replace(/-ipl$/, '')}.mp3`, current, (ok) => {
      setMusicDucked(false);
      if (!ok) speak(`Next player. ${name}.`);
    });
  };
  if (kind) playClip(`audio/auction-${kind}.mp3`, current, sayName);
  else sayName();
}

/** Dynamic bids and names without a recording use an available system voice. */
export function speak(text: string, kind: SpeechKind = 'talk') {
  if (!enabled) return;
  const synth = typeof window !== 'undefined' ? window.speechSynthesis : undefined;
  if (!synth) return;
  try {
    if (kind === 'bid' && (cue || synth.speaking || synth.pending)) return;
    if (kind === 'talk') cancelSpeech();
    const current = generation;
    const utter = new SpeechSynthesisUtterance(text);
    const english = synth.getVoices().filter((voice) => /^en(?:-|$)/i.test(voice.lang));
    const score = (voice: SpeechSynthesisVoice) =>
      (/^en-IN\b/i.test(voice.lang) ? 100 : 0) + (/natural|neural|enhanced/i.test(voice.name) ? 35 : 0) + (/google|microsoft/i.test(voice.name) ? 10 : 0);
    utter.voice = english.sort((a, b) => score(b) - score(a))[0] ?? null;
    utter.lang = utter.voice?.lang ?? 'en-IN';
    utter.rate = 1.02;
    utter.pitch = 1;
    utter.volume = 1;
    utter.onstart = () => { if (generation === current) setMusicDucked(true); };
    utter.onend = utter.onerror = () => { if (generation === current) setMusicDucked(false); };
    synth.speak(utter);
  } catch {
    /* ignore unsupported browsers */
  }
}
