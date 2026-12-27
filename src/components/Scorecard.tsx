import { useState } from 'react';
import { MatchAnalysis } from './MatchAnalysis';
import { matchPosterData } from '../lib/match-poster';
import { fixtureLabel } from '../lib/season';
import { createPortal } from 'react-dom';
import { stagePortalTarget } from '../lib/stage-portal';
import { useModalFocus } from './useModalFocus';
import type { Innings, Match } from '../types';
import { oversText } from '../lib/format';
import { playerById } from '../lib/players';
import { Crest } from './Crest';

function InningsBlock({ inn, teamName, color }: { inn: Innings; teamName: string; color: string }) {
  return (
    <div className="innings-block" style={{ borderTopColor: color }}>
      <div className="innings-head">
        <span className="team">
          <Crest name={teamName} color={color} size={16} />
          {teamName}
        </span>
        <span className="total">
          {inn.runs}/{inn.wickets} <span className="muted small">({oversText(inn.balls)} ov)</span>
        </span>
      </div>
      <table className="sc">
        <thead>
          <tr>
            <th>Batter</th>
            <th>R</th>
            <th>B</th>
            <th>4s</th>
            <th>6s</th>
            <th>SR</th>
          </tr>
        </thead>
        <tbody>
          {inn.batting.map((b) => (
            <tr key={b.playerId}>
              <td>
                {playerById(b.playerId).name}
                {!b.out && <span className="muted tiny"> not out</span>}
              </td>
              <td>{b.runs}</td>
              <td>{b.balls}</td>
              <td>{b.fours}</td>
              <td>{b.sixes}</td>
              <td>{b.balls ? ((b.runs / b.balls) * 100).toFixed(0) : '0'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {inn.extras !== undefined && <div className="scorecard-extras">Extras <b>{inn.extras}</b> <span className="muted">(wides {inn.extras})</span></div>}
      <table className="sc">
        <thead>
          <tr>
            <th>Bowler</th>
            <th>O</th>
            <th>R</th>
            <th>W</th>
            <th>Econ</th>
          </tr>
        </thead>
        <tbody>
          {inn.bowling.map((b) => (
            <tr key={b.playerId}>
              <td>{playerById(b.playerId).name}</td>
              <td>{oversText(b.balls)}</td>
              <td>{b.runs}</td>
              <td>{b.wickets}</td>
              <td>{b.balls ? ((b.runs * 6) / b.balls).toFixed(2) : '0.00'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Scorecard({
  match,
  teamNames,
  teamColors,
  onClose,
}: {
  match: Match;
  teamNames: string[];
  teamColors: string[];
  onClose: () => void;
}) {
  const dialog = useModalFocus(onClose);
  const [tab, setTab] = useState<'scorecard' | 'analysis'>('scorecard');
  const [shareStatus, setShareStatus] = useState('');
  const share = async () => { setShareStatus('Preparing match poster…'); const { shareMatchPoster } = await import('../lib/match-poster-canvas'); const result = await shareMatchPoster(matchPosterData(match, teamNames, teamColors)); setShareStatus(result === 'shared' ? 'Poster shared.' : result === 'saved' ? 'Poster downloaded.' : 'Could not create the poster. Please try again.'); };
  return createPortal(
    <div ref={dialog} tabIndex={-1} className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Match scorecard" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <button className="modal-close" onClick={onClose} aria-label="Close scorecard">
          ✕
        </button>
        <div className="eyebrow">{match.stage === 'league' ? `Match ${match.id.slice(1)}` : fixtureLabel(match)}</div>
        <h3 style={{ fontSize: 18 }}>
          {teamNames[match.home]} vs {teamNames[match.away]}
        </h3>
        <div className="tiny muted" style={{ marginTop: 3 }}>
          {match.venue ? `${match.venue}, ${match.city}` : 'Neutral ground'} · {match.pitch}
        </div>
        <div className="match-result">{match.result}</div>
        <button type="button" className="btn gold-outline" onClick={() => void share()}>Share match poster</button><span className="small" role="status"> {shareStatus}</span>
        <div className="scorecard-tabs" role="tablist" aria-label="Match details" onKeyDown={(event) => { if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); const next = tab === 'scorecard' ? 'analysis' : 'scorecard'; setTab(next); document.getElementById(`match-tab-${next}`)?.focus(); } }}><button type="button" role="tab" id="match-tab-scorecard" aria-selected={tab === 'scorecard'} aria-controls="match-tabpanel" tabIndex={tab === 'scorecard' ? 0 : -1} onClick={() => setTab('scorecard')}>Scorecard</button><button type="button" role="tab" id="match-tab-analysis" aria-selected={tab === 'analysis'} aria-controls="match-tabpanel" tabIndex={tab === 'analysis' ? 0 : -1} onClick={() => setTab('analysis')}>Analysis</button></div>
        <div role="tabpanel" id="match-tabpanel" aria-labelledby={`match-tab-${tab}`}>
        {tab === 'analysis' ? <MatchAnalysis match={match} names={teamNames} colors={teamColors} /> : <>
        {match.impactSubs && match.impactSubs.length > 0 && <div className="impact-event scorecard-impact"><b>IMPACT SUBSTITUTIONS · INNINGS BREAK</b>{match.impactSubs.map((sub) => <div key={sub.teamId}><span>{teamNames[sub.teamId]}</span> · {playerById(sub.playerIn).name} in / {playerById(sub.playerOut).name} out</div>)}</div>}
        {match.innings.map((inn, i) => (
          <InningsBlock
            key={i}
            inn={inn}
            teamName={teamNames[inn.teamId]}
            color={teamColors[inn.teamId] ?? '#2a6df4'}
          />
        ))}
        <div className="potm-line">
          Player of the match: <b>{match.potm ? playerById(match.potm).name : '—'}</b>
        </div>
        </>}
        </div>
      </div>
    </div>,
    document.body,
  );
}
