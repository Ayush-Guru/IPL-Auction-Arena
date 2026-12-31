import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AuctioneerVoicePicker } from './AuctioneerVoicePicker';
import { Icon } from './Icon';
import { useModalFocus } from './useModalFocus';
import { effectsPreferred, setEffectsPreferred } from '../lib/sound';
import { musicEnabled, refreshMusicVolume, setMusicEnabled } from '../lib/music';
import { audioLevel, setAudioLevel, type AudioChannel } from '../lib/audio-levels';

type Performance = 'auto' | 'low' | 'full';
function performancePreference(): Performance {
  try { const v = localStorage.getItem('guru-performance'); return v === 'low' || v === 'full' ? v : 'auto'; } catch { return 'auto'; }
}
function applyPerformance(v: Performance) {
  document.documentElement.dataset.performance = v;
  try { localStorage.setItem('guru-performance', v); } catch { /* optional */ }
}
export function ArenaSettingsButton({ compact = false, onGuide }: { compact?: boolean; onGuide?: () => void }) {
  const [open, setOpen] = useState(false);
  useEffect(() => { document.documentElement.dataset.performance = performancePreference(); }, []);
  return <><button type="button" className={`arena-settings-trigger ${compact ? 'compact' : ''}`} onClick={() => setOpen(true)} aria-label="Game settings" title="Game settings"><Icon name="settings" size={18}/>{!compact && <span>Settings</span>}</button>
    {open && <ArenaSettingsDialog onClose={() => setOpen(false)} onGuide={onGuide}/>}</>;
}
export function ArenaSettingsDialog({ onClose, onGuide }: { onClose: () => void; onGuide?: () => void }) {
  const focus = useModalFocus(onClose);
  const [music, setMusic] = useState(musicEnabled);
  const [effects, setEffects] = useState(effectsPreferred);
  const [performance, setPerformance] = useState(performancePreference);
  const [levels, setLevels] = useState(() => ({ voice: audioLevel('voice'), effects: audioLevel('effects'), crowd: audioLevel('crowd'), music: audioLevel('music') }));
  const changeLevel = (channel: AudioChannel, value: number) => {
    setAudioLevel(channel, value);
    setLevels(current => ({ ...current, [channel]: value }));
    if (channel === 'music') refreshMusicVolume();
  };
  return createPortal(<div className="command-drawer-backdrop" onClick={onClose}><div className="command-drawer account-dialog" ref={focus} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Audio and performance" onClick={e => e.stopPropagation()}>
    <header><h2>Audio &amp; performance</h2><button type="button" onClick={onClose} aria-label="Close settings">×</button></header>
    <div className="command-drawer-body account-content">{onGuide && <button type="button" className="btn gold-outline wide" onClick={() => { onClose(); onGuide(); }}>How to play</button>}<AuctioneerVoicePicker/>
      <div className="account-box"><label><input type="checkbox" checked={music} onChange={e => { setMusic(e.target.checked); setMusicEnabled(e.target.checked); }}/> Stadium music</label>
        <label><input type="checkbox" checked={effects} onChange={e => { setEffects(e.target.checked); setEffectsPreferred(e.target.checked); }}/> Sound effects</label></div>
      <fieldset className="audio-levels"><legend>Volume</legend>
        {([['voice', 'Auctioneer'], ['effects', 'Sound effects'], ['crowd', 'Crowd'], ['music', 'Stadium music']] as const).map(([channel, label]) =>
          <label key={channel}><span>{label}</span><input type="range" min={0} max={100} step={5} value={levels[channel]} onChange={e => changeLevel(channel, Number(e.target.value))}/><output>{levels[channel]}%</output></label>)}
      </fieldset>
      <label className="account-box">Visual effects<select value={performance} onChange={e => { const v = e.target.value as Performance; setPerformance(v); applyPerformance(v); }}>
        <option value="auto">Automatic</option><option value="low">Low · reduced motion</option><option value="full">Full effects</option>
      </select></label>
    </div>
  </div></div>, document.body);
}
