import { useMemo } from 'react';
import type { Match } from '../types';
import { matchAnalysis } from '../lib/match-analysis';

export function MatchAnalysis({ match, names, colors }: { match: Match; names: string[]; colors: string[] }) {
  const data = useMemo(() => matchAnalysis(match), [match]);
  const maxRuns = Math.max(1, ...data.overs.map(over => over.runs));
  const maxTotal = Math.max(1, ...data.overs.map(over => over.cumulative));
  return <section className="match-analysis" aria-label="Match analysis">
    {data.legacy && <p>Older save: over totals are estimates; shot directions are unavailable where deliveries were not recorded.</p>}
    <h4>Wagon wheel</h4><p>Illustrative directions, not recorded tracking data.</p>
    {data.shots.length ? <svg className="analysis-chart analysis-wagon" viewBox="0 0 200 200" role="img" aria-label="Illustrative scoring shots by direction"><circle cx="100" cy="100" r="87" fill="#214a32" stroke="#a9d2aa" />{data.shots.map((shot, i) => <line key={i} x1="100" y1="100" x2={shot.x * 200} y2={shot.y * 200} stroke={colors[match.innings[shot.innings].teamId] || '#f5c542'} strokeWidth={shot.runs >= 4 ? 2 : 1} opacity=".65" />)}</svg> : <p>No recorded scoring shots available.</p>}
    {data.shots.length > 0 && <div className="analysis-table-wrap"><table><caption>Illustrative shot directions (45° sectors)</caption><thead><tr><th>Team</th><th>Sector</th><th>Shots</th><th>Runs</th></tr></thead><tbody>{data.sectors.filter(row => row.shots > 0).map(row => <tr key={`${row.innings}-${row.sector}`}><td>{names[match.innings[row.innings].teamId]}</td><td>{row.sector * 45}°</td><td>{row.shots}</td><td>{row.runs}</td></tr>)}</tbody></table></div>}
    <h4>Worm · cumulative runs</h4><svg className="analysis-chart" viewBox="0 0 440 140" role="img" aria-label="Cumulative score by over for each innings">{([0, 1] as const).map(inn => <polyline key={inn} points={data.overs.filter(o => o.innings === inn).map(o => `${15 + o.over * 20},${130 - o.cumulative / maxTotal * 115}`).join(' ')} fill="none" stroke={colors[match.innings[inn].teamId] || '#f5c542'} strokeWidth="3" />)}</svg>
    <h4>Manhattan · runs per over</h4><svg className="analysis-chart" viewBox="0 0 440 140" role="img" aria-label="Runs per over for each innings">{data.overs.map((o, i) => <rect key={i} x={15 + (o.over - 1) * 20 + o.innings * 8} y={130 - o.runs / maxRuns * 115} width="7" height={o.runs / maxRuns * 115} fill={colors[o.teamId] || '#f5c542'} />)}</svg>
    <div className="analysis-table-wrap"><table><caption>Over-by-over data</caption><thead><tr><th>Team</th><th>Over</th><th>Runs</th><th>Wickets</th><th>Total</th></tr></thead><tbody>{data.overs.map((o, i) => <tr key={i}><td>{names[o.teamId]}</td><td>{o.over}</td><td>{o.runs}</td><td>{o.wickets}</td><td>{o.cumulative}</td></tr>)}</tbody></table></div>
  </section>;
}
