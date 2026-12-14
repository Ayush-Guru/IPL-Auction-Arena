import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { GameState } from '../types';
import {
  canOpenBid,
  canSealedBid,
  currentLot,
  currentSet,
  maxBidFor,
  nextOpenBid,
  overseasLeft,
  overseasLimit,
  passLot,
  placeBid,
  priorityOrder,
  revealSealed,
  sealedReady,
  sellLot,
  skipSet,
  submitSealed,
  unsoldLot,
} from '../lib/auction';
import { cr, round2 } from '../lib/format';
import { speak } from '../lib/speech';
import { buzz, playBid, playLot, playOutbid, playSkip, playSold, playTick, playUnsold } from '../lib/sound';
import { PlayerCard } from '../components/PlayerCard';
import { PlayerSheet } from '../components/PlayerSheet';
import { TeamSquad } from '../components/TeamSquad';
import { Crest } from '../components/Crest';
import { POOL_NAMES, playerById } from '../lib/players';
import { isOverseas, squadNeeds, squadStats } from '../lib/squad';
import { SEALED_REVEAL_SECONDS } from '../lib/constants';
import { botBid, botDelay, botSealedBid } from '../lib/bot';
import type { Net } from '../lib/room';

/** Gold and colour chips that fly out of the stamp when your team wins a lot. */
const CONFETTI = Array.from({ length: 18 }, (_, i) => {
  const angle = (Math.PI * 2 * i) / 18;
  const dist = 90 + (i % 5) * 26;
  return {
    x: Math.round(Math.cos(angle) * dist),
    y: Math.round(Math.sin(angle) * dist) + 60,
    r: (i * 47) % 360,
    c: ['#f2c14e', '#ffe9ae', '#4fd1c5', '#ff8a80', '#9fb4ff'][i % 5],
    d: (i % 4) * 60,
  };
});

