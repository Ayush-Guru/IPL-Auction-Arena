import { useEffect, useMemo, useState } from 'react';
import type { GameState, Role } from '../types';
import type { Net } from '../lib/room';
import { rouletteAddPick, rouletteCandidates, rouletteFixedRole, rouletteFranchises, roulettePlayer, rouletteRemaining, rouletteOpenRoles } from '../lib/roulette';
import { Crest } from '../components/Crest';
import { Icon } from '../components/Icon';
import { hashSeed, mulberry32 } from '../lib/rng';

const ROLE_ICONS: Record<Role, React.ReactNode> = {
  Batter: <Icon name="bat" size={14} />,
  Bowler: <Icon name="ball" size={14} />,
  'All-rounder': <Icon name="star" size={14} />,
  Wicketkeeper: <Icon name="glove" size={14} />,
};

export function RouletteDraft({ state, update, net, actionBusy = false }: { state: GameState; update: (state: GameState) => void; net?: Net | null; actionBusy?: boolean }) {
  const [franchise, setFranchise] = useState('');
  const [role, setRole] = useState<Role | null>(null);
  const [spinning, setSpinning] = useState(false);
  const remaining = rouletteRemaining(state);
  const turn = state.rouletteTurn ?? 0;
  const fixedRole = state.rouletteStyle === 'fixed-order' ? rouletteFixedRole(state, turn) : null;
  const franchises = useMemo(() => {
    const available = rouletteFranchises(state);
    return available.filter((name) => fixedRole ? rouletteCandidates(state, name, fixedRole, turn).length > 0 : rouletteOpenRoles(state, turn, name).length > 0);
  }, [state, fixedRole, turn]);
  const roles = fixedRole ? [fixedRole] : franchise ? rouletteOpenRoles(state, turn, franchise) : [];
  const candidates = franchise && role ? rouletteCandidates(state, franchise, role, turn) : [];
  const team = state.teams[turn];
  const isGuest = net?.role === 'guest';
  const controlledHere = isGuest ? net.me === turn : net?.role === 'host' ? state.controllers?.[turn] !== 'guest' : true;
  const canAct = !actionBusy && state.roomPausedAt === undefined && !spinning && controlledHere;

  useEffect(() => { setFranchise(''); setRole(fixedRole); }, [turn, fixedRole]);
  useEffect(() => {
    if (!team?.bot || isGuest || spinning || state.roomPausedAt !== undefined || state.phase !== 'auction') return;
    const timer = window.setTimeout(() => {
      const rng = mulberry32(hashSeed(`${state.seed}:roulette:${state.history.length}:${turn}`));
      const teamPick = franchises[Math.floor(rng() * franchises.length)];
      const availableRoles = rouletteOpenRoles(state, turn, teamPick);
      const pickedRole = fixedRole ?? availableRoles[Math.floor(rng() * availableRoles.length)];
      const options = rouletteCandidates(state, teamPick, pickedRole, turn);
      const playerId = options[Math.floor(rng() * options.length)];
      if (playerId) update(rouletteAddPick(state, turn, playerId));
    }, 800);
    return () => window.clearTimeout(timer);
  }, [team?.bot, isGuest, spinning, state, turn, franchises, fixedRole, update]);

  const spinFranchise = () => {
    if (!canAct || franchises.length === 0) return;
    setSpinning(true);
    const rng = mulberry32(hashSeed(`${state.seed}:franchise:${state.history.length}:${turn}`));
    const chosen = franchises[Math.floor(rng() * franchises.length)];
    window.setTimeout(() => { setFranchise(chosen); setRole(fixedRole); setSpinning(false); }, 950);
  };
  const spinRole = () => {
    if (!canAct || fixedRole || !franchise || roles.length === 0) return;
    setSpinning(true);
    const rng = mulberry32(hashSeed(`${state.seed}:role:${state.history.length}:${turn}:${franchise}`));
    const chosen = roles[Math.floor(rng() * roles.length)];
    window.setTimeout(() => { setRole(chosen); setSpinning(false); }, 850);
  };
  const pick = (id: string) => {
    if (!canAct || !candidates.includes(id)) return;
    if (isGuest && franchise && role) update({ ...state, rouletteChoice: { teamId: turn, playerId: id, franchise, role } });
    else update(rouletteAddPick(state, turn, id));
  };

  return <main className="roulette-arena">
    <header className="roulette-header"><div><span className="roulette-eyebrow">IPL ROULETTE · PLAYER DRAFT</span><h1>SPIN <em>&</em> BUILD</h1><p>{fixedRole ? 'Spin a franchise, then fill the next fixed squad position.' : 'Spin a franchise, spin a role, then choose your player.'}</p></div><div className="roulette-round"><small>ROUND</small><strong>{String(Math.max(1, Math.min(15, (state.squads[turn]?.length ?? 0) + 1))).padStart(2, '0')}<i> / 15</i></strong><small>{remaining.length} PLAYERS LEFT</small></div></header>
    <div className="roulette-scoreboard">{state.teams.map((entry, index) => <div className={`roulette-team ${index === turn ? 'active' : ''}`} key={entry.name}><Crest name={entry.name} color={entry.color} size={32}/><span>{entry.name}</span><b>{state.squads[index]?.length ?? 0}<small>/15</small></b></div>)}</div>
    <section className="roulette-turn"><span>{team?.bot ? 'BOT IS SPINNING…' : isGuest && net.me !== turn ? `WAITING FOR ${team?.name.toUpperCase()}` : `${team?.name.toUpperCase()} · YOUR PICK`}</span>
      <div className="roulette-wheels">
        <div className="roulette-wheel-card"><small>01 · FRANCHISE WHEEL</small><div className={`roulette-wheel-result ${spinning && !franchise ? 'rolling' : ''}`}>{franchise || 'SPIN A FRANCHISE'}</div><button type="button" disabled={!canAct || Boolean(franchise) || team?.bot} onClick={spinFranchise}>{franchise ? 'FRANCHISE LOCKED ✓' : 'SPIN FRANCHISE ↻'}</button><div className="roulette-chip-row">{franchises.map((name) => <span className={franchise === name ? 'on' : ''} key={name}>{name.replace(/ (Indians|Super Kings|Royals|Capitals|Knight Riders|Challengers|Titans|Kings|Super Giants|Risers)$/,'')}</span>)}</div></div>
        <div className="roulette-wheel-card"><small>{fixedRole ? '02 · FIXED POSITION' : '02 · ROLE WHEEL'} <i>{fixedRole ? `${(state.squads[turn]?.length ?? 0) + 1} OF 15` : franchise ? `${roles.length} SLOTS` : 'WAITING'}</i></small><div className={`roulette-wheel-result ${role ? 'role-result' : ''} ${spinning && franchise && !fixedRole ? 'rolling' : ''}`}>{role ? <>{ROLE_ICONS[role]} {role.toUpperCase()}</> : 'SPIN A ROLE'}</div>{fixedRole ? <button type="button" disabled>FIXED ORDER · NO ROLE SPIN</button> : <button type="button" disabled={!canAct || !franchise || Boolean(role) || team?.bot} onClick={spinRole}>{role ? 'ROLE LOCKED ✓' : 'SPIN ROLE ↻'}</button>}<div className="roulette-chip-row">{roles.map((name, index) => <span className={role === name ? 'on' : ''} key={`${name}-${index}`}>{ROLE_ICONS[name]} {name}</span>)}</div></div>
      </div>
      {role && franchise && <div className="roulette-player-picks"><div><small>YOUR {role.toUpperCase()} OPTIONS · {franchise}</small><strong>Choose one player</strong></div><div className="roulette-player-grid">{candidates.map((id) => { const player = roulettePlayer(id); return <button type="button" key={id} disabled={!canAct} onClick={() => pick(id)}><span>{ROLE_ICONS[player.role]}</span><b>{player.name}</b><small>{state.showRatings ? `${player.t20} OVR` : 'RATING HIDDEN'}</small></button>; })}</div></div>}
      {!franchise && <p className="roulette-note">Ten franchise slots. Each spin reveals a new path to your squad.</p>}
      {franchise && !role && <p className="roulette-note">The role wheel has {roles.length} player slots left for {franchise}. The selected slot disappears after your pick.</p>}
    </section>
    <section className="roulette-squad-preview"><h2>YOUR DRAFT SO FAR</h2><div>{state.squads[turn]?.map((id) => { const player = roulettePlayer(id); return <span key={id}>{ROLE_ICONS[player.role]} {player.name}</span>; })}{!state.squads[turn]?.length && <small>Your 15-player squad starts with this spin.</small>}</div></section>
  </main>;
}
