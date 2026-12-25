import { readMatchPreferences } from './lib/match-preferences';
import { createPersistenceQueue, routinePlaybackTick } from './lib/persistence-queue';
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import type { GameState, Lineup, Match, MatchPlayback } from './types';
import { createGame, type GameOptions } from './lib/auction';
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
import { setSoundEnabled } from './lib/sound';
import type { GuestRoom, HostRoom, Lobby, Net } from './lib/room';
import { Icon } from './components/Icon';
import { Crest } from './components/Crest';
import { TEAM_PRESETS } from './data/teams';
import { Guide } from './components/Guide';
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

/** How the host fills the seats that no friend picked. */
const FILL_MODES = [
  { id: 'all', name: 'All bots', note: 'Every open team bids on its own.' },
  { id: 'some', name: 'Choose bots', note: 'Pick the teams below, one by one.' },
  { id: 'none', name: 'No bots', note: 'You bid for every open team on this phone.' },
] as const;

type FillMode = (typeof FILL_MODES)[number]['id'];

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

function hashCode(): string {
  const m = window.location.hash.match(/room=((?:\d{8}|\d{6}|[a-z0-9]{4}))/i);
  return m ? m[1].toUpperCase() : '';
}

export default function App() {
  const [state, setState] = useState<GameState | null>(() =>
    /room=(?:[a-z0-9]{4}|\d{6}|\d{8})/i.test(window.location.hash) ? null : loadGame(),
  );
  const [net, setNet] = useState<Net | null>(null);
  const [lobby, setLobby] = useState<Lobby | null>(null);
  const [myName, setMyName] = useState(savedName);
  const [pendingOpts, setPendingOpts] = useState<GameOptions | null>(null);
  const [hostTeam, setHostTeam] = useState(0);
  const [roomMsg, setRoomMsg] = useState('');
  const [reconnecting, setReconnecting] = useState(false);
  const [actionStatus, setActionStatus] = useState<{ status: 'sending' | 'confirmed' | 'rejected'; message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [fill, setFill] = useState<FillMode>('all');
  const [seatBots, setSeatBots] = useState<Record<number, boolean>>({});
  const [changing, setChanging] = useState(false);
  const [botSettingsOpen, setBotSettingsOpen] = useState(false);
  const [startCode] = useState(hashCode);
  const [guide, setGuide] = useState(false);
  const seatsRef = useRef<{ team: number; name: string }[]>([]);
  const hostRef = useRef<HostRoom | null>(null);
  const guestRef = useRef<GuestRoom | null>(null);
  const netRef = useRef<Net | null>(null);
  const hostOfflineRef = useRef(false);
  const approvalPendingRef = useRef(false);
  const franchiseOverridesRef = useRef<Record<number, number>>({});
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
    setSpeechEnabled(!(state?.muted ?? false));
    setSoundEnabled(!(state?.muted ?? false));
  }, [state?.muted]);

  const closeGuide = () => {
    setGuide(false);
    try {
      localStorage.setItem(GUIDE_KEY, '1');
    } catch {
      /* storage blocked */
    }
  };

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

  const start = (opts: GameOptions) => setState(createGame(opts));

  const leaveHostedLobby = () => {
    if (!window.confirm('Close this room and return to setup? Anyone connected to this room will be disconnected.')) return;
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

  const restart = () => {
    if (net?.role !== 'guest' && !window.confirm('Start a new auction? The current game will be cleared.')) return;
    hostOfflineRef.current = false;
    setReconnecting(false);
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

  // Lobby claims can arrive just before Start, so retain the latest host-authoritative changes synchronously.
  const changeLobbyFranchise = (seat: number, preset: number) => {
    const selected = TEAM_PRESETS[preset];
    if (!selected) return;
    franchiseOverridesRef.current = { ...franchiseOverridesRef.current, [seat]: preset };
    setPendingOpts((previous) => previous ? { ...previous, teams: previous.teams.map((team, i) => i === seat ? { ...team, ...selected, owner: '' } : team) } : previous);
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
          hostName: session.name || 'Host',
          onLobby: setLobby,
          onState: setState,
          onError: (m) => setRoomMsg(m),
          onStatus: hostStatus,
          onFranchiseChange: changeLobbyFranchise,
        },
        { code: session.code, state: restored, seats: session.seats },
      );
      hostRef.current = room;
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
  }, [state, net, pendingOpts, lobby, fill, seatBots]);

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
      const { createHost } = await import('./lib/room');
      const room = await createHost(
        opts.teams.map((t, i) => ({ name: t.name || `Team ${i + 1}`, color: t.color, preset: TEAM_PRESETS.findIndex((preset) => preset.city === t.city) })),
        {
          hostTeam: team,
          requireApproval: true,
          hostName,
          onLobby: setLobby,
          onState: setState,
          onError: (m) => setRoomMsg(m),
          onStatus: hostStatus,
          onFranchiseChange: changeLobbyFranchise,
        },
      );
      hostRef.current = room;
      setPendingOpts(opts);
      configureLobbyBots(opts, team);
      setHostTeam(team);
      setNet({ role: 'host', me: team, name: hostName, code: room.code });
      return true;
    } catch {
      setRoomMsg((message) => message || 'Could not load or open the online room. Check your connection and try again.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const joinGame = async (code: string, name: string) => {
    if (busy) return;
    const clean = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
    if (!/^(?:\d{8}|\d{6}|[A-Z0-9]{4})$/.test(clean)) {
      setRoomMsg('Enter the 8-digit room code (or a legacy 4- or 6-character code).');
      return;
    }
    guestRef.current?.leave();
    guestRef.current = null;
    setBusy(true);
    setRoomMsg('');
    try {
      const { joinRoom } = await import('./lib/room');
      const room = joinRoom(clean, name, {
        onLobby: (l) => {
          approvalPendingRef.current = Boolean(l.awaitingApproval);
          setLobby(l);
          const wanted = pendingTeamPickRef.current;
          if (wanted && l.me !== null && (wanted.kind === 'seat' ? l.me === wanted.id : l.teams[l.me]?.preset === wanted.id)) {
            pendingTeamPickRef.current = null; setChanging(false); setRoomMsg('');
          }
          setNet({ role: 'guest', me: l.me ?? -1, name, code: clean });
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
        onClose: () => {
          setBusy(false);
          setReconnecting(false);
          setRoomMsg('Connection lost. Rejoin the room with the same name and code.');
          setNet(null);
          setLobby(null);
          guestRef.current = null;
          setState(null);
        },
      });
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
  const pickFranchise = (preset: number) => {
    pendingTeamPickRef.current = { kind: 'franchise', id: preset };
    guestRef.current?.pickFranchise(preset);
  };

  const seatBot = (team: number) => seatBots[team] !== false;

  const toggleSeat = (team: number) => {
    setSeatBots((prev) => {
      const next = Object.fromEntries((pendingOpts?.teams ?? []).map((_, id) => [id, fill === 'all' ? true : fill === 'none' ? false : prev[id] !== false]));
      next[team] = !next[team];
      return next;
    });
    setFill('some');
  };

  const startHosted = () => {
    if (!pendingOpts || !hostRef.current || hostOfflineRef.current || (lobby?.pending ?? 0) > 0 || !allPlayersReady) return;
    const claimed = new Map(hostRef.current.seats().map((s) => [s.team, s.name]));
    const name = net?.name || savedName() || 'Host';
    // Every team gets exactly one controller, so no team is left without a bidder.
    const controllers: ('host' | 'guest' | 'bot')[] = pendingOpts.teams.map((_, i) => {
      if (claimed.has(i)) return 'guest';
      if (i === hostTeam || fill === 'none') return 'host';
      if (fill === 'some') return seatBot(i) ? 'bot' : 'host';
      return 'bot';
    });
    const teams = pendingOpts.teams.map((t, i) => ({
      ...t,
      ...(franchiseOverridesRef.current[i] === undefined ? {} : TEAM_PRESETS[franchiseOverridesRef.current[i]]),
      bot: controllers[i] === 'bot',
      owner: i === hostTeam ? name : claimed.get(i) ?? (controllers[i] === 'host' ? name : ''),
    }));
    const s = { ...createGame({ ...pendingOpts, teams }), controllers };
    setState(s);
    hostRef.current.broadcast(s);
    setPendingOpts(null);
    setLobby(null);
  };

  const inviteLink =
    net?.role === 'host' && net.code ? `${window.location.origin}${window.location.pathname}#room=${net.code}` : '';

  const copyInvite = () => {
    try {
      navigator.clipboard?.writeText(`Join my IPL auction: ${inviteLink} · code ${net?.code ?? ''}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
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
    const season = createSeason(teams, seed, state.tournamentFormat, (state.mode === 'duel' || state.tournamentFormat === 'final-only') && teams.length === 2, state.matchOvers ?? 20);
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
    if (lobby?.me !== null && lobby?.me !== undefined) {
      setChanging(false);
      setRoomMsg('');
    }
  }, [lobby?.me]);

  const hostSeats = lobby?.teams ??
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
  const headerName = net?.name || state?.teams.find((t) => !t.bot)?.owner || myName;
  const waitingCount = lobby ? lobby.teams.filter((t) => t.player).length : 0;
  const pendingPlayers = lobby?.pending ?? 0;
  const allPlayersReady = hostSeats.filter((team) => team.player).every((team) => team.ready);
  const myLobbyTeam = lobby?.me !== null && lobby?.me !== undefined ? lobby.teams[lobby.me] : null;

  return (
    <div className={`app ${state?.phase === 'auction' ? 'app-auction' : !state && !net ? 'app-setup' : ''}`}>
      <div className="rotate-landscape-overlay" role="img" aria-label="Rotate your phone to landscape" aria-hidden="true">
        <svg viewBox="0 0 96 96"><path className="rotate-phone-arrow" d="M25 29a31 31 0 0 1 47 2M71 20l2 12-12-1M71 67a31 31 0 0 1-47-2M25 76l-2-12 12 1"/><rect className="rotate-phone-body" x="37" y="25" width="22" height="46" rx="4"/><path className="rotate-phone-detail" d="M45 31h6m-3 33h.1"/></svg>
      </div>
      <header className="brand">
        <div className="brand-mark" aria-label="IPL crest"><svg viewBox="0 0 64 48" aria-hidden="true"><path d="M5 8 19 21 32 3l13 18L59 8l-7 32H12L5 8Z"/><path d="M12 35h40"/></svg></div>
        <div className="grow">
          <h1>IPL AUCTION ARENA</h1>
          <div className="sub">
            {net ? `Room ${net.code} · ${net.role === 'host' ? 'AUCTION ROOM • 2026' : reconnecting ? 'RECONNECTING…' : 'PLAYER • 2026'}` : 'AUCTION ROOM • 2026'}
          </div>
        </div>
        {headerName && <span className="me-badge">{headerName}{net?.role === 'host' ? ' (HOST)' : ''}</span>}
        <button
          className="btn small ghost"
          onClick={() => setGuide(true)}
          aria-label="Settings and how to play"
          title="Settings and how to play"
        >
          <Icon name="settings" size={18} />
        </button>
        {state && (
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
        {state && (
          <button
            className="btn small ghost"
            onClick={restart}
            aria-label={net?.role === 'guest' ? 'Leave the room' : 'Restart game'}
            title={net?.role === 'guest' ? 'Leave the room' : 'Restart game'}
          >
            <Icon name="restart" size={18} />
          </button>
        )}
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
        <div className="lobby">
          <div className="card onboard">
            <button className="btn ghost" type="button" onClick={leaveHostedLobby} style={{ marginBottom: 12 }} aria-label="Close room and go back to setup">← Back to setup</button>
            <span className="pill gold">Online room</span>
            <h2 className="lobby-title">Share this code</h2>
            <div className="room-code">
              {net.code.split('').map((ch, i) => (
                <span key={i} style={{ ['--i' as string]: i }}>
                  {ch}
                </span>
              ))}
            </div>
            <p className="small muted">
              Keep this screen open. Friends open the link, enter their name, tap Join room and pick any unclaimed IPL franchise. Start only after they have picked. {Math.max(0, waitingCount - 1)} player
              {Math.max(0, waitingCount - 1) === 1 ? '' : 's'} joined.
            </p>
            <p className="tiny muted">Share the code only with trusted friends. Names and room codes do not verify identity.</p>
            <button className="btn ghost wide" style={{ marginTop: 6 }} onClick={copyInvite}>
              {copied ? 'Invite copied' : 'Copy invite link'}
            </button>

            {myTeam && (
              <div className="lobby-mine" style={{ ['--team' as string]: myTeam.color }}>
                <Crest name={myTeam.name} color={myTeam.color} size={30} />
                <div>
                  <div className="tiny muted">Your team</div>
                  <div className="lm-name">{myTeam.name}</div>
                </div>
                <span className="pill gold">Host</span>
              </div>
            )}

            <section className="card" aria-label="Auction mode" style={{ margin: '12px 0', padding: 12 }}>
              <strong>Auction mode</strong>
              <p className="tiny muted">You can change the mode before starting. Modes with smaller team limits stay unavailable when this room has too many teams.</p>
              <div className="fill-modes">
                {([
                  { id: 'open', label: 'Open Bid', limit: pendingOpts.pool === 'goated' ? 5 : 10 },
                  { id: 'sealed', label: 'Blind Bid', limit: pendingOpts.pool === 'goated' ? 5 : 10 },
                  { id: 'duel', label: 'Face Off', limit: 3 },
                  { id: 'draft', label: 'Keep or Give', limit: 2 },
                  { id: 'roulette', label: 'Roulette', limit: 10 },
                ] as const).map((choice) => {
                  const tooMany = pendingOpts.teams.length > choice.limit;
                  const disabled = tooMany;
                  return <button key={choice.id} type="button" className={`fill-mode ${pendingOpts.mode === choice.id ? 'on' : ''}`} disabled={disabled} aria-pressed={pendingOpts.mode === choice.id} title={tooMany ? `This mode supports up to ${choice.limit} teams.` : undefined} onClick={() => setPendingOpts((current) => {
                    if (!current || disabled) return current;
                    if (choice.id === 'draft') return { ...current, mode: 'draft', pool: 'goated', maxSquad: 12, tournamentFormat: current.tournamentFormat === 'playoffs' ? 'quick' : current.tournamentFormat };
                    if (choice.id === 'duel') return { ...current, mode: 'duel', maxSquad: 12, tournamentFormat: 'final-only' };
                    if (choice.id === 'roulette') return { ...current, mode: 'roulette', pool: 'mixed', maxSquad: 15 };
                    return { ...current, mode: choice.id as GameOptions['mode'] };
                  })}>
                    <b>{choice.label}</b><span>{tooMany ? `Unavailable · max ${choice.limit} teams` : pendingOpts.mode === choice.id ? 'Current mode' : 'Switch to this mode'}</span>
                  </button>;
                })}
              </div>
            </section>

            <div className={`room-teams host-room-roster roster-count-${hostSeats.length}`}>
              {hostSeats.map((t) => {
                const botSeat = !t.player && t.id !== hostTeam && (fill === 'none' ? false : fill === 'all' ? true : seatBot(t.id));
                return (
                  <div
                    key={t.id}
                    className={`room-team ${t.player ? 'taken' : ''} ${t.id === hostTeam ? 'host' : ''}`}
                    style={{ ['--team' as string]: t.color }}
                  >
                    <Crest name={t.name} color={t.color} size={20} />
                    <span className="rt-name">{t.name}</span>
                    <span className={`rt-state ${t.player ? 'ok' : ''}`}>
                      {t.id === hostTeam ? (t.ready ? 'Your team · READY' : 'Your team · NOT READY') : t.player ? `${t.player} · ${t.ready ? 'READY' : 'NOT READY'}` : botSeat ? 'Open · bot if empty' : 'Open · host if empty'}
                    </span>
                  </div>
                );
              })}
            </div>

            <button className="btn ghost wide" type="button" style={{ marginTop: 14 }} onClick={() => setBotSettingsOpen(true)}>Configure bots · {botSeats.length} selected</button>
            {botSettingsOpen && <div role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setBotSettingsOpen(false); }} style={{ position: 'fixed', inset: 0, zIndex: 1000, display: 'grid', placeItems: 'center', padding: 16, background: '#020611d9', backdropFilter: 'blur(8px)' }}>
            <section className="card" role="dialog" aria-modal="true" aria-labelledby="bot-settings-title" style={{ width: 'min(100%, 680px)', maxHeight: '90vh', overflow: 'auto' }}>
              <div className="row"><div className="grow"><span className="eyebrow">SEPARATE ROOM SETUP</span><h2 id="bot-settings-title">Bot teams</h2></div><button className="btn small ghost" type="button" onClick={() => setBotSettingsOpen(false)}>Done</button></div>
              <div className="fill-box">
              <div className="eyebrow">Open teams · {openSeats.length}</div>
              <div className="fill-modes">
                {FILL_MODES.map((m) => (
                  <button
                    key={m.id}
                    className={`fill-mode ${fill === m.id ? 'on' : ''}`}
                    onClick={() => setFill(m.id)}
                    aria-pressed={fill === m.id}
                  >
                    <b>{m.name}</b>
                    <span>{m.note}</span>
                  </button>
                ))}
              </div>
              {openSeats.length > 0 && <>
                <p className="bot-seat-explain">Tap an open team to switch between bot and host. A friend can pick any unclaimed franchise; it replaces an open team slot.</p>
                <div className="seat-toggles">
                  {openSeats.map((t) => (
                    <button
                      key={t.id}
                      className={`seat-toggle ${(fill === 'all' || (fill === 'some' && seatBot(t.id))) ? 'bot' : ''}`}
                      onClick={() => toggleSeat(t.id)}
                      aria-pressed={fill === 'all' || (fill === 'some' && seatBot(t.id))}
                    >
                      <Crest name={t.name} color={t.color} size={18} />
                      <span>{t.name}</span>
                      <b>{fill === 'all' || (fill === 'some' && seatBot(t.id)) ? 'Bot' : 'Host'}</b>
                    </button>
                  ))}
                </div>
              </>}
              <p className="tiny muted">
                {pendingPlayers > 0
                  ? 'A friend has joined but has not picked a team yet.'
                  : fill === 'none'
                    ? 'You bid for every team that no friend picked. No team is left without a bidder.'
                    : `${botSeats.length} open team${botSeats.length === 1 ? '' : 's'} will be bot${botSeats.length === 1 ? '' : 's'}.`}
              </p>
              </div>
            </section>
            </div>}

            <button
              className="btn ghost wide"
              style={{ marginTop: 14 }}
              onClick={() => hostRef.current?.setReady(hostTeam, !hostSeats[hostTeam]?.ready)}
              disabled={reconnecting}
              aria-pressed={Boolean(hostSeats[hostTeam]?.ready)}
            >
              {hostSeats[hostTeam]?.ready ? '✓ You are ready · tap to undo' : 'Mark yourself ready'}
            </button>
            <button
              className="btn primary wide"
              style={{ marginTop: 10 }}
              onClick={startHosted}
              disabled={pendingPlayers > 0 || reconnecting || !allPlayersReady}
            >
              {pendingPlayers > 0
                ? `Waiting for ${pendingPlayers} player${pendingPlayers === 1 ? '' : 's'} to pick a team`
                : !allPlayersReady
                  ? 'Waiting for every player to be ready'
                  : botSeats.length > 0
                    ? `Start the auction · ${botSeats.length} bot${botSeats.length === 1 ? '' : 's'}`
                    : 'Start the auction'}
            </button>
            <button className="btn ghost wide" style={{ marginTop: 10 }} onClick={cancelHost}>
              Cancel room
            </button>
            {roomMsg && (
              <div className="error" style={{ marginTop: 10 }}>
                {roomMsg}
              </div>
            )}
          </div>
        </div>
      )}

      {!state && net?.role === 'guest' && (
        <div className="lobby">
          {lobby?.awaitingApproval ? (
            <div className="card onboard">
              <span className="pill gold">Room {net.code}</span>
              <h2 className="onboard-title">Waiting for host approval</h2>
              <p className="small muted">Ask the host to approve {net.name}. The room code and name do not verify identity.</p>
              <button className="btn ghost wide" onClick={restart}>Leave room</button>
            </div>
          ) : lobby && (lobby.me === null || changing) ? (
            <div className="card onboard">
              <span className="pill gold">Room {net.code}</span>
              <h2 className="onboard-title">{changing ? 'Change your team' : 'Choose your team'}</h2>
              <p className="small muted">
                {net.name}, pick any IPL team not already taken by a player. A new franchise replaces one open team slot; the total number of teams stays the same.
              </p>
              <div className="guest-choice-heading"><strong>Choose your franchise</strong><span>{lobby.teams.filter((t) => !t.player).length} open {lobby.teams.filter((t) => !t.player).length === 1 ? 'slot' : 'slots'}</span></div>
              {lobby.teams.some((team) => typeof team.preset === 'number' && team.preset >= 0) ? <div className="room-teams pick guest-available">{TEAM_PRESETS.map((preset, id) => {
                const seat = lobby.teams.find((team) => team.preset === id);
                const mine = seat?.id === lobby.me;
                const taken = Boolean(seat?.player && !mine);
                const full = !seat && lobby.me === null && lobby.teams.every((team) => team.player);
                return <button key={id} type="button" className={`room-team ${taken || full ? 'taken' : 'free'} ${mine ? 'mine' : ''}`} style={{ '--team': seat?.color ?? preset.color } as React.CSSProperties} disabled={taken || full || reconnecting} onClick={() => mine ? setChanging(false) : pickFranchise(id)}><Crest name={seat?.name ?? preset.name} color={seat?.color ?? preset.color} size={22} /><span className="rt-name">{seat?.name ?? preset.name}</span><span className={`rt-state ${taken || full ? '' : 'ok'}`}>{mine ? 'Yours' : taken ? 'TAKEN' : full ? 'Room full' : 'Choose'}</span></button>;
              })}{lobby.teams.filter((team) => typeof team.preset !== 'number' || team.preset < 0).map((team) => {
                const mine = team.id === lobby.me;
                const taken = Boolean(team.player && !mine);
                return <button key={`custom-${team.id}`} type="button" className={`room-team ${taken ? 'taken' : 'free'} ${mine ? 'mine' : ''}`} style={{ '--team': team.color } as React.CSSProperties} disabled={taken || reconnecting} onClick={() => mine ? setChanging(false) : pickTeam(team.id)}><Crest name={team.name} color={team.color} size={22} /><span className="rt-name">{team.name}</span><span className={`rt-state ${taken ? '' : 'ok'}`}>{mine ? 'Yours' : taken ? 'TAKEN' : 'Choose'}</span></button>;
              })}</div> : <div className="room-teams pick guest-available">{lobby.teams.map((t) => {
                const mine = t.id === lobby.me;
                return <button key={t.id} type="button" className={`room-team ${t.player && !mine ? 'taken' : 'free'} ${mine ? 'mine' : ''}`} style={{ '--team': t.color } as React.CSSProperties} disabled={Boolean(t.player && !mine) || reconnecting} onClick={() => mine ? setChanging(false) : pickTeam(t.id)}><Crest name={t.name} color={t.color} size={22} /><span className="rt-name">{t.name}</span><span className={`rt-state ${t.player && !mine ? '' : 'ok'}`}>{mine ? 'Yours' : t.player && !mine ? 'TAKEN' : 'Choose'}</span></button>;
              })}</div>}
              {changing && (
                <button className="btn primary wide" style={{ marginTop: 12 }} onClick={() => setChanging(false)}>
                  Keep my team
                </button>
              )}
              <button className="btn ghost wide" style={{ marginTop: 12 }} onClick={restart}>
                Leave room
              </button>
              {roomMsg && (
                <div className="error" style={{ marginTop: 10 }}>
                  {roomMsg}
                </div>
              )}
            </div>
          ) : (
            <div className="card onboard">
              <span className="pill gold">Room {net.code}</span>
              {lobby && lobby.me !== null && lobby.teams[lobby.me] ? (
                <>
                  <div
                    className="lobby-crest"
                    style={{ ['--team' as string]: lobby.teams[lobby.me].color }}
                  >
                    <Crest
                      name={lobby.teams[lobby.me].name}
                      color={lobby.teams[lobby.me].color}
                      size={60}
                    />
                  </div>
                  <h2 className="lobby-title">{lobby.teams[lobby.me].name}</h2>
                  <p className="small muted">You play this team. Mark ready when you are set; the host can start once every player is ready.</p>
                  <button className={`btn ${myLobbyTeam?.ready ? 'primary' : 'ghost'} wide`} style={{ marginTop: 12 }} onClick={() => guestRef.current?.setReady(!myLobbyTeam?.ready)} aria-pressed={Boolean(myLobbyTeam?.ready)}>
                    {myLobbyTeam?.ready ? '✓ You are ready · tap to undo' : 'I am ready'}
                  </button>
                  <button className="btn ghost wide" style={{ marginTop: 12 }} onClick={() => setChanging(true)}>
                    Change team
                  </button>
                </>
              ) : (
                <h2 className="lobby-title">{net.name ? `Welcome, ${net.name}` : 'Joining…'}</h2>
              )}
              <div className="lobby-wait" style={{ marginTop: 12 }}>
                <span className="dot" />
                Waiting for the host
              </div>
              <button className="btn ghost wide" style={{ marginTop: 12 }} onClick={restart}>
                Leave
              </button>
              {roomMsg && (
                <div className="error" style={{ marginTop: 10 }}>
                  {roomMsg}
                </div>
              )}
            </div>
          )}
        </div>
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
        />
      )}

      {net?.role === 'guest' && (state?.phase === 'auction' || state?.phase === 'squads' || state?.phase === 'season') && actionStatus && !reconnecting && <div className={`bid-feedback ${actionStatus.status}`} role={actionStatus.status === 'rejected' ? 'alert' : 'status'}>{actionStatus.message}</div>}
      {waitingApproval && state && <div className="room-reconnect" role="status">Waiting for the host to approve your rejoin. Actions are paused.</div>}
      {net && reconnecting && <div className="room-reconnect" role="status">{net.role === 'host' ? 'A room connection dropped. The game is paused until the player reconnects.' : <>Connection interrupted · reconnecting to the host. Actions are not sent while offline. <button type="button" onClick={restart}>Leave room</button></>}</div>}
      <div className="stage" key={state?.phase ?? 'setup'}>
        <Suspense fallback={<div className="card skeleton-card" role="status" aria-label="Loading the arena"><span className="sr-only">Loading the arena…</span><i /><i /><i /></div>}>
        {state?.phase === 'auction' && (state.mode === 'draft' ? <KeepGiveDraft state={state} update={update} net={net} actionBusy={actionBusy} syncMessage={syncMessage} /> : state.mode === 'roulette' ? <RouletteDraft state={state} update={update} net={net} actionBusy={actionBusy} /> : state.mode === 'duel' ? <DuelAuction state={state} update={update} net={net} actionBusy={actionBusy} syncMessage={syncMessage} /> : <Auction state={state} update={update} net={net} actionBusy={actionBusy} syncMessage={syncMessage} actionFeedback={actionStatus} />)}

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
            onReplay={() => startSeason(state.seed)}
            onNewSeed={() => startSeason(randomSeed())}
            onRematch={rematch}
            onRestart={restart}
            net={net}
          />
        )}
        </Suspense>
      </div>

      {guide && <Guide onClose={closeGuide} />}
    </div>
  );
}
