import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import type { GameState, Lineup, Match, MatchPlayback } from './types';
import { createGame, type GameOptions } from './lib/auction';
import { pickLineup } from './lib/squad';
import { simulateMatch } from './lib/sim';
import { createSeason, nextFixture, recordMatch } from './lib/season';
import { applyFinalImpact, applyFinalOrder, finalCanStart, startFinalPrep } from './lib/final-prep';
import { randomSeed } from './lib/rng';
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
import {
  createHost,
  joinRoom,
  type GuestRoom,
  type HostRoom,
  type Lobby,
  type Net,
} from './lib/room';
import { Icon } from './components/Icon';
import { Crest } from './components/Crest';
import { Guide } from './components/Guide';
import { Setup } from './screens/Setup';
const KeepGiveDraft = lazy(() => import('./screens/KeepGiveDraft').then((module) => ({ default: module.KeepGiveDraft })));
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
  { id: 'some', name: 'Some bots', note: 'You pick which open teams are bots.' },
  { id: 'none', name: 'No bots', note: 'You bid for every open team on this phone.' },
] as const;

type FillMode = (typeof FILL_MODES)[number]['id'];

function savedName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? '';
  } catch {
    return '';
  }
}

function hashCode(): string {
  const m = window.location.hash.match(/room=([a-z0-9]{4})/i);
  return m ? m[1].toUpperCase() : '';
}

