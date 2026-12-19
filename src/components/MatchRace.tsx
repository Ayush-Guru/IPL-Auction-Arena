import type { OverSnap } from '../lib/overs';
import { oversText } from '../lib/format';
import { comparisonAtSameBalls, revealedInningsTraces } from '../lib/match-story';

/** A spoiler-free, over-by-over comparison. This is analysis only, not a replay control. */
export function MatchRace({ shown, names }: { shown: OverSnap[]; names: [string, string] }) {
  const [first, second] = revealedInningsTraces(shown);
  const hasChase = second.length > 1;
  const maxRuns = Math.max(50, Math.ceil(Math.max(...first.map((p) => p.runs), ...second.map((p) => p.runs)) / 50) * 50);
  const x = (balls: number) => 38 + Math.min(120, balls) / 120 * 544;
  const y = (runs: number) => 142 - runs / maxRuns * 126;
  const points = (trace: typeof first) => trace.map((p) => `${x(p.balls).toFixed(1)},${y(p.runs).toFixed(1)}`).join(' ');
  const firstLast = first[first.length - 1], secondLast = second[second.length - 1];
  const comparison = comparisonAtSameBalls(shown);
  const approximate = shown.some((snap) => !snap.deliveries);
  return <details className="match-race" open>
    <summary><span><b>THE RUN RACE</b><small>Innings comparison · revealed overs only</small></span><span aria-hidden="true">⌄</span></summary>
    <div className="match-race-body">
      <div className="match-race-legend"><div><i className="first" /><span>{names[0]}</span><b>{firstLast.runs}/{firstLast.wickets}</b></div><div><i className="second" /><span>{names[1]}</span><b>{hasChase ? `${secondLast.runs}/${secondLast.wickets}` : 'YET TO BAT'}</b></div></div>
      <svg viewBox="0 0 600 170" role="img" aria-label={`Runs by over, ${names[0]} ${firstLast.runs} for ${firstLast.wickets}${hasChase ? `, ${names[1]} ${secondLast.runs} for ${secondLast.wickets}` : `, ${names[1]} yet to bat`}`}>
        {[0, .5, 1].map((fraction) => <g key={fraction}><line x1="38" x2="582" y1={y(maxRuns * fraction)} y2={y(maxRuns * fraction)} className="race-grid" /><text x="30" y={y(maxRuns * fraction) + 3} textAnchor="end">{Math.round(maxRuns * fraction)}</text></g>)}
        {[0, 5, 10, 15, 20].map((over) => <text key={over} x={x(over * 6)} y="162" textAnchor="middle">{over}</text>)}
        <polyline className="race-line first" points={points(first)} />
        {hasChase && <polyline className="race-line second" points={points(second)} />}
        {first.length > 1 && <circle className="race-dot first" cx={x(firstLast.balls)} cy={y(firstLast.runs)} r="4" />}
        {hasChase && <circle className="race-dot second" cx={x(secondLast.balls)} cy={y(secondLast.runs)} r="4" />}
      </svg>
      <div className="match-race-caption">{comparison ? <><b>AFTER {oversText(comparison.balls)} {comparison.balls <= 6 ? 'OVER' : 'OVERS'}</b><span>{comparison.difference === 0 ? 'Both teams level on runs' : `${names[1]} ${comparison.difference > 0 ? 'ahead' : 'behind'} by ${Math.abs(comparison.difference)} runs`} <small>at the same stage</small></span></> : <><b>{hasChase ? 'CHASE UNDERWAY' : 'SETTING THE TARGET'}</b><span>{hasChase ? 'No equal-over comparison available yet.' : 'The chase line appears as the second innings unfolds.'}</span></>}{approximate && <em>Older match: estimated over timeline</em>}</div>
    </div>
  </details>;
}
