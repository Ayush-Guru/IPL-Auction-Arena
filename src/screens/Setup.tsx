import { useEffect, useRef, useState } from 'react';
import type { AuctionMode, BotLevel, PlayerPool, Team, TournamentFormat } from '../types';
import type { GameOptions } from '../lib/auction';
import { cr } from '../lib/format';
import { POOL_NAMES, playersForPool } from '../lib/players';
import { TEAM_PRESETS, teamPreset } from '../data/teams';
import { ARENA_ASSETS } from '../data/arena-assets';
import { TeamJersey } from '../components/TeamJersey';
import { StartScreenEffects } from '../components/StartScreenEffects';
import { Crest } from '../components/Crest';
import { pinTeam, toggleTeam } from '../lib/team-selection';
import {
  BID_TIMERS,
  BOT_LEVELS,
  DEFAULT_BID_TIMER,
  MAX_OVERSEAS_XI,
  MIN_BOWLING_OPTIONS,
  MIN_INDIAN_SQUAD,
  MIN_SQUAD,
  PICK_SECONDS,
  maxOverseasFor,
} from '../lib/constants';

const NAME_KEY = 'ipl-auction-name';

/** Decorative navigation mark; button labels remain clear to screen readers. */
function ActionArrow() {
  return <span className="action-arrow" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><path d="M5 12h13M13 6l6 6-6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg></span>;
}

function makeTeams(): Team[] {
  return TEAM_PRESETS.map((p) => ({
    name: p.name,
    owner: '',
    city: p.city,
    venue: p.venue,
    pitch: p.pitch,
    color: p.color,
    bot: true,
  }));
}

function readName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? '';
  } catch {
    return '';
  }
}

function keepName(name: string) {
  try {
    localStorage.setItem(NAME_KEY, name.slice(0, 14));
  } catch {
    /* storage blocked */
  }
}

function requestLandscapeMode() {
  if (!window.matchMedia('(max-width: 960px) and (pointer: coarse)').matches) return;
  try {
    if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
      void document.documentElement.requestFullscreen().catch(() => {});
    }
  } catch { /* Fullscreen is unavailable or denied. */ }
  try {
    const orientation = screen.orientation as ScreenOrientation & { lock?: (value: 'landscape') => Promise<void> };
    const result = orientation?.lock?.('landscape');
    if (result) void result.catch(() => {});
  } catch { /* iOS Safari and unsupported browsers use the rotate overlay instead. */ }
}

