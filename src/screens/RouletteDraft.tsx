import { useEffect, useMemo, useRef, useState } from 'react';
import type { GameState, Role } from '../types';
import type { Net } from '../lib/room';
import {
  finishRouletteRound, ROULETTE_PICK_MS, rouletteAddPick, rouletteCandidates, rouletteDraw,
  rouletteFixedRole, rouletteFranchises, rouletteOpenRoles, roulettePlayer, rouletteRemaining, startRouletteRound,
} from '../lib/roulette';
import { Crest, teamLogoUrl } from '../components/Crest';
import { RouletteWheel, wheelRotation } from '../components/RouletteWheel';
import { RoulettePlayerCard } from '../components/RoulettePlayerCard';
import { CommandDrawer } from '../components/CommandDrawer';
import { TeamSquad } from '../components/TeamSquad';
import { ModeSignatureCue } from '../components/ModeSignatureCue';
import { hashSeed, mulberry32 } from '../lib/rng';
import { speak } from '../lib/speech';
import { playWheelStop, playWheelTick } from '../lib/sound';
import { chooseDraftPlayer } from '../lib/bot';

const TEAM_CODES: Record<string, string> = {
  'Mumbai Indians': 'MI', 'Chennai Super Kings': 'CSK', 'Royal Challengers Bengaluru': 'RCB',
  'Kolkata Knight Riders': 'KKR', 'Delhi Capitals': 'DC', 'Rajasthan Royals': 'RR',
  'Sunrisers Hyderabad': 'SRH', 'Punjab Kings': 'PK', 'Gujarat Titans': 'GT', 'Lucknow Super Giants': 'LSG',
};
const ROLE_CODES: Record<Role, string> = { Batter: 'BAT', Bowler: 'BOWL', 'All-rounder': 'AR', Wicketkeeper: 'WK' };

