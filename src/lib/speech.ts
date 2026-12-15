import { setMusicDucked } from './music';

let enabled = true;
let cue: HTMLAudioElement | null = null;
let generation = 0;

type SpeechKind = 'talk' | 'bid';
type AuctionCue = 'welcome' | 'sold' | 'unsold';

export function setSpeechEnabled(value: boolean) {
  enabled = value;
  if (!value) cancelSpeech();
}

export function cancelSpeech() {
  generation += 1;
  setMusicDucked(false);
  if (cue) {
    cue.pause();
    cue.currentTime = 0;
    cue = null;
  }
  try {
    window.speechSynthesis?.cancel();
  } catch {
    /* speech is optional */
  }
}

/** Play a recorded AI auctioneer cue, followed by the current lot details.
 * Browsers that block audio still get the normal system-voice announcement. */
export function announceAuction(kind: AuctionCue, details: string) {
  if (!enabled) return;
  cancelSpeech();
  const current = generation;
  const audio = new Audio(`${import.meta.env.BASE_URL}audio/auction-${kind}.mp3`);
  audio.volume = 1;
  audio.playbackRate = 1.08;
  cue = audio;
  setMusicDucked(true);
  let finished = false;
  const finish = () => {
    if (finished || current !== generation) return;
    finished = true;
    cue = null;
    setMusicDucked(false);
    speak(details);
  };
  audio.onended = finish;
  audio.onerror = finish;
  audio.play().catch(finish);
}

/** Dynamic names and bids use the best available English system voice. */
export function speak(text: string, kind: SpeechKind = 'talk') {
  if (!enabled) return;
  const synth = typeof window !== 'undefined' ? window.speechSynthesis : undefined;
  if (!synth) return;
  try {
    if (kind === 'bid' && (cue || synth.speaking || synth.pending)) return;
    if (kind === 'talk') cancelSpeech();
    const current = generation;
    const utter = new SpeechSynthesisUtterance(text);
    const voices = synth.getVoices();
    utter.voice = voices.find((v) => /^en-IN/i.test(v.lang))
      ?? voices.find((v) => /^en/i.test(v.lang) && /natural|neural|enhanced/i.test(v.name))
      ?? voices.find((v) => /^en/i.test(v.lang)) ?? null;
    utter.lang = utter.voice?.lang ?? 'en-IN';
    utter.rate = 1.12;
    utter.pitch = 0.95;
    utter.volume = 1;
    utter.onstart = () => { if (generation === current) setMusicDucked(true); };
    utter.onend = utter.onerror = () => { if (generation === current) setMusicDucked(false); };
    synth.speak(utter);
  } catch {
    /* ignore unsupported browsers */
  }
}
