import { useEffect, useMemo, useRef, useState } from 'react';
import type { GameState, Lineup } from '../types';
import { cr } from '../lib/format';
import { playerById } from '../lib/players';
import { isBowlingOption, isOverseas, pickLineup, squadStats } from '../lib/squad';
import { pickRouletteLineup, roulettePlayer } from '../lib/roulette';
import { Crest } from '../components/Crest';
import { Icon } from '../components/Icon';
import { PlayerSketch } from '../components/PlayerSketch';
import { PlayerFace } from '../components/PlayerFace';
import { TeamJersey } from '../components/TeamJersey';
import { PlayerSheet } from '../components/PlayerSheet';
import { TeamChemistry } from '../components/TeamChemistry';
import { SquadFilters } from '../components/SquadFilters';
import { LineupPlan } from '../components/LineupPlan';
import { ImpactSelect } from '../components/ImpactSelect';
import { filterSquad, SQUAD_FILTERS, type SquadFilter } from '../lib/squad-filter';
import type { Net } from '../lib/room';
import {
  MAX_OVERSEAS_XI,
  MIN_BOWLING_OPTIONS,
  MIN_INDIAN_SQUAD,
  PICK_SECONDS,
  maxOverseasFor,
} from '../lib/constants';
import { shareSquadPoster } from '../lib/poster';

function bestLineup(state: GameState, teamId: number): Lineup {
  return state.mode === 'roulette' ? pickRouletteLineup(state.squads[teamId]) : pickLineup(state.squads[teamId]);
}
function balancedBattingOrder(ids: string[], resolvePlayer: typeof playerById) {
  return [...ids].sort((a, b) => {
    const pa = resolvePlayer(a), pb = resolvePlayer(b);
    const tier = (role: string) => role === 'Bowler' ? 2 : role === 'All-rounder' ? 1 : 0;
    return tier(pa.role) - tier(pb.role) || (pb.batting + pb.t20 * .35) - (pa.batting + pa.t20 * .35) || pa.name.localeCompare(pb.name);
  });
}

export function Squads({
  state,
  onConfirm,
  onStartSeason,
  onRestart,
  net,
  reconnecting = false,
  actionBusy = false,
}: {
  state: GameState;
  onConfirm: (teamId: number, lineup: Lineup, editOnly?: boolean) => void;
  onStartSeason: () => void;
  onRestart: () => void;
  net?: Net | null;
  reconnecting?: boolean;
  actionBusy?: boolean;
}) {
  const [editingTeam, setEditingTeam] = useState<number | null>(null);
  if (net) {
    return <OnlineSquads state={state} onConfirm={onConfirm} onStartSeason={onStartSeason} net={net} reconnecting={reconnecting} actionBusy={actionBusy} />;
  }
  if (editingTeam !== null) return <TeamPick key={`edit-${editingTeam}`} state={state} teamId={editingTeam} editing onCancel={() => setEditingTeam(null)} onConfirm={(team, lineup) => { onConfirm(team, lineup, true); setEditingTeam(null); }} />;
  if (state.selecting >= state.teams.length) {
    return <LineupSummary state={state} onStartSeason={onStartSeason} onRestart={onRestart} onEdit={setEditingTeam} />;
  }
  const previous = state.teams.findIndex((team, i) => i < state.selecting && !team.bot && state.lineups[i]);
  return (
    <TeamPick key={state.selecting} state={state} teamId={state.selecting} onConfirm={onConfirm} onEditPrevious={previous >= 0 ? () => setEditingTeam(previous) : undefined} />
  );
}

