import { useEffect, useState } from 'react';
import type { Fixture, GameState, Match } from '../types';
import { buildTable } from '../lib/sim';
import { nextFixture } from '../lib/season';
import { Live } from './Live';
import { oversText, cr } from '../lib/format';
import { playerById } from '../lib/players';
import { MATCH_REVEAL_MS, OVER_REVEAL_MS } from '../lib/constants';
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
  const [auto, setAuto] = useState(false);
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
  const revealed = season.matches.slice(0, played);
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
  const flow = last ? matchFlow(last) : [];
  const revealing = step < flow.length;
  const shown = flow.slice(0, step);

  // A match you played live is already watched, so it shows its result at once.
  useEffect(() => {
    setStep(last?.live ? flow.length : 0);
    // Only a new match resets the reveal.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [played]);

  useEffect(() => {
    if (!last || step >= flow.length) return;
    const timer = setTimeout(() => setStep((v) => v + 1), auto ? 18 : OVER_REVEAL_MS);
    return () => clearTimeout(timer);
  }, [step, flow.length, played, auto]);

  // Auto play works from the first match too, when no card is on screen yet.
  useEffect(() => {
    if (!auto || done || live) return;
    if (last && step < flow.length) return;
    const timer = setTimeout(onAdvance, last ? 900 : 350);
    return () => clearTimeout(timer);
  }, [auto, step, flow.length, done, played, live]);

  const inningsNow = (idx: 0 | 1) => {
    const snaps = shown.filter((s) => s.innings === idx);
    return snaps.length ? snaps[snaps.length - 1] : null;
  };
  const current = shown.length ? shown[shown.length - 1] : null;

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
    <div>
      <div className="hero" style={{ paddingTop: 0 }}>
        <span className="pill gold">Season 2026</span>
        <h2 style={{ marginTop: 10, fontSize: 26 }}>
          {done ? 'Season complete' : `Match ${played + 1} of ${total}`}
        </h2>
        <p>Every match is played one by one. The toss decides who bats first.</p>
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
        <div className={`latest-match ${revealing ? 'running' : ''}`}>
          <div className="latest-top">
            <span className="latest-tag">
              {last.stage === 'final' ? 'Final' : `Round ${last.round} · ${last.id}`}
            </span>
            <span className="tiny muted">
              {last.city} · {last.venue}
            </span>
          </div>

          {last.innings.map((inn, idx) => {
            const snap = inningsNow(idx as 0 | 1);
            const started = snap !== null;
            return (
              <div className="latest-line" key={inn.teamId}>
                <span className="latest-team">
                  <Crest name={names[inn.teamId]} color={colors[inn.teamId]} size={18} />
                  {names[inn.teamId]}
                  {current && current.innings === idx && revealing && <span className="bat-dot" />}
                </span>
                <span className={`latest-score ${!revealing && last.winner === inn.teamId ? 'win' : ''}`}>
                  {started ? `${snap.runs}/${snap.wickets}` : '—'}
                  <span className="ov"> {started ? `(${oversText(snap.balls)})` : ''}</span>
                </span>
              </div>
            );
          })}

          {revealing && current ? (
            <div className="over-live">
              <span className="ovl-tag">
                {current.innings === 0 ? '1st innings' : 'Chase'} · over {current.over}
              </span>
              <span className="ovl-runs">{current.inOver} run{current.inOver === 1 ? '' : 's'}</span>
              {current.wktsInOver > 0 && (
                <span className="ovl-wkt">W{current.wktsInOver > 1 ? ` ×${current.wktsInOver}` : ''}</span>
              )}
              <button className="ovl-skip" onClick={() => setStep(flow.length)}>
                Reveal result
              </button>
            </div>
          ) : (
            <>
              <div className="latest-result">{last.result}</div>
              <div className="latest-foot">
                <span>Pitch: {last.pitch}</span>
                <span>
                  Player of the match: <b>{last.potm ? playerById(last.potm).name : '—'}</b>
                </span>
              </div>
            </>
          )}

          <button className="btn small ghost" style={{ marginTop: 8 }} onClick={() => setOpenMatch(last)}>
            Open full scorecard
          </button>
        </div>
      ) : (
        <div className="card intro-card">
          <div className="intro-icon">
            <Icon name="ball" size={30} />
          </div>
          <h3>The teams are in the tunnel.</h3>
          <p className="small muted">
            Play the first match to see the toss, the pitch and the first ball. Every team plays every other team
            home and away, then the top two meet in the final.
          </p>
        </div>
      )}

      {!done && authority && next && (
        <div className="live-cta">
          {nextIsMine ? (
            <>
              <button className="btn primary wide" onClick={() => setLive(next)}>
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
          )}
          <button
            className={`btn ghost wide ${auto ? 'active-auto' : ''}`}
            style={{ marginTop: 8 }}
            onClick={() => setAuto(!auto)}
          >
            {auto ? 'Pause auto play' : 'Auto play the season'}
          </button>
        </div>
      )}

      <div className="card" style={{ marginTop: 14 }}>
        <div className="section-title">Points table</div>
        {played === 0 ? (
          <p className="small muted">No matches played yet.</p>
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
