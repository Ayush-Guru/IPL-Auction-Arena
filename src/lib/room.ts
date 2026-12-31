import { draftChoose } from './draft';
import { finishRouletteRound, startRouletteRound, roulettePlayer } from './roulette';
import { duelBid } from './duel';
import { applyFinalImpact, applyFinalOrder } from './final-prep';
import { RelayPeer, type RelayLink } from './relay';
import type { GameState, MatchPlayback } from '../types';
import { editSealedBid, openBidAmountReason, passLot, placeOpenTotal, submitSealed, undoPassLot } from './auction';
import { guestClockSnapshot, openClockExpired } from './auction-clock';
import { MAX_OVERSEAS_XI, MIN_BOWLING_OPTIONS } from './constants';
import { squadStats, isOverseas } from './squad';
import { playerById } from './players';
import { pauseRoomForOutage, resumeRoomAfterOutage } from './room-pause';
import { TEAM_PRESETS } from '../data/teams';
import type { RoomSettings } from './room-settings';
import { isReaction, type ReactionKind, type RoomReaction } from './reactions';

const PREFIX = 'iplarena26-';
const CODE_CHARS = '0123456789ABCDEFGHJKLMNPQRSTUVWXYZ';

export interface Net {
  role: 'host' | 'guest';
  /** The team number this player controls. -1 until a guest picks a team. */
  me: number;
  name: string;
  code: string;
}

/** One seat in the online lobby. `player` is null while the team is free. */
export interface LobbyTeam {
  id: number;
  name: string;
  color: string;
  player: string | null;
  /** Human player confirmed they are ready to start the room. */
  ready?: boolean;
  /** Canonical IPL franchise, when the host supports choosing outside its initial roster. */
  preset?: number;
  /** The host's permanently occupied manager slot. */
  host?: boolean;
}

export interface TeamDraw {
  assignments: { slot: number; preset: number }[];
  pool: number[];
  startedAt: number;
}

export interface Lobby {
  teams: LobbyTeam[];
  /** Room rules the host set. Every guest sees them; only the host writes. */
  settings?: RoomSettings;
  draw?: TeamDraw;
  /** The team this player owns, or null before a pick. */
  me: number | null;
  /** Players who joined but have not picked a team yet. */
  pending: number;
  /** Host-only requests, or a guest's admission status. Names are not identity proof. */
  requests?: { peer: string; name: string }[];
  awaitingApproval?: boolean;
}

export interface HostRoom {
  role: 'host';
  code: string;
  inviteToken: string;
  broadcast: (state: GameState) => void;
  react: (kind: ReactionKind) => void;
  approve: (peer: string) => void;
  resizeTeams: (teams: { name: string; color: string; preset?: number }[]) => boolean;
  /** Current shared room rules. */
  settings: () => RoomSettings | undefined;
  /** Host-only: change the rules for the whole room before the auction starts. */
  updateSettings: (patch: Partial<RoomSettings>) => boolean;
  pickFranchise: (team: number, preset: number | null) => boolean;
  drawTeams: (assignments: { slot: number; preset: number }[], pool: number[], startedAt: number) => boolean;
  /** Teams that players picked in the lobby. */
  seats: () => { team: number; name: string }[];
  setReady: (team: number, ready: boolean) => void;
  close: () => void;
}

export interface GuestRoom {
  role: 'guest';
  code: string;
  send: (state: GameState) => void;
  react: (kind: ReactionKind) => void;
  pick: (team: number) => void;
  pickFranchise: (preset: number | null) => void;
  setReady: (ready: boolean) => void;
  retry: () => void;
  leave: () => void;
}

function makeInviteToken(): string {
  try { const bytes = new Uint8Array(16); crypto.getRandomValues(bytes); return [...bytes].map((value) => value.toString(16).padStart(2, '0')).join(''); }
  catch { return Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2); }
}

function makeCode(): string {
  let code = '';
  for (let i = 0; i < 4; i++) code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  return code;
}

/** Guests see only their own bid and bids already opened by the host. */
export function forGuests(s: GameState, seat?: number): GameState {
  if (s.mode === 'duel' && !s.duelResults) {
    const bids: NonNullable<GameState['duelBids']> = {};
    Object.keys(s.duelBids ?? {}).forEach(k => { const id = Number(k); bids[id] = id === seat ? s.duelBids![id] : null; });
    return { ...s, duelBids: bids };
  }
  if (s.mode !== 'sealed' || s.revealed) return s;
  const opened = s.sealedRevealOrder?.slice(0, s.sealedRevealCount ?? 0) ?? [];
  const hidden: Record<number, number> = {};
  Object.keys(s.sealedBids).forEach((k) => {
    const id = Number(k);
    hidden[id] = id === seat || opened.includes(id) ? s.sealedBids[id] : -1;
  });
  return { ...s, sealedBids: hidden, sealedRevealOrder: s.sealedRevealOrder ? opened : undefined };
}

/** Apply only a valid open-auction bid or pass for the connected seat. */
export function applyOpenGuestAction(base: GameState, seat: number, incoming: GameState): GameState {
  if (base.mode !== 'open' || base.phase !== 'auction' || openClockExpired(base)) return base;
  if (incoming.undoPassRequest) {
    const request = incoming.undoPassRequest;
    if (request.teamId !== seat || request.lotIndex !== base.lotIndex || request.generation !== (base.passUndoGeneration?.[seat] ?? 0)) return base;
    return undoPassLot(base, seat);
  }
  if (!base.passed.includes(seat) && Array.isArray(incoming.passed) && incoming.passed.includes(seat)) return passLot(base, seat);
  const amount = incoming.bid;
  if (incoming.bidder !== seat || typeof amount !== 'number' || !Number.isFinite(amount)) return base;
  return placeOpenTotal(base, seat, amount);
}

