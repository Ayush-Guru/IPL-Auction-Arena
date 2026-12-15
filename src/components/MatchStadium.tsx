import { useEffect, useState, type CSSProperties } from 'react';
import type { Delivery } from '../types';
import type { OverSnap } from '../lib/overs';
import { playerById } from '../lib/players';
import { deliveryBallLabel, deliveryOutcome, recentMatchEvents } from '../lib/match-events';
import { HIGHLIGHT_DURATION_MS, overHighlights, shotDirection } from '../lib/cinematic';

function describe(ball: Delivery) {
  return { outcome: deliveryOutcome(ball), detail: `${playerById(ball.bowlerId).name} to ${playerById(ball.batterId).name}` };
}

/** Illustrative animation of already-revealed highlights, not real player tracking. */
export function MatchStadium({ shown, battingColor, fieldingColor, paused }: { shown: OverSnap[]; battingColor: string; fieldingColor: string; paused: boolean }) {
  const [highlightIndex, setHighlightIndex] = useState(0);
  const current = shown[shown.length - 1];
  const actual = current?.deliveries;
  const highlights = overHighlights(current);
  const active = highlights[highlightIndex];
  const latest = active?.ball;
  const events = recentMatchEvents(shown);
  const direction = current && active ? shotDirection(current, active.ball, active.index) : { x: 50, y: 50 };
  const ballLabel = current && active ? deliveryBallLabel(current, active.index) : null;
  const kind = !latest ? 'quiet' : latest.wicket ? 'wicket' : latest.runs === 6 ? 'six' : 'four';
  const fielders = [[50,18],[30,26],[70,26],[17,43],[83,43],[24,64],[76,64],[39,77],[61,77],[50,67],[50,36]];
  const closest = fielders.slice(0, 9).reduce((best, [x, y], i) => Math.hypot(x - direction.x, y - direction.y) < Math.hypot(fielders[best][0] - direction.x, fielders[best][1] - direction.y) ? i : best, 0);

  useEffect(() => {
    if (paused || highlightIndex >= highlights.length - 1) return;
    const timer = window.setTimeout(() => setHighlightIndex((i) => i + 1), HIGHLIGHT_DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [paused, highlightIndex, highlights.length]);

  return <section className="stadium-centre" aria-label="Cinematic cricket highlights and recent events">
    <div className="stadium-ground">
      <div className="stadium-heading"><span><i /> CINEMATIC HIGHLIGHTS</span><small>{current ? `${current.innings ? 'THE CHASE' : 'FIRST INNINGS'} · OVER ${current.over}` : 'TEAMS TAKING THE FIELD'}</small></div>
      <div className="stadium-art" role="img" aria-label="Illustrative cricket ground. Four, six and wicket animations replay recorded highlights, not actual player tracking.">
        <div className="stadium-floodlights" aria-hidden="true"><i /><i /><i /><i /></div><div className="stadium-stands"><div className="stadium-crowd" /><div className="stadium-adboard">ARENA &nbsp; ✦ &nbsp; CRICKET &nbsp; ✦ &nbsp; ARENA</div></div>
        <div className={`stadium-field moment-${kind} ${paused ? 'is-paused' : ''}`}><div className="stadium-ring" /><div className="stadium-pitch"><i /><i /><span className="stadium-stumps top"/><span className="stadium-stumps bottom"/></div>
          {fielders.map(([x,y], i) => <span className={`stadium-fielder ${kind === 'four' && i === closest ? 'chasing' : ''} ${kind === 'wicket' && i < 3 ? 'celebrating' : ''}`} style={{ left: `${x}%`, top: `${y}%`, '--kit': fieldingColor, '--run-x': `${x + (direction.x - x) * .62}%`, '--run-y': `${y + (direction.y - y) * .62}%` } as CSSProperties} key={`${i}-${active?.index ?? 'quiet'}`}><i /></span>)}
          <span key={`batter-${active?.index ?? 'quiet'}`} className={`stadium-batter striker ${latest ? `playing-${kind}` : ''}`} style={{ '--kit': battingColor } as CSSProperties}><i /><em /></span><span className="stadium-batter nonstriker" style={{ '--kit': battingColor } as CSSProperties}><i /><em /></span>
          {latest && <span key={`${current?.innings}-${current?.over}-${active.index}`} className={`stadium-ball is-${kind}`} style={{ '--shot-x': `${direction.x}%`, '--shot-y': `${direction.y}%` } as CSSProperties} data-direction={`${direction.x},${direction.y}`} />}
          {latest && <span key={`moment-${active.index}`} className={`stadium-moment is-${kind}`}><small>{ballLabel}</small>{kind === 'wicket' ? 'WICKET!' : kind === 'six' ? 'SIX!' : 'FOUR!'}</span>}
        </div>
      </div>
      <div className="stadium-caption">{latest ? <><b><span className="stadium-ball-label">{ballLabel}</span> {describe(latest).outcome}</b><span>HIGHLIGHT {highlightIndex + 1}/{highlights.length} · {describe(latest).detail}</span></> : <><b>{current ? (actual ? 'No boundary or wicket this over' : 'Legacy over summary') : 'The stage is set'}</b><span>{current && !actual ? 'ESTIMATED OVER · LEGACY SAVE' : current ? 'NEXT HIGHLIGHT COMING UP' : 'WAITING FOR THE FIRST OVER'}</span></>}</div>
    </div>
    <div className="stadium-feed"><div className="stadium-feed-title"><span>◉ &nbsp; MATCH EVENTS</span><small>NEWEST FIRST</small></div><div className="stadium-feed-list">{events.length ? events.map((event, i) => <div className="stadium-event" key={`${current?.innings}-${event.label}-${i}`}><span>{event.label}</span><div><b className={event.wicket ? 'wicket' : ''}>{event.outcome}</b><small>{event.detail ? describe(event.detail).detail : 'Estimated over · older save'}</small></div></div>) : <p>First over coming up…</p>}</div><div className="stadium-feed-note">{actual ? 'Score shown after the over · field animation is illustrative' : 'Visualisation is illustrative'}</div></div>
  </section>;
}
