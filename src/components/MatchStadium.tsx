import type { OverSnap } from '../lib/overs';
import { playerById } from '../lib/players';
import { deliveryBallLabel, deliveryOutcome, recentMatchEvents } from '../lib/match-events';
import { CanvasStadium } from './CanvasStadium';
import { FrameDiagnostics } from './FrameDiagnostics';

/** Illustrative animation of the latest revealed delivery, never of future balls. */
export function MatchStadium({ shown, battingColor, fieldingColor, paused, duration = 850, lite = false, night = true }: { shown: OverSnap[]; battingColor: string; fieldingColor: string; paused: boolean; duration?: number; lite?: boolean; night?: boolean }) {
  const current = shown[shown.length - 1];
  const deliveries = current?.deliveries;
  const index = (deliveries?.length ?? 0) - 1;
  const latest = index >= 0 ? deliveries![index] : undefined;
  const events = recentMatchEvents(shown);
  const ballLabel = current && latest ? deliveryBallLabel(current, index) : null;
  return <section className="stadium-centre" aria-label="Cricket ground and recent events">
    <div className="stadium-ground"><div className="stadium-heading"><span><i /> MATCH BROADCAST</span><small>{current ? `${current.innings ? 'THE CHASE' : 'FIRST INNINGS'} · OVER ${current.over}` : 'TEAMS TAKING THE FIELD'}</small></div>
      {!lite && <CanvasStadium ball={latest} ballKey={`${current?.innings}-${current?.over}-${index}`} battingColor={battingColor} fieldingColor={fieldingColor} paused={paused} duration={duration} night={night} />}
      <div className="stadium-caption">{latest ? <><b><span className="stadium-ball-label">{ballLabel}</span> {deliveryOutcome(latest)}</b><span>{playerById(latest.bowlerId).name} to {playerById(latest.batterId).name}</span></> : <><b>{current ? 'Legacy over summary' : 'The stage is set'}</b><span>{current ? 'ESTIMATED OVER · LEGACY SAVE' : 'WAITING FOR THE FIRST BALL'}</span></>}</div>
      {!lite && <FrameDiagnostics />}
    </div><div className="stadium-feed"><div className="stadium-feed-title"><span>◉ &nbsp; MATCH EVENTS</span><small>NEWEST FIRST</small></div><div className="stadium-feed-list">{events.length ? events.map((event, i) => <div className="stadium-event" key={`${event.label}-${i}`}><span>{event.label}</span><div><b className={event.wicket ? 'wicket' : ''}>{event.outcome}</b><small>{event.detail ? `${playerById(event.detail.bowlerId).name} to ${playerById(event.detail.batterId).name}` : 'Estimated over · older save'}</small></div></div>) : <p>First ball coming up…</p>}</div><div className="stadium-feed-note">Field animation is illustrative</div></div>
  </section>;
}