function OnlineSquads({
  state,
  onConfirm,
  onStartSeason,
  net,
  reconnecting,
  actionBusy,
}: {
  state: GameState;
  onConfirm: (teamId: number, lineup: Lineup) => void;
  onStartSeason: () => void;
  net: Net;
  reconnecting: boolean;
  actionBusy: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const pending = useRef<Lineup | null>(null);
  const me = net.me >= 0 ? net.me : 0;
  const roomPaused = reconnecting || state.roomPausedAt !== undefined;
  const lineup = state.lineups[me];
  useEffect(() => {
    const sent = pending.current;
    if (sent && lineup?.impact === sent.impact && lineup.xi.every((id, i) => id === sent.xi[i])) { pending.current = null; setEditing(false); }
  }, [lineup]);
  if (!lineup || editing) {
    return <TeamPick key={me} state={state} teamId={me} editing={Boolean(lineup)} actionBusy={actionBusy} onCancel={lineup ? () => setEditing(false) : undefined} onConfirm={(team, next) => {
      if (lineup && lineup.impact === next.impact && lineup.xi.every((id, i) => id === next.xi[i])) { setEditing(false); return; }
      pending.current = next; onConfirm(team, next);
    }} reconnecting={reconnecting} />;
  }
  const readyCount = state.teams.filter((t, i) => t.bot || Boolean(state.lineups[i])).length;
  return (
    <div>
      <div className="hero squad-franchise-hero" style={{ paddingTop: 0, position: 'relative', overflow: 'hidden' }}>
        <TeamJersey name={state.teams[me].name} manager={state.teams[me].owner || state.teams[me].name} className="squad-jersey-art" />
        <span className="pill gold">
          {net.role === 'host' ? 'Host' : 'Player'} · Room {net.code}
        </span>
        <h2 style={{ marginTop: 10, fontSize: 24 }}>Your XI is ready</h2>
        <p>
          {state.teams[me].name}: {state.mode === 'roulette' ? 'Select 11 from your 15-player squad. No impact player.' : '11 players plus one impact player.'} Bots pick their own best XI. Unclaimed teams get the best XI when the host starts.
        </p>
      </div>

      <div className="card">
        <div className="section-title">
          Teams ready · {readyCount}/{state.teams.length}
        </div>
        <div className="ready-list">
          {state.teams.map((team, i) => {
            const done = team.bot || Boolean(state.lineups[i]);
            return (
              <div className="ready-row" key={i}>
                <Crest name={team.name} color={team.color} size={14} />
                <span className="rr-name">{team.name}</span>
                <span className={`rr-state ${done ? 'ok' : ''}`}>
                  {team.bot ? 'Bot · auto' : done ? 'Ready' : 'Still picking'}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      <button className="btn ghost wide" style={{ marginTop: 12 }} disabled={roomPaused || actionBusy} onClick={() => setEditing(true)}>{state.mode === 'roulette' ? 'Edit XI' : 'Edit XI + impact'}</button>
      {net.role === 'host' ? (
        <button className="btn primary wide" style={{ marginTop: 14 }} disabled={roomPaused} onClick={onStartSeason}>
          Start the season
        </button>
      ) : (
        <div className="lobby-wait" style={{ marginTop: 14 }}>
          <span className="dot" />
          Waiting for the host to start the season
        </div>
      )}
    </div>
  );
}

function TeamPick({
  state,
  teamId,
  onConfirm,
  reconnecting = false,
  editing = false,
  actionBusy = false,
  onCancel,
  onEditPrevious,
}: {
  state: GameState;
  teamId: number;
  onConfirm: (teamId: number, lineup: Lineup) => void;
  reconnecting?: boolean;
  editing?: boolean;
  actionBusy?: boolean;
  onCancel?: () => void;
  onEditPrevious?: () => void;
}) {
  const team = state.teams[teamId];
  const roomPaused = reconnecting || state.roomPausedAt !== undefined;
  const squad = state.squads[teamId];
  const saved = state.lineups[teamId];
  const best = useMemo(() => state.mode === 'roulette' ? pickRouletteLineup(squad) : pickLineup(squad), [squad, state.mode]);
  const [xi, setXi] = useState<string[]>(saved?.xi ?? best.xi);
  const [impact, setImpact] = useState<string | null>(state.mode === 'roulette' ? null : saved?.impact ?? best.impact);
  const roulette = state.mode === 'roulette';
  const [left, setLeft] = useState(PICK_SECONDS);
  const [filter, setFilter] = useState<SquadFilter>('all');
  const [rosterOpen, setRosterOpen] = useState(() => typeof window !== 'undefined' && window.matchMedia('(min-width: 800px) and (orientation: landscape)').matches);
  const [profile, setProfile] = useState<string | null>(null);
  const finished = useRef(false);

  const resolvePlayer = roulette ? roulettePlayer : playerById;
  const roster = squad.map(resolvePlayer);
  const shown = filterSquad(roster, filter);
  const filterName = SQUAD_FILTERS.find((item) => item.id === filter)?.name ?? 'Players';
  const baseReport = squadStats(xi);
  const xiPlayers = xi.map(resolvePlayer);
  const report = roulette ? { ...baseReport,
    keepers: xiPlayers.filter(player => player.role === 'Wicketkeeper').length,
    bowling: xiPlayers.filter(player => player.role === 'Bowler' || player.role === 'All-rounder').length,
  } : baseReport;
  const impactPlayer = impact ? playerById(impact) : null;
  const impactOverseas = impactPlayer ? isOverseas(impactPlayer) : false;
  const xiRoles = xiPlayers.reduce<Record<string, number>>((counts, player) => { counts[player.role] = (counts[player.role] ?? 0) + 1; return counts; }, {});
  const strength = (stat: 'batting' | 'bowling' | 't20') => xiPlayers.length
    ? Math.round(xiPlayers.reduce((sum, player) => sum + player[stat], 0) / xiPlayers.length) : 0;

  const problems: string[] = [];
  if (xi.length !== 11) problems.push(`Pick 11 players. You have ${xi.length}.`);
  if (roulette) {
    for (const [role, count] of [['Batter', 4], ['Bowler', 4], ['All-rounder', 2], ['Wicketkeeper', 1]] as const) if ((xiRoles[role] ?? 0) !== count) problems.push(`Roulette XI needs ${count} ${role === 'Wicketkeeper' ? 'keeper' : role.toLowerCase() + (count > 1 ? 's' : '')}.`);
  } else if (!impact) problems.push('Pick one impact player.');
  if (report.keepers < 1) problems.push('Your XI needs a wicketkeeper.');
  if (report.bowling < MIN_BOWLING_OPTIONS) {
    problems.push(`Your XI needs ${MIN_BOWLING_OPTIONS} bowling options. You have ${report.bowling}.`);
  }
  if (report.overseas > MAX_OVERSEAS_XI) {
    problems.push(`Your XI has ${report.overseas} overseas players. The limit is ${MAX_OVERSEAS_XI}.`);
  }
  if (impactOverseas && report.overseas >= MAX_OVERSEAS_XI) {
    problems.push('An overseas impact player needs a spare overseas slot in the XI.');
  }

  const finish = (lineup: Lineup) => {
    if (finished.current) return;
    finished.current = true;
    onConfirm(teamId, lineup);
    // If a room snapshot rejects a stale or offline submission, allow a retry.
    window.setTimeout(() => { finished.current = false; }, 2000);
  };

  useEffect(() => {
    if (roomPaused || editing) return;
    if (left <= 0) {
      finish(problems.length === 0 ? { xi, impact } : best);
      return;
    }
    const timer = setTimeout(() => setLeft((v) => v - 1), 1000);
    return () => clearTimeout(timer);
  }, [left, roomPaused, editing]);

  const toggleXI = (id: string) => {
    if (xi.includes(id)) {
      setXi(xi.filter((x) => x !== id));
      return;
    }
    if (xi.length >= 11) return;
    if (impact === id) setImpact(null);
    setXi(balancedBattingOrder([...xi, id], resolvePlayer));
  };

  const toggleImpact = (id: string) => {
    if (impact === id) {
      setImpact(null);
      return;
    }
    if (xi.includes(id)) setXi(xi.filter((x) => x !== id));
    setImpact(id);
  };

  const mm = Math.floor(left / 60);
  const ss = String(left % 60).padStart(2, '0');

  return (
    <div className="squad-pick-page">
      <div className="hero squad-franchise-hero" style={{ paddingTop: 0, position: 'relative', overflow: 'hidden' }}>
        <TeamJersey name={team.name} manager={team.owner || team.name} className="squad-jersey-art" />
        <span className="pill gold">
          Team {teamId + 1} of {state.teams.length}
        </span>
        <div className="team-head">
          <Crest name={team.name} color={team.color} size={38} />
          <h2 style={{ fontSize: 24 }}>{team.name}</h2>
        </div>
        <p>
          {team.owner ? `Owner: ${team.owner} · ` : ''}
          {team.city} · {squad.length} players{state.mode !== 'draft' ? ` · ${cr(state.purses[teamId])} left` : ' · Draft squad'}
        </p>
      </div>

      {!editing && <div className="pick-clock">
        <div>
          <div className="clock-label">Time to pick</div>
          <div className="clock">
            {mm}:{ss}
          </div>
        </div>
        <div className="clock-bar">
          <span style={{ width: `${Math.max(0, (left / PICK_SECONDS) * 100)}%` }} />
        </div>
      </div>

      }
      <div className="pick-rules">
        <span className={xi.length === 11 ? 'flag ok' : 'flag'}>XI {xi.length}/11</span>
        {roulette ? <>
          <span className={xiRoles.Batter === 4 ? 'flag ok' : 'flag'}>BAT {xiRoles.Batter ?? 0}/4</span>
          <span className={xiRoles.Bowler === 4 ? 'flag ok' : 'flag'}>BOWL {xiRoles.Bowler ?? 0}/4</span>
          <span className={xiRoles['All-rounder'] === 2 ? 'flag ok' : 'flag'}>ALL {xiRoles['All-rounder'] ?? 0}/2</span>
          <span className={xiRoles.Wicketkeeper === 1 ? 'flag ok' : 'flag'}>WK {xiRoles.Wicketkeeper ?? 0}/1</span>
        </> : <>
          <span className={report.keepers >= 1 ? 'flag ok' : 'flag bad'}>Keeper {report.keepers}</span>
          <span className={report.bowling >= MIN_BOWLING_OPTIONS ? 'flag ok' : 'flag bad'}>Bowling {report.bowling}/{MIN_BOWLING_OPTIONS}</span>
        </>}
        <span className={report.overseas <= MAX_OVERSEAS_XI ? 'flag ok' : 'flag bad'}>
          Overseas {report.overseas}/{MAX_OVERSEAS_XI}
        </span>
        {!roulette && <span className={impact ? 'flag ok' : 'flag bad'}>Impact {impact ? 'set' : '—'}</span>}
      </div>

      <div className="squad-workbench">
      <section className="formation" aria-label="Playing eleven formation">
        <div className="formation-head"><strong>YOUR XI</strong><span>{xi.length} / 11</span></div>
        <div className="formation-pitch">
          {(['Wicketkeeper', 'Batter', 'All-rounder', 'Bowler'] as const).map(role => {
            const players = xiPlayers.filter(player => player.role === role);
            return players.length > 0 && <div className="formation-row" key={role} aria-label={role}>
              {players.map(player => <button type="button" className="formation-player" key={player.id} onClick={() => setProfile(player.id)} aria-label={`Open ${player.name} profile`}>
                <span className="formation-shirt" style={{ '--kit': team.color } as React.CSSProperties} aria-hidden="true">{player.name.trim().split(/\s+/).map(n => n[0]).slice(0, 2).join('')}</span>
                <span>{player.name.split(' ').slice(-1)[0]}</span>
              </button>)}
            </div>;
          })}
        </div>
        <div className="formation-progress" role="progressbar" aria-label="Players selected" aria-valuemin={0} aria-valuemax={11} aria-valuenow={xi.length}><span style={{ transform: `scaleX(${Math.min(1, xi.length / 11)})` }} /></div>
        <div className="formation-analysis">
          <TeamChemistry xi={xi}/>
          <div className="formation-roles" aria-label="Selected roles">{(['Wicketkeeper', 'Batter', 'All-rounder', 'Bowler'] as const).map(role => <span key={role}>{role} <b>{xiRoles[role] ?? 0}</b></span>)}</div>
          {state.showRatings && xiPlayers.length > 0 && <div className="formation-strength" aria-label="Average game ratings">{([['Batting', 'batting'], ['Bowling', 'bowling'], ['Overall', 't20']] as const).map(([label, stat]) => <div key={stat}><small>{label} avg.</small><b>{strength(stat)}</b><i><span style={{ width: `${strength(stat)}%` }}/></i></div>)}</div>}
        </div>
      </section>
      {profile && <PlayerSheet player={resolvePlayer(profile)} onClose={() => setProfile(null)} showRatings={state.showRatings} />}
      <div className="squad-roster-panel">
      <p className="tiny muted" style={{ marginBottom: 10 }}>
        {roulette ? 'Choose exactly 4 batters, 4 bowlers, 2 all-rounders and 1 wicketkeeper. No impact player.' : 'Your XI and batting order are ready automatically. Change the order, XI or impact player only if you want to.'}
      </p>

      <details className="lineup-editor" open={rosterOpen} onToggle={event => setRosterOpen(event.currentTarget.open)}>
      <summary><span><b>{roulette ? 'Change XI' : 'Change XI + impact'}</b><small>View squad and edit selections</small></span><span className="lineup-editor-toggle" aria-hidden="true">+</span></summary>
      <div className="lineup-editor-body">
      <div className="squad-browser-heading"><span>SQUAD <b>//</b> {filterName.toUpperCase()}</span><small>{shown.length} / {roster.length} PLAYERS</small></div>
      <SquadFilters players={roster} value={filter} onChange={setFilter} />
      {shown.length === 0 && <p className="squad-filter-empty">No {filterName.toLowerCase()} in this squad.</p>}
      <div className="pick-list">
        {shown.map((p) => {
          const id = p.id;
          const inXI = xi.includes(id);
          const isImp = impact === id;
          return (
            <div className={`pick-row ${inXI || isImp ? 'picked' : ''}`} key={id}>
              <PlayerFace player={p} size={40} />
              <div className="pick-info">
                <div className="nm">
                  {p.name}
                  {inXI ? <span className="tag gold">XI</span> : null}
                  {!roulette && isImp ? <span className="tag green">IMPACT</span> : null}
                </div>
                <div className="tiny muted pick-meta">
                  {p.role} · {isOverseas(p) ? p.country : 'India'}{state.showRatings ? ` · OVR ${p.t20}` : ''}
                </div>
              </div>
              <button
                className={`btn small ${inXI ? 'primary' : 'ghost'}`}
                disabled={!inXI && xi.length >= 11}
                onClick={() => toggleXI(id)}
              >
                XI
              </button>
              {!roulette && <button
                className={`btn small ${isImp ? 'green' : 'ghost'}`}
                onClick={() => toggleImpact(id)}
              >
                IMP
              </button>}
            </div>
          );
        })}
      </div>

      </div>
      </details>
      </div>
      </div>

      {!roulette && <ImpactSelect xi={xi} impact={impact} squad={squad} onChange={setImpact} />}
      <LineupPlan order={xi} onChange={setXi} resolvePlayer={resolvePlayer} />

      {problems.length > 0 && <div className="warn">{problems[0]}</div>}

      <div className="row squad-action-bar" style={{ marginTop: 12, gap: 10 }}>
        <button
          className="btn ghost grow"
          onClick={() => {
            setXi(best.xi);
            setImpact(best.impact);
          }}
        >
          Best XI
        </button>
        <button
          className="btn primary grow"
          disabled={roomPaused || actionBusy || problems.length > 0}
          onClick={() => finish({ xi, impact })}
        >
          {roulette ? 'Confirm XI' : 'Confirm XI + impact'}
        </button>
      </div>
      {onCancel && <button className="btn ghost wide" style={{ marginTop: 10 }} onClick={onCancel}>Cancel editing</button>}
      {onEditPrevious && <button className="btn ghost wide" style={{ marginTop: 10 }} onClick={onEditPrevious}>Edit previous team</button>}
      {!editing && <div className="footer-note">
        Every team gets {PICK_SECONDS / 60} minutes. When the clock hits zero, your current valid XI is submitted; otherwise the best XI is used.
      </div>}
    </div>
  );
}

function LineupSummary({
  state,
  onStartSeason,
  onRestart,
  onEdit,
}: {
  state: GameState;
  onStartSeason: () => void;
  onRestart: () => void;
  onEdit: (team: number) => void;
}) {
  const [shareNote, setShareNote] = useState<Record<number, string>>({});
  const overseasCap = maxOverseasFor(state.maxSquad);

  const share = async (teamId: number) => {
    const team = state.teams[teamId];
    const lineup = state.lineups[teamId] ?? bestLineup(state, teamId);
    const squad = state.squads[teamId].map(playerById);
    const xiSet = new Set([...lineup.xi, lineup.impact ?? '']);
    const res = await shareSquadPoster({
      team: team.name,
      owner: team.owner,
      city: team.city,
      color: team.color,
      seed: state.seed,
      size: squad.length,
      spent: Math.round((state.purse - state.purses[teamId]) * 100) / 100,
      purse: state.purses[teamId],
      draft: state.mode === 'draft',
      overseas: squad.filter(isOverseas).length,
      xi: lineup.xi.map((id) => ({
        name: playerById(id).name,
        role: playerById(id).role,
        country: playerById(id).country,
      })),
      impact: lineup.impact ? playerById(lineup.impact).name : null,
      squad: squad
        .filter((p) => !xiSet.has(p.id))
        .map((p) => ({ name: p.name, role: p.role })),
    });
    setShareNote((prev) => ({
      ...prev,
      [teamId]: res === 'shared' ? 'Shared' : res === 'saved' ? 'Card saved' : 'Could not make the card',
    }));
    setTimeout(() => setShareNote((prev) => ({ ...prev, [teamId]: '' })), 2600);
  };

  return (
    <div className="championship-summary">
      <div className="hero" style={{ paddingTop: 0 }}>
        <span className="pill gold">All teams are ready</span>
        <h2 style={{ marginTop: 10, fontSize: 24 }}>{state.mode === 'roulette' ? 'Final XIs · no impact player' : 'XIs and impact players'}</h2>
        <p>These teams are final. The season starts with a simulated toss in every match.</p>
      </div>

      {state.notices.length > 0 && (
        <details className="history card" style={{ marginBottom: 12 }}>
          <summary>{state.mode === 'draft' ? 'Draft notice' : 'Auto-fill notice'} ({state.notices.length})</summary>
          <ul className="notice-list" style={{ marginTop: 8 }}>
            {state.notices.map((n, i) => (
              <li key={i}>{n}</li>
            ))}
          </ul>
        </details>
      )}

      {state.teams.map((team, i) => {
        const lineup = state.lineups[i] ?? bestLineup(state, i);
        return (
          <div className="card squad-card" key={i}>
            <div className="squad-head">
              <div className="squad-id">
                <Crest name={team.name} color={team.color} size={26} />
                <div>
                  <h3>{team.name}</h3>
                  <div className="tiny muted">
                    {team.owner ? `Owner: ${team.owner}` : 'No owner set'} · {team.city}
                  </div>
                </div>
              </div>
              <div className="squad-head-actions">
                <span className="pill gold">{state.squads[i].length} players</span>
                {!team.bot && <button className="btn small ghost" onClick={() => onEdit(i)}>Edit XI</button>}
                <button className="btn small ghost" onClick={() => share(i)}>
                  <Icon name="share" size={13} />
                  {shareNote[i] || 'Share'}
                </button>
              </div>
            </div>
            <div className="squad-table">
              {lineup.xi.map((id, idx) => {
                const p = playerById(id);
                return (
                  <div className="sq-row" key={id}>
                    <span className="rk">{idx + 1}</span>
                    <PlayerSketch player={p} size={24} />
                    <span className="nm">
                      {p.name} <span className="role">{p.role}</span>
                    </span>
                    <span className="role">{isOverseas(p) ? p.country : 'India'}</span>
                    {state.showRatings && <span className="val">{p.t20}</span>}
                  </div>
                );
              })}
            </div>
            {lineup.impact && (
              <div className="impact-line">
                <span className="tag green">IMPACT</span>
                {playerById(lineup.impact).name}
                <span className="muted tiny">
                  {' '}
                  · {playerById(lineup.impact).role}{state.showRatings ? ` · OVR ${playerById(lineup.impact).t20}` : ''}
                </span>
              </div>
            )}
            <div className="tiny muted" style={{ marginTop: 6 }}>
              Squad: {state.squads[i].map(playerById).filter((p) => !isOverseas(p)).length} Indian ·{' '}
              {state.squads[i].map(playerById).filter(isOverseas).length}/{overseasCap} overseas ·{' '}
              {state.squads[i].map(playerById).filter(isBowlingOption).length} bowling options
            </div>
          </div>
        );
      })}

      <button className="btn primary wide" style={{ marginTop: 14 }} onClick={onStartSeason}>
        Start the season
      </button>
      <button className="btn ghost wide" style={{ marginTop: 10 }} onClick={onRestart}>
        Start a new auction
      </button>
      <div className="footer-note">
        Squad rule: {MIN_INDIAN_SQUAD} or more Indian players and at most {overseasCap} overseas players in a{' '}
        {state.maxSquad}-player squad.
      </div>
    </div>
  );
}
