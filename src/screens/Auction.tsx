import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { GameState } from '../types';
import {
  beginSealedReveal,
  canOpenBid,
  canSealedBid,
  sealedBidBlockReason,
  currentLot,
  currentSet,
  editSealedBid,
  maxBidFor,
  nextOpenBid,
  openBidBlockReason,
  openBidAmountReason,
  overseasLeft,
  overseasLimit,
  passLot,
  placeBid,
  placeMaxBid,
  placeOpenTotal,
  priorityOrder,
  revealSealed,
  sealedReady,
  sellLot,
  skipSet,
  submitSealed,
  unsoldLot,
  undoPassLot,
} from '../lib/auction';
import { cr, round2 } from '../lib/format';
import { newOpenClock, openClockRemaining, setOpenClockPaused, setSealedClockPaused } from '../lib/auction-clock';
import { announcePlayer, cancelSpeech, speak, speakBid } from '../lib/speech';
import { musicEnabled, musicPlaying, retryMusic, setMusicActive, setMusicEnabled, setMusicMasterEnabled, subscribeMusic } from '../lib/music';
import { buzz, playBid, playLot, playOutbid, playSkip, playSold, playTick, playUnsold } from '../lib/sound';
import { PlayerCard } from '../components/PlayerCard';
import { AuctionLotCard } from '../components/AuctionLotCard';
import { AuctionPlayerBio } from '../components/AuctionPlayerBio';
import { SealedBidRevealStage } from '../components/SealedBidRevealStage';
import { SealedVaultMark } from '../components/SealedVaultMark';
import { ModeArena } from '../components/ModeArena';
import { ModeSignatureCue } from '../components/ModeSignatureCue';
import { CommandDrawer } from '../components/CommandDrawer';
import { BidBattle } from '../components/BidBattle';
import { BidImpact } from '../components/BidImpact';
import { BidSituation } from '../components/BidSituation';
import { WarRoom } from '../components/WarRoom';
import { AuctionSquadOverview } from '../components/AuctionSquadOverview';
import { PlayerSheet } from '../components/PlayerSheet';
import { TeamSquad } from '../components/TeamSquad';
import { useModalFocus } from '../components/useModalFocus';
import { Odometer } from '../components/Odometer';
import { ParticleBurst } from '../components/ParticleBurst';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { sharedPlayerTransition } from '../components/sharedPlayerTransition';
import { Crest } from '../components/Crest';
import { POOL_NAMES, playerById } from '../lib/players';
import { isOverseas, squadNeeds, squadStats } from '../lib/squad';
import { BID_TIMERS, INCREMENTS, SEALED_REVEAL_SECONDS } from '../lib/constants';
import { botBid, botDelay, botSealedBid, botStyle, botTargets } from '../lib/bot';
import type { Net } from '../lib/room';
import { loadShortlist, saveShortlist } from '../lib/scouting';

function teamCode(name: string) { return name.replace('Sunrisers', 'Sun Risers').split(/\s+/).map(word => word[0]).join('').slice(0, 3).toUpperCase(); }

/** Gold chips that celebrate a sold player across the room. */
const CONFETTI = Array.from({ length: 18 }, (_, i) => {
  const angle = (Math.PI * 2 * i) / 18;
  const dist = 90 + (i % 5) * 26;
  return {
    x: Math.round(Math.cos(angle) * dist),
    y: Math.round(Math.sin(angle) * dist) + 60,
    r: (i * 47) % 360,
    c: ['#f2c14e', '#ffe9ae', '#e9b94e', '#fff0c2', '#d79a37'][i % 5],
    d: (i % 4) * 60,
  };
});

