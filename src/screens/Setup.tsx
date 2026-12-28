import { useEffect, useRef, useState } from 'react';
import type { AuctionMode, PlayerPool, RouletteStyle, Team, TournamentFormat } from '../types';
import type { GameOptions } from '../lib/auction';
import { cr } from '../lib/format';
import { POOL_NAMES, playersForPool } from '../lib/players';
import { GameStage } from '../components/GameStage';
import { TEAM_PRESETS, teamPreset } from '../data/teams';
import { ARENA_ASSETS } from '../data/arena-assets';
import { TeamJersey } from '../components/TeamJersey';
import { Button } from '../components/ui';
import { StartScreenEffects } from '../components/StartScreenEffects';
import { CareerPanel } from '../components/CareerPanel';
import { AccountButton, useManagerAccount } from '../components/ManagerAccount';
import { ArenaSettingsButton } from '../components/ArenaSettings';
import { GameBrand } from '../components/GameBrand';
import { Crest } from '../components/Crest';
import { MODE_TRANSITION_MS, ModeTransition } from '../components/ModeScene';
import { LaunchCountdown } from '../components/LaunchCountdown';
import { playSetupCue, setSetupAudioEnabled, startSetupAmbience } from '../lib/setup-audio';
import { pinTeam, toggleTeam } from '../lib/team-selection';
import { getJerseyOption, saveJerseyOption, type JerseyOption } from '../lib/jersey-options';
import {
  BID_TIMERS,
  DEFAULT_BID_TIMER,
  MAX_OVERSEAS_XI,
  MIN_BOWLING_OPTIONS,
  MIN_INDIAN_SQUAD,
  MIN_SQUAD,
  maxOverseasFor,
} from '../lib/constants';

const NAME_KEY = 'ipl-auction-name';
const TEAM_SHORT_NAMES: Record<string, string> = {
  'Mumbai Indians': 'MI', 'Chennai Super Kings': 'CSK', 'Royal Challengers Bengaluru': 'RCB',
  'Kolkata Knight Riders': 'KKR', 'Delhi Capitals': 'DC', 'Rajasthan Royals': 'RR',
  'Sunrisers Hyderabad': 'SRH', 'Punjab Kings': 'PBKS', 'Gujarat Titans': 'GT', 'Lucknow Super Giants': 'LSG',
};
function revealTeamLabel(name: string) { return TEAM_SHORT_NAMES[name] ?? name.split(/\s+/).map((part) => part[0]).join('').toUpperCase(); }

/** Decorative navigation mark; button labels remain clear to screen readers. */
function ActionArrow() {
  return <span className="action-arrow" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><path d="M5 12h13M13 6l6 6-6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg></span>;
}

