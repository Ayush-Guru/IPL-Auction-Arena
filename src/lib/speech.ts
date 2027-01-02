import { setMusicDucked } from './music';
import { audioGain } from './audio-levels';
import { bidLine, commentaryLanguage, cueLine, playerLine, saleLine, welcomeLine, type CommentaryLanguage } from './commentary';
import voicedPlayerIds from '../data/voiced-players.json';

let enabled = true;
let cue: HTMLAudioElement | null = null;
let generation = 0;
const recordedNames = new Set(voicedPlayerIds);
let auctioneerVoice: SpeechSynthesisVoice | null = null;
const VOICE_KEY = 'guru-auctioneer-voice';
const DELIVERY_KEY = 'guru-auctioneer-delivery';
const VOICE_ON_KEY = 'guru-auctioneer-enabled';
export type VoiceDelivery = 'calm' | 'energetic' | 'cinematic';
export function voiceDelivery(): VoiceDelivery {
  try { const v = localStorage.getItem(DELIVERY_KEY); return v === 'calm' || v === 'cinematic' ? v : 'energetic'; } catch { return 'energetic'; }
}
export function voicePreferred(): boolean { try { return localStorage.getItem(VOICE_ON_KEY) !== 'off'; } catch { return true; } }
export function setVoiceDelivery(v: VoiceDelivery) { try { localStorage.setItem(DELIVERY_KEY, v); } catch { /* optional */ } }
export function setVoicePreferred(v: boolean) { try { localStorage.setItem(VOICE_ON_KEY, v ? 'on' : 'off'); } catch { /* optional */ } if (!v) cancelSpeech(); }
function deliverySettings() {
  const v = voiceDelivery();
  return v === 'calm' ? { rate: .88, pitch: .94 } : v === 'cinematic' ? { rate: .85, pitch: .9 } : { rate: .94, pitch: .94 };
}

function savedVoice(): string {
  try { return localStorage.getItem(VOICE_KEY) ?? ''; } catch { return ''; }
}

export function auctioneerVoices(): SpeechSynthesisVoice[] {
  if (typeof window === 'undefined' || !window.speechSynthesis) return [];
  const score = (voice: SpeechSynthesisVoice) =>
    (/^en-IN\b/i.test(voice.lang) ? 80 : 0) +
    (/natural|neural|enhanced|premium|online/i.test(voice.name) ? 45 : 0) +
    (/^en-GB\b/i.test(voice.lang) ? 12 : 0) +
    (/male|rishi|prabhat|guy|david/i.test(voice.name) ? 4 : 0);
  return window.speechSynthesis.getVoices().filter(voice => /^en(?:-|$)/i.test(voice.lang)).sort((a, b) => score(b) - score(a));
}

export function setAuctioneerVoice(uri: string) {
  try { if (uri) localStorage.setItem(VOICE_KEY, uri); else localStorage.removeItem(VOICE_KEY); } catch { /* storage is optional */ }
  auctioneerVoice = null;
}

export function auctioneerVoicePreference() { return savedVoice(); }

function hindiVoices(): SpeechSynthesisVoice[] {
  if (typeof window === 'undefined' || !window.speechSynthesis) return [];
  return window.speechSynthesis.getVoices().filter(voice => /^hi(?:-|$)/i.test(voice.lang));
}

function preferredAuctioneer(synth: SpeechSynthesis, language = commentaryLanguage()): SpeechSynthesisVoice | null {
  if (language === 'hi') {
    const hindi = hindiVoices();
    return hindi.find(voice => voice.voiceURI === savedVoice()) ?? hindi[0] ?? null;
  }
  if (auctioneerVoice) return auctioneerVoice;
  const english = auctioneerVoices();
  auctioneerVoice = english.find(voice => voice.voiceURI === savedVoice()) ?? english[0] ?? null;
  return auctioneerVoice;
}

/** Preview uses the same voice and delivery settings as every live announcement. */
export function previewAuctioneer() {
  if (typeof window === 'undefined' || !window.speechSynthesis || typeof SpeechSynthesisUtterance === 'undefined') return;
  cancelSpeech();
  const language = commentaryLanguage();
  const utter = new SpeechSynthesisUtterance(`${welcomeLine(language)} ${saleLine(12, 'Mumbai Indians', language)}`);
  utter.voice = preferredAuctioneer(window.speechSynthesis, language);
  utter.lang = utter.voice?.lang ?? (language === 'hi' ? 'hi-IN' : 'en-IN');
  const delivery = deliverySettings();
  utter.rate = delivery.rate;
  utter.pitch = delivery.pitch;
  utter.volume = audioGain('voice');
  window.speechSynthesis.speak(utter);
}

if (typeof window !== 'undefined' && window.speechSynthesis) {
  preferredAuctioneer(window.speechSynthesis);
  window.speechSynthesis.addEventListener('voiceschanged', () => {
    auctioneerVoice = null;
    preferredAuctioneer(window.speechSynthesis);
  });
}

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
  audio.volume = audioGain('voice');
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
 * The recorded human auctioneer says the player's name; commentary in the
 * selected language carries the result. Recordings win over system speech so
 * the studio voice is never replaced by a robot mid-auction.
 */
export function announcePlayer(playerId: string, name: string, kind?: AuctionCue, sale?: { team: string; price: number }) {
  if (!enabled || !voicePreferred()) return;
  const language = commentaryLanguage();
  cancelSpeech();
  const current = generation;
  setMusicDucked(true);
  const tag = playerLine(name, language);
  const result = cueLine(kind, sale, language);
  const full = [tag, result].filter(Boolean).join(' ');
  const key = playerId.replace(/-ipl$/, '');
  const afterCue = () => {
    if (!enabled || generation !== current) return;
    if (!recordedNames.has(key)) {
      setMusicDucked(false);
      speak(full);
      return;
    }
    playClip(`audio/players/${key}.mp3`, current, (ok) => {
      setMusicDucked(false);
      if (!ok) { speak(full); return; }
      // The name is on tape, so only the price or result needs a voice.
      if (result) speak(result);
    });
  };
  if (kind) playClip(`audio/auction-${kind}.mp3`, current, () => afterCue());
  else afterCue();
}

/** Live bid call in the selected commentary language. */
export function speakBid(bidCrore: number | null, team: string) {
  if (bidCrore === null) return;
  speak(bidLine(bidCrore, team), 'bid');
}

/** Dynamic bids and names without a recording use an available system voice. */
export function speak(text: string, kind: SpeechKind = 'talk') {
  if (!enabled || !voicePreferred()) return;
  const synth = typeof window !== 'undefined' ? window.speechSynthesis : undefined;
  if (!synth) return;
  try {
    if (kind === 'bid' && (cue || synth.speaking || synth.pending)) return;
    if (kind === 'talk') cancelSpeech();
    const current = generation;
    const language = commentaryLanguage();
    const utter = new SpeechSynthesisUtterance(text);
    utter.voice = preferredAuctioneer(synth, language);
    utter.lang = utter.voice?.lang ?? (language === 'hi' ? 'hi-IN' : 'en-IN');
    const delivery = deliverySettings();
    utter.rate = kind === 'bid' ? Math.min(1.05, delivery.rate + .04) : delivery.rate;
    utter.pitch = delivery.pitch;
    utter.volume = audioGain('voice');
    utter.onstart = () => { if (generation === current) setMusicDucked(true); };
    utter.onend = utter.onerror = () => { if (generation === current) setMusicDucked(false); };
    synth.speak(utter);
  } catch {
    /* ignore unsupported browsers */
  }
}
