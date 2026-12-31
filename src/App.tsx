import { readMatchPreferences } from './lib/match-preferences';
import { createPersistenceQueue, routinePlaybackTick } from './lib/persistence-queue';
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import type { GameState, Lineup, Match, MatchPlayback, Team } from './types';
import { createGame, type GameOptions } from './lib/auction';
import { setOpenClockPaused } from './lib/auction-clock';
import { pickLineup } from './lib/squad';
import { pickRouletteLineup } from './lib/roulette';
import { simulateMatch } from './lib/sim';
import { createSeason, nextFixture, recordMatch } from './lib/season';
import { applyFinalImpact, applyFinalOrder, finalCanStart, startFinalPrep } from './lib/final-prep';
import { randomSeed } from './lib/rng';
import { resumeRoomAfterOutage } from './lib/room-pause';
import {
  clearGame,
  clearRoomSession,
  loadGame,
  loadRoomSession,
  saveGame,
  saveRoomSession,
  type RoomSession,
} from './lib/storage';
import { setSpeechEnabled } from './lib/speech';
import { careerEntry, recordCareer } from './lib/career';
import { campaignRecord } from './lib/manager-profile';
import { AccountButton, useManagerAccount } from './components/ManagerAccount';
import { ArenaSettingsButton } from './components/ArenaSettings';
import { SigningSpotlight } from './components/SigningSpotlight';
import { RoomReactions } from './components/RoomReactions';
import type { RoomReaction } from './lib/reactions';
import { setSetupAudioEnabled } from './lib/setup-audio';
import { LaunchPresentation } from './components/LaunchPresentation';
import { playTick, setSoundEnabled } from './lib/sound';
import { playersForPool } from './lib/players';
import { lobbyCounts, seatStatusNote } from './lib/lobby-seats';
import { copyText, inviteMessage } from './lib/clipboard';
import { canTakeOver, takeoverDelay, takeoverNote, takeoverSeat } from './lib/host-takeover';
import { assignPresets, launchSeats as buildLaunchSeats } from './lib/launch-reveal';
import type { LaunchSeat } from './lib/launch-reveal';
import { MAX_OVERSEAS_XI, MIN_SQUAD } from './lib/constants';
import type { GuestRoom, HostRoom, Lobby, LobbyTeam, Net } from './lib/room';
import {
  MODE_LABEL,
  applyRoomSettings,
  choiceBlocked,
  settingsForMode,
  settingsSummary,
  toRoomSettings,
  type RoomSettingKey,
  type RoomSettingValue,
  type RoomSettings,
} from './lib/room-settings';
import { Icon } from './components/Icon';
import { Crest } from './components/Crest';
import { TEAM_PRESETS } from './data/teams';
import { Guide } from './components/Guide';
import { ConfirmDialog } from './components/ConfirmDialog';
import { TeamRevealStage } from './components/TeamRevealStage';
import { Setup } from './screens/Setup';
const KeepGiveDraft = lazy(() => import('./screens/KeepGiveDraft').then((module) => ({ default: module.KeepGiveDraft })));
const RouletteDraft = lazy(() => import('./screens/RouletteDraft').then((module) => ({ default: module.RouletteDraft })));
const DuelAuction = lazy(() => import('./screens/DuelAuction').then((module) => ({ default: module.DuelAuction })));
const Auction = lazy(() => import('./screens/Auction').then((module) => ({ default: module.Auction })));
const Squads = lazy(() => import('./screens/Squads').then((module) => ({ default: module.Squads })));
const Season = lazy(() => import('./screens/Season').then((module) => ({ default: module.Season })));
const Results = lazy(() => import('./screens/Results').then((module) => ({ default: module.Results })));

const NAME_KEY = 'ipl-auction-name';
const GUIDE_KEY = 'ipl-auction-guide-v1';
const MODE_POSTER = {
  open: '/images/mode-open-bid-clean.webp',
  sealed: '/images/mode-blind-bid-clean.webp',
  duel: '/images/mode-face-off-clean.webp',
  draft: '/images/mode-keep-give-clean.webp',
  roulette: '/images/mode-roulette-clean.webp',
} as const;

type FillMode = 'all' | 'some' | 'none';

function bestLineupForState(state: GameState, teamId: number): Lineup {
  return state.mode === 'roulette' ? pickRouletteLineup(state.squads[teamId]) : pickLineup(state.squads[teamId]);
}

function savedName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? '';
  } catch {
    return '';
  }
}

function hashInviteToken(): string {
  const m = window.location.hash.match(/invite=([a-f0-9]{32})/i);
  return m ? m[1].toLowerCase() : '';
}

function hashCode(): string {
  const m = window.location.hash.match(/room=((?:\d{8}|\d{6}|[a-z0-9]{4}))/i);
  return m ? m[1].toUpperCase() : '';
}

function managerSlotOrder(hostSlot: number, count: number): number[] {
  const first = Math.max(0, Math.min(count - 1, hostSlot));
  return [first, ...Array.from({ length: count }, (_, id) => id).filter((id) => id !== first)];
}

function managerSlotRows(hostSlot: number, count: number): number[][] {
  const sizesByCount: Record<number, number[]> = { 2: [2], 3: [3], 4: [2, 2], 5: [3, 2], 6: [3, 3], 7: [4, 3], 8: [4, 4], 9: [5, 4], 10: [5, 5] };
  const order = managerSlotOrder(hostSlot, count);
  let cursor = 0;
  return (sizesByCount[count] ?? [count]).map((size) => { const row = order.slice(cursor, cursor + size); cursor += size; return row; });
}

function managerMaxRow(count: number): number {
  return count >= 9 ? 5 : count >= 7 ? 4 : count >= 5 ? 3 : count >= 4 ? 2 : count;
}

function managerSeatGrid(hostSlot: number, count = TEAM_PRESETS.length): number[][] {
  const order = managerSlotOrder(hostSlot, count);
  return Array.from({ length: Math.ceil(count / 2) }, (_, row) => order.slice(row * 2, row * 2 + 2));
}

function getTeamDrawDisplay(lobby: Lobby | null, slot: number, currentTeam: number | undefined, now: number) {
  const draw = lobby?.draw;
  const index = draw?.assignments.findIndex((item) => item.slot === slot) ?? -1;
  if (!draw || index < 0) return { preset: currentTeam, spinning: false };
  const finalPreset = draw.assignments[index].preset;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return { preset: finalPreset, spinning: false };
  const stopsAt = draw.startedAt + (index + 1) * 300;
  if (now >= stopsAt || !draw.pool.length) return { preset: finalPreset, spinning: false };
  const frame = Math.floor((now - draw.startedAt) / 75) + slot * 3;
  return { preset: draw.pool[((frame % draw.pool.length) + draw.pool.length) % draw.pool.length], spinning: true };
}

