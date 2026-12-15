import { draftChoose } from './draft';
import { duelBid } from './duel';
import { applyFinalImpact, applyFinalOrder } from './final-prep';
import { RelayPeer, type RelayLink } from './relay';
import type { GameState } from '../types';
import { editSealedBid, passLot, placeOpenTotal, submitSealed } from './auction';
import { guestClockSnapshot, openClockExpired } from './auction-clock';

const PREFIX = 'iplarena26-';
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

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
}

export interface Lobby {
  teams: LobbyTeam[];
  /** The team this player owns, or null before a pick. */
  me: number | null;
  /** Players who joined but have not picked a team yet. */
  pending: number;
}

export interface HostRoom {
  role: 'host';
  code: string;
  broadcast: (state: GameState) => void;
  /** Teams that players picked in the lobby. */
  seats: () => { team: number; name: string }[];
  close: () => void;
}

export interface GuestRoom {
  role: 'guest';
  code: string;
  send: (state: GameState) => void;
  pick: (team: number) => void;
  leave: () => void;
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

/** Only the connected seat may make its own current-turn draft choice. */
export function applyDraftGuestAction(base: GameState, seat: number, incoming: GameState): GameState {
  const action = incoming.draftChoice;
  if (base.mode !== 'draft' || !action || action.teamId !== seat || action.lotIndex !== base.lotIndex || incoming.lotIndex !== base.lotIndex || typeof action.playerId !== 'string') return base;
  return draftChoose(base, seat, action.playerId);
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

/**
 * The host owns the true game state and sends it to every guest.
 * The host picks only their own team. Every player picks their own team in the
 * lobby, and the host cannot hand out a team on someone else's behalf.
 */
export function createHost(
  teams: { name: string; color: string }[],
  handlers: {
    hostTeam: number;
    hostName: string;
    onLobby: (l: Lobby) => void;
    onState: (s: GameState) => void;
    onError: (msg: string) => void;
  },
  session?: { code?: string; state?: GameState | null; seats?: { team: number; name: string }[] },
  makePeer: (id?: string) => RelayPeer = (id) => new RelayPeer(id!, true),
): Promise<HostRoom> {
  return new Promise((resolve, reject) => {
    let attempt = 0;
    const wanted = session?.code && /^[A-Z0-9]{4}$/i.test(session.code) ? session.code.toUpperCase() : '';

    const attemptCreate = () => {
      // A host reload keeps the room code. If the old peer still holds it, wait and retry.
      const code = wanted && attempt <= 4 ? wanted : makeCode();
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
      // Teams that guests picked before a reload, so they can take them back.
      const lastSeat = new Map<string, number>((session?.seats ?? []).map((seat) => [seat.name, seat.team]));
      let version = 0;
      let current: GameState | null = session?.state ?? null;

      const takenTeams = () => {
        const taken = new Map<number, string>();
        taken.set(handlers.hostTeam, handlers.hostName || 'Host');
        claims.forEach((c) => taken.set(c.team, c.name));
        return taken;
      };

      const lobbyFor = (peerId: string): Lobby => {
        const taken = takenTeams();
        return {
          teams: teams.map((t, i) => ({
            id: i,
            name: t.name,
            color: t.color,
            player: taken.get(i) ?? null,
          })),
          me: claims.get(peerId)?.team ?? null,
          pending: [...conns.keys()].filter((id) => !claims.has(id)).length,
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
        current = s;
        version++;
        conns.forEach((c) => {
          if (c.open && claims.has(c.peer)) c.send(JSON.stringify({ t: 'state', v: version, hostNow: Date.now(), state: forGuests(s, claims.get(c.peer)?.team) }));
        });
      };

      const freeTeam = () => {
        const taken = takenTeams();
        for (let i = 0; i < teams.length; i += 1) if (!taken.has(i)) return i;
        return -1;
      };

      peer.on('open', () => {
        opened = true;
        clearTimeout(hostTimer);
        resolve({
          role: 'host',
          code,
          broadcast,
          seats: () => [...claims.values()].map((c) => ({ team: c.team, name: c.name })),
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
            team?: number;
            state?: GameState;
          };
          try {
            msg = typeof raw === 'string' ? JSON.parse(raw) : (raw as typeof msg);
          } catch {
            return;
          }

          if (msg?.t === 'hello') {
            names.set(conn.peer, cleanName(msg.name) || 'Player');
            const who = names.get(conn.peer)!;
            // A player who reloads or drops for a moment takes their own team back.
            if (!claims.has(conn.peer)) {
              const back = lastSeat.get(who);
              if (back !== undefined && back < teams.length && !takenTeams().has(back)) {
                claims.set(conn.peer, { team: back, name: who });
              }
            }
            conn.send(JSON.stringify({ t: 'lobby', lobby: lobbyFor(conn.peer) }));
            if (current && !claims.has(conn.peer)) {
              conn.send(JSON.stringify({ t: 'deny', reason: 'The auction has already started. Ask the host to start a new room and wait until you pick a team.', lobby: lobbyFor(conn.peer) }));
            } else if (!current && freeTeam() < 0 && !claims.has(conn.peer)) {
              conn.send(JSON.stringify({ t: 'deny', reason: 'Every team is taken. Ask the host to make room for you.', lobby: lobbyFor(conn.peer) }));
            }
            sendState(conn); // resend private seat data after reclaiming a seat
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
            claims.set(conn.peer, { team, name: who });
            lastSeat.set(who, team);
            conn.send(JSON.stringify({ t: 'lobby', lobby: lobbyFor(conn.peer) }));
            pushLobby();
            return;
          }

          if (msg?.t !== 'sync' || !msg.state || !current) return;
          const seat = claims.get(conn.peer)?.team;
          if (seat === undefined) return;
          const incoming = msg.state;
          if (msg.v !== version) {
            conn.send(JSON.stringify({ t: 'state', v: version, hostNow: Date.now(), state: forGuests(current, claims.get(conn.peer)?.team) }));
            return;
          }
          if (incoming.phase !== current.phase || incoming.teams.length !== current.teams.length) return;
          if (incoming.lotIndex !== current.lotIndex) return;
          if (incoming.bidder !== seat && incoming.bidder !== current.bidder) return;

          // Auction actions are validated against the authoritative state for this seat.
          const base = current;
          if (base.phase === 'auction') {
            const next = base.mode === 'draft' ? applyDraftGuestAction(base, seat, incoming) : base.mode === 'duel' ? applyDuelGuestAction(base, seat, incoming) : base.mode === 'sealed' ? applySealedGuestAction(base, seat, incoming) : applyOpenGuestAction(base, seat, incoming);
            if (next === base) { sendState(conn); return; }
            current = next;
            version++;
            handlers.onState(next);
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
            if (next === base) { sendState(conn); return; }
            current = next;
            version++;
            handlers.onState(next);
            conns.forEach((c) => {
              if (c.open && claims.has(c.peer)) c.send(JSON.stringify({ t: 'state', v: version, hostNow: Date.now(), state: forGuests(next, claims.get(c.peer)?.team) }));
            });
            return;
          }
          // Take only what a seat may change, so the host stays the authority.
          const lineups = base.lineups.map((l, i) => {
            if (i !== seat) return l;
            const next = incoming.lineups?.[seat];
            if (!next) return l;
            const squad = base.squads[seat] ?? [];
            const ok =
              next.xi.length === 11 &&
              next.xi.every((id) => squad.includes(id)) &&
              (next.impact === null || squad.includes(next.impact)) &&
              !next.xi.includes(next.impact ?? '');
            return ok ? next : l;
          });

          const merged: GameState = {
            ...base,
            bid: incoming.bid,
            bidder: incoming.bidder,
            passed: incoming.passed,
            lineups,
            log: incoming.log.slice(-60),
          };
          current = merged;
          version++;
          handlers.onState(merged);
          handlers.onLobby(lobbyFor(''));
          conns.forEach((c) => {
            if (c.open && claims.has(c.peer)) c.send(JSON.stringify({ t: 'state', v: version, hostNow: Date.now(), state: forGuests(merged, claims.get(c.peer)?.team) }));
          });
        });

        const drop = () => {
          const old = claims.get(conn.peer);
          conns.delete(conn.peer);
          names.delete(conn.peer);
          claims.delete(conn.peer);
          // A reconnect may arrive before the old tab's network presence expires.
          // Give the waiting connection its previous seat when the stale one drops.
          if (old && !takenTeams().has(old.team)) {
            const waiting = [...names.entries()].find(([id, name]) => name === old.name && !claims.has(id) && conns.get(id)?.open);
            if (waiting) {
              const [id] = waiting;
              claims.set(id, old);
              const replacement = conns.get(id);
              if (replacement) sendState(replacement);
            }
          }
          pushLobby();
        };
        conn.on('close', drop);
        conn.on('error', drop);
      });

      peer.on('error', (err) => {
        clearTimeout(hostTimer);
        const type = String((err as { type?: string })?.type ?? err);
        if (type.includes('unavailable-id') && attempt < 5) {
          attempt++;
          peer.destroy();
          // Give the room server a moment to free the old peer id.
          setTimeout(attemptCreate, wanted && attempt <= 4 ? 1400 : 500);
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
  },
  makePeer: () => RelayPeer = () => new RelayPeer(PREFIX + code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4), false),
): GuestRoom {
  const peer = makePeer();
  let conn: RelayLink | null = null;
  let version = 0;
  let stopped = false;
  let joined = false;
  let joinTimer: ReturnType<typeof setTimeout> | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  const clean = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);

  const room: GuestRoom = {
    role: 'guest',
    code: clean,
    send: (s) => {
      if (conn?.open) conn.send(JSON.stringify({ t: 'sync', v: version, state: s }));
    },
    pick: (team) => {
      if (conn?.open) conn.send(JSON.stringify({ t: 'pick', team }));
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
    if (retryTimer) clearTimeout(retryTimer);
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
      tries = 0;
      handlers.onStatus?.('connected');
      link.send(JSON.stringify({ t: 'hello', name: cleanName(name) || 'Player' }));
    });
    link.on('data', (raw) => {
      let msg: { t?: string; v?: number; hostNow?: number; lobby?: Lobby; state?: GameState; reason?: string };
      try {
        msg = typeof raw === 'string' ? JSON.parse(raw) : (raw as typeof msg);
      } catch {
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
      }
      if (msg.t === 'state' && msg.state) {
        version = msg.v ?? 0;
        handlers.onState(typeof msg.hostNow === 'number' ? guestClockSnapshot(msg.state, msg.hostNow) : msg.state);
      }
    });
    // A short drop should not end the game. The host keeps our seat by now.
    link.on('close', () => {
      if (stopped) return;
      tries += 1;
      handlers.onStatus?.('reconnecting');
      if (tries <= 6) {
        retryTimer = setTimeout(connect, 1600);
        return;
      }
      if (joined) { stop(); handlers.onClose(); }
      else fail('Could not connect to the host. Keep their room open and try again.');
    });
    link.on('error', () => {
      if (!stopped && !joined) fail('Could not connect to the host. Keep their room open and try again, or switch networks.');
    });
  };

  peer.on('open', connect);

  peer.on('error', (err) => {
    if (stopped) return;
    if (!joined) fail(errText(err));
    else handlers.onError(errText(err));
  });

  return room;
}