export function Auction({
  state,
  update,
  net,
}: {
  state: GameState;
  update: (s: GameState) => void;
  net?: Net | null;
}) {
  const mySeat = net ? net.me : null;
  const authority = net?.role !== 'guest';
  // A host may run the teams that no friend picked in the lobby.
  const seatOf = (team: number) => {
    if (state.teams[team]?.bot) return false;
    if (!net) return true;
    if (net.role === 'host') {
      const who = state.controllers?.[team];
      return who ? who === 'host' : team === net.me;
    }
    return team === net.me;
  };
  const [increment, setIncrement] = useState(0.5);
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const [seconds, setSeconds] = useState(state.bidTimer);
  const [sealSeconds, setSealSeconds] = useState(SEALED_REVEAL_SECONDS);
  const [paused, setPaused] = useState(false);
  const [profile, setProfile] = useState(false);
  const [squad, setSquad] = useState<number | null>(null);
  const [flash, setFlash] = useState<{
    kind: 'sold' | 'unsold';
    name: string;
    team?: string;
    price?: number;
    mine?: boolean;
  } | null>(null);
  const [outbid, setOutbid] = useState<{ team: string; price: number } | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  const saidHistory = useRef(state.history.length);
  const saidLot = useRef(state.lotIndex);
  const prevHigh = useRef<{ lot: number; team: number | null }>({ lot: state.lotIndex, team: state.bidder });
  const myBidLot = useRef(-1);
  const saidTick = useRef(-1);
  const lot = currentLot(state);
  const overseasCap = overseasLimit(state);

  const lotKey = `${state.lotIndex}:${state.bid ?? 'none'}:${state.bidder ?? 'none'}:${state.passed.length}`;

  useEffect(() => {
    if (!flash) return;
    const timer = setTimeout(() => setFlash(null), 1500);
    return () => clearTimeout(timer);
  }, [flash]);

  /**
   * One line per lot: the sale (or the unsold call), then the new player. Both
   * go out together, so the auctioneer can never finish an old name on air.
   */
  useEffect(() => {
    const p = currentLot(state);
    if (!p) return;
    // Only one closed lot belongs to this line. A skipped set closes many at once.
    const oneStep = state.lotIndex === saidLot.current + 1;
    const closed = oneStep && state.history.length > saidHistory.current ? state.history[state.history.length - 1] : null;
    saidHistory.current = state.history.length;
    saidLot.current = state.lotIndex;
    const head = closed
      ? closed.teamId === null
        ? `Unsold. ${playerById(closed.playerId).name} goes back into the pool. `
        : `Sold. ${playerById(closed.playerId).name} to ${state.teams[closed.teamId].name} for ${closed.price} crore. `
      : '';
    if (closed) {
      if (closed.teamId === null) playUnsold();
      else playSold();
      // Your own buy gets a longer buzz.
      if (closed.teamId !== null && seatOf(closed.teamId)) buzz([18, 40, 18, 40, 70]);
    } else {
      playLot();
    }
    speak(
      `${head}Lot ${state.lotIndex + 1}. ${p.name}. ${p.role}. ${p.country}. Base price ${p.basePrice} crore.`,
    );
  }, [state.lotIndex, state.history.length]);

  /** Tell you when a rival leads a lot that you are bidding on. */
  useEffect(() => {
    const prev = prevHigh.current;
    prevHigh.current = { lot: state.lotIndex, team: state.bidder };
    if (prev.lot !== state.lotIndex) {
      setOutbid(null);
      return;
    }
    const high = state.bidder;
    if (high === null) return;
    if (seatOf(high)) {
      setOutbid(null);
      return;
    }
    // Quiet when your team never entered this lot.
    if (myBidLot.current !== state.lotIndex) {
      setOutbid(null);
      return;
    }
    setOutbid({ team: state.teams[high].name, price: state.bid ?? 0 });
    // Only alert when a rival takes the lead from your team.
    if (prev.team === high || prev.team === null || !seatOf(prev.team)) return;
    buzz([25, 45, 25]);
    playOutbid();
  }, [state.bidder, state.bid, state.lotIndex]);

  // A soft tick in the last three seconds keeps the clock in your ears.
  useEffect(() => {
    if (state.mode !== 'open' || seconds <= 0 || seconds > 3) return;
    if (saidTick.current === seconds) return;
    saidTick.current = seconds;
    playTick();
  }, [seconds, state.mode]);

  const clampSell = () => {
    const cur = stateRef.current;
    if (cur.phase !== 'auction' || cur.bidder === null) return;
    const name = cur.teams[cur.bidder].name;
    const price = cur.bid ?? 0;
    const playerName = currentLot(cur)?.name ?? 'Player';
    const next = sellLot(cur);
    if (next === cur) return;
    setFlash({ kind: 'sold', name: playerName, team: name, price, mine: seatOf(cur.bidder) });
    update(next);
  };

  const clampUnsold = () => {
    const cur = stateRef.current;
    if (cur.phase !== 'auction') return;
    const playerName = currentLot(cur)?.name ?? 'Player';
    const next = unsoldLot(cur);
    if (next === cur) return;
    setFlash({ kind: 'unsold', name: playerName });
    update(next);
  };

  // The bid clock restarts after every bid or pass.
  useEffect(() => {
    setSeconds(state.bidTimer);
  }, [lotKey, state.bidTimer, state.lotIndex]);

  // Every phone counts the clock down, so a guest sees the same pressure.
  useEffect(() => {
    if (paused || seconds <= 0) return;
    const timer = setTimeout(() => setSeconds((v) => v - 1), 1000);
    return () => clearTimeout(timer);
  }, [seconds, paused]);

  useEffect(() => {
    if (!authority || paused || seconds > 0 || state.mode !== 'open' || state.phase !== 'auction') return;
    if (stateRef.current.bidder !== null) clampSell();
    else clampUnsold();
  }, [seconds, state.mode, state.phase]);

  // Sealed lots open by themselves after 15 seconds, so a quiet room never stops.
  const sealClock = useRef({ lot: state.lotIndex, at: Date.now() });
  if (sealClock.current.lot !== state.lotIndex) {
    sealClock.current = { lot: state.lotIndex, at: Date.now() };
  }
  const sealLeft = () => SEALED_REVEAL_SECONDS - (Date.now() - sealClock.current.at) / 1000;

  useEffect(() => {
    setSealSeconds(SEALED_REVEAL_SECONDS);
  }, [state.lotIndex, state.mode]);

  useEffect(() => {
    if (state.mode !== 'sealed' || state.revealed || state.phase !== 'auction' || sealSeconds <= 0) return;
    const timer = setTimeout(() => setSealSeconds((v) => v - 1), 1000);
    return () => clearTimeout(timer);
  }, [sealSeconds, state.mode, state.revealed, state.phase]);

  const allSealed = state.mode === 'sealed' && sealedReady(state);

  useEffect(() => {
    if (!authority || state.mode !== 'sealed' || state.revealed || state.phase !== 'auction') return;
    if (!allSealed && sealSeconds > 0) return;
    const lot = state.lotIndex;
    const startAt = sealClock.current.at;
    const timer = setTimeout(() => {
      const cur = stateRef.current;
      if (cur.mode !== 'sealed' || cur.revealed || cur.phase !== 'auction') return;
      // The next lot starts a fresh clock, so a late timer must not close it.
      if (cur.lotIndex !== lot || sealClock.current.lot !== lot || sealClock.current.at !== startAt) return;
      if (!allSealed && sealLeft() > 0) return;
      const next = revealSealed(cur);
      if (next === cur) return;
      update(next);
      if (next.bidder !== null && next.bid !== null) {
        speak(`${next.bid} crore to ${next.teams[next.bidder].name}`, 'bid');
      }
    }, allSealed ? 1500 : 0);
    return () => clearTimeout(timer);
  }, [allSealed, sealSeconds, state.mode, state.revealed, state.phase, state.lotIndex]);

  // The revealed winner is sold after a short look, so the lot cannot wait on a button.
  useEffect(() => {
    if (!authority || state.mode !== 'sealed' || !state.revealed || state.bidder === null || state.phase !== 'auction') return;
    const timer = setTimeout(() => {
      const cur = stateRef.current;
      if (cur.mode !== 'sealed' || !cur.revealed || cur.bidder === null) return;
      const playerName = currentLot(cur)?.name ?? 'Player';
      const winner = cur.teams[cur.bidder].name;
      const price = cur.bid ?? 0;
      const next = sellLot(cur);
      if (next === cur) return;
      setFlash({ kind: 'sold', name: playerName, team: winner, price, mine: seatOf(cur.bidder) });
      update(next);
    }, 3000);
    return () => clearTimeout(timer);
  }, [state.mode, state.revealed, state.lotIndex, state.bidder, state.phase]);

  // Bots answer on their own. Each bot keeps its own timer for the whole lot,
  // so one quick bot cannot win every race and buy the whole set.
  const botGen = useRef(0);
  useEffect(() => {
    if (!authority || state.mode !== 'open' || state.phase !== 'auction') return;
    const gen = ++botGen.current;
    const timers: number[] = [];
    const think = (i: number, delay: number) => {
      timers.push(
        window.setTimeout(() => {
          const cur = stateRef.current;
          if (gen !== botGen.current) return;
          if (cur.phase !== 'auction' || cur.mode !== 'open') return;
          if (!cur.teams[i].bot) return;
          const inc = botBid(cur, i, increment);
          // No bid means this bot is out for this lot. Others can still bid.
          if (inc === null) return;
          const next = placeBid(cur, i, inc);
          if (next === cur) return;
          speak(`${next.bid} crore to ${next.teams[i].name}`, 'bid');
          playBid();
          update(next);
          think(i, botDelay(cur, i) + 250 + ((i * 137) % 400));
        }, delay),
      );
    };
    state.teams.forEach((team, i) => {
      if (!team.bot) return;
      if (!canOpenBid(state, i, increment)) return;
      think(i, botDelay(state, i) + 200 + ((i * 173) % 500));
    });
    return () => {
      botGen.current += 1;
      timers.forEach((t) => window.clearTimeout(t));
    };
  }, [state.lotIndex, state.mode, state.phase, increment]);

  // Bots lock a sealed bid, or pass when the player is too dear.
  useEffect(() => {
    if (!authority || state.mode !== 'sealed' || state.revealed || state.phase !== 'auction') return;
    const timers: number[] = [];
    state.teams.forEach((team, i) => {
      if (!team.bot) return;
      if (state.sealedBids[i] !== undefined) return;
      if (!canSealedBid(state, i)) return;
      timers.push(
        window.setTimeout(() => {
          const cur = stateRef.current;
          if (cur.revealed || cur.sealedBids[i] !== undefined) return;
          const amount = botSealedBid(cur, i);
          const next = amount > 0 ? submitSealed(cur, i, amount) : passLot(cur, i);
          if (next !== cur) update(next);
        }, 600 + ((i * 313) % 1400)),
      );
    });
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [state.mode, state.revealed, state.lotIndex, state.phase, state.passed.length]);

  if (!lot) {
    return (
      <div className="card">
        <p>Loading the next lot…</p>
      </div>
    );
  }

  const highTeam = state.bidder;
  const bidShown = state.bid ?? lot.basePrice;
  const priority = priorityOrder(state);
  const set = currentSet(state);
  const setIndex = set ? state.sets.findIndex((x) => x.from === set.from) : -1;

  const doSkipSet = () => {
    if (!set) return;
    const count = set.to - state.lotIndex;
    if (!window.confirm(`Skip the whole ${set.name} set? ${count} players go unsold.`)) return;
    const next = skipSet(state);
    if (next !== state) update(next);
    playSkip();
    speak(`Host skipped the ${set.name} set.`);
  };

  const doBid = (teamId: number) => {
    const next = placeBid(state, teamId, increment);
    if (next === state) return;
    if (seatOf(teamId)) myBidLot.current = state.lotIndex;
    update(next);
    speak(`${next.bid} crore to ${state.teams[teamId].name}`, 'bid');
    playBid();
    buzz(12);
  };

  const doMax = (teamId: number) => {
    let cur = state;
    if (cur.bid === null) cur = placeBid(cur, teamId, increment);
    const max = maxBidFor(cur, teamId);
    const inc = round2(max - (cur.bid ?? lot.basePrice));
    if (inc > 0) cur = placeBid(cur, teamId, Math.max(increment, inc));
    if (cur === state) return;
    if (seatOf(teamId)) myBidLot.current = state.lotIndex;
    update(cur);
    speak(`${cur.bid} crore to ${state.teams[teamId].name}.`, 'bid');
    playBid();
  };

  const doPass = (teamId: number) => {
    const next = passLot(state, teamId);
    if (next !== state) update(next);
  };

  const doSell = () => {
    if (state.bidder === null) return;
    const winner = state.teams[state.bidder].name;
    const price = state.bid;
    const next = sellLot(state);
    if (next === state) return;
    setFlash({ kind: 'sold', name: lot.name, team: winner, price: price ?? 0, mine: seatOf(state.bidder) });
    update(next);
  };

  const doUnsold = () => {
    const next = unsoldLot(state);
    if (next === state) return;
    setFlash({ kind: 'unsold', name: lot.name });
    update(next);
  };

  const doSealed = (teamId: number) => {
    const raw = Number(drafts[teamId] ?? lot.basePrice);
    const next = submitSealed(state, teamId, raw);
    if (next !== state) {
      update(next);
      setDrafts((d) => ({ ...d, [teamId]: '' }));
    }
  };

  const doReveal = () => {
    const next = revealSealed(state);
    if (next === state) return;
    update(next);
    if (next.bidder !== null && next.bid !== null) {
      speak(`${next.bid} crore to ${next.teams[next.bidder].name}`, 'bid');
    }
  };

  return (
    <div className="auction-stage">
      <div className="broadcast" style={{ order: 1 }}>
        <span className="live-tag">
          <i />
          Live
        </span>
        <span>{state.mode === 'open' ? 'Open bidding' : 'Sealed bids'}</span>
        <span className="broadcast-lot">
          Lot {state.lotIndex + 1} / {state.lots.length}
        </span>
      </div>
      <div className="lot-progress" style={{ order: 2 }} aria-hidden="true">
        <span style={{ width: `${Math.min(100, ((state.lotIndex + 1) / Math.max(1, state.lots.length)) * 100)}%` }} />
      </div>

      {state.mode === 'open' && (
        <div className="bid-clock" style={{ order: 3 }}>
          <span className={`clock-sec ${seconds <= 3 ? 'low' : ''}`}>{seconds}s</span>
          <div className="clock-track">
            <span style={{ width: `${Math.max(0, Math.min(100, (seconds / state.bidTimer) * 100))}%` }} />
          </div>
          <span className="clock-hint">
            {paused ? 'Clock paused' : state.bidder === null ? 'Opening bid' : 'Best bid stands'}
          </span>
          {authority ? (
            <button
              className={`clock-btn ${paused ? 'on' : ''}`}
              onClick={() => setPaused(!paused)}
              aria-pressed={paused}
              aria-label={paused ? 'Resume the clock' : 'Pause the clock'}
            >
              {paused ? 'Resume' : 'Pause'}
            </button>
          ) : (
            <span className="clock-btn on">Live</span>
          )}
        </div>
      )}

      {state.mode === 'sealed' && !state.revealed && (
        <div className="bid-clock sealed-clock" style={{ order: 3 }}>
          <span className={`clock-sec ${sealSeconds <= 5 ? 'low' : ''}`}>{sealSeconds}s</span>
          <div className="clock-track">
            <span
              style={{
                width: `${Math.max(0, Math.min(100, (sealSeconds / SEALED_REVEAL_SECONDS) * 100))}%`,
              }}
            />
          </div>
          <span className="clock-hint">
            {allSealed ? 'All bids locked — opening' : 'Bids open on their own'}
          </span>
        </div>
      )}

      {set && (
        <div className="set-bar" style={{ order: 4 }}>
          <div>
            <div className="set-name">{set.name}</div>
            <div className="tiny muted">
              Set {setIndex + 1} of {state.sets.length} · {set.to - state.lotIndex} players left in this set
            </div>
          </div>
          {authority && (
            <button className="btn small ghost" onClick={doSkipSet}>
              Host: skip set
            </button>
          )}
        </div>
      )}

      <div className="auction-tags" style={{ order: 5 }}>
        <span className="pill">{state.showRatings ? 'Ratings on' : 'Blind mode'}</span>
        <span className="pill">
          Bots: {state.botLevel === 'easy' ? 'Easy' : state.botLevel === 'normal' ? 'Normal' : 'Hard'}
        </span>
        {state.pool !== 'mixed' && <span className="pill gold">{POOL_NAMES[state.pool]}</span>}
      </div>

      <div className="order-banner" style={{ order: 8 }} aria-label="Auction order">
        {state.order.map((teamId, i) => (
          <div className="order-item" key={teamId}>
            <span className="idx">{i + 1}</span>
            {state.teams[teamId].name}
          </div>
        ))}
      </div>

      <div className="teams-strip" style={{ order: 9 }}>
        {state.teams.map((team, i) => {
          const full = state.squads[i].length >= state.maxSquad;
          return (
            <button
              type="button"
              key={i}
              className={`team-chip ${highTeam === i ? 'high' : ''} ${seatOf(i) ? 'mine' : ''} ${state.passed.includes(i) ? 'passed' : ''}`}
              style={{ borderTopColor: team.color }}
              onClick={() => setSquad(i)}
              aria-label={`View the ${team.name} squad`}
            >
              <span className="tname">
                <Crest name={team.name} color={team.color} size={16} />
                <span>{team.name}</span>
                {seatOf(i) && <span className="you-tag">You</span>}
                {team.bot && <span className="bot-tag">Bot</span>}
              </span>
              <span className="tmeta">
                <span>{cr(state.purses[i])}</span>
                <span>
                  <b>{state.squads[i].length}</b>
                  {full ? ' full' : `/${state.maxSquad}`}
                </span>
                <span>
                  ✈{overseasCap - overseasLeft(state, i)}/{overseasCap}
                </span>
              </span>
              <span className="t-open">Squad ›</span>
            </button>
          );
        })}
      </div>

      {state.teams.some((t) => t.bot) && (
        <details className="bot-plans" style={{ order: 10 }}>
          <summary>
            Bot plans · {state.teams.filter((t) => t.bot).length} bots ·{' '}
            {state.botLevel === 'easy' ? 'easy' : state.botLevel === 'normal' ? 'normal' : 'hard'}
          </summary>
          <div className="bot-plan-list">
            {state.teams.map((team, i) => {
              if (!team.bot) return null;
              const st = squadStats(state.squads[i]);
              const needs: string[] = [];
              if (st.size < 12) needs.push(`${12 - st.size} more players`);
              if (st.keepers === 0) needs.push('a keeper');
              if (st.indian < 8) needs.push(`${8 - st.indian} more Indian`);
              if (st.bowling < 5) needs.push(`${5 - st.bowling} more bowler${5 - st.bowling > 1 ? 's' : ''}`);
              return (
                <div className="bot-plan" key={i}>
                  <span className="bp-name">
                    <Crest name={team.name} color={team.color} size={13} />
                    {team.name}
                  </span>
                  <span className={`bp-need ${needs.length > 2 ? 'hot' : ''}`}>
                    {needs.length ? needs.join(' · ') : 'Squad ready'}
                  </span>
                </div>
              );
            })}
          </div>
        </details>
      )}

      <button
        className="card-open"
        onClick={() => setProfile(true)}
        aria-label={`Open full profile for ${lot.name}`}
        style={{ order: 6 }}
      >
        <PlayerCard player={lot} showRatings={state.showRatings} />
        <span className="card-open-hint">Tap the card for the full profile</span>
      </button>

      <div className="card bid-panel" style={{ marginTop: 12, order: 7 }}>
        <div className="current-bid">
          <div>
            <div className="label">{state.bid === null ? 'Base price' : 'Current bid'}</div>
            <div className="amount" key={bidShown}>
              {cr(bidShown)}
            </div>
          </div>
          <div className="bidder">
            Highest bidder
            <b>{highTeam === null ? 'No bids yet' : state.teams[highTeam].name}</b>
            {highTeam !== null && (
              <span className="bidder-crest">
                <Crest name={state.teams[highTeam].name} color={state.teams[highTeam].color} size={20} />
              </span>
            )}
          </div>
        </div>

        {outbid && (
          <div className="outbid-note" role="status">
            Outbid by {outbid.team} at {cr(outbid.price)} · bid again to take the lead
          </div>
        )}

        {state.mode === 'open' ? (
          <>
            {authority ? (
              <div className="actions-row top-actions">
                <button className="btn green" disabled={state.bidder === null} onClick={doSell}>
                  Mark Sold
                </button>
                <button className="btn danger" disabled={state.bidder !== null} onClick={doUnsold}>
                  Mark Unsold
                </button>
              </div>
            ) : (
              <div className="small muted" style={{ marginTop: 8 }}>
                The host closes the lot. The clock sells it for you.
              </div>
            )}

            <div className="inc-row">
              {[0.25, 0.5, 1].map((inc) => (
                <button
                  key={inc}
                  className={`inc ${increment === inc ? 'active' : ''}`}
                  onClick={() => setIncrement(inc)}
                >
                  +{inc} cr
                </button>
              ))}
            </div>

            <div className="bid-list">
              {state.teams.map((team, i) => {
                const full = state.squads[i].length >= state.maxSquad;
                const passed = state.passed.includes(i);
                const isHigh = state.bidder === i;
                const canBid = canOpenBid(state, i, increment);
                const maxBid = maxBidFor(state, i);
                const needs = squadNeeds(state.squads[i]);
                let reason = '';
                if (full) reason = 'Squad full';
                else if (isOverseas(lot) && overseasLeft(state, i) === 0) reason = 'Overseas full';
                else if (passed) reason = 'Passed';
                else if (isHigh) reason = 'Top bid';
                else if (maxBid < nextOpenBid(state, increment)) reason = 'Purse short — max ' + cr(maxBid);

                return (
                  <div
                    className={`bid-row ${canBid ? '' : 'ineligible'} ${isHigh ? 'high' : ''} ${seatOf(i) ? 'mine' : ''}`}
                    key={i}
                    style={{ borderLeftColor: team.color }}
                  >
                    <div className="who">
                      <span className="nm">
                        <Crest name={team.name} color={team.color} size={13} />
                        {team.name}
                      </span>
                      <span className="sub">
                        {cr(state.purses[i])} · {state.squads[i].length}/{state.maxSquad} · ✈
                        {overseasCap - overseasLeft(state, i)}/{overseasCap}
                        {reason ? ` · ${reason}` : ''}
                      </span>
                      {!team.bot && (
                        <span className={`needs ${needs.length ? 'gap' : 'ok'}`}>
                          {needs.length ? `Needs ${needs.join(' · ')}` : 'Squad ready for a legal XI'}
                        </span>
                      )}
                      {seatOf(i) ? (
                        <span className="own">Your team{team.owner ? ` · ${team.owner}` : ''}</span>
                      ) : team.bot ? (
                        <span className="own">Bot team · bids on its own</span>
                      ) : (
                        team.owner && <span className="own">Player: {team.owner}</span>
                      )}
                    </div>
                    {team.bot ? (
                      <span className="pill">Bot</span>
                    ) : !seatOf(i) ? (
                      <span className="pill">{isHigh ? 'Top bid' : 'Player'}</span>
                    ) : (
                      <>
                        <button className="btn small gold-outline" disabled={!canBid} onClick={() => doBid(i)}>
                          Bid {cr(nextOpenBid(state, increment))}
                        </button>
                        <button
                          className="btn small ghost"
                          disabled={!canBid || maxBid < nextOpenBid(state, increment)}
                          onClick={() => doMax(i)}
                          title={`Bid up to ${cr(maxBid)}`}
                        >
                          Max
                        </button>
                        <button
                          className="btn small ghost"
                          disabled={isHigh || passed || full}
                          onClick={() => doPass(i)}
                        >
                          Pass
                        </button>
                      </>
                    )}
                  </div>
                );
              })}
            </div>

            {authority && state.bidder === null && (
              <div className="small muted" style={{ marginTop: 8 }}>
                A lot is sold to the highest bidder. With no bids, mark it unsold.
              </div>
            )}
          </>
        ) : (
          <>
            <div className="small muted" style={{ marginBottom: 10 }}>
              Each team enters one hidden amount. Priority this lot: {priority.map((p) => state.teams[p].name).join(' → ')}.
              On a tie, the team earlier in that list wins.
            </div>
            <div className="bid-list">
              {state.teams.map((team, i) => {
                const full = state.squads[i].length >= state.maxSquad;
                const passed = state.passed.includes(i);
                const submitted = state.sealedBids[i];
                const eligible = canSealedBid(state, i);
                const maxBid = maxBidFor(state, i);
                const needs = squadNeeds(state.squads[i]);
                return (
                  <div className="bid-row" key={i} style={{ borderLeftColor: team.color }}>
                    <div className="who">
                      <span className="nm">
                        <Crest name={team.name} color={team.color} size={13} />
                        {team.name}
                      </span>
                      <span className="sub">
                        {cr(state.purses[i])} · max {cr(maxBid)} · ✈
                        {overseasCap - overseasLeft(state, i)}/{overseasCap}
                        {submitted !== undefined ? ' · locked' : ''}
                        {full ? ' · squad full' : ''}
                        {isOverseas(lot) && overseasLeft(state, i) === 0 ? ' · overseas full' : ''}
                        {passed ? ' · passed' : ''}
                      </span>
                      {!team.bot && (
                        <span className={`needs ${needs.length ? 'gap' : 'ok'}`}>
                          {needs.length ? `Needs ${needs.join(' · ')}` : 'Squad ready for a legal XI'}
                        </span>
                      )}
                      {seatOf(i) ? (
                        <span className="own">Your team{team.owner ? ` · ${team.owner}` : ''}</span>
                      ) : team.bot ? (
                        <span className="own">Bot team · bids on its own</span>
                      ) : (
                        team.owner && <span className="own">Player: {team.owner}</span>
                      )}
                    </div>
                    {state.revealed ? (
                      <span className="pill">{state.bidder === i ? 'Winner' : '—'}</span>
                    ) : team.bot ? (
                      <span className="pill">Bot</span>
                    ) : !seatOf(i) ? (
                      <span className="pill">{submitted !== undefined ? 'Locked' : 'Player'}</span>
                    ) : submitted !== undefined ? (
                      <button className="btn small ghost" disabled>
                        Locked
                      </button>
                    ) : (
                      <>
                        <input
                          className="bid-input"
                          type="number"
                          min={lot.basePrice}
                          max={maxBid}
                          step={0.25}
                          placeholder={String(lot.basePrice)}
                          value={drafts[i] ?? ''}
                          disabled={!eligible}
                          onChange={(e) => setDrafts((d) => ({ ...d, [i]: e.target.value }))}
                        />
                        <button className="btn small gold-outline" disabled={!eligible} onClick={() => doSealed(i)}>
                          Submit
                        </button>
                        <button
                          className="btn small ghost"
                          disabled={!eligible || submitted !== undefined}
                          onClick={() => doPass(i)}
                        >
                          Pass
                        </button>
                      </>
                    )}
                  </div>
                );
              })}
            </div>

            {authority ? (
              <div className="actions-row">
                {state.revealed ? (
                  <>
                    <button className="btn green" disabled={state.bidder === null} onClick={doSell}>
                      Mark Sold
                    </button>
                    <button className="btn ghost" disabled>
                      Revealed
                    </button>
                  </>
                ) : (
                  <>
                    <button className="btn primary" onClick={doReveal}>
                      Reveal bids
                    </button>
                    <button className="btn ghost" disabled>
                      {Object.keys(state.sealedBids).length} locked
                    </button>
                  </>
                )}
              </div>
            ) : (
              <div className="small muted" style={{ marginTop: 8 }}>
                {state.revealed
                  ? 'The host closes the lot.'
                  : 'The host reveals the bids when every team is locked.'}
              </div>
            )}
          </>
        )}

        <div className="log">
          {state.log
            .slice(-6)
            .reverse()
            .map((line, i) => (
              <div className="log-line" key={`${state.lotIndex}-${i}`}>
                {line}
              </div>
            ))}
        </div>
      </div>

      {profile && <PlayerSheet player={lot} onClose={() => setProfile(false)} />}
      {squad !== null && <TeamSquad state={state} teamId={squad} onClose={() => setSquad(null)} />}

      {flash &&
        createPortal(
          <div className={`stamp-layer ${flash.kind} ${flash.mine ? 'mine' : ''}`} aria-live="polite">
            {flash.kind === 'sold' && flash.mine &&
              CONFETTI.map((c, i) => (
                <span
                  key={i}
                  className="confetti"
                  style={
                    {
                      '--x': `${c.x}px`,
                      '--y': `${c.y}px`,
                      '--r': `${c.r}deg`,
                      '--c': c.c,
                      animationDelay: `${c.d}ms`,
                    } as React.CSSProperties
                  }
                />
              ))}
            <div className="stamp">
              <span className="stamp-word">{flash.kind === 'sold' ? 'Sold' : 'Unsold'}</span>
              <span className="stamp-name">{flash.name}</span>
              <span className="stamp-sub">
                {flash.kind === 'sold'
                  ? `${flash.team} · ${cr(flash.price ?? 0)}${flash.mine ? ' · Yours' : ''}`
                  : 'No bids'}
              </span>
            </div>
          </div>,
          document.body,
        )}

      <details className="history card" style={{ marginTop: 12, order: 11 }}>
        <summary>Auction history ({state.history.length} lots closed)</summary>
        <div className="history-list" style={{ marginTop: 8 }}>
          {[...state.history].reverse().map((h, i) => (
            <div className="history-row" key={i}>
              <span>
                {playerById(h.playerId).name}
                {h.auto ? ' (auto)' : ''}
              </span>
              <span className={h.teamId === null ? 'muted' : ''}>
                {h.teamId === null ? 'Unsold' : `${state.teams[h.teamId].name} · ${cr(h.price)}`}
              </span>
            </div>
          ))}
        </div>
      </details>
    </div>
  );
}
