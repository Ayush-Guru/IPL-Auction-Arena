import { setMusicDucked } from './music';
import { audioGain } from './audio-levels';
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

function preferredAuctioneer(synth: SpeechSynthesis): SpeechSynthesisVoice | null {
  if (auctioneerVoice) return auctioneerVoice;
  const english = auctioneerVoices();
  auctioneerVoice = english.find(voice => voice.voiceURI === savedVoice()) ?? english[0] ?? null;
  return auctioneerVoice;
}

/** Preview uses the same voice and delivery settings as every live announcement. */
export function previewAuctioneer() {
  if (typeof window === 'undefined' || !window.speechSynthesis || typeof SpeechSynthesisUtterance === 'undefined') return;
  cancelSpeech();
  const utter = new SpeechSynthesisUtterance('Welcome to the GURU IPL Auction Arena. Sold for twelve crore. Next player, please.');
  utter.voice = preferredAuctioneer(window.speechSynthesis);
  utter.lang = utter.voice?.lang ?? 'en-IN';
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
 * A recorded Indian-English auctioneer says the player's name. Optional sale
 * cues play first. Unknown players or blocked recordings use system speech.
 */
export function announcePlayer(playerId: string, name: string, kind?: AuctionCue, sale?: { team: string; price: number }) {
  if (!enabled || !voicePreferred()) return;
  // Keep names, prices and results in the same selected voice for the session.
  if (typeof window !== 'undefined' && window.speechSynthesis && typeof SpeechSynthesisUtterance !== 'undefined') {
    const spokenPrice = sale?.price.toString().replace('.', ' point ');
    const saleLine = sale ? `${sale.price >= 15 ? 'A marquee signing. ' : ''}Sold to ${sale.team} for ${spokenPrice} crore. Next player.` : 'Sold. Next player.';
    const prefix = kind === 'welcome' ? 'Welcome to the arena. Next player.' : kind === 'sold' ? saleLine : kind === 'unsold' ? 'Unsold. Next player.' : 'Next player.';
    speak(`${prefix} ${name}.`);
    return;
  }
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
  if (!enabled || !voicePreferred()) return;
  const synth = typeof window !== 'undefined' ? window.speechSynthesis : undefined;
  if (!synth) return;
  try {
    if (kind === 'bid' && (cue || synth.speaking || synth.pending)) return;
    if (kind === 'talk') cancelSpeech();
    const current = generation;
    const utter = new SpeechSynthesisUtterance(text);
    utter.voice = preferredAuctioneer(synth);
    utter.lang = utter.voice?.lang ?? 'en-IN';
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
