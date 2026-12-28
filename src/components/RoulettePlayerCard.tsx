import type { Player } from '../types';
import { PlayerFace } from './PlayerFace';
import { useRatedPlayerPoster } from './RatedPlayerPoster';

export function RoulettePlayerCard({ player, showRatings, onPick, disabled, index }: {
  player: Player; showRatings: boolean; onPick: () => void; disabled: boolean; index: number;
}) {
  const poster = useRatedPlayerPoster(player, showRatings);
  return <button type="button" className="fortune-player" onClick={onPick} disabled={disabled} aria-label={`Select ${player.name}`} style={{ '--card-order': index } as React.CSSProperties}>
    <span className="fortune-player-art" aria-hidden="true">
      {poster.src ? <img src={poster.src} alt="" onError={poster.onError}/> : <PlayerFace player={player} size={220} cardArtwork={false}/>}
    </span>
    <span className="fortune-player-index">NO. {String(index + 1).padStart(2, '0')}</span>
    <span className="fortune-player-copy">
      <small>{player.role} · {player.country}</small>
      <strong>{player.name}</strong>
      {showRatings && <span className="fortune-player-metrics" aria-label={`Batting ${player.batting}, bowling ${player.bowling}, fielding ${player.fielding}`}>
        <i>BAT <b>{player.batting}</b></i><i>BOWL <b>{player.bowling}</b></i><i>FIELD <b>{player.fielding}</b></i>
      </span>}
      <span className="fortune-player-action">{showRatings ? `DRAFT ${player.t20}` : 'RATING HIDDEN'} <b>SELECT ↗</b></span>
    </span>
  </button>;
}
