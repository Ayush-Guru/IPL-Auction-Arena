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
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const pendingLaunch = useRef<(() => void) | null>(null);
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
  const [modeDetailsOpen, setModeDetailsOpen] = useState(false);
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

  useEffect(() => {
    if (countdown === null) return;
    if (countdown === 0) {
      playStartImpact();
      const timer = window.setTimeout(() => {
        setCountdown(null);
        const launch = pendingLaunch.current;
        pendingLaunch.current = null;
        launch?.();
      }, 460);
      return () => window.clearTimeout(timer);
    }
    const timer = window.setTimeout(() => setCountdown((current) => current === null ? null : current - 1), 720);
    return () => window.clearTimeout(timer);
  }, [countdown]);

  const launchWithCountdown = (launch: () => void) => {
    if (countdown !== null) return;
    pendingLaunch.current = launch;
    setCountdown(3);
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
    launchWithCountdown(() => onStart(opts));
  };

  const host = () => {
    if (teamIdx === null) return;
    const opts = build(true);
    if (!opts) return;
    const own = opts.teams[myActiveIndex];
    if (own) own.bot = false;
    if (own) own.owner = own.owner || cleanName;
    keepName(cleanName);
    launchWithCountdown(() => onHost(opts, myActiveIndex));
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
          <div className="start-guru-mark" aria-label="Guru crown"><svg viewBox="0 0 64 40" aria-hidden="true"><path d="M5 7 19 19 32 2l13 17L59 7l-6 27H11L5 7Z" fill="currentColor"/><path d="M11 29h42" stroke="#fff1b6" strokeWidth="2"/><circle cx="5" cy="6" r="3.5" fill="#fff4c5"/><circle cx="32" cy="2" r="3.5" fill="#fff4c5"/><circle cx="59" cy="6" r="3.5" fill="#fff4c5"/></svg><strong>GURU</strong></div>
          <button className="start-settings" type="button" onClick={() => setSettingsOpen((open) => !open)} aria-label="Settings and how to play" aria-expanded={settingsOpen} title="Settings and how to play"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 8.2a3.8 3.8 0 1 0 0 7.6 3.8 3.8 0 0 0 0-7.6Z"/><path d="m19.4 13.5 1.1.9-1.4 2.4-1.4-.5a7.9 7.9 0 0 1-1.5.9l-.2 1.5h-2.8l-.3-1.5a7.9 7.9 0 0 1-1.5-.9l-1.4.5-1.4-2.4 1.1-.9a7.3 7.3 0 0 1 0-1.8l-1.1-.9 1.4-2.4 1.4.5a7.9 7.9 0 0 1 1.5-.9l.3-1.5H16l.2 1.5a7.9 7.9 0 0 1 1.5.9l1.4-.5 1.4 2.4-1.1.9a7.3 7.3 0 0 1 0 1.8Z"/></svg></button>
          {settingsOpen && <div className="start-tools-menu"><button type="button" onClick={() => { setSettingsOpen(false); onGuide(); }}>HOW TO PLAY</button><button type="button" disabled={!named} onClick={() => { setSettingsOpen(false); playStartImpact(); quickPlay(); }}>QUICK PLAY · VS BOTS</button></div>}
          <button className="start-mute" type="button" onClick={toggleMenuMute} aria-label={menuMuted ? 'Turn menu sound on' : 'Mute menu sound'} title={menuMuted ? 'Sound on' : 'Mute sound'}>
            <svg aria-hidden="true" viewBox="0 0 24 24"><path d={menuMuted ? "M4 9v6h4l5 4V5L8 9H4zm12.5 3 4 4m0-4-4 4" : "M4 9v6h4l5 4V5L8 9H4zm12-3a9 9 0 0 1 0 12m-3-9a5 5 0 0 1 0 6"} /></svg>
          </button>
          <div className="start-hero-stack">
            <img className="start-trophy-art" src="/images/start-trophy.png" alt="IPL Auction Arena trophy" />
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
                <form className={`start-room-form ${codeInvalid ? 'is-invalid' : ''}`} onSubmit={(event) => { event.preventDefault(); requestLandscapeMode(); setCodeInvalid(false); playStartImpact(); join(); }}>
                  <label className="sr-only" htmlFor="start-room-code">Room code</label>
                  <input id="start-room-code" className="start-room-code join-code" type="text" inputMode="numeric" value={joinCode} maxLength={8} autoCapitalize="characters" autoCorrect="off" spellCheck={false} placeholder="Room code" aria-label="Room code" aria-invalid={codeInvalid} onChange={(e) => { setJoinCode(e.target.value.toUpperCase()); setCodeInvalid(false); }} />
                  <button className="start-go" type="submit" disabled={!named || !codeReady || busy}>{busy ? '…' : 'GO'}</button>
                  {joinError && <p className="start-room-error" role="alert">{joinError}</p>}
                </form>
              </div>}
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
            <span className="team-nav-brand"><b>IPL AUCTION ARENA</b></span>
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
        <section className="lobby-setup-screen" style={{ ['--team' as string]: chosen.color }} aria-label="Auction lobby setup">
          <header className="lobby-header">
            <div className="lobby-header-left">
              <button className="lobby-back" type="button" onClick={() => setStep('team')} aria-label="Back to team selection">←</button>
              <button className="lobby-team-chip" type="button" onClick={() => setStep('team')} aria-label={`Change team, current team ${chosen.name}`} title="Change team">
                <Crest name={chosen.name} color={chosen.color} size={28} /><span>{ARENA_ASSETS.teams[teamIdx].code}</span>
              </button>
              <span className="lobby-brand-mark" aria-hidden="true">♛</span>
              <strong className="lobby-brand-name">IPL AUCTION ARENA</strong>
            </div>
            <div className="lobby-header-actions">
              <button className="lobby-icon-button" type="button" onClick={toggleMenuMute} aria-label={menuMuted ? 'Turn sound on' : 'Mute sound'} title={menuMuted ? 'Sound on' : 'Mute sound'}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4Z"/><path d={menuMuted ? 'm16 9 5 6m0-6-5 6' : 'M16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14'}/></svg>
              </button>
              <button className={`lobby-icon-button customize-trigger ${customizeOpen ? 'active' : ''}`} type="button" onClick={() => setCustomizeOpen(true)} aria-label="Customize auction" title="Customize">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 8.2a3.8 3.8 0 1 0 0 7.6 3.8 3.8 0 0 0 0-7.6Z"/><path d="m19.4 13.5 1 .8-1.4 2.5-1.3-.5a7.5 7.5 0 0 1-1.4.8l-.3 1.5h-2.8l-.3-1.5a7.5 7.5 0 0 1-1.4-.8l-1.3.5-1.4-2.5 1-.8a8 8 0 0 1 0-1.6l-1-.8 1.4-2.5 1.3.5a7.5 7.5 0 0 1 1.4-.8l.3-1.5h2.8l.3 1.5a7.5 7.5 0 0 1 1.4.8l1.3-.5 1.4 2.5-1 .8a8 8 0 0 1 0 1.6Z"/></svg>
              </button>
            </div>
          </header>

          <main className={`lobby-main ${modeDetailsOpen ? 'mode-detail-active' : ''}`}>
            {modeDetailsOpen ? (() => {
              const info = {
                open: { title: 'OPEN BID', art: '/images/auction-arena.jpg', kicker: 'LIVE AUCTION', copy: 'Player is revealed to every team. Raise your bid openly until one team wins the player.', beats: ['See every bid as it happens', 'Raise or pass on each player', 'Build your squad within your purse'] },
                sealed: { title: 'BLIND BID', art: '/images/player-card-vortex.jpg', kicker: 'HIDDEN AUCTION', copy: 'Choose your bid privately. When bids reveal, the highest valid offer wins the player.', beats: ['Your bid stays hidden', 'Submit or revise before reveal', 'Highest bid takes the player'] },
                duel: { title: 'FACE OFF', art: '/images/neon-auction-arena.jpg', kicker: 'HEAD-TO-HEAD', copy: 'Two teams secretly bid for the round’s player. Win the face-off and add that player to your squad.', beats: ['Two teams go head-to-head', 'Place one secret bid each round', 'A player is awarded every round'] },
                draft: { title: 'KEEP OR GIVE', art: '/images/player-hologram-chamber.webp', kicker: 'PICK YOUR SIDE', copy: 'Choose one player from a pair to keep. The other player goes to your rival.', beats: ['Pick one from each pair', 'Your rival receives the other', 'No purse and no bidding'] },
                roulette: { title: 'ROULETTE', art: '/images/arena-hologram-background.webp', kicker: 'SPIN. PICK. BUILD YOUR XI.', copy: 'Spin to land on an IPL team, then choose an available player for the role of the round.', beats: ['11 role-based selection rounds', 'One re-spin for each player', 'No purse and no bidding'] },
              }[mode];
              return <section className={`mode-detail mode-detail--${mode}`} style={{ ['--mode-art' as string]: `url("${info.art}")` }} aria-label={`${info.title} mode details`}>
                <button className="mode-detail-back" type="button" onClick={() => setModeDetailsOpen(false)} aria-label="Back to modes">← MODES</button>
                <div className="mode-detail-copy"><span className="mode-detail-kicker">{info.kicker}</span><h1>{info.title}</h1><p>{info.copy}</p><ul>{info.beats.map((beat) => <li key={beat}>{beat}</li>)}</ul></div>
                <div className="mode-detail-art" aria-hidden="true"><span className="mode-detail-art-orbit"/><span className="mode-detail-art-mark">{mode === 'roulette' ? '✦' : mode === 'open' ? '⚖' : mode === 'sealed' ? '▤' : mode === 'duel' ? '⚡' : '✧'}</span><span className="mode-detail-art-label">{info.title}</span></div>
                <button className="mode-detail-continue" type="button" onClick={() => { setModeDetailsOpen(false); setCustomizeOpen(true); }}>CONTINUE <span aria-hidden="true">→</span></button>
              </section>;
            })() : <>
              <div className="lobby-mode-row" role="group" aria-label="Choose a game mode">
                {([
                  { id: 'open', title: 'OPEN BID', icon: '⚖' },
                  { id: 'sealed', title: 'BLIND BID', icon: '▤' },
                  { id: 'duel', title: 'FACE OFF', icon: '⚡', fresh: true },
                  { id: 'draft', title: 'KEEP OR GIVE', icon: '✦', fresh: true },
                  { id: 'roulette', title: 'ROULETTE', icon: '◉', fresh: true },
                ] as const).map((item) => (
                  <button key={item.id} type="button" className={`lobby-mode-card mode-card--${item.id} ${mode === item.id ? 'selected' : ''}`} aria-pressed={mode === item.id} onClick={() => {
                    const next = item.id as AuctionMode;
                    setMode(next);
                    if (next === 'duel') { setCount(2); setVacancies(0); if (tournamentFormat === 'playoffs') setTournamentFormat('quick'); }
                    if (next === 'draft') { setPool('goated'); setCount(2); setVacancies(0); if (tournamentFormat === 'playoffs') setTournamentFormat('quick'); }
                    if (next === 'roulette') { setCount(Math.min(count, 6)); setVacancies(0); }
                    setModeDetailsOpen(true);
                    playMenuClick();
                  }}>
                    <span className="lobby-mode-icon" aria-hidden="true">{item.icon}</span>
                    <span className="lobby-mode-title">{item.title}</span>
                    {'fresh' in item && item.fresh && <span className="lobby-new-tag">NEW</span>}
                  </button>
                ))}
              </div>
              <p className="lobby-mode-tagline" aria-live="polite">{mode === 'open' ? 'Raise bids and build your squad.' : mode === 'sealed' ? 'Secret bids, biggest bid wins.' : mode === 'duel' ? 'Two teams. One player each round.' : mode === 'draft' ? 'Pick one. Give one to rivals.' : 'Spin a source team. Build your XI.'}</p>
              {(error || joinError) && <div className="lobby-error" role="alert">{error || joinError}</div>}
              <div className="lobby-launch-row">
                <button type="button" className="lobby-launch-button" disabled={busy || countdown !== null || mode === 'roulette'} onClick={start}>{mode === 'roulette' ? 'ROULETTE · COMING SOON' : busy ? 'STARTING…' : 'PLAY VS BOTS'}</button>
                <button type="button" className="lobby-launch-button" disabled={busy || countdown !== null || mode === 'roulette'} onClick={host}>{mode === 'roulette' ? 'ROULETTE · COMING SOON' : busy ? 'OPENING…' : 'HOST WITH FRIENDS'}</button>
              </div>
            </>}
          </main>

          {customizeOpen && <div className="customize-scrim" onMouseDown={(event) => { if (event.target === event.currentTarget) setCustomizeOpen(false); }}>
            <section className="customize-sheet" role="dialog" aria-modal="true" aria-labelledby="customize-title">
              <header className="customize-sheet-header"><div><span className="customize-eyebrow">AUCTION OPTIONS</span><h2 id="customize-title">Customize</h2></div><button type="button" className="customize-close" onClick={() => setCustomizeOpen(false)} aria-label="Close customization">×</button></header>
              <div className="customize-grid">
                <section className="customize-group customize-teams-group">
                  <div className="customize-group-heading"><h3>Teams in this auction</h3><span>{activeIndices.length}/{count}</span></div>
                  <div className="customize-team-tools">
                    <div className="customize-stepper"><button type="button" aria-label="Fewer teams" disabled={count <= 2} onClick={() => changeCount(count - 1)}>−</button><b>{count} TEAMS</b><button type="button" aria-label="More teams" disabled={count >= (mode === 'draft' || mode === 'duel' ? 2 : pool === 'goated' ? 5 : 10)} onClick={() => changeCount(count + 1)}>+</button></div>
                    <button type="button" className="quick-cup-button" onClick={() => { setMode('open'); setPool('goated'); setTournamentFormat('quick'); setCount(2); setVacancies(0); setMaxSquad(12); if (teamIdx !== null) { setRosterOrder((order) => pinTeam(order, teamIdx)); setTeams((list) => list.map((team, i) => ({ ...team, bot: i !== teamIdx }))); } }}>2-TEAM QUICK CUP</button>
                  </div>
                  <div className="customize-franchise-grid">{TEAM_PRESETS.map((preset, id) => {
                    const selected = activeIndices.includes(id);
                    const mine = id === teamIdx;
                    return <div key={id} className={`customize-franchise ${selected ? 'selected' : ''}`} style={{ ['--team' as string]: teams[id].color }}>
                      <button type="button" className="customize-franchise-pick" aria-pressed={selected} aria-label={`${teams[id].name}${mine ? ', your team' : selected ? ', selected' : ', not selected'}`} disabled={mine} onClick={() => selected ? toggleFranchise(id) : (activeIndices.length < count ? toggleFranchise(id) : setError('Remove a selected team first.'))}>
                        <Crest name={teams[id].name || preset.name} color={teams[id].color} size={24}/><span>{ARENA_ASSETS.teams[id].code}</span><i aria-hidden="true">{selected ? '✓' : '+'}</i>
                      </button>
                      {selected && <button type="button" className={`customize-bot-toggle ${teams[id].bot ? 'is-bot' : 'is-human'}`} aria-pressed={!teams[id].bot} aria-label={`${teams[id].name} ${teams[id].bot ? 'BOT' : 'HUMAN'}, toggle`} disabled={mine} onClick={() => update(id, { bot: !teams[id].bot })}>{mine ? 'YOU' : teams[id].bot ? 'BOT' : 'HUMAN'}</button>}
                    </div>;
                  })}</div>
                </section>

                <section className="customize-group">
                  <h3>Auction settings</h3>
                  {mode !== 'draft' && <div className="customize-field purse-control"><label htmlFor="lobby-purse">Purse per team · ₹ crore</label><div className="purse-control-row"><input aria-label="Purse amount" type="range" min={20} max={300} step={5} value={purse} onChange={(e) => setPurse(Number(e.target.value))}/><input id="lobby-purse" type="number" min={10} max={500} value={purse} onChange={(e) => setPurse(Number(e.target.value))}/></div></div>}
                  <div className="customize-field"><label htmlFor="lobby-squad-size">Squad size</label><select id="lobby-squad-size" value={effectiveMaxSquad} disabled={pool === 'goated' || mode === 'duel' || mode === 'draft'} onChange={(e) => setMaxSquad(Number(e.target.value))}>{[12,13,14,15].map((n) => <option key={n} value={n}>{n} players</option>)}</select></div>
                  <div className="customize-ruleline"><b>Squad &amp; XI rules</b><span>{MIN_SQUAD}–{effectiveMaxSquad} players · XI of 11 · max {MAX_OVERSEAS_XI} overseas · impact player</span></div>
                  <div className="customize-field"><label htmlFor="lobby-bot-level">Bot strength</label><select id="lobby-bot-level" value={botLevel} onChange={(e) => setBotLevel(e.target.value as BotLevel)}>{BOT_LEVELS.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></div>
                  <div className="customize-field"><label htmlFor="lobby-bid-timer">Bid timer</label>{mode === 'duel' ? <select id="lobby-bid-timer" value={duelSeconds} onChange={(e) => setDuelSeconds(Number(e.target.value) as 10 | 20 | 30)}>{[10,20,30].map((n) => <option key={n} value={n}>{n} seconds</option>)}</select> : <select id="lobby-bid-timer" value={bidTimer} disabled={mode === 'sealed' || mode === 'draft'} onChange={(e) => setBidTimer(Number(e.target.value))}>{BID_TIMERS.map((n) => <option key={n} value={n}>{n} seconds</option>)}</select>}</div>
                  <div className="customize-field"><label htmlFor="lobby-tournament">Tournament</label><select id="lobby-tournament" disabled={mode === 'duel'} value={mode === 'duel' ? 'final-only' : tournamentFormat} onChange={(e) => setTournamentFormat(e.target.value as TournamentFormat)}><option value="final-only">Final only</option><option value="classic">Classic · home &amp; away + final</option><option value="quick">Quick cup · single round + final</option><option value="playoffs" disabled={mode === 'draft'}>IPL playoffs</option></select></div>
                  <div className="customize-field"><label htmlFor="lobby-player-pool">Player pool</label><select id="lobby-player-pool" disabled={mode === 'draft'} value={pool} onChange={(e) => { const next=e.target.value as PlayerPool; setPool(next); setVacancies(0); setCount((old) => mode === 'duel' ? Math.min(2,old) : next === 'goated' ? Math.min(5,old) : old); setError(''); }}><option value="goated">GOATED IPL 60</option><option value="mixed">All players · {playersForPool('mixed').length}</option><option value="current">Current stars · {playersForPool('current').length}</option><option value="legends">IPL legends · {playersForPool('legends').length}</option></select></div>
                  <div className="customize-switch-row"><span>Player ratings</span><button type="button" role="switch" aria-checked={showRatings} className={`switch ${showRatings ? 'on' : ''}`} onClick={() => setShowRatings(!showRatings)}><span className="sr-only">Show player ratings</span></button></div>
                  <details className="customize-how"><summary>How it works</summary><p>{mode === 'draft' ? 'Choose one player from each pair and give the other to your rival.' : mode === 'duel' ? 'Make one secret bid each round; winners receive one player.' : mode === 'sealed' ? 'Place a hidden bid; the highest bid wins the player.' : 'Teams raise bids until one team wins each player.'}</p></details>
                </section>
              </div>
            </section>
          </div>}

          {countdown !== null && <div className="lobby-countdown" aria-live="assertive" aria-label={countdown > 0 ? `${countdown}` : 'Start'}><span key={countdown}>{countdown > 0 ? countdown : '⚒'}</span></div>}
        </section>
      )}
    </div>
  );
}