/** Apply only the connected seat's valid sealed action to the host's state. */
export function applySealedGuestAction(base: GameState, seat: number, incoming: GameState): GameState {
  if (base.mode !== 'sealed' || base.phase !== 'auction' || base.revealed || base.sealedRevealOrder) return base;
  const mine = incoming.sealedBids?.[seat];
  if (typeof mine === 'number' && mine > 0 && mine !== base.sealedBids[seat]) return submitSealed(base, seat, mine);
  const editing = Array.isArray(incoming.sealedEditing) && incoming.sealedEditing.includes(seat);
  if (editing !== Boolean(base.sealedEditing?.includes(seat))) return editSealedBid(base, seat, editing);
  if (!base.passed.includes(seat) && Array.isArray(incoming.passed) && incoming.passed.includes(seat) && base.sealedBids[seat] === undefined) return passLot(base, seat);
  return base;
}

/** Validate the same XI and impact rules shown in the squad picker. */
export function applyLineupGuestAction(base: GameState, seat: number, incoming: GameState): GameState {
  if (base.roomPausedAt !== undefined || base.phase !== 'squads' || !base.squads[seat]) return base;
  const selection = incoming.lineups?.[seat];
  const roster = base.squads[seat];
  const roulette = base.mode === 'roulette';
  if (!selection || !Array.isArray(selection.xi) || selection.xi.length !== 11 || new Set(selection.xi).size !== 11 ||
      selection.xi.some(id => typeof id !== 'string' || !roster.includes(id)) ||
      (roulette ? selection.impact !== null : typeof selection.impact !== 'string' || !roster.includes(selection.impact) || selection.xi.includes(selection.impact))) return base;
  const stats = roulette ? (() => { const players = selection.xi.map(roulettePlayer); return { keepers: players.some(player => player.role === 'Wicketkeeper'), bowling: players.filter(player => player.role === 'Bowler' || player.role === 'All-rounder').length, overseas: players.filter(player => player.country !== 'India').length }; })() : squadStats(selection.xi);
  if (!stats.keepers || stats.bowling < MIN_BOWLING_OPTIONS || stats.overseas > MAX_OVERSEAS_XI ||
      (!roulette && stats.overseas >= MAX_OVERSEAS_XI && isOverseas(playerById(selection.impact!)))) return base;
  if (roulette) {
    const roles = selection.xi.map(roulettePlayer).reduce<Record<string, number>>((counts, player) => { counts[player.role] = (counts[player.role] ?? 0) + 1; return counts; }, {});
    if (roles.Batter !== 4 || roles.Bowler !== 4 || roles['All-rounder'] !== 2 || roles.Wicketkeeper !== 1) return base;
  }
  const existing = base.lineups[seat];
  if (existing?.impact === selection.impact && existing.xi.every((id, i) => id === selection.xi[i])) return base;
  return { ...base, lineups: base.lineups.map((lineup, i) => i === seat ? { xi: [...selection.xi], impact: selection.impact } : lineup) };
}

/** Only the connected seat may make its own current-turn draft choice. */
export function applyDraftGuestAction(base: GameState, seat: number, incoming: GameState): GameState {
  const action = incoming.draftChoice;
  if (base.mode !== 'draft' || !action || action.teamId !== seat || action.lotIndex !== base.lotIndex || incoming.lotIndex !== base.lotIndex || typeof action.playerId !== 'string') return base;
  return draftChoose(base, seat, action.playerId);
}

/** Validate a Roulette pick against the connected seat's current franchise/role spin. */
export function applyRouletteGuestAction(base: GameState, seat: number, incoming: GameState): GameState {
  const start = incoming.rouletteStart;
  if (start && start.teamId === seat && start.pickIndex === base.history.length) return startRouletteRound(base, seat);
  const action = incoming.rouletteChoice;
  if (base.mode !== 'roulette' || base.roomPausedAt !== undefined || !action || action.teamId !== seat || base.rouletteTurn !== seat || base.phase !== 'auction') return base;
  if (!base.rouletteRound || typeof action.playerId !== 'string' || base.rouletteRound.franchise !== action.franchise || base.rouletteRound.role !== action.role) return base;
  return finishRouletteRound(base, action.playerId);
}

/** Only accept this connected seat's current-round Duel bid. */
export function applyDuelGuestAction(base: GameState, seat: number, incoming: GameState): GameState {
  if (base.mode !== 'duel' || base.phase !== 'auction' || base.duelResults || incoming.lotIndex !== base.lotIndex) return base;
  const bid = incoming.duelBids?.[seat];
  if (!bid || typeof bid.playerId !== 'string' || typeof bid.amount !== 'number') return base;
  return duelBid(base, seat, bid.playerId, bid.amount);
}

function errText(err: unknown): string {
  const t = String((err as { type?: string })?.type ?? err);
  if (t.includes('unavailable-id')) return 'That room code is taken. Try again.';
  if (t.includes('peer-unavailable')) return 'No room with that code. Check the code and try again.';
  if (t.includes('network') || t.includes('server')) return 'Cannot reach the room server. Check the internet.';
  return 'Room connection failed.';
}

function cleanName(raw: unknown): string {
  return String(raw ?? '').trim().slice(0, 18);
}

/** Playback-only changes must not resend the entire season and ball-by-ball history. */
export function playbackOnly(previous: GameState | null, next: GameState): boolean {
  if (!previous || previous.phase !== 'season' || next.phase !== 'season' || !next.matchPlayback) return false;
  const keys = new Set([...Object.keys(previous), ...Object.keys(next)]);
  return [...keys].every(key => key === 'matchPlayback' || previous[key as keyof GameState] === next[key as keyof GameState]);
}