export function Setup({
  onStart,
  onHost,
  onJoin,
  joinError,
  busy,
  initialName,
  initialCode,
  onNameChange,
  onGuide,
}: {
  onStart: (opts: GameOptions) => void;
  onHost: (opts: GameOptions, hostTeam: number) => void;
  onJoin: (code: string, name: string) => void;
  joinError: string;
  busy: boolean;
  initialName: string;
  initialCode: string;
  onNameChange: (name: string) => void;
  onGuide: () => void;
}) {
  const [step, setStep] = useState<'name' | 'team' | 'rules'>('name');
  const [name, setName] = useState(() => (initialName || readName()).slice(0, 14));
  const [joinCode, setJoinCode] = useState(initialCode);
  const [joinOpen, setJoinOpen] = useState(Boolean(initialCode));
  const [codeInvalid, setCodeInvalid] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [menuMuted, setMenuMuted] = useState(() => { try { return localStorage.getItem('ipl-menu-muted') === '1'; } catch { return false; } });
  const menuAudio = useRef<AudioContext | null>(null);
  const [teamIdx, setTeamIdx] = useState<number | null>(1);
  const [locking, setLocking] = useState(false);
  const [count, setCount] = useState(10);
  const [teams, setTeams] = useState<Team[]>(makeTeams);
  const [rosterOrder, setRosterOrder] = useState<number[]>(() => TEAM_PRESETS.map((_, i) => i));
  const [vacancies, setVacancies] = useState(0);
  const [purse, setPurse] = useState(120);
  const [maxSquad, setMaxSquad] = useState(15);
  const [mode, setMode] = useState<AuctionMode>('open');
  const [pool, setPool] = useState<PlayerPool>('mixed');
  const [tournamentFormat, setTournamentFormat] = useState<TournamentFormat>('classic');
  const [duelSeconds, setDuelSeconds] = useState<10 | 20 | 30>(30);
  const [bidTimer, setBidTimer] = useState(DEFAULT_BID_TIMER);
  const [botLevel, setBotLevel] = useState<BotLevel>('hard');
  const [showRatings, setShowRatings] = useState(true);
  const [error, setError] = useState('');

  const cleanName = name.trim();
  const named = cleanName.length >= 2;
  const codeReady = /^(?:\d{8}|\d{6}|[A-Z0-9]{4})$/i.test(joinCode.trim());

  useEffect(() => {
    document.body.classList.toggle('start-screen-active', step === 'name');
    return () => document.body.classList.remove('start-screen-active');
  }, [step]);

  useEffect(() => {
    if (joinError) setCodeInvalid(true);
  }, [joinError]);

  useEffect(() => {
    if (step === 'name' && !joinOpen) requestAnimationFrame(() => document.getElementById('start-username')?.focus());
    if (joinOpen) requestAnimationFrame(() => document.getElementById('start-room-code')?.focus());
  }, [step, joinOpen]);

  const playMenuClick = () => {
    if (menuMuted) return;
    try {
      const AudioCtor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return;
      const ctx = menuAudio.current ?? new AudioCtor();
      menuAudio.current = ctx;
      if (ctx.state === 'suspended') void ctx.resume();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const now = ctx.currentTime;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(720, now);
      osc.frequency.exponentialRampToValueAtTime(430, now + 0.075);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.055, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.1);
    } catch { /* Audio is optional; menu works when unavailable. */ }
  };

  const toggleMenuMute = () => {
    if (!menuMuted) playMenuClick();
    setMenuMuted((muted) => {
      const next = !muted;
      try { localStorage.setItem('ipl-menu-muted', next ? '1' : '0'); } catch { /* storage blocked */ }
      return next;
    });
  };

  const playStartImpact = () => {
    if (menuMuted) return;
    try {
      const AudioCtor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return;
      const ctx = menuAudio.current ?? new AudioCtor(); menuAudio.current = ctx;
      if (ctx.state === 'suspended') void ctx.resume();
      const osc = ctx.createOscillator(); const hit = ctx.createGain();
      osc.type = 'triangle'; osc.frequency.setValueAtTime(125, ctx.currentTime); osc.frequency.exponentialRampToValueAtTime(42, ctx.currentTime + .16);
      hit.gain.setValueAtTime(.0001, ctx.currentTime); hit.gain.exponentialRampToValueAtTime(.28, ctx.currentTime + .008); hit.gain.exponentialRampToValueAtTime(.0001, ctx.currentTime + .22);
      osc.connect(hit).connect(ctx.destination); osc.start(); osc.stop(ctx.currentTime + .24);
      const duration = 1.1, buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * duration), ctx.sampleRate), data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 2;
      const crowd = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), ambience = ctx.createGain();
      crowd.buffer = buffer; crowd.loop = true; filter.type = 'lowpass'; filter.frequency.value = 680; ambience.gain.value = .025;
      crowd.connect(filter).connect(ambience).connect(ctx.destination); crowd.start();
      window.setTimeout(() => { try { ambience.gain.setTargetAtTime(0, ctx.currentTime, .35); crowd.stop(ctx.currentTime + 1.2); } catch { /* already stopped */ } }, 1450);
    } catch { /* Optional audio. */ }
  };

  const poolPlayers = playersForPool(pool);
  const poolCount = poolPlayers.length;
  const maxTeamsForPool = Math.floor(poolCount / MIN_SQUAD);
  const indianCount = poolPlayers.filter((p) => p.country === 'India').length;
  const teamsThatFitOverseas = Math.floor(indianCount / (11 - MAX_OVERSEAS_XI));

  useEffect(() => {
    if (step === 'rules') window.scrollTo({ top: 0 });
  }, [step]);

  const minCount = 2;
  const effectiveMaxSquad = pool === 'goated' || mode === 'duel' || mode === 'draft' ? MIN_SQUAD : maxSquad;
  const activeIndices = rosterOrder.slice(0, count - vacancies);
  const myActiveIndex = teamIdx === null ? -1 : activeIndices.indexOf(teamIdx);

  const changeCount = (n: number) => {
    setCount(Math.min(mode === 'draft' ? 2 : mode === 'duel' ? 2 : pool === 'goated' ? 5 : 10, Math.max(minCount, n)));
    setVacancies(0);
    setError('');
  };

  const toggleFranchise = (id: number) => {
    const next = toggleTeam(rosterOrder, activeIndices.length, count, id);
    if (!next) { setError(`Remove a selected team first, then choose another. You can pick ${count} teams.`); return; }
    setRosterOrder(next.order);
    setVacancies(count - next.activeCount);
    setError('');
  };

  const update = (index: number, patch: Partial<Team>) => {
    setTeams((prev) => prev.map((t, i) => (i === index ? { ...t, ...patch } : t)));
  };

  const chooseTeam = (index: number) => {
    if (index !== teamIdx) {
      try { window.navigator.vibrate?.(12); } catch { /* Haptics are optional. */ }
    }
    setTeamIdx(index);
    setRosterOrder((prev) => pinTeam(prev, index));
    setVacancies(0);
    setTeams((prev) =>
      prev.map((t, i) => ({
        ...t,
        bot: i === index ? false : i === teamIdx ? true : t.bot,
        owner: i === index ? t.owner || cleanName : t.owner,
      })),
    );
  };

  const goTeam = () => {
    if (!named) return;
    keepName(cleanName);
    setTeams((prev) => prev.map((team, index) => index === teamIdx ? { ...team, bot: false, owner: cleanName } : team));
    setError('');
    setStep('team');
  };

  const goRules = () => {
    if (teamIdx === null || locking) return;
    setError('');
    setLocking(true);
    if (!menuMuted) {
      try {
        const AudioCtor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AudioCtor) {
          const ctx = menuAudio.current ?? new AudioCtor(); menuAudio.current = ctx;
          if (ctx.state === 'suspended') void ctx.resume();
          [180, 240, 320].forEach((frequency, index) => {
            const osc = ctx.createOscillator(); const gain = ctx.createGain(); const now = ctx.currentTime + index * 0.11;
            osc.type = 'triangle'; osc.frequency.setValueAtTime(frequency, now); osc.frequency.exponentialRampToValueAtTime(frequency * 1.7, now + 0.2);
            gain.gain.setValueAtTime(0.0001, now); gain.gain.exponentialRampToValueAtTime(0.05, now + 0.025); gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
            osc.connect(gain).connect(ctx.destination); osc.start(now); osc.stop(now + 0.3);
          });
        }
      } catch { /* Sound is optional. */ }
    }
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.setTimeout(() => { setStep('rules'); setLocking(false); }, reduced ? 0 : 620);
  };

  const build = (allowOpenSeats = false): GameOptions | null => {
    if (!allowOpenSeats && activeIndices.length !== count) { setError(`Choose ${count - activeIndices.length} more team${count - activeIndices.length === 1 ? '' : 's'} from all 10 franchises before starting on this phone.`); return null; }
    // Online vacancies use temporary default franchises; each friend may replace an open slot.
    const chosenIndices = allowOpenSeats ? rosterOrder.slice(0, count) : activeIndices;
    const active = chosenIndices.map((i) => ({ ...teams[i], name: teams[i].name.trim() || teamPreset(i).name }));
    if (new Set(active.map((t) => t.name.toLowerCase())).size !== active.length) {
      setError('Two teams have the same name. Make them different.');
      return null;
    }
    if (!Number.isFinite(purse) || purse < 10) {
      setError('Purse must be at least 10 crore.');
      return null;
    }
    if (count > maxTeamsForPool) {
      setError(
        `${POOL_NAMES[pool]} has ${poolCount} players. ${count} teams need at least ${count * MIN_SQUAD}. Pick a bigger pool or ${maxTeamsForPool} teams or fewer.`,
      );
      return null;
    }
    if (count > teamsThatFitOverseas) {
      setError(
        `${POOL_NAMES[pool]} has ${indianCount} Indian players. That is only enough for ${teamsThatFitOverseas} teams with at most ${MAX_OVERSEAS_XI} overseas players in each XI. Pick a bigger pool or fewer teams.`,
      );
      return null;
    }
    if (tournamentFormat === 'playoffs' && count < 4) {
      setError('IPL playoffs need at least four teams. Add teams or pick another format.');
      return null;
    }
    if (active.every((t) => t.bot)) {
      setError('Keep at least one human team. Bots can fill the empty seats.');
      return null;
    }
    setError('');
    return { teams: active, purse, maxSquad: effectiveMaxSquad, mode, showRatings, pool, bidTimer, duelSeconds, botLevel, tournamentFormat };
  };

  const start = () => {
    if (teamIdx === null) return;
    const opts = build();
    if (!opts) return;
    const own = opts.teams[myActiveIndex];
    if (own) own.bot = false;
    if (own) own.owner = own.owner || cleanName;
    keepName(cleanName);
    onStart(opts);
  };

  const host = () => {
    if (teamIdx === null) return;
    const opts = build(true);
    if (!opts) return;
    const own = opts.teams[myActiveIndex];
    if (own) own.bot = false;
    if (own) own.owner = own.owner || cleanName;
    keepName(cleanName);
    onHost(opts, myActiveIndex);
  };

  const quickPlay = () => {
    if (!named) return;
    const quickTeams = [0, 1].map((index) => ({ ...makeTeams()[index], bot: index === 1, owner: index === 0 ? cleanName : '' }));
    keepName(cleanName);
    onStart({ teams: quickTeams, purse: 120, maxSquad: 15, mode: 'open', showRatings: true, pool: 'mixed', bidTimer: DEFAULT_BID_TIMER, duelSeconds: 30, botLevel: 'hard', tournamentFormat: 'quick' });
  };

  const join = () => {
    if (!named || !codeReady || busy) return;
    keepName(cleanName);
    onJoin(joinCode, cleanName);
  };

  const chosen = teamIdx === null ? null : TEAM_PRESETS[teamIdx];

  return (
    <div className={`setup setup-v2 ${step === 'name' ? 'setup-start-only' : ''}`}>
      {step === 'name' ? (
        <section className={`start-menu setup-arena ${named ? 'name-ready' : ''}`} aria-label="IPL Auction Arena main menu">
          <StartScreenEffects />
          <div className="start-light-effects" aria-hidden="true"><i className="floodlight-beam beam-left" /><i className="floodlight-beam beam-right" /></div>
          <div className="start-trophy-clear" aria-hidden="true" />
          <div className="start-guru-mark" aria-label="Guru crown"><svg viewBox="0 0 64 40" aria-hidden="true"><path d="M5 7 19 19 32 2l13 17L59 7l-6 27H11L5 7Z" fill="currentColor"/><path d="M11 29h42" stroke="#fff1b6" strokeWidth="2"/><circle cx="5" cy="6" r="3.5" fill="#fff4c5"/><circle cx="32" cy="2" r="3.5" fill="#fff4c5"/><circle cx="59" cy="6" r="3.5" fill="#fff4c5"/></svg><strong>GURU</strong></div>
          <button className="start-settings" type="button" onClick={() => setSettingsOpen((open) => !open)} aria-label="Settings and how to play" aria-expanded={settingsOpen} title="Settings and how to play"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 8.2a3.8 3.8 0 1 0 0 7.6 3.8 3.8 0 0 0 0-7.6Z"/><path d="m19.4 13.5 1.1.9-1.4 2.4-1.4-.5a7.9 7.9 0 0 1-1.5.9l-.2 1.5h-2.8l-.3-1.5a7.9 7.9 0 0 1-1.5-.9l-1.4.5-1.4-2.4 1.1-.9a7.3 7.3 0 0 1 0-1.8l-1.1-.9 1.4-2.4 1.4.5a7.9 7.9 0 0 1 1.5-.9l.3-1.5H16l.2 1.5a7.9 7.9 0 0 1 1.5.9l1.4-.5 1.4 2.4-1.1.9a7.3 7.3 0 0 1 0 1.8Z"/></svg></button>
          {settingsOpen && <div className="start-tools-menu"><button type="button" onClick={() => { setSettingsOpen(false); onGuide(); }}>HOW TO PLAY</button><button type="button" disabled={!named} onClick={() => { setSettingsOpen(false); playStartImpact(); quickPlay(); }}>QUICK PLAY · VS BOTS</button></div>}
          <button className="start-mute" type="button" onClick={toggleMenuMute} aria-label={menuMuted ? 'Turn menu sound on' : 'Mute menu sound'} title={menuMuted ? 'Sound on' : 'Mute sound'}>
            <svg aria-hidden="true" viewBox="0 0 24 24"><path d={menuMuted ? "M4 9v6h4l5 4V5L8 9H4zm12.5 3 4 4m0-4-4 4" : "M4 9v6h4l5 4V5L8 9H4zm12-3a9 9 0 0 1 0 12m-3-9a5 5 0 0 1 0 6"} /></svg>
          </button>
          <div className="start-hero-stack">
            <div className="start-trophy-stage"><i className="trophy-glow" aria-hidden="true" /><img className="start-trophy-art" src="/images/entry-trophy-cutout.png" alt="" /></div>
            <h1 className="entrance-title">IPL AUCTION ARENA</h1>
            <div className="start-menu-content onboard-v2">
            <div className="entry-panel">
              <div className="manager-input-row manager-name-simple">
                <label className="manager-input-copy" htmlFor="start-username"><input id="start-username" className="start-name-input name-input" type="text" value={name} maxLength={14} autoComplete="name" placeholder="Your name" aria-label="Your name" onChange={(e) => { setName(e.target.value); onNameChange(e.target.value.trim()); keepName(e.target.value); }} onKeyDown={(e) => { if (e.key === 'Enter' && named) { playStartImpact(); goTeam(); } }} /></label>
              </div>
              <div className="start-actions">
                <button className="start-action create-action" type="button" disabled={!named} onClick={() => { requestLandscapeMode(); playStartImpact(); goTeam(); }}><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v10M7 12h10"/></svg><span>CREATE</span></button>
                <button className="start-action join-action-main" type="button" disabled={!named} aria-expanded={joinOpen} onClick={() => { requestLandscapeMode(); playStartImpact(); setJoinOpen(true); setCodeInvalid(false); }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14.5 5.5 4 4M4 20l4.5-.9L19 8.6a2.1 2.1 0 0 0-3-3L5.5 16.1 4 20Z"/><path d="M4 20h6"/></svg><span>JOIN</span></button>
              </div>
              {joinOpen && <div className="quick-join-fields">
                <div className="room-code-divider"><span>QUICK CODE FOR PLAYER LOBBIES</span></div>
                <form className={`start-room-form ${codeInvalid ? 'is-invalid' : ''}`} onSubmit={(event) => { event.preventDefault(); requestLandscapeMode(); setCodeInvalid(false); playStartImpact(); join(); }}>
                  <label className="sr-only" htmlFor="start-room-code">Room code</label>
                  <input id="start-room-code" className="start-room-code join-code" type="text" inputMode="numeric" value={joinCode} maxLength={8} autoCapitalize="characters" autoCorrect="off" spellCheck={false} placeholder="ENTER 8-DIGIT ROOM CODE" aria-label="Room code (8 digits)" aria-invalid={codeInvalid} onChange={(e) => { setJoinCode(e.target.value.toUpperCase()); setCodeInvalid(false); }} />
                  <button className="start-go" type="submit" disabled={!named || !codeReady || busy}>{busy ? '…' : 'JOIN ↗'}</button>
                  {joinError && <p className="start-room-error" role="alert">{joinError}</p>}
                </form>
              </div>}
              <button className="quick-play-action" type="button" disabled={!named} onClick={() => { playStartImpact(); quickPlay(); }}>⚡ QUICK PLAY <span>(VS BOTS)</span></button>
            </div>
          </div>
          </div>
        </section>
      ) : null}

      {step === 'team' && (
        <section className={`fighter-select ${chosen ? 'has-team' : ''} ${locking ? 'locking' : ''}`} style={{ ['--team' as string]: chosen?.color ?? '#62d8ff' }} aria-label="Choose your IPL team">
          <header className="team-select-nav">
            <button type="button" className="fighter-back" aria-label="Back" onClick={() => setStep('name')}>←</button>
            <span className="team-nav-crown" aria-hidden="true">♛</span>
            <span className="team-nav-brand"><b>IPL AUCTION ARENA</b><small>AUCTION ROOM · 2026</small></span>
            <span className="team-nav-spacer" />
            <button type="button" className="fighter-audio-toggle" onClick={toggleMenuMute} aria-label={menuMuted ? 'Turn menu sound on' : 'Mute menu sound'}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4Z"/><path d={menuMuted ? "m16 9 5 6m0-6-5 6" : "M16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"}/></svg></button>
            <button type="button" className="team-nav-settings" aria-label="Settings and how to play" onClick={onGuide}><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3.2"/><path d="m19.4 13.5 1 .8-1.4 2.5-1.3-.5a7.5 7.5 0 0 1-1.4.8l-.3 1.5h-2.8l-.3-1.5a7.5 7.5 0 0 1-1.4-.8l-1.3.5-1.4-2.5 1-.8a8 8 0 0 1 0-1.6l-1-.8 1.4-2.5 1.3.5a7.5 7.5 0 0 1 1.4-.8l.3-1.5h2.8l.3 1.5a7.5 7.5 0 0 1 1.4.8l1.3-.5 1.4 2.5-1 .8a8 8 0 0 1 0 1.6Z"/></svg></button>
          </header>
          <div className="fighter-stage team-picker-layout">
            <div className={`jersey-showcase team-showcase ${locking ? 'locked-reveal' : ''}`} key={teamIdx ?? 'none'}>
              <div className="jersey-shape kit-home">
                {chosen ? <TeamJersey name={chosen.name} manager={cleanName || 'PLAYER'} className="fighter-jersey-art" /> : <div className="jersey-empty">SELECT A FRANCHISE</div>}
              </div>
              {chosen ? <>
                <div className="fighter-team-name team-showcase-name">{chosen.name}</div>
                <div className="fighter-pitch team-showcase-venue"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 20V9l9-6 9 6v11M6 20v-7h12v7M9 13v7m6-7v7M2 20h20"/></svg><span>{chosen.venue}</span><b>{chosen.pitch === 'Balanced' ? 'BALANCED PITCH' : chosen.pitch.toUpperCase()}</b></div>
              </> : null}
            </div>
            <div className="team-selector-panel">
              <header><span>Choose your team</span></header>
              <div className="fighter-badges team-grid-v2" role="group" aria-label="IPL teams">
                {TEAM_PRESETS.map((preset, i) => {
                  const asset = ARENA_ASSETS.teams[i];
                  return <button key={preset.name} type="button" className={`fighter-badge team-pick ${teamIdx === i ? 'selected on' : ''}`} style={{ ['--team' as string]: preset.color }} onClick={() => { chooseTeam(i); playMenuClick(); }} aria-label={preset.name} aria-pressed={teamIdx === i}>
                    <span className="team-crest-orb"><img src={asset.crest} alt="" /></span><span className="team-pick-code">{asset.code}</span>
                  </button>;
                })}
              </div>
            </div>
          </div>
          <button type="button" className="lock-in" disabled={teamIdx === null || locking} onClick={goRules}><span>{locking ? `${ARENA_ASSETS.teams[teamIdx ?? 0].code} LOCKED IN` : 'LOCK IN'}</span></button>
          {locking && <span className="lock-stamp" aria-hidden="true">LOCKED</span>}
        </section>
      )}

      {step === 'rules' && chosen && teamIdx !== null && (
        <>
          <div className="your-team" style={{ ['--team' as string]: chosen.color }}>
            <Crest name={chosen.name} color={chosen.color} size={44} />
            <div className="yt-text">
              <div className="yt-label">Your team</div>
              <div className="yt-name">{teams[teamIdx]?.name || chosen.name}</div>
              <div className="yt-meta">
                {chosen.city} · {chosen.venue} · {chosen.pitch}
              </div>
            </div>
            <button type="button" className="setup-audio-toggle" onClick={toggleMenuMute} aria-label={menuMuted ? 'Turn menu sound on' : 'Mute menu sound'}>{menuMuted ? '♫×' : '♫'}</button>
            <button className="btn small ghost" onClick={() => setStep('team')}>
              Change
            </button>
          </div>

          <section className="quick-start-presets" aria-label="Quick start presets">
            <div><strong>Quick Start</strong><small>Pick a ready-to-play setup</small></div>
            <button type="button" onClick={() => { setMode('open'); setPool('goated'); setTournamentFormat('quick'); setCount(2); setVacancies(0); setMaxSquad(12); setPurse(120); if (teamIdx !== null) { setRosterOrder((order) => pinTeam(order, teamIdx)); setTeams((list) => list.map((team, i) => ({ ...team, bot: i !== teamIdx }))); } }}>2-team Quick Cup</button>
            <button type="button" onClick={() => { setMode('duel'); setPool('goated'); setTournamentFormat('quick'); setCount(2); setVacancies(0); setMaxSquad(12); setPurse(120); if (teamIdx !== null) { setRosterOrder((order) => pinTeam(order, teamIdx)); setTeams((list) => list.map((team, i) => ({ ...team, bot: i !== teamIdx }))); } }}>Duel · straight to final</button>
            <button type="button" onClick={() => { setMode('draft'); setPool('goated'); setTournamentFormat('final-only'); setCount(2); setVacancies(0); setMaxSquad(12); setPurse(120); if (teamIdx !== null) { setRosterOrder((order) => pinTeam(order, teamIdx)); setTeams((list) => list.map((team, i) => ({ ...team, bot: i !== teamIdx }))); } }}>Keep or Give</button>
          </section>

          <section className="franchise-picker" aria-label="Choose participating teams">
            <div className="franchise-heading">
              <div><span>YOUR AUCTION · YOUR TEAMS</span><h3>Choose the franchises</h3><p>All 10 teams are available. Tap a selected team to remove it, then pick any other franchise.</p></div>
              <div className="franchise-count"><small>TEAMS</small><div className="stepper"><button type="button" onClick={() => changeCount(count - 1)} disabled={count <= 2} aria-label="Fewer teams">−</button><div className="value">{count}</div><button type="button" onClick={() => changeCount(count + 1)} disabled={count >= (mode === 'draft' ? 2 : mode === 'duel' ? 2 : pool === 'goated' ? 5 : 10)} aria-label="More teams">+</button></div></div>
            </div>
            <div className="franchise-progress" aria-live="polite"><strong>{activeIndices.length} / {count} TEAMS SELECTED</strong><span>{vacancies ? `Choose ${vacancies} more or leave open online` : 'Tap a selected team to swap it'}</span></div>
            {error && (vacancies > 0 || error.startsWith('Remove a selected team')) && <p className="franchise-selection-error" role="status">{error}</p>}
            <div className="franchise-slots">{TEAM_PRESETS.map((preset, id) => {
              const selected = activeIndices.includes(id);
              const mine = id === teamIdx;
              return <div className={`franchise-choice ${selected ? 'selected' : ''}`} key={id} style={{ '--team': teams[id].color } as React.CSSProperties}>
                <button type="button" className="franchise-select" aria-pressed={selected} aria-label={`${teams[id].name}, ${mine ? 'your team' : selected ? 'selected, tap to remove' : 'not selected, tap to add'}`} disabled={mine} onClick={() => toggleFranchise(id)}>
                  <Crest name={teams[id].name} color={teams[id].color} size={28} /><span className="franchise-name"><strong>{teams[id].name}</strong><small>{mine ? 'YOUR TEAM' : selected ? 'SELECTED · TAP TO REMOVE' : 'TAP TO ADD'}</small></span><span className="franchise-check" aria-hidden="true">{selected ? '✓' : '+'}</span>
                </button>
                {selected && !mine && <button type="button" className={`franchise-bot ${teams[id].bot ? 'on' : ''}`} aria-label={`${teams[id].name}: ${teams[id].bot ? 'bot' : 'friend-controlled'}, tap to switch`} aria-pressed={teams[id].bot} onClick={() => update(id, { bot: !teams[id].bot })}>{teams[id].bot ? 'BOT' : 'FRIEND'}</button>}
              </div>;
            })}</div>
            <p className="franchise-note">For online rooms you can leave slots open: friends choose any untaken IPL team. Default teams fill slots that nobody claims. BOT / HUMAN applies to this phone.</p>
          </section>

          <details className="card auction-rules-card">
            <summary>Advanced settings · {POOL_NAMES[pool]} · {mode === 'open' ? 'Open bidding' : mode === 'sealed' ? 'Sealed bids' : mode === 'duel' ? 'Duel' : 'Keep or Give'}</summary>
            <div className="auction-rules-content">
            <div className="section-title">Auction rules</div>
            <div className="field">
              <label htmlFor="player-pool">Player pool</label>
              <select id="player-pool" disabled={mode === 'draft'} value={pool} onChange={(e) => {
                const next = e.target.value as PlayerPool;
                setPool(next);
                setVacancies(0);
                setCount((old) => mode === 'duel' ? Math.min(2, old) : next === 'goated' ? Math.min(5, old) : old);
                setError('');
              }}>
                <option value="goated">GOATED IPL 60 · IPL legends & stars</option>
                <option value="mixed">All players — {playersForPool('mixed').length} (current stars and legends)</option>
                <option value="current">Current stars only — {playersForPool('current').length}</option>
                <option value="legends">IPL legends — {playersForPool('legends').length} (playing and retired greats)</option>
              </select>
              <div className="tiny muted" style={{ marginTop: 6 }}>
                {pool === 'goated' ? 'GOATED IPL 60: 60 curated IPL stars, 2–5 teams, 12 players per squad. IPL fantasy OVRs. To complete legal XIs, auto-fill may exchange players between squads.' : `${poolCount} players · up to ${Math.min(10, maxTeamsForPool)} squads of 12 · ${indianCount} Indian players.`}
              </div>
            </div>

            <div className="field">
              <label>Auction mode</label>
              <div className="option-grid">
                <button className={`option ${mode === 'open' ? 'active' : ''}`} aria-pressed={mode === 'open'} onClick={() => setMode('open')}>
                  <div className="opt-title">Open bidding</div>
                  <div className="opt-sub">Teams raise the bid with quick increments up to 5 crore.</div>
                </button>
                <button className={`option ${mode === 'sealed' ? 'active' : ''}`} aria-pressed={mode === 'sealed'} onClick={() => setMode('sealed')}>
                  <div className="opt-title">Sealed bids</div>
                  <div className="opt-sub">Edit your hidden bid before the reveal. Highest wins.</div>
                </button>
                <button className={`option duel-setup-option ${mode === 'duel' ? 'active' : ''}`} aria-pressed={mode === 'duel'} onClick={() => { setMode('duel'); setVacancies(0); setCount(2); if (tournamentFormat === 'playoffs') setTournamentFormat('quick'); }}>
                  <div className="opt-title">⚡ DUEL DRAFT <span>NEW</span></div>
                  <div className="opt-sub">1v1 · two cards. One secret bid each, one player guaranteed every round. Straight to the final!</div>
                </button>
                <button className={`option draft-setup-option ${mode === 'draft' ? 'active' : ''}`} aria-pressed={mode === 'draft'} onClick={() => { setMode('draft'); setPool('goated'); setVacancies(0); setCount(2); if (tournamentFormat === 'playoffs') setTournamentFormat('quick'); }}>
                  <div className="opt-title">✦ KEEP OR GIVE <span>NEW</span></div>
                  <div className="opt-sub">1v1 · six picks each. Choose one GOATED IPL star, give the other away.</div>
                </button>
              </div>
            </div>

            {mode === 'draft' && <p className="duel-setup-note">12 pairs · 6 turns per team · Pick one and the other goes to your opponent. Matching roles and nationalities make balanced 12-player squads. No bids or purse.</p>}
            {mode === 'duel' && <p className="duel-setup-note">12 rounds · Bowlers → all-rounders → wicketkeepers → batters · Your bid buys exactly one player. If your pick is taken, you get a remaining card at your own bid. Equal bids use rotating priority. Each round has a ₹0.5cr minimum; player base prices don’t apply here. Missed bids automatically get a remaining player for ₹0.5cr.</p>}
            {mode !== 'draft' && <div className="field rules-purse">
              <label htmlFor="rules-purse">Purse per team <span>₹ crore</span></label>
              <div className="row">
                <input aria-label="Purse slider" type="range" min={20} max={300} step={5} value={purse} onChange={(e) => setPurse(Number(e.target.value))} />
                <input id="rules-purse" type="number" min={10} max={500} value={purse} onChange={(e) => setPurse(Number(e.target.value))} />
              </div>
            </div>}

            <div className="rules-settings">
              <div className="rules-settings-head"><span aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M4 7h16M4 17h16M8 4v6m8 4v6" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/></svg></span><div><strong>Match setup</strong><small>The finishing touches</small></div></div>
              <div className="rules-settings-grid">
                <div className="field rules-setting">
                  <label htmlFor="tournament-format">Tournament</label>
                  <select id="tournament-format" disabled={mode === 'duel'} value={mode === 'duel' ? 'final-only' : tournamentFormat} onChange={(e) => setTournamentFormat(e.target.value as TournamentFormat)}>
                    <option value="final-only">1v1 · straight to final</option>
                    <option value="classic">Classic · home &amp; away + final</option>
                    <option value="quick">Quick cup · single round + final</option>
                    <option value="playoffs" disabled={mode === 'duel' || mode === 'draft'}>IPL playoffs · top four</option>
                  </select>
                  {mode === 'duel' && <small>1v1 · straight to the final after XI selection</small>}
                  {mode !== 'duel' && tournamentFormat === 'playoffs' && <small>Qualifier 1, Eliminator, Qualifier 2 &amp; Final · 4+ teams</small>}
                </div>
                <div className="field rules-setting">
                  <label htmlFor="rules-squad-size">Squad size</label>
                  <select id="rules-squad-size" value={effectiveMaxSquad} disabled={pool === 'goated' || mode === 'duel' || mode === 'draft'} onChange={(e) => setMaxSquad(Number(e.target.value))}>
                    {[12, 13, 14, 15].map((n) => <option key={n} value={n}>{n} players</option>)}
                  </select>
                  <small>Max {maxOverseasFor(effectiveMaxSquad)} overseas · min {MIN_INDIAN_SQUAD} Indian</small>
                </div>
                <div className="field rules-setting">
                  <label htmlFor="rules-bot-level">Bot strength</label>
                  <select id="rules-bot-level" value={botLevel} onChange={(e) => setBotLevel(e.target.value as BotLevel)}>
                    {BOT_LEVELS.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                  </select>
                </div>
                {(mode === 'open' || mode === 'duel') && <div className="field rules-setting">
                  <label htmlFor="auction-timer">{mode === 'duel' ? 'Duel timer' : 'Time after each bid'}</label>
                  {mode === 'duel' ? <select id="auction-timer" value={duelSeconds} onChange={(e) => setDuelSeconds(Number(e.target.value) as 10 | 20 | 30)}>{[10, 20, 30].map(n => <option key={n} value={n}>{n} seconds</option>)}</select> : <select id="auction-timer" value={bidTimer} onChange={(e) => setBidTimer(Number(e.target.value))}>{BID_TIMERS.map(n => <option key={n} value={n}>{n} seconds</option>)}</select>}
                </div>}
              </div>
              <div className="rules-tip">{mode === 'draft' ? 'No clock · pick on your turn' : mode === 'duel' ? 'Missed bid: ₹0.5cr · results stay visible for 12 seconds' : `${BOT_LEVELS.find((l) => l.id === botLevel)?.note} Clock resets after each bid.`}</div>
            </div>

            <div className="switch-row" style={{ marginTop: 12 }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: 14 }}>Show player ratings</div>
                <div className="muted small">Turn off for blind mode.</div>
              </div>
              <button
                className={`switch ${showRatings ? 'on' : ''}`}
                onClick={() => setShowRatings(!showRatings)}
                role="switch"
                aria-checked={showRatings}
                aria-label="Show player ratings"
              />
            </div>
            </div>
          </details>

          <details className="card sheet">
            <summary>Teams · {count} in this auction</summary>
            <div className="seat-actions">
              <span className="tiny muted">
                {activeIndices.filter((i) => teams[i].bot).length} bot ·{' '}
                {activeIndices.length - activeIndices.filter((i) => teams[i].bot).length} human
              </span>
            </div>
            <div className="bot-modes">
              <button
                className="bot-mode"
                onClick={() =>
                  setTeams((prev) =>
                    prev.map((t, i) => (i === teamIdx ? { ...t, bot: false } : activeIndices.includes(i) ? { ...t, bot: true } : t)),
                  )
                }
              >
                <b>All bots</b>
                <span>Every other team bids on its own.</span>
              </button>
              <button
                className="bot-mode"
                onClick={() => setTeams((prev) => prev.map((t) => ({ ...t, bot: false })))}
              >
                <b>No bots</b>
                <span>You bid for every team on this phone.</span>
              </button>
            </div>
            <p className="tiny muted" style={{ marginTop: 8 }}>
              For some bots, tap the Bot button on a team below.
            </p>
            <div className="team-inputs">
              {activeIndices.map((i) => { const team = teams[i]; return (
                <div className={`team-box ${i === teamIdx ? 'mine' : ''}`} key={i}>
                  <div className="team-box-head">
                    <Crest name={team.name || teamPreset(i).name} color={team.color} size={22} />
                    <span className="team-no">{String(i + 1).padStart(2, '0')}</span>
                    <span className="city-tag">
                      {i === teamIdx ? 'Your team · ' : ''}
                      {team.city}
                    </span>
                    {i !== teamIdx && (
                      <button
                        className={`seat ${team.bot ? 'bot' : ''}`}
                        aria-label={`Toggle bot for team ${i + 1}`}
                        aria-pressed={team.bot}
                        onClick={() => update(i, { bot: !team.bot })}
                      >
                        {team.bot ? 'Bot' : 'Human'}
                      </button>
                    )}
                  </div>
                  <div className="two-cols">
                    <input
                      type="text"
                      value={team.name}
                      maxLength={28}
                      placeholder={`Team ${i + 1} name`}
                      aria-label={`Team ${i + 1} name`}
                      onChange={(e) => update(i, { name: e.target.value })}
                    />
                    <input
                      type="text"
                      value={i === teamIdx && !team.owner ? cleanName : team.owner}
                      maxLength={24}
                      placeholder="Owner name"
                      aria-label={`Team ${i + 1} owner`}
                      onChange={(e) => update(i, { owner: e.target.value })}
                    />
                  </div>
                </div>
              ); })}
            </div>
            <p className="tiny muted" style={{ marginTop: 10 }}>
              Online friends pick any unclaimed IPL franchise, replacing an open team slot and its bot setting.
            </p>
          </details>

          <details className="card sheet">
            <summary>Squad and XI rules</summary>
            <ul className="rule-list" style={{ marginTop: 12 }}>
              <li>Every squad has {MIN_SQUAD} to {effectiveMaxSquad} players.</li>
              <li>
                At least {MIN_INDIAN_SQUAD} Indian players, and at most {maxOverseasFor(effectiveMaxSquad)} overseas players in
                a {effectiveMaxSquad}-player squad.
              </li>
              <li>Playing XI: 11 players, one wicketkeeper, {MIN_BOWLING_OPTIONS} bowling options, at most {MAX_OVERSEAS_XI} overseas.</li>
              <li>Every team also picks 1 impact player in {PICK_SECONDS / 60} minutes.</li>
              <li>{mode === 'draft' ? '12 rounds, six turns each. Keep one of each matched pair and give the other to your rival.' : mode === 'duel' ? '12 rounds, bowlers first. Every team receives one player per round.' : 'Sets: Marquee, Batters, Wicketkeepers, All-rounders, Fast bowlers, Spinners. The host can skip a set.'}</li>
              <li>The selected tournament format controls the season and final.</li>
            </ul>
          </details>

          <details className="card sheet">
            <summary>How it works</summary>
            <p className="small muted" style={{ marginTop: 10 }}>
              {mode === 'draft' ? 'There are no bids or purse in Keep or Give. Each team chooses six times and receives 12 players.' : mode === 'duel' ? `Every team starts with ${cr(purse)}. Each round, secretly pick one card and bid at least 0.5 crore. Direct winners are settled first; other teams get remaining cards at their own bid. Ties use rotating priority.` : `Every team starts with ${cr(purse)}. Base prices run from 0.5 to 2 crore. The game keeps 0.5 crore back for each player a team still needs. Short squads are filled from the unsold pool.`} Then each team picks its XI and impact player before the season.
            </p>
          </details>

          {(error || joinError) && (
            <div className="error" role="alert" style={{ marginTop: 12 }}>
              {error || joinError}
            </div>
          )}

          <div className="start-actions sticky-cta-bar">
            <button className="btn primary wide setup-action" onClick={start}>
              <span className="action-copy"><strong>START AUCTION</strong><small aria-hidden="true">SOLO / VS BOTS</small></span><ActionArrow />
            </button>
            <button className="btn gold-outline wide setup-action secondary-action" onClick={host} disabled={busy}>
              <span className="action-copy"><strong>{busy ? 'Opening the room…' : 'HOST ROOM WITH FRIENDS'}</strong><small aria-hidden="true">ONLINE MULTIPLAYER</small></span><ActionArrow />
            </button>
            <div className="footer-note">
              {named ? `Playing as ${cleanName}. ` : ''}The starting order is drawn at random.
            </div>
          </div>
        </>
      )}
    </div>
  );
}
