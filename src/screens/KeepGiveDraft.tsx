import { useEffect, useRef, useState } from 'react';
import type { GameState } from '../types';
import type { Net } from '../lib/room';
import { draftCards, draftChoose, draftTurn } from '../lib/draft';
import { playerById } from '../lib/players';
import { hashSeed, mulberry32 } from '../lib/rng';
import { PlayerFace } from '../components/PlayerFace';
import { PosterOrDynamic } from '../components/RatedPlayerPoster';
import { WarRoom } from '../components/WarRoom';
import { Crest } from '../components/Crest';
import { PlayerSheet } from '../components/PlayerSheet';
import { TeamSquad } from '../components/TeamSquad';
import { ModeArena } from '../components/ModeArena';
import { ModeSignatureCue } from '../components/ModeSignatureCue';
import { HiddenRating } from '../components/HiddenRating';
import { CommandDrawer } from '../components/CommandDrawer';
import { DraftExchangeReveal } from '../components/DraftExchangeReveal';
import { DraftComparison } from '../components/DraftComparison';
import { speak } from '../lib/speech';
import { chooseDraftPlayer } from '../lib/bot';
import { playerCardArt } from '../lib/player-card-art';
import { ratedCardPoster } from '../lib/rated-card-poster';
import uploadedCardArt from '../data/uploaded-player-card-art.json';

