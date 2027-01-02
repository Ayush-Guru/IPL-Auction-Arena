import type { Player, Team } from '../types';
import { AuctionLotCard } from './AuctionLotCard';
import { DraftComparison } from './DraftComparison';
import { Crest } from './Crest';

export function DraftExchangeReveal({ kept, given, keepTeam, giveTeam, showRatings, round, onDismiss, onProfile }: {
  kept: Player; given: Player; keepTeam: Team; giveTeam: Team; showRatings: boolean; round: number;
  onDismiss: () => void; onProfile: (id: string) => void;
}) {
  return <section className="draft-exchange-reveal" aria-label="Draft pair decided" aria-live="polite">
    <header className="draft-exchange-heading">
      <div><small>PAIR {String(round).padStart(2, '0')} · TRADE CONFIRMED</small><strong>THE EXCHANGE</strong></div>
      <div className="draft-exchange-route" aria-label={`${keepTeam.name} keeps ${kept.name}; ${giveTeam.name} receives ${given.name}`}>
        <span style={{ ['--route-color' as string]: keepTeam.color }}><Crest name={keepTeam.name} color={keepTeam.color} size={25} /> {keepTeam.name}</span>
        <b aria-hidden="true">⇄</b>
        <span style={{ ['--route-color' as string]: giveTeam.color }}><Crest name={giveTeam.name} color={giveTeam.color} size={25} /> {giveTeam.name}</span>
      </div>
    </header>
    <div className="draft-exchange-cards">
      <article className="draft-exchange-card is-kept" style={{ ['--exchange-color' as string]: keepTeam.color }}>
        <div className="draft-exchange-team-badge"><small>KEPT BY</small><strong><Crest name={keepTeam.name} color={keepTeam.color} size={24} />{keepTeam.name}</strong></div>
        <AuctionLotCard player={kept} lotNumber={round} showRatings={showRatings} onOpen={() => onProfile(kept.id)} />
        <div className="draft-exchange-disposition"><b>✓ PLAYER KEPT</b><span>{kept.name} stays in this squad</span></div>
      </article>
      <div className="draft-exchange-middle">
        <div className="draft-exchange-transfer"><b aria-hidden="true">⇄</b><small>THE TRADE</small></div>
        <DraftComparison players={[kept, given]} showRatings={showRatings} round={round} />
      </div>
      <article className="draft-exchange-card is-given" style={{ ['--exchange-color' as string]: giveTeam.color }}>
        <div className="draft-exchange-team-badge"><small>TRANSFERRED TO</small><strong><Crest name={giveTeam.name} color={giveTeam.color} size={24} />{giveTeam.name}</strong></div>
        <AuctionLotCard player={given} lotNumber={round} showRatings={showRatings} onOpen={() => onProfile(given.id)} />
        <div className="draft-exchange-disposition"><b>↗ PLAYER TRANSFERRED</b><span>{given.name} joins this squad</span></div>
      </article>
    </div>
    <button className="draft-exchange-continue" type="button" onClick={onDismiss}>CONTINUE TO NEXT PAIR <span aria-hidden="true">→</span></button>
  </section>;
}
