import { useEffect, useId, useState } from 'react';
import { auctioneerVoicePreference, auctioneerVoices, previewAuctioneer, setAuctioneerVoice, setVoiceDelivery, setVoicePreferred, voiceDelivery, voicePreferred, type VoiceDelivery } from '../lib/speech';

export function AuctioneerVoicePicker() {
  const [voices, setVoices] = useState(auctioneerVoices);
  const [selected, setSelected] = useState(auctioneerVoicePreference);
  const [delivery, setDelivery] = useState(voiceDelivery);
  const [enabled, setEnabled] = useState(voicePreferred);
  const id = useId();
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
    <label><input type="checkbox" checked={enabled} onChange={e => { setEnabled(e.target.checked); setVoicePreferred(e.target.checked); }} /> Auctioneer announcements</label>
    <label htmlFor={id}>Auctioneer voice</label>
    <select id={id} value={voices.some(v => v.voiceURI === selected) ? selected : ''} onChange={event => {
      setSelected(event.target.value); setAuctioneerVoice(event.target.value);
    }}>
      <option value="">Automatic · best available</option>
      {voices.map(voice => <option key={voice.voiceURI} value={voice.voiceURI}>{voice.name} · {voice.lang}</option>)}
    </select>
    <label>Delivery<select value={delivery} onChange={e => { const v = e.target.value as VoiceDelivery; setDelivery(v); setVoiceDelivery(v); }}>
      <option value="calm">Calm</option><option value="energetic">Energetic</option><option value="cinematic">Cinematic</option>
    </select></label>
    <button type="button" className="btn ghost" onClick={previewAuctioneer}>▶ Preview voice</button>
    <small>One voice for announcements and bids. Available voices depend on your device.</small>
  </section>;
}
