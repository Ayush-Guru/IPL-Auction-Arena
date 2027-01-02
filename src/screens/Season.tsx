import { Odometer } from '../components/Odometer';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Fixture, GameState, Match, MatchPlayback, MatchView } from '../types';
import { buildTable } from '../lib/sim';
import { fixtureLabel, nextFixture } from '../lib/season';
import { Live } from './Live';
import { oversText, cr } from '../lib/format';
import { playerById } from '../lib/players';
import { matchTimeline, oldOverStep, revealedTimeline } from '../lib/match-timeline';
import { turningPoints } from '../lib/match-events';
import { hudModel } from '../lib/hud-model';
import { readMatchPreferences } from '../lib/match-preferences';
import { playerOfMatchFigures } from '../lib/match-story';
import { MatchRace } from '../components/MatchRace';
import { BroadcastMoment } from '../components/BroadcastMoment';
import { BroadcastPulse } from '../components/BroadcastPulse';
import { FormGuide } from '../components/FormGuide';
import { currentPlayers, liveInsights, recentMomentum } from '../lib/matchcentre';
import { Crest } from '../components/Crest';
import { Icon } from '../components/Icon';
import { Scorecard } from '../components/Scorecard';
import { MatchStadium } from '../components/MatchStadium';
import { ReplayDialog, type ReplayMoment } from '../components/ReplayDialog';
import { LineupPlan } from '../components/LineupPlan';
import { ImpactSelect } from '../components/ImpactSelect';
import type { Net } from '../lib/room';
import { playBid, playOutbid, playSold } from '../lib/sound';
import { SeasonIntel } from '../components/SeasonIntel';

function roundLabel(f: Fixture): string {
  return fixtureLabel(f);
}