/**
 * The host owns the true game state and sends it to every guest.
 * The host picks only their own team. Every player picks their own team in the
 * lobby, and the host cannot hand out a team on someone else's behalf.
 */
export function createHost(
  teams: { name: string; color: string; preset?: number }[],
  handlers: {
    hostTeam: number;
    hostName: string;
    requireApproval?: boolean;
    /** New lobby mode: manager slots are claimed on join before a franchise is selected. */
    assignSlotsOnJoin?: boolean;
    clearTeamOnLeave?: boolean;
    onLobby: (l: Lobby) => void;
    onState: (s: GameState) => void;
    onError: (msg: string) => void;
    onStatus?: (status: 'connected' | 'reconnecting') => void;
    onConnectionChange?: (team: number, name: string, connected: boolean) => void;
    onReaction?: (reaction: RoomReaction) => void;
    onFranchiseChange?: (seat: number, preset: number | null) => void;
    /** Rules to broadcast with every lobby snapshot. */
    settings?: RoomSettings;
    /** Taking over a live room: keep the code, never open a different room. */
    strictCode?: boolean;
  },
  session?: { code?: string; inviteToken?: string; state?: GameState | null; seats?: { team: number; name: string }[] },
  makePeer: (id?: string) => RelayPeer = (id) => new RelayPeer(id!, true),
): Promise<HostRoom> {
  return new Promise((resolve, reject) => {
    let attempt = 0;
    const inviteToken = session?.inviteToken || makeInviteToken();
    const wanted = session?.code && /^(?:\d{8}|\d{6}|[A-Z0-9]{4})$/i.test(session.code) ? session.code.toUpperCase() : '';

    const attemptCreate = () => {
      // A host reload keeps the room code. If the old peer still holds it, wait and retry.
      const limit = handlers.strictCode ? 2 : 4;
      const code = wanted && attempt <= limit ? wanted : makeCode();
      const peer = makePeer(PREFIX + code);
      let opened = false;
      const hostTimer = setTimeout(() => {
        if (opened) return;
        peer.destroy();
        const message = 'Could not open the room server. Check your connection and try again.';
        handlers.onError(message);
        reject(new Error(message));
      }, 20000);
      const conns = new Map<string, RelayLink>();
      const names = new Map<string, string>();
      const claims = new Map<string, { team: number; name: string }>();
      const disconnected = new Map<number, string>();
      let transportOnline = true;
      const readyTeams = new Set<number>();
      const approved = new Set<string>();
      const mayEnter = (id: string) => !handlers.requireApproval || approved.has(id);
      // Teams that guests picked before a reload, so they can take them back.
      const lastSeat = new Map<string, number>((session?.seats ?? []).map((seat) => [seat.name, seat.team]));
      let version = 0;
      let current: GameState | null = session?.state ?? null;
      const lastReaction = new Map<number, number>();
      let teamDraw: TeamDraw | undefined;
      let roomSettings: RoomSettings | undefined = handlers.settings ? { ...handlers.settings } : undefined;

      const takenTeams = () => {
        const taken = new Map<number, string>();
        taken.set(handlers.hostTeam, handlers.hostName || 'Host');
        claims.forEach((c) => taken.set(c.team, c.name));
        return taken;
      };
      const takenFranchises = () => new Map<number, number>(teams.flatMap((team, seat) => Number.isInteger(team.preset) && (team.preset as number) >= 0 ? [[team.preset as number, seat] as [number, number]] : []));

      const lobbyFor = (peerId: string): Lobby => {
        const taken = takenTeams();
        return {
          ...(teamDraw ? { draw: teamDraw } : {}),
          ...(roomSettings ? { settings: roomSettings } : {}),
          teams: teams.map((t, i) => ({
            id: i,
            name: Number.isInteger(t.preset) && (t.preset as number) >= 0 ? t.name : '',
            color: Number.isInteger(t.preset) && (t.preset as number) >= 0 ? t.color : '#718096',
            player: taken.get(i) ?? null,
            ready: readyTeams.has(i),
            preset: Number.isInteger(t.preset) && (t.preset as number) >= 0 ? t.preset : undefined,
            host: i === handlers.hostTeam,
          })),
          me: claims.get(peerId)?.team ?? null,
          pending: [...conns.keys()].filter((id) => !claims.has(id)).length,
          ...(peerId === '' ? { requests: [...names.entries()].filter(([id]) => !mayEnter(id)).map(([peer, name]) => ({ peer, name })) } : { awaitingApproval: !mayEnter(peerId) }),
        };
      };

      const pushLobby = () => {
        handlers.onLobby(lobbyFor(''));
        const payload = (id: string) => JSON.stringify({ t: 'lobby', lobby: lobbyFor(id) });
        conns.forEach((c, id) => {
          if (c.open) c.send(payload(id));
        });
      };

      const sendState = (conn: RelayLink) => {
        if (!current || !conn.open || !claims.has(conn.peer)) return;
        conn.send(JSON.stringify({ t: 'state', v: version, hostNow: Date.now(), state: forGuests(current, claims.get(conn.peer)?.team) }));
      };

      const broadcast = (s: GameState) => {
        if (current === s) return;
        const onlyPlayback = playbackOnly(current, s);
        current = s;
        version++;
        conns.forEach((c) => {
          if (!c.open || !claims.has(c.peer)) return;
          c.send(onlyPlayback
            ? JSON.stringify({ t: 'playback', v: version, playback: s.matchPlayback })
            : JSON.stringify({ t: 'state', v: version, hostNow: Date.now(), state: forGuests(s, claims.get(c.peer)?.team) }));
        });
      };

      const relayReaction = (team: number, kind: unknown) => {
        if (!current || !current.teams[team] || !isReaction(kind)) return;
        const at = Date.now();
        if (at - (lastReaction.get(team) ?? 0) < 1200) return;
        lastReaction.set(team, at);
        const reaction: RoomReaction = { team, kind, at };
        handlers.onReaction?.(reaction);
        conns.forEach((conn) => {
          if (conn.open && claims.has(conn.peer)) conn.send(JSON.stringify({ t: 'reaction', reaction }));
        });
      };

      const freeTeam = () => {
        const taken = takenTeams();
        for (let i = 0; i < teams.length; i += 1) if (!taken.has(i)) return i;
        return -1;
      };

      const finishHello = (conn: RelayLink) => {
        const who = names.get(conn.peer);
        if (!who || !mayEnter(conn.peer)) return;
        let reclaimedSeat = false;
        if (!claims.has(conn.peer)) {
          const back = lastSeat.get(who);
          if (back !== undefined && back < teams.length && !takenTeams().has(back)) {
            claims.set(conn.peer, { team: back, name: who });
            reclaimedSeat = true;
          } else if (handlers.assignSlotsOnJoin && !current && !teamDraw) {
            const free = freeTeam();
            if (free >= 0) { claims.set(conn.peer, { team: free, name: who }); lastSeat.set(who, free); }
          }
        }
        let sentResumedState = false;
        if (reclaimedSeat) {
          const seat = claims.get(conn.peer)!.team;
          if (disconnected.delete(seat)) handlers.onConnectionChange?.(seat, who, true);
        }
        if (current?.roomPausedAt !== undefined && reclaimedSeat && transportOnline && disconnected.size === 0) {
          const resumed = resumeRoomAfterOutage(current);
          broadcast(resumed);
          handlers.onState(resumed);
          handlers.onStatus?.('connected');
          sentResumedState = true;
        }
        conn.send(JSON.stringify({ t: 'lobby', lobby: lobbyFor(conn.peer) }));
        if (current && !claims.has(conn.peer)) {
          conn.send(JSON.stringify({ t: 'deny', reason: 'The auction has already started. Ask the host to start a new room and wait until you pick a team.', lobby: lobbyFor(conn.peer) }));
        } else if (teamDraw && !claims.has(conn.peer)) {
          conn.send(JSON.stringify({ t: 'deny', reason: 'The team draw has started. Wait for the next room to choose a team.', lobby: lobbyFor(conn.peer) }));
        } else if (!current && freeTeam() < 0 && !claims.has(conn.peer)) {
          conn.send(JSON.stringify({ t: 'deny', reason: 'Every team is taken. Ask the host to make room for you.', lobby: lobbyFor(conn.peer) }));
        }
        if (!sentResumedState) sendState(conn);
        pushLobby();
      };

      peer.on('open', () => {
        opened = true;
        clearTimeout(hostTimer);
        resolve({
          role: 'host',
          code,
          inviteToken,
          broadcast,
          react: (kind) => relayReaction(handlers.hostTeam, kind),
          approve: (id) => { const conn = conns.get(id); if (conn?.open && names.has(id)) { approved.add(id); finishHello(conn); } },
          settings: () => (roomSettings ? { ...roomSettings } : undefined),
          updateSettings: (patch) => {
            if (current || teamDraw) return false;
            roomSettings = { ...(roomSettings ?? ({} as RoomSettings)), ...patch };
            pushLobby();
            return true;
          },
          resizeTeams: (nextTeams) => {
            if (current || teamDraw || nextTeams.length < 2 || nextTeams.length > TEAM_PRESETS.length) return false;
            if ([...claims.values()].some((claim) => claim.team >= nextTeams.length)) return false;
            teams.splice(0, teams.length, ...nextTeams);
            readyTeams.forEach((team) => { if (team >= teams.length) readyTeams.delete(team); });
            pushLobby();
            return true;
          },
          pickFranchise: (seat, preset) => {
            if (current || teamDraw || !Number.isInteger(seat) || seat < 0 || seat >= teams.length || (seat !== handlers.hostTeam && ![...claims.values()].some((claim) => claim.team === seat))) return false;
            if (preset !== null && (!Number.isInteger(preset) || preset < 0 || preset >= TEAM_PRESETS.length)) return false;
            if (preset !== null) {
              const occupiedBy = takenFranchises().get(preset);
              if (occupiedBy !== undefined && occupiedBy !== seat) return false;
              const franchise = TEAM_PRESETS[preset];
              teams[seat] = { name: franchise.name, color: franchise.color, preset };
            } else teams[seat] = { name: '', color: '#718096', preset: undefined };
            handlers.onFranchiseChange?.(seat, preset);
            pushLobby();
            return true;
          },
          drawTeams: (assignments, pool, startedAt) => {
            if (current || teamDraw) return false;
            const slots = new Set<number>();
            const presets = new Set<number>();
            const chosen = new Set([...takenFranchises().keys()]);
            const missing = new Set(teams.flatMap((team, slot) => !Number.isInteger(team.preset) || (team.preset as number) < 0 ? [slot] : []));
            for (const assignment of assignments) {
              if (!Number.isInteger(assignment.slot) || assignment.slot < 0 || assignment.slot >= teams.length || !missing.has(assignment.slot) || !Number.isInteger(assignment.preset) || assignment.preset < 0 || assignment.preset >= TEAM_PRESETS.length || chosen.has(assignment.preset) || slots.has(assignment.slot) || presets.has(assignment.preset)) return false;
              slots.add(assignment.slot); presets.add(assignment.preset);
            }
            if (slots.size !== missing.size || !Number.isFinite(startedAt)) return false;
            teamDraw = { assignments: assignments.map((a) => ({ ...a })), pool: [...pool], startedAt };
            assignments.forEach(({ slot, preset }) => { const franchise = TEAM_PRESETS[preset]; teams[slot] = { name: franchise.name, color: franchise.color, preset }; handlers.onFranchiseChange?.(slot, preset); });
            pushLobby();
            return true;
          },
          seats: () => [...claims.values()].map((c) => ({ team: c.team, name: c.name })),

          setReady: (team, ready) => { if (Number.isInteger(team) && team >= 0 && team < teams.length && (team === handlers.hostTeam || [...claims.values()].some((claim) => claim.team === team))) { if (ready) readyTeams.add(team); else readyTeams.delete(team); pushLobby(); } },
          close: () => peer.destroy(),
        });
        pushLobby();
        // Put the reopened host back on the auction screen at once.
        if (current) handlers.onState(current);
      });

      peer.on('connection', (conn) => {
        conn.on('open', () => {
          conns.set(conn.peer, conn);
          conn.send(JSON.stringify({ t: 'lobby', lobby: lobbyFor(conn.peer) }));
          sendState(conn);
          pushLobby();
        });

        conn.on('data', (raw: unknown) => {
          let msg: {
            t?: string;
            v?: number;
            name?: string;
            inviteToken?: string;
            team?: number;
            preset?: number | null;
            ready?: boolean;
            state?: GameState;
            actionId?: number;
            kind?: unknown;
          };
          try {
            msg = typeof raw === 'string' ? JSON.parse(raw) : (raw as typeof msg);
          } catch {
            return;
          }

          if (msg?.t === 'resync') { sendState(conn); return; }

          if (msg?.t === 'hello') {
            const name = cleanName(msg.name) || 'Player';
            // A request is approved for this connection and displayed name only.
            if (names.has(conn.peer) && names.get(conn.peer) !== name) return;
            names.set(conn.peer, name);
            if (msg.inviteToken && msg.inviteToken === inviteToken) approved.add(conn.peer);
            if (mayEnter(conn.peer)) finishHello(conn);
            else pushLobby();
            return;
          }

          if (!mayEnter(conn.peer)) return;

          if (msg?.t === 'reaction') {
            const seat = claims.get(conn.peer)?.team;
            if (seat !== undefined) relayReaction(seat, msg.kind);
            return;
          }

          if (msg?.t === 'ready' && typeof msg.ready === 'boolean') {
            const team = claims.get(conn.peer)?.team;
            if (team !== undefined) { if (msg.ready) readyTeams.add(team); else readyTeams.delete(team); pushLobby(); }
            return;
          }

          if (msg?.t === 'pick-franchise') {
            const requested = msg.preset === null ? null : Number(msg.preset);
            const deny = (reason: string) => conn.send(JSON.stringify({ t: 'deny', reason, lobby: lobbyFor(conn.peer) }));
            if (current || teamDraw) { deny('The team draw has started. Team choices are locked.'); return; }
            if (requested !== null && (!Number.isInteger(requested) || requested < 0 || requested >= TEAM_PRESETS.length)) { deny('That franchise cannot be selected.'); return; }
            let seat = claims.get(conn.peer)?.team;
            if (requested === null) {
              if (seat === undefined) { deny('No manager slot is assigned to this connection. Rejoin the room.'); return; }
              teams[seat] = { name: '', color: '#718096', preset: undefined };
              handlers.onFranchiseChange?.(seat, null);
              pushLobby();
              return;
            }
            const existingSeat = takenFranchises().get(requested);
            if (existingSeat !== undefined && existingSeat !== seat) {
              if (!handlers.assignSlotsOnJoin && !takenTeams().has(existingSeat)) seat = existingSeat;
              else { deny('Another player already picked that team. Choose a free one.'); return; }
            }
            if (seat === undefined && !handlers.assignSlotsOnJoin) seat = freeTeam();
            if (seat === undefined || seat < 0) { deny('No manager slot is available in this room.'); return; }
            const franchise = TEAM_PRESETS[requested];
            if (!claims.has(conn.peer)) { const who = names.get(conn.peer) ?? 'Player'; claims.set(conn.peer, { team: seat, name: who }); lastSeat.set(who, seat); }
            teams[seat] = { name: franchise.name, color: franchise.color, preset: requested };
            handlers.onFranchiseChange?.(seat, requested);
            conn.send(JSON.stringify({ t: 'lobby', lobby: lobbyFor(conn.peer) }));
            pushLobby();
            return;
          }

          if (msg?.t === 'pick') {
            const team = Number(msg.team);
            const deny = (reason: string) => {
              conn.send(JSON.stringify({ t: 'deny', reason, lobby: lobbyFor(conn.peer) }));
            };
            if (current) {
              deny('The auction has started. Rejoin using the name you used in the lobby.');
              return;
            }
            if (!Number.isInteger(team) || team < 0 || team >= teams.length) {
              deny('That team is not in this room.');
              return;
            }
            if (team === handlers.hostTeam) {
              deny('The host has that team. Pick a free one.');
              return;
            }
            // A player may move to a free team, but never to a taken one.
            if (takenTeams().has(team)) {
              deny('Another player just took that team. Pick a free one.');
              return;
            }
            const who = names.get(conn.peer) ?? 'Player';
            readyTeams.delete(team);
            claims.set(conn.peer, { team, name: who });
            lastSeat.set(who, team);
            conn.send(JSON.stringify({ t: 'lobby', lobby: lobbyFor(conn.peer) }));
            pushLobby();
            return;
          }

          if (msg?.t !== 'sync' || !msg.state || !current) return;
          const seat = claims.get(conn.peer)?.team;
          const acknowledge = (ok: boolean, reason?: string) => {
            if (typeof msg.actionId === 'number' && conn.open) conn.send(JSON.stringify({ t: 'ack', actionId: msg.actionId, ok, reason, v: version }));
          };
          if (seat === undefined) { acknowledge(false, 'Pick a team before bidding.'); return; }
          if (current.roomPausedAt !== undefined) { sendState(conn); acknowledge(false, 'Host is reconnecting. Wait for the room to resume.'); return; }
          const incoming = msg.state;
          if (msg.v !== version && !(typeof msg.v === 'number' && msg.v < version && incoming.phase === current.phase && incoming.lotIndex === current.lotIndex && (current.phase === 'auction' || current.phase === 'squads' || (current.phase === 'season' && current.season?.finalPrep && incoming.season?.finalPrep?.fixtureId === current.season.finalPrep.fixtureId)))) {
            sendState(conn);
            acknowledge(false, 'Room changed before your action arrived. Check the latest player and try again.');
            return;
          }
          if (incoming.phase !== current.phase || incoming.teams.length !== current.teams.length || incoming.lotIndex !== current.lotIndex) {
            sendState(conn); acknowledge(false, 'The round changed. Check the latest player and try again.'); return;
          }

          // Auction actions are validated against the authoritative state for this seat.
          const base = current;
          if (base.phase === 'auction') {
            const next = base.mode === 'draft' ? applyDraftGuestAction(base, seat, incoming) : base.mode === 'roulette' ? applyRouletteGuestAction(base, seat, incoming) : base.mode === 'duel' ? applyDuelGuestAction(base, seat, incoming) : base.mode === 'sealed' ? applySealedGuestAction(base, seat, incoming) : applyOpenGuestAction(base, seat, incoming);
            if (next === base) {
              sendState(conn);
              const reason = base.mode === 'open' && incoming.bidder === seat && typeof incoming.bid === 'number'
                ? openBidAmountReason(base, seat, incoming.bid) : null;
              acknowledge(false, reason || 'Bid not accepted. Check the current round and try again.');
              return;
            }
            current = next;
            version++;
            handlers.onState(next);
            acknowledge(true);
            conns.forEach((c) => {
              if (c.open && claims.has(c.peer)) c.send(JSON.stringify({ t: 'state', v: version, hostNow: Date.now(), state: forGuests(next, claims.get(c.peer)?.team) }));
            });
            return;
          }
          if (base.phase === 'season') {
            const proposed = Array.isArray(incoming.season?.teams) ? incoming.season.teams.find((team) => team.id === seat)?.xi : undefined;
            const proposedImpact = incoming.season?.teams.find((team) => team.id === seat)?.impact;
            const ordered = applyFinalOrder(base, seat, proposed);
            const next = applyFinalImpact(ordered, seat, proposedImpact);
            if (next === base) { sendState(conn); acknowledge(false, 'Final lineup change not accepted. Check the countdown and try again.'); return; }
            current = next;
            version++;
            handlers.onState(next);
            acknowledge(true);
            conns.forEach((c) => {
              if (c.open && claims.has(c.peer)) c.send(JSON.stringify({ t: 'state', v: version, hostNow: Date.now(), state: forGuests(next, claims.get(c.peer)?.team) }));
            });
            return;
          }
          if (base.phase === 'squads') {
            const next = applyLineupGuestAction(base, seat, incoming);
            if (next === base) { sendState(conn); acknowledge(false, 'Lineup not accepted. Check XI and impact rules, then try again.'); return; }
            current = next;
            version++;
            handlers.onState(next);
            acknowledge(true);
            conns.forEach((c) => {
              if (c.open && claims.has(c.peer)) c.send(JSON.stringify({ t: 'state', v: version, hostNow: Date.now(), state: forGuests(next, claims.get(c.peer)?.team) }));
            });
            return;
          }
          sendState(conn);
          acknowledge(false, 'This action is not available in the current phase.');
        });

        const drop = () => {
          const old = claims.get(conn.peer);
          conns.delete(conn.peer);
          names.delete(conn.peer);
          approved.delete(conn.peer);
          claims.delete(conn.peer);
          // A reconnect may arrive before the old tab's network presence expires.
          // Give the waiting connection its previous seat when the stale one drops.
          if (old && !takenTeams().has(old.team)) {
            const waiting = [...names.entries()].find(([id, name]) => name === old.name && mayEnter(id) && !claims.has(id) && conns.get(id)?.open);
            if (waiting) {
              const [id] = waiting;
              claims.set(id, old);
              const replacement = conns.get(id);
              if (replacement) sendState(replacement);
            } else if (current) {
              disconnected.set(old.team, old.name);
              handlers.onConnectionChange?.(old.team, old.name, false);
              const paused = { ...pauseRoomForOutage(current), notices: [...current.notices, `${old.name} disconnected. The game is paused until they reconnect.`] };
              broadcast(paused);
              handlers.onState(paused);
              handlers.onStatus?.('reconnecting');
            } else if (!current && handlers.clearTeamOnLeave && old.team !== handlers.hostTeam) {
              teams[old.team] = { name: '', color: '#718096', preset: undefined };
              readyTeams.delete(old.team);
              handlers.onFranchiseChange?.(old.team, null);
            }
          }
          pushLobby();
        };
        conn.on('close', drop);
        conn.on('error', drop);
      });

      peer.on('status', (status: 'connected' | 'reconnecting') => {
        transportOnline = status === 'connected';
        const effectiveStatus = transportOnline && disconnected.size === 0 ? 'connected' : 'reconnecting';
        handlers.onStatus?.(effectiveStatus);
        if (!current) return;
        const next = effectiveStatus === 'reconnecting' ? pauseRoomForOutage(current) : resumeRoomAfterOutage(current);
        if (next === current) return;
        // Update the authoritative room immediately, before React can render or
        // an incoming action can race the reconnect callback.
        broadcast(next);
        handlers.onState(next);
      });

      peer.on('error', (err) => {
        clearTimeout(hostTimer);
        const type = String((err as { type?: string })?.type ?? err);
        if (type.includes('unavailable-id') && attempt < (handlers.strictCode ? 2 : 5)) {
          attempt++;
          peer.destroy();
          // Give the room server a moment to free the old peer id.
          setTimeout(attemptCreate, wanted && attempt <= limit ? 1400 : 500);
          return;
        }
        if (handlers.strictCode && wanted) {
          // Someone else already claimed this room. Report it and keep the code free.
          clearTimeout(hostTimer);
          peer.destroy();
          handlers.onError('Another manager already took over this room.');
          reject(new Error('takeover-lost'));
          return;
        }
        if (!opened) peer.destroy();
        handlers.onError(errText(err));
        reject(new Error(errText(err)));
      });
    };

    attemptCreate();
  });
}