export function KeepGiveDraft({ state, update, net, actionBusy = false, syncMessage = '' }: { state: GameState; update: (state: GameState) => void; net?: Net | null; actionBusy?: boolean; syncMessage?: string }) {
  const authority = net?.role !== 'guest' && state.roomPausedAt === undefined;
  const turn = draftTurn(state);
  const other = turn === 0 ? 1 : 0;
  const cards = draftCards(state).map(playerById);
  const round = Math.floor(state.lotIndex / 2) + 1;
  const pickSeconds = state.draftPickSeconds ?? 30;
  const [timerNow, setTimerNow] = useState(Date.now());
  const pickRemaining = state.draftDeadlineMs === undefined ? pickSeconds : Math.max(0, Math.ceil((state.draftDeadlineMs - timerNow) / 1000));
  const roomPaused = state.roomPausedAt !== undefined;
  const canChoose = !roomPaused && !state.teams[turn].bot && (!net || (net.role === 'guest' ? net.me === turn : (state.controllers?.[turn] ?? (turn === net.me ? 'host' : 'guest')) === 'host'));
  const [selected, setSelected] = useState<string | null>(null);
  const [exchange, setExchange] = useState<{ keep: string; give: string; keepId: string; giveId: string; team: string; other: string; round: number } | null>(null);
  const previousLot = useRef(state.lotIndex);
  const [profile, setProfile] = useState<string | null>(null);
  const [squad, setSquad] = useState<number | null>(null);
  const timedOutLot = useRef(-1);
  const stateRef = useRef(state); stateRef.current = state;
  useEffect(() => {
    setSelected(null);
    timedOutLot.current = -1;
    if (state.lotIndex > previousLot.current) {
      const [kept, given] = state.history.slice(-2);
      if (kept && given && kept.teamId !== null && given.teamId !== null && kept.teamId !== given.teamId && kept.round === given.round) {
        setExchange({ keep: playerById(kept.playerId).name, give: playerById(given.playerId).name,
          keepId: kept.playerId, giveId: given.playerId, team: state.teams[kept.teamId].name, other: state.teams[given.teamId].name, round: kept.round ?? Math.floor(state.lotIndex / 2) });
      }
    }
    previousLot.current = state.lotIndex;
  }, [state.lotIndex]);
  useEffect(() => {
    const nextState = { ...state, lotIndex: state.lotIndex + 2 };
    const nextPair = draftCards(nextState).map(playerById);
    nextPair.forEach((player) => {
      const uploaded = state.showRatings ? uploadedCardArt[player.id.replace(/-ipl$/, '') as keyof typeof uploadedCardArt] : undefined;
      const src = uploaded ?? ratedCardPoster(player, state.showRatings) ?? playerCardArt(player.id)?.url;
      if (src) { const image = new Image(); image.decoding = 'async'; image.src = src; }
    });
  }, [state.lotIndex, state.showRatings, state.seed, state.squads]);
  useEffect(() => {
    if (!exchange) return;
    if (!state.muted) speak(`Kept. ${exchange.keep}. Given to ${exchange.other}. ${exchange.give}.`, 'bid');
    const timer = window.setTimeout(() => setExchange(null), 4200);
    return () => window.clearTimeout(timer);
  }, [exchange]);
  useEffect(() => {
    if (state.mode !== 'draft' || state.phase !== 'auction') return;
    const timer = window.setInterval(() => setTimerNow(Date.now()), 200);
    return () => window.clearInterval(timer);
  }, [state.mode, state.phase]);
  useEffect(() => {
    if (!authority || roomPaused || state.mode !== 'draft' || state.phase !== 'auction') return;
    if (state.draftDeadlineMs === undefined) {
      const pickSeconds = state.draftPickSeconds ?? 30;
      update({ ...state, draftPickSeconds: pickSeconds as 15 | 20 | 25 | 30, draftDeadlineMs: Date.now() + pickSeconds * 1000 });
      return;
    }
    if (timerNow < state.draftDeadlineMs || timedOutLot.current === state.lotIndex) return;
    timedOutLot.current = state.lotIndex;
    const current = stateRef.current;
    const currentCards = draftCards(current);
    if (!currentCards.length) return;
    const rng = mulberry32(hashSeed(`${current.seed}:keep-give-timeout:${current.lotIndex}:${turn}`));
    const randomPlayer = currentCards[Math.floor(rng() * currentCards.length)];
    update(draftChoose(current, turn, randomPlayer));
  }, [authority, roomPaused, state.mode, state.phase, state.draftDeadlineMs, state.draftPickSeconds, state.lotIndex, timerNow, turn, update]);
  useEffect(() => {
    if (!authority || roomPaused || !state.teams[turn].bot || state.phase !== 'auction') return;
    const index = state.lotIndex;
    const timer = window.setTimeout(() => {
      const current = stateRef.current;
      if (current.lotIndex !== index || current.phase !== 'auction' || !current.teams[turn].bot) return;
      const chosen = chooseDraftPlayer(current, turn, draftCards(current), other);
      if (chosen) update(draftChoose(current, turn, chosen));
    }, 1800);
    return () => window.clearTimeout(timer);
  }, [authority, state.lotIndex, state.phase, turn, roomPaused]);
  const choose = (id: string) => {
    if (!canChoose || actionBusy || exchange || !cards.some(p => p.id === id)) return;
    const given = cards.find(p => p.id !== id);
    if (!given) return;
    setSelected(id);
    if (net?.role === 'guest') { update({ ...state, draftChoice: { teamId: turn, playerId: id, lotIndex: state.lotIndex } }); }
    else update(draftChoose(state, turn, id));
  };
  const recent = state.history.slice(-2);
  const roleBalance = state.squads.map(ids => {
    const counts = { bat: 0, all: 0, bowl: 0, keeper: 0 };
    ids.map(playerById).forEach(player => {
      if (player.role === 'Batter') counts.bat += 1;
      else if (player.role === 'All-rounder') counts.all += 1;
      else if (player.role === 'Bowler') counts.bowl += 1;
      else counts.keeper += 1;
    });
    return counts;
  });
  const squadStrength = state.squads.map(ids => ids.length ? Math.round(ids.map(playerById).reduce((sum, player) => sum + player.t20, 0) / ids.length) : 0);
  return <main className="duel-arena keep-draft">
    <ModeSignatureCue mode="draft" muted={state.muted} eventKey={state.history.length >= 2 ? `exchange:${state.lotIndex}` : null} label="CARDS EXCHANGED" celebrate />
    {squad !== null && <TeamSquad state={state} teamId={squad} onClose={() => setSquad(null)} />}
    {profile && <PlayerSheet player={playerById(profile)} showRatings={state.showRatings} onClose={() => setProfile(null)} />}
    {exchange && <DraftExchangeReveal kept={playerById(exchange.keepId)} given={playerById(exchange.giveId)} keepTeam={state.teams.find(t => t.name === exchange.team)!} giveTeam={state.teams.find(t => t.name === exchange.other)!} showRatings={state.showRatings} round={exchange.round} onDismiss={() => setExchange(null)} onProfile={setProfile} />}
    <header className="duel-heading"><div><div className="duel-kicker"><i /> GOATED IPL · 1V1</div><h2>KEEP <em>OR GIVE</em><span>✦</span></h2><p>One choice. Two squads. Twelve stars each.</p></div><div className="duel-round"><small>PAIR</small><b>{String(round).padStart(2,'0')}<span> / 12</span></b><small>6 PICKS EACH</small><small className="draft-pick-clock">PICK TIMER · {pickRemaining}s</small></div></header>
    <ModeArena mode="draft" phase={`${state.lotIndex}:${selected ?? 'choose'}`} status={selected ? 'Keep your target · exchange the other card' : 'Choose one card to keep'} muted={state.muted} active={Boolean(selected)} />
    <div className="draft-progress-strip">{state.teams.map((team,i) => <button type="button" className={`draft-team team-inspect ${i === turn ? 'active' : ''}`} key={i} onClick={() => setSquad(i)} aria-label={`View ${team.name} squad`}><Crest name={team.name} color={team.color} size={38}/><div><strong>{team.name}</strong><small>{state.squads[i].length}/12 PLAYERS · {Math.floor(state.lotIndex / 4) + (state.lotIndex % 4 === 2 && state.order[0] === i ? 1 : 0)}/6 PICKS</small><span className="draft-role-balance" aria-label={`${roleBalance[i].bat} batters, ${roleBalance[i].all} all-rounders, ${roleBalance[i].bowl} bowlers, ${roleBalance[i].keeper} wicketkeepers`}><i>BAT {roleBalance[i].bat}</i><i>AR {roleBalance[i].all}</i><i>BOWL {roleBalance[i].bowl}</i><i>WK {roleBalance[i].keeper}</i></span><span className="draft-strength"><small>SQUAD STRENGTH</small><b>{state.showRatings ? squadStrength[i] : '—'}</b><i><span style={{ width: `${state.showRatings ? squadStrength[i] : 0}%` }}/></i></span></div><span>{i === turn ? 'CHOOSING' : 'RECEIVES'}</span></button>)}</div>
    <section className="draft-instructions"><div><span>PAIR {String(round).padStart(2,'0')} · MATCHED {cards[0]?.role.toUpperCase()}</span><h3>{state.teams[turn].name} chooses</h3><p>{canChoose ? `Choose one card to keep. ${state.teams[other].name} receives the other.` : state.teams[turn].bot ? 'Opponent is choosing one card. Your turn is next.' : `Waiting for ${state.teams[turn].name} to choose. Your turn is next.`}</p></div><div className="draft-timer-ring" style={{ '--timer-progress': `${Math.max(0, Math.min(1, pickRemaining / pickSeconds)) * 100}%` } as React.CSSProperties} role="timer" aria-label={`${pickRemaining} seconds to choose`}><b>{pickRemaining}</b><small>SEC</small></div></section>
    <div className="duel-cards duel-cards-2 draft-cards" key={state.lotIndex}>
      {cards.map((p,index) => <div className="draft-card-wrap" key={p.id}><button type="button" className={`duel-card draft-card ${selected === p.id ? 'selected' : ''}`} style={{ ['--card-index' as string]: index }} onClick={() => choose(p.id)} disabled={!canChoose || actionBusy || Boolean(exchange)} aria-label={`Keep ${p.name}`}>
        <PosterOrDynamic player={p} showRatings={state.showRatings} note={selected === p.id ? 'YOU KEEP THIS PLAYER' : selected ? `GIVE TO ${state.teams[other].name.toUpperCase()}` : 'TAP TO KEEP'}><span className="duel-card-edge"/><span className="duel-card-shine"/>{selected && <span className={`draft-card-status ${selected === p.id ? 'keep' : 'give'}`}>{selected === p.id ? '✓ KEEP' : '↗ GIVE'}</span>}<span className="duel-card-number">{String(index+1).padStart(2,'0')} / {p.role.toUpperCase()}</span><span className="duel-card-rating">{state.showRatings ? <><b>{p.t20}</b><small>GAME OVR</small></> : <HiddenRating />}</span><span className="duel-card-bg" aria-hidden="true">{p.role === 'Bowler' ? 'BOWL' : p.role === 'Wicketkeeper' ? 'KEEP' : p.role === 'All-rounder' ? 'ALL' : 'BAT'}</span><span className="duel-portrait-halo"/><span className="duel-portrait"><PlayerFace player={p} size={300} cardArtwork/></span><span className="duel-card-bottom"><span className="duel-serial">GOATED IPL <b>✦</b> {String(round).padStart(2,'0')}.{String(index+1).padStart(2,'0')}</span><span className="duel-country">{p.country} ◆ {p.role}</span><strong>{p.name}</strong><span className="duel-card-stats" aria-label={state.showRatings ? "Game rating estimates" : "Ratings hidden"}>{state.showRatings ? <><span><small>BAT</small><b>{p.batting}</b></span><span><small>BOWL</small><b>{p.bowling}</b></span><span><small>FIELD</small><b>{p.fielding}</b></span></> : 'RATINGS HIDDEN'}</span><span className="duel-card-cta">{selected === p.id ? '✓ YOU KEEP THIS PLAYER' : selected ? `GIVE TO ${state.teams[other].name.toUpperCase()}` : 'TAP TO KEEP ↗'}</span></span>
        </PosterOrDynamic>
      </button><button type="button" className="draft-view-button" onClick={() => setProfile(p.id)}>View player ↗</button></div>)}
      <DraftComparison players={cards} showRatings={state.showRatings} round={round} />
    </div>
    <div className="command-draft-footer">
    <div className="command-draft-tools"><span>{actionBusy ? syncMessage || 'Sending choice…' : canChoose ? `Your turn: choose a card. ${state.teams[other].name} receives the other.` : state.teams[turn].bot ? `${state.teams[turn].name} is choosing; waiting for the next pair.` : `Waiting for ${state.teams[turn].name} · next turn: ${state.teams[other].name}.`}</span>{(net ? net.me >= 0 : true) && <CommandDrawer title="Squad scouting" label="Scouting"><WarRoom state={state} team={net?.me ?? turn} player={canChoose && selected ? playerById(selected) : null} /></CommandDrawer>}</div>
    <CommandDrawer title="Draft squads" label="Squads">
      {recent.length === 2 && <section className="draft-last"><span>LAST PAIR</span>{recent.map(r => <div key={r.playerId}><b>{state.teams[r.teamId!].name}</b><strong>{playerById(r.playerId).name}</strong></div>)}</section>}
      <div className="draft-squads">{state.teams.map((team,i) => <details key={i}><summary>{team.name} · {state.squads[i].length}/12 PLAYERS</summary><div>{state.squads[i].length ? state.squads[i].map(id => <span key={id}>{playerById(id).name} <small>{playerById(id).role}</small></span>) : <p>Your squad starts here.</p>}</div></details>)}</div>
    </CommandDrawer>
    </div>
  </main>;
}