function PoolIcon({ pool }: { pool: 'goated' | 'current' | 'legends' | 'mixed' }) {
  const common = { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true as const };
  if (pool === 'goated') return <svg {...common}><path d="m12 3 2.1 4.7 5.1.5-3.8 3.4 1.1 5-4.5-2.6-4.5 2.6 1.1-5-3.8-3.4 5.1-.5L12 3Z"/><path d="M7 19h10"/></svg>;
  if (pool === 'current') return <svg {...common}><path d="m12 2.8 2.8 5.7 6.3.9-4.6 4.5 1.1 6.3-5.6-3-5.6 3 1.1-6.3L2.9 9.4l6.3-.9L12 2.8Z"/></svg>;
  if (pool === 'legends') return <svg {...common}><path d="M8 4h8v3a4 4 0 0 1-8 0V4Z"/><path d="M8 6H5a3 3 0 0 0 3 4m8-4h3a3 3 0 0 1-3 4M12 11v5m-4 4h8l-1-4H9l-1 4Z"/></svg>;
  return <svg {...common}><circle cx="12" cy="12" r="8.5"/><path d="M8.2 8.5c2.4-2.4 5.2-2.4 7.6 0s2.4 5.2 0 7.6-5.2 2.4-7.6 0-2.4-5.2 0-7.6Z"/></svg>;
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

export function Setup({
  onStart,
  onHost,
  onJoin,
  joinError,
  busy,
  initialName,
  initialCode,
  initialInviteToken,
  resumeOptions,
  resumeTeam,
  onNameChange,
  onGuide,
}: {
  onStart: (opts: GameOptions) => void;
  onHost: (opts: GameOptions, hostTeam: number) => void | boolean | Promise<void | boolean>;
  onJoin: (code: string, name: string, inviteToken?: string) => void;
  joinError: string;
  busy: boolean;
  initialName: string;
  initialCode: string;
  initialInviteToken: string;
  resumeOptions?: GameOptions | null;
  resumeTeam?: number;
  onNameChange: (name: string) => void;
  onGuide: () => void;
}) {
  const account = useManagerAccount();
  const savedTeamIndex = ARENA_ASSETS.teams.findIndex(item => item.code === account.profile.favouriteTeam);
  const defaultTeamIndex = savedTeamIndex >= 0 ? savedTeamIndex : 1;
  const [step, setStep] = useState<'name' | 'team' | 'rules' | 'reveal'>(() => resumeOptions ? 'rules' : 'name');
  const [name, setName] = useState(() => (initialName || account.profile.name || readName()).slice(0, 14));
  useEffect(() => {
    if (!name && account.profile.name) {
      const restored = account.profile.name.slice(0, 14);
      setName(restored); onNameChange(restored);
    }
  }, [name, account.profile.name, onNameChange]);
  useEffect(() => {
    if (!account.user?.id || !account.profile.name) return;
    const restored = account.profile.name.slice(0, 14);
    setName(restored); onNameChange(restored);
  }, [account.user?.id]);
  useEffect(() => {
    if (!account.user?.id) return;
    const index = ARENA_ASSETS.teams.findIndex(item => item.code === account.profile.favouriteTeam);
    if (index >= 0) {
      setTeamIdx(index); setJerseyOption(getJerseyOption(ARENA_ASSETS.teams[index].code));
      setRosterOrder(order => pinTeam(order, index));
    }
  }, [account.user?.id]);
  const [joinCode, setJoinCode] = useState(initialCode);
  const [joinOpen, setJoinOpen] = useState(Boolean(initialCode));
  const [codeInvalid, setCodeInvalid] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [menuMuted, setMenuMuted] = useState(() => { try { return localStorage.getItem('ipl-menu-muted') === '1'; } catch { return false; } });
  const menuAudio = useRef<AudioContext | null>(null);
  const [teamIdx, setTeamIdx] = useState<number | null>(() => resumeOptions ? (resumeTeam ?? defaultTeamIndex) : defaultTeamIndex);
  const [jerseyOption, setJerseyOption] = useState<JerseyOption>(() => getJerseyOption(ARENA_ASSETS.teams[defaultTeamIndex].code));
  const [locking, setLocking] = useState(false);
  const [count, setCount] = useState(() => resumeOptions?.teams.length ?? 10);
  const [countEditing, setCountEditing] = useState(false);
  const [countDraft, setCountDraft] = useState(() => String(resumeOptions?.teams.length ?? 10));
  const [countToast, setCountToast] = useState('');
  const countRef = useRef(10);
  countRef.current = count;
  const countHold = useRef<number | null>(null);
  const countRepeat = useRef<number | null>(null);
  const [revealedBots, setRevealedBots] = useState<number[]>([]);
  const [revealOpen, setRevealOpen] = useState(false);
  const [revealError, setRevealError] = useState('');
  const [revealHostRetry, setRevealHostRetry] = useState(false);
  const [reshuffleKey, setReshuffleKey] = useState(0);
  const [teams, setTeams] = useState<Team[]>(() => {
    const initial = makeTeams();
    resumeOptions?.teams.forEach((team) => {
      const index = TEAM_PRESETS.findIndex((preset) => preset.city === team.city);
      if (index >= 0) initial[index] = { ...initial[index], ...team };
    });
    if (resumeOptions && resumeTeam !== undefined && initial[resumeTeam]) {
      initial[resumeTeam] = { ...initial[resumeTeam], bot: false, owner: initial[resumeTeam].owner || initialName.trim() };
    }
    return initial;
  });
  const [rosterOrder, setRosterOrder] = useState<number[]>(() => {
    const resumed = resumeOptions?.teams.map((team) => TEAM_PRESETS.findIndex((preset) => preset.city === team.city)).filter((index) => index >= 0) ?? [];
    return [...resumed, ...TEAM_PRESETS.map((_, i) => i).filter((index) => !resumed.includes(index))];
  });
  const [vacancies, setVacancies] = useState(0);
  const [purse, setPurse] = useState(() => resumeOptions?.purse ?? 120);
  const [maxSquad, setMaxSquad] = useState(() => resumeOptions?.maxSquad ?? 15);
  const [mode, setMode] = useState<AuctionMode>(() => resumeOptions?.mode ?? 'open');
  const [modeDetailsOpen, setModeDetailsOpen] = useState(false);
  const [transitionMode, setTransitionMode] = useState<AuctionMode | null>(null);
  const modeRowRef = useRef<HTMLDivElement>(null);
  const [launchPlan, setLaunchPlan] = useState<GameOptions | null>(null);
  const [purseEditing, setPurseEditing] = useState(false);
  const [pursePop, setPursePop] = useState(false);
  const purseHold = useRef<number | null>(null);
  const purseValueRef = useRef(purse);
  purseValueRef.current = purse;
  const purseRepeat = useRef<number | null>(null);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [tournamentInfo, setTournamentInfo] = useState(false);
  const [tournamentTooltip, setTournamentTooltip] = useState<TournamentFormat | null>(null);
  const tournamentHold = useRef<number | null>(null);
  const [pool, setPool] = useState<PlayerPool>(() => resumeOptions?.pool ?? 'mixed');
  const [tournamentFormat, setTournamentFormat] = useState<TournamentFormat>(() => resumeOptions?.tournamentFormat ?? 'classic');
  const [duelSeconds, setDuelSeconds] = useState<10 | 20 | 30>(() => resumeOptions?.duelSeconds ?? 30);
  const [draftPickTimer, setDraftPickTimer] = useState<'random' | 15 | 20 | 25 | 30>(() => resumeOptions?.draftPickSeconds ?? 'random');
  const [rouletteStyle, setRouletteStyle] = useState<RouletteStyle>(() => resumeOptions?.rouletteStyle ?? 'fixed-order');
  const [bidTimer, setBidTimer] = useState(() => resumeOptions?.bidTimer ?? DEFAULT_BID_TIMER);
  const [matchOvers, setMatchOvers] = useState<5 | 10 | 20 | 50>(() => resumeOptions?.matchOvers ?? 20);
  const [simulationEnabled, setSimulationEnabled] = useState(true);
  const botLevel = 'hard' as const;
  const [showRatings, setShowRatings] = useState(() => resumeOptions?.showRatings ?? true);
  const [error, setError] = useState('');

  const cleanName = name.trim();
  const named = cleanName.length >= 2;
  const codeReady = /^(?:\d{8}|\d{6}|[A-Z0-9]{4})$/i.test(joinCode.trim());

  useEffect(() => startSetupAmbience(), []);
  useEffect(() => { setSetupAudioEnabled(!menuMuted); }, [menuMuted]);
  useEffect(() => {
    if (!transitionMode) return;
    const timer = window.setTimeout(() => setTransitionMode(null), MODE_TRANSITION_MS);
    return () => window.clearTimeout(timer);
  }, [transitionMode]);

  useEffect(() => {
    const row = modeRowRef.current;
    if (!row || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const cards = Array.from(row.querySelectorAll('.lobby-mode-card'));
    if (!('IntersectionObserver' in window)) {
      cards.forEach(card => card.classList.add('mode-card-in-view'));
      return;
    }
    const observer = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        entry.target.classList.toggle('mode-card-in-view', entry.isIntersecting && entry.intersectionRatio >= .25);
      });
    }, { threshold: .25 });
    cards.forEach(card => observer.observe(card));
    return () => observer.disconnect();
  }, [step, modeDetailsOpen, revealOpen]);

  useEffect(() => {
    document.body.classList.toggle('start-screen-active', step === 'name');
    return () => document.body.classList.remove('start-screen-active');
  }, [step]);

  useEffect(() => {
    if (window.matchMedia('(max-width: 600px)').matches) window.scrollTo(0, 0);
  }, [step, modeDetailsOpen, revealOpen]);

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

  const playShuffleSound = () => {
    if (menuMuted) return;
    try {
      const AudioCtor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return;
      const ctx = menuAudio.current ?? new AudioCtor(); menuAudio.current = ctx;
      if (ctx.state === 'suspended') void ctx.resume();
      const length = Math.floor(ctx.sampleRate * .32), buffer = ctx.createBuffer(1, length, ctx.sampleRate), data = buffer.getChannelData(0);
      for (let i=0;i<length;i++) data[i]=(Math.random()*2-1)*(1-i/length);
      const source=ctx.createBufferSource(), filter=ctx.createBiquadFilter(), gain=ctx.createGain();
      source.buffer=buffer; filter.type='bandpass'; filter.frequency.value=1100; filter.Q.value=.55;
      gain.gain.setValueAtTime(.0001,ctx.currentTime); gain.gain.linearRampToValueAtTime(.045,ctx.currentTime+.025); gain.gain.exponentialRampToValueAtTime(.0001,ctx.currentTime+.32);
      source.connect(filter).connect(gain).connect(ctx.destination); source.start(); source.stop(ctx.currentTime+.33);
    } catch { /* Audio is optional. */ }
  };

  useEffect(() => {
    if (!revealOpen) return;
    setRevealedBots([]);
    playShuffleSound();
    const botCount = Math.max(0, count - 1);
    const timers = Array.from({ length: botCount }, (_, i) => window.setTimeout(() => {
      setRevealedBots(previous => previous.includes(i) ? previous : [...previous, i]);
      if (!menuMuted) playSetupCue('lobby');
    }, 620 + i * 420));
    return () => timers.forEach(window.clearTimeout);
  }, [revealOpen, reshuffleKey, rosterOrder, count]);

  const changePurse = (next: number) => {
    const value = Math.round(Math.max(10, Math.min(500, next)) / 5) * 5;
    purseValueRef.current = value;
    setPurse(value);
    setPursePop(true);
    playMenuClick();
    window.setTimeout(() => setPursePop(false), 140);
  };
  const stopPurseHold = () => {
    if (purseHold.current !== null) window.clearTimeout(purseHold.current);
    if (purseRepeat.current !== null) window.clearInterval(purseRepeat.current);
    purseHold.current = null; purseRepeat.current = null;
  };
  const startPurseHold = (delta: number) => {
    stopPurseHold(); changePurse(purse + delta);
    purseHold.current = window.setTimeout(() => { purseRepeat.current = window.setInterval(() => changePurse(purseValueRef.current + delta), 90); }, 400);
  };

  const toggleMenuMute = () => {
    if (!menuMuted) playMenuClick();
    setMenuMuted((muted) => {
      const next = !muted;
      setSetupAudioEnabled(!next);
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

  const launchWithoutCountdown = (launch: () => void | boolean | Promise<void | boolean>) => {
    setRevealError('');
    void Promise.resolve().then(launch).then((started) => {
      if (started === false) {
        setRevealError('Could not open the room. Try again.');
        setRevealHostRetry(true);
        setRevealOpen(true);
      }
    }).catch(() => {
      setRevealError('Could not start. Try again.');
      setRevealHostRetry(false);
      setRevealOpen(true);
    });
  };

  const poolPlayers = playersForPool(pool);
  const poolCount = poolPlayers.length;
  const maxTeamsForPool = Math.floor(poolCount / MIN_SQUAD);
  const indianCount = poolPlayers.filter((p) => p.country === 'India').length;
  const teamsThatFitOverseas = Math.floor(indianCount / (11 - MAX_OVERSEAS_XI));
  const modeTeamCap = mode === 'duel' ? 3 : mode === 'draft' ? 2 : mode === 'roulette' ? 10 : pool === 'goated' ? 5 : 10;
  const allowedTeamMax = modeTeamCap;
  const allowedTeamMin = 2;

  useEffect(() => {
    if (step === 'rules') window.scrollTo({ top: 0 });
  }, [step]);

  const poolSquadCapacity = Math.max(MIN_SQUAD, Math.floor(poolCount / Math.max(1, count)));
  const selectableSquadMax = Math.min(15, poolSquadCapacity);
  const effectiveMaxSquad = mode === 'roulette' ? 15 : mode === 'draft' ? MIN_SQUAD : Math.min(maxSquad, 15, poolSquadCapacity);
  const activeIndices = rosterOrder.slice(0, count - vacancies);
  const myActiveIndex = teamIdx === null ? -1 : activeIndices.indexOf(teamIdx);

  const changeCount = (n: number) => {
    const next = Math.min(modeTeamCap, Math.max(2, Math.round(n)));
    setCount(next);
    setVacancies(0);
    setError('');
    if (mode === 'duel') setTournamentFormat(next === 2 ? 'final-only' : 'quick');
    if (mode !== 'duel' && ((tournamentFormat === 'final-only' && next !== 2) || (tournamentFormat === 'playoffs' && next < 4))) {
      setTournamentFormat('classic');
      setCountToast('Tournament changed to CLASSIC for this player count');
      window.setTimeout(() => setCountToast(''), 2300);
    }
  };
  const stopCountHold = () => {
    if (countHold.current !== null) window.clearTimeout(countHold.current);
    if (countRepeat.current !== null) window.clearInterval(countRepeat.current);
    countHold.current = null; countRepeat.current = null;
  };
  const startCountHold = (delta: number) => {
    stopCountHold(); changeCount(countRef.current + delta);
    countHold.current = window.setTimeout(() => { countRepeat.current = window.setInterval(() => changeCount(countRef.current + delta), 180); }, 450);
  };
  const commitCountDraft = () => { changeCount(Number(countDraft) || 2); setCountEditing(false); };

  const chooseTournamentFormat = (format: TournamentFormat) => {
    if (format === 'playoffs' && (count < 4 || modeTeamCap < 4)) { setTournamentTooltip(format); window.setTimeout(() => setTournamentTooltip(null), 2400); return; }
    if (format === 'final-only' && count !== 2) { setTournamentTooltip(format); window.setTimeout(() => setTournamentTooltip(null), 2400); return; }
    setTournamentFormat(format);
    setTournamentTooltip(null);
    setError('');
  };

  const selectPool = (next: PlayerPool) => {
    setPool(next);
    setVacancies(0);
    const cap = mode === 'duel' ? 3 : mode === 'draft' ? 2 : mode === 'roulette' ? 10 : next === 'goated' ? 5 : 10;
    const nextCount = Math.min(count, cap);
    setCount(nextCount);
    if (mode === 'duel') setTournamentFormat(nextCount === 2 ? 'final-only' : 'quick');
    if (mode !== 'duel' && ((tournamentFormat === 'final-only' && nextCount !== 2) || (tournamentFormat === 'playoffs' && nextCount < 4))) {
      setTournamentFormat('classic'); setCountToast('Tournament changed to CLASSIC for this player count'); window.setTimeout(() => setCountToast(''), 2300);
    }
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
      if (!menuMuted) playSetupCue('team');
      try { window.navigator.vibrate?.(12); } catch { /* Haptics are optional. */ }
    }
    setTeamIdx(index);
    setJerseyOption(getJerseyOption(ARENA_ASSETS.teams[index].code));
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

  const chooseJerseyOption = (option: JerseyOption) => {
    if (teamIdx === null) return;
    setJerseyOption(option);
    saveJerseyOption(ARENA_ASSETS.teams[teamIdx].code, option);
  };

  const goTeam = () => {
    if (!named) return;
    keepName(cleanName);
    account.save({ name: cleanName, avatar: account.profile.avatar, favouriteTeam: account.profile.favouriteTeam });
    setTeams((prev) => prev.map((team, index) => index === teamIdx ? { ...team, bot: false, owner: cleanName } : team));
    setError('');
    setStep('team');
  };

  const goRules = () => {
    if (teamIdx === null || locking) return;
    account.save({ name: cleanName || account.profile.name, avatar: account.profile.avatar, favouriteTeam: ARENA_ASSETS.teams[teamIdx].code });
    setError('');
    setLocking(true);
    if (!menuMuted) playSetupCue('lock');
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
    if (!Number.isFinite(purse) || purse < 10 || purse > 500) {
      setError('Purse must be between 10 and 500 crore.');
      return null;
    }
    if (mode !== 'roulette' && count > maxTeamsForPool) {
      setError(
        `${POOL_NAMES[pool]} has ${poolCount} players. ${count} teams need at least ${count * MIN_SQUAD}. Pick a bigger pool or ${maxTeamsForPool} teams or fewer.`,
      );
      return null;
    }
    if (mode !== 'roulette' && count > teamsThatFitOverseas) {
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
    const draftPickSeconds = draftPickTimer === 'random' ? ([15, 20, 25, 30][Math.floor(Math.random() * 4)] as 15 | 20 | 25 | 30) : draftPickTimer;
    return { teams: active, purse, maxSquad: effectiveMaxSquad, mode, showRatings, pool, bidTimer, matchOvers, duelSeconds, draftPickSeconds, rouletteStyle, botLevel, tournamentFormat };
  };

  const shuffleRevealTeams = (keepRevealed = false) => {
    if (teamIdx === null || busy) return;
    setRevealError('');
    const pool = TEAM_PRESETS.map((_, index) => index).filter(index => index !== teamIdx);
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    const order = [teamIdx, ...pool.slice(0, count - 1)];
    setRosterOrder([...order, ...TEAM_PRESETS.map((_, index) => index).filter(index => !order.includes(index))]);
    setVacancies(0);
    setRevealedBots(keepRevealed ? Array.from({ length: Math.max(0, count - 1) }, (_, slot) => slot) : []);
    setReshuffleKey(key => key + 1);
  };

  const start = () => {
    if (busy) return;
    if (!revealOpen) { setRevealHostRetry(false); shuffleRevealTeams(); setRevealOpen(true); return; }
    if (teamIdx === null) return;
    const opts = build();
    if (!opts) return;
    const own = opts.teams[myActiveIndex];
    if (own) own.bot = false;
    if (own) own.owner = own.owner || cleanName;
    opts.teams.forEach((team, index) => { if (index !== myActiveIndex) { team.bot = true; team.owner = ''; } });
    keepName(cleanName);
    setLaunchPlan(opts);
  };

  const host = () => {
    if (busy || teamIdx === null) return;
    const opts = build(true);
    if (!opts) return;
    const own = opts.teams[myActiveIndex];
    if (own) own.bot = false;
    if (own) own.owner = own.owner || cleanName;
    keepName(cleanName);
    launchWithoutCountdown(() => onHost(opts, myActiveIndex));
  };

  const quickPlay = () => {
    if (!named) return;
    const quickTeams = [0, 1].map((index) => ({ ...makeTeams()[index], bot: index === 1, owner: index === 0 ? cleanName : '' }));
    keepName(cleanName);
    setLaunchPlan({ teams: quickTeams, purse: 120, maxSquad: 15, mode: 'open', showRatings: true, pool: 'mixed', bidTimer: DEFAULT_BID_TIMER, duelSeconds: 30, draftPickSeconds: 30, botLevel: 'hard', tournamentFormat: 'quick' });
  };

  const join = () => {
    if (!named || !codeReady || busy) return;
    keepName(cleanName);
    onJoin(joinCode, cleanName, initialInviteToken);
  };

  const chosen = teamIdx === null ? null : TEAM_PRESETS[teamIdx];

  return (
    <div className={`setup setup-v2 ${step === 'name' ? 'setup-start-only' : ''}`}>
      {step === 'name' ? (
        <GameStage
          className="game-stage--start"
          background="/images/entry-stadium-clean.jpg"
          backgroundStyle={{ backgroundSize: 'cover', backgroundPosition: 'center 42%' }}
        >
        <section className={`start-menu setup-arena ${named ? 'name-ready' : ''}`} aria-label="IPL Auction Arena main menu">
            <div className="start-career-entry"><CareerPanel /></div>
          <StartScreenEffects />
          <div className="start-light-effects" aria-hidden="true"><i className="floodlight-beam beam-left" /><i className="floodlight-beam beam-right" /></div>
          <GameBrand className="start-guru-mark" markOnly />
          <div className="start-account-tools"><AccountButton compact/><ArenaSettingsButton compact/></div>
          <button className="start-settings" type="button" onClick={() => setSettingsOpen((open) => !open)} aria-label="Settings and how to play" aria-expanded={settingsOpen} title="Settings and how to play"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 8.2a3.8 3.8 0 1 0 0 7.6 3.8 3.8 0 0 0 0-7.6Z"/><path d="m19.4 13.5 1.1.9-1.4 2.4-1.4-.5a7.9 7.9 0 0 1-1.5.9l-.2 1.5h-2.8l-.3-1.5a7.9 7.9 0 0 1-1.5-.9l-1.4.5-1.4-2.4 1.1-.9a7.3 7.3 0 0 1 0-1.8l-1.1-.9 1.4-2.4 1.4.5a7.9 7.9 0 0 1 1.5-.9l.3-1.5H16l.2 1.5a7.9 7.9 0 0 1 1.5.9l1.4-.5 1.4 2.4-1.1.9a7.3 7.3 0 0 1 0 1.8Z"/></svg></button>
          {settingsOpen && <div className="start-tools-menu"><button type="button" onClick={() => { setSettingsOpen(false); onGuide(); }}>HOW TO PLAY</button><button type="button" disabled={!named} onClick={() => { setSettingsOpen(false); playStartImpact(); quickPlay(); }}>QUICK PLAY · VS BOTS</button></div>}
          <button className="start-mute" type="button" onClick={toggleMenuMute} aria-label={menuMuted ? 'Turn menu sound on' : 'Mute menu sound'} title={menuMuted ? 'Sound on' : 'Mute sound'}>
            <svg aria-hidden="true" viewBox="0 0 24 24"><path d={menuMuted ? "M4 9v6h4l5 4V5L8 9H4zm12.5 3 4 4m0-4-4 4" : "M4 9v6h4l5 4V5L8 9H4zm12-3a9 9 0 0 1 0 12m-3-9a5 5 0 0 1 0 6"} /></svg>
          </button>
          <div className="start-hero-stack">
            <img className="start-trophy-art" src="/images/start-trophy.png" alt="IPL Auction Arena trophy" />
            <h1 className="entrance-title">IPL AUCTION ARENA</h1>
            <div className="start-stadium-caption" aria-hidden="true"><i /> STADIUM ENTRANCE <i /></div>
            <div className="start-menu-content onboard-v2">
            <div className="entry-panel">
              <div className="manager-input-row manager-name-simple">
                <label className="manager-input-copy" htmlFor="start-username"><small>MANAGER NAME</small><input id="start-username" className="start-name-input name-input" type="text" value={name} maxLength={14} autoComplete="name" placeholder="Your name" aria-label="Your name" onChange={(e) => { setName(e.target.value); onNameChange(e.target.value.trim()); keepName(e.target.value); }} onKeyDown={(e) => { if (e.key === 'Enter' && named) { playStartImpact(); goTeam(); } }} /></label>
              </div>
              <div className="start-actions">
                <button className="start-action create-action" type="button" disabled={!named} onClick={() => { playStartImpact(); goTeam(); }}><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v10M7 12h10"/></svg><span>CREATE ROOM</span></button>
                <button className="start-action join-action-main" type="button" disabled={!named} aria-expanded={joinOpen} onClick={() => { playStartImpact(); setJoinOpen(true); setCodeInvalid(false); }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 4h6a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-6M3 12h12m-5-5 5 5-5 5"/></svg><span>JOIN ROOM</span></button>
              </div>
              {joinOpen && <div className="quick-join-fields">
                <form className={`start-room-form ${codeInvalid ? 'is-invalid' : ''}`} onSubmit={(event) => { event.preventDefault(); setCodeInvalid(false); playStartImpact(); join(); }}>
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
        </GameStage>
      ) : null}

      {step === 'team' && (
        <section className={`fighter-select ${chosen ? 'has-team' : ''} ${locking ? 'locking' : ''}`} style={{ ['--team' as string]: chosen?.color ?? '#62d8ff' }} aria-label="Choose your IPL team">
          <div key={teamIdx} className="team-ambient-lights" aria-hidden="true" />
          <header className="team-select-nav">
            <button type="button" className="fighter-back" aria-label="Back" onClick={() => setStep('name')}>←</button>
            <GameBrand className="team-nav-game-brand" />
            <span className="team-nav-spacer" />
            <button type="button" className="fighter-audio-toggle" onClick={toggleMenuMute} aria-label={menuMuted ? 'Turn menu sound on' : 'Mute menu sound'}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4Z"/><path d={menuMuted ? "m16 9 5 6m0-6-5 6" : "M16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"}/></svg></button>
            <AccountButton compact/><ArenaSettingsButton compact/>
            <button type="button" className="team-nav-settings" aria-label="Settings and how to play" onClick={onGuide}><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3.2"/><path d="m19.4 13.5 1 .8-1.4 2.5-1.3-.5a7.5 7.5 0 0 1-1.4.8l-.3 1.5h-2.8l-.3-1.5a7.5 7.5 0 0 1-1.4-.8l-1.3.5-1.4-2.5 1-.8a8 8 0 0 1 0-1.6l-1-.8 1.4-2.5 1.3.5a7.5 7.5 0 0 1 1.4-.8l.3-1.5h2.8l.3 1.5a7.5 7.5 0 0 1 1.4.8l1.3-.5 1.4 2.5-1 .8a8 8 0 0 1 0 1.6Z"/></svg></button>
          </header>
          <div className="fighter-stage team-picker-layout">
            <div className={`jersey-showcase team-showcase ${locking ? 'locked-reveal' : ''}`} key={teamIdx ?? 'none'}>
              <div className="jersey-shape kit-home">
                {chosen ? <TeamJersey name={chosen.name} manager={cleanName || 'PLAYER'} className="fighter-jersey-art" variant={jerseyOption} /> : <div className="jersey-empty">SELECT A FRANCHISE</div>}
              </div>
              {chosen ? <>
                <div className="fighter-team-name team-showcase-name">{chosen.name}</div>
                <div className="team-showcase-manager"><span>MANAGER</span><b>{cleanName || 'PLAYER'}</b></div>
                <div className="fighter-pitch team-showcase-venue"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 20V9l9-6 9 6v11M6 20v-7h12v7M9 13v7m6-7v7M2 20h20"/></svg><span>{chosen.venue}</span><b>{chosen.pitch === 'Balanced' ? 'BALANCED PITCH' : chosen.pitch.toUpperCase()}</b></div>
                <button type="button" className="jersey-cycle-button" aria-label={`Switch to ${jerseyOption === 'home' ? 'alternate' : 'home'} jersey`} onClick={() => chooseJerseyOption(jerseyOption === 'home' ? 'alternate' : 'home')}>SWITCH</button>
              </> : null}
            </div>
            <div className="team-selector-panel">
              <header><span>Choose your team</span></header>
              <div className="fighter-badges team-grid-v2" role="group" aria-label="IPL teams">
                {TEAM_PRESETS.map((preset, i) => {
                  const asset = ARENA_ASSETS.teams[i];
                  return <button key={preset.name} type="button" className={`fighter-badge team-pick ${teamIdx === i ? 'selected on' : ''}`} style={{ ['--team' as string]: preset.color }} onClick={() => chooseTeam(i)} aria-label={preset.name} title={preset.name} aria-pressed={teamIdx === i}>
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
          <div className="mode-ball-backdrop" aria-hidden="true">
            <img src="/images/holographic-cricket-ball.svg?v=2" alt="" />
            <div className="mode-ball-team-orbit">
              <div className="mode-ball-team-glow" style={{ background: `conic-gradient(${TEAM_PRESETS.map((team, index) => `${team.color} ${index * 36}deg ${(index + 1) * 36}deg`).join(',')})` }} />
              <div className="mode-ball-spokes" />
              <div className="mode-ball-logos">{TEAM_PRESETS.map((team, index) => {
              const angle = (index * 36 + 18) * Math.PI / 180;
              return <span key={team.name} className="mode-ball-logo" style={{ left: `${48.5 + Math.sin(angle) * 27}%`, top: `${50 - Math.cos(angle) * 27}%`, ['--orbit-x' as string]: Math.sin(angle), ['--orbit-y' as string]: -Math.cos(angle) }}><img src={ARENA_ASSETS.teams[index].crest} alt="" /></span>;
              })}</div>
            </div>
          </div>
          <header className="lobby-header">
            <div className="lobby-header-left">
              <button className="lobby-back" type="button" onClick={() => { setTransitionMode(null); if (modeDetailsOpen) setModeDetailsOpen(false); else setStep('team'); }} aria-label={modeDetailsOpen ? 'Back to modes' : 'Back to team selection'}>←</button>
              <button className="lobby-team-chip" type="button" onClick={() => setStep('team')} aria-label={`Change team, current team ${chosen.name}`} title="Change team">
                <Crest name={chosen.name} color={chosen.color} size={28} /><span>{ARENA_ASSETS.teams[teamIdx].code}</span>
              </button>
              <GameBrand className="lobby-game-brand" />
            </div>
            <div className="lobby-header-actions">
              <button className="lobby-icon-button" type="button" onClick={toggleMenuMute} aria-label={menuMuted ? 'Turn sound on' : 'Mute sound'} title={menuMuted ? 'Sound on' : 'Mute sound'}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4Z"/><path d={menuMuted ? 'm16 9 5 6m0-6-5 6' : 'M16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14'}/></svg>
              </button>
              <AccountButton compact/><ArenaSettingsButton compact/>
              <button className={`lobby-icon-button customize-trigger ${customizeOpen ? 'active' : ''}`} type="button" onClick={() => setCustomizeOpen(true)} aria-label="Customize auction" title="Customize">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 8.2a3.8 3.8 0 1 0 0 7.6 3.8 3.8 0 0 0 0-7.6Z"/><path d="m19.4 13.5 1 .8-1.4 2.5-1.3-.5a7.5 7.5 0 0 1-1.4.8l-.3 1.5h-2.8l-.3-1.5a7.5 7.5 0 0 1-1.4-.8l-1.3.5-1.4-2.5 1-.8a8 8 0 0 1 0-1.6l-1-.8 1.4-2.5 1.3.5a7.5 7.5 0 0 1 1.4-.8l.3-1.5h2.8l.3 1.5a7.5 7.5 0 0 1 1.4.8l1.3-.5 1.4 2.5-1 .8a8 8 0 0 1 0 1.6Z"/></svg>
              </button>
            </div>
          </header>

          <div className={`lobby-main ${modeDetailsOpen ? 'detail-active' : ''} ${revealOpen ? 'reveal-hidden' : ''}`}>
            {modeDetailsOpen ? (() => {
              const info = {
                open: { title: 'OPEN BID', art: '/images/mode-open-bid-clean.webp', beats: [{ icon: '↗', text: 'Live bids' }, { icon: '＋', text: 'Raise or pass' }, { icon: '₹', text: 'Mind your purse' }] },
                sealed: { title: 'BLIND BID', art: '/images/mode-blind-bid-clean.webp', beats: [{ icon: '◉', text: 'Secret bids' }, { icon: '✓', text: 'One reveal' }, { icon: '★', text: 'Highest wins' }] },
                duel: { title: 'FACE OFF', art: '/images/mode-face-off-clean.webp', beats: [{ icon: '⚡', text: '2 cards at once' }, { icon: '◉', text: 'Bid on one' }, { icon: '★', text: 'Highest takes it' }] },
                draft: { title: 'KEEP OR GIVE', art: '/images/mode-keep-give-clean.webp', beats: [{ icon: '✓', text: '2 cards a turn' }, { icon: '↗', text: 'Keep one' }, { icon: '◇', text: 'Give one away' }] },
                roulette: { title: 'ROULETTE', art: '/images/mode-roulette-clean.webp', beats: [{ icon: '◉', text: 'Spin the wheel' }, { icon: '↻', text: 'Pick from that team' }, { icon: '★', text: 'Build your XI' }] },
              }[mode];
              const maxModeTeams = mode === 'duel' ? 3 : mode === 'draft' ? 2 : mode === 'roulette' ? 10 : pool === 'goated' ? 5 : 10;
              return <main className={`detail detail--${mode}`} aria-label={`${info.title} mode details`}>
                <aside className="poster"><img src={info.art} alt={`${info.title} artwork`} /></aside>
                <div className="mode-config-panel">
                <section className="points" aria-label={`${info.title} highlights`}>{info.beats.map(beat=><article className="point-card" key={beat.text}><i aria-hidden="true">{beat.icon}</i><span>{beat.text}</span></article>)}</section>
                <section className="settings" aria-label={`${info.title} settings`}>
                <div className="settings-scroll">
                  <h1 className="sr-only">{info.title}</h1>
                  {(() => {
                    const poolChoices = [
                      { id: 'goated', title: 'GOATED', icon: 'goated' },
                      { id: 'current', title: 'STARS', icon: 'current' },
                      { id: 'legends', title: 'LEGENDS', icon: 'legends' },
                      { id: 'mixed', title: 'ALL', icon: 'mixed' },
                    ] as const;
                    const teamControl = <div className="open-bid-setting open-bid-team-count"><span>TEAMS</span><div className="open-bid-team-stepper"><button type="button" aria-label="Fewer teams" disabled={count <= (mode === 'draft' ? 2 : 2)} onClick={() => changeCount(count - 1)}>−</button><b>{mode === 'draft' ? 2 : count}</b><button type="button" aria-label="More teams" disabled={count >= maxModeTeams || mode === 'draft'} onClick={() => changeCount(count + 1)}>+</button></div><small>{mode === 'draft' ? 'FIXED · 2 TEAMS' : `MAX ${maxModeTeams} TEAMS`}</small></div>;
                    const playerCountControl = mode === 'duel' ? <div className="open-bid-setting open-bid-players"><span>PLAYERS</span><div className="open-bid-segmented" role="group" aria-label="Face Off teams"><button type="button" aria-pressed={count===2} className={count===2?'active':''} onClick={()=>changeCount(2)}>1v1</button><button type="button" aria-pressed={count===3} className={count===3?'active':''} onClick={()=>changeCount(3)}>1v1v1</button></div></div> : <div className="open-bid-setting open-bid-players"><span>PLAYERS</span><div className={`players-stepper ${mode === 'roulette' ? 'roulette-players-stepper' : mode === 'sealed' ? 'sealed-players-stepper' : ''}`}><button type="button" aria-label="Fewer players" disabled={count<=2} onPointerDown={()=>startCountHold(-1)} onPointerUp={stopCountHold} onPointerCancel={stopCountHold} onPointerLeave={stopCountHold}>−</button>{countEditing?<input aria-label="Number of players" className="players-count-input" type="number" min={2} max={modeTeamCap} autoFocus value={countDraft} onChange={e=>setCountDraft(e.target.value)} onBlur={commitCountDraft} onKeyDown={e=>{if(e.key==='Enter')commitCountDraft()}}/>:<button type="button" className="players-count-value" onClick={()=>{setCountDraft(String(count));setCountEditing(true)}} aria-label={`Edit player count, currently ${count}`}>{count}</button>}<button type="button" aria-label="More players" disabled={count>=modeTeamCap} onPointerDown={()=>startCountHold(1)} onPointerUp={stopCountHold} onPointerCancel={stopCountHold} onPointerLeave={stopCountHold}>+</button></div></div>;
                    const poolControl = <div className="open-bid-setting open-bid-pools"><span>POOL</span><div className="open-bid-segmented pool-segmented" role="group" aria-label="Player pool">{poolChoices.map((item) => <button type="button" key={item.id} aria-pressed={pool === item.id} className={pool === item.id ? 'active' : ''} disabled={mode === 'draft'} onClick={() => selectPool(item.id)}><i><PoolIcon pool={item.icon}/></i><b>{item.title}</b></button>)}</div></div>;
                    const fixedPoolControl = <div className="open-bid-setting open-bid-pools"><span>PLAYER POOL</span><div className="open-bid-segmented pool-segmented fixed-pool" aria-label="Fixed player pool"><span className="fixed-setting"><b>GOATED IPL 60</b><small>Fixed for this mode</small></span></div></div>;
                    const roulettePoolControl = <div className="open-bid-setting open-bid-pools"><span>PLAYER WHEEL</span><div className="open-bid-segmented pool-segmented fixed-pool" aria-label="Roulette player wheel"><span className="fixed-setting"><b>10 IPL FRANCHISES</b><small>150 players · 15 per franchise</small></span></div></div>;
                    const purseControl = <div className="open-bid-setting open-bid-purse"><span>PURSE</span><div className="purse-adjust-row"><div className="purse-buttons"><button type="button" aria-label="Decrease purse by 10 crore" onPointerDown={()=>startPurseHold(-10)} onPointerUp={stopPurseHold} onPointerCancel={stopPurseHold} onPointerLeave={stopPurseHold}>−</button><button type="button" aria-label="Increase purse by 10 crore" onPointerDown={()=>startPurseHold(10)} onPointerUp={stopPurseHold} onPointerCancel={stopPurseHold} onPointerLeave={stopPurseHold}>+</button></div>{purseEditing?<input className="purse-value-input" autoFocus aria-label="Purse in crore" type="number" min={10} max={500} step={5} value={purse} onChange={e=>setPurse(Math.max(10,Math.min(500,Number(e.target.value)||10)))} onBlur={()=>setPurseEditing(false)} onKeyDown={e=>{if(e.key==='Enter')setPurseEditing(false)}}/>:<button type="button" className={`purse-current ${pursePop?'pop':''}`} onClick={()=>setPurseEditing(true)} aria-label={`Edit purse, currently ${purse} crore`}>₹{purse} Cr</button>}</div><div className="purse-range-wrap"><input className="purse-slider" style={{ ['--purse-fill' as string]: `${(purse-10)/4.9}%` }} aria-label="Purse per team, 10 to 500 crore" type="range" min={10} max={500} step={5} value={purse} onChange={e=>{const raw=Number(e.target.value),marks=[80,100,120,150,200],near=marks.find(mark=>Math.abs(raw-mark)<=3);changePurse(near??raw)}}/></div></div>;
                    const squadControl = <div className="open-bid-setting open-bid-squad"><span>SQUAD SIZE</span><div className="open-bid-segmented" role="group" aria-label="Squad size">{[12, 13, 14, 15].map((size) => <button type="button" key={size} aria-pressed={effectiveMaxSquad === size} disabled={size > selectableSquadMax || (pool === 'goated' && mode !== 'duel')} className={effectiveMaxSquad === size ? 'active' : ''} onClick={() => setMaxSquad(size)}>{size}</button>)}</div></div>;
                    const fixedSquadControl = <div className="open-bid-setting open-bid-squad"><span>SQUAD SIZE</span><div className="open-bid-segmented fixed-pool"><span className="fixed-setting"><b>12 PLAYERS</b><small>Fixed for this mode</small></span></div></div>;
                    const rouletteSquadControl = <div className="open-bid-setting open-bid-squad"><span>SQUAD SIZE</span><div className="open-bid-segmented fixed-pool"><span className="fixed-setting"><b>11 PLAYERS</b><small>Fixed for this mode</small></span></div></div>;
                    const rouletteStyleControl = <div className="open-bid-setting open-bid-wheel"><span>WHEEL</span><div className="open-bid-segmented" role="group" aria-label="Roulette wheel type"><button type="button" aria-pressed={rouletteStyle === 'fixed-order'} className={rouletteStyle === 'fixed-order' ? 'active' : ''} onClick={() => setRouletteStyle('fixed-order')}>FRANCHISE</button><button type="button" aria-pressed={rouletteStyle === 'spin-role'} className={rouletteStyle === 'spin-role' ? 'active' : ''} onClick={() => setRouletteStyle('spin-role')}>FRANCHISE + ROLE</button></div></div>;
                    const rouletteOversControl = <div className="open-bid-setting open-bid-overs"><span>OVERS</span><div className="open-bid-segmented" role="group" aria-label="Match overs">{([5,10,20,50] as const).map(n=><button type="button" key={n} aria-pressed={matchOvers===n} className={matchOvers===n?'active':''} onClick={()=>setMatchOvers(n)}>{n}</button>)}</div></div>;
                    const rouletteSimulationControl = <div className="open-bid-setting open-bid-simulation"><span>SIMULATION</span><div className="open-bid-segmented" role="group" aria-label="Simulation"><button type="button" aria-pressed={simulationEnabled} className={simulationEnabled?'active':''} onClick={()=>setSimulationEnabled(true)}>YES</button><button type="button" aria-pressed={!simulationEnabled} className={!simulationEnabled?'active':''} onClick={()=>setSimulationEnabled(false)}>NO</button></div></div>;
                    const ratingsControl = <div className="open-bid-setting open-bid-ratings"><span>RATINGS</span><div className="ratings-choice" role="group" aria-label="Player ratings"><button type="button" aria-pressed={showRatings} className={showRatings?'active':''} onClick={()=>setShowRatings(true)}>SHOW</button><button type="button" aria-pressed={!showRatings} className={!showRatings?'active':''} onClick={()=>setShowRatings(false)}>HIDE</button></div></div>;
                    const bidTimerControl = <div className="open-bid-setting open-bid-timer"><span>TIMER</span><div className="open-bid-segmented" role="group" aria-label="Bid timer">{BID_TIMERS.map((seconds) => <button type="button" key={seconds} aria-pressed={bidTimer === seconds} className={bidTimer === seconds ? 'active' : ''} onClick={() => setBidTimer(seconds)}>{seconds}s</button>)}</div></div>;
                    const formatDetails: Record<TournamentFormat, string> = {
                      classic: 'Home and away league. Top 2 meet in the final.',
                      quick: 'Everyone plays once. Top 2 meet in the final.',
                      playoffs: 'Home and away league, then top 4 fight through Q1, Eliminator and Q2 to the final.',
                      'final-only': 'One match. Winner takes it all.',
                    };
                    const tournamentTips: Record<TournamentFormat, string> = { classic: 'Home & away · top 2 · final', quick: 'Single round · top 2 · final', playoffs: 'Top 4 · IPL playoff bracket', 'final-only': 'One direct final · two teams' };
                    const availableTournamentFormats: TournamentFormat[] = mode === 'draft' ? ['classic','quick','final-only'] : ['classic','quick','playoffs','final-only'];
                    const tournamentControl = <div className="open-bid-setting open-bid-tournament"><span className="tournament-heading-trigger" role="button" tabIndex={0} aria-label="Tournament format details" aria-expanded={tournamentInfo} title="Tournament format details" onClick={()=>setTournamentInfo(v=>!v)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setTournamentInfo(v=>!v)}}}>TOURNAMENT</span>{tournamentInfo&&<div className="tournament-info-popover">{availableTournamentFormats.map(v=><p key={v}>{formatDetails[v]}</p>)}</div>}<div className="open-bid-segmented" role="group" aria-label="Tournament format">{availableTournamentFormats.map(v=><button type="button" key={v} aria-pressed={tournamentFormat===v} className={`${tournamentFormat===v?'active':''} ${(v==='final-only'&&count!==2)||(v==='playoffs'&&(count<4||modeTeamCap<4))?'unavailable':''}`} title={v === 'final-only' && count !== 2 ? 'Needs exactly 2 players' : v === 'playoffs' && (count < 4 || modeTeamCap < 4) ? 'Needs 4+ players' : tournamentTips[v]} aria-disabled={(v==='final-only'&&count!==2)||(v==='playoffs'&&(count<4||modeTeamCap<4))} onPointerDown={()=>{tournamentHold.current=window.setTimeout(()=>{setTournamentTooltip(v);window.setTimeout(()=>setTournamentTooltip(null),2500)},500)}} onPointerUp={()=>{if(tournamentHold.current!==null)window.clearTimeout(tournamentHold.current)}} onPointerCancel={()=>{if(tournamentHold.current!==null)window.clearTimeout(tournamentHold.current)}} onPointerLeave={()=>{if(tournamentHold.current!==null)window.clearTimeout(tournamentHold.current)}} onClick={()=>chooseTournamentFormat(v)}>{v==='final-only'?'FINAL':v.toUpperCase()}{tournamentTooltip===v&&<span className="tournament-option-tip">{(v==='final-only'&&count!==2)?'Needs exactly 2 players':(v==='playoffs'&&(count<4||modeTeamCap<4))?'Needs 4+ players':tournamentTips[v]}</span>}</button>)}</div></div>;
                    const duelTimerControl = <div className="open-bid-setting open-bid-timer"><span>ROUND TIMER</span><div className="open-bid-segmented" role="group" aria-label="Face Off round timer">{[10, 20, 30].map((seconds) => <button type="button" key={seconds} aria-pressed={duelSeconds === seconds} className={duelSeconds === seconds ? 'active' : ''} onClick={() => setDuelSeconds(seconds as 10 | 20 | 30)}>{seconds}s</button>)}</div></div>;
                    const draftTimerControl = <div className="open-bid-setting open-bid-timer draft-timer-control"><span>PICK TIMER</span><div className="open-bid-segmented" role="group" aria-label="Keep or Give pick timer">{(['random', 15, 20, 25, 30] as const).map((seconds) => <button type="button" key={seconds} aria-pressed={draftPickTimer === seconds} className={draftPickTimer === seconds ? 'active' : ''} onClick={() => setDraftPickTimer(seconds)}>{seconds === 'random' ? 'RANDOM' : `${seconds}s`}</button>)}</div></div>;
                    const draftFinalControl = <div className="open-bid-setting open-bid-tournament draft-final-control"><span>TOURNAMENT</span><div className="open-bid-segmented" aria-label="Tournament format"><span className="fixed-setting"><b>FINAL</b><small>Fixed for this mode</small></span></div></div>;
                    const duelFinalControl = <div className="open-bid-setting open-bid-tournament duel-final-control"><span>TOURNAMENT</span><div className="open-bid-segmented" aria-label="Tournament format"><span className="fixed-setting"><b>{count === 2 ? 'FINAL' : 'ROUND ROBIN · TOP 2 → FINAL'}</b><small>Based on player count</small></span></div></div>;
                    const rouletteCountControl = teamControl;
                    return <section className={`open-bid-settings mode-config-settings mode-config-${mode}`} aria-label={`${info.title} configuration`}>
                      <h2 className="sr-only">{mode === 'draft' ? 'DRAFT CONFIGURATION' : 'ROOM CONFIGURATION'}</h2>
                      <div className="open-bid-settings-grid">
                        {/* Team count is chosen on the next page. */}
                        {mode === 'open' || mode === 'sealed' || mode === 'roulette' || mode === 'draft' || mode === 'duel' ? null : poolControl}
                        {mode === 'open' && <div className="open-bid-layout">
                          <div className="open-bid-layout-top">{playerCountControl}{squadControl}{ratingsControl}</div>
                          <div className="open-bid-layout-purse">{purseControl}</div>
                          <div className="open-bid-layout-mid">{bidTimerControl}{poolControl}</div>
                          <div className="open-bid-layout-bottom">{tournamentControl}<div className="open-bid-setting open-bid-overs"><span>OVERS</span><div className="open-bid-segmented" role="group" aria-label="Match overs">{([5,10,20,50] as const).map((n)=><button type="button" key={n} aria-pressed={matchOvers===n} className={matchOvers===n?'active':''} onClick={()=>setMatchOvers(n)}>{n}</button>)}</div></div><div className="open-bid-setting open-bid-simulation"><span>SIMULATION</span><div className="open-bid-segmented" role="group" aria-label="Simulation"><button type="button" aria-pressed={simulationEnabled} className={simulationEnabled?'active':''} onClick={()=>setSimulationEnabled(true)}>YES</button><button type="button" aria-pressed={!simulationEnabled} className={!simulationEnabled?'active':''} onClick={()=>setSimulationEnabled(false)}>NO</button></div></div></div>
                        </div>}
                        {mode === 'sealed' && <div className="open-bid-layout sealed-open-bid-layout">{playerCountControl}{squadControl}{ratingsControl}{purseControl}{bidTimerControl}{poolControl}{tournamentControl}{rouletteOversControl}{rouletteSimulationControl}</div>}
                        {mode === 'duel' && <div className="duel-layout">{poolControl}{playerCountControl}{squadControl}{duelTimerControl}{ratingsControl}{purseControl}{duelFinalControl}{rouletteOversControl}{rouletteSimulationControl}</div>}
                        {mode === 'draft' && <div className="draft-layout"><div className="draft-core-row">{fixedPoolControl}{fixedSquadControl}</div><div className="draft-options-row">{draftTimerControl}{ratingsControl}</div><div className="draft-match-row">{draftFinalControl}{rouletteOversControl}{rouletteSimulationControl}</div></div>}
                        {mode === 'roulette' && <div className="roulette-layout"><div className="roulette-core-row">{playerCountControl}{rouletteSquadControl}</div><div className="roulette-wheel-row">{rouletteStyleControl}{ratingsControl}{rouletteSimulationControl}</div><div className="roulette-footer-row">{tournamentControl}{rouletteOversControl}</div></div>}
                      </div>
                    </section>;
                  })()}
                  {mode === 'open' && <div className="squad-rules-anchor"><button type="button" className="rules-info-button" aria-label="Squad rules" onClick={()=>setRulesOpen(v=>!v)}>ⓘ</button>{rulesOpen&&<div className="rules-popover">Minimum squad 12 · Playing XI 11 · Maximum 4 overseas · Impact Player enabled</div>}</div>}
                  {(error || joinError) && <div className="lobby-error" role="alert">{error || joinError}</div>}
                </div>
                <div className="launch-actions">
                  <button type="button" className="lobby-launch-button" disabled={busy} onClick={start}>{busy ? 'STARTING…' : 'PLAY VS BOTS'}</button>
                  <button type="button" className="lobby-launch-button primary" disabled={busy} onClick={host}>{busy ? 'OPENING…' : 'HOST WITH FRIENDS'}</button>
                </div>
                </section>
                </div>
              </main>;
            })() : <>
              <div className="lobby-mode-row" ref={modeRowRef} role="group" aria-label="Choose a game mode">
                {([
                  { id: 'open', title: 'OPEN BID', art: '/images/mode-open-bid-clean.webp', tagline: 'Raise bids. Build your squad.' },
                  { id: 'sealed', title: 'BLIND BID', art: '/images/mode-blind-bid-clean.webp', tagline: 'Keep bids secret.' },
                  { id: 'duel', title: 'FACE OFF', art: '/images/mode-face-off-clean.webp', tagline: 'Up to three teams. One player.' },
                  { id: 'draft', title: 'KEEP OR GIVE', art: '/images/mode-keep-give-clean.webp', tagline: 'Pick one. Give one.' },
                  { id: 'roulette', title: 'ROULETTE', art: '/images/mode-roulette-clean.webp', tagline: 'Spin a team. Build your XI.' },
                ] as const).map((item) => (
                  <button key={item.id} type="button" className={`lobby-mode-card mode-card--${item.id} ${mode === item.id ? 'selected' : ''}`} aria-label={item.title} aria-describedby={`mode-description-${item.id}`} aria-pressed={mode === item.id} onClick={() => {
                    const next = item.id as AuctionMode;
                    setMode(next);
                    if (next === 'duel') { setCount(2); setVacancies(0); setTournamentFormat('final-only'); }
                    if (next === 'draft') { setPool('goated'); setCount(2); setVacancies(0); setTournamentFormat('final-only'); }
                    if (next === 'roulette') { setPool('mixed'); setCount(Math.min(count, 10)); setVacancies(0); }
                    setModeDetailsOpen(true);
                    if (!menuMuted) playSetupCue(next);
                    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) setTransitionMode(next);
                  }}>
                    <img className="lobby-mode-art" src={item.art} alt="" aria-hidden="true" style={{ ["--mode-art" as string]: `url(${item.art})` } as React.CSSProperties} />
                    <span className="mode-card-light" aria-hidden="true" />
                    <span className="lobby-mode-copy" id={`mode-description-${item.id}`}><span className="lobby-mode-title">{item.title}</span><span className="lobby-mode-tagline">{item.tagline}</span></span>
                  </button>
                ))}
                <div className="mode-ambient-lights" aria-hidden="true">
                  {['open', 'sealed', 'duel', 'draft', 'roulette'].map(id => <span key={id} />)}
                </div>
              </div>
              {(error || joinError) && <div className="lobby-error" role="alert">{error || joinError}</div>}
            </>}
          </div>

          {transitionMode && <ModeTransition mode={transitionMode} />}
          {countToast && <div className="players-count-toast" role="status">{countToast}</div>}
          {revealOpen && teamIdx !== null && <section className="team-reveal-screen" style={{ ['--team' as string]: teams[teamIdx].color }} aria-label="Team reveal">
            <StartScreenEffects />
            <header><button type="button" className="reveal-back" onClick={()=>{if(!busy)setRevealOpen(false)}} disabled={busy} aria-label="Back to setup">←</button><div><small>AUCTION LOBBY</small><h1>TEAM REVEAL</h1>{(error||revealError||joinError)&&<p className="team-reveal-error" role="alert">{revealError||error||(joinError?'Could not start. Try again.':'')}</p>}</div><span className="reveal-team-count">{count} TEAMS</span></header>
            <p className="reveal-progress" role="status">{1 + revealedBots.length} / {count} TEAMS REVEALED</p>
            <div className={`team-reveal-cards roster-size-${count}`} style={{ ['--cols' as string]: String(count <= 3 ? count : count <= 6 ? 3 : count <= 8 ? 4 : 5), ['--rows' as string]: String(count <= 3 ? 1 : 2), ['--tracks' as string]: String((count <= 3 ? count : count <= 6 ? 3 : count <= 8 ? 4 : 5) * 2) }}><>{(() => { const cols = count <= 3 ? count : count <= 6 ? 3 : count <= 8 ? 4 : 5; const rowSizes = count <= 3 ? [count] : count <= 6 ? [Math.ceil(count / 2), Math.floor(count / 2)] : [cols, count - cols]; const indices = [teamIdx, ...rosterOrder.slice(0,count).filter(index=>index!==teamIdx)]; let position = 0; return indices.map((index,slot) => { const row = rowSizes.findIndex((size, i) => position < rowSizes.slice(0,i+1).reduce((a,b)=>a+b,0)); const before = rowSizes.slice(0,row).reduce((a,b)=>a+b,0); const col = 1 + (cols - rowSizes[row]) + 2 * (position - before); position++; const revealed = slot === 0 || revealedBots.includes(slot-1); return <article key={`${reshuffleKey}-${slot}`} className={`team-reveal-card ${slot===0?'you-card':''} ${revealed?'flipped':''}`} style={{ ['--team' as string]: teams[index].color, ['--col-start' as string]: String(col), ['--row-start' as string]: String(row + 1) }}><div className={slot===0?'team-reveal-front':'reveal-card-inner'}>{slot!==0&&<div className="reveal-card-back"><span>✦</span><small>UNREVEALED</small></div>}<div className={slot===0?'team-reveal-crest':'reveal-card-front'} aria-hidden={!revealed}><Crest name={teams[index].name} color={teams[index].color} size={68}/><b>{revealTeamLabel(teams[index].name)}</b></div>{slot===0&&<span className="you-tag">YOU</span>}</div></article>}) })()}</></div>
            <footer>{(revealedBots.length < count - 1 || busy) && <p className="reveal-start-reason" role="status">{busy ? 'Starting auction…' : 'Start is available when all teams are revealed.'}</p>}<Button variant="outline" className="reveal-reshuffle" onClick={()=>shuffleRevealTeams(true)} disabled={busy}>RESHUFFLE</Button><Button variant="primary" className="reveal-start" disabled={revealedBots.length<count-1||busy} onClick={revealHostRetry?host:start}>{busy?(revealHostRetry?'OPENING…':'STARTING…'):revealHostRetry?'RETRY HOST':'START AUCTION'}</Button></footer>
          </section>}

          {customizeOpen && <div className="customize-scrim" onMouseDown={(event) => { if (event.target === event.currentTarget) setCustomizeOpen(false); }}>
            <section className="customize-sheet" role="dialog" aria-modal="true" aria-labelledby="customize-title">
              <header className="customize-sheet-header"><div><span className="customize-eyebrow">MODE OPTIONS</span><h2 id="customize-title">More settings</h2></div><button type="button" className="customize-close" onClick={() => setCustomizeOpen(false)} aria-label="Close customization">×</button></header>
              <div className="customize-grid">
                <section className="customize-group customize-teams-group">
                  <div className="customize-group-heading"><h3>Teams in this auction</h3><span>{activeIndices.length}/{count}</span></div>
                  <div className="customize-team-tools">
                    <div className="customize-stepper"><button type="button" aria-label="Fewer teams" disabled={count <= allowedTeamMin} onClick={() => changeCount(count - 1)}>−</button><b>{count} TEAMS</b><button type="button" aria-label="More teams" disabled={count >= allowedTeamMax} onClick={() => changeCount(count + 1)}>+</button></div>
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
                  <div className="customize-field"><label htmlFor="lobby-squad-size">Squad size</label><select id="lobby-squad-size" value={effectiveMaxSquad} disabled={pool === 'goated' && mode !== 'duel' || mode === 'draft' || mode === 'roulette'} onChange={(e) => setMaxSquad(Number(e.target.value))}>{[12,13,14,15].map((n) => <option key={n} value={n} disabled={n > selectableSquadMax}>{n} players</option>)}</select>{pool === 'goated' && <small className="customize-field-hint">GOATED IPL 60 uses 12-player squads.</small>}{pool === 'legends' && count === 10 && <small className="customize-field-hint">Ten teams in the Legends pool are limited to 12 players per squad.</small>}{mode === 'draft' && <small className="customize-field-hint">Keep or Give uses fixed 12-player squads.</small>}{mode === 'roulette' && <small className="customize-field-hint">Roulette drafts 15 options: 5 batters, 5 bowlers, 3 all-rounders, 2 keepers. No impact player.</small>}</div>
                  <div className="customize-ruleline"><b>Squad &amp; XI rules</b><span>{mode === 'roulette' ? '15-player squad · XI: 4 BAT, 4 BOWL, 2 ALL, 1 WK · no impact' : `${MIN_SQUAD}–${effectiveMaxSquad} players · XI of 11 · max ${MAX_OVERSEAS_XI} overseas · impact player`}</span></div>
                  <div className="customize-field"><label htmlFor="lobby-bid-timer">{mode === 'duel' ? 'Round timer' : mode === 'draft' ? 'Pick timer' : 'Bid timer'}</label>{mode === 'duel' ? <select id="lobby-bid-timer" value={duelSeconds} onChange={(e) => setDuelSeconds(Number(e.target.value) as 10 | 20 | 30)}>{[10,20,30].map((n) => <option key={n} value={n}>{n} seconds</option>)}</select> : <select id="lobby-bid-timer" value={bidTimer} disabled={mode === 'sealed' || mode === 'draft' || mode === 'roulette'} onChange={(e) => setBidTimer(Number(e.target.value))}>{BID_TIMERS.map((n) => <option key={n} value={n}>{n} seconds</option>)}</select>}{mode === 'sealed' && <small className="customize-field-hint">Blind bids reveal after players submit.</small>}{mode === 'draft' && <small className="customize-field-hint">Uses the fixed pick timer.</small>}{mode === 'roulette' && <small className="customize-field-hint">No auction bid timer.</small>}</div>
                  <div className="customize-field"><label htmlFor="lobby-tournament">Tournament</label><select id="lobby-tournament" disabled={mode === 'duel' || mode === 'draft'} value={mode === 'duel' ? (count === 2 ? 'final-only' : 'quick') : mode === 'draft' ? 'final-only' : tournamentFormat} onChange={(e) => chooseTournamentFormat(e.target.value as TournamentFormat)}><option value="classic">Classic · home &amp; away + final</option><option value="quick">Quick cup · single round + final</option>{mode !== 'draft' && <option value="playoffs" disabled={modeTeamCap<4}>IPL playoffs</option>}<option value="final-only">Final only</option></select>{mode === 'duel' && <small className="customize-field-hint">Face Off starts with a direct final.</small>}</div>
                  <div className="customize-field"><label htmlFor="lobby-player-pool">Player pool</label><select id="lobby-player-pool" disabled={mode === 'draft'} value={pool} onChange={(e) => selectPool(e.target.value as PlayerPool)}><option value="goated">GOATED IPL 60</option><option value="mixed">All players · {playersForPool('mixed').length}</option><option value="current">Current stars · {playersForPool('current').length}</option><option value="legends">IPL legends · {playersForPool('legends').length}</option></select>{mode === 'draft' && <small className="customize-field-hint">Draft is locked to GOATED IPL 60.</small>}</div>
                  <div className="customize-switch-row"><span>Player ratings</span><button type="button" role="switch" aria-checked={showRatings} className={`switch ${showRatings ? 'on' : ''}`} onClick={() => setShowRatings(!showRatings)}><span className="sr-only">Show player ratings</span></button></div>
                  <details className="customize-how"><summary>How it works</summary><p>{mode === 'draft' ? 'Choose one player from each pair and give the other to your rival.' : mode === 'duel' ? 'Make one secret bid each round; winners receive one player.' : mode === 'sealed' ? 'Place a hidden bid; the highest bid wins the player.' : 'Teams raise bids until one team wins each player.'}</p></details>
                </section>
              </div>
            </section>
          </div>}


        </section>
      )}
      {launchPlan && <LaunchCountdown muted={menuMuted} onCancel={() => setLaunchPlan(null)} onComplete={() => { const plan = launchPlan; setLaunchPlan(null); launchWithoutCountdown(() => onStart(plan)); }} />}
    </div>
  );
}
