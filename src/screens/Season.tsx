import { useEffect, useState } from 'react';
import type { Fixture, GameState, Match } from '../types';
import { buildTable } from '../lib/sim';
import { nextFixture } from '../lib/season';
import { Live } from './Live';
import { oversText, cr } from '../lib/format';
import { playerById } from '../lib/players';
import { matchFlow } from '../lib/overs';
import { Crest } from '../components/Crest';
import { Icon } from '../components/Icon';
import { Scorecard } from '../components/Scorecard';
import type { Net } from '../lib/room';

function roundLabel(f: Fixture): string {
  return `Round ${f.round}`;
}

export function Season({
  state,
  onAdvance,
  onResult,
  onFinish,
  myTeam,
  net,
}: {
  state: GameState;
  onAdvance: () => void;
  onResult: (match: Match) => void;
  onFinish: () => void;
  myTeam: number;
  net?: Net | null;
}) {
  const authority = net?.role !== 'guest';
  const season = state.season;
  const [auto, setAuto] = useState(authority);
  const [speed, setSpeed] = useState<'watch' | 'fast'>('watch');
  const [openMatch, setOpenMatch] = useState<Match | null>(null);
  const [step, setStep] = useState(0);
  const [live, setLive] = useState<Fixture | null>(null);
  if (!season) return null;

  const total = season.fixtures.length;
  const played = Math.min(season.matches.length, total);
  const done = played >= total;
  const last = played > 0 ? season.matches[played - 1] : null;
  const names = state.teams.map((t) => t.name);
  const colors = state.teams.map((t) => t.color);
  const flow = last ? matchFlow(last) : [];
  const revealing = step < flow.length;
  // Don't leak the current result into the table or leaders while its broadcast is playing.
  const revealed = season.matches.slice(0, revealing ? Math.max(0, played - 1) : played);
  const table = buildTable(
    state.teams.map((_, i) => ({ id: i })),
    revealed,
  );
  const next = done ? null : nextFixture(season);
  const nextIsMine = next ? next.home === myTeam || next.away === myTeam : false;
  const nextIsFinal = next?.stage === 'final';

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
  const shown = flow.slice(0, step);

  // A match you played live is already watched, so it shows its result at once.
  useEffect(() => {
    setStep(last?.live || (!auto && authority) ? flow.length : 0);
    // Only a new match resets the reveal.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [played]);

  useEffect(() => {
    if ((!auto && authority) || !last || step >= flow.length) return;
    const timer = setTimeout(() => setStep((v) => v + 1), speed === 'fast' ? 45 : 350);
    return () => clearTimeout(timer);
  }, [step, flow.length, played, auto, speed, authority]);

  // Auto play works from the first match too, when no card is on screen yet.
  useEffect(() => {
    if (!authority || !auto || done || live) return;
    if (last && step < flow.length) return;
    const timer = setTimeout(onAdvance, last ? 900 : 350);
    return () => clearTimeout(timer);
  }, [auto, step, flow.length, done, played, live]);

  useEffect(() => {
    if (!auto || !authority || !done || live || (last && step < flow.length)) return;
    const timer = setTimeout(onFinish, 2500);
    return () => clearTimeout(timer);
  }, [auto, authority, done, live, played, step, flow.length]);

  const inningsNow = (idx: 0 | 1) => {
    const snaps = shown.filter((s) => s.innings === idx);
    return snaps.length ? snaps[snaps.length - 1] : null;
  };
  const current = shown.length ? shown[shown.length - 1] : null;
  const lastBall = current?.deliveries?.[current.deliveries.length - 1];
  const target = last ? last.innings[0].runs + 1 : 0;
  const needed = current?.innings === 1 ? Math.max(0, target - current.runs) : 0;
  const ballsLeft = current?.innings === 1 ? Math.max(0, 120 - current.balls) : 0;
  const phaseLabel = current ? current.balls <= 36 ? 'POWERPLAY' : current.balls <= 90 ? 'MIDDLE OVERS' : 'DEATH OVERS' : 'MATCH CENTRE';

  if (live) {
    return (
      <Live
        season={season}
        fixture={live}
        myTeam={myTeam}
        names={state.teams.map((t) => t.name)}
        colors={state.teams.map((t) => t.color)}
        onResult={(match) => {
          setLive(null);
          onResult(match);
        }}
        onExit={() => setLive(null)}
      />
    );
  }

  return (
    <div className="season-centre">
      <div className="season-hero">
        <div className="season-hero-copy"><span className="season-eyebrow"><i /> IPL 2026 · MATCH CENTRE</span>
          <h2>{done ? 'SEASON <em>COMPLETE.</em>' : <>THE GAME <em>IS ON.</em></>}</h2>
          <p>Automatic cricket. Every over, every turning point.</p>
        </div>
        <div className="season-match-counter"><span>MATCHES PLAYED</span><b>{String(played).padStart(2, '0')}<small> / {String(total).padStart(2, '0')}</small></b></div>
      </div>

      <div className="season-progress">
        <div className="progress-track">
          <span style={{ width: `${(played / total) * 100}%` }} />
        </div>
        <div className="progress-meta">
          <span>{played} played</span>
          <span>{total - played} left</span>
        </div>
      </div>

      {last ? (
        <div className={`latest-match broadcast-match ${revealing ? 'running' : ''}`}>
          <div className="broadcast-top">
            <span className="broadcast-live"><i /> {revealing ? (auto || !authority ? 'MATCH SIMULATION' : 'SIMULATION PAUSED') : 'FULL TIME'}</span>
            <span>{last.stage === 'final' ? 'THE FINAL' : `ROUND ${last.round} · ${last.id}`}</span>
          </div>
          <div className="broadcast-venue"><span>◈ &nbsp;{last.venue}, {last.city}</span><span>{last.pitch}</span></div>
          <div className="broadcast-scores">
            {last.innings.map((inn, idx) => {
              const snap = inningsNow(idx as 0 | 1);
              return <div className={`broadcast-side ${current?.innings === idx && revealing ? 'batting-now' : ''}`} key={inn.teamId}>
                <Crest name={names[inn.teamId]} color={colors[inn.teamId]} size={34} />
                <div className="broadcast-team"><span>{idx === 0 ? '1ST INNINGS' : '2ND INNINGS'}</span><b>{names[inn.teamId]}</b></div>
                <div className="broadcast-score">{snap ? `${snap.runs}/${snap.wickets}` : '—'}<small>{snap ? `${oversText(snap.balls)} OV` : 'YET TO BAT'}</small></div>
              </div>;
            })}
          </div>

          {revealing ? (
            <div className="broadcast-action">
              <div className="broadcast-action-top"><span>{current ? phaseLabel : 'THE TEAMS ARE READY'}</span><span>{current ? `${current.innings === 0 ? '1ST INNINGS' : 'THE CHASE'} · OVER ${current.over}` : 'MATCH STARTING'}</span></div>
              {current ? <>
                <div className="broadcast-context">{current.innings === 1
                  ? needed === 0 ? 'Target reached!' : `${names[current.teamId]} need ${needed} from ${ballsLeft} balls`
                  : `${current.inOver} run${current.inOver === 1 ? '' : 's'}${current.wktsInOver ? ` · ${current.wktsInOver} wicket${current.wktsInOver === 1 ? '' : 's'}` : ''} in the over`}</div>
                <div className="broadcast-rates"><span>CRR <b>{current.balls ? (current.runs * 6 / current.balls).toFixed(2) : '0.00'}</b></span>{current.innings === 1 && ballsLeft > 0 && needed > 0 && <span>REQ <b>{(needed * 6 / ballsLeft).toFixed(2)}</b></span>}<span>{current.wickets} WICKETS DOWN</span></div>
                {current.deliveries && <div className="broadcast-over"><span>THIS OVER</span><div>{current.deliveries.map((ball, i) => <b key={i} className={`ball-chip ${ball.wicket ? 'wicket' : ball.runs === 6 && !ball.extra ? 'six' : ball.runs === 4 && !ball.extra ? 'four' : ball.extra ? 'wide' : ''}`}>{ball.wicket ? 'W' : ball.extra ? 'WD' : ball.runs}</b>)}</div></div>}
                {lastBall && <div className="broadcast-commentary" key={`${current.innings}-${current.over}`}><span>◉</span> {playerById(lastBall.bowlerId).name} to {playerById(lastBall.batterId).name} — {lastBall.wicket ? 'OUT! A massive breakthrough.' : lastBall.extra ? 'wide ball, an extra run.' : lastBall.runs === 6 ? 'SIX! Into the stands!' : lastBall.runs === 4 ? 'FOUR! Finds the boundary.' : lastBall.runs === 0 ? 'dot ball, pressure building.' : `${lastBall.runs} run${lastBall.runs === 1 ? '' : 's'} taken.`}</div>}
              </> : <div className="broadcast-context">The players are taking the field.</div>}
              <button className="broadcast-skip" onClick={() => setStep(flow.length)}>Skip to result ↗</button>
            </div>
          ) : (
            <div className="broadcast-result"><span>✦ MATCH RESULT</span><strong>{last.result}</strong><small>PLAYER OF THE MATCH &nbsp; <b>{last.potm ? playerById(last.potm).name : '—'}</b></small></div>
          )}
          {!revealing && <button className="broadcast-scorecard" onClick={() => setOpenMatch(last)}>VIEW FULL SCORECARD <span>↗</span></button>}
        </div>
      ) : (
        <div className="card intro-card">
          <div className="intro-icon"><Icon name="ball" size={30} /></div>
          <h3>The teams are in the tunnel.</h3>
          <p className="small muted">The first match is coming up. Every team plays home and away, then the top two meet in the final.</p>
        </div>
      )}

      {authority && (!done || revealing) && (
        <div className="live-cta">
          <div className="simulation-status"><span className={auto ? 'simulation-dot on' : 'simulation-dot'} />{auto ? 'AUTO SIMULATION LIVE' : 'SIMULATION PAUSED'}</div>
          <div className="broadcast-speed" aria-label="Simulation speed"><span>SIMULATION SPEED</span><div><button className={speed === 'watch' ? 'selected' : ''} aria-pressed={speed === 'watch'} onClick={() => setSpeed('watch')}>Watch</button><button className={speed === 'fast' ? 'selected' : ''} aria-pressed={speed === 'fast'} onClick={() => setSpeed('fast')}>Fast ⚡</button></div></div>
          {!auto && !revealing && next && (nextIsMine ? (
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
          <button
            className={`btn ghost wide ${auto ? 'active-auto' : ''}`}
            style={{ marginTop: 8 }}
            onClick={() => setAuto(!auto)}
          >
            {auto ? 'Pause simulation' : 'Resume automatic simulation'}
          </button>
        </div>
      )}

      <div className="card" style={{ marginTop: 14 }}>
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
                <tr key={row.teamId} className={i < 2 && played > 0 ? 'qualify' : ''}>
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

      {authority &&
        (done ? (
          <button className="btn primary wide" style={{ marginTop: 14 }} onClick={onFinish}>
            See the full results
          </button>
        ) : (
          <button className="btn ghost wide" style={{ marginTop: 10 }} onClick={onFinish}>
            Skip to the results
          </button>
        ))}

      {next && (
        <div className="footer-note">
          Next up: {names[next.home]} vs {names[next.away]} · {nextIsFinal ? 'The final' : roundLabel(next)}
          {nextIsMine ? ' · you play this one' : ''}
        </div>
      )}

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
