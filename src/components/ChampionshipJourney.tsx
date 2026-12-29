import type { Match } from '../types';
import { championshipJourney } from '../lib/match-story';
import { fixtureLabel } from '../lib/season';
import { Crest } from './Crest';

export function ChampionshipJourney({ matches, champion, names, colors, onOpen }: { matches: Match[]; champion: number; names: string[]; colors: string[]; onOpen: (match: Match) => void }) {
  const journey = championshipJourney(matches, champion);
  if (!journey.games.length) return null;
  return <section className="champ-journey" aria-label="Championship journey">
    <div className="champ-journey-head"><div><span>THE ROAD TO GLORY</span><h3>The champion's journey</h3><p>Every result on the way to the trophy.</p></div><div className="champ-journey-record"><b>{journey.won}<small>W</small> · {journey.lost}<small>L</small>{journey.tied > 0 && <> · {journey.tied}<small>T</small></>}</b><span>{journey.games.length} {journey.games.length === 1 ? 'MATCH' : 'MATCHES'}</span></div></div>
    <div className="champ-journey-list" aria-label="Champion matches, most recent first">
      {[...journey.games].reverse().map((match) => {
        const opponent = match.home === champion ? match.away : match.home;
        const outcome = match.tie || match.winner === null ? 'TIED' : match.winner === champion ? 'WON' : 'LOST';
        return <button type="button" className={`champ-journey-match ${match.stage === 'final' ? 'final' : ''}`} key={match.id} onClick={() => onOpen(match)}>
          <span className="journey-stage">{fixtureLabel(match).toUpperCase()} <b className={outcome.toLowerCase()}>{outcome}</b></span>
          <span className="journey-opponent"><Crest name={names[opponent]} color={colors[opponent] ?? '#8194a6'} size={28} /><span><small>VS</small><strong>{names[opponent]}</strong></span></span>
          <span className="journey-result">{match.result}</span><span className="journey-link">SCORECARD ↗</span>
        </button>;
      })}
    </div>
    <div className="champ-journey-hint">SCROLL TO EXPLORE THE SEASON <span>→</span></div>
  </section>;
}
