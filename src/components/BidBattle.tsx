import type { GameState } from '../types';
import { cr } from '../lib/format';
import { Crest } from './Crest';

/** The host-confirmed bid tape for the current open lot; no secret bids are shown. */
export function BidBattle({ state }: { state: GameState }) {
  const bids = (state.openBidHistory ?? []).slice(-4).reverse();
  const participants = state.bidParticipants?.length ?? 0;
  return <section className="bid-battle" aria-label="Current lot bid battle">
    <div className="bid-battle-head"><div><span>◉ LIVE BID BATTLE</span><small>ACCEPTED BIDS</small></div><b>{participants} {participants === 1 ? 'TEAM' : 'TEAMS'} IN</b></div>
    {bids.length ? <div className="bid-battle-list">{bids.map((bid, i) => <div className="bid-battle-row" key={`${bid.teamId}-${bid.amount}-${i}`}><Crest name={state.teams[bid.teamId].name} color={state.teams[bid.teamId].color} size={21}/><span>{state.teams[bid.teamId].name}{i === 0 && <small> LEADS</small>}</span><strong>{cr(bid.amount)}</strong></div>)}</div> : <p>{state.bidder !== null ? 'Earlier bids are unavailable in this saved game.' : 'First bid sets the battle in motion.'}</p>}
  </section>;
}