/** A guest sends local changes to the host and follows the host snapshots. */
export function joinRoom(
  code: string,
  name: string,
  handlers: {
    onLobby: (l: Lobby) => void;
    onState: (s: GameState) => void;
    onError: (msg: string) => void;
    onDeny: (msg: string, l?: Lobby) => void;
    onClose: () => void;
    onStatus?: (status: 'connected' | 'reconnecting') => void;
    onActionStatus?: (status: 'sending' | 'confirmed' | 'rejected', message: string) => void;
    onReaction?: (reaction: RoomReaction) => void;
    /** The host has been unreachable long enough that another manager may take over. */
    onHostLost?: () => void;
  },
  makePeer: () => RelayPeer = () => new RelayPeer(PREFIX + code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8), false),
  inviteToken = '',
): GuestRoom {
  const peer = makePeer();
  let conn: RelayLink | null = null;
  let version = 0;
  let lastState: GameState | null = null;
  let resyncPending = false;
  let transportReady = true;
  let stopped = false;
  let joined = false;
  let hadGameState = false;
  let awaitingSync = false;
  let joinTimer: ReturnType<typeof setTimeout> | null = null;
  let lostTimer: ReturnType<typeof setTimeout> | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let actionTimer: ReturnType<typeof setTimeout> | null = null;
  let actionId = 0;
  let acceptedVersion: number | null = null;
  const clean = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);

  const room: GuestRoom = {
    role: 'guest',
    react: (kind) => { if (transportReady && conn?.open && isReaction(kind)) conn.send(JSON.stringify({ t: 'reaction', kind })); },
    code: clean,
    send: (s) => {
      if (!transportReady || !conn?.open || awaitingSync) {
        if (s.phase === 'auction' || s.phase === 'squads' || s.phase === 'season') handlers.onActionStatus?.('rejected', 'Not connected to the host. Reconnect before sending your action.');
        return;
      }
      if (s.phase !== 'auction' && s.phase !== 'squads' && s.phase !== 'season') { conn.send(JSON.stringify({ t: 'sync', v: version, state: s })); return; }
      if (actionTimer) { handlers.onActionStatus?.('sending', 'Waiting for the host to confirm your previous action…'); return; }
      const id = ++actionId;
      acceptedVersion = null;
      handlers.onActionStatus?.('sending', 'Sending to host…');
      actionTimer = setTimeout(() => {
        actionTimer = null;
        const message = acceptedVersion !== null ? 'Host accepted, but the latest room state did not arrive. Reconnect and check before retrying.' : s.phase === 'auction' ? 'Confirmation not received. Check your current bid before retrying.' : 'Confirmation not received. Check your current lineup before retrying.';
        acceptedVersion = null;
        handlers.onActionStatus?.('rejected', message);
      }, 8000);
      try { conn.send(JSON.stringify({ t: 'sync', v: version, state: s, actionId: id })); }
      catch { if (actionTimer) clearTimeout(actionTimer); actionTimer = null; handlers.onActionStatus?.('rejected', 'Could not send. Check your connection and try again.'); }
    },
    pick: (team) => {
      if (conn?.open) conn.send(JSON.stringify({ t: 'pick', team }));
    },
    pickFranchise: (preset) => {
      if (conn?.open) conn.send(JSON.stringify({ t: 'pick-franchise', preset }));
    },
    setReady: (ready) => {
      if (conn?.open) conn.send(JSON.stringify({ t: 'ready', ready }));
    },
    retry: () => {
      if (stopped) return;
      handlers.onStatus?.('reconnecting');
      if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
      if (!transportReady) return;
      if (conn?.open) {
        if (hadGameState) conn.send(JSON.stringify({ t: 'resync' }));
        else handlers.onStatus?.('connected');
      } else if (!conn) connect();
    },
    leave: () => {
      stop();
    },
  };

  let tries = 0;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    if (joinTimer) clearTimeout(joinTimer);
    if (lostTimer) clearTimeout(lostTimer);
    if (retryTimer) clearTimeout(retryTimer);
    if (actionTimer) clearTimeout(actionTimer);
    conn?.close();
    peer.destroy();
  };
  const fail = (message: string) => {
    if (stopped) return;
    stop();
    handlers.onError(message);
  };
  // PeerJS can stay silent forever if signaling, ICE or the first lobby message stalls.
  joinTimer = setTimeout(() => fail('Connection timed out. Keep the host room open, check the code, then try again. If it still fails, try another network.'), 20000);

  const connect = () => {
    if (stopped) return;
    const link = peer.connect(PREFIX + clean);
    conn = link;
    link.on('open', () => {
      if (lostTimer) { clearTimeout(lostTimer); lostTimer = null; }
      tries = 0;
      // A reloaded host starts a new version sequence; never compare it to the old link.
      version = 0; lastState = null; resyncPending = false;
      link.send(JSON.stringify({ t: 'hello', name: cleanName(name) || 'Player', inviteToken }));
    });
    link.on('data', (raw) => {
      let msg: { t?: string; v?: number; hostNow?: number; lobby?: Lobby; state?: GameState; playback?: MatchPlayback; reason?: string; actionId?: number; ok?: boolean; reaction?: RoomReaction };
      try {
        msg = typeof raw === 'string' ? JSON.parse(raw) : (raw as typeof msg);
      } catch {
        return;
      }
      if (msg.t === 'reaction' && msg.reaction && isReaction(msg.reaction.kind) && Number.isInteger(msg.reaction.team)) {
        handlers.onReaction?.(msg.reaction);
        return;
      }
      if (msg.t === 'ack' && msg.actionId === actionId && actionTimer) {
        if (msg.ok && typeof msg.v === 'number' && msg.v > version) {
          acceptedVersion = msg.v;
          handlers.onActionStatus?.('sending', 'Host accepted · syncing the latest room…');
          if (!resyncPending) { resyncPending = true; link.send(JSON.stringify({ t: 'resync' })); }
          return;
        }
        clearTimeout(actionTimer); actionTimer = null; acceptedVersion = null;
        handlers.onActionStatus?.(msg.ok ? 'confirmed' : 'rejected', msg.ok ? 'Host confirmed.' : msg.reason || 'Action not accepted. Try again.');
        return;
      }
      if (msg.t === 'full') {
        handlers.onError('This room is full. Every team already has a player.');
        return;
      }
      if (msg.t === 'deny') {
        handlers.onDeny(msg.reason || 'That team is taken. Pick a free one.', msg.lobby);
        return;
      }
      if (msg.t === 'lobby' && msg.lobby) {
        joined = true;
        if (joinTimer) { clearTimeout(joinTimer); joinTimer = null; }
        handlers.onLobby(msg.lobby);
        if (transportReady && !hadGameState && !msg.lobby.awaitingApproval) handlers.onStatus?.('connected');
      }
      if (msg.t === 'state' && msg.state) {
        if (typeof msg.v === 'number' && msg.v < version) return;
        version = msg.v ?? 0;
        resyncPending = false;
        lastState = typeof msg.hostNow === 'number' ? guestClockSnapshot(msg.state, msg.hostNow) : msg.state;
        hadGameState = true;
        awaitingSync = false;
        handlers.onState(lastState);
        if (transportReady) handlers.onStatus?.('connected');
        if (actionTimer && acceptedVersion !== null && version >= acceptedVersion) {
          clearTimeout(actionTimer); actionTimer = null; acceptedVersion = null;
          handlers.onActionStatus?.('confirmed', 'Host confirmed.');
        }
      }
      if (msg.t === 'playback' && msg.playback && lastState && lastState.phase === 'season' && typeof msg.v === 'number' && msg.v > version) {
        if (msg.v !== version + 1 || resyncPending) {
          if (!resyncPending) { resyncPending = true; link.send(JSON.stringify({ t: 'resync' })); }
          return;
        }
        version = msg.v;
        lastState = { ...lastState, matchPlayback: msg.playback };
        handlers.onState(lastState);
      }
    });
    // A short drop should not end the game. The host keeps our seat by now.
    link.on('close', () => {
      if (stopped || conn !== link) return;
      conn = null;
      awaitingSync = hadGameState;
      tries += 1;
      if (actionTimer) { clearTimeout(actionTimer); actionTimer = null; const message = acceptedVersion !== null ? 'Host accepted, but the room disconnected before syncing. Reconnect and check your action.' : 'Disconnected before confirmation. Reconnect and try again.'; acceptedVersion = null; handlers.onActionStatus?.('rejected', message); }
      handlers.onStatus?.('reconnecting');
      // The room outlives its host: after a grace period another manager may claim it.
      if (joined && !lostTimer) {
        lostTimer = setTimeout(() => {
          lostTimer = null;
          if (!stopped && !conn) handlers.onHostLost?.();
        }, 9000);
      }
      // An established room must wait for Realtime to reconnect before
      // attempting another handshake. Retrying while the channel is offline
      // exhausted the budget and sent guests back to setup prematurely.
      if (joined || tries <= 6) {
        if (transportReady && !retryTimer) retryTimer = setTimeout(() => { retryTimer = null; if (!stopped && transportReady && !conn) connect(); }, 1600);
        return;
      }
      fail('Could not connect to the host. Keep their room open and try again.');
    });
    link.on('error', () => {
      if (!stopped && !joined) fail('Could not connect to the host. Keep their room open and try again, or switch networks.');
    });
  };

  peer.on('open', connect);
  peer.on('status', (status: 'connected' | 'reconnecting') => {
    if (stopped) return;
    transportReady = status === 'connected';
    if (!transportReady) {
      handlers.onStatus?.('reconnecting');
      // A formerly open encrypted link cannot safely be assumed current after a
      // channel outage. Re-handshake and reclaim the same seat on recovery.
      conn?.close();
    } else if (conn?.open) {
      if (!hadGameState) handlers.onStatus?.('connected');
      conn.send(JSON.stringify({ t: 'resync' }));
    } else if (joined && !conn && !retryTimer) {
      retryTimer = setTimeout(() => { retryTimer = null; if (!stopped && transportReady && !conn) connect(); }, 0);
    }
  });

  peer.on('error', (err) => {
    if (stopped) return;
    if (!joined) fail(errText(err));
    else handlers.onError(errText(err));
  });

  return room;
}
