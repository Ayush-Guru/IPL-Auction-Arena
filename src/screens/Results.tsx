import { useEffect, useRef, useState } from 'react';
import { speak } from '../lib/speech';
import type { GameState, Match, PlayerSeasonStats } from '../types';
import { cr, oversText } from '../lib/format';
import { fixtureLabel } from '../lib/season';
import { playerById } from '../lib/players';
import { Scorecard } from '../components/Scorecard';
import { Crest } from '../components/Crest';
import { ChampionshipJourney } from '../components/ChampionshipJourney';
import { Icon } from '../components/Icon';
import { CountUp } from '../components/CountUp';
import { pickLineup } from '../lib/squad';
import { sharePoster } from '../lib/poster';
import type { Net } from '../lib/room';

type Tab = 'overview' | 'past';
type HistoryTab = 'matches' | 'table' | 'records';

/** Standard roving focus for the two horizontal tab lists. */
function tabKeys(event: React.KeyboardEvent<HTMLDivElement>) {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
  const tabs = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
  const current = tabs.indexOf(document.activeElement as HTMLButtonElement);
  if (current < 0 || !tabs.length) return;
  event.preventDefault();
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (current + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
  tabs[next].focus();
  tabs[next].click();
}

export function Results({
  state,
  onNewSeed,
  onRematch,
  net,
}: {
  state: GameState;
  onNewSeed: () => void;
  onRematch: () => void;
  net?: Net | null;
}) {
  const [tab, setTab] = useState<Tab>('overview');
  const [historyTab, setHistoryTab] = useState<HistoryTab>('matches');
  const [openMatch, setOpenMatch] = useState<Match | null>(null);
  const [copied, setCopied] = useState(false);
  const [shareNote, setShareNote] = useState('');
  const season = state.season;
  const announcedChampion = useRef(false);
  useEffect(() => {
    if (!season || state.muted || announcedChampion.current) return;
    announcedChampion.current = true;
    speak(`${state.teams[season.champion]?.name ?? 'The winning team'} are the champions.`);
  }, [season, state.muted, state.teams]);
  if (!season) return null;

  const names = state.teams.map((t) => t.name);
  const statOf = (id: string): PlayerSeasonStats | undefined => season.stats.find((s) => s.playerId === id);
  const nameOf = (id: string) => (id ? playerById(id).name : '—');
  const teamOf = (id: string) => {
    const s = statOf(id);
    return s && s.teamId >= 0 ? names[s.teamId] : '';
  };
  const mvpId = season.awards.pott;
  const mvp = statOf(mvpId);

  const league = season.matches.filter((m) => m.stage === 'league');
  const rounds = new Map<number, Match[]>();
  league.forEach((m) => {
    const list = rounds.get(m.round) ?? [];
    list.push(m);
    rounds.set(m.round, list);
  });
  const finalMatch = season.matches.find((m) => m.stage === 'final');
  const playoffs = season.matches.filter((m) => m.stage === 'playoff');
  const modeReveal = {
    open: 'LIVE AUCTION CHAMPION',
    sealed: 'SEALED VAULT CHAMPION',
    duel: 'FACE OFF WINNER',
    draft: 'KEEP OR GIVE CHAMPION',
    roulette: 'ROULETTE LEAGUE CHAMPION',
  }[state.mode];
  const soldLots = state.history.filter((lot) => lot.teamId !== null);
  const unsoldLots = state.history.length - soldLots.length;
  const totalSpend = soldLots.reduce((sum, lot) => sum + lot.price, 0);
  const topSigning = [...soldLots].sort((a, b) => b.price - a.price)[0];

  const byRuns = [...season.stats].filter((s) => s.balls > 0).sort((a, b) => b.runs - a.runs).slice(0, 6);
  const byWickets = season.stats.filter((s) => s.ballsBowled > 0).sort((a, b) => b.wickets - a.wickets).slice(0, 6);
  const bySixes = [...season.stats].sort((a, b) => b.sixes - a.sixes).slice(0, 5);
  const bySR = [...season.stats]
    .filter((s) => s.balls >= 80)
    .sort((a, b) => b.runs / b.balls - a.runs / a.balls)
    .slice(0, 5);
  const byEcon = [...season.stats]
    .filter((s) => s.ballsBowled >= 60 && s.wickets > 0)
    .sort((a, b) => a.runsConceded / a.ballsBowled - b.runsConceded / b.ballsBowled)
    .slice(0, 5);
  const allInnings = season.matches.flatMap((m) => m.innings);
  const highestScore = allInnings.reduce((best, i) => (i.runs > best.runs ? i : best), allInnings[0]);
  const runWins = season.matches.filter((m) => m.winner !== null && m.result.includes('runs'));
  const biggestWin = runWins.reduce(
    (best, m) => {
      const margin = Math.abs(m.innings[0].runs - m.innings[1].runs);
      return margin > best.margin ? { m, margin } : best;
    },
    { m: season.matches[0], margin: 0 },
  );

  const share = async () => {
    const id = season.champion;
    const lineup = state.lineups[id] ?? pickLineup(state.squads[id]);
    const res = await sharePoster({
      champion: names[id],
      owner: state.teams[id].owner,
      color: state.teams[id].color,
      seed: season.seed,
      scoreline: finalMatch?.result ?? season.matches[season.matches.length - 1].result,
      xi: lineup.xi.map((pid) => ({ name: playerById(pid).name, role: playerById(pid).role })),
      impact: lineup.impact ? playerById(lineup.impact).name : null,
      table: season.table.slice(0, 4).map((r) => ({ name: names[r.teamId], points: r.points })),
      awards: [
        {
          label: 'Orange Cap',
          name: nameOf(season.awards.orangeCap),
          value: `${statOf(season.awards.orangeCap)?.runs ?? 0} runs`,
        },
        {
          label: 'Purple Cap',
          name: nameOf(season.awards.purpleCap),
          value: `${statOf(season.awards.purpleCap)?.wickets ?? 0} wkts`,
        },
        {
          label: 'Player of the Tournament',
          name: nameOf(season.awards.pott),
          value: `${statOf(season.awards.pott)?.runs ?? 0} runs`,
        },
      ],
    });
    setShareNote(res === 'shared' ? 'Shared' : res === 'saved' ? 'Card saved' : 'Could not make the card');
    setTimeout(() => setShareNote(''), 2600);
  };

  const copySeed = () => {
    try {
      navigator.clipboard?.writeText(season.seed);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const matchCard = (m: Match) => {
    const [first, second] = m.innings;
    return (
      <button
        className={`match-card ${m.stage === 'final' ? 'is-final' : ''}`}
        key={m.id}
        onClick={() => setOpenMatch(m)}
        style={{ borderLeftColor: state.teams[first.teamId]?.color }}
      >
        <div className="match-top">
          <span>{m.id === 'FINAL' ? 'FINAL' : `${fixtureLabel(m)} · ${m.id}`}</span>
          <span>{m.pitch} · {m.city}</span>
        </div>
        <div className="match-line">
          <span className="tm">
            <Crest name={names[first.teamId]} color={state.teams[first.teamId]?.color ?? '#2a6df4'} size={16} />
            {names[first.teamId]}
            {m.winner === first.teamId && <span className="won-dot" />}
          </span>
          <span className="sc">
            {first.runs}/{first.wickets} <span className="ov">({oversText(first.balls)})</span>
          </span>
        </div>
        <div className="match-line">
          <span className="tm">
            <Crest name={names[second.teamId]} color={state.teams[second.teamId]?.color ?? '#2a6df4'} size={16} />
            {names[second.teamId]}
            {m.winner === second.teamId && <span className="won-dot" />}
          </span>
          <span className="sc">
            {second.runs}/{second.wickets} <span className="ov">({oversText(second.balls)})</span>
          </span>
        </div>
        <div className="match-result">{m.result}</div>
        <div className="match-venue">
          <span>{m.venue}</span><span className="match-open">VIEW SCORECARD ↗</span>
        </div>
      </button>
    );
  };

  return (
    <div className="results-arena-page">
      <div
        className="champion"
        style={{ '--team': state.teams[season.champion]?.color ?? '#f2c14e' } as React.CSSProperties}
      >
        <div className="champion-scene" aria-hidden="true" />
        <div className="champion-crest">
          <Crest
            name={names[season.champion]}
            color={state.teams[season.champion]?.color ?? '#f2c14e'}
            size={56}
          />
        </div>
        <div className="eyebrow">
          <Icon name="trophy" size={13} /> {modeReveal} · Season 2026
        </div>
        <h2>{names[season.champion]}</h2>
        {state.teams[season.champion]?.owner && (
          <div className="small muted">Owner: {state.teams[season.champion].owner}</div>
        )}
        <p className="small muted">{finalMatch?.result}</p>
        {mvpId && <div className="champion-mvp-card"><span>MVP OF THE SEASON</span><strong>{nameOf(mvpId)}</strong><small>{mvp ? `${mvp.runs} runs · ${mvp.wickets} wickets · ${mvp.sixes} sixes` : 'Season standout'}</small></div>}
        {net?.role !== 'guest' && <div className="champion-actions"><button type="button" className="btn primary" onClick={onRematch}>Rematch</button><button type="button" className="btn gold-outline" onClick={onNewSeed}>New season</button></div>}
        <div className="row" style={{ justifyContent: 'center', marginTop: 12 }}>
          <span className="pill gold">Seed: {season.seed}</span>
          <button className="btn small ghost" onClick={copySeed}>
            <Icon name="copy" size={14} />
            {copied ? 'Copied' : 'Copy seed'}
          </button>
        </div>
        <div className="tiny muted" style={{ marginTop: 8 }}>
          Share this seed to replay the exact same season.
        </div>
        <button className="btn gold-outline wide" style={{ marginTop: 12 }} onClick={share}>
          {shareNote || 'Make a share card'}
        </button>
      </div>

      <div className="tabs" role="tablist" aria-label="Season results" onKeyDown={tabKeys}>
        <button id="results-overview" role="tab" aria-controls="results-panel" aria-selected={tab === 'overview'} tabIndex={tab === 'overview' ? 0 : -1} className={`tab ${tab === 'overview' ? 'active' : ''}`} onClick={() => setTab('overview')}>Overview</button>
        <button id="results-past" role="tab" aria-controls="results-panel" aria-selected={tab === 'past'} tabIndex={tab === 'past' ? 0 : -1} className={`tab ${tab === 'past' ? 'active' : ''}`} onClick={() => setTab('past')}>Past performance</button>
      </div>
      <div id="results-panel" role="tabpanel" aria-labelledby={`results-${tab}`}>
      {tab === 'overview' && <ChampionshipJourney matches={season.matches} champion={season.champion} names={names} colors={state.teams.map((team) => team.color)} onOpen={setOpenMatch} />}
      {tab === 'overview' && finalMatch && <div style={{ marginBottom: 14 }}><div className="section-title">The final</div>{matchCard(finalMatch)}</div>}
      {tab === 'past' && <div className="tabs" role="tablist" aria-label="Past performance" onKeyDown={tabKeys}>
        {(['matches', 'table', 'records'] as HistoryTab[]).map (item => <button id={`history-${item}`} role="tab" aria-controls="history-panel" aria-selected={historyTab === item} tabIndex={historyTab === item ? 0 : -1} key={item} className={`tab ${historyTab === item ? 'active' : ''}`} onClick={() => setHistoryTab(item)}>{item === 'matches' ? 'Matches' : item === 'table' ? 'Points table' : 'Records'}</button>)}
      </div>}
      <div id={tab === 'past' ? 'history-panel' : undefined} role={tab === 'past' ? 'tabpanel' : undefined} aria-labelledby={tab === 'past' ? `history-${historyTab}` : undefined}>
      {tab === 'past' && historyTab === 'matches' && (
        <div>
          {season.format === 'final-only' && finalMatch && matchCard(finalMatch)}
          {playoffs.length > 0 && <div className="card"><div className="section-title">IPL Playoffs</div>{playoffs.map(matchCard)}</div>}
          {[...rounds.keys()].sort((a, b) => a - b).map((round) => (
            <div key={round} style={{ marginBottom: 14 }}>
              <div className="section-title">Round {round}</div>
              {rounds.get(round)!.map(matchCard)}
            </div>
          ))}
        </div>
      )}

      {tab === 'past' && historyTab === 'table' && (
        <div className="card">
          <div className="section-title">Points table</div>
          {season.format !== 'final-only' && <div className="table-wrap">
            <table className="pts">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Team</th>
                  <th>P</th>
                  <th>W</th>
                  <th>L</th>
                  <th>T</th>
                  <th>Pts</th>
                  <th>NRR</th>
                </tr>
              </thead>
              <tbody>
                {season.table.map((row, i) => (
                  <tr key={row.teamId} className={i < (season.format === 'playoffs' ? 4 : 2) ? 'qualify' : ''}>
                    <td>{i + 1}</td>
                    <td>
                      <span className="team-cell">
                        <Crest
                          name={names[row.teamId]}
                          color={state.teams[row.teamId]?.color ?? '#2a6df4'}
                          size={14}
                        />
                        <span className="tc-name">{names[row.teamId]}</span>
                      </span>
                    </td>
                    <td>{row.played}</td>
                    <td>{row.won}</td>
                    <td>{row.lost}</td>
                    <td>{row.tied}</td>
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
          </div>}
          <p className="small muted" style={{ marginTop: 10 }}>
            {season.format === 'final-only' ? 'Duel 1v1: straight to the final, with no league stage.' : <>2 points for a win, 1 point each for a tie. Net run rate is the tiebreak. {season.format === 'playoffs' ? 'The top four enter the playoffs.' : 'The top two play the final.'}</>}
          </p>
        </div>
      )}

      {tab === 'overview' && (
        <div className="card">
          <div className="section-title">Season awards</div>
          <div className="award-grid">
            <div className="award orange">
              <div className="icon">
                <Icon name="cap" size={18} />
              </div>
              <div>
                <div className="a-title">Orange Cap · Best Batter</div>
                <div className="a-name">{nameOf(season.awards.orangeCap)}</div>
                <div className="tiny muted">{teamOf(season.awards.orangeCap)}</div>
              </div>
              <div className="a-stat"><CountUp value={statOf(season.awards.orangeCap)?.runs ?? 0} /> runs</div>
            </div>
            <div className="award purple">
              <div className="icon">
                <Icon name="cap" size={18} />
              </div>
              <div>
                <div className="a-title">Purple Cap · Best Bowler</div>
                <div className="a-name">{nameOf(season.awards.purpleCap)}</div>
                <div className="tiny muted">{teamOf(season.awards.purpleCap)}</div>
              </div>
              <div className="a-stat"><CountUp value={statOf(season.awards.purpleCap)?.wickets ?? 0} /> wkts</div>
            </div>
            <div className="award">
              <div className="icon">
                <Icon name="star" size={18} />
              </div>
              <div>
                <div className="a-title">Best All-rounder</div>
                <div className="a-name">{nameOf(season.awards.bestAllRounder)}</div>
                <div className="tiny muted">{teamOf(season.awards.bestAllRounder)}</div>
              </div>
              <div className="a-stat">
                {statOf(season.awards.bestAllRounder)?.runs ?? 0} runs ·{' '}
                {statOf(season.awards.bestAllRounder)?.wickets ?? 0} wkts
              </div>
            </div>
            <div className="award gold">
              <div className="icon">
                <Icon name="trophy" size={18} />
              </div>
              <div>
                <div className="a-title">Player of the Tournament</div>
                <div className="a-name">{nameOf(season.awards.pott)}</div>
                <div className="tiny muted">{teamOf(season.awards.pott)}</div>
              </div>
              <div className="a-stat">
                {statOf(season.awards.pott)?.runs ?? 0} runs · {statOf(season.awards.pott)?.wickets ?? 0} wkts
              </div>
            </div>
          </div>
          <p className="small muted" style={{ marginTop: 12 }}>
            Best batter has the most runs. Best bowler has the most wickets. Player of the Tournament adds runs,
            wickets and player-of-the-match awards.
          </p>
        </div>
      )}

      {tab === 'past' && historyTab === 'records' && (
        <div>
          <div className="card">
            <div className="section-title">Most runs</div>
            <table className="pts records">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Player</th>
                  <th>Team</th>
                  <th>Runs</th>
                  <th>SR</th>
                </tr>
              </thead>
              <tbody>
                {byRuns.map((s, i) => (
                  <tr key={s.playerId}>
                    <td>{i + 1}</td>
                    <td>{nameOf(s.playerId)}</td>
                    <td className="tc-name">{names[s.teamId] ?? ''}</td>
                    <td>
                      <b>{s.runs}</b>
                    </td>
                    <td>{s.balls ? ((s.runs / s.balls) * 100).toFixed(1) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="card" style={{ marginTop: 12 }}>
            <div className="section-title">Most wickets</div>
            <table className="pts records">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Player</th>
                  <th>Team</th>
                  <th>Wkts</th>
                  <th>Econ</th>
                </tr>
              </thead>
              <tbody>
                {byWickets.map((s, i) => (
                  <tr key={s.playerId}>
                    <td>{i + 1}</td>
                    <td>{nameOf(s.playerId)}</td>
                    <td className="tc-name">{names[s.teamId] ?? ''}</td>
                    <td>
                      <b>{s.wickets}</b>
                    </td>
                    <td>
                      {s.ballsBowled ? ((s.runsConceded / s.ballsBowled) * 6).toFixed(2) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="card" style={{ marginTop: 12 }}>
            <div className="section-title">Most sixes</div>
            <div className="leader-list">
              {bySixes.map((s, i) => (
                <div className="leader-row" key={s.playerId}>
                  <span className="lr-rank">{i + 1}</span>
                  <span className="lr-name">{nameOf(s.playerId)}</span>
                  <span className="lr-team">{names[s.teamId] ?? ''}</span>
                  <span className="lr-val">{s.sixes}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="card" style={{ marginTop: 12 }}>
            <div className="section-title">Best strike rate · 80 balls or more</div>
            <div className="leader-list">
              {bySR.map((s, i) => (
                <div className="leader-row" key={s.playerId}>
                  <span className="lr-rank">{i + 1}</span>
                  <span className="lr-name">{nameOf(s.playerId)}</span>
                  <span className="lr-team">{names[s.teamId] ?? ''}</span>
                  <span className="lr-val">{((s.runs / s.balls) * 100).toFixed(1)}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="card" style={{ marginTop: 12 }}>
            <div className="section-title">Best economy · 60 balls or more</div>
            <div className="leader-list">
              {byEcon.map((s, i) => (
                <div className="leader-row" key={s.playerId}>
                  <span className="lr-rank">{i + 1}</span>
                  <span className="lr-name">{nameOf(s.playerId)}</span>
                  <span className="lr-team">{names[s.teamId] ?? ''}</span>
                  <span className="lr-val">
                    {((s.runsConceded / s.ballsBowled) * 6).toFixed(2)}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="card" style={{ marginTop: 12 }}>
            <div className="section-title">Team highs</div>
            <div className="leader-list">
              <div className="leader-row">
                <span className="lr-name">Highest total</span>
                <span className="lr-team">
                  {names[highestScore.teamId]} · {highestScore.runs}/{highestScore.wickets}
                </span>
                <span className="lr-val">{oversText(highestScore.balls)} ov</span>
              </div>
              <div className="leader-row">
                <span className="lr-name">Biggest win</span>
                <span className="lr-team">
                  {biggestWin.m.winner !== null ? names[biggestWin.m.winner] : '—'}
                </span>
                <span className="lr-val">{biggestWin.margin} runs</span>
              </div>
            </div>
          </div>
        </div>
      )}

      </div>
      <details className="history card auction-recap">
        <summary>{state.mode === 'draft' ? 'Draft recap' : 'Auction recap'} · {state.history.length} players</summary>
        <div className="history-list" style={{ marginTop: 8 }}>
          <div className="history-row"><span>Players sold</span><b>{soldLots.length}</b></div>
          <div className="history-row"><span>Unsold</span><b>{unsoldLots}</b></div>
          <div className="history-row"><span>Total team spend</span><b>{cr(totalSpend)}</b></div>
          {topSigning && <div className="history-row"><span>Top signing · {playerById(topSigning.playerId).name}</span><b>{names[topSigning.teamId!]} · {cr(topSigning.price)}</b></div>}
          {state.history.map((h, i) => (
            <div className="history-row" key={i}>
              <span>{i + 1}. {playerById(h.playerId).name}{h.auto ? ' (auto-filled)' : ''}</span>
              <span className={h.teamId === null ? 'muted' : ''}>
                {h.teamId === null ? 'Unsold' : state.mode === 'draft' ? `${names[h.teamId]} · DRAFT` : `${names[h.teamId]} · ${cr(h.price)}`}
              </span>
            </div>
          ))}
        </div>
      </details>
      </div>
      {net?.role === 'guest' && <div className="lobby-wait" style={{ marginTop: 14 }}><span className="dot" />The host starts the next game</div>}

      <div className="footer-note">Season seed: {season.seed}</div>

      {openMatch && (
        <Scorecard
          match={openMatch}
          teamNames={names}
          teamColors={state.teams.map((t) => t.color)}
          onClose={() => setOpenMatch(null)}
        />
      )}
    </div>
  );
}
