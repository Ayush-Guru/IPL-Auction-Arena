import { bidPreview } from '../lib/bid-preview';
import { cr } from '../lib/format';

/** A private, non-binding purse preview; money is deducted only if the team wins. */
export function BidImpact({ purse, max, amount, secret = false, duel = false, label = 'IF YOU WIN' }: { purse: number; max: number; amount: number; secret?: boolean; duel?: boolean; label?: string }) {
  const preview = bidPreview(purse, max, amount);
  if (!preview) return null;
  return <div className="bid-impact" aria-label="Bid purse preview">
    <div className="bid-impact-head"><span>◈ {label}</span><small>{secret ? 'PRIVATE PREVIEW' : 'NOT CHARGED YET'}</small></div>
    <div className="bid-impact-values"><div><span>BID TOTAL</span><strong>{cr(preview.amount)}</strong></div><b aria-hidden="true">→</b><div><span>PURSE AFTER</span><strong>{cr(preview.after)}</strong></div><div><span>MIN. RESERVED</span><strong>{cr(preview.reserve)}</strong></div></div>
    <div className="bid-impact-track" aria-hidden="true"><i style={{ width: `${preview.usedPercent}%` }} /></div>
    <p>{duel ? 'If allocated a fallback card, you still pay your own bid.' : secret ? 'Only your own bid is shown here; the purse changes if you win.' : 'The purse changes only if this player is sold to your team.'}</p>
  </div>;
}