export function Auction({
  state,
  update,
  net,
  actionBusy = false,
  syncMessage = '',
  actionFeedback = null,
  onStartNew,
  onEndRoom,
  onLeaveRoom,
}: {
  state: GameState;
  update: (s: GameState) => void;
  net?: Net | null;
  actionBusy?: boolean;
  syncMessage?: string;
  actionFeedback?: { status: 'sending' | 'confirmed' | 'rejected'; message: string } | null;
  onStartNew?: () => void;
  onEndRoom?: () => void;
  onLeaveRoom?: () => void;
}) {
  const mySeat = net ? net.me : null;
  const authority = net?.role !== 'guest' && state.roomPausedAt === undefined;
  const roomManager = net?.role !== 'guest';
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
  const [increment, setIncrement] = useState(() => {
    try { const value = Number(localStorage.getItem('ipl-bid-increment')); return [0.5, 1, 2, 5].includes(value) ? value : 0.5; }
    catch { return 0.5; }
  });
  const [quickTeam, setQuickTeam] = useState<number | null>(null);
  const [quickRaiseOpen, setQuickRaiseOpen] = useState(false);
  const [showFloorDetails, setShowFloorDetails] = useState(false);
  const [maxConfirm, setMaxConfirm] = useState<number | null>(null);
  const [sealedMax, setSealedMax] = useState<number | null>(null);
  const [customTeam, setCustomTeam] = useState<number | null>(null);
  const [undoNow, setUndoNow] = useState(Date.now());
  const [localSuccess, setLocalSuccess] = useState<{ lot: number; team: number; bid: number | null } | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const bidBarRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const stage = stageRef.current, bar = bidBarRef.current;
    if (!stage || !bar) return;
    const measure = () => stage.style.setProperty('--bid-bar-height', `${Math.ceil(bar.getBoundingClientRect().height)}px`);
    // Without ResizeObserver, keep the conservative CSS fallback rather than
    // capturing a stale height when undo or the increment picker appears.
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(bar);
    window.addEventListener('resize', measure);
    measure();
    return () => { observer.disconnect(); window.removeEventListener('resize', measure); stage.style.removeProperty('--bid-bar-height'); };
  }, [state.mode]);
  const lastActionAt = useRef(0);
  const pendingBid = useRef<{ lot: number; team: number; bid: number | null } | null>(null);
  const previousPrice = useRef(state.bid);
  const [burst, setBurst] = useState(0);
  const [crowdBurst, setCrowdBurst] = useState(0);
  const [bidStep, setBidStep] = useState<number | null>(null);
  const [skipPrompt, setSkipPrompt] = useState<{ lot: number; message: string } | null>(null);
  useEffect(() => {
    if (state.bid !== null && (previousPrice.current === null || state.bid > previousPrice.current)) {
      const previous = previousPrice.current;
      const delta = previous === null ? null : round2(Math.max(0, state.bid - previous));
      setBidStep(delta);
      if (delta !== null && delta >= 2) setCrowdBurst(n => n + 1);
      setBurst(n => n + 1);
    }
    previousPrice.current = state.bid;
  }, [state.bid]);
  const acceptTap = () => {
    const now = Date.now();
    if (now - lastActionAt.current < 80) return false;
    lastActionAt.current = now;
    buzz(12);
    return true;
  };
  const [musicOn, setMusicOn] = useState(musicEnabled);
  const [playingMusic, setPlayingMusic] = useState(musicPlaying);
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const [openDrafts, setOpenDrafts] = useState<Record<number, string>>({});
  const [seconds, setSeconds] = useState(state.bidTimer);
  const [clockProgress, setClockProgress] = useState(100);
  const [sealSeconds, setSealSeconds] = useState(SEALED_REVEAL_SECONDS);
  const [lotIntro, setLotIntro] = useState(true);
  useLayoutEffect(() => {
    setLotIntro(true);
    const timer = window.setTimeout(() => setLotIntro(false), 850);
    return () => window.clearTimeout(timer);
  }, [state.lotIndex]);
  const roomPaused = state.roomPausedAt !== undefined;
  const paused = state.mode === 'open' && (roomPaused || state.openClock?.deadlineMs === null);
  const [profile, setProfile] = useState<string | null>(null);
  const [shortlist, setShortlist] = useState<string[]>(loadShortlist);
  const [shortlistOnly, setShortlistOnly] = useState(false);
  const [showMoreLots, setShowMoreLots] = useState(false);
  const [squad, setSquad] = useState<number | null>(null);
  const [flash, setFlash] = useState<{
    kind: 'sold' | 'unsold';
    name: string;
    team?: string;
    price?: number;
    mine?: boolean;
  } | null>(null);
  const [outbid, setOutbid] = useState<{ team: string; price: number } | null>(null);
  const [guestBidToast, setGuestBidToast] = useState<string | null>(null);
  const seenGuestBid = useRef('');
  const stateRef = useRef(state);
  stateRef.current = state;
  const saidHistory = useRef(state.history.length);
  const saidLot = useRef(state.lotIndex);
  const firstAnnouncement = useRef(true);
  const prevHigh = useRef<{ lot: number; team: number | null }>({ lot: state.lotIndex, team: state.bidder });
  const previousPasses = useRef({ lot: state.lotIndex, teams: new Set(state.passed) });
  const myBidLot = useRef(-1);
  const saidTick = useRef(-1);
  const lot = currentLot(state);
  const overseasCap = overseasLimit(state);


  useEffect(() => { setDrafts({}); setOpenDrafts({}); setMaxConfirm(null); setSealedMax(null); setCustomTeam(null); setQuickRaiseOpen(false); }, [state.lotIndex]);

  useEffect(() => { try { localStorage.setItem('ipl-bid-increment', String(increment)); } catch { /* storage is optional */ } }, [increment]);
  useEffect(() => {
    if (!state.passUndoUntil || !Object.keys(state.passUndoUntil).length) return;
    setUndoNow(Date.now());
    const timer = window.setInterval(() => setUndoNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [state.passUndoUntil]);
  useEffect(() => {
    if (actionFeedback?.status === 'confirmed' && pendingBid.current) setLocalSuccess(pendingBid.current);
    if (actionFeedback?.status === 'confirmed' || actionFeedback?.status === 'rejected') pendingBid.current = null;
  }, [actionFeedback]);
  useEffect(() => {
    if (!localSuccess) return;
    const timer = window.setTimeout(() => setLocalSuccess(null), 650);
    return () => window.clearTimeout(timer);
  }, [localSuccess]);

  useEffect(() => {
    const key = `${state.lotIndex}:${state.bidder}:${state.bid}`;
    const previous = seenGuestBid.current;
    seenGuestBid.current = key;
    if (net?.role === 'host' && state.mode === 'open' && state.bidder !== null && state.controllers?.[state.bidder] === 'guest' && previous && previous !== key && previous.startsWith(`${state.lotIndex}:`)) {
      setGuestBidToast(`${state.teams[state.bidder].owner || 'Guest'} bid ${cr(state.bid ?? 0)} cr`);
    }
  }, [net?.role, state.mode, state.lotIndex, state.bidder, state.bid, state.controllers, state.teams]);
  useEffect(() => { if (!guestBidToast) return; const timer = window.setTimeout(() => setGuestBidToast(null), 2600); return () => window.clearTimeout(timer); }, [guestBidToast]);

  useEffect(() => { saveShortlist(shortlist); }, [shortlist]);
  useEffect(() => subscribeMusic(() => setPlayingMusic(musicPlaying())), []);
  useEffect(() => { setMusicMasterEnabled(!state.muted); }, [state.muted]);
  useEffect(() => { setMusicActive(true); return () => setMusicActive(false); }, []);

  useEffect(() => {
    if (!flash) return;
    const timer = setTimeout(() => setFlash(null), 1500);
    return () => clearTimeout(timer);
  }, [flash]);

  /** Play the sale cue and the new player's recorded name, cancelling old lots. */
  useEffect(() => {
    const p = currentLot(state);
    if (!p) return;
    // Only one closed lot belongs to this line. A skipped set closes many at once.
    const oneStep = state.lotIndex === saidLot.current + 1;
    const closed = oneStep && state.history.length > saidHistory.current ? state.history[state.history.length - 1] : null;
    saidHistory.current = state.history.length;
    saidLot.current = state.lotIndex;
    if (closed) {
      if (closed.teamId === null) playUnsold();
      else playSold();
      // Guests see the same sale moment only after the host's snapshot arrives.
      if (net?.role === 'guest') setFlash(closed.teamId === null
        ? { kind: 'unsold', name: playerById(closed.playerId).name }
        : { kind: 'sold', name: playerById(closed.playerId).name, team: state.teams[closed.teamId].name, price: closed.price, mine: seatOf(closed.teamId) });
      // Your own buy gets a longer buzz.
      if (closed.teamId !== null && seatOf(closed.teamId)) buzz([18, 40, 18, 40, 70]);
    } else {
      playLot();
    }
    const intro = firstAnnouncement.current;
    firstAnnouncement.current = false;
    announcePlayer(p.id, p.name, intro ? 'welcome' : closed ? (closed.teamId === null ? 'unsold' : 'sold') : undefined,
      closed && closed.teamId !== null ? { team: state.teams[closed.teamId].name, price: closed.price } : undefined);
  }, [state.lotIndex, state.history.length]);

  useEffect(() => () => cancelSpeech(), []);

  useEffect(() => {
    const previous = previousPasses.current;
    previousPasses.current = { lot: state.lotIndex, teams: new Set(state.passed) };
    if (state.muted || previous.lot !== state.lotIndex || state.mode !== 'open') return;
    const passed = state.passed.find(team => !previous.teams.has(team));
    if (passed !== undefined) speak(`${state.teams[passed].name} pass.`, 'bid');
  }, [state.passed, state.lotIndex, state.mode, state.muted, state.teams]);

  /** Tell you when a rival leads a lot that you are bidding on. */
  useEffect(() => {
    const prev = prevHigh.current;
    prevHigh.current = { lot: state.lotIndex, team: state.bidder };
    if (prev.lot !== state.lotIndex) {
      myBidLot.current = (state.bidParticipants ?? []).some(seatOf) ? state.lotIndex : -1;
      setOutbid(null);
      return;
    }
    if ((state.bidParticipants ?? []).some(seatOf)) myBidLot.current = state.lotIndex;
    const high = state.bidder;
    if (high === null) return;
    if (seatOf(high)) {
      myBidLot.current = state.lotIndex;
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

  // Guest bid sounds are based on host snapshots, never on an unconfirmed tap.
  const heardBid = useRef(`${state.lotIndex}:${state.bidder}:${state.bid}`);
  useEffect(() => {
    const key = `${state.lotIndex}:${state.bidder}:${state.bid}`;
    const previous = heardBid.current;
    heardBid.current = key;
    if (net?.role !== 'guest' || state.mode !== 'open' || state.bidder === null || previous === key || !previous.startsWith(`${state.lotIndex}:`)) return;
    playBid();
    if (seatOf(state.bidder)) buzz(12);
  }, [state.lotIndex, state.bidder, state.bid, state.mode, net?.role]);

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

  // The host owns the deadline. Guests display a translated snapshot and never settle a lot.
  useEffect(() => {
    if (authority && !roomPaused && state.mode === 'open' && state.phase === 'auction' && !state.openClock) {
      update({ ...state, openClock: newOpenClock(state.bidTimer) });
    }
  }, [authority, state.mode, state.phase, state.openClock, roomPaused]);

  useEffect(() => {
    if (state.mode !== 'open' || state.phase !== 'auction') return;
    const tick = () => {
      const cur = stateRef.current;
      const remaining = openClockRemaining(cur);
      setSeconds(Math.ceil(remaining / 1000));
      setClockProgress(Math.max(0, Math.min(100, remaining / Math.max(1, cur.bidTimer * 1000) * 100)));
      if (!authority || cur.roomPausedAt !== undefined || !cur.openClock || cur.openClock.deadlineMs === null || remaining > 0) return;
      if (cur.bidder !== null) clampSell();
      else clampUnsold();
    };
    tick();
    const timer = window.setInterval(tick, 200);
    return () => window.clearInterval(timer);
  }, [authority, state.mode, state.phase, state.lotIndex, state.openClock?.deadlineMs, state.openClock?.remainingMs, roomPaused]);

  // The host owns the sealed clock too, so reconnecting guests see the same deadline.
  useEffect(() => {
    if (authority && !roomPaused && state.mode === 'sealed' && state.phase === 'auction' && !state.revealed && !state.sealedRevealOrder && state.sealedClock?.lotIndex !== state.lotIndex) {
      update({ ...state, sealedClock: { lotIndex: state.lotIndex, deadlineMs: Date.now() + SEALED_REVEAL_SECONDS * 1000 } });
    }
  }, [authority, state.mode, state.phase, state.lotIndex, state.revealed, state.sealedRevealOrder, state.sealedClock?.lotIndex, roomPaused]);
  useEffect(() => {
    if (state.mode !== 'sealed' || state.sealedClock?.lotIndex !== state.lotIndex) { setSealSeconds(SEALED_REVEAL_SECONDS); return; }
    const tick = () => { const clock = state.sealedClock!; const remaining = clock.deadlineMs === null ? clock.remainingMs ?? 0 : clock.deadlineMs - (state.roomPausedAt ?? Date.now()); setSealSeconds(Math.max(0, Math.ceil(remaining / 1000))); };
    tick();
    const timer = window.setInterval(tick, 250);
    return () => window.clearInterval(timer);
  }, [state.mode, state.lotIndex, state.sealedClock?.lotIndex, state.sealedClock?.deadlineMs, state.roomPausedAt]);

  const allSealed = state.mode === 'sealed' && sealedReady(state);

  // Start immediately once everyone is done, otherwise open at the deadline.
  useEffect(() => {
    if (!authority || roomPaused || state.mode !== 'sealed' || state.revealed || state.sealedRevealOrder || state.phase !== 'auction' || state.sealedClock?.lotIndex !== state.lotIndex) return;
    const lot = state.lotIndex;
    const deadline = state.sealedClock.deadlineMs;
    if (deadline === null) return;
    // Reveal immediately once every eligible team has submitted or passed.
    const remaining = Math.max(0, deadline - Date.now());
    const delay = allSealed ? 0 : remaining;
    const timer = setTimeout(() => {
      const cur = stateRef.current;
      if (cur.mode !== 'sealed' || cur.revealed || cur.sealedRevealOrder || cur.phase !== 'auction') return;
      if (cur.lotIndex !== lot || cur.sealedClock?.deadlineMs !== deadline) return;
      if (!sealedReady(cur) && Date.now() < deadline) return;
      const playerName = currentLot(cur)?.name ?? 'Player';
      const next = beginSealedReveal(cur);
      if (next === cur) return;
      if (next.lotIndex !== lot) setFlash({ kind: 'unsold', name: playerName });
      update(next);
    }, delay);
    return () => clearTimeout(timer);
  }, [authority, state.mode, state.revealed, state.sealedRevealOrder, state.phase, state.lotIndex, allSealed, state.sealedClock?.deadlineMs, state.sealedClock?.lotIndex, roomPaused]);

  // The host opens the full sealed field together; the top three get a brief visual stagger.
  useEffect(() => {
    const order = state.sealedRevealOrder;
    if (!authority || roomPaused || state.mode !== 'sealed' || state.revealed || !order || state.phase !== 'auction') return;
    const lotIndex = state.lotIndex;
    const count = state.sealedRevealCount ?? 0;
    const timer = setTimeout(() => {
      const cur = stateRef.current;
      if (cur.lotIndex !== lotIndex || cur.revealed || !cur.sealedRevealOrder || (cur.sealedRevealCount ?? 0) !== count) return;
      const nextCount = cur.sealedRevealOrder.length;
      const staged = { ...cur, sealedRevealCount: nextCount };
      const next = revealSealed(staged);
      playBid();
      update(next);
      if (next.revealed && next.bidder !== null && next.bid !== null) speakBid(next.bid, next.teams[next.bidder].name);
    }, 2600);
    return () => clearTimeout(timer);
  }, [authority, state.mode, state.revealed, state.sealedRevealOrder, state.sealedRevealCount, state.phase, state.lotIndex, roomPaused]);

  // The revealed winner is sold after a short look, so the lot cannot wait on a button.
  useEffect(() => {
    if (!authority || roomPaused || state.mode !== 'sealed' || !state.revealed || state.bidder === null || state.phase !== 'auction') return;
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
    }, 4200);
    return () => clearTimeout(timer);
  }, [state.mode, state.revealed, state.lotIndex, state.bidder, state.phase, roomPaused]);

  // Bots answer on their own. Each bot keeps its own timer for the whole lot,
  // so one quick bot cannot win every race and buy the whole set.
  const botGen = useRef(0);
  useEffect(() => {
    if (!authority || paused || state.mode !== 'open' || state.phase !== 'auction') return;
    const gen = ++botGen.current;
    const timers: number[] = [];
    const think = (i: number, delay: number) => {
      timers.push(
        window.setTimeout(() => {
          const cur = stateRef.current;
          if (gen !== botGen.current) return;
          if (cur.phase !== 'auction' || cur.mode !== 'open') return;
          if (!cur.teams[i].bot) return;
          const inc = botBid(cur, i, 0.5);
          // No bid means this bot is out for this lot. Others can still bid.
          if (inc === null) return;
          const next = placeBid(cur, i, inc);
          if (next === cur) return;
          speakBid(next.bid, next.teams[i].name);
          playBid();
          update(next);
          think(i, botDelay(cur, i) + 250 + ((i * 137) % 400));
        }, delay),
      );
    };
    state.teams.forEach((team, i) => {
      if (!team.bot) return;
      if (!canOpenBid(state, i, 0.5)) return;
      think(i, botDelay(state, i) + 200 + ((i * 173) % 500));
    });
    return () => {
      botGen.current += 1;
      timers.forEach((t) => window.clearTimeout(t));
    };
  }, [state.lotIndex, state.mode, state.phase, paused, authority]);

  // Bots lock a sealed bid, or pass when the player is too dear.
  useEffect(() => {
    if (!authority || roomPaused || state.mode !== 'sealed' || state.revealed || state.sealedRevealOrder || state.phase !== 'auction' || state.sealedClock?.deadlineMs === null) return;
    const timers: number[] = [];
    state.teams.forEach((team, i) => {
      if (!team.bot) return;
      if (state.sealedBids[i] !== undefined) return;
      if (!canSealedBid(state, i)) return;
      timers.push(
        window.setTimeout(() => {
          const cur = stateRef.current;
          if (cur.revealed || cur.sealedRevealOrder || cur.sealedBids[i] !== undefined) return;
          const amount = botSealedBid(cur, i);
          const next = amount > 0 ? submitSealed(cur, i, amount) : passLot(cur, i);
          if (next !== cur) update(next);
        }, 600 + ((i * 313) % 1400)),
      );
    });
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [state.mode, state.revealed, state.sealedRevealOrder, state.lotIndex, state.phase, state.passed.length, roomPaused]);

  if (!lot) {
    return (
      <div className="card skeleton-card" role="status" aria-label="Loading the next lot">
        <span className="sr-only">Loading the next lot…</span><i /><i /><i />
      </div>
    );
  }

  const toggleShortlist = (id: string) => setShortlist((previous) => {
    const next = previous.includes(id) ? previous.filter((item) => item !== id) : [...previous, id];
    return next;
  });
  const upcomingLots = state.lots.slice(state.lotIndex + 1).map((id, index) => ({ id, number: state.lotIndex + index + 2 }));
  const shortlistedAhead = upcomingLots.filter(({ id }) => shortlist.includes(id));
  const visibleLots = shortlistOnly ? shortlistedAhead : upcomingLots;

  const highTeam = state.bidder;
  const bidShown = state.bid ?? lot.basePrice;
  const priority = priorityOrder(state);
  const set = currentSet(state);
  const setIndex = set ? state.sets.findIndex((x) => x.from === set.from) : -1;

  const doSkipSet = () => {
    if (!set) return;
    const count = set.to - state.lotIndex;
    let preview = skipSet(state);
    while (preview.phase === 'auction') preview = skipSet(preview);
    const autoFilled = preview.history.filter((entry) => entry.auto);
    const autoCost = autoFilled.reduce((sum, entry) => sum + entry.price, 0);
    const fillNotice = autoFilled.length ? ` At auction end, ${autoFilled.length} squad-fill purchases are projected, costing ${cr(autoCost)} total across teams.` : ' Short squads will be filled at base price when the auction ends, using team purses.';
    setSkipPrompt({ lot: state.lotIndex, message: `Skip the remaining ${count} player${count === 1 ? '' : 's'} in ${set.name}? They will be marked unsold.${fillNotice}` });
  };
  const confirmSkipSet = () => {
    const current = stateRef.current;
    setSkipPrompt(null);
    if (!skipPrompt || current.lotIndex !== skipPrompt.lot || current.phase !== 'auction') return;
    const next = skipSet(current);
    if (next !== current) { update(next); playSkip(); speak(`Host skipped the ${set?.name ?? 'current'} set.`); }
  };

  const doBid = (teamId: number, raise = increment) => {
    if (actionBusy) return;
    const next = placeBid(state, teamId, raise);
    if (next === state || !acceptTap()) return;
    pendingBid.current = net?.role === 'guest' ? { lot: state.lotIndex, team: teamId, bid: next.bid } : null;
    update(next);
    if (net?.role !== 'guest') { setLocalSuccess({ lot: state.lotIndex, team: teamId, bid: next.bid }); speakBid(next.bid, state.teams[teamId].name); playBid(); }
  };

  const doCustomBid = (teamId: number) => {
    if (actionBusy) return;
    const text = openDrafts[teamId]?.trim();
    if (!text) return;
    const next = placeOpenTotal(state, teamId, Number(text));
    if (next === state || !acceptTap()) return;
    pendingBid.current = net?.role === 'guest' ? { lot: state.lotIndex, team: teamId, bid: next.bid } : null;
    update(next);
    setCustomTeam(null);
    if (net?.role !== 'guest') { setLocalSuccess({ lot: state.lotIndex, team: teamId, bid: next.bid }); setOpenDrafts((d) => ({ ...d, [teamId]: '' })); }
    if (net?.role !== 'guest') speakBid(next.bid, state.teams[teamId].name);
    if (net?.role !== 'guest') playBid();
  };

  const doMax = (teamId: number) => {
    if (actionBusy) return;
    const next = placeMaxBid(state, teamId);
    if (next === state || !acceptTap()) return;
    pendingBid.current = net?.role === 'guest' ? { lot: state.lotIndex, team: teamId, bid: next.bid } : null;
    setMaxConfirm(null);
    update(next);
    if (net?.role !== 'guest') setLocalSuccess({ lot: state.lotIndex, team: teamId, bid: next.bid });
    if (net?.role !== 'guest') speakBid(next.bid, state.teams[teamId].name);
    if (net?.role !== 'guest') playBid();
  };

  const doPass = (teamId: number) => {
    if (actionBusy) return;
    const next = passLot(state, teamId);
    if (next !== state) { buzz(12); update(next); }
  };

  const undoPass = (teamId: number) => {
    if (actionBusy) return;
    const next = undoPassLot(state, teamId);
    if (next === state) return;
    buzz(12);
    update(net?.role === 'guest' ? { ...next, undoPassRequest: { teamId, lotIndex: state.lotIndex, generation: state.passUndoGeneration?.[teamId] ?? 0 } } : next);
  };

  const beginEdit = (teamId: number, submitted: number) => {
    if (actionBusy) return;
    const next = editSealedBid(state, teamId, true);
    if (next === state) return;
    setDrafts((d) => ({ ...d, [teamId]: submitted >= 0 ? String(submitted) : '' }));
    update(next);
  };

  const cancelEdit = (teamId: number) => {
    if (actionBusy) return;
    const next = editSealedBid(state, teamId, false);
    if (next !== state) update(next);
  };

  const doSealed = (teamId: number) => {
    if (actionBusy) return;
    const value = drafts[teamId]?.trim();
    const raw = value ? Number(value) : state.sealedBids[teamId] ?? lot.basePrice;
    const next = submitSealed(state, teamId, raw);
    if (next !== state && acceptTap()) {
      update(next);
      if (net?.role !== 'guest') setDrafts((d) => ({ ...d, [teamId]: '' }));
    }
  };
  const doSealedMax = (teamId: number) => {
    if (actionBusy) return;
    const next = submitSealed(state, teamId, maxBidFor(state, teamId));
    if (next === state || !acceptTap()) return;
    setSealedMax(null);
    update(next);
    if (net?.role !== 'guest') setDrafts(d => ({ ...d, [teamId]: '' }));
  };


  const changeBidTimer = (bidTimer: number) => {
    if (!authority || !roomManager || state.mode !== 'open' || !BID_TIMERS.includes(bidTimer as (typeof BID_TIMERS)[number])) return;
    const current = stateRef.current;
    if (current.bidTimer === bidTimer) return;
    update({
      ...current,
      bidTimer,
      openClock: newOpenClock(bidTimer, Date.now(), current.openClock?.deadlineMs === null),
    });
  };

  const roomControls = <CommandDrawer title={roomManager ? 'Room settings' : 'Room'} label="Room settings">
    <div className="command-room-controls">
      <strong>{set?.name ?? 'Current auction'}</strong>
      {state.mode === 'open' && <div className="command-bid-timer">
        <span>BID TIMER {roomManager ? '· HOST ONLY' : '· READ ONLY'}</span>
        {roomManager
          ? <div className="command-bid-timer-options" role="group" aria-label="Open bid timer length">{BID_TIMERS.map((bidTimer) => <button type="button" key={bidTimer} aria-pressed={state.bidTimer === bidTimer} className={state.bidTimer === bidTimer ? 'active' : ''} disabled={!authority} onClick={() => changeBidTimer(bidTimer)}>{bidTimer}s</button>)}</div>
          : <b>{state.bidTimer}s</b>}
      </div>}
      {authority && state.mode === 'sealed' && !state.sealedRevealOrder && !state.revealed && <button type="button" disabled={!state.sealedClock} onClick={() => {
        const next = setSealedClockPaused(stateRef.current, stateRef.current.sealedClock?.deadlineMs !== null);
        if (next !== stateRef.current) update(next);
      }}>{state.sealedClock?.deadlineMs === null ? 'Resume sealed clock' : 'Pause sealed clock'}</button>}
      {authority && set && <button type="button" onClick={doSkipSet}>Skip remaining set</button>}
      {roomManager ? <>
        {onStartNew && <button type="button" onClick={onStartNew}>＋ Start new auction</button>}
        {net?.role === 'host' && onEndRoom && <button type="button" className="command-room-end" onClick={onEndRoom}>⏹ End room</button>}
      </> : onLeaveRoom && <button type="button" className="command-room-end" onClick={onLeaveRoom}>↩ Leave room</button>}
    </div>
  </CommandDrawer>;

  if (state.mode === 'sealed' && state.sealedRevealOrder) {
    return <div ref={stageRef} className="auction-stage open-live mode-sealed sealed-reveal-active">
      <SealedBidRevealStage state={state} player={lot} />
    </div>;
  }

  return (
    <div ref={stageRef} className={`auction-stage open-live mode-${state.mode} ${showFloorDetails ? 'floor-expanded' : ''} ${quickRaiseOpen ? 'quick-open' : ''}`}>
      {skipPrompt && <ConfirmDialog title="Skip this set?" message={skipPrompt.message} action="Skip set" onClose={() => setSkipPrompt(null)} onConfirm={confirmSkipSet} />}
      {outbid && <div key={`${outbid.team}-${outbid.price}`} className="outbid-edge" aria-hidden="true" />}
      {state.mode === 'open' && (() => {
        const owned = state.teams.map((_, i) => i).filter(seatOf);
        const mine = quickTeam !== null && owned.includes(quickTeam) ? quickTeam : owned[0];
        const minimum = state.bid === null ? lot.basePrice : round2(state.bid + 0.01);
        const bidConfirmed = localSuccess !== null && localSuccess.lot === state.lotIndex && localSuccess.team === mine && localSuccess.team === state.bidder && localSuccess.bid === state.bid;
        const myReason = mine === undefined ? 'Waiting for your team' : openBidBlockReason(state, mine, 0.01);
        const seats = (side: number) => <div className={`arena-seats side-${side}`} aria-label={side ? 'More teams' : 'Auction teams'}>{state.teams.map((team, i) => {
          if (i % 2 !== side) return null;
          const high = state.bidder === i, out = state.passed.includes(i), participated = (state.bidParticipants ?? []).includes(i);
          return <button type="button" className={`arena-seat ${high ? 'leading' : ''} ${out ? 'out' : ''}`} key={i} style={{ '--seat-color': team.color } as React.CSSProperties} onClick={() => setSquad(i)} aria-label={`${team.name} auction status, open squad`}><span className="arena-seat-crest"><Crest name={team.name} color={team.color} size={27} /></span><span className="arena-seat-copy"><b>{team.name}</b><small>{high ? 'LEADING' : out ? 'PASSED' : team.bot && canOpenBid(state, i, 0.5) ? 'THINKING' : participated ? 'OUTBID' : 'READY'}{seatOf(i) ? ' · YOU' : team.bot ? ' · BOT' : ''}</small><span>{cr(state.purses[i])} left · {state.squads[i].length} signed</span></span></button>;
        })}</div>;
        return <section className={`matchroom ${lotIntro ? 'lot-intro' : ''}`} aria-label="Live auction table" style={{ order: 0, '--leader': highTeam === null ? '#b0bfd5' : state.teams[highTeam].color } as React.CSSProperties}>
          {crowdBurst > 0 && <span key={`crowd-${crowdBurst}`} className="auction-crowd-flash" aria-hidden="true" />}
          <span className="auction-stadium-light-sweep" aria-hidden="true" />
          <span className="auction-fireworks" aria-hidden="true"><i /><i /><i /></span>
          <ModeSignatureCue mode="open" muted={state.muted} eventKey={state.bidder !== null && state.bid !== null ? `bid:${state.lotIndex}:${state.bidder}:${state.bid}` : state.history.length ? `closed:${state.history.length}` : null} label={state.bidder !== null ? 'BID HIT' : state.history.at(-1)?.teamId === null ? 'UNSOLD' : 'SOLD'} celebrate={state.bidder === null && state.history.length > 0 && state.history.at(-1)?.teamId !== null} />
          <ModeArena mode="open" phase={`${state.lotIndex}:${state.bidder ?? 'ready'}`} status={paused ? 'Clock paused' : highTeam === null ? 'Waiting for opening bid' : `${state.teams[highTeam].name} leads`} muted={state.muted} active={highTeam !== null && !paused} />
          {guestBidToast && <div className="host-guest-bid-toast" role="status">{guestBidToast}</div>}
          <div className="matchroom-arena">
            {seats(0)}
            <div className="matchroom-centre">
            <AuctionLotCard key={lot.id} player={lot} lotNumber={state.lotIndex + 1} showRatings={state.showRatings} onOpen={() => sharedPlayerTransition(() => setProfile(lot.id))} />
            <div className="matchroom-bid-display">
              <div className={`matchroom-timer ${seconds <= 5 && !paused ? 'closing' : ''} ${seconds <= 3 && !paused ? 'urgent' : ''} ${seconds === 1 && !paused ? 'final-second' : ''}`} style={{ '--timer-progress': `${clockProgress}%`, '--timer-alert': `${paused ? 0 : Math.min(100, Math.max(0, (5 - seconds) * 25))}%` } as React.CSSProperties} role="timer" aria-label={paused ? `Clock paused at ${seconds} seconds` : `${seconds} seconds remaining`}>
                <span>{paused ? 'PAUSED' : 'TIME LEFT'}</span><strong>{seconds}<small>s</small></strong><i><b style={{ width: `${clockProgress}%` }} /></i>
              </div>
              <div className="matchroom-price" style={{ '--bid-team-color': highTeam === null ? '#68d8ff' : state.teams[highTeam].color } as React.CSSProperties}>
                {burst > 0 && <span className="auction-bid-impact-ring" key={burst} aria-hidden="true" />}
                {burst > 0 && <ParticleBurst key={burst} />}
                {burst > 0 && <span className="auction-bid-amount-flash" key={`amount-${burst}`} aria-hidden="true" />}
                <span className="matchroom-price-label">{state.bid === null ? 'BASE' : 'BID'}</span>
                <strong className="matchroom-bid-amount"><Odometer value={cr(bidShown)} /></strong>
                {state.bid !== null && bidStep !== null && burst > 0 && <b className="auction-bid-step" key={burst} aria-hidden="true">+{cr(bidStep)} CR</b>}
                <div className="matchroom-leader-line">{highTeam === null ? 'Waiting for the first bid' : <><Crest name={state.teams[highTeam].name} color={state.teams[highTeam].color} size={18} /> <b>{state.teams[highTeam].name}</b> leads</>}</div>
              </div>
            </div>
            </div>
            {seats(1)}
          </div>
          <AuctionPlayerBio player={lot} />
          <div ref={bidBarRef} className="matchroom-controls simplified-bid-controls" aria-label="Your bid controls">
            <div className="matchroom-control-title"><div><span>Your team</span>{mine !== undefined && (owned.length > 1 ? <select aria-label="Choose team for bidding" value={mine} onChange={(e) => setQuickTeam(Number(e.target.value))}>{owned.map((id) => <option key={id} value={id}>{state.teams[id].name}</option>)}</select> : <strong>{state.teams[mine].name}</strong>)}</div><div className="matchroom-budget"><span>Purse <b>{mine === undefined ? '—' : cr(state.purses[mine])}</b></span></div></div>
            {mine === undefined ? <p className="matchroom-hint">Waiting for your team.</p> : <>
              <BidSituation state={state} team={mine} showLeader={false} proposed={openBidBlockReason(state, mine, increment) ? undefined : nextOpenBid(state, increment)} />
              {outbid && state.bidder !== mine && (state.bidParticipants ?? []).includes(mine) && <div className="simplified-outbid" role="alert" aria-live="assertive"><span className="simplified-outbid-icon" aria-hidden="true">!</span><b>OUTBID</b><span>{outbid.team} · {cr(outbid.price)}</span></div>}
              {quickRaiseOpen && <div className="simplified-increments" role="group" aria-label="Bid increment">{[0.5, 1, 2, 5].map((inc) => <button type="button" key={inc} aria-pressed={increment === inc} className={increment === inc ? 'selected' : ''} onClick={() => { setIncrement(inc); setQuickRaiseOpen(false); }}>+{inc}</button>)}</div>}
              <div className="simplified-bid-row">
                <button className={`btn primary simplified-primary ${bidConfirmed ? 'success' : ''}`} type="button" disabled={actionBusy || Boolean(openBidBlockReason(state, mine, increment))} onClick={() => doBid(mine)}>{actionBusy && actionFeedback?.status === 'sending' ? 'Sending…' : bidConfirmed ? '✓ Bid confirmed' : state.bidder === mine ? 'You are leading' : `Bid ₹${cr(nextOpenBid(state, increment))}`}{state.bidder !== mine && <small>+{increment} cr</small>}</button>
                <button type="button" className="btn gold-outline simplified-increment" aria-label="Change bid increment" aria-expanded={quickRaiseOpen} onClick={() => setQuickRaiseOpen(!quickRaiseOpen)}>+{increment} ▾</button>
                <button type="button" className="btn gold-outline" disabled={actionBusy || Boolean(myReason)} onClick={() => setCustomTeam(mine)}>Custom</button>
                <button type="button" className="btn gold-outline" disabled={actionBusy || !canOpenBid(state, mine, 0.01)} onClick={() => setMaxConfirm(mine)}>Max</button>
                <button type="button" className="btn ghost" disabled={actionBusy || roomPaused || state.bidder === mine || state.passed.includes(mine) || state.squads[mine].length >= state.maxSquad || seconds <= 0} onClick={() => doPass(mine)}>Pass</button>
              </div>
              {state.passed.includes(mine) && (state.passUndoUntil?.[mine] ?? 0) > (state.roomPausedAt === undefined ? undoNow : Math.min(undoNow, state.roomPausedAt)) && <div className="simplified-undo" role="status">Passed · {Math.max(0, Math.ceil(((state.passUndoUntil?.[mine] ?? 0) - (state.roomPausedAt === undefined ? undoNow : Math.min(undoNow, state.roomPausedAt))) / 1000))}s to undo <button type="button" className="btn ghost" disabled={actionBusy || roomPaused} onClick={() => undoPass(mine)}>Undo</button></div>}
              {(state.bidder !== mine || actionBusy || actionFeedback?.status === 'rejected') && <p className={`simplified-bid-reason ${actionFeedback?.status === 'rejected' ? 'error' : ''}`} role={actionFeedback?.status === 'rejected' ? 'alert' : 'status'}>{actionFeedback?.status === 'rejected' ? actionFeedback.message : actionBusy ? syncMessage : openBidBlockReason(state, mine, increment) ?? `Next bid ${cr(nextOpenBid(state, increment))}`}</p>}
            </>}
          </div>
          <aside className="command-rail">
          {mine !== undefined && <AuctionSquadOverview compact state={state} teamId={mine} onOpen={() => setSquad(mine)} />}
          <div className="matchroom-teams"><div className="matchroom-section-head"><span>THE ROOM <b>· {state.teams.length} TEAMS</b></span><small>TAP A TEAM TO VIEW SQUAD</small></div><div className="matchroom-team-list">{state.teams.map((team, i) => {
            const leading = state.bidder === i, passed = state.passed.includes(i), hasBid = (state.bidParticipants ?? []).includes(i);
            const status = leading ? 'LEADING' : passed ? 'OUT' : hasBid ? 'OUTBID' : state.squads[i].length >= state.maxSquad ? 'FULL' : maxBidFor(state, i) < minimum ? 'PURSE SHORT' : 'READY';
            return <button type="button" className={`matchroom-team ${leading ? 'leading' : ''} ${passed ? 'passed' : ''} ${!leading && hasBid && !passed ? 'outbid' : ''} ${status === 'READY' ? 'ready' : ''}`} key={i} style={{ '--franchise' : team.color } as React.CSSProperties} onClick={() => setSquad(i)} aria-label={`View the ${team.name} squad, ${(state.sealedBids[i] !== undefined ? 'SUBMITTED' : state.passed.includes(i) ? 'PASSED' : 'WAITING').toLowerCase()}, purse ${cr(state.purses[i])}`}><span className="matchroom-team-top"><Crest name={team.name} color={team.color} size={19} /><b className="team-full-name" title={team.name}>{team.name}</b><b className="team-short-name">{teamCode(team.name)}</b>{mine === i && <em>YOU</em>}</span><span className="matchroom-team-bottom"><strong>{cr(state.purses[i])}</strong><span>{state.squads[i].length}/{state.maxSquad}</span></span><span className="matchroom-team-status">{status}</span>{leading && burst > 0 && <span key={`${i}:${burst}`} className="matchroom-team-bid-flash" aria-hidden="true" />}</button>;
          })}</div></div>
          </aside>
          <div className="matchroom-footer"><div className="auction-live-ticker"><b>● LIVE FLOOR</b><span>{state.openBidHistory?.length ? state.openBidHistory.slice(-3).reverse().map(b => `${state.teams[b.teamId].name} · ${cr(b.amount)}`).join('  /  ') : 'Awaiting opening bid'}</span></div><div>{roomControls}<CommandDrawer title="Scouting and bid history" label="Scouting"><BidBattle state={state} />{mine !== undefined && <WarRoom state={state} team={mine} player={lot} />}</CommandDrawer><button type="button" disabled={state.muted} onClick={() => announcePlayer(lot.id, lot.name)}>▶ Name</button><button type="button" disabled={state.muted} aria-pressed={musicOn && playingMusic} onClick={() => { if (musicOn && !playingMusic) { retryMusic(); return; } const next = !musicOn; setMusicOn(next); setMusicEnabled(next); }}>{musicOn && playingMusic ? '♫ Music on' : '♫ Music off'}</button></div></div>
        </section>;
      })()}
      {state.mode === 'sealed' && (() => {
        const owned = state.teams.map((_, i) => i).filter(seatOf);
        const mine = quickTeam !== null && owned.includes(quickTeam) ? quickTeam : owned[0];
        const max = mine === undefined ? 0 : maxBidFor(state, mine);
        const submitted = mine === undefined ? undefined : state.sealedBids[mine];
        const editing = mine !== undefined && Boolean(state.sealedEditing?.includes(mine));
        const draftText = mine === undefined ? '' : drafts[mine]?.trim() ?? '';
        const amount = draftText ? Number(draftText) : submitted !== undefined && submitted >= 0 ? submitted : lot.basePrice;
        const valid = Number.isFinite(amount) && amount >= lot.basePrice && amount <= max && Math.abs(amount * 100 - Math.round(amount * 100)) < 1e-7;
        const isRevealing = Boolean(state.sealedRevealOrder);
        const eligible = mine !== undefined && !isRevealing && !state.revealed && canSealedBid(state, mine);
        return <section className="matchroom" aria-label="Sealed auction table" style={{ order: 0 }}>
          <span className="auction-stadium-light-sweep" aria-hidden="true" />
          <span className="auction-fireworks" aria-hidden="true"><i /><i /><i /></span>
          <div className="matchroom-top"><div className="matchroom-live"><i /> {state.pool === 'goated' ? 'GOATED IPL · SEALED' : 'SEALED AUCTION'} <span>/</span> {set?.name ?? 'PLAYER AUCTION'}</div><div className="matchroom-top-actions"><b className="sealed-submission-count">{new Set([...Object.keys(state.sealedBids).map(Number), ...state.passed]).size}/{state.teams.length} SEALED</b><span>LOT {state.lotIndex + 1} / {state.lots.length}</span></div></div>
          <ModeSignatureCue mode="sealed" muted={state.muted} eventKey={state.revealed ? `winner:${state.lotIndex}` : isRevealing ? `open:${state.lotIndex}:${state.sealedRevealCount ?? 0}` : null} label={state.revealed ? 'VAULT WINNER' : 'OPENING SEALED BIDS'} celebrate={state.revealed && state.bidder !== null} />
          <ModeArena mode="sealed" phase={`${state.lotIndex}:${state.revealed ? 'winner' : isRevealing ? `open-${state.sealedRevealCount ?? 0}` : 'locked'}`} status={state.revealed ? 'Winning bid revealed' : isRevealing ? 'Opening sealed bids' : state.showRatings ? 'Bids are private until reveal' : 'Bids and player ratings hidden'} muted={state.muted} active={isRevealing || state.revealed} />
          <div className="matchroom-arena">
            <AuctionLotCard key={lot.id} player={lot} lotNumber={state.lotIndex + 1} showRatings={state.showRatings} onOpen={() => setProfile(lot.id)} />
            <div className="matchroom-bid-display"><SealedVaultMark /><div className={`matchroom-timer ${sealSeconds <= 5 && !isRevealing ? 'closing' : ''} ${sealSeconds <= 3 && !isRevealing ? 'urgent' : ''} ${sealSeconds === 1 && !isRevealing ? 'final-second' : ''}`} style={{ '--timer-progress': `${Math.max(0, Math.min(100, sealSeconds / SEALED_REVEAL_SECONDS * 100))}%` } as React.CSSProperties} role="timer" aria-label={`${sealSeconds} seconds remaining`}><span>{isRevealing ? 'OPENING' : 'TIME LEFT'}</span><strong>{sealSeconds}<small>s</small></strong><i><b style={{ width: `${Math.max(0, Math.min(100, sealSeconds / SEALED_REVEAL_SECONDS * 100))}%` }} /></i></div><div className="matchroom-price"><span>{state.revealed ? 'WINNING BID' : 'SEALED BIDS'}</span><strong>{state.revealed ? cr(state.bid ?? 0) : 'PRIVATE'}</strong><div>{state.revealed && state.bidder !== null ? `${state.teams[state.bidder].name} wins` : allSealed ? 'Everyone ready · opening shortly' : 'Edit until the reveal starts'}</div></div></div>
          </div>
          <AuctionPlayerBio player={lot} />
          {isRevealing ? <div className="matchroom-reveal" role="status" aria-live="polite"><div className="matchroom-section-head"><span>{state.revealed ? '✦ ALL BIDS OPEN' : '✦ VAULT OPENING'}</span><small>{state.revealed ? 'TOP 3 SPOTLIGHT' : 'ALL BIDS TOGETHER'}</small></div>{state.sealedRevealOrder?.slice(0, state.sealedRevealCount ?? 0).map((id, index, order) => { const topThreeStart = Math.max(0, order.length - 3); const topThree = index >= topThreeStart; return <div className={`matchroom-reveal-row ${topThree ? 'top-three' : ''} ${state.revealed && state.bidder === id ? 'winner' : ''}`} key={id} style={{ '--franchise': state.teams[id].color, '--row-index': index, '--top-three-delay': `${topThree ? (index - topThreeStart) * 140 : 0}ms` } as React.CSSProperties}><span><Crest name={state.teams[id].name} color={state.teams[id].color} size={18} /> {state.teams[id].name}</span><strong>{cr(state.sealedBids[id])}</strong>{state.revealed && state.bidder === id && <small>HIGHEST BID</small>}</div>; })}{!state.revealed && <p>Opening all sealed bids…</p>}</div> : <div className="matchroom-controls">
            <div className="matchroom-control-title"><div><span>YOUR BID</span>{mine !== undefined && (owned.length > 1 ? <select aria-label="Choose team for bidding" value={mine} onChange={(e) => setQuickTeam(Number(e.target.value))}>{owned.map((id) => <option key={id} value={id}>{state.teams[id].name}</option>)}</select> : <strong>{state.teams[mine].name}</strong>)}</div><div className="matchroom-budget"><span>PURSE <b>{mine === undefined ? '—' : cr(state.purses[mine])}</b></span><span>MAX <b>{mine === undefined ? '—' : cr(max)}</b></span></div></div>
            {mine === undefined ? <p className="matchroom-hint">Waiting for your team.</p> : submitted !== undefined && !editing ? <div className="matchroom-locked"><span>✓ BID SUBMITTED <b>{submitted >= 0 ? cr(submitted) : 'PRIVATE'}</b></span><button type="button" disabled={actionBusy} onClick={() => beginEdit(mine, submitted)}>Change bid</button></div> : <><div className="matchroom-custom"><label htmlFor="matchroom-sealed">YOUR SEALED TOTAL <span>₹ CR</span></label><div><input id="matchroom-sealed" type="number" inputMode="decimal" min={lot.basePrice} max={max} step="0.01" placeholder={String(submitted !== undefined && submitted >= 0 ? submitted : lot.basePrice)} value={drafts[mine] ?? ''} aria-invalid={draftText !== '' && !valid} disabled={actionBusy || !eligible} onKeyDown={(e) => { if (e.key === 'Enter' && eligible && valid) { e.preventDefault(); doSealed(mine); } }} onChange={(e) => setDrafts((d) => ({ ...d, [mine]: e.target.value }))} /><button type="button" disabled={actionBusy || !eligible || !valid} onClick={() => doSealed(mine)}>{submitted !== undefined ? 'UPDATE BID' : 'SUBMIT BID'}</button></div></div><div className="matchroom-sealed-quick" role="group" aria-label="Add to sealed bid">{[1, 2, 5].map((add) => { const base = Number.isFinite(amount) ? Math.max(lot.basePrice, amount) : lot.basePrice; return <button type="button" key={add} disabled={actionBusy || !eligible || round2(base + add) > max} onClick={() => setDrafts((d) => ({ ...d, [mine]: String(round2(base + add)) }))}>+{add} cr</button>; })}</div><button type="button" className="btn gold-outline sealed-max" disabled={actionBusy || !eligible} onClick={() => setSealedMax(mine)}>Max · {cr(max)}</button><div className="matchroom-bottom"><span>{state.passed.includes(mine) ? 'Passed this lot' : !eligible ? sealedBidBlockReason(state, mine) ?? 'Bidding closed' : valid ? `Minimum ${cr(lot.basePrice)} · change before reveal` : `Enter ${cr(lot.basePrice)} to ${cr(max)}, up to 2 decimals`}</span>{submitted !== undefined ? <button className="matchroom-pass" type="button" disabled={actionBusy} onClick={() => cancelEdit(mine)}>CANCEL</button> : <button className="matchroom-pass" type="button" disabled={actionBusy || !eligible} onClick={() => doPass(mine)}>PASS</button>}</div></>}
            {mine !== undefined && <BidSituation state={state} team={mine} />}
            {mine !== undefined && eligible && ((submitted !== undefined && submitted >= 0 && !editing) || valid) && <BidImpact purse={state.purses[mine]} max={max} amount={submitted !== undefined && submitted >= 0 && !editing ? submitted : amount} secret label={submitted !== undefined && !editing ? 'LOCKED BID · IF YOU WIN' : 'IF YOU WIN'} />}
            {actionBusy && <div className="bid-sync-inline">{syncMessage}</div>}
          </div>}
          <aside className="command-rail">
          {mine !== undefined && <AuctionSquadOverview compact state={state} teamId={mine} onOpen={() => setSquad(mine)} />}
          <div className="matchroom-teams"><div className="matchroom-section-head"><span>THE ROOM <b>· {state.teams.length} TEAMS</b></span><small>TAP A TEAM TO VIEW SQUAD</small></div><div className="matchroom-team-list">{state.teams.map((team, i) => <button type="button" className="matchroom-team" key={i} style={{ '--franchise': team.color } as React.CSSProperties} onClick={() => setSquad(i)} aria-label={`View the ${team.name} squad, ${(state.sealedBids[i] !== undefined ? 'SUBMITTED' : state.passed.includes(i) ? 'PASSED' : 'WAITING').toLowerCase()}, purse ${cr(state.purses[i])}`}><span className="matchroom-team-top"><Crest name={team.name} color={team.color} size={19} /><b className="team-full-name">{team.name}</b><b className="team-short-name">{teamCode(team.name)}</b>{mine === i && <em>YOU</em>}</span><span className="matchroom-team-bottom"><strong>{cr(state.purses[i])}</strong><span>{state.squads[i].length}/{state.maxSquad}</span></span><span className="matchroom-team-status">{state.sealedBids[i] !== undefined ? 'SUBMITTED' : state.passed.includes(i) ? 'PASSED' : 'WAITING'}</span></button>)}</div></div>
          </aside>
          <div className="matchroom-footer"><span>SEALED FLOOR</span><div>{roomControls}{mine !== undefined && <CommandDrawer title="Scouting" label="Scouting"><WarRoom state={state} team={mine} player={lot} /></CommandDrawer>}<button type="button" disabled={state.muted} onClick={() => announcePlayer(lot.id, lot.name)}>▶ Name</button><button type="button" disabled={state.muted} aria-pressed={musicOn && playingMusic} onClick={() => { if (musicOn && !playingMusic) { retryMusic(); return; } const next = !musicOn; setMusicOn(next); setMusicEnabled(next); }}>{musicOn && playingMusic ? '♫ Music on' : '♫ Music off'}</button></div></div>
        </section>;
      })()}
      <section className="arena-hero" style={{ order: 1 }} aria-label="Auction floor">
        <div className="arena-beam arena-beam-one" aria-hidden="true" />
        <div className="arena-beam arena-beam-two" aria-hidden="true" />
        <div className="arena-grid" aria-hidden="true" />
        <div className="arena-particles" aria-hidden="true"><i /><i /><i /><i /><i /><i /><i /><i /></div>
        <div className="arena-topline">
          <span className="arena-live"><i /> LIVE AUCTION</span>
          <span className="arena-edition">SEASON 2026 <b> / </b> {state.teams.length} TEAMS</span>
        </div>
        <div className="arena-headline">
          <div>
            <span className="arena-kicker"><span className="arena-kicker-mark">//</span> WELCOME TO THE ARENA <span>✦</span></span>
            <h2>THE AUCTION <em>FLOOR.</em></h2>
            <div className="arena-mode"><span /> {state.mode === 'open' ? 'OPEN BIDDING' : 'SEALED BIDDING'} <b>•</b> THE ROOM IS LIVE</div>
          </div>
          <div className="arena-lot-number"><span>ON THE BLOCK</span><strong>{String(state.lotIndex + 1).padStart(2, '0')}</strong><small> / {state.lots.length}</small></div>
        </div>
        <div className="arena-hud" aria-label="Auction status">
          <span><i className="hud-icon">◈</i><small>GAME MODE</small><b>{state.mode === 'open' ? 'OPEN BID' : 'SEALED BID'}</b></span>
          <span><i className="hud-icon">⌁</i><small>FRANCHISES</small><b>{String(state.teams.length).padStart(2, '0')} TEAMS</b></span>
          <span><i className="hud-icon">▰</i><small>LOT PROGRESS</small><b>{state.lotIndex + 1} / {state.lots.length}</b></span>
        </div>
        {set && <div className="arena-set-row">
          <div className="arena-set-copy"><span>SET {String(setIndex + 1).padStart(2, '0')} / {String(state.sets.length).padStart(2, '0')}</span><strong>{set.name}</strong><small>{set.to - state.lotIndex} players left</small></div>
          {authority && <button className="arena-skip" onClick={doSkipSet}>Host: skip set <span>↗</span></button>}
        </div>}
        <div className="arena-progress" role="progressbar" aria-label="Auction progress" aria-valuemin={0} aria-valuemax={state.lots.length} aria-valuenow={state.lotIndex + 1}>
          <span style={{ width: `${Math.min(100, ((state.lotIndex + 1) / Math.max(1, state.lots.length)) * 100)}%` }} />
        </div>
      </section>

      {state.mode === 'open' && (
        <div className={`bid-clock ${seconds <= 3 && !paused ? 'clock-danger' : ''}`} style={{ order: 3 }}>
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
              disabled={roomPaused}
              onClick={() => { const next = setOpenClockPaused(stateRef.current, !paused); if (next !== stateRef.current) update(next); }}
              aria-pressed={paused}
              aria-label={paused ? 'Resume the clock' : 'Pause the clock'}
            >
              {paused ? 'Resume' : 'Pause'}
            </button>
          ) : (
            <span className="clock-btn on">{paused ? 'Host paused' : 'Live'}</span>
          )}
        </div>
      )}

      {state.mode === 'sealed' && !state.revealed && !state.sealedRevealOrder && (
        <div className={`bid-clock sealed-clock ${sealSeconds <= 5 ? 'clock-danger' : ''}`} style={{ order: 3 }}>
          <span className={`clock-sec ${sealSeconds <= 5 ? 'low' : ''}`}>{sealSeconds}s</span>
          <div className="clock-track">
            <span
              style={{
                width: `${Math.max(0, Math.min(100, (sealSeconds / SEALED_REVEAL_SECONDS) * 100))}%`,
              }}
            />
          </div>
          <span className="clock-hint">
            {state.sealedClock?.deadlineMs === null ? 'Clock paused · bids stay editable' : allSealed ? 'All ready · opening shortly' : 'Edit until reveal · opens at zero'}
          </span>
          {authority && <button type="button" className={`clock-btn ${state.sealedClock?.deadlineMs === null ? 'on' : ''}`} disabled={roomPaused || !state.sealedClock} aria-pressed={state.sealedClock?.deadlineMs === null} onClick={() => { const next = setSealedClockPaused(stateRef.current, stateRef.current.sealedClock?.deadlineMs !== null); if (next !== stateRef.current) update(next); }}>{state.sealedClock?.deadlineMs === null ? 'Resume' : 'Pause'}</button>}
        </div>
      )}

      <div className="auction-tags" style={{ order: 5 }}>
        {shortlist.includes(lot.id) && <span className="scout-alert" role="status">YOUR SHORTLIST · ON THE BLOCK</span>}
        <span className="pill">{state.showRatings ? 'Ratings on' : 'Blind mode'}</span>
        <span className="pill">
          Bots: {state.botLevel === 'easy' ? 'Easy' : state.botLevel === 'normal' ? 'Normal' : 'Hard'}
        </span>
        {state.pool !== 'mixed' && <span className="pill gold">{POOL_NAMES[state.pool]}</span>}
        <button type="button" className="name-voice-toggle" disabled={state.muted} aria-label={`Hear ${lot.name}'s name again`} title={state.muted ? 'Unmute audio to hear the name' : 'Replay player name'} onClick={() => announcePlayer(lot.id, lot.name)}><span aria-hidden="true">▶</span> Hear name</button>
        <button
          className={`music-toggle ${musicOn && !state.muted && playingMusic ? 'on' : ''}`}
          type="button"
          aria-pressed={musicOn && !state.muted && playingMusic}
          aria-label={musicOn && !state.muted && !playingMusic ? 'Play background music' : musicOn ? 'Turn background music off' : 'Turn background music on'}
          title={state.muted ? 'Unmute audio in the header to hear music' : 'Toggle background music'}
          onClick={() => { if (musicOn && !state.muted && !playingMusic) { retryMusic(); return; } const next = !musicOn; setMusicOn(next); setMusicEnabled(next); }}
        >
          <span className="music-bars" aria-hidden="true"><i /><i /><i /></span>
          {state.muted ? 'Music muted' : !musicOn ? 'Music off' : playingMusic ? 'Music on' : 'Tap for music'}
        </button>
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
              aria-label={`View the ${team.name} squad, ${(highTeam === i ? 'LEADING' : state.passed.includes(i) ? 'OUT' : (state.bidParticipants ?? []).includes(i) ? 'OUTBID' : full ? 'FULL' : 'READY').toLowerCase()}, purse ${cr(state.purses[i])}`}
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
                    {team.name} · {botStyle(state, i)}
                  </span>
                  <span className={`bp-need ${needs.length > 2 ? 'hot' : ''}`}>
                    {needs.length ? needs.join(' · ') : 'Squad ready'} · Targets: {botTargets(state, i).map((id) => playerById(id).name).join(', ')}
                  </span>
                </div>
              );
            })}
          </div>
        </details>
      )}

      <button
        className="card-open"
        onClick={() => setProfile(lot.id)}
        aria-label={`Open full profile for ${lot.name}`}
        style={{ order: 6 }}
      >
        <PlayerCard key={lot.id} player={lot} lotNumber={state.lotIndex + 1} showRatings={state.showRatings} />

      </button>

      <section className="scout-board" style={{ order: 9 }} aria-label="Scouting board">
        <div className="scout-heading"><div><span>◈ PRIVATE SCOUTING</span><h3>THE WATCHLIST<span>.</span></h3><p>Plan ahead. Your picks stay on this device.</p></div><div className="scout-counter"><b>{shortlistedAhead.length}</b><span>UP NEXT</span></div></div>
        <div className="scout-current"><div><small>ON THE BLOCK</small><strong>{lot.name}</strong></div><button type="button" aria-pressed={shortlist.includes(lot.id)} onClick={() => toggleShortlist(lot.id)}>{shortlist.includes(lot.id) ? 'Shortlisted' : 'Shortlist'}</button></div>
        <div className="scout-tabs" role="group" aria-label="Scouting board filter"><button type="button" className={!shortlistOnly ? 'active' : ''} aria-pressed={!shortlistOnly} onClick={() => { setShortlistOnly(false); setShowMoreLots(false); }}>Upcoming <b>{upcomingLots.length}</b></button><button type="button" className={shortlistOnly ? 'active' : ''} aria-pressed={shortlistOnly} onClick={() => { setShortlistOnly(true); setShowMoreLots(false); }}>Your shortlist <b>{shortlistedAhead.length}</b></button></div>
        <div className="scout-list">{visibleLots.slice(0, showMoreLots ? 30 : 5).map(({ id, number }) => {
          const player = playerById(id);
          return <div className="scout-row" key={id}><span className="scout-lot">{String(number).padStart(2, '0')}</span><button className="scout-player" type="button" onClick={() => setProfile(id)}><b>{player.name}</b><small>{player.role} · {player.country} · {cr(player.basePrice)} base</small></button><button className="scout-star" type="button" aria-label={`${shortlist.includes(id) ? 'Remove' : 'Add'} ${player.name} ${shortlist.includes(id) ? 'from' : 'to'} shortlist`} aria-pressed={shortlist.includes(id)} onClick={() => toggleShortlist(id)}>{shortlist.includes(id) ? 'SAVED' : 'ADD'}</button></div>;
        })}{visibleLots.length === 0 && <p className="scout-empty">{shortlistOnly ? 'No shortlisted players ahead. Add a player in Upcoming.' : 'No more players in the queue.'}</p>}</div>
        {visibleLots.length > 5 && <button type="button" className="scout-more" onClick={() => setShowMoreLots(!showMoreLots)}>{showMoreLots ? 'Show less ↑' : `Show next ${Math.min(30, visibleLots.length)} players ↓`}</button>}
        {showMoreLots && visibleLots.length > 30 && <p className="scout-empty">Showing the next 30 players. More appear as the auction progresses.</p>}
      </section>

      <div className="card bid-panel" style={{ marginTop: 12, order: 7 }}>
        <div className="bid-console-header"><span><i /> LIVE BIDDING <span className="console-bars" aria-hidden="true"><b /><b /><b /><b /></span></span><span className="bid-console-live">AUTO CLOSE <b>●</b></span></div>
        {state.mode === 'sealed' && state.sealedRevealOrder && <div className="sealed-reveal" role="status" aria-live="polite">
          <div className="sealed-reveal-heading"><span>✦ THE BIG REVEAL</span><small>{state.sealedRevealCount ?? 0} / {Object.keys(state.sealedBids).length} OPENED</small></div>
          <p>Lowest bids first. Highest bid revealed last.</p>
          <div className="sealed-reveal-list">
            {state.sealedRevealOrder.slice(0, state.sealedRevealCount ?? 0).map((teamId, index) => <div className={`sealed-reveal-card ${state.revealed && state.bidder === teamId ? 'winner' : ''}`} key={teamId}><span><Crest name={state.teams[teamId].name} color={state.teams[teamId].color} size={20} /> {state.teams[teamId].name}</span><strong>{cr(state.sealedBids[teamId])}</strong>{state.revealed && state.bidder === teamId && <small>HIGHEST BID</small>}</div>)}
            {!state.revealed && <div className="sealed-reveal-wait"><span>◈</span> {state.sealedRevealCount ? 'Opening next bid…' : 'Opening the envelopes…'}</div>}
          </div>
        </div>}
        <div className="current-bid">
          <div>
            <div className="label">{state.bid === null ? 'Base price' : 'Current bid'}</div>
            <div className="amount" key={bidShown}>
              {cr(bidShown)}
            </div>
          </div>
          <div className="bidder">
            {highTeam === null ? 'Awaiting first bid' : 'Leading the room'}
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

        {state.mode === 'sealed' && state.sealedRevealOrder ? null : state.mode === 'open' ? (
          <>
            <div className="bid-raise-card">
              <div className="increment-label"><span>⚡ CHOOSE YOUR RAISE</span><span>IN CRORE</span></div>
              <div className="inc-row" role="group" aria-label="Bid increment">
                {INCREMENTS.map((inc) => (
                  <button
                    key={inc}
                    type="button"
                    className={`inc ${increment === inc ? 'active' : ''}`}
                    aria-pressed={increment === inc}
                    onClick={() => setIncrement(inc)}
                  >
                    +{inc} <small>cr</small>
                  </button>
                ))}
              </div>
              <div className="bid-raise-preview"><span>{state.bid === null ? 'OPENING BID AT BASE PRICE' : 'NEXT BID'}</span><b>{cr(nextOpenBid(state, increment))}</b><small>{state.bid === null ? 'Raise applies after the first bid' : `includes +${increment} cr`}</small></div>
            </div>

            <div className="bid-list">
              {state.teams.map((team, i) => ({ team, i })).sort((a, b) => Number(seatOf(b.i)) - Number(seatOf(a.i))).map(({ team, i }) => {
                const full = state.squads[i].length >= state.maxSquad;
                const passed = state.passed.includes(i);
                const isHigh = state.bidder === i;
                const canBid = canOpenBid(state, i, increment);
                const maxBid = maxBidFor(state, i);
                const needs = squadNeeds(state.squads[i]);
                const reason = openBidBlockReason(state, i, increment) ?? '';
                const hasBid = (state.bidParticipants ?? []).includes(i);
                const minimum = state.bid === null ? lot.basePrice : round2(state.bid + 0.01);
                const customText = openDrafts[i]?.trim() ?? '';
                const customReason = customText ? openBidAmountReason(state, i, Number(customText)) : null;
                const status = isHigh ? 'LEADING' : passed ? 'PASSED' : hasBid ? 'OUTBID' : full ? 'SQUAD FULL' : maxBid < minimum ? 'PURSE SHORT' : 'READY';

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
                      <span className={`floor-status ${isHigh ? 'leading' : passed ? 'passed' : hasBid ? 'outbid' : ''}`}>{status}</span>
                      <span className="sub">
                        {cr(state.purses[i])} · {state.squads[i].length}/{state.maxSquad} · ✈
                        {overseasCap - overseasLeft(state, i)}/{overseasCap}
                        {reason ? ` · ${reason}` : ''}
                      </span>
                      {seatOf(i) && canBid && <div className="purse-forecast" aria-label={`${team.name} budget forecast`}><span>If you win at {cr(nextOpenBid(state, increment))}</span><strong>{cr(round2(state.purses[i] - nextOpenBid(state, increment)))} <small>purse left</small></strong><span>Includes {cr(round2(state.purses[i] - maxBid))} minimum squad reserve</span></div>}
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
                    <button type="button" className="floor-squad-link" onClick={() => setSquad(i)} aria-label={`View the ${team.name} squad, ${status.toLowerCase()}, purse ${cr(state.purses[i])}`}>Squad ↗</button>
                    {team.bot ? (
                      <span className="pill">Bot</span>
                    ) : !seatOf(i) ? (
                      <span className="pill">{isHigh ? 'Top bid' : 'Player'}</span>
                    ) : (
                      <>
                        <button className="btn small gold-outline" disabled={actionBusy || !canBid} onClick={() => doBid(i)}>
                          Bid {cr(nextOpenBid(state, increment))}
                        </button>
                        <button
                          className="btn small ghost"
                          disabled={actionBusy || !canOpenBid(state, i, 0.01)}
                          onClick={() => setMaxConfirm(i)}
                          title={`Bid up to ${cr(maxBid)}`}
                        >
                          Max
                        </button>
                        <button
                          className="btn small ghost"
                          disabled={actionBusy || isHigh || passed || full}
                          onClick={() => doPass(i)}
                        >
                          Pass
                        </button>
                        <div className="open-custom-entry">
                          <div className="open-custom-heading"><label htmlFor={`open-total-${i}`}>CUSTOM TOTAL <span>· ₹ CR</span></label><span>MAX {cr(maxBid)}</span></div>
                          <div className="open-custom-controls"><input id={`open-total-${i}`} type="number" inputMode="decimal" min={minimum} max={maxBid} step="0.01" placeholder={String(minimum)} value={openDrafts[i] ?? ''} aria-invalid={Boolean(customReason)} aria-describedby={`open-hint-${i}`} disabled={actionBusy} onChange={(e) => setOpenDrafts((d) => ({ ...d, [i]: e.target.value }))} /><button type="button" className="open-custom-submit" disabled={actionBusy || !customText || Boolean(customReason)} onClick={() => doCustomBid(i)}>Place total ↗</button></div>
                          <div id={`open-hint-${i}`} className={`open-custom-hint ${customReason ? 'error' : ''}`}>{customReason ?? `Minimum ${cr(minimum)} · Reserve ${cr(round2(state.purses[i] - maxBid))}`}</div>
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="auto-close-note"><span className="auto-close-icon">◷</span><span><b>Automatic sale</b> · Highest bid wins when the clock hits zero. No bids? The player goes unsold.</span></div>
          </>
        ) : (
          <>
            <div className="small muted" style={{ marginBottom: 10 }}>
              Submit a hidden bid and change it until reveal starts. Once everyone submits or passes, bids open shortly. Priority this lot: {priority.map((p) => state.teams[p].name).join(' → ')}.
              On a tie, the team earlier in that list wins.
            </div>
            <div className="bid-list">
              {state.teams.map((team, i) => ({ team, i })).sort((a, b) => Number(seatOf(b.i)) - Number(seatOf(a.i))).map(({ team, i }) => {
                const full = state.squads[i].length >= state.maxSquad;
                const passed = state.passed.includes(i);
                const submitted = state.sealedBids[i];
                const eligible = canSealedBid(state, i);
                const maxBid = maxBidFor(state, i);
                const needs = squadNeeds(state.squads[i]);
                const draftText = drafts[i]?.trim() ?? '';
                const draftAmount = draftText ? Number(draftText) : (submitted !== undefined && submitted >= 0 ? submitted : lot.basePrice);
                const validDraft = Number.isFinite(draftAmount) && draftAmount >= lot.basePrice && draftAmount <= maxBid && Math.abs(draftAmount * 100 - Math.round(draftAmount * 100)) < 1e-7;
                return (
                  <div className="bid-row sealed-team-row" key={i} style={{ borderLeftColor: team.color }}>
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
                        {!eligible && !state.revealed && !passed && <span> · {sealedBidBlockReason(state, i) ?? 'Bidding closed'}</span>}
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
                    ) : submitted !== undefined && !state.sealedEditing?.includes(i) ? (
                      <div className="sealed-locked"><span>✓ BID SUBMITTED <b>{submitted >= 0 ? cr(submitted) : 'PRIVATE'}</b></span><button type="button" className="sealed-edit" disabled={actionBusy} onClick={() => beginEdit(i, submitted)}>Change bid</button></div>
                    ) : (
                      <div className="sealed-bid-entry">
                        <div className="sealed-entry-top"><label htmlFor={`sealed-bid-${i}`}>YOUR SEALED BID <span>· CR</span></label><span>MAX {cr(maxBid)}</span></div>
                        <input
                          id={`sealed-bid-${i}`}
                          aria-label={`Sealed bid amount for ${team.name} in crore`}
                          aria-invalid={draftText !== '' && !validDraft}
                          className="bid-input"
                          type="number"
                          inputMode="decimal"
                          min={lot.basePrice}
                          max={maxBid}
                          step={0.25}
                          placeholder={String(submitted !== undefined && submitted >= 0 ? submitted : lot.basePrice)}
                          value={drafts[i] ?? ''}
                          disabled={actionBusy || !eligible}
                          onChange={(e) => setDrafts((d) => ({ ...d, [i]: e.target.value }))}
                        />
                        <div className="sealed-quick-add" role="group" aria-label={`Add to ${team.name} sealed bid`}>
                          {[1, 2, 5].map((add) => {
                            const base = Number.isFinite(draftAmount) ? Math.max(lot.basePrice, draftAmount) : lot.basePrice;
                            return <button type="button" key={add} disabled={actionBusy || !eligible || round2(base + add) > maxBid} onClick={() => setDrafts((d) => ({ ...d, [i]: String(round2(base + add)) }))}>+{add} cr</button>;
                          })}
                        </div>
                        <div className="sealed-entry-hint">{validDraft ? `Starts at ${cr(lot.basePrice)} · tap to add` : `Enter ${cr(lot.basePrice)} to ${cr(maxBid)}`}</div>
                        <div className="sealed-entry-actions">
                          <button className="btn small gold-outline" disabled={actionBusy || !eligible || !validDraft} onClick={() => doSealed(i)}>{submitted !== undefined ? 'Update bid' : 'Submit bid'}</button>
                          {submitted !== undefined ? <button className="btn small ghost" disabled={actionBusy} onClick={() => cancelEdit(i)}>Cancel</button> : <button className="btn small ghost" disabled={actionBusy || !eligible} onClick={() => doPass(i)}>Pass</button>}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="auto-close-note"><span className="auto-close-icon">◷</span><span><b>Automatic reveal</b> · Opens when everyone is ready or the clock hits zero. Highest bid wins; no bids means unsold.</span></div>
          </>
        )}

        <div className="floor-feed-label"><span><i /> THE FLOOR FEED</span><span>LIVE UPDATES</span></div>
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

      {maxConfirm !== null && <MaxBidDialog state={state} teamId={maxConfirm} player={lot.name} amount={cr(maxBidFor(state, maxConfirm))} disabled={actionBusy || !seatOf(maxConfirm) || !canOpenBid(state, maxConfirm, 0.01)} onClose={() => setMaxConfirm(null)} onConfirm={() => doMax(maxConfirm)} />}

      {sealedMax !== null && <MaxBidDialog state={state} teamId={sealedMax} player={lot.name} amount={cr(maxBidFor(state, sealedMax))} disabled={actionBusy || !seatOf(sealedMax) || state.revealed || Boolean(state.sealedRevealOrder) || !canSealedBid(state, sealedMax)} secret onClose={() => setSealedMax(null)} onConfirm={() => doSealedMax(sealedMax)} />}

      {customTeam !== null && <CustomBidDialog state={state} teamId={customTeam} value={openDrafts[customTeam] ?? ''} busy={actionBusy} onChange={(value) => setOpenDrafts((draft) => ({ ...draft, [customTeam]: value }))} onClose={() => setCustomTeam(null)} onConfirm={() => doCustomBid(customTeam)} />}

      {profile && <PlayerSheet player={playerById(profile)} showRatings={state.showRatings} onClose={() => setProfile(null)} />}
      {squad !== null && <TeamSquad state={state} teamId={squad} drawer={state.mode === 'open'} onClose={() => setSquad(null)} />}

      {flash &&
        createPortal(
          <div className={`stamp-layer ${flash.kind} ${flash.mine ? 'mine' : ''}`} style={{ '--sale-color': state.teams.find(team => team.name === flash.team)?.color ?? '#d5ab45' } as React.CSSProperties} aria-live="polite">
            {flash.kind === 'sold' &&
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
              {flash.kind === 'sold' && <span className="stamp-team-crest"><Crest name={flash.team ?? ''} color={state.teams.find(team => team.name === flash.team)?.color ?? '#d5ab45'} size={45}/></span>}
              <span className="stamp-hammer" aria-hidden="true" /><span className="stamp-word">{flash.kind === 'sold' ? 'Sold' : 'Unsold'}</span>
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

function MaxBidDialog({ state, teamId, player, amount, disabled, secret = false, onClose, onConfirm }: { state: GameState; teamId: number; player: string; amount: string; disabled: boolean; secret?: boolean; onClose: () => void; onConfirm: () => void }) {
  const dialog = useModalFocus(onClose);
  const max = maxBidFor(state, teamId);
  return createPortal(<div className="modal-backdrop" onClick={onClose}>
    <div ref={dialog} tabIndex={-1} className="modal max-bid-dialog" role="dialog" aria-modal="true" aria-labelledby="max-bid-title" onClick={(event) => event.stopPropagation()}>
      <div className="sheet-handle" aria-hidden="true" /><h3 id="max-bid-title">Confirm maximum bid</h3>
      <p>{state.teams[teamId].name} will bid <strong>{amount}</strong> for {player}.{secret ? ' The bid stays private until the reveal.' : ''}</p>
      <p className="max-bid-warning">This uses your maximum available budget while keeping the required squad reserve.</p>
      <BidImpact purse={state.purses[teamId]} max={max} amount={max} secret={secret} />
      <div className="max-bid-actions"><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary" disabled={disabled} onClick={onConfirm}>Confirm {amount}</button></div>
    </div></div>, document.body);
}

function CustomBidDialog({ state, teamId, value, busy, onChange, onClose, onConfirm }: { state: GameState; teamId: number; value: string; busy: boolean; onChange: (value: string) => void; onClose: () => void; onConfirm: () => void }) {
  const dialog = useModalFocus(onClose);
  const text = value.trim();
  const amount = Number(text);
  const reason = text ? openBidAmountReason(state, teamId, amount) : null;
  const max = maxBidFor(state, teamId);
  const lot = currentLot(state);
  const stats = squadStats(state.squads[teamId]);
  return createPortal(<div className="modal-backdrop" onClick={onClose}>
    <div ref={dialog} tabIndex={-1} className="modal custom-bid-dialog" role="dialog" aria-modal="true" aria-labelledby="custom-bid-title" onClick={(event) => event.stopPropagation()}>
      <div className="sheet-handle" aria-hidden="true" /><h3 id="custom-bid-title">Custom bid</h3>
      <p>Enter the total bid for {state.teams[teamId].name}.</p>
      <label htmlFor="custom-bid-total">Exact total · ₹ cr</label>
      <input id="custom-bid-total" type="number" inputMode="decimal" min={state.bid === null ? lot?.basePrice : round2(state.bid + 0.01)} max={max} step="0.01" value={value} aria-invalid={Boolean(reason)} aria-describedby="custom-bid-reason" disabled={busy} onChange={(event) => onChange(event.target.value)} />
      <p id="custom-bid-reason" className={reason ? 'custom-bid-error' : 'small muted'}>{reason ?? `Maximum ${cr(max)}`}</p>
      {text && !reason && <><BidImpact purse={state.purses[teamId]} max={max} amount={amount} /><p className="small">If you win: squad {stats.size + 1}/{state.maxSquad} · overseas {stats.overseas + (lot && isOverseas(lot) ? 1 : 0)}/{overseasLimit(state)}</p></>}
      <div className="max-bid-actions"><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary" disabled={busy || !text || Boolean(reason)} onClick={onConfirm}>{busy ? 'Sending…' : 'Confirm bid'}</button></div>
    </div></div>, document.body);
}
