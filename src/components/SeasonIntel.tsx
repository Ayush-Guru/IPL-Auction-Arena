import type { Season } from '../types';
import { playerById } from '../lib/players';
import { nextFixture } from '../lib/season';
import { TeamChemistry } from './TeamChemistry';

export function SeasonIntel({ season, myTeam }: { season: Season; myTeam: number }) {
  const team = season.teams.find(t => t.id === myTeam);
  if (!team) return null;
  const next = nextFixture(season);
  const rivalry = next && season.rivalries?.find(r => (r.a === next.home && r.b === next.away) || (r.b === next.home && r.a === next.away));
  const recent = Object.entries(team.form ?? {}).sort((a, b) => b[1] - a[1]).filter(([, value]) => value > 0).slice(0, 3);
  const opponent = next && season.teams.find(t => t.id === (next.home === myTeam ? next.away : next.home));
  return <section className="season-intel" aria-label="Season strategy">
    <TeamChemistry xi={team.xi}/>
    <div className="season-form"><span>RECENT FORM</span>
      {recent.length ? recent.map(([id]) => <b key={id}>{playerById(id).name}</b>) : <p>Form develops after completed matches.</p>}
      <small>Based on the last three matches.</small>
    </div>
    {rivalry && opponent && next && (next.home === myTeam || next.away === myTeam) && <div className="rivalry-callout">
      <span>AUCTION RIVALRY</span><strong>vs {opponent.name}</strong>
      <p>{rivalry.contests} contested auction {rivalry.contests === 1 ? 'round' : 'rounds'}.</p>
    </div>}
  </section>;
}