export default function App() {
  const account = useManagerAccount();
  const [state, setState] = useState<GameState | null>(() =>
    /room=(?:[a-z0-9]{4}|\d{6}|\d{8})/i.test(window.location.hash) ? null : loadGame(),
  );
  const [net, setNet] = useState<Net | null>(null);
  const [lobby, setLobby] = useState<Lobby | null>(null);
  const [myName, setMyName] = useState(savedName);
  const [pendingOpts, setPendingOpts] = useState<GameOptions | null>(null);
  const [returnSetupOpts, setReturnSetupOpts] = useState<GameOptions | null>(null);
  const [returnSetupTeam, setReturnSetupTeam] = useState(1);
  const [hostTeam, setHostTeam] = useState(0);
  const [roomMsg, setRoomMsg] = useState('');
  const [reconnecting, setReconnecting] = useState(false);
  const [disconnectedManagers, setDisconnectedManagers] = useState<Record<number, string>>({});
  const [actionStatus, setActionStatus] = useState<{ status: 'sending' | 'confirmed' | 'rejected'; message: string } | null>(null);
  const [roomReaction, setRoomReaction] = useState<RoomReaction | null>(null);
  const [busy, setBusy] = useState(false);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'manual'>('idle');
  const [codeCopyState, setCodeCopyState] = useState<'idle' | 'copied' | 'manual'>('idle');
  const copied = copyState === 'copied';
  const [starting, setStarting] = useState(false);
  const [fill, setFill] = useState<FillMode>('all');
  const [seatBots, setSeatBots] = useState<Record<number, boolean>>({});
  const [changing, setChanging] = useState(false);
  const [startCode] = useState(hashCode);
  const [startInviteToken] = useState(hashInviteToken);
  const [hostInviteToken, setHostInviteToken] = useState('');
  const [hostLobbyMuted, setHostLobbyMuted] = useState(false);
  const [guide, setGuide] = useState(false);
  const [restartConfirm, setRestartConfirm] = useState(false);
  const [roomSettingsOpen, setRoomSettingsOpen] = useState(false);
  const [launchReveal, setLaunchReveal] = useState(false);
  const [launchRevealed, setLaunchRevealed] = useState(0);
  const [launchPresets, setLaunchPresets] = useState<number[] | null>(null);
  const [launchCount, setLaunchCount] = useState(5);
  /* Reveal ab auction khulne tak chipka rehta hai — beech ka lobby page nahi dikhta. */
  const [launchFrozen, setLaunchFrozen] = useState<LaunchSeat[] | null>(null);
  const launchSeatsRef = useRef<LaunchSeat[]>([]);
  const [hostLost, setHostLost] = useState(false);
  const [takeoverState, setTakeoverState] = useState<'idle' | 'waiting' | 'claiming' | 'failed'>('idle');
  const takeoverBusyRef = useRef(false);
  const [confirmCloseRoom, setConfirmCloseRoom] = useState(false);
  const [teamPickerSeat, setTeamPickerSeat] = useState<number | null>(null);
  const [teamDrawBusy, setTeamDrawBusy] = useState(false);
  const [drawNow, setDrawNow] = useState(() => Date.now());
  const [flashSeats, setFlashSeats] = useState<number[]>([]);
  const previousJoinedRef = useRef<Map<number, string> | null>(null);
  const seatsRef = useRef<{ team: number; name: string }[]>([]);
  const hostRef = useRef<HostRoom | null>(null);
  const guestRef = useRef<GuestRoom | null>(null);
  const netRef = useRef<Net | null>(null);
  const hostOfflineRef = useRef(false);
  const approvalPendingRef = useRef(false);
  const franchiseOverridesRef = useRef<Record<number, number | null>>({});
  const pendingTeamPickRef = useRef<{ kind: 'seat' | 'franchise'; id: number } | null>(null);
  const gameSaveQueue = useRef(createPersistenceQueue<GameState>(saveGame));
  const roomSaveQueue = useRef(createPersistenceQueue<RoomSession>(saveRoomSession));
  const previousGameSave = useRef<GameState | null>(null);
  const previousRoomSave = useRef<GameState | null>(null);
  netRef.current = net;

  useEffect(() => {
    if (!state || net?.role === 'guest') {
      gameSaveQueue.current.clear(); previousGameSave.current = null; return;
    }
    gameSaveQueue.current.submit(state, routinePlaybackTick(previousGameSave.current, state));
    previousGameSave.current = state;
  }, [state, net]);

  useEffect(() => {
    const flush = () => { gameSaveQueue.current.flush(); roomSaveQueue.current.flush(); };
    window.addEventListener('pagehide', flush);
    return () => { window.removeEventListener('pagehide', flush); flush(); };
  }, []);

  useEffect(() => {
    if (!launchReveal) return;
    // Pehle saare real managers, phir bots — ek-ek karke.
    const total = pendingOpts?.teams.length ?? 0;
    if (launchRevealed < total) {
      const timer = window.setTimeout(() => setLaunchRevealed((count) => count + 1), 420);
      return () => window.clearTimeout(timer);
    }
    if (launchFrozen) return;
    // Sab reveal ho gaye: 5 second, phir chuna hua mode khud shuru.
    if (launchCount <= 0) {
      // Stage ko freeze karke rakho: jab tak auction nahi khulta, ye screen hi dikhe.
      setLaunchFrozen(launchSeatsRef.current);
      void startHosted(launchPresets);
      setLaunchPresets(null);
      return;
    }
    const timer = window.setTimeout(() => setLaunchCount((count) => count - 1), 1000);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [launchReveal, launchRevealed, launchCount, launchFrozen, pendingOpts]);

  useEffect(() => {
    if (!launchFrozen) return;
    if (state) {
      setLaunchReveal(false);
      setLaunchFrozen(null);
      return;
    }
    const timer = window.setTimeout(() => { setLaunchReveal(false); setLaunchFrozen(null); }, 8000);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [launchFrozen, state]);

  useEffect(() => {
    if (!hostLost) return;
    if (!canTakeOver(net?.role, lobby?.me, lobby, Boolean(state))) return;
    const timer = window.setTimeout(() => { void takeOverRoom(); }, takeoverDelay(lobby?.me ?? 0));
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hostLost, lobby, net, state]);

  useEffect(() => {
    if (!roomSettingsOpen) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setRoomSettingsOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [roomSettingsOpen]);

  useEffect(() => {
    if (state) setRoomSettingsOpen(false);
  }, [state]);

  useEffect(() => {
    setSpeechEnabled(!(state?.muted ?? false));
    setSoundEnabled(!(state?.muted ?? false));
  }, [state?.muted]);

  useEffect(() => {
    if (net?.role === 'host' && !state) setSetupAudioEnabled(!hostLobbyMuted);
  }, [net?.role, state, hostLobbyMuted]);

  const closeGuide = () => {
    setGuide(false);
    try {
      localStorage.setItem(GUIDE_KEY, '1');
    } catch {
      /* storage blocked */
    }
  };

  useEffect(() => {
    if (state || net || startCode || startInviteToken) return;
    try {
      if (!localStorage.getItem(GUIDE_KEY)) setGuide(true);
    } catch {
      /* Keep the first-run guide optional when storage is blocked. */
    }
  }, [state, net, startCode, startInviteToken]);

  useEffect(() => {
    return () => {
      hostRef.current?.close();
      guestRef.current?.leave();
    };
  }, []);

  // Host changes are published synchronously here (and when the room starts).
  // Do not rebroadcast React state in an effect: a delayed render can otherwise
  // overwrite newer guest actions already accepted by the authoritative room.
  const update = useCallback((next: GameState) => {
    if (netRef.current?.role === 'guest') {
      if (approvalPendingRef.current) { setActionStatus({ status: 'rejected', message: 'Wait for the host to approve your rejoin.' }); return; }
      guestRef.current?.send(next);
      return;
    }
    if (netRef.current?.role === 'host' && hostOfflineRef.current) return;
    if (netRef.current?.role === 'host') hostRef.current?.broadcast(next);
    setState(next);
  }, []);

  const hostStatus = useCallback((status: 'connected' | 'reconnecting') => {
    const offline = status === 'reconnecting';
    hostOfflineRef.current = offline;
    setReconnecting(offline);
  }, []);
  const connectionChange = useCallback((team: number, name: string, connected: boolean) => {
    setDisconnectedManagers(current => {
      const next = { ...current };
      if (connected) delete next[team];
      else next[team] = name;
      return next;
    });
  }, []);

  const start = (opts: GameOptions) => setState(createGame(opts));

  const leaveHostedLobby = () => {
    hostRef.current?.close();
    hostRef.current = null;
    clearRoomSession();
    roomSaveQueue.current.clear();
    gameSaveQueue.current.clear();
    setNet(null);
    setLobby(null);
    setPendingOpts(null);
    setState(null);
    setRoomMsg('');
    window.history.replaceState(null, '', window.location.pathname);
  };

  const performRestart = () => {
    setRestartConfirm(false);
    hostOfflineRef.current = false;
    setReconnecting(false);
    setDisconnectedManagers({});
    setActionStatus(null);
    gameSaveQueue.current.clear(); roomSaveQueue.current.clear();
    clearRoomSession();
    if (net?.role === 'guest') {
      guestRef.current?.leave();
      guestRef.current = null;
      setNet(null);
      setState(null);
      setLobby(null);
      setRoomMsg('');
      window.history.replaceState(null, '', window.location.pathname);
      return;
    }
    clearGame();
    hostRef.current?.close();
    hostRef.current = null;
    setNet(null);
    setLobby(null);
    setPendingOpts(null);
    setState(null);
  };
  const restart = () => {
    if (net?.role === 'guest') performRestart();
    else setRestartConfirm(true);
  };

  // Lobby claims can arrive just before Start, so retain the latest host-authoritative changes synchronously.
  const changeLobbyFranchise = (seat: number, preset: number | null) => {
    const selected = preset === null ? null : TEAM_PRESETS[preset];
    if (preset !== null && !selected) return;
    if (preset === null) { const next = { ...franchiseOverridesRef.current }; delete next[seat]; franchiseOverridesRef.current = next; }
    else franchiseOverridesRef.current = { ...franchiseOverridesRef.current, [seat]: preset };
    setPendingOpts((previous) => previous ? { ...previous, teams: previous.teams.map((team, i) => i === seat ? { ...team, ...(selected ?? { name: '', city: '', venue: '', pitch: 'Balanced', color: '#718096' }), owner: '' } : team) } : previous);
  };

  /** Reopen the host's last room with the same code and the same game state. */
  const resumeHost = async (session: RoomSession) => {
    setBusy(true);
    setRoomMsg('');
    try {
      franchiseOverridesRef.current = {};
      const opts = session.opts;
      const restored = session.state ? resumeRoomAfterOutage(session.state) : null;
      const { createHost } = await import('./lib/room');
      const room = await createHost(
        opts.teams.map((t, i) => ({ name: t.name || `Team ${i + 1}`, color: t.color, preset: TEAM_PRESETS.findIndex((preset) => preset.city === t.city) })),
        {
          hostTeam: session.team,
          requireApproval: true,
          clearTeamOnLeave: true,
          hostName: session.name || 'Host',
          onLobby: setLobby,
          onReaction: setRoomReaction,
          onState: setState,
          onError: (m) => setRoomMsg(m),
          onStatus: hostStatus,
          onConnectionChange: connectionChange,
          onFranchiseChange: changeLobbyFranchise,
          settings: toRoomSettings(opts),
        },
        { code: session.code, inviteToken: session.inviteToken, state: restored, seats: session.seats },
      );
      hostRef.current = room;
      setHostInviteToken(room.inviteToken);
      seatsRef.current = session.seats;
      setPendingOpts(session.state ? null : opts);
      if (!session.state) {
        configureLobbyBots(opts, session.team);
        if (session.lobbyFill && ['all', 'some', 'none'].includes(session.lobbyFill)) setFill(session.lobbyFill);
        if (session.lobbyBots) setSeatBots(session.lobbyBots);
      }
      setHostTeam(session.team);
      if (restored) setState(restored);
      setNet({ role: 'host', me: session.team, name: session.name || 'Host', code: room.code });
      setRoomMsg(`Room ${room.code} is open again. Friends can rejoin with the code.`);
    } catch {
      clearRoomSession();
      setRoomMsg('Could not reopen the last room. Start a new one.');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    const code = hashCode();
    if (code) return;
    const session = loadRoomSession();
    if (!session) return;
    void resumeHost(session);
    // Run once on load only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Remember the room so a reload does not end the game night.
  useEffect(() => {
    if (net?.role !== 'host') { roomSaveQueue.current.clear(); previousRoomSave.current = null; return; }
    const opts: GameOptions | null =
      pendingOpts ??
      (state
        ? {
            teams: state.teams,
            purse: state.purse,
            maxSquad: state.maxSquad,
            mode: state.mode,
            showRatings: state.showRatings,
            pool: state.pool,
            bidTimer: state.bidTimer,
            duelSeconds: state.duelSeconds,
            tournamentFormat: state.tournamentFormat,
            botLevel: state.botLevel,
          }
        : null);
    if (!opts) { roomSaveQueue.current.clear(); previousRoomSave.current = null; return; }
    const session: RoomSession = {
      code: net.code,
      inviteToken: hostInviteToken,
      team: net.me,
      name: net.name,
      opts,
      state: pendingOpts ? null : state,
      // Active controllers remain reserved even if a guest is temporarily offline.
      seats: state?.controllers ? state.teams.flatMap((team, id) => state.controllers?.[id] === 'guest' && team.owner ? [{ team: id, name: team.owner }] : []) : lobby ? lobby.teams.filter((team) => team.player && team.id !== net.me).map((team) => ({ team: team.id, name: team.player as string })) : seatsRef.current,
      lobbyFill: fill,
      lobbyBots: seatBots,
    };
    roomSaveQueue.current.submit(session, routinePlaybackTick(previousRoomSave.current, state));
    previousRoomSave.current = state;
  }, [state, net, pendingOpts, lobby, fill, seatBots, hostInviteToken]);

  useEffect(() => {
    if (net?.role !== 'host' || !lobby) return;
    seatsRef.current = lobby.teams
      .filter((t) => t.player && t.id !== net.me)
      .map((t) => ({ team: t.id, name: t.player as string }));
  }, [lobby, net]);

  // Carry the setup's bot choices into the online lobby; claimed friends always override them.
  const configureLobbyBots = (opts: GameOptions, team: number) => {
    const open = opts.teams.map((item, id) => ({ id, bot: item.bot })).filter((item) => item.id !== team);
    setSeatBots(Object.fromEntries(open.map((item) => [item.id, item.bot])));
    setFill(open.every((item) => item.bot) ? 'all' : open.every((item) => !item.bot) ? 'none' : 'some');
  };

  const hostGame = async (opts: GameOptions, team: number) => {
    franchiseOverridesRef.current = {};
    setBusy(true);
    setRoomMsg('');
    try {
      const hostName = opts.teams[team]?.owner || savedName() || 'Host';
      const lobbyOpts: GameOptions = { ...opts, teams: opts.teams.map((t, i) => i === team ? { ...t, owner: '' } : { ...t, name: '', city: '', venue: '', pitch: 'Balanced', color: '#718096', owner: '' }) };
      const { createHost } = await import('./lib/room');
      const room = await createHost(
        lobbyOpts.teams.map((t, i) => i === team ? ({ name: t.name, color: t.color, preset: TEAM_PRESETS.findIndex((preset) => preset.city === t.city) }) : ({ name: '', color: '#718096' })),
        {
          hostTeam: team,
          requireApproval: true,
          clearTeamOnLeave: true,
          hostName,
          onLobby: setLobby,
          onReaction: setRoomReaction,
          onState: setState,
          onError: (m) => setRoomMsg(m),
          onStatus: hostStatus,
          onConnectionChange: connectionChange,
          onFranchiseChange: changeLobbyFranchise,
          settings: toRoomSettings(lobbyOpts),
        },
      );
      hostRef.current = room;
      setPendingOpts(lobbyOpts);
      const hostPreset = TEAM_PRESETS.findIndex((preset) => preset.city === opts.teams[team]?.city);
      if (hostPreset >= 0) franchiseOverridesRef.current = { [team]: hostPreset };
      setReturnSetupOpts(opts);
      setReturnSetupTeam(Math.max(0, TEAM_PRESETS.findIndex((preset) => preset.city === opts.teams[team]?.city)));
      configureLobbyBots(lobbyOpts, team);
      setHostTeam(team);
      setNet({ role: 'host', me: team, name: hostName, code: room.code });
      setHostInviteToken(room.inviteToken);
      return true;
    } catch {
      setRoomMsg((message) => message || 'Could not load or open the online room. Check your connection and try again.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  /** Host aap offline ho jaye to room band nahi hota: sabse pehla active seat
      wahi code claim karke host ban jaata hai. Sirf lobby mein — auction ke beech
      guests ke paas poora state nahi hota, wahan room host ka intezaar karta hai. */
  const takeOverRoom = async () => {
    const snap = lobby;
    if (takeoverBusyRef.current || !snap || !net || net.role !== 'guest' || state) return;
    if (snap.me === null || snap.me < 0) return;
    const settings = snap.settings ?? (returnSetupOpts ? toRoomSettings(returnSetupOpts) : null);
    if (!settings) {
      setRoomMsg('This host never shared the room rules, so they cannot be replaced. Ask everyone to start a new room.');
      return;
    }
    takeoverBusyRef.current = true;
    setTakeoverState('claiming');
    setRoomMsg('');
    const seat = snap.me;
    const teamName = (presetIndex: number | undefined, fallback: string) => {
      const preset = Number.isInteger(presetIndex) ? TEAM_PRESETS[presetIndex as number] : undefined;
      return { preset, name: preset?.name ?? fallback };
    };
    const teams: Team[] = snap.teams.map((team, index) => {
      const { preset } = teamName(team.preset, '');
      return {
        name: preset?.name ?? '',
        owner: index === seat ? (net.name || 'Host') : '',
        city: preset?.city ?? '',
        venue: preset?.venue ?? '',
        pitch: preset?.pitch ?? 'Balanced',
        color: team.color || preset?.color || '#718096',
        bot: false,
      };
    });
    const takeOverOpts: GameOptions = {
      ...(returnSetupOpts ?? {}),
      ...toRoomSettings({ ...(returnSetupOpts ?? {}), ...settings } as GameOptions),
      teams,
    } as GameOptions;
    const seed = takeoverSeat(snap, net.code, seat, net.name || 'Host');
    try {
      const { createHost } = await import('./lib/room');
      guestRef.current?.leave();
      guestRef.current = null;
      const room = await createHost(seed.teams, {
        hostTeam: seat,
        hostName: seed.hostName,
        requireApproval: false,
        clearTeamOnLeave: true,
        onLobby: setLobby,
        onReaction: setRoomReaction,
        onState: setState,
        onError: (message) => setRoomMsg(message),
        onStatus: hostStatus,
        onConnectionChange: connectionChange,
        onFranchiseChange: changeLobbyFranchise,
        settings,
        strictCode: true,
      }, { code: seed.code, seats: seed.seats });
      hostRef.current = room;
      setHostInviteToken(room.inviteToken);
      setPendingOpts(takeOverOpts);
      configureLobbyBots(takeOverOpts, seat);
      setHostTeam(seat);
      setNet({ role: 'host', me: seat, name: seed.hostName, code: room.code });
      setHostLost(false);
      setTakeoverState('idle');
      setRoomMsg('You are the host now. The room code stayed the same.');
    } catch {
      setTakeoverState('failed');
      setRoomMsg(takeoverNote('failed'));
    } finally {
      takeoverBusyRef.current = false;
    }
  };

  const joinGame = async (code: string, name: string, inviteToken = '') => {
    if (busy) return;
    const clean = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
    if (!/^(?:\d{8}|\d{6}|[A-Z0-9]{4})$/.test(clean)) {
      setRoomMsg('Enter the 4-character room code.');
      return;
    }
    guestRef.current?.leave();
    guestRef.current = null;
    setBusy(true);
    setRoomMsg('');
    try {
      const { joinRoom } = await import('./lib/room');
      const room = joinRoom(clean, name, {
        onReaction: setRoomReaction,
        onLobby: (l) => {
          approvalPendingRef.current = Boolean(l.awaitingApproval);
          setLobby(l);
          const wanted = pendingTeamPickRef.current;
          if (wanted && l.me !== null && (wanted.kind === 'seat' ? l.me === wanted.id : l.teams[l.me]?.preset === wanted.id)) {
            pendingTeamPickRef.current = null; setChanging(false); setRoomMsg('');
          }
          setNet({ role: 'guest', me: l.me ?? -1, name, code: clean });
          setHostLost(false);
          setTakeoverState('idle');
          setBusy(false);
        },
        onState: (s) => {
          approvalPendingRef.current = false;
          setState(s);
          setLobby(null);
          setBusy(false);
        },
        onError: (m) => {
          setRoomMsg(m);
          setBusy(false);
        },
        onDeny: (m, l) => {
          pendingTeamPickRef.current = null;
          setRoomMsg(m);
          if (l) setLobby(l);
        },
        onStatus: (status) => setReconnecting(status === 'reconnecting'),
        onActionStatus: (status, message) => setActionStatus({ status, message }),
        onHostLost: () => { setHostLost(true); setTakeoverState('waiting'); },
        onClose: () => {
          setBusy(false);
          setReconnecting(false);
          setRoomMsg('Connection lost. Rejoin the room with the same name and code.');
          setNet(null);
          setLobby(null);
          guestRef.current = null;
          setState(null);
        },
      }, undefined, inviteToken);
      guestRef.current = room;
    } catch {
      setBusy(false);
      setRoomMsg('Could not load online multiplayer. Check your connection and try again.');
    }
  };

  useEffect(() => {
    if (!actionStatus || actionStatus.status !== 'confirmed') return;
    const timer = window.setTimeout(() => setActionStatus(null), 2500);
    return () => window.clearTimeout(timer);
  }, [actionStatus]);

  useEffect(() => { setActionStatus(null); }, [state?.phase, state?.lotIndex]);

  const cancelHost = () => {
    hostOfflineRef.current = false;
    setReconnecting(false);
    setDisconnectedManagers({});
    setActionStatus(null);
    gameSaveQueue.current.clear(); roomSaveQueue.current.clear();
    clearRoomSession();
    hostRef.current?.close();
    hostRef.current = null;
    setNet(null);
    setLobby(null);
    setPendingOpts(null);
    setRoomMsg('');
  };

  const pickTeam = (team: number) => {
    pendingTeamPickRef.current = { kind: 'seat', id: team };
    guestRef.current?.pick(team);
  };
  const openTeamPicker = (seat: number) => { setConfirmCloseRoom(false); setGuide(false); setTeamPickerSeat(seat); };
  const openRoomClose = () => { setTeamPickerSeat(null); setGuide(false); setConfirmCloseRoom(true); };

  const pickFranchise = (preset: number | null) => {
    if (net?.role === 'host' && teamPickerSeat !== null) hostRef.current?.pickFranchise(teamPickerSeat, preset);
    else if (net?.role === 'guest') guestRef.current?.pickFranchise(preset);
    setTeamPickerSeat(null);
    setChanging(false);
  };

  const seatBot = (team: number) => seatBots[team] !== false;



  /** START dabate hi pehle reveal page: kaun-kaun hai, kaun bot banega — phir khud start. */
  const requestLaunch = () => {
    if (starting || teamDrawBusy || !pendingOpts || !hostRef.current) return;
    // Franchises decide now, so the reveal can show them and the start keeps them.
    const selected = pendingOpts.teams.map((team, slot) => {
      const stored = franchiseOverridesRef.current[slot];
      return typeof stored === 'number' ? stored : TEAM_PRESETS.findIndex((preset) => preset.city === team.city);
    });
    const used = new Set(selected.filter((preset) => preset >= 0));
    setLaunchPresets(assignPresets(selected, TEAM_PRESETS.map((_, id) => id).filter((id) => !used.has(id))));
    setLaunchRevealed(0);
    setLaunchCount(5);
    setLaunchFrozen(null);
    setLaunchReveal(true);
  };

  const startHosted = async (presetPlan?: number[] | null) => {
    if (starting) return;
    if (!pendingOpts || !hostRef.current || hostOfflineRef.current || teamDrawBusy || (lobby?.pending ?? 0) > 0 || !allPlayersPickedTeam) return;
    setStarting(true);
    const room = hostRef.current;
    const claimed = new Map(room.seats().map((s) => [s.team, s.name]));
    const name = net?.name || savedName() || 'Host';
    const controllers: ('host' | 'guest' | 'bot')[] = pendingOpts.teams.map((_, i) => {
      if (claimed.has(i)) return 'guest';
      if (i === hostTeam || fill === 'none') return 'host';
      if (fill === 'some') return seatBot(i) ? 'bot' : 'host';
      return 'bot';
    });
    const selected = pendingOpts.teams.map((team, slot) => {
      const stored = franchiseOverridesRef.current[slot];
      if (typeof stored === 'number') return stored;
      return TEAM_PRESETS.findIndex((preset) => preset.city === team.city);
    });
    const used = new Set(selected.filter((preset) => preset >= 0));
    const pool = TEAM_PRESETS.map((_, id) => id).filter((id) => !used.has(id));
    const planned = presetPlan && presetPlan.length === pendingOpts.teams.length ? presetPlan : null;
    const finalPresets = planned ? [...planned] : [...selected];
    const assignments: { slot: number; preset: number }[] = [];
    if (planned) {
      // The reveal already showed these teams, so the draw just plays them out.
      for (let slot = 0; slot < finalPresets.length; slot++) {
        if (selected[slot] < 0 && finalPresets[slot] >= 0) assignments.push({ slot, preset: finalPresets[slot] });
      }
    } else {
      for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
      let poolCursor = 0;
      for (let slot = 0; slot < pendingOpts.teams.length; slot++) {
        if (finalPresets[slot] >= 0) continue;
        const preset = pool[poolCursor++];
        finalPresets[slot] = preset;
        assignments.push({ slot, preset });
      }
    }
    if (assignments.length) {
      setTeamDrawBusy(true);
      if (!room.drawTeams(assignments, pool, Date.now())) {
        setTeamDrawBusy(false);
        setStarting(false);
        setRoomMsg('A team choice changed at the same time. Check the latest slots and tap Start Auction again.');
        return;
      }
      // Franchises reveal par hi dikh chuke hain — lambi draw animation ka wait mat karo.
      if (!planned && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        await new Promise((resolve) => window.setTimeout(resolve, assignments.length * 300 + 450));
      }
      if (hostRef.current !== room) { setTeamDrawBusy(false); setStarting(false); return; }
    }
    const teams = pendingOpts.teams.map((_, i) => ({
      ...TEAM_PRESETS[finalPresets[i]],
      bot: controllers[i] === 'bot',
      owner: i === hostTeam ? name : claimed.get(i) ?? (controllers[i] === 'host' ? name : ''),
    }));
    const s = { ...createGame({ ...pendingOpts, teams }), controllers };
    setState(s);
    room.broadcast(s);
    setPendingOpts(null);
    setLobby(null);
    setTeamDrawBusy(false);
    setStarting(false);
  };

  const inviteLink =
    net?.role === 'host' && net.code ? `${window.location.origin}${window.location.pathname}#room=${net.code}&invite=${hostInviteToken}` : '';
  const roomQrLink = net?.role === 'host' && net.code ? `${window.location.origin}${window.location.pathname}#room=${net.code}` : '';
  const roomQrImage = roomQrLink ? `https://api.qrserver.com/v1/create-qr-code/?format=svg&size=144x144&margin=1&data=${encodeURIComponent(roomQrLink)}` : '';

  const copyInvite = async () => {
    const text = inviteMessage(inviteLink, net?.code ?? '');
    const result = await copyText(text);
    setCopyState(result);
    if (result === 'manual') setRoomMsg('Clipboard is blocked here — select the invite link below and copy it.');
    else setRoomMsg('');
    setTimeout(() => setCopyState('idle'), result === 'manual' ? 8000 : 1800);
  };

  const copyRoomCode = async () => {
    if (!net?.code) return;
    const result = await copyText(net.code);
    setCodeCopyState(result);
    window.setTimeout(() => setCodeCopyState('idle'), result === 'manual' ? 8000 : 1800);
  };

  const shareInvite = async () => {
    const shareData = { title: 'Join my IPL Auction Arena room', text: `Join my IPL auction with code ${net?.code ?? ''}`, url: inviteLink };
    try {
      if (navigator.share) await navigator.share(shareData);
      else await copyInvite();
    } catch { /* User cancelled the share sheet. */ }
  };

  const confirmLineup = (teamId: number, lineup: Lineup, editOnly = false) => {
    if (!state) return;
    const lineups = [...state.lineups];
    lineups[teamId] = lineup;
    const next = net
      ? { ...state, lineups }
      : { ...state, lineups, selecting: editOnly ? state.selecting : Math.min(state.teams.length, state.selecting + 1) };
    update(next);
  };

  /**
   * A bot team does not need a human to pick its XI. In a solo game the picker
   * moves straight past every bot, so only a human team waits.
   */
  useEffect(() => {
    if (!state || net || state.phase !== 'squads') return;
    const teamId = state.selecting;
    if (teamId >= state.teams.length) return;
    if (!state.teams[teamId].bot || state.lineups[teamId]) return;
    const lineups = [...state.lineups];
    lineups[teamId] = bestLineupForState(state, teamId);
    update({ ...state, lineups, selecting: Math.min(state.teams.length, teamId + 1) });
  }, [state, net, update]);

  /** A fresh auction with the same teams, owners and bots. */
  const rematch = () => {
    if (!state) return;
    const controllers = state.controllers ? [...state.controllers] : null;
    const teams = state.teams.map((t, i) => ({
      ...t,
      bot: controllers ? controllers[i] === 'bot' : t.bot,
    }));
    const next = createGame({
      teams,
      purse: state.purse,
      maxSquad: state.maxSquad,
      mode: state.mode,
      showRatings: state.showRatings,
      pool: state.pool,
      bidTimer: state.bidTimer,
      duelSeconds: state.duelSeconds,
      rouletteStyle: state.rouletteStyle,
      tournamentFormat: state.tournamentFormat,
      botLevel: state.botLevel,
    });
    update(controllers ? { ...next, controllers } : next);
  };

  const startSeason = (seed: string) => {
    if (!state) return;
    const teams = state.teams.map((team, i) => {
      const lineup = state.lineups[i] ?? bestLineupForState(state, i);
      return {
        id: i,
        name: team.name,
        xi: lineup.xi,
        impact: lineup.impact,
        city: team.city,
        venue: team.venue,
        pitch: team.pitch,
      };
    });
    const season = { ...createSeason(teams, seed, state.tournamentFormat, (state.mode === 'duel' || state.tournamentFormat === 'final-only') && teams.length === 2, state.matchOvers ?? 20), rivalries: state.rivalries ?? [] };
    update({ ...state, phase: 'season', season, seed, playedCount: 0, matchPlayback: { ...readMatchPreferences(), matchId: '', step: 0, auto: true, unit: 'delivery' } });
  };

  const beginFinalPrep = () => {
    if (!state?.season || net?.role === 'guest') return;
    const season = startFinalPrep(state.season);
    if (season !== state.season) update({ ...state, season });
  };

  // Only the host may end the preparation break and simulate the already-scheduled final.
  const startFinalNow = () => {
    if (!state?.season || net?.role === 'guest') return;
    const fixture = nextFixture(state.season);
    if (!fixture || fixture.stage !== 'final') return;
    const season = { ...state.season, finalPrep: { fixtureId: fixture.id, deadlineMs: Date.now() } };
    const match = simulateMatch(season.teams, fixture, season.seed, season.matchOvers ?? 20);
    const completed = recordMatch(season, match);
    update({ ...state, season: completed, playedCount: completed.matches.length, matchPlayback: { ...state.matchPlayback, matchId: match.id, step: 0, view: state.matchPlayback?.view ?? 'watch', auto: state.matchPlayback?.auto ?? true, unit: 'delivery' } });
  };

  const changeFinalOrder = (teamId: number, order: string[]) => {
    if (!state) return;
    const owned = !net ? !state.teams[teamId]?.bot : net.role === 'guest' ? net.me === teamId : (state.controllers?.[teamId] ?? (teamId === net.me ? 'host' : 'bot')) === 'host';
    if (!owned) return;
    const next = applyFinalOrder(state, teamId, order);
    if (next !== state) update(next);
  };

  const changeFinalImpact = (teamId: number, impact: string) => {
    if (!state) return;
    const owned = !net ? !state.teams[teamId]?.bot : net.role === 'guest' ? net.me === teamId : (state.controllers?.[teamId] ?? (teamId === net.me ? 'host' : 'bot')) === 'host';
    if (!owned) return;
    const next = applyFinalImpact(state, teamId, impact);
    if (next !== state) update(next);
  };

  const changePlayback = (playback: MatchPlayback) => {
    if (!state || net?.role === 'guest' || state.phase !== 'season') return;
    update({ ...state, matchPlayback: playback });
  };

  /** Play the next fixture without any input from the phone. */
  const advanceMatch = () => {
    if (!state?.season) return;
    const fixture = nextFixture(state.season);
    if (!fixture || !finalCanStart(state.season)) return;
    const match = simulateMatch(state.season.teams, fixture, state.season.seed, state.season.matchOvers ?? 20);
    const season = recordMatch(state.season, match);
    update({ ...state, season, playedCount: season.matches.length, matchPlayback: { ...state.matchPlayback, matchId: match.id, step: 0, view: state.matchPlayback?.view ?? 'watch', auto: state.matchPlayback?.auto ?? true, unit: 'delivery' } });
  };

  /** A live match ends and its result joins the season. */
  const liveResult = (match: Match) => {
    if (!state?.season) return;
    const season = recordMatch(state.season, match);
    update({ ...state, season, playedCount: season.matches.length });
  };

  /** The results need a full season, so any match left is played here. */
  const finishSeason = () => {
    if (!state?.season) return;
    let season = state.season;
    let guard = 0;
    let fixture = nextFixture(season);
    while (fixture && guard < 200) {
      if (!finalCanStart(season)) break;
      guard += 1;
      season = recordMatch(season, simulateMatch(season.teams, fixture, season.seed, season.matchOvers ?? 20));
      fixture = nextFixture(season);
    }
    update({ ...state, season, playedCount: season.matches.length, phase: fixture ? 'season' : 'results' });
  };

  useEffect(() => {
    if (!roomMsg.includes('open again')) return;
    const timer = window.setTimeout(() => setRoomMsg(''), 4000);
    return () => window.clearTimeout(timer);
  }, [roomMsg]);

  useEffect(() => {
    if (!lobby?.draw) return;
    setDrawNow(Date.now());
    const timer = window.setInterval(() => setDrawNow(Date.now()), 60);
    return () => window.clearInterval(timer);
  }, [lobby?.draw?.startedAt]);

  useEffect(() => {
    if (net?.role === 'guest' && lobby && !lobby.awaitingApproval && lobby.me === null && teamPickerSeat === null && lobby.teams.some((team) => !team.player)) openTeamPicker(-1);
  }, [net?.role, lobby?.me, lobby?.awaitingApproval, lobby?.teams, teamPickerSeat]);

  useEffect(() => {
    if (net?.role !== 'host' || !lobby) { previousJoinedRef.current = null; return; }
    const joined = new Map(lobby.teams.filter((seat) => seat.player && !seat.host).map((seat) => [seat.id, seat.player!]));
    if (previousJoinedRef.current) {
      const arrived = [...joined.entries()].filter(([id, name]) => previousJoinedRef.current?.get(id) !== name).map(([id]) => id);
      if (arrived.length) {
        playTick();
        setFlashSeats(arrived);
        const timer = window.setTimeout(() => setFlashSeats([]), 700);
        previousJoinedRef.current = joined;
        return () => window.clearTimeout(timer);
      }
    }
    previousJoinedRef.current = joined;
  }, [net?.role, lobby?.teams]);

  useEffect(() => {
    if (lobby?.me !== null && lobby?.me !== undefined) {
      setChanging(false);
      setRoomMsg('');
    }
  }, [lobby?.me]);

  const hostSeats: LobbyTeam[] = lobby?.teams ??
    (pendingOpts
      ? pendingOpts.teams.map((t, id) => ({ id, name: t.name, color: t.color, player: null as string | null, ready: false }))
      : []);
  const openSeats = hostSeats.filter((t) => !t.player && t.id !== hostTeam);
  const botSeats = openSeats.filter((t) => (fill === 'none' ? false : fill === 'all' ? true : seatBot(t.id)));
  const myTeam = net ? state?.teams[net.me] ?? pendingOpts?.teams[net.me] : undefined;
  // In a solo game the host plays the team that is not a bot.
  const waitingApproval = Boolean(net?.role === 'guest' && lobby?.awaitingApproval);
  const actionBusy = Boolean(net && (reconnecting || waitingApproval || (net.role === 'guest' && actionStatus?.status === 'sending')));
  const syncMessage = waitingApproval ? 'Waiting for host approval…' : reconnecting ? 'Reconnecting to the room…' : actionBusy ? actionStatus?.message ?? 'Sending to host…' : '';
  const myTeamId = net ? net.me : Math.max(0, state?.teams.findIndex((t) => !t.bot) ?? 0);
  useEffect(() => {
    if (state?.phase !== 'results') return;
    const entry = careerEntry(state, myTeamId);
    if (entry) recordCareer(entry);
    const campaign = campaignRecord(state, myTeamId);
    if (campaign) account.record(campaign);
  }, [state, myTeamId]);
  const headerName = net?.name || state?.teams.find((t) => !t.bot)?.owner || myName;
  const auctionHeader = state?.phase === 'auction';
  const auctionTeam = auctionHeader ? state.teams[myTeamId] : undefined;
  const auctionModeLabel = state ? ({ open: 'LIVE AUCTION', sealed: 'SEALED AUCTION', duel: 'FACE OFF', draft: 'KEEP OR GIVE', roulette: 'ROULETTE' } as const)[state.mode] : '';
  const auctionProgress = state?.mode === 'duel' ? `ROUND ${Math.floor(state.lotIndex / state.teams.length) + 1}/12`
    : state?.mode === 'draft' ? `PAIR ${Math.floor(state.lotIndex / 2) + 1}/12`
    : state?.mode === 'roulette' ? `ROUND ${Math.min(15, (state.squads[state.rouletteTurn ?? 0]?.length ?? 0) + 1)}/15`
    : state ? `LOT ${state.lotIndex + 1}/${state.lots.length}` : '';
  const openClockPaused = state?.roomPausedAt !== undefined || state?.openClock?.deadlineMs === null;
  const waitingCount = lobby ? lobby.teams.filter((t) => t.player).length : 0;
  const pendingPlayers = lobby?.pending ?? 0;
  const allPlayersReady = hostSeats.filter((team) => team.player && team.id !== hostTeam).every((team) => team.ready);
  const allPlayersPickedTeam = hostSeats.filter((team) => team.player && team.id !== hostTeam).every((team) => Number.isInteger(team.preset) && (team.preset ?? -1) >= 0);
  const myLobbyTeam = lobby?.me !== null && lobby?.me !== undefined ? lobby.teams[lobby.me] : null;
  const poolPlayers = pendingOpts ? playersForPool(pendingOpts.pool) : [];
  const poolTeamLimit = pendingOpts?.mode === 'roulette' ? TEAM_PRESETS.length : Math.min(Math.floor(poolPlayers.length / MIN_SQUAD), Math.floor(poolPlayers.filter((player) => player.country === 'India').length / (11 - MAX_OVERSEAS_XI)));
  const modeTeamLimit = pendingOpts?.mode === 'duel' ? 3 : pendingOpts?.mode === 'draft' ? 2 : pendingOpts?.mode === 'roulette' ? TEAM_PRESETS.length : pendingOpts?.pool === 'goated' ? 5 : TEAM_PRESETS.length;
  const finalOnly = pendingOpts?.tournamentFormat === 'final-only';
  const roomTeamMax = finalOnly ? 2 : Math.min(TEAM_PRESETS.length, modeTeamLimit, poolTeamLimit || modeTeamLimit);
  const modeName = pendingOpts ? ({ open: 'Open Bid', sealed: 'Blind Bid', duel: 'Face Off', draft: 'Keep or Give', roulette: 'Roulette' } as const)[pendingOpts.mode] : '';
  const modeLogo = pendingOpts ? MODE_POSTER[pendingOpts.mode] : '';
  const hostView = net?.role === 'host';
  const sharedSettings: RoomSettings | null = hostView
    ? (pendingOpts ? toRoomSettings(pendingOpts) : null)
    : (lobby?.settings ?? null);
  const settingsMode = sharedSettings?.mode ?? null;
  const settingsTeams = lobby?.teams.length ?? pendingOpts?.teams.length ?? 0;
  const changeRoomSetting = (key: RoomSettingKey, value: RoomSettingValue) => {
    if (!hostView) return;
    const patch = { [key]: value } as Partial<RoomSettings>;
    setPendingOpts((previous) => (previous ? applyRoomSettings(previous, patch) : previous));
    hostRef.current?.updateSettings(patch);
  };
  const roomTeamMin = finalOnly ? 2 : pendingOpts?.tournamentFormat === 'playoffs' ? 4 : Math.max(2, hostTeam + 1);
  // Seat copy that works for both the host lobby and the guest lobby.
  const lobbySeatCount = pendingOpts?.teams.length ?? lobby?.teams.length ?? 0;
  const lobbySeatMax = roomTeamMax;
  // Lobby seat arithmetic: pills, overview and the start CTA all read the same numbers.
  const hostBotIds = net?.role === 'host' ? botSeats.map((seat) => seat.id) : [];
  const botReservedSeats = new Set(hostBotIds);
  const seatCounts = lobbyCounts({
    capacity: lobbySeatCount,
    maxSeats: lobbySeatMax,
    hostSeatId: hostTeam,
    hostHasPlayer: Boolean(hostSeats[hostTeam]?.player),
    joinedIds: hostSeats.filter((seat) => Boolean(seat.player)).map((seat) => seat.id),
    botIds: hostBotIds,
    readyIds: hostSeats.filter((seat) => Boolean(seat.player) && seat.ready).map((seat) => seat.id),
  });
  const launchSeats = buildLaunchSeats({
    teams: pendingOpts?.teams ?? [],
    lobbyTeams: lobby?.teams ?? null,
    hostSeat: hostTeam,
    hostName: net?.name || 'Host',
    fill,
    botSeat: seatBot,
    planned: (seat) => {
      const preset = launchPresets?.[seat];
      return typeof preset === 'number' && preset >= 0 ? TEAM_PRESETS[preset] : undefined;
    },
  });
  launchSeatsRef.current = launchSeats;
  const stageSeats = launchFrozen ?? launchSeats;
  const launchOrder = [...launchSeats.filter((seat) => !seat.bot).map((seat) => seat.id), ...launchSeats.filter((seat) => seat.bot).map((seat) => seat.id)];
  const launchRevealedIds = launchFrozen
    ? new Set(launchFrozen.map((seat) => seat.id))
    : new Set(launchOrder.slice(0, launchRevealed));
  const launchDone = launchOrder.length > 0 && launchRevealed >= launchOrder.length;
  const auctionReady = Boolean(pendingOpts) && !starting && !pendingPlayers && !reconnecting && !teamDrawBusy && allPlayersPickedTeam;
  const changeHostTeamCount = (delta: number) => {
    if (!pendingOpts || !hostRef.current) return;
    const nextCount = pendingOpts.teams.length + delta;
    if (nextCount < roomTeamMin || nextCount > roomTeamMax || nextCount > TEAM_PRESETS.length || (finalOnly && nextCount !== 2)) return;
    if (delta < 0 && hostSeats.some((seat) => seat.player && seat.id >= nextCount)) return;
    if (delta < 0) { const retained = { ...franchiseOverridesRef.current }; Object.keys(retained).forEach((key) => { if (Number(key) >= nextCount) delete retained[Number(key)]; }); franchiseOverridesRef.current = retained; }
    const nextTeams = pendingOpts.teams.slice(0, nextCount);
    while (nextTeams.length < nextCount) {
      const preset = TEAM_PRESETS[nextTeams.length];
      if (!preset) return;
      nextTeams.push({ ...preset, name: '', city: '', venue: '', pitch: 'Balanced', color: '#718096', owner: '', bot: fill !== 'none' });
    }
    const resized = hostRef.current.resizeTeams(nextTeams.map((team, index) => ({ name: team.name, color: team.color, ...(typeof franchiseOverridesRef.current[index] === 'number' ? { preset: franchiseOverridesRef.current[index]! } : {}) })));
    if (!resized) return;
    setPendingOpts({ ...pendingOpts, teams: nextTeams });
    setSeatBots(Object.fromEntries(nextTeams.map((_, index) => [index, index < pendingOpts.teams.length ? seatBot(index) : fill !== 'none'])));
  };

  return (
    <div className={`app ${state?.phase === 'auction' ? 'app-auction' : !state && !net ? 'app-setup' : ''}`}>
      <div className="rotate-landscape-overlay" role="img" aria-label="Rotate your phone to landscape" aria-hidden="true">
        <svg viewBox="0 0 96 96"><path className="rotate-phone-arrow" d="M25 29a31 31 0 0 1 47 2M71 20l2 12-12-1M71 67a31 31 0 0 1-47-2M25 76l-2-12 12 1"/><rect className="rotate-phone-body" x="37" y="25" width="22" height="46" rx="4"/><path className="rotate-phone-detail" d="M45 31h6m-3 33h.1"/></svg>
      </div>
      <header className={`brand ${auctionHeader ? 'brand-auction' : ''} ${net?.role === 'host' && !state ? 'brand-host-lobby' : ''}`}>
        {net?.role === 'host' && !state && <button className="btn small ghost host-header-back" type="button" onClick={openRoomClose} aria-label="Close room" title="Close room">←</button>}
        {net?.role === 'host' && !state && myTeam && <div className="host-header-team" style={{ ['--team' as string]: myTeam.color }}>{myTeam.name ? <><Crest name={myTeam.name} color={myTeam.color} size={26}/><b>{myTeam.name.split(/\s+/).map((part) => part[0]).join('').slice(0,3).toUpperCase()}</b></> : <b>No team</b>}</div>}
        {net?.role === 'guest' && !state && lobby && <div className="host-header-team" style={{ ['--team' as string]: myLobbyTeam?.color ?? '#718096' }}>{myLobbyTeam?.preset !== undefined ? <><Crest name={myLobbyTeam.name} color={myLobbyTeam.color} size={26}/><b>{myLobbyTeam.name.split(/\s+/).map((part) => part[0]).join('').slice(0,3).toUpperCase()}</b></> : <b>No team</b>}</div>}
        <div className="grow">
          <span className="game-brand app-game-brand brand-mark" aria-label="GURU IPL Auction Arena"><img src="/images/guru-gold-logo.png" alt="GURU" /><b>IPL AUCTION ARENA</b></span>
          <div className="sub">
            {net ? `Room ${net.code} · ${net.role === 'host' ? 'AUCTION ROOM • 2026' : reconnecting ? 'RECONNECTING…' : 'PLAYER • 2026'}` : 'AUCTION ROOM • 2026'}
          </div>
        </div>
        {auctionHeader && <div className="auction-header-status"><i aria-hidden="true"/><b>{auctionModeLabel}</b><span>{auctionProgress}</span></div>}
        {auctionTeam && <span className="auction-header-team" style={{ '--team-color': auctionTeam.color } as React.CSSProperties}><Crest name={auctionTeam.name} color={auctionTeam.color} size={23}/><b>{headerName || 'Manager'} · {auctionTeam.name.split(/\s+/).map(part => part[0]).join('').slice(0, 3).toUpperCase()}</b></span>}
        {!auctionHeader && headerName && <span className={`me-badge ${net?.role === 'host' ? 'me-badge-host' : ''}`}>{net?.role === 'host' && <Icon name="shield" size={15} />}{headerName}{net?.role === 'host' ? ' (HOST)' : ''}</span>}
        <AccountButton compact />
        {state && <ArenaSettingsButton compact onGuide={() => setGuide(true)} />}
        {net?.role === 'host' && !state && <button className="btn small ghost host-header-audio" type="button" onClick={() => { const next = !hostLobbyMuted; setHostLobbyMuted(next); setSoundEnabled(!next); }} aria-label={hostLobbyMuted ? 'Enable sound' : 'Mute sound'} title={hostLobbyMuted ? 'Enable sound' : 'Mute sound'}>{hostLobbyMuted ? '🔇' : '🔊'}</button>}
        {state && !auctionHeader && (
          <button
            className="btn small ghost"
            onClick={() => {
              const next = { ...state, muted: !state.muted };
              if (net?.role === 'host') update(next);
              else setState(next);
            }}
            aria-label={state.muted ? 'Unmute auctioneer' : 'Mute auctioneer'}
            title={state.muted ? 'Unmute auctioneer' : 'Mute auctioneer'}
          >
            <Icon name={state.muted ? 'micOff' : 'mic'} size={18} />
          </button>
        )}
        {auctionHeader && state.mode === 'open' && net?.role !== 'guest' && <button type="button" className="auction-header-pause" disabled={state.roomPausedAt !== undefined} onClick={() => {
          const next = setOpenClockPaused(state, !openClockPaused);
          if (next !== state) update(next);
        }} aria-label={openClockPaused ? 'Resume the clock' : 'Pause the clock'}>{openClockPaused ? '▶ Resume' : 'Ⅱ Pause'}</button>}
        {state && !(auctionHeader && (state.mode === 'open' || state.mode === 'sealed')) && (
          <button
            className="btn small ghost"
            onClick={restart}
            aria-label={net?.role === 'guest' ? 'Leave the room' : 'Restart game'}
            title={net?.role === 'guest' ? 'Leave the room' : 'Restart game'}
          >
            <Icon name="restart" size={18} />
          </button>
        )}
        {net && state && <RoomReactions reaction={roomReaction} names={state.teams.map(t => t.name)}
          disabled={reconnecting || waitingApproval} onSend={kind => {
            if (net.role === 'host') hostRef.current?.react(kind);
            else guestRef.current?.react(kind);
          }}/>}
      </header>

      {net?.role === 'host' && Boolean(lobby?.requests?.length) && (
        <section className="card" aria-label="Room join requests" style={{ margin: '12px auto', maxWidth: 720 }}>
          <strong>Join requests</strong>
          <p className="small muted">Check with your friend before approving. A name alone does not verify who they are.</p>
          {lobby?.requests?.map((request) => <div className="row" key={request.peer} style={{ marginTop: 8 }}>
            <span className="grow">{request.name} wants to join</span>
            <button className="btn small primary" onClick={() => hostRef.current?.approve(request.peer)}>Approve {request.name}</button>
          </div>)}
        </section>
      )}

      {!state && net?.role === 'host' && pendingOpts && (
        <div className="lobby host-lobby-layout lobby-v3">
          <div className="card onboard host-lobby-card">
            <div className="host-lobby-grid">
              <aside className="host-lobby-sidebar">
                <div className="host-room-scroll" tabIndex={0} role="region" aria-label="Room details">
                <div className="lobby-details-head">
                  <h2>Room details</h2>
                  <span className="lobby-online-pill"><b aria-hidden="true" />Online room</span>
                </div>
                <div className="lobby-code-label">Room code</div>
                <div className="room-code">{net.code.split('').map((ch, i) => <span key={i}>{ch}</span>)}</div>
                <button className="btn ghost wide host-copy-code" type="button" onClick={copyRoomCode} aria-live="polite">
                  <Icon name={codeCopyState === 'copied' ? 'check' : 'copy'} size={17} />
                  <span>{codeCopyState === 'copied' ? 'Room code copied' : 'Copy room code'}</span>
                </button>
                {codeCopyState === 'manual' && <input className="host-invite-manual" value={net.code} readOnly aria-label="Room code to copy" onFocus={event => event.currentTarget.select()} />}
                <button className={`btn ghost wide host-copy-invite ${copied ? 'is-copied' : ''} ${copyState === 'manual' ? 'is-manual' : ''}`} type="button" onClick={copyInvite} aria-live="polite">
                  <Icon name={copied ? 'check' : 'copy'} size={17} />
                  <span>{copied ? 'Invite link copied' : copyState === 'manual' ? 'Copy the link below' : 'Copy invite link'}</span>
                </button>
                {copyState === 'manual' && (
                  <input
                    className="host-invite-manual"
                    value={inviteMessage(inviteLink, net?.code ?? '')}
                    readOnly
                    aria-label="Invite link"
                    onFocus={(event) => event.currentTarget.select()}
                    onClick={(event) => event.currentTarget.select()}
                  />
                )}
                <div className="host-room-share">
                  <img src={roomQrImage} alt={`Scan to open room ${net.code}`} loading="lazy" referrerPolicy="no-referrer" />
                  <div><strong>Scan to join</strong><small>Room code {net.code}</small><a href={`https://wa.me/?text=${encodeURIComponent(inviteMessage(inviteLink, net.code))}`} target="_blank" rel="noreferrer">Share on WhatsApp ↗</a></div>
                </div>
                <section className="host-room-overview">
                  <h3>Room overview</h3>
                  <p className="host-mode-banner">{modeLogo ? <span className="lobby-mode-logo" role="img" aria-label={`${modeName} mode`} style={{ backgroundImage: `url(${modeLogo})` }} /> : <strong className="lobby-mode-fallback">{modeName}</strong>}</p>
                  <button type="button" className="lobby-settings-link" onClick={() => setRoomSettingsOpen(true)}>View settings</button>
                </section>
                </div>
                <div className="host-lobby-actions">
                  <button className={`btn primary wide host-start-auction ${auctionReady ? 'is-ready' : ''}`} type="button" onClick={requestLaunch} disabled={starting || pendingPlayers > 0 || reconnecting || teamDrawBusy || !allPlayersPickedTeam} aria-busy={starting}>
                    <svg className="host-start-play" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4.8 20 12 8 19.2Z" /></svg>
                    <span>{starting ? 'Opening the auction…' : teamDrawBusy ? 'Drawing teams…' : pendingPlayers > 0 || !allPlayersPickedTeam ? 'Waiting for team picks' : 'Start auction'}</span>
                  </button>
                  <button className="btn ghost wide host-close-room" type="button" onClick={openRoomClose}>Close room</button>
                  {!starting && (pendingPlayers > 0 || !allPlayersPickedTeam || reconnecting || teamDrawBusy) && <p className="room-start-reason" role="status">{reconnecting ? 'Reconnect to start the auction.' : teamDrawBusy ? 'Wait for the team draw to finish.' : 'Wait for all joined managers to choose a team.'}</p>}
                </div>
              </aside>
              <section className="host-lobby-managers" aria-label="Managers">
                <div className="host-managers-heading">
                  <h2>Managers</h2>
                  {reconnecting && <span className="host-connection-state" role="status">Reconnecting…</span>}
                  <div className="host-capacity" role="group" aria-label={`Room capacity: ${pendingOpts.teams.length} of ${roomTeamMax} seats`}>
                    <span className="host-joined-count" aria-live="polite">{seatCounts.joined} / {pendingOpts.teams.length} joined</span>
                    <small aria-hidden="true">PLAYERS</small>
                    <button type="button" onClick={() => changeHostTeamCount(-1)} disabled={teamDrawBusy || pendingOpts.teams.length <= roomTeamMin || hostSeats.some((seat) => seat.player && seat.id >= pendingOpts.teams.length - 1)} aria-label="Decrease capacity" title={`Remove a seat · min ${roomTeamMin}`}>−</button>
                    <strong aria-hidden="true">{pendingOpts.teams.length}</strong>
                    <button type="button" onClick={() => changeHostTeamCount(1)} disabled={teamDrawBusy || pendingOpts.teams.length >= roomTeamMax} aria-label="Increase capacity" title={`Add a seat · max ${roomTeamMax}`}>+</button>
                  </div>
                </div>
                <div className="host-manager-slots" style={{ ['--seat-rows' as string]: Math.ceil(pendingOpts.teams.length / 2) }}>
                  {managerSeatGrid(hostTeam, pendingOpts.teams.length).map((row, rowIndex) => <div className="manager-slot-row" key={rowIndex} style={{ ['--row-count' as string]: row.length, ['--row-max' as string]: 2 }}>
                  {row.map((id) => {
                    const seat = hostSeats[id];
                    const active = id < pendingOpts.teams.length && Boolean(seat);
                    const isHost = active && id === hostTeam;
                    const managerName = isHost ? (net.name || 'Host') : seat?.player || '';
                    const joined = Boolean(managerName);
                    const name = seat?.name ?? '';
                    const color = seat?.color ?? '#718096';
                    const hasTeam = Number.isInteger(seat?.preset) && (seat?.preset ?? -1) >= 0;
                    const isMine = isHost;
                    const reveal = getTeamDrawDisplay(lobby, id, seat?.preset, drawNow);
                    const revealTeam = typeof reveal.preset === 'number' ? TEAM_PRESETS[reveal.preset] : null;
                    const drawing = Boolean(lobby?.draw?.assignments.some((item) => item.slot === id));
                    const botReserved = active && !joined && botReservedSeats.has(id);
                    return <article key={id} className={`manager-slot ${!active ? 'closed' : joined ? 'joined' : botReserved ? 'waiting bot-reserved' : 'waiting'} ${isHost ? 'is-host' : ''} ${joined && !hasTeam ? 'teamless' : ''} ${flashSeats.includes(id) ? 'manager-arrival' : ''} ${reveal.spinning ? 'revealing' : drawing && hasTeam ? 'revealed' : ''}`} style={{ ['--team' as string]: reveal.spinning && revealTeam ? revealTeam.color : color }}>
                       {joined ? hasTeam ? <>
                        {isMine ? <button type="button" className={`manager-avatar manager-avatar-pick ${reveal.spinning ? 'draw-spin' : ''}`} title="Choose another available team" aria-label="Choose another available team" disabled={teamDrawBusy} onClick={() => openTeamPicker(id)}><Crest name={revealTeam?.name ?? name} color={revealTeam?.color ?? color} size={52}/></button> : <div className={`manager-avatar ${reveal.spinning ? 'draw-spin' : ''}`}><Crest name={revealTeam?.name ?? name} color={revealTeam?.color ?? color} size={52}/></div>}
                        <div className="manager-copy">
                          <div className="manager-name-line"><strong>{managerName}</strong><span className="manager-tags">{isHost && <i>YOU · HOST</i>}{!isHost && id === net.me && <i>YOU</i>}</span></div>
                          <div className={`manager-team-line ${reveal.spinning ? 'drawing-name' : drawing ? 'drawn-name' : ''}`}><Crest name={revealTeam?.name ?? name} color={revealTeam?.color ?? color} size={15}/><span title={reveal.spinning ? undefined : revealTeam?.name ?? name}>{reveal.spinning ? 'Drawing team…' : revealTeam?.name ?? name}</span></div>
                          <div className="manager-ready"><b className={isHost || seat?.ready ? 'ready' : 'not-ready'} />{isHost || seat?.ready ? 'Ready' : 'Not ready'}</div>
                        </div>
                       </> : <>{isMine ? <button type="button" className={`manager-avatar manager-question manager-avatar-pick ${reveal.spinning ? 'draw-spin' : ''}`} aria-label="Choose an available team" title="Tap to choose a team" disabled={teamDrawBusy} onClick={() => openTeamPicker(id)}>{reveal.spinning && revealTeam ? <Crest name={revealTeam.name} color={revealTeam.color} size={42}/> : '?'}</button> : <div className={`manager-avatar manager-question ${reveal.spinning ? 'draw-spin' : ''}`}>{reveal.spinning && revealTeam ? <Crest name={revealTeam.name} color={revealTeam.color} size={42}/> : '?'}</div>}<div className="manager-copy"><div className="manager-name-line"><strong>{managerName}</strong><span className="manager-tags">{isHost && <i>YOU · HOST</i>}</span></div>{!isMine && <span className="manager-waiting-copy">No team chosen</span>}{isMine && !hasTeam && <small>Tap your slot logo to choose · random at start</small>}<div className="manager-ready"><b className={isHost || seat?.ready ? 'ready' : 'not-ready'} />{isHost || seat?.ready ? 'Ready' : 'Not ready'}</div></div></> : active ? drawing && hasTeam ? <><div className={`manager-avatar ${reveal.spinning ? 'draw-spin' : ''}`}><Crest name={revealTeam?.name ?? name} color={revealTeam?.color ?? color} size={42}/></div><div className="manager-copy manager-waiting-copy"><span>{botReserved ? 'Bot will play this team' : 'Open manager slot'}</span><div className={`manager-team-line ${reveal.spinning ? 'drawing-name' : 'drawn-name'}`}><Crest name={revealTeam?.name ?? name} color={revealTeam?.color ?? color} size={15}/><span title={reveal.spinning ? undefined : revealTeam?.name ?? name}>{reveal.spinning ? 'Drawing team…' : revealTeam?.name ?? name}</span></div></div></> : <><div className="manager-blank-avatar" aria-hidden="true"><img src="/images/guru-gold-logo.png" alt="" /></div><div className="manager-copy manager-waiting-copy"><span className="manager-seat-title">{botReserved ? 'Bot seat · open to join' : 'Open for a player'}</span><span className={`manager-seat-note ${botReserved ? 'manager-seat-bot' : 'manager-seat-open'}`}>{botReserved ? <Icon name="bot" size={12} /> : <b aria-hidden="true" />}{seatStatusNote(botReserved ? 'bot' : 'waiting', botReserved)}</span></div></> : <div className="manager-closed-state"><span className="manager-lock" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg></span><div className="manager-copy"><strong className="manager-seat-title">Slot {id + 1}</strong><span className="manager-seat-note">Locked</span></div></div>}
                    </article>;
                  })}</div>)}
                </div>
                {roomMsg && !roomMsg.includes('open again') && !roomMsg.includes('Could not reopen the last room') && <div className='error' role='alert'>{roomMsg}</div>}
              </section>
            </div>
          </div>
        </div>
      )}

      {net?.role === 'guest' && hostLost && (
        <div className={`host-lost-banner ${state ? 'is-paused' : ''}`} role="alert">
          <div className="host-lost-copy">
            <strong>{state ? 'Host offline · room paused' : 'Host offline · room stays open'}</strong>
            <small>{state
              ? 'The auction waits here. Ask the host to reopen the room — same code, same seats.'
              : takeoverNote(takeoverState) || 'The next active manager takes over as host.'}</small>
          </div>
          {!state && (
            <button type="button" className="host-lost-action" onClick={() => void takeOverRoom()} disabled={takeoverState === 'claiming'}>
              {takeoverState === 'claiming' ? 'Taking over…' : 'Become host'}
            </button>
          )}
        </div>
      )}

      {!state && net?.role === 'guest' && (
        lobby?.awaitingApproval ? <div className="lobby"><div className="card onboard"><span className="pill gold">Room {net.code}</span><h2 className="onboard-title">Waiting for host approval</h2><p className="small muted">Ask the host to approve {net.name}. The room code and name do not verify identity.</p><button className="btn ghost wide" onClick={restart}>Leave room</button></div></div> : lobby ? (
          <div className="lobby host-lobby-layout guest-manager-layout lobby-v3">
            <div className="card onboard host-lobby-card"><div className="host-lobby-grid">
              <section className="host-lobby-managers" aria-label="Managers">
                <div className="host-managers-heading"><h2>Managers</h2><div className="host-capacity"><span className="host-joined-count" aria-live="polite">{seatCounts.joined} / {lobby.teams.length} joined</span><small>PLAYERS</small><strong>{lobby.teams.length}</strong></div></div>
                <div className="host-manager-slots" style={{ ['--seat-rows' as string]: Math.ceil(lobby.teams.length / 2) }}>{managerSlotRows(lobby.teams.find((team) => team.host)?.id ?? 0, lobby.teams.length).map((row, rowIndex) => <div className="manager-slot-row" key={rowIndex} style={{ ['--row-count' as string]: row.length, ['--row-max' as string]: managerMaxRow(lobby.teams.length) }}>{row.map((id) => {
                  const seat = lobby.teams[id]; const active = Boolean(seat); const isMine = id === lobby.me; const isHost = Boolean(seat?.host); const name = seat?.name ?? ''; const color = seat?.color ?? '#718096'; const hasTeam = Number.isInteger(seat?.preset) && (seat?.preset ?? -1) >= 0; const joined = Boolean(seat?.player); const reveal = getTeamDrawDisplay(lobby, id, seat?.preset, drawNow); const revealTeam = typeof reveal.preset === 'number' ? TEAM_PRESETS[reveal.preset] : null; const drawing = Boolean(lobby.draw?.assignments.some((item) => item.slot === id));
                  return <article key={id} className={`manager-slot ${!active ? 'closed' : joined ? 'joined' : 'waiting'} ${isMine ? 'is-mine' : ''} ${joined && !hasTeam ? 'teamless' : ''} ${reveal.spinning ? 'revealing' : drawing && hasTeam ? 'revealed' : ''}`} style={{ ['--team' as string]: reveal.spinning && revealTeam ? revealTeam.color : color }}>
                    {!active ? <div className="manager-closed-state"><span className="manager-lock" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg></span><div className="manager-copy"><strong className="manager-seat-title">Slot {id + 1}</strong><span className="manager-seat-note">Locked</span></div></div> : !joined ? drawing && hasTeam ? <><div className={`manager-avatar ${reveal.spinning ? 'draw-spin' : ''}`}><Crest name={revealTeam?.name ?? name} color={revealTeam?.color ?? color} size={42}/></div><div className="manager-copy manager-waiting-copy"><span>Waiting for user</span><div className={`manager-team-line ${reveal.spinning ? 'drawing-name' : 'drawn-name'}`}><Crest name={revealTeam?.name ?? name} color={revealTeam?.color ?? color} size={15}/><span title={reveal.spinning ? undefined : revealTeam?.name ?? name}>{reveal.spinning ? 'Drawing team…' : revealTeam?.name ?? name}</span></div></div></> : <><div className="manager-blank-avatar" aria-hidden="true"><img src="/images/guru-gold-logo.png" alt="" /></div><div className="manager-copy manager-waiting-copy"><span className="manager-seat-title">Waiting for user</span><span className="manager-seat-note manager-seat-open"><b aria-hidden="true" />{seatStatusNote('waiting')}</span></div></> : hasTeam ? <>{isMine ? <button type="button" className={`manager-avatar manager-avatar-pick ${reveal.spinning ? 'draw-spin' : ''}`} title="Choose another available team" aria-label="Choose another available team" disabled={teamDrawBusy} onClick={() => openTeamPicker(id)}><Crest name={revealTeam?.name ?? name} color={revealTeam?.color ?? color} size={52}/></button> : <div className={`manager-avatar ${reveal.spinning ? 'draw-spin' : ''}`}><Crest name={revealTeam?.name ?? name} color={revealTeam?.color ?? color} size={52}/></div>}<div className="manager-copy"><div className="manager-name-line"><strong>{seat.player}</strong><span className="manager-tags">{isMine && <i>YOU</i>}{isHost && <i>HOST</i>}</span></div><div className={`manager-team-line ${reveal.spinning ? 'drawing-name' : drawing ? 'drawn-name' : ''}`}><Crest name={revealTeam?.name ?? name} color={revealTeam?.color ?? color} size={15}/><span title={reveal.spinning ? undefined : revealTeam?.name ?? name}>{reveal.spinning ? 'Drawing team…' : revealTeam?.name ?? name}</span></div><div className="manager-ready"><b className={seat.ready ? 'ready' : 'not-ready'}/>{seat.ready ? 'Ready' : 'Not ready'}</div></div></> : <>{isMine ? <button type="button" className={`manager-avatar manager-question manager-avatar-pick ${reveal.spinning ? 'draw-spin' : ''}`} aria-label="Choose an available team" title="Tap to choose a team" disabled={teamDrawBusy} onClick={() => openTeamPicker(id)}>{reveal.spinning && revealTeam ? <Crest name={revealTeam.name} color={revealTeam.color} size={42}/> : '?'}</button> : <div className={`manager-avatar manager-question ${reveal.spinning ? 'draw-spin' : ''}`}>{reveal.spinning && revealTeam ? <Crest name={revealTeam.name} color={revealTeam.color} size={42}/> : '?'}</div>}<div className="manager-copy"><div className="manager-name-line"><strong>{seat.player}</strong><span className="manager-tags">{isMine && <i>YOU</i>}{isHost && <i>HOST</i>}</span></div>{!isMine && <span className="manager-waiting-copy">No team chosen</span>}{isMine && <small>Tap your slot logo to choose · random at start</small>}<div className="manager-ready"><b className={seat.ready ? 'ready' : 'not-ready'}/>{seat.ready ? 'Ready' : 'Not ready'}</div></div></>}
                  </article>;
                })}</div>)}</div>
                {roomMsg && <div className={roomMsg.includes('open again') ? 'host-room-toast' : 'error'} role={roomMsg.includes('open again') ? 'status' : 'alert'}>{roomMsg}</div>}
              </section>
              <aside className="host-lobby-sidebar">
                <div className="lobby-details-head"><h2>Room details</h2><span className="lobby-online-pill"><b aria-hidden="true" />Online room</span></div>
                <div className="lobby-code-label">Room code</div>
                <div className="room-code">{net.code.split('').map((ch, i) => <span key={i}>{ch}</span>)}</div>
                <section className="host-room-overview">
                  <h3>Room overview</h3>
                  <p><Icon name="users" size={16} /><span><strong>{seatCounts.joined} connected</strong> · {seatCounts.open} open</span></p>
                  <p><Icon name="check" size={16} /><span><strong>{seatCounts.ready + 1} / {Math.max(1, seatCounts.joined)} ready</strong> · host is ready</span></p>
                  <p className="host-mode-banner">
                    {lobby.settings && <span className="lobby-mode-logo" role="img" aria-label={`${MODE_LABEL[lobby.settings.mode]} mode`} style={{ backgroundImage: `url(${MODE_POSTER[lobby.settings.mode]})` }} />}
                  </p>
                  <button type="button" className="lobby-settings-link" onClick={() => setRoomSettingsOpen(true)}>View settings</button>
                    <p className="lobby-overview-note">Choose a team before the auction, or get one randomly at start.</p></section>{myLobbyTeam && <div className="host-lobby-actions"><button className={`btn ${myLobbyTeam.ready ? 'primary' : 'ghost'} wide`} type="button" onClick={() => guestRef.current?.setReady(!myLobbyTeam.ready)}>{myLobbyTeam.ready ? 'Ready · tap to undo' : 'Get ready'}</button><button className="btn ghost wide" type="button" onClick={restart}>Leave Room</button></div>}</aside>
            </div></div>
          </div>
        ) : <div className="card onboard"><span className="pill gold">Room {net.code}</span><h2 className="lobby-title">Joining room…</h2></div>
      )}

      {!state && !net && (
        <Setup
          onNameChange={setMyName}
          onGuide={() => setGuide(true)}
          onStart={start}
          onHost={hostGame}
          onJoin={joinGame}
          joinError={roomMsg}
          busy={busy}
          initialName={myName}
          initialCode={startCode}
          initialInviteToken={startInviteToken}
          resumeOptions={returnSetupOpts}
          resumeTeam={returnSetupTeam}
        />
      )}

      {net?.role === 'guest' && (state?.phase === 'auction' || state?.phase === 'squads' || state?.phase === 'season') && actionStatus && !reconnecting && <div className={`bid-feedback ${actionStatus.status}`} role={actionStatus.status === 'rejected' ? 'alert' : 'status'}>{actionStatus.message}</div>}
      {waitingApproval && state && <div className="room-reconnect" role="status">Waiting for the host to approve your rejoin. Actions are paused.</div>}
      {net && reconnecting && !(net.role === 'host' && !state) && <div className="room-reconnect room-connection-notice" role="status">
        <div><strong>{net.role === 'host' ? 'ROOM PAUSED · RECONNECTING' : 'RECONNECTING TO HOST'}</strong>
          <span>{net.role === 'host' ? (Object.values(disconnectedManagers).length ? `Waiting for ${Object.values(disconnectedManagers).join(', ')} to reconnect.` : 'Waiting for the room connection to return.') : 'Your last room view is preserved. Actions resume after syncing.'}</span></div>
        <b>ROOM {net.code}</b>
        <div className="connection-actions"><button type="button" onClick={copyRoomCode}>{codeCopyState === 'copied' ? 'Copied' : 'Copy code'}</button>
          {net.role === 'guest' && <><button type="button" onClick={() => guestRef.current?.retry()}>Retry</button><button type="button" onClick={restart}>Leave room</button></>}</div>
      </div>}
      <div className={`stage stage--${state?.phase ?? 'setup'}`} key={state?.phase ?? 'setup'}>
        {state?.phase === 'auction' && <SigningSpotlight state={state} />}
        <Suspense fallback={<div className="card skeleton-card" role="status" aria-label="Loading the arena"><span className="sr-only">Loading the arena…</span><i /><i /><i /></div>}>
        {state?.phase === 'auction' && (state.mode === 'draft' ? <KeepGiveDraft state={state} update={update} net={net} actionBusy={actionBusy} syncMessage={syncMessage} /> : state.mode === 'roulette' ? <RouletteDraft state={state} update={update} net={net} actionBusy={actionBusy} /> : state.mode === 'duel' ? <DuelAuction state={state} update={update} net={net} actionBusy={actionBusy} syncMessage={syncMessage} /> : <Auction state={state} update={update} net={net} actionBusy={actionBusy} syncMessage={syncMessage} actionFeedback={actionStatus} onStartNew={restart} onEndRoom={openRoomClose} onLeaveRoom={restart} />)}

        {state?.phase === 'squads' && (
          <Squads
            state={state}
            onConfirm={confirmLineup}
            onStartSeason={() => startSeason(state.seed)}
            onRestart={restart}
            net={net}
            reconnecting={reconnecting}
            actionBusy={actionBusy}
          />
        )}

        {state?.phase === 'season' && (
          <Season
            state={state}
            onAdvance={advanceMatch}
            onResult={liveResult}
            onFinish={finishSeason}
            onStartFinalPrep={beginFinalPrep}
            onStartFinalNow={startFinalNow}
            onFinalOrder={changeFinalOrder}
            onFinalImpact={changeFinalImpact}
            onPlayback={changePlayback}
            myTeam={myTeamId}
            net={net}
          />
        )}

        {state?.phase === 'results' && (
          <Results
            state={state}
            onNewSeed={() => startSeason(randomSeed())}
            onRematch={rematch}
            net={net}
          />
        )}
        </Suspense>
      </div>

      {teamPickerSeat !== null && !confirmCloseRoom && (
        <div className="room-confirm-backdrop team-picker-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setTeamPickerSeat(null); }}>
          <section className="room-confirm-dialog team-picker-dialog" role="dialog" aria-modal="true" aria-labelledby="team-picker-title">
            <h2 id="team-picker-title">{teamPickerSeat < 0 ? 'Choose a team to join' : 'Choose your IPL team'}</h2>
            <p>Each team can be chosen by only one manager. No choice? You’ll get a random unused team when the auction starts.</p>
            <div className="team-picker-options">{TEAM_PRESETS.map((preset, presetId) => {
              const occupied = lobby?.teams.find((team) => team.preset === presetId && team.id !== teamPickerSeat);
              const selected = lobby?.teams[teamPickerSeat]?.preset === presetId;
              return <button key={presetId} type="button" className={selected ? 'selected' : ''} disabled={Boolean(occupied) || teamDrawBusy} onClick={() => pickFranchise(presetId)}><Crest name={preset.name} color={preset.color} size={28}/><span>{preset.name}</span>{occupied && <small>TAKEN</small>}</button>;
            })}</div>
            <div className="room-confirm-actions">{teamPickerSeat < 0 && net?.role === 'guest' ? <button type="button" className="btn ghost" onClick={restart}>Leave room</button> : <button type="button" className="btn ghost" onClick={() => setTeamPickerSeat(null)}>Cancel</button>}</div>
          </section>
        </div>
      )}

      {confirmCloseRoom && teamPickerSeat === null && (
        <div className="room-confirm-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setConfirmCloseRoom(false); }}>
          <section className="room-confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="room-close-title" aria-describedby="room-close-description">
            <h2 id="room-close-title">Close this room?</h2>
            <p id="room-close-description">This room will be closed. Everyone connected will be disconnected.</p>
            <div className="room-confirm-actions">
              <button type="button" className="btn ghost" onClick={() => setConfirmCloseRoom(false)}>Cancel</button>
              <button type="button" className="btn danger" onClick={() => { setConfirmCloseRoom(false); leaveHostedLobby(); }}>Close Room</button>
            </div>
          </section>
        </div>
      )}
      {launchReveal && (
        <div className="launch-reveal-backdrop is-teams" role="presentation">
          <TeamRevealStage
            seats={stageSeats}
            revealed={launchRevealedIds}
            onCancel={launchFrozen ? undefined : () => setLaunchReveal(false)}
          />
          {stageSeats.length > 0 && launchRevealed >= stageSeats.length && (
            <LaunchPresentation
              count={Math.max(1, launchCount)}
              muted={hostLobbyMuted}
              opening={Boolean(launchFrozen)}
              onCancel={launchFrozen ? undefined : () => setLaunchReveal(false)}
            />
          )}
        </div>
      )}
      {roomSettingsOpen && (
        <div
          className="room-settings-backdrop"
          role="presentation"
          onMouseDown={(event) => { if (event.target === event.currentTarget) setRoomSettingsOpen(false); }}
        >
          <section className="room-settings-sheet" role="dialog" aria-modal="true" aria-labelledby="room-settings-title">
            <header className="room-settings-head">
              <div>
                <span className="room-settings-kicker">Room settings</span>
                <h2 id="room-settings-title">{settingsMode ? MODE_LABEL[settingsMode] : 'Room rules'}</h2>
              </div>
              <button type="button" className="room-settings-close" onClick={() => setRoomSettingsOpen(false)} aria-label="Close room settings">×</button>
            </header>
            <p className={`room-settings-note ${hostView ? 'is-host' : ''}`} role="status">
              {hostView
                ? 'Change anything here — the whole room updates instantly.'
                : settingsMode
                  ? 'Read only. Only the host can change room settings.'
                  : 'Waiting for the host to share the room rules.'}
            </p>
            {settingsMode && sharedSettings && (
              <div className="room-settings-list">
                {settingsForMode(settingsMode).map((field) => (
                  <div className="room-settings-row" key={field.key}>
                    <div className="room-settings-copy">
                      <strong>{field.label}</strong>
                      <small>{field.hint}</small>
                    </div>
                    <div className="room-settings-choices" role="group" aria-label={field.label}>
                      {field.choices.map((choice) => {
                        const active = sharedSettings[field.key] === choice.value;
                        const blocked = hostView && choiceBlocked(field, choice.value, settingsMode, settingsTeams);
                        return (
                          <button
                            key={String(choice.value)}
                            type="button"
                            className={`room-settings-choice ${active ? 'on' : ''}`}
                            aria-pressed={active}
                            disabled={!hostView || blocked}
                            title={blocked ? 'Not with this many teams' : undefined}
                            onClick={() => changeRoomSetting(field.key, choice.value)}
                          >
                            {choice.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
            <footer className="room-settings-foot">
              <span>{hostView ? `Host controls · ${settingsTeams} teams` : settingsMode ? settingsSummary(sharedSettings) : 'Read-only'}</span>
              <button type="button" className="btn primary" onClick={() => setRoomSettingsOpen(false)}>Done</button>
            </footer>
          </section>
        </div>
      )}
      {guide && <Guide onClose={closeGuide} />}
      {restartConfirm && <ConfirmDialog title="Start a new auction?" message="The current game will be cleared." action="Start new auction" onClose={() => setRestartConfirm(false)} onConfirm={performRestart} />}
    </div>
  );
}