function SeasonView({
  state,
  onAdvance,
  onResult,
  onFinish,
  onStartFinalPrep,
  onStartFinalNow,
  onFinalOrder,
  onFinalImpact,
  onPlayback,
  myTeam,
  net,
  season,
}: {
  state: GameState;
  onAdvance: () => void;
  onResult: (match: Match) => void;
  onFinish: () => void;
  onStartFinalPrep: () => void;
  onStartFinalNow: () => void;
  onFinalOrder: (teamId: number, order: string[]) => void;
  onFinalImpact: (teamId: number, impact: string) => void;
  onPlayback: (playback: MatchPlayback) => void;
  myTeam: number;
  net?: Net | null;
  season: NonNullable<GameState['season']>;
}) {
  const authority = net?.role !== 'guest' && state.roomPausedAt === undefined;
  const [localAuto, setLocalAuto] = useState(authority);
  const [localSpeed, setLocalSpeed] = useState<MatchView>(() => readMatchPreferences().view);
  const [localRate, setLocalRate] = useState<1 | 2 | 4>(() => readMatchPreferences().rate);
  const [localLite, setLocalLite] = useState(() => readMatchPreferences().lite);
  const [localNight, setLocalNight] = useState(() => readMatchPreferences().night);
  const [matchSound, setMatchSound] = useState(false);
  const [replay, setReplay] = useState<ReplayMoment | null>(null);
  const lastSoundStep = useRef('');
  const [openMatch, setOpenMatch] = useState<Match | null>(null);
  const [localStep, setLocalStep] = useState(0);
  const [live, setLive] = useState<Fixture | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [finalTeam, setFinalTeam] = useState<number | null>(null);
  const prepRef = useRef<HTMLElement>(null);
  const seenPrep = useRef<string | null>(null);

  const total = season.fixtures.length;
  const played = Math.min(season.matches.length, total);
  const allMatchesPlayed = played >= total;
  const last = played > 0 ? season.matches[played - 1] : null;
  const names = state.teams.map((t) => t.name);
  const colors = state.teams.map((t) => t.color);
  const flow = useMemo(() => last ? matchTimeline(last) : [], [last]);
  const playback = state.matchPlayback ?? { matchId: '', step: 0, view: 'watch' as const, auto: true };
  const roomPaused = state.roomPausedAt !== undefined;
  const auto = (net ? playback.auto : localAuto) && !roomPaused;
  const speed = net ? playback.view : localSpeed;
  const step = net ? (last && playback.matchId === last.id ? Math.min(flow.length + 1, playback.unit === 'delivery' ? playback.step : oldOverStep(last, playback.step)) : last?.live ? flow.length + 1 : 0) : localStep;
  const rate = net ? playback.rate ?? 1 : localRate;
  const lite = net ? playback.lite ?? false : localLite;
  const night = net ? playback.night ?? true : localNight;
  const setRate = (value: 1 | 2 | 4) => { try { localStorage.setItem('ipl-match-rate', String(value)); } catch { /* optional */ } if (net) { if (authority) onPlayback({ ...playback, rate: value }); } else setLocalRate(value); };
  const setLite = (value: boolean) => { try { localStorage.setItem('ipl-match-lite', value ? '1' : '0'); } catch { /* optional */ } if (net) { if (authority) onPlayback({ ...playback, lite: value }); } else setLocalLite(value); };
  const setNight = (value: boolean) => { try { localStorage.setItem('ipl-match-night', value ? '1' : '0'); } catch { /* optional */ } if (net) { if (authority) onPlayback({ ...playback, night: value }); } else setLocalNight(value); };
  const setAuto = (value: boolean) => { if (net) { if (authority) onPlayback({ ...playback, auto: value }); } else setLocalAuto(value); };
  const setSpeed = (value: MatchView) => { try { localStorage.setItem('ipl-match-view', value); } catch { /* optional */ } if (net) { if (authority) onPlayback({ ...playback, view: value }); } else setLocalSpeed(value); };
  const setStep = (value: number | ((old: number) => number)) => {
    const nextStep = typeof value === 'function' ? value(step) : value;
    if (net) { if (authority) onPlayback({ ...playback, matchId: last?.id ?? '', step: nextStep, unit: 'delivery' }); }
    else setLocalStep(nextStep);
  };
  const revealing = Boolean(last && step <= flow.length);
  const visiblePlayed = revealing ? Math.max(0, played - 1) : played;
  const done = allMatchesPlayed && !revealing;
  // Don't leak the current result into the table or leaders while its broadcast is playing.
  const revealed = season.matches.slice(0, visiblePlayed);
  const table = buildTable(
    state.teams.map((_, i) => ({ id: i })),
    revealed,
  );
  const next = done ? null : nextFixture(season);
  const nextIsMine = next ? next.home === myTeam || next.away === myTeam : false;
  const nextIsFinal = next?.stage === 'final';
  const prep = nextIsFinal && season.finalPrep?.fixtureId === next?.id ? season.finalPrep : null;
  const secondsLeft = prep ? Math.max(0, Math.min(20, Math.ceil((prep.deadlineMs - (state.roomPausedAt ?? now)) / 1000))) : 20;
  const finalWaiting = Boolean(nextIsFinal && (!prep || secondsLeft > 0));
  const controlled = (id: number) => roomPaused ? false : !net ? !state.teams[id]?.bot : net.role === 'guest' ? net.me === id : (state.controllers?.[id] ?? (id === net.me ? 'host' : 'bot')) === 'host';
  const finalists = nextIsFinal && next ? [next.home, next.away] : [];
  const editableFinalists = finalists.filter(controlled);
  const selectedFinalTeam = finalTeam !== null && editableFinalists.includes(finalTeam) ? finalTeam : editableFinalists[0];
  const finalXI = season.teams.find((team) => team.id === selectedFinalTeam)?.xi;

  // Leaders come only from the matches already shown, so the table never spoils the season.
  const totals = new Map<string, { runs: number; wickets: number }>();
  revealed.forEach((m) =>
    m.innings.forEach((inn) => {
      inn.batting.forEach((row) => {
        const cur = totals.get(row.playerId) ?? { runs: 0, wickets: 0 };
        cur.runs += row.runs;
        totals.set(row.playerId, cur);
      });
      inn.bowling.forEach((row) => {
        const cur = totals.get(row.playerId) ?? { runs: 0, wickets: 0 };
        cur.wickets += row.wickets;
        totals.set(row.playerId, cur);
      });
    }),
  );
  const leaderList = [...totals.entries()].map(([id, v]) => ({ id, ...v }));
  const topRuns = leaderList.filter((p) => p.runs > 0).sort((a, b) => b.runs - a.runs).slice(0, 3);
  const topWickets = [...leaderList].filter((p) => p.wickets > 0).sort((a, b) => b.wickets - a.wickets).slice(0, 3);
  const shown = useMemo(() => revealedTimeline(flow, step), [flow, step]);

  // A match you played live is already watched, so it shows its result at once.
  useEffect(() => {
    if (!net) setLocalStep(last?.live || (!auto && authority) ? flow.length + 1 : 0);
    // Only a new match resets the reveal.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [played]);

  useEffect(() => {
    if (!authority || !auto || !last || step > flow.length) return;
    const timer = setTimeout(() => setStep((v) => v + 1), (speed === 'fast' ? 240 : speed === 'cinema' ? 1000 : 600) / rate);
    return () => clearTimeout(timer);
  }, [step, flow.length, played, auto, speed, rate, authority]);

  // Start the shared, persisted break only after the previous match is shown.
  useEffect(() => {
    if (authority && !roomPaused && nextIsFinal && !revealing && !prep) onStartFinalPrep();
  }, [authority, nextIsFinal, revealing, prep?.fixtureId, played, roomPaused]);

  useEffect(() => {
    if (!prep || !nextIsFinal) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [prep?.deadlineMs, nextIsFinal]);

  useEffect(() => {
    if (!prep || !nextIsFinal || secondsLeft <= 0 || seenPrep.current === prep.fixtureId) return;
    seenPrep.current = prep.fixtureId;
    const frame = requestAnimationFrame(() => prepRef.current?.scrollIntoView({ block: 'start', behavior: 'auto' }));
    return () => cancelAnimationFrame(frame);
  }, [prep?.fixtureId, nextIsFinal, secondsLeft]);

  // Auto play works from the first match too, when no card is on screen yet.
  useEffect(() => {
    if (!authority || !auto || done || live || openMatch || finalWaiting) return;
    if (last && revealing) return;
    const timer = setTimeout(onAdvance, last ? 1800 : 350);
    return () => clearTimeout(timer);
  }, [auto, speed, step, flow.length, done, played, live, openMatch, authority, finalWaiting]);

  useEffect(() => {
    if (!auto || !authority || !done || live || openMatch || (last && revealing)) return;
    const timer = setTimeout(onFinish, 2500);
    return () => clearTimeout(timer);
  }, [auto, speed, authority, done, live, played, step, flow.length, openMatch]);

  const inningsNow = (idx: 0 | 1) => {
    const snaps = shown.filter((s) => s.innings === idx);
    return snaps.length ? snaps[snaps.length - 1] : null;
  };
  const current = shown.length ? shown[shown.length - 1] : null;
  const hud = hudModel(shown);
  const lastBall = hud.commentary?.ball;
  useEffect(() => {
    const key = `${last?.id}:${step}`;
    if (key === lastSoundStep.current) return;
    const hadPrevious = lastSoundStep.current.startsWith(`${last?.id}:`);
    lastSoundStep.current = key;
    if (!hadPrevious || !matchSound || !auto || !lastBall || !revealing) return;
    if (lastBall.wicket) playOutbid(); else if (!lastBall.extra && lastBall.runs === 6) playSold(); else if (!lastBall.extra && lastBall.runs === 4) playBid();
  }, [last?.id, step, auto, matchSound]);
  const commentaryBall = lastBall;
  const inningsShown = current ? shown.filter((snap) => snap.innings === current.innings) : [];
  const revealedBalls = inningsShown.flatMap((snap) => snap.deliveries ?? []);
  const playing = last && current?.deliveries ? currentPlayers(last.innings[current.innings], revealedBalls) : null;
  const insights = current?.deliveries ? liveInsights(revealedBalls) : null;
  const momentum = current ? recentMomentum(inningsShown) : null;
  const moments = turningPoints(shown);
  const matchHero = last && !revealing ? playerOfMatchFigures(last) : null;
  const maxOver = Math.max(12, ...inningsShown.map((snap) => snap.inOver));
  const target = last ? last.innings[0].runs + 1 : 0;
  const needed = current?.innings === 1 ? Math.max(0, target - current.runs) : 0;
  const ballsLeft = current?.innings === 1 ? Math.max(0, 120 - current.balls) : 0;
  const phaseLabel = current ? current.balls <= 36 ? 'POWERPLAY' : current.balls <= 90 ? 'MIDDLE OVERS' : 'DEATH OVERS' : 'MATCH CENTRE';

  if (live) {
    return (
      <div className="live-arena-page"><Live
        season={season}
        fixture={live}
        lite={lite}
        night={night}
        myTeam={myTeam}
        names={state.teams.map((t) => t.name)}
        colors={state.teams.map((t) => t.color)}
        onResult={(match) => {
          setLive(null);
          onResult(match);
        }}
        onExit={() => setLive(null)}
      /></div>
    );
  }

  return (
    <div className="season-centre">
      <div className="season-hero">
        <div className="season-hero-copy"><span className="season-eyebrow"><i /> IPL 2026 · MATCH CENTRE</span>
          <h2>{done ? <>SEASON <em>COMPLETE.</em></> : <>THE GAME <em>IS ON.</em></>}</h2>
          <p>Automatic cricket. Every ball, every turning point.</p>
        </div>
        <div className="season-match-counter"><span>MATCHES PLAYED</span><b>{String(visiblePlayed).padStart(2, '0')}<small> / {String(total).padStart(2, '0')}</small></b></div>
      </div>

      {(!done || revealing) && <div className="broadcast-mode-bar"><div><span>MATCH VIEW</span><small>{net ? (authority ? 'You control the view for everyone' : 'The host controls the view for everyone') : 'Cinema shows an illustrative ball-by-ball ground'}</small></div><div className="broadcast-speed" aria-label="Simulation speed"><div><button className={speed === 'cinema' ? 'selected' : ''} aria-pressed={speed === 'cinema'} disabled={!authority || roomPaused} onClick={() => setSpeed('cinema')}>Cinema</button><button className={speed === 'watch' ? 'selected' : ''} aria-pressed={speed === 'watch'} disabled={!authority || roomPaused} onClick={() => setSpeed('watch')}>Watch</button><button className={speed === 'fast' ? 'selected' : ''} aria-pressed={speed === 'fast'} disabled={!authority || roomPaused} onClick={() => setSpeed('fast')}>Fast ⚡</button></div></div></div>}

      {(!done || revealing) && <div className="match-preferences" aria-label="Broadcast preferences"><div role="group" aria-label="Playback rate">{([1, 2, 4] as const).map(value => <button type="button" key={value} aria-pressed={rate === value} disabled={!authority || roomPaused} onClick={() => setRate(value)}>{value}×</button>)}</div><button type="button" aria-pressed={lite} disabled={!authority || roomPaused} onClick={() => setLite(!lite)}>{lite ? 'Lite' : 'Broadcast'}</button><button type="button" aria-pressed={night} disabled={!authority || roomPaused} onClick={() => setNight(!night)}>{night ? 'Night' : 'Day'}</button><button type="button" aria-pressed={matchSound} onClick={() => setMatchSound(!matchSound)}>{matchSound ? 'Match sound on' : 'Match sound off'}</button></div>}

      {next && nextIsFinal && finalWaiting && (prep || !revealing) && <section ref={prepRef} className="final-prep" aria-label="Start match">
        <div className="final-prep-top"><div><span>✦ &nbsp; FINAL MATCH · READY</span><h3>Start match</h3><p>{names[next.home]} vs {names[next.away]} · Auto-start in {String(secondsLeft).padStart(2, '0')} seconds.</p></div><div className="final-prep-clock" role="timer" aria-label={`${secondsLeft} seconds before the final`}><b>{String(secondsLeft).padStart(2, '0')}</b><small>STARTS IN</small></div></div>
        <div className="final-prep-track"><i style={{ width: `${secondsLeft / 20 * 100}%` }} /></div>
        {authority && <button disabled={roomPaused} className="final-start-now" onClick={onStartFinalNow}>▶ START MATCH <span>Start now for everyone</span></button>}
        {editableFinalists.length && finalXI ? <>
          {editableFinalists.length > 1 && <label className="final-team-select">YOUR FINALIST <select aria-label="Choose finalist team" value={selectedFinalTeam} onChange={(event) => setFinalTeam(Number(event.target.value))}>{editableFinalists.map((id) => <option value={id} key={id}>{names[id]}</option>)}</select></label>}
          <div className="final-prep-note">{names[selectedFinalTeam]} · {net?.role === 'guest' ? 'Your lineup changes are sent to the host.' : 'Your lineup changes are saved automatically.'}</div>
          {state.mode !== 'roulette' && <ImpactSelect xi={finalXI} impact={season.teams.find((team) => team.id === selectedFinalTeam)?.impact ?? null} squad={state.squads[selectedFinalTeam] ?? []} onChange={(impact) => onFinalImpact(selectedFinalTeam, impact)} />}
          <LineupPlan key={selectedFinalTeam} order={finalXI} onChange={(order) => onFinalOrder(selectedFinalTeam, order)} />
        </> : <div className="final-prep-note">Waiting for the final lineups. The match starts when the synced countdown ends.</div>}
      </section>}

      <div className="season-progress">
        <div className="progress-track">
          <span style={{ width: `${(visiblePlayed / total) * 100}%` }} />
        </div>
        <div className="progress-meta">
          <span>{visiblePlayed} played</span>
          <span>{total - visiblePlayed} left</span>
        </div>
      </div>
      {!revealing && <SeasonIntel season={season} myTeam={myTeam}/>}

      {last ? (
        <div className={`latest-match broadcast-match ${revealing ? 'running' : ''}`}>
          <div className="broadcast-top">
            <span className="broadcast-live"><i /> {revealing ? (auto ? 'MATCH SIMULATION' : 'SIMULATION PAUSED') : 'FULL TIME'}</span>
            <span>{last.id === 'FINAL' ? 'FINAL' : `${fixtureLabel(last).toUpperCase()} · ${last.id}`}</span>
          </div>
          <div className="broadcast-venue"><span>◈ &nbsp;{last.venue}, {last.city}</span><span>{last.pitch}</span></div>
          <div className="broadcast-scores">
            {last.innings.map((inn, idx) => {
              const snap = inningsNow(idx as 0 | 1);
              return <div className={`broadcast-side ${current?.innings === idx && revealing ? 'batting-now' : ''}`} key={inn.teamId}>
                <Crest name={names[inn.teamId]} color={colors[inn.teamId]} size={34} />
                <div className="broadcast-team"><span>{idx === 0 ? '1ST INNINGS' : '2ND INNINGS'}</span><b>{names[inn.teamId]}</b></div>
                <div className="broadcast-score"><Odometer value={snap ? `${snap.runs}/${snap.wickets}` : '—'} /><small>{snap ? `${oversText(snap.balls)} OV` : 'YET TO BAT'}</small></div>
              </div>;
            })}
          </div>
          {revealing && <div className="broadcast-worm"><MatchRace shown={shown} names={[names[last.innings[0].teamId], names[last.innings[1].teamId]]} /></div>}

          {current?.innings === 0 && current.last && <div className="innings-break" role="status"><b>INNINGS BREAK</b> · Target {target}. The chase begins next.</div>}
          {current?.innings === 1 && last.impactSubs && last.impactSubs.length > 0 && <div className="impact-event" aria-label="Impact substitutions"><b>⚡ IMPACT PLAYERS · INNINGS BREAK</b>{last.impactSubs.map((sub) => <div key={sub.teamId}><span>{names[sub.teamId]}</span> · {playerById(sub.playerIn).name} in / {playerById(sub.playerOut).name} out</div>)}</div>}
          {revealing ? (
            <div className={`broadcast-main-grid ${speed === 'cinema' ? 'with-ground' : ''}`}>
              {speed === 'cinema' && <MatchStadium key={last.id} shown={shown} battingColor={colors[current?.teamId ?? last.innings[0].teamId]} fieldingColor={colors[(current?.teamId ?? last.innings[0].teamId) === last.home ? last.away : last.home]} paused={!auto} duration={1000 / rate} lite={lite} night={night} />}
              {commentaryBall && (commentaryBall.wicket || commentaryBall.runs === 4 || commentaryBall.runs === 6) && <BroadcastMoment key={`${last.id}-${step}-${commentaryBall.batterId}`} ball={commentaryBall} />}
            <div className="broadcast-action">
              <div className="broadcast-action-top"><span>{current ? phaseLabel : 'THE TEAMS ARE READY'}</span><span>{current ? `${current.innings === 0 ? '1ST INNINGS' : 'THE CHASE'} · OVER ${current.over}` : 'MATCH STARTING'}</span></div>
              {current ? <>
                <div className="broadcast-context">{current.innings === 1
                  ? needed === 0 ? 'Target reached!' : `${names[current.teamId]} need ${needed} from ${ballsLeft} balls`
                  : `${current.inOver} run${current.inOver === 1 ? '' : 's'}${current.wktsInOver ? ` · ${current.wktsInOver} wicket${current.wktsInOver === 1 ? '' : 's'}` : ''} in the over`}</div>
                <div className="broadcast-rates"><span>CRR <b>{current.balls ? (current.runs * 6 / current.balls).toFixed(2) : '0.00'}</b></span>{current.innings === 1 && ballsLeft > 0 && needed > 0 && <span>REQ <b>{(needed * 6 / ballsLeft).toFixed(2)}</b></span>}<span>{current.wickets} WICKETS DOWN</span><span>EXTRAS <b>{current.deliveries ? hud.extras : '—'}</b></span></div>
                <BroadcastPulse overs={inningsShown} />
                {current.innings === 1 && <div className="chase-board" aria-label="Chase situation"><div><span>TO WIN</span><strong>{needed}</strong><small>runs</small></div><div><span>REMAINING</span><strong>{ballsLeft}</strong><small>balls</small></div><div><span>IN HAND</span><strong>{Math.max(0, 10 - current.wickets)}</strong><small>wickets</small></div><div className="chase-track" aria-hidden="true"><i style={{ width: `${Math.min(100, Math.max(0, current.runs / Math.max(1, target) * 100))}%` }} /></div><p>TARGET {target} · {current.runs} SCORED</p></div>}
                {moments.length > 0 && <section className="match-turning-points" aria-label="Revealed match highlights"><div><span>✦ MATCH HIGHLIGHTS</span><small>REVEALED SO FAR</small></div><ol>{moments.map((moment, i) => <li key={`${moment.innings}-${moment.label}-${i}`}><b className={moment.ball.wicket ? 'is-wicket' : ''}>{moment.ball.wicket ? 'W' : moment.ball.runs}</b><span><strong>{moment.innings ? '2ND' : '1ST'} · {moment.label}</strong><small>{moment.ball.wicket ? `${playerById(moment.ball.bowlerId).name} dismisses ${playerById(moment.ball.batterId).name}` : `${playerById(moment.ball.batterId).name} hits ${moment.ball.runs === 6 ? 'six' : 'four'}`}</small></span><button className="match-highlight-replay" type="button" onClick={() => { const over = shown.find(o => o.innings === moment.innings && o.deliveries?.includes(moment.ball)); if (!over || !last) return; setReplay({ ball: moment.ball, key: `${over.innings}-${over.over}-${over.deliveries!.indexOf(moment.ball)}`, label: moment.label, battingColor: colors[over.teamId], fieldingColor: colors[over.teamId === last.home ? last.away : last.home] }); }}>Replay</button></li>)}</ol></section>}
                {playing && <div className="broadcast-players" aria-label="Players at the crease">
                  <div className="broadcast-player-title"><span>AT THE CREASE</span><span>RUNS <i>(BALLS)</i></span></div>
                  {playing.batters.length ? playing.batters.map((b) => <div className="broadcast-player" key={b.playerId}><span>{playerById(b.playerId).name}{b.onStrike && <b title="On strike"> *</b>}</span><strong>{b.runs} <small>({b.balls})</small></strong></div>) : <div className="broadcast-player"><span>Innings complete</span></div>}
                  {playing.bowler && <div className="broadcast-bowler"><span>BOWLING · {playerById(playing.bowler.playerId).name}</span><b>{playing.bowler.wickets}/{playing.bowler.runs} <small>({oversText(playing.bowler.balls)} ov)</small></b></div>}
                </div>}
                <details className="broadcast-details"><summary>Match insights</summary>
                {momentum && momentum.overs > 0 && <div className="broadcast-pulse"><div><span>◈ MATCH PULSE</span><strong>{momentum.label}</strong></div><p>LAST {momentum.overs} OVER{momentum.overs === 1 ? '' : 'S'} <b>{momentum.runs} runs · {momentum.wickets} wicket{momentum.wickets === 1 ? '' : 's'}</b></p></div>}
                {insights && <div className="broadcast-insights" aria-label="Live innings insights"><div><span>PARTNERSHIP</span><strong>{insights.partnershipRuns}<small> ({insights.partnershipBalls} balls)</small></strong></div><div><span>BOUNDARIES</span><strong>{insights.fours} <small>× 4</small> &nbsp; {insights.sixes} <small>× 6</small></strong></div><div><span>DOT BALLS</span><strong>{insights.dots}</strong></div></div>}
                <div className="momentum-panel" aria-label="Runs by over"><div className="momentum-title"><span>◈ INNINGS MOMENTUM</span><small>{current.deliveries ? 'ACTUAL OVERS' : 'ESTIMATED · LEGACY SAVE'}</small></div><div className="momentum-bars">{inningsShown.map((snap) => <div className="momentum-over" key={snap.over} title={`Over ${snap.over}: ${snap.inOver} runs, ${snap.wktsInOver} wickets`} aria-label={`Over ${snap.over}: ${snap.inOver} runs, ${snap.wktsInOver} wickets`}><span className="momentum-value">{snap.inOver}</span><div className="momentum-track"><i className={snap.wktsInOver ? 'has-wicket' : ''} style={{ height: `${Math.max(5, snap.inOver / maxOver * 100)}%` }} /></div><small>{snap.over}</small></div>)}</div><div className="momentum-legend"><span>OVER-BY-OVER RUNS</span><span><i /> WICKET IN OVER</span></div></div>
                </details>
                {current.deliveries && <div className="broadcast-over"><span>THIS OVER</span><div>{hud.dots.map((dot, i) => <span className="broadcast-delivery" key={i} aria-label={`${dot.label}: ${dot.outcome}`}><b className={`ball-chip ${dot.wicket ? 'wicket' : dot.value === '6' ? 'six' : dot.value === '4' ? 'four' : dot.extra ? 'wide' : ''}`}>{dot.value}</b><small>{dot.label.replace(' wd', '')}</small></span>)}</div></div>}
                {hud.milestone && <div className="broadcast-milestone" role="status">★ {playerById(hud.milestone.playerId).name} {hud.milestone.label}!</div>}
                {commentaryBall && <div className="broadcast-commentary" role="status" key={`${current.innings}-${current.over}`}><span>◉</span> {playerById(commentaryBall.bowlerId).name} to {playerById(commentaryBall.batterId).name} — {commentaryBall.wicket ? 'OUT! A massive breakthrough.' : commentaryBall.extra ? 'wide ball, an extra run.' : commentaryBall.runs === 6 ? 'SIX! Into the stands!' : commentaryBall.runs === 4 ? 'FOUR! Finds the boundary.' : commentaryBall.runs === 0 ? 'dot ball, pressure building.' : `${commentaryBall.runs} run${commentaryBall.runs === 1 ? '' : 's'} taken.`}</div>}
              </> : <div className="broadcast-context">The players are taking the field.</div>}
              <div className="broadcast-controls">{authority && <button className="broadcast-pause" onClick={() => setAuto(!auto)}>{auto ? '❚❚ Pause' : '▶ Resume'}</button>}{authority && !auto && <button className="broadcast-next" onClick={() => setStep((value) => Math.min(flow.length + 1, value + 1))}>Next ball →</button>}{authority && <button className="broadcast-skip" onClick={() => setStep(flow.length + 1)}>Skip to result ↗</button>}</div>
            </div>
            </div>
          ) : (
            <div className="broadcast-result"><span>✦ MATCH RESULT</span><strong>{last.result}</strong><small>PLAYER OF THE MATCH &nbsp; <b>{last.potm ? playerById(last.potm).name : '—'}</b></small>{matchHero && (matchHero.batting || matchHero.bowling) && <div className="match-hero-figures">{matchHero.batting && <div><span>BATTING</span><b>{matchHero.batting.runs}{matchHero.batting.out ? '' : '*'} <small>({matchHero.batting.balls} balls)</small></b></div>}{matchHero.bowling && <div><span>BOWLING</span><b>{matchHero.bowling.wickets}/{matchHero.bowling.runs} <small>({oversText(matchHero.bowling.balls)} ov)</small></b></div>}</div>}</div>
          )}
          {!revealing && <button className="broadcast-scorecard" onClick={() => setOpenMatch(last)}>VIEW FULL SCORECARD <span>↗</span></button>}
        </div>
      ) : (
        <div className="card intro-card">
          <div className="intro-icon"><Icon name="ball" size={30} /></div>
          <h3>The teams are in the tunnel.</h3>
          <p className="small muted">The first match is coming up. {season.format === 'final-only' ? 'Duel 1v1 goes straight to the final—no group stage.' : season.format === 'quick' ? 'Each team meets once before the final.' : season.format === 'playoffs' ? 'Home and away league, then the top four enter the IPL playoffs.' : 'Every team plays home and away, then the top two meet in the final.'}</p>
        </div>
      )}

      {authority && (!done || revealing) && (
        <div className="live-cta">
          <div className="simulation-status"><span className={auto ? 'simulation-dot on' : 'simulation-dot'} />{auto ? 'AUTO SIMULATION LIVE' : 'SIMULATION PAUSED'}</div>
          {!auto && !revealing && next && !finalWaiting && (nextIsMine && !net ? (
            <>
              <button className="btn primary wide" onClick={() => { setAuto(false); setLive(next); }}>
                {nextIsFinal ? 'Play the final live' : 'Play your match live'}
              </button>
              <button className="btn ghost wide" style={{ marginTop: 8 }} onClick={onAdvance}>
                Sim this match instead
              </button>
            </>
          ) : (
            <button className="btn primary wide" onClick={onAdvance}>
              Play next match
            </button>
          ))}
          {!revealing && <button
            className={`btn ghost wide ${auto ? 'active-auto' : ''}`}
            style={{ marginTop: 8 }}
            onClick={() => setAuto(!auto)}
          >
            {auto ? 'Pause simulation' : 'Resume automatic simulation'}
          </button>}
        </div>
      )}

      {season.format !== 'final-only' && <div className="card" style={{ marginTop: 14 }}>
        <div className="section-title">Points table</div>
        {revealed.length === 0 ? (
          <p className="small muted">No completed matches yet.</p>
        ) : (
          <table className="pts mini">
            <thead>
              <tr>
                <th>#</th>
                <th>Team</th>
                <th>P</th>
                <th>W</th>
                <th>Pts</th>
                <th>NRR</th>
              </tr>
            </thead>
            <tbody>
              {table.map((row, i) => (
                <tr key={row.teamId} className={i < (season.format === 'playoffs' ? 4 : 2) && revealed.length > 0 ? 'qualify' : ''}>
                  <td>{i + 1}</td>
                  <td>
                    <span className="team-cell">
                      <Crest name={names[row.teamId]} color={colors[row.teamId]} size={13} />
                      <span className="tc-name">{names[row.teamId]}</span>
                    </span>
                  </td>
                  <td>{row.played}</td>
                  <td>{row.won}</td>
                  <td>
                    <b>{row.points}</b>
                  </td>
                  <td>
                    {row.nrr >= 0 ? '+' : ''}
                    {row.nrr.toFixed(3)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      }
      <FormGuide matches={revealed} table={table} names={names} colors={colors} myTeam={myTeam} />

      {played > 0 && (
        <div className="card" style={{ marginTop: 14 }}>
          <div className="section-title">Top performers</div>
          <div className="leaders">
            <div className="leader-col">
              <span className="leader-head">Most runs</span>
              {topRuns.length ? (
                topRuns.map((p, i) => (
                  <div className="leader-row" key={p.id}>
                    <span className="lr-rank">{i + 1}</span>
                    <span className="lr-name">{playerById(p.id).name}</span>
                    <span className="lr-val">{p.runs}</span>
                  </div>
                ))
              ) : (
                <span className="tiny muted">No runs yet.</span>
              )}
            </div>
            <div className="leader-col">
              <span className="leader-head">Most wickets</span>
              {topWickets.length ? (
                topWickets.map((p, i) => (
                  <div className="leader-row" key={p.id}>
                    <span className="lr-rank">{i + 1}</span>
                    <span className="lr-name">{playerById(p.id).name}</span>
                    <span className="lr-val">{p.wickets}</span>
                  </div>
                ))
              ) : (
                <span className="tiny muted">No wickets yet.</span>
              )}
            </div>
          </div>
        </div>
      )}

      {!authority && !done && (
        <div className="lobby-wait" style={{ marginTop: 14 }}>
          <span className="dot" />
          The host plays the next match
        </div>
      )}

      {authority && !nextIsFinal &&
        (done ? (
          <button className="btn primary wide" style={{ marginTop: 14 }} onClick={onFinish}>
            See the full results
          </button>
        ) : (
          <button className="btn ghost wide" style={{ marginTop: 10 }} disabled={finalWaiting} onClick={onFinish}>
            Skip to the final
          </button>
        ))}

      {next && (!revealing || next.stage !== 'final') && (
        <div className="footer-note">
          Next up: {names[next.home]} vs {names[next.away]} · {nextIsFinal ? 'The final' : roundLabel(next)}
          {nextIsMine ? ' · you play this one' : ''}
        </div>
      )}

      {replay && <ReplayDialog moment={replay} paused={roomPaused} onClose={() => setReplay(null)} />}

      {openMatch && (
        <Scorecard
          match={openMatch}
          teamNames={names}
          teamColors={colors}
          onClose={() => setOpenMatch(null)}
        />
      )}
    </div>
  );
}

/* season null hone par hooks ki ginti badal jaati thi (early return + 15 useState),
   jisse React "Rendered more hooks than during the previous render" par crash
   karta tha. Ab guard ek hook-free wrapper me hai, isliye SeasonView ke hooks
   hamesha ek hi order me chalte hain. */
export function Season(props: Omit<React.ComponentProps<typeof SeasonView>, 'season'>) {
  const season = props.state.season;
  if (!season) return null;
  return <SeasonView {...props} season={season} />;
}
