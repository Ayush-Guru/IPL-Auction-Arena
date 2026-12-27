import { useEffect, useState } from 'react';
import { auctioneerVoicePreference, auctioneerVoices, previewAuctioneer, setAuctioneerVoice } from '../lib/speech';

export function AuctioneerVoicePicker() {
  const [voices, setVoices] = useState(auctioneerVoices);
  const [selected, setSelected] = useState(auctioneerVoicePreference);
  useEffect(() => {
    const synth = window.speechSynthesis;
    if (!synth) return;
    const refresh = () => setVoices(auctioneerVoices());
    refresh();
    synth.addEventListener('voiceschanged', refresh);
    return () => synth.removeEventListener('voiceschanged', refresh);
  }, []);
  if (typeof window === 'undefined' || !window.speechSynthesis) return <p className="voice-note">Speech is unavailable in this browser.</p>;
  return <section className="voice-picker">
    <label htmlFor="auctioneer-voice">Auctioneer voice</label>
    <select id="auctioneer-voice" value={voices.some(v => v.voiceURI === selected) ? selected : ''} onChange={event => {
      setSelected(event.target.value); setAuctioneerVoice(event.target.value);
    }}>
      <option value="">Automatic · best available</option>
      {voices.map(voice => <option key={voice.voiceURI} value={voice.voiceURI}>{voice.name} · {voice.lang}</option>)}
    </select>
    <button type="button" className="btn ghost" onClick={previewAuctioneer}>▶ Preview voice</button>
    <small>One voice for announcements and bids. Available voices depend on your device.</small>
  </section>;
}
