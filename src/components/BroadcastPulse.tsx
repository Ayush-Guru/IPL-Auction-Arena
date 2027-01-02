import type { OverSnap } from '../lib/overs';

export function BroadcastPulse({ overs }: { overs: OverSnap[] }) {
  const recent = overs.slice(-6);
  if (recent.length < 2) return null;
  const max = Math.max(12, ...recent.map(over => over.inOver));
  return <div className="broadcast-mini-pulse" aria-label="Runs in the last six revealed overs">
    <span>LAST OVERS</span>
    <div>{recent.map(over => <i key={over.over} className={over.wktsInOver ? 'has-wicket' : ''}
      style={{ '--bar-height': `${Math.max(12, over.inOver / max * 100)}%` } as React.CSSProperties}
      title={`Over ${over.over}: ${over.inOver} runs, ${over.wktsInOver} wickets`}><b>{over.inOver}</b></i>)}</div>
  </div>;
}
