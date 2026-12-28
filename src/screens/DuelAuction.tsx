import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useModalFocus } from '../components/useModalFocus';
import type { GameState } from '../types';
import type { Net } from '../lib/room';
import { DUEL_RESULT_MS, duelBid, duelCards, duelMax, duelReady, expireDuel, nextDuel, revealDuel, setDuelSeconds } from '../lib/duel';
import { playerById } from '../lib/players';
import { cr } from '../lib/format';
import { botValue, chooseDraftPlayer } from '../lib/bot';
import { hashSeed, mulberry32 } from '../lib/rng';
import { PlayerFace } from '../components/PlayerFace';
import { PosterOrDynamic } from '../components/RatedPlayerPoster';
import { WarRoom } from '../components/WarRoom';
import { Crest } from '../components/Crest';
import { Icon } from '../components/Icon';
import { BidImpact } from '../components/BidImpact';
import { PlayerSheet } from '../components/PlayerSheet';
import { iplCareer } from '../lib/ratings';
import { buzz } from '../lib/sound';
import { ModeArena } from '../components/ModeArena';
import { HiddenRating } from '../components/HiddenRating';
import { CommandDrawer } from '../components/CommandDrawer';
import { speak } from '../lib/speech';

export function DuelAuction({ state, update, net, actionBusy = false, syncMessage = '' }: { state: GameState; update: (state: GameState) => void; net?: Net | null; actionBusy?: boolean; syncMessage?: string }) {
  const authority = net?.role !== 'guest' && state.roomPausedAt === undefined;
  const roomPaused = state.roomPausedAt !== undefined;
  const controls = (i: number) => !roomPaused && !state.teams[i]?.bot && (!net || (net.role === 'guest' ? net.me === i : (state.controllers?.[i] ?? (net.me === i ? 'host' : 'guest')) === 'host'));
  const owned = state.teams.map((_, i) => i).filter(controls);
  const [seat, setSeat] = useState(owned[0] ?? -1);
  const [pick, setPick] = useState('');
  const [amount, setAmount] = useState('');
  const [message, setMessage] = useState('');
  const [profile, setProfile] = useState<string | null>(null);
  const [showMax, setShowMax] = useState(false);
  const [autoToast, setAutoToast] = useState('');
  const [now, setNow] = useState(Date.now());
  const seenAuto = useRef('');
  const stateRef = useRef(state);
  const lastSubmit = useRef(0);
  stateRef.current = state;
  const cards = duelCards(state);
  const round = Math.floor(state.lotIndex / state.teams.length) + 1;
  const locked = Object.keys(state.duelBids ?? {}).length;
  const ready = duelReady(state);
  const finished = round === 12;
  const deadline = state.duelResults ? state.duelNextMs : state.duelDeadlineMs;
  const clockNow = state.roomPausedAt ?? now;
  const secondsLeft = deadline === undefined ? (state.duelResults ? Math.ceil(DUEL_RESULT_MS / 1000) : state.duelSeconds ?? 30) : Math.max(0, Math.ceil((deadline - clockNow) / 1000));
  const expired = !state.duelResults && deadline !== undefined && clockNow >= deadline;
  const priority = [...state.order.slice((round - 1) % state.teams.length), ...state.order.slice(0, (round - 1) % state.teams.length)];
  const results = [...(state.duelResults ?? [])].sort((a, b) => Number(Boolean(a.auto)) - Number(Boolean(b.auto)) || b.amount - a.amount || priority.indexOf(a.teamId) - priority.indexOf(b.teamId));
  const topReveal = Math.max(0, ...results.map(result => result.amount));
  useEffect(() => {
    if (state.duelResults && !state.muted) speak('Face off complete. The targets have been assigned.', 'bid');
  }, [state.duelResults, state.muted]);
  // Render the large cards only when the visible clock can change, rather than
  // repainting the whole screen five times per second on slower phones.
  useEffect(() => {
    let timer: number | undefined;
    if (roomPaused) { setNow(state.roomPausedAt!); return; }
    const tick = () => {
      const time = Date.now();
      setNow(time);
      if (deadline !== undefined && deadline > time) {
        const remaining = deadline - time;
        timer = window.setTimeout(tick, Math.max(20, remaining % 1000 || 1000));
      }
    };
    tick();
    return () => { if (timer !== undefined) window.clearTimeout(timer); };
  }, [deadline, roomPaused, state.roomPausedAt]);
  // Legacy saves get a fresh host-owned clock; modern deadlines survive reloads.
  useEffect(() => { if (authority && !roomPaused && state.phase === 'auction' && !state.duelResults && state.duelDeadlineMs === undefined) update(setDuelSeconds(state, state.duelSeconds ?? 30)); }, [authority, state.phase, state.duelResults, state.duelDeadlineMs, roomPaused]);
  useEffect(() => { if (authority && !roomPaused && state.phase === 'auction' && state.duelResults && state.duelNextMs === undefined) update({ ...state, duelNextMs: Date.now() + DUEL_RESULT_MS }); }, [authority, state.phase, state.duelResults, state.duelNextMs, roomPaused]);
  useEffect(() => {
    if (!authority || roomPaused || state.phase !== 'auction' || deadline === undefined) return;
    const index = state.lotIndex;
    const timer = window.setTimeout(() => {
      const current = stateRef.current;
      if (current.lotIndex !== index || current.phase !== 'auction') return;
      if (current.duelResults ? current.duelNextMs !== deadline : current.duelDeadlineMs !== deadline) return;
      const next = current.duelResults ? nextDuel(current) : expireDuel(current);
      if (next !== current) update(next);
    }, Math.max(0, deadline - Date.now()) + 10);
    return () => window.clearTimeout(timer);
  }, [authority, state.phase, state.lotIndex, deadline, Boolean(state.duelResults), roomPaused]);

  useEffect(() => { setPick(''); setAmount(''); setMessage(''); setShowMax(false); }, [state.lotIndex, seat]);
  useEffect(() => {
    const auto = (state.duelResults ?? []).filter(result => result.auto);
    const signature = `${state.lotIndex}:${auto.map(result => result.teamId).sort((a, b) => a - b).join(',')}`;
    if (!auto.length || signature === seenAuto.current) return;
    seenAuto.current = signature;
    const names = auto.map(result => `${state.teams[result.teamId].name} · ${playerById(result.playerId).name}`);
    setAutoToast(`Auto-pick${names.length > 1 ? 's' : ''}: ${names.join(' · ')}`);
    const timer = window.setTimeout(() => setAutoToast(''), 6500);
    return () => window.clearTimeout(timer);
  }, [state.duelResults, state.lotIndex, state.teams]);
  useEffect(() => {
    if (!authority || roomPaused || state.duelResults || state.phase !== 'auction') return;
    const bot = state.teams.findIndex((team, i) => team.bot && state.duelBids?.[i] === undefined);
    if (bot < 0) return;
    const timer = window.setTimeout(() => {
      const current = stateRef.current;
      if (current.duelResults || current.duelBids?.[bot] !== undefined || (current.duelDeadlineMs !== undefined && Date.now() >= current.duelDeadlineMs)) return;
      const choices = duelCards(current).map(playerById);
      const random = mulberry32(hashSeed(`${current.seed}:duel-bot:${current.lotIndex}:${bot}`));
      const chosen = chooseDraftPlayer(current, bot, choices.map(p => p.id));
      if (!chosen) return;
      const player = playerById(chosen);
      const value = botValue(current, bot, player) * (0.65 + random() * 0.25);
      const bid = Math.max(0.5, Math.min(duelMax(current, bot), Math.round(value * 2) / 2));
      update(duelBid(current, bot, player.id, bid));
    }, 650 + bot * 350);
    return () => window.clearTimeout(timer);
  }, [authority, state.lotIndex, state.duelBids, state.duelResults, state.phase, roomPaused]);

  useEffect(() => {
    if (!authority || roomPaused || !ready || state.duelResults) return;
    const index = state.lotIndex;
    const timer = window.setTimeout(() => {
      const current = stateRef.current;
      if (current.lotIndex === index && duelReady(current) && !current.duelResults) update(revealDuel(current));
    }, 1800);
    return () => window.clearTimeout(timer);
  }, [authority, ready, state.lotIndex, state.duelResults, roomPaused]);

  const submit = (provided?: number) => {
    const value = provided ?? Number(amount);
    if (actionBusy) return;
    if (expired) { setMessage('Time is up. Waiting for reveal.'); return; }
    if (!controls(seat) || !pick) { setMessage('Choose one player card first.'); return; }
    if ((provided === undefined && !amount) || !Number.isFinite(value) || value < 0.5 || value > duelMax(state, seat) || Math.abs(value * 100 - Math.round(value * 100)) > 1e-7) {
      setMessage(`Enter ₹0.5cr–${cr(duelMax(state, seat))}, with up to 2 decimals.`); return;
    }
    const next = duelBid(state, seat, pick, value);
    if (next !== state) { if (Date.now() - lastSubmit.current < 80) return; lastSubmit.current = Date.now(); buzz(12); setShowMax(false); update(next); setMessage(net?.role === 'guest' ? '' : 'Bid locked. Your choice stays hidden until reveal.'); if (net?.role !== 'guest') { setPick(''); setAmount(''); } }
  };
  const current = state.duelBids?.[seat];
  const selectedCareer = pick && state.showRatings ? iplCareer(playerById(pick).name) : undefined;
  useEffect(() => { if (net?.role === 'guest' && current) { setMessage('Bid confirmed by host. You can update it before reveal.'); } }, [current?.amount, current?.playerId, net?.role]);
  return (
    <main className={`duel-arena ${state.duelResults ? 'duel-is-revealed' : ''}`}>
      {autoToast && <div className="duel-auto-toast" role="status" aria-live="polite">⚡ {autoToast}</div>}
      {showMax && pick && <DuelMaxDialog player={playerById(pick).name} purse={state.purses[seat]} max={duelMax(state, seat)} disabled={actionBusy || !controls(seat) || ready || expired || Boolean(state.duelResults)} onClose={() => setShowMax(false)} onConfirm={() => submit(duelMax(state, seat))} />}
      {profile && <PlayerSheet player={playerById(profile)} showRatings={state.showRatings} onClose={() => setProfile(null)} />}
      <header className="duel-heading">
        <div><div className="duel-kicker"><i /> THE SECRET BID SHOWDOWN</div><h2>FACE <em>OFF</em><span className="duel-versus-mark">VS</span></h2><p>One bid. One player. Every round.</p></div>
        <div className="duel-round"><small>ROUND</small><b>{String(round).padStart(2, '0')}<span> / 12</span></b><small>{round <= 4 ? 'BOWLERS FIRST' : round <= 6 ? 'ALL-ROUNDERS' : round === 7 ? 'WICKETKEEPERS' : 'BATTERS'}</small></div>
      </header>
      <ModeArena mode="duel" phase={`${state.lotIndex}:${state.duelResults ? 'reveal' : pick ? 'target' : 'choose'}`} status={state.duelResults ? 'Targets assigned' : pick ? 'Target selected · lock your bid' : 'Choose a target and lock a private bid'} muted={state.muted} active={Boolean(state.duelResults)} />
      <div className="duel-clock-bar"><div className="duel-clock-readout"><span className="duel-clock-icon">◷</span><div><small>{state.duelResults ? (finished ? 'SQUAD BUILDING IN' : 'NEXT ROUND IN') : 'BIDDING CLOSES IN'}</small><strong className={secondsLeft <= 5 ? 'urgent' : ''}>{String(secondsLeft).padStart(2, '0')}<i> SEC</i></strong></div></div><div className="duel-clock-track"><span style={{ width: `${Math.max(0, Math.min(100, secondsLeft / (state.duelResults ? Math.ceil(DUEL_RESULT_MS / 1000) : state.duelSeconds ?? 30) * 100))}%` }} /></div><label>ROUND TIMER <select aria-label="Duel round timer" value={state.duelSeconds ?? 30} disabled={!authority || roomPaused} onChange={e => update(setDuelSeconds(stateRef.current, Number(e.target.value)))}><option value={10}>10 SEC</option><option value={20}>20 SEC</option><option value={30}>30 SEC</option></select><small>{authority ? 'Changing restarts current clock' : 'Host controls timer'}</small></label></div>
      <div className="duel-team-strip">{state.teams.map((team, i) => <div className="duel-team" key={i}><Crest name={team.name} color={team.color} size={30}/><div><b>{team.name}</b><small>{cr(state.purses[i])} LEFT · {state.squads[i].length}/12</small></div><span className={state.duelBids?.[i] !== undefined ? 'is-locked' : ''}>{state.duelResults ? 'DONE' : state.duelBids?.[i] !== undefined ? <><Icon name="lock" size={12}/> LOCKED</> : 'WAITING'}</span></div>)}</div>
      <div className="duel-stage-title"><div><span>THE LINEUP</span><h3>{state.duelResults ? 'THE REVEAL' : 'PICK YOUR TARGET'}</h3></div><p>{state.duelResults ? 'Every team gets one card at its own bid.' : `${state.teams.length} cards. One secret bid per team.`}</p></div>
      <div className={`duel-cards duel-cards-${cards.length}`} key={state.lotIndex}>
        {cards.map((id, index) => { const player = playerById(id); const result = state.duelResults?.find(r => r.playerId === id); return (
          <button type="button" key={id} className={`duel-card ${pick === id && !state.duelResults ? 'selected' : ''} ${result ? 'revealed' : ''}`} onClick={() => { if (!state.duelResults && controls(seat)) { setPick(id); setMessage(''); } }} disabled={actionBusy || !!state.duelResults || !controls(seat)} aria-pressed={pick === id} aria-label={`Select ${player.name}`} style={{ ['--card-index' as string]: index }}>
            <PosterOrDynamic player={player} showRatings={state.showRatings} note={result ? `${state.teams[result.teamId].name} · ${cr(result.amount)}` : pick === id ? 'TARGET SELECTED' : 'TAP TO SELECT'}><span className="duel-card-edge"/><span className="duel-card-shine" aria-hidden="true"/><span className="duel-card-number">{String(index + 1).padStart(2,'0')} <i> / </i> {player.role.toUpperCase()}</span>
            <span className="duel-card-rating">{state.showRatings ? <><b>{player.t20}</b><small>GAME OVR</small></> : <HiddenRating />}</span>
            <span className="duel-card-bg" aria-hidden="true">{player.role === 'Bowler' ? 'BOWL' : player.role === 'Wicketkeeper' ? 'KEEP' : player.role === 'All-rounder' ? 'ALL' : 'BAT'}</span>
            <span className="duel-portrait-halo" aria-hidden="true"/><span className="duel-portrait"><PlayerFace player={player} size={300} cardArtwork/></span>
            <span className="duel-card-bottom"><span className="duel-serial">ARENA SERIES <b>✦</b> {String(round).padStart(2,'0')}.{String(index + 1).padStart(2,'0')}</span><span className="duel-country">{player.country} <i>◆</i> {player.role}</span><strong>{player.name}</strong><span className="duel-card-stats" aria-label={state.showRatings ? "Game rating estimates" : "Ratings hidden"}>{state.showRatings ? <><span><small>BAT</small><b>{player.batting}</b></span><span><small>BOWL</small><b>{player.bowling}</b></span><span><small>FIELD</small><b>{player.fielding}</b></span></> : 'PLAYER RATINGS HIDDEN'}</span><span className="duel-card-cta">{result ? `${state.teams[result.teamId].name} · ${cr(result.amount)}${result.auto ? ' · AUTO' : result.fallback ? ' · FALLBACK' : ''}` : pick === id ? '✓ TARGET SELECTED' : 'SELECT PLAYER  ↗'}</span></span>
            </PosterOrDynamic>
          </button>
        ); })}
      </div>
      {state.duelResults ? <section className="duel-panel duel-reveal" aria-live="polite"><div className="duel-panel-head"><div><span>SEALED BIDS OPEN</span><h3>ROUND {round} RESULTS</h3></div><b>✓ COMPLETE</b></div><div className="duel-results">{results.map((r, rank) => <div key={r.teamId}><span><b className="duel-rank">{r.auto ? 'AUTO' : `#${rank + 1}`}</b><Crest name={state.teams[r.teamId].name} color={state.teams[r.teamId].color} size={25}/><b>{state.teams[r.teamId].name}</b></span><span>{playerById(r.playerId).name} <small>{r.auto ? '(timeout · auto allocation)' : r.fallback ? `(fallback · picked ${playerById(r.selectedId).name})` : '(direct win)'}</small></span><strong>{cr(r.amount)}</strong><div className="duel-result-power" aria-label={`Bid strength ${Math.round(r.amount / Math.max(0.01, topReveal) * 100)} percent of the leading bid`}><i><b style={{ width: `${Math.max(0, Math.min(100, r.amount / Math.max(0.01, topReveal) * 100))}%` }}/></i><small>{r.amount === topReveal ? 'TOP BID' : `${Math.round(r.amount / Math.max(0.01, topReveal) * 100)}% OF TOP`}</small></div></div>)}</div>{authority ? <button className="duel-submit" onClick={() => update(nextDuel(state))}>{finished ? 'BUILD YOUR XI →' : 'NEXT ROUND →'}</button> : <p className="duel-help">Next round starts automatically…</p>}</section>
      : <section className="duel-panel"><div className="duel-panel-head"><div><span>YOUR SECRET PLAY</span><h3>LOCK YOUR BID</h3></div><b><Icon name="lock" size={13}/> {locked}/{state.teams.length} LOCKED</b></div>
        {owned.length > 1 && <label className="duel-seat-select">Bid for <select aria-label="Choose team for secret bid" value={seat} onChange={e => setSeat(Number(e.target.value))}>{owned.map(i => <option key={i} value={i}>{state.teams[i].name}{state.duelBids?.[i] !== undefined ? ' · locked' : ''}</option>)}</select></label>}
        {controls(seat) ? <><p className="duel-help"><b>{state.teams[seat].name}</b> · {current ? 'Bid locked. You may update it before the reveal.' : 'Choose one card above, then enter your private bid.'}</p>{current && <div className="duel-confirmed"><span>✓ YOUR LOCKED BID</span><b>{playerById(current.playerId).name} · {cr(current.amount)}</b><small>Only your bid is visible to you.</small></div>}{pick && <div className="duel-picked"><span>TARGET <b>{playerById(pick).name}</b>{selectedCareer && <small>IPL CAREER · {selectedCareer.runs.toLocaleString('en-IN')} RUNS · {selectedCareer.wickets} WKTS</small>}</span><button type="button" onClick={() => setProfile(pick)}>VIEW PROFILE ↗</button></div>}{pick && !current && <p className="duel-help duel-fallback-warning">Collision warning: if another team wins this target, you will receive a remaining card for your full bid.</p>}<div className="duel-entry"><label>YOUR BID <span>CR</span><input type="number" inputMode="decimal" min="0.5" step="0.01" max={duelMax(state, seat)} value={amount} onChange={e => setAmount(e.target.value)} placeholder="0.50" aria-label="Secret bid in crore" disabled={actionBusy} onKeyDown={e => { if (e.key === 'Enter' && pick && !ready && !expired) { e.preventDefault(); submit(); } }}/></label><button className="duel-submit" onClick={() => submit()} disabled={actionBusy || !pick || ready || expired}>{actionBusy ? 'SENDING TO HOST…' : current ? 'UPDATE SECRET BID' : 'LOCK SECRET BID'} <span>↗</span></button></div><div className="duel-bid-presets" role="group" aria-label="Choose secret bid amount"><span>QUICK TOTAL</span>{[0.5, 1, 2, 5].map(value => <button type="button" key={value} disabled={actionBusy || value > duelMax(state, seat) || expired || ready} aria-pressed={amount !== '' && Number(amount) === value} onClick={() => setAmount(String(value))}>{cr(value)}</button>)}</div><button type="button" className="btn gold-outline duel-max" disabled={actionBusy || !pick || ready || expired} onClick={() => setShowMax(true)}>Max · {cr(duelMax(state, seat))}</button>{amount && <BidImpact purse={state.purses[seat]} max={duelMax(state, seat)} amount={Number(amount)} secret duel />}{actionBusy && <div className="bid-sync-inline">{syncMessage}</div>}<div className="duel-panel-foot">Minimum {cr(0.5)} · Max {cr(duelMax(state, seat))} · reserves {cr(0.5)} per remaining player</div>{message && <p className="duel-message" role="status">{message}</p>}</> : <p className="duel-help">Waiting for the other teams to lock their bids…</p>}
        {ready && <div className="duel-ready" role="status">ALL BIDS LOCKED · REVEALING…</div>}
      </section>}
      <div className="command-duel-tools"><CommandDrawer title="Face Off scouting and rules" label="Scouting & rules">
        {controls(seat) && <WarRoom state={state} team={seat} player={pick && cards.includes(pick) ? playerById(pick) : null} />}
        <p className="duel-rules">Same pick? Highest bid wins; other bidders get the remaining cards in bid order, at their own bid. Direct wins settle first; ties use rotating priority. If you miss the timer, a remaining card is assigned automatically for 0.5 cr. In an online room the host manages the clock.</p>
      </CommandDrawer></div>
    </main>
  );
}

function DuelMaxDialog({ player, purse, max, disabled, onClose, onConfirm }: { player: string; purse: number; max: number; disabled: boolean; onClose: () => void; onConfirm: () => void }) {
  const focus = useModalFocus(onClose);
  return createPortal(<div className="modal-backdrop" onClick={onClose}><div ref={focus} className="modal max-bid-dialog" tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="duel-max-title" onClick={event => event.stopPropagation()}><div className="sheet-handle" aria-hidden="true"/><h3 id="duel-max-title">Confirm maximum secret bid</h3><p>Bid {cr(max)} for {player}. Your choice remains private until reveal.</p><BidImpact purse={purse} max={max} amount={max} secret duel /><div className="max-bid-actions"><button type="button" className="btn ghost" onClick={onClose}>Cancel</button><button type="button" className="btn primary" disabled={disabled} onClick={onConfirm}>Confirm {cr(max)}</button></div></div></div>, document.body);
}