export function RouletteDraft({ state, update, net, actionBusy = false }: {
  state: GameState; update: (state: GameState) => void; net?: Net | null; actionBusy?: boolean;
}) {
  const turn = state.rouletteTurn ?? 0;
  const [squad, setSquad] = useState<number | null>(null);
  const team = state.teams[turn];
  const fixedRole = state.rouletteStyle === 'fixed-order' ? rouletteFixedRole(state, turn) : null;
  const round = state.rouletteRound;
  const [franchise, setFranchise] = useState('');
  const [role, setRole] = useState<Role | null>(null);
  const [spinning, setSpinning] = useState<'franchise' | 'role' | null>(null);
  const [franchiseAngle, setFranchiseAngle] = useState(0);
  const [roleAngle, setRoleAngle] = useState(0);
  const [now, setNow] = useState(Date.now);
  const stateRef = useRef(state); stateRef.current = state;
  const spinTimer = useRef<number | undefined>(undefined);
  const finishSpin = useRef<(() => void) | null>(null);
  const expiredRound = useRef('');
  const isGuest = net?.role === 'guest';
  const authority = !isGuest;
  const controlledHere = isGuest ? net.me === turn : net?.role === 'host' ? state.controllers?.[turn] !== 'guest' : true;
  const paused = state.roomPausedAt !== undefined;
  const canAct = !actionBusy && !paused && !spinning && controlledHere && !team?.bot;
  const drawn = useMemo(() => rouletteDraw(state, turn), [state, turn]);
  const franchises = useMemo(() => rouletteFranchises(state).filter(name => fixedRole
    ? rouletteCandidates(state, name, fixedRole, turn).length > 0
    : rouletteOpenRoles(state, turn, name).length > 0), [state, fixedRole, turn]);
  const roles = franchise ? rouletteOpenRoles(state, turn, franchise) : [];
  const candidates = round ? rouletteCandidates(state, round.franchise, round.role, turn) : [];
  const seconds = round ? Math.max(0, Math.ceil((round.deadlineMs - (state.roomPausedAt ?? now)) / 1000)) : 10;
  const progress = round ? Math.max(0, Math.min(1, (round.deadlineMs - (state.roomPausedAt ?? now)) / ROULETTE_PICK_MS)) : 1;
  const recent = state.history.slice(-3).reverse();

  useEffect(() => {
    setFranchise(''); setRole(fixedRole); setFranchiseAngle(0); setRoleAngle(0); setSpinning(null);
    expiredRound.current = '';
    return () => { window.clearTimeout(spinTimer.current); finishSpin.current = null; };
  }, [turn, fixedRole]);
  useEffect(() => {
    if (!round) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 100);
    return () => window.clearInterval(timer);
  }, [round?.deadlineMs]);
  useEffect(() => {
    if (!authority || paused || !round || now < round.deadlineMs) return;
    const key = `${round.teamId}:${round.deadlineMs}`;
    if (expiredRound.current === key) return;
    expiredRound.current = key;
    const next = finishRouletteRound(stateRef.current, undefined, now);
    if (next !== stateRef.current) update(next);
  }, [authority, paused, round, now, update]);
  useEffect(() => {
    if (!team?.bot || !authority || paused || state.phase !== 'auction' || !franchises.length) return;
    const timer = window.setTimeout(() => {
      const current = stateRef.current;
      if (current.rouletteTurn !== turn) return;
      const rng = mulberry32(hashSeed(`${current.seed}:roulette:${current.history.length}:${turn}`));
      const franchise = franchises[Math.floor(rng() * franchises.length)];
      const availableRoles = rouletteOpenRoles(current, turn, franchise);
      const role = fixedRole ?? availableRoles[Math.floor(rng() * availableRoles.length)];
      const options = rouletteCandidates(current, franchise, role, turn);
      const chosen = chooseDraftPlayer(current, turn, options);
      if (chosen) update(rouletteAddPick(current, turn, chosen));
    }, 800);
    return () => window.clearTimeout(timer);
  }, [team?.bot, authority, paused, state, turn, franchises, fixedRole, update]);

  const beginRound = () => {
    const current = stateRef.current;
    if (isGuest) update({ ...current, rouletteStart: { teamId: turn, pickIndex: current.history.length } });
    else {
      const next = startRouletteRound(current, turn);
      if (next !== current) update(next);
    }
  };
  const spin = (wheel: 'franchise' | 'role') => {
    if (!canAct || !drawn || round || (wheel === 'role' && (!franchise || fixedRole))) return;
    setSpinning(wheel);
    if (wheel === 'franchise') setFranchiseAngle(wheelRotation(franchises.indexOf(drawn.franchise), franchises.length));
    else setRoleAngle(wheelRotation(roles.indexOf(drawn.role), roles.length));
    if (!state.muted) playWheelTick();
    const pickIndex = state.history.length;
    const finish = () => {
      finishSpin.current = null;
      const current = stateRef.current;
      if (current.rouletteTurn !== turn || current.history.length !== pickIndex || current.roomPausedAt !== undefined) { setSpinning(null); return; }
      if (!current.muted && wheel === 'franchise' && !fixedRole) playWheelStop();
      if (!current.muted) speak(wheel === 'franchise' ? `Franchise drawn. ${drawn.franchise}.` : `Role drawn. ${drawn.role}.`, 'bid');
      setSpinning(null);
      if (wheel === 'franchise') {
        setFranchise(drawn.franchise);
        if (fixedRole) { setRole(fixedRole); beginRound(); }
      } else { setRole(drawn.role); beginRound(); }
    };
    finishSpin.current = finish;
    spinTimer.current = window.setTimeout(finish, window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : wheel === 'franchise' ? 1650 : 1400);
  };
  const skipSpin = () => {
    window.clearTimeout(spinTimer.current);
    finishSpin.current?.();
  };
  const pick = (id: string) => {
    if (!canAct || !round || seconds <= 0 || !candidates.includes(id)) return;
    if (isGuest) update({ ...state, rouletteChoice: { teamId: turn, playerId: id, franchise: round.franchise, role: round.role } });
    else {
      const next = finishRouletteRound(state, id);
      if (next !== state) { update(next); if (!state.muted) speak(`${roulettePlayer(id).name} joins ${team.name}.`, 'bid'); }
    }
  };
  const shownFranchise = round?.franchise ?? franchise;
  const shownRole = round?.role ?? role;
  return <main className={`roulette-arena fortune-arena ${round ? 'fortune-selecting' : 'fortune-spinning'}`}>
    <ModeSignatureCue mode="roulette" muted={state.muted} eventKey={round ? `draw:${round.teamId}:${round.deadlineMs}` : null} label="WHEEL RESULT" celebrate />
    <div className="fortune-scenery" aria-hidden="true"><i/><i/><i/></div>
    <header className="fortune-header">
      <div><span className="fortune-eyebrow">GURU · SPIN & BUILD</span><h1>ROULETTE</h1></div>
      <div className="fortune-turn-label"><Crest name={team.name} color={team.color} size={36}/><div><small>YOUR TURN</small><strong>{team.name}</strong></div></div>
      <div className="fortune-round"><small>ROUND</small><strong>{String((state.squads[turn]?.length ?? 0) + 1).padStart(2, '0')} <i>/ 15</i></strong></div>
    </header>
    {squad !== null && <TeamSquad state={state} teamId={squad} onClose={() => setSquad(null)} />}
    <section className="fortune-scoreboard" aria-label="Live squad progress">
      {state.teams.map((entry, index) => {
        const picks = state.squads[index]?.length ?? 0;
        const percent = Math.max(0, Math.min(100, picks / 15 * 100));
        return <button type="button" onClick={() => setSquad(index)} className={`fortune-team-progress ${index === turn ? 'is-turn' : ''} ${picks >= 15 ? 'is-complete' : ''}`} key={`${entry.name}-${index}`} aria-label={`${entry.name}, ${picks} of 15 players${index === turn ? ', picking now' : ''}`}>
          <Crest name={entry.name} color={entry.color} size={25}/>
          <span className="fortune-team-code">{TEAM_CODES[entry.name] ?? entry.name}</span>
          <span className="fortune-team-count">{picks}<i>/15</i></span>
          <span className="fortune-team-meter" aria-hidden="true"><i style={{ width: `${percent}%` }}/></span>
        </button>;
      })}
    </section>
    {!round ? <section className="fortune-wheel-stage">
      <div className="fortune-main-wheel">
        <div className="fortune-wheel-platform" aria-hidden="true"/>
        <span className="fortune-step">01 · FRANCHISE DRAW</span>
        <RouletteWheel labels={franchises.map(name => TEAM_CODES[name] ?? name)} logos={franchises.map(teamLogoUrl)} rotation={franchiseAngle} spinning={spinning === 'franchise'}/>
        <div className="fortune-wheel-caption"><small>{shownFranchise ? 'FRANCHISE DRAWN' : 'FORTUNE WHEEL'}</small><strong>{shownFranchise || 'Spin the fortune wheel'}</strong></div>
        <button type="button" className="fortune-spin-button" disabled={spinning !== 'franchise' && (!canAct || Boolean(franchise) || !drawn)} onClick={() => spinning === 'franchise' ? skipSpin() : spin('franchise')}>{franchise ? 'FRANCHISE LOCKED ✓' : spinning === 'franchise' ? 'SKIP SPIN →' : 'SPIN FRANCHISE ↻'}</button>
      </div>
      <div className="fortune-side">
        <div className="fortune-role-wheel">
          <span className="fortune-step">02 · {fixedRole ? 'FIXED POSITION' : 'ROLE DRAW'}</span>
          {spinning === 'role' ? <RouletteWheel labels={(roles.length ? roles : ['Batter', 'Bowler', 'All-rounder', 'Wicketkeeper'] as Role[]).map(r => ROLE_CODES[r])} rotation={roleAngle} spinning /> : <div className="fortune-role-medallion"><span>{fixedRole ? ROLE_CODES[fixedRole] : 'ROLE'}</span></div>}
          <div className="fortune-wheel-caption"><small>{shownRole ? 'ROLE LOCKED' : 'NEXT POSITION'}</small><strong>{shownRole ?? 'Role wheel'}</strong></div>
          {!fixedRole && <button type="button" className="fortune-spin-button" disabled={spinning !== 'role' && (!canAct || !franchise || Boolean(role))} onClick={() => spinning === 'role' ? skipSpin() : spin('role')}>{role ? 'ROLE LOCKED ✓' : spinning === 'role' ? 'SKIP SPIN →' : 'SPIN ROLE ↻'}</button>}
        </div>
        {role && !round && <button type="button" className="fortune-spin-button" disabled={!canAct} onClick={beginRound}>SHOW PLAYER CARDS →</button>}
        <p className="fortune-instruction">{team?.bot ? 'Bot is drawing…' : !controlledHere ? 'Waiting for the active team…' : 'Draw a franchise, then reveal the available player cards.'}</p>
        <ol className="fortune-steps" aria-label="Draw progress">
          <li className={shownFranchise ? 'done' : 'current'}><b>1</b><span>Franchise draw</span></li>
          <li className={shownRole ? 'done' : shownFranchise ? 'current' : ''}><b>2</b><span>{fixedRole ? 'Fixed position' : 'Role draw'}</span></li>
          <li><b>3</b><span>Player reveal</span></li>
        </ol>
      </div>
    </section> : <section className="fortune-gallery">
      <div className="fortune-gallery-head">
        <div><span className="fortune-step">03 · PLAYER REVEAL</span><h2>{round.franchise} <em>· {round.role}</em></h2></div>
        <div className="fortune-countdown" role="timer" aria-label={`${seconds} seconds to choose`}><strong>{seconds}s</strong><small>TO PICK</small></div>
      </div>
      <div className="fortune-time-track"><i style={{ width: `${progress * 100}%` }}/></div>
      <div className="fortune-player-grid" style={{ '--card-count': candidates.length, '--wide-cols': candidates.length <= 8 ? candidates.length : Math.ceil(candidates.length / 2), '--compact-cols': candidates.length <= 6 ? candidates.length : Math.ceil(candidates.length / 2) } as React.CSSProperties}>
        {candidates.map((id, index) => <RoulettePlayerCard key={id} index={index} player={roulettePlayer(id)} showRatings={state.showRatings} disabled={!canAct || seconds <= 0} onPick={() => pick(id)}/>)}
      </div>
      <p className="fortune-gallery-note">Choose any available card. At zero, an available player is drawn automatically.</p>
    </section>}
    <footer className="fortune-footer">
      <div className="fortune-history"><small>RECENT PICKS</small>{recent.length ? recent.map((entry, i) => <span key={`${entry.playerId}-${i}`}>{roulettePlayer(entry.playerId).name}</span>) : <span>First draw</span>}</div>
      <CommandDrawer title="Your draft squad" label={`Squad · ${state.squads[turn]?.length ?? 0}/15`}>
        <section className="roulette-squad-preview"><h2>YOUR DRAFT SO FAR</h2>
          <div className="coach-advice"><span>XI ROLE COVERAGE</span>
            {([['Batter', 4], ['Bowler', 4], ['All-rounder', 2], ['Wicketkeeper', 1]] as const).map(([role, target]) =>
              <small key={role}>{role} · {Math.min(target, state.squads[turn].map(roulettePlayer).filter(p => p.role === role).length)}/{target}</small>)}
          </div>
          <div>{state.squads[turn]?.map(id => <span key={id}>{roulettePlayer(id).name} · {roulettePlayer(id).role}</span>)}{!state.squads[turn]?.length && <small>Your squad starts with this spin.</small>}</div>
        </section>
      </CommandDrawer>
    </footer>
  </main>;
}
