import type { Match, TableRow } from '../types';
import { recentLeagueForm } from '../lib/match-story';
import { Crest } from './Crest';

export function FormGuide({ matches, table, names, colors, myTeam }: { matches: Match[]; table: TableRow[]; names: string[]; colors: string[]; myTeam: number }) {
  if (!matches.some((match) => match.stage === 'league')) return null;
  return <section className="form-guide" aria-label="League form guide">
    <div className="form-guide-head"><div><span>THE LEAGUE PULSE</span><h3>Form guide</h3><p>Last five league matches · oldest to newest</p></div><b>↗</b></div>
    <div className="form-guide-list" role="region" aria-label="Scroll through team form" tabIndex={0}>{table.map((row, index) => {
      const form = recentLeagueForm(matches, row.teamId);
      return <div className={`form-guide-team ${myTeam === row.teamId ? 'mine' : ''}`} key={row.teamId}>
        <div className="form-guide-top"><span>#{index + 1}</span>{myTeam === row.teamId && <small>YOUR TEAM</small>}<strong>{row.points} <small>PTS</small></strong></div>
        <div className="form-guide-name"><Crest name={names[row.teamId]} color={colors[row.teamId]} size={26} /><b>{names[row.teamId]}</b></div>
        <div className="form-guide-results" aria-label={`${names[row.teamId]} form: ${form.length ? form.map((r) => r === 'W' ? 'win' : r === 'L' ? 'loss' : 'tie').join(', ') : 'no league matches yet'}`}>{form.length ? form.map((result, i) => <span className={result.toLowerCase()} key={i}>{result}</span>) : <small>NO MATCHES YET</small>}</div>
      </div>;
    })}</div>
    <div className="form-guide-hint">← SCROLL FOR ALL TEAMS →</div>
  </section>;
}