export default function App() {
  const [state, setState] = useState<GameState | null>(() =>
    /room=[a-z0-9]{4}/i.test(window.location.hash) ? null : loadGame(),
  );
  const [net, setNet] = useState<Net | null>(null);
  const [lobby, setLobby] = useState<Lobby | null>(null);
  const [myName] = useState(savedName);
  const [pendingOpts, setPendingOpts] = useState<GameOptions | null>(null);
  const [hostTeam, setHostTeam] = useState(0);
  const [roomMsg, setRoomMsg] = useState('');
  const [reconnecting, setReconnecting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [fill, setFill] = useState<FillMode>('all');
  const [seatBots, setSeatBots] = useState<Record<number, boolean>>({});
  const [changing, setChanging] = useState(false);
  const [startCode] = useState(hashCode);
  const [guide, setGuide] = useState(false);
  const seatsRef = useRef<{ team: number; name: string }[]>([]);
  const hostRef = useRef<HostRoom | null>(null);
  const guestRef = useRef<GuestRoom | null>(null);
  const netRef = useRef<Net | null>(null);
  netRef.current = net;

  useEffect(() => {
    if (state && net?.role !== 'guest') saveGame(state);
  }, [state, net]);

  useEffect(() => {
    if (!state || net?.role !== 'host') return;
    hostRef.current?.broadcast(state);
  }, [state, net]);

  useEffect(() => {
    setSpeechEnabled(!(state?.muted ?? false));
    setSoundEnabled(!(state?.muted ?? false));
  }, [state?.muted]);

  useEffect(() => {
    try {
      if (!hashCode() && !localStorage.getItem(GUIDE_KEY)) setGuide(true);
    } catch {
      /* storage blocked */
    }
  }, []);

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

  const update = useCallback((next: GameState) => {
    if (netRef.current?.role === 'guest') {
      guestRef.current?.send(next);
      return;
    }
    if (netRef.current?.role === 'host') hostRef.current?.broadcast(next);
    setState(next);
  }, []);

  const start = (opts: GameOptions) => setState(createGame(opts));

  const restart = () => {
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
    if (!window.confirm('Start a new auction? The current game will be cleared.')) return;
    clearGame();
    hostRef.current?.close();
    hostRef.current = null;
    setNet(null);
    setLobby(null);
    setPendingOpts(null);
    setState(null);
  };

  /** Reopen the host's last room with the same code and the same game state. */
  const resumeHost = async (session: RoomSession) => {
    setBusy(true);
    setRoomMsg('');
    try {
      const opts = session.opts;
      const room = await createHost(
        opts.teams.map((t, i) => ({ name: t.name || `Team ${i + 1}`, color: t.color })),
        {
          hostTeam: session.team,
          hostName: session.name || 'Host',
          onLobby: setLobby,
          onState: setState,
          onError: (m) => setRoomMsg(m),
        },
        { code: session.code, state: session.state, seats: session.seats },
      );
      hostRef.current = room;
      seatsRef.current = session.seats;
      setPendingOpts(session.state ? null : opts);
      setHostTeam(session.team);
      if (session.state) setState(session.state);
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
    if (net?.role !== 'host') return;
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
    if (!opts) return;
    saveRoomSession({
      code: net.code,
      team: net.me,
      name: net.name,
      opts,
      state: pendingOpts ? null : state,
      // Active controllers remain reserved even if a guest is temporarily offline.
      seats: state?.controllers ? state.teams.flatMap((team, id) => state.controllers?.[id] === 'guest' && team.owner ? [{ team: id, name: team.owner }] : []) : seatsRef.current,
    });
  }, [state, net, pendingOpts]);

  useEffect(() => {
    if (net?.role !== 'host' || !lobby) return;
    seatsRef.current = lobby.teams
      .filter((t) => t.player && t.id !== net.me)
      .map((t) => ({ team: t.id, name: t.player as string }));
  }, [lobby, net]);

  const hostGame = async (opts: GameOptions, team: number) => {
    setBusy(true);
    setRoomMsg('');
    try {
      const hostName = opts.teams[team]?.owner || savedName() || 'Host';
      const room = await createHost(
        opts.teams.map((t, i) => ({ name: t.name || `Team ${i + 1}`, color: t.color })),
        {
          hostTeam: team,
          hostName,
          onLobby: setLobby,
          onState: setState,
          onError: (m) => setRoomMsg(m),
        },
      );
      hostRef.current = room;
      setPendingOpts(opts);
      setHostTeam(team);
      setNet({ role: 'host', me: team, name: hostName, code: room.code });
    } catch {
      /* roomMsg carries the reason */
    } finally {
      setBusy(false);
    }
  };

  const joinGame = (code: string, name: string) => {
    if (busy) return;
    const clean = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
    if (clean.length !== 4) {
      setRoomMsg('A room code has 4 letters or digits.');
      return;
    }
    guestRef.current?.leave();
    guestRef.current = null;
    setBusy(true);
    setRoomMsg('');
    const room = joinRoom(clean, name, {
      onLobby: (l) => {
        setLobby(l);
        setNet({ role: 'guest', me: l.me ?? -1, name, code: clean });
        setBusy(false);
      },
      onState: (s) => {
        setState(s);
        setLobby(null);
        setBusy(false);
      },
      onError: (m) => {
        setRoomMsg(m);
        setBusy(false);
      },
      onDeny: (m, l) => {
        setRoomMsg(m);
        if (l) setLobby(l);
      },
      onStatus: (status) => setReconnecting(status === 'reconnecting'),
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
  };

  const cancelHost = () => {
    clearRoomSession();
    hostRef.current?.close();
    hostRef.current = null;
    setNet(null);
    setLobby(null);
    setPendingOpts(null);
    setRoomMsg('');
  };

  const pickTeam = (team: number) => {
    guestRef.current?.pick(team);
  };

  const seatBot = (team: number) => seatBots[team] !== false;

  const toggleSeat = (team: number) =>
    setSeatBots((prev) => ({ ...prev, [team]: !seatBot(team) }));

  const startHosted = () => {
    if (!pendingOpts || !hostRef.current || (lobby?.pending ?? 0) > 0) return;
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

  const confirmLineup = (teamId: number, lineup: Lineup) => {
    if (!state) return;
    const lineups = [...state.lineups];
    lineups[teamId] = lineup;
    const next = net
      ? { ...state, lineups }
      : { ...state, lineups, selecting: Math.min(state.teams.length, state.selecting + 1) };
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
    lineups[teamId] = pickLineup(state.squads[teamId]);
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
      tournamentFormat: state.tournamentFormat,
      botLevel: state.botLevel,
    });
    update(controllers ? { ...next, controllers } : next);
  };

  const startSeason = (seed: string) => {
    if (!state) return;
    const teams = state.teams.map((team, i) => {
      const lineup = state.lineups[i] ?? pickLineup(state.squads[i]);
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
    const season = createSeason(teams, seed, state.tournamentFormat);
    update({ ...state, phase: 'season', season, seed, playedCount: 0, matchPlayback: { matchId: '', step: 0, view: 'watch', auto: true } });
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
    const match = simulateMatch(season.teams, fixture, season.seed);
    const completed = recordMatch(season, match);
    update({ ...state, season: completed, playedCount: completed.matches.length, matchPlayback: { matchId: match.id, step: 0, view: state.matchPlayback?.view ?? 'watch', auto: state.matchPlayback?.auto ?? true } });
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
    const match = simulateMatch(state.season.teams, fixture, state.season.seed);
    const season = recordMatch(state.season, match);
    update({ ...state, season, playedCount: season.matches.length, matchPlayback: { matchId: match.id, step: 0, view: state.matchPlayback?.view ?? 'watch', auto: state.matchPlayback?.auto ?? true } });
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
      season = recordMatch(season, simulateMatch(season.teams, fixture, season.seed));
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
      ? pendingOpts.teams.map((t, id) => ({ id, name: t.name, color: t.color, player: null as string | null }))
      : []);
  const openSeats = hostSeats.filter((t) => !t.player && t.id !== hostTeam);
  const botSeats = openSeats.filter((t) => (fill === 'none' ? false : fill === 'all' ? true : seatBot(t.id)));
  const myTeam = net ? state?.teams[net.me] : undefined;
  // In a solo game the host plays the team that is not a bot.
  const myTeamId = net ? net.me : Math.max(0, state?.teams.findIndex((t) => !t.bot) ?? 0);
  const headerName = net?.name || state?.teams.find((t) => !t.bot)?.owner || '';
  const waitingCount = lobby ? lobby.teams.filter((t) => t.player).length : 0;
  const pendingPlayers = lobby?.pending ?? 0;

  return (
    <div className={`app ${state?.phase === 'auction' ? 'app-auction' : !state && !net ? 'app-setup' : ''}`}>
      <header className="brand">
        <div className="brand-mark">IPL</div>
        <div className="grow">
          <h1>IPL Auction Arena</h1>
          <div className="sub">
            {net ? `Room ${net.code} · ${net.role === 'host' ? 'host' : reconnecting ? 'reconnecting…' : 'player'}` : 'Auction room · 2026'}
          </div>
        </div>
        {headerName && <span className="me-badge">{headerName}</span>}
        <button
          className="btn small ghost"
          onClick={() => setGuide(true)}
          aria-label="How to play"
          title="How to play"
        >
          <Icon name="help" size={18} />
        </button>
        {state && (
          <button
            className="btn small ghost"
            onClick={() => setState({ ...state, muted: !state.muted })}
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

      {!state && net?.role === 'host' && pendingOpts && (
        <div className="lobby">
          <div className="card onboard">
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
              Keep this screen open. Friends open the link, enter their name, tap Join room and pick a free team. Start only after they have picked. {Math.max(0, waitingCount - 1)} player
              {Math.max(0, waitingCount - 1) === 1 ? '' : 's'} joined.
            </p>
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

            <div className="room-teams">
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
                      {t.id === hostTeam ? 'Your team' : t.player ?? (botSeat ? 'Bot' : 'You')}
                    </span>
                  </div>
                );
              })}
            </div>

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
              {fill === 'some' && openSeats.length > 0 && (
                <div className="seat-toggles">
                  {openSeats.map((t) => (
                    <button
                      key={t.id}
                      className={`seat-toggle ${fill === 'some' && seatBot(t.id) ? 'bot' : ''}`}
                      onClick={() => toggleSeat(t.id)}
                      aria-pressed={seatBot(t.id)}
                    >
                      <Crest name={t.name} color={t.color} size={18} />
                      <span>{t.name}</span>
                      <b>{seatBot(t.id) ? 'Bot' : 'You'}</b>
                    </button>
                  ))}
                </div>
              )}
              <p className="tiny muted">
                {pendingPlayers > 0
                  ? 'A friend has joined but has not picked a team yet.'
                  : fill === 'none'
                    ? 'You bid for every team that no friend picked. No team is left without a bidder.'
                    : `${botSeats.length} open team${botSeats.length === 1 ? '' : 's'} will be bot${botSeats.length === 1 ? '' : 's'}.`}
              </p>
            </div>

            <button
              className="btn primary wide"
              style={{ marginTop: 14 }}
              onClick={startHosted}
              disabled={pendingPlayers > 0}
            >
              {pendingPlayers > 0
                ? `Waiting for ${pendingPlayers} player${pendingPlayers === 1 ? '' : 's'} to pick a team`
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
          {lobby && (lobby.me === null || changing) ? (
            <div className="card onboard">
              <span className="pill gold">Room {net.code}</span>
              <h2 className="onboard-title">{changing ? 'Change your team' : 'Choose your team'}</h2>
              <p className="small muted">
                {net.name}, tap one free team. Two players cannot pick the same team. The host cannot pick a team
                for you.
              </p>
              <div className="tiny muted" style={{ marginTop: 6 }}>
                {lobby.teams.filter((t) => !t.player).length} of {lobby.teams.length} teams still free.
              </div>
              <div className="room-teams pick">
                {lobby.teams.map((t) => {
                  const mine = t.player === net.name && t.player !== null;
                  return (
                    <button
                      key={t.id}
                      className={`room-team ${t.player ? 'taken' : 'free'} ${mine ? 'mine' : ''}`}
                      style={{ ['--team' as string]: t.color }}
                      disabled={Boolean(t.player)}
                      onClick={() => pickTeam(t.id)}
                    >
                      <Crest name={t.name} color={t.color} size={22} />
                      <span className="rt-name">{t.name}</span>
                      <span className={`rt-state ${t.player ? '' : 'ok'}`}>
                        {mine ? 'Yours' : t.player ?? 'Free'}
                      </span>
                    </button>
                  );
                })}
              </div>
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
                  <p className="small muted">You play this team. The host starts the auction when everyone is ready.</p>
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
          onStart={start}
          onHost={hostGame}
          onJoin={joinGame}
          joinError={roomMsg}
          busy={busy}
          initialName={myName}
          initialCode={startCode}
        />
      )}

      {net?.role === 'guest' && reconnecting && <div className="room-reconnect" role="status">Connection interrupted · reconnecting to the host. Bids are not sent while offline.</div>}
      <div className="stage" key={state?.phase ?? 'setup'}>
        <Suspense fallback={<div className="card" role="status">Loading the arena…</div>}>
        {state?.phase === 'auction' && (state.mode === 'draft' ? <KeepGiveDraft state={state} update={update} net={net} /> : state.mode === 'duel' ? <DuelAuction state={state} update={update} net={net} /> : <Auction state={state} update={update} net={net} />)}

        {state?.phase === 'squads' && (
          <Squads
            state={state}
            onConfirm={confirmLineup}
            onStartSeason={() => startSeason(state.seed)}
            onRestart={restart}
            net={net}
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
