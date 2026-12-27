import { useEffect, useState, type ReactNode, type CSSProperties } from 'react';
import type { Player } from '../types';
import { getPlayerCutout, onPlayerCutoutChange } from '../lib/player-cutouts';
import { ratedCardPoster } from '../lib/rated-card-poster';
import uploadedCardArt from '../data/uploaded-player-card-art.json';

function uploadedPlayerCard(player: Player, showRatings: boolean): string | undefined {
  return showRatings ? uploadedCardArt[player.id.replace(/-ipl$/, '') as keyof typeof uploadedCardArt] : undefined;
}

/** Respect an imported custom cutout and fall back to live data if artwork fails. */
export function useRatedPlayerPoster(player: Player, showRatings: boolean) {
  const uploaded = uploadedPlayerCard(player, showRatings);
  const src = uploaded ?? ratedCardPoster(player, showRatings);
  const [ready, setReady] = useState<{ id: string; allowed: boolean } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  useEffect(() => {
    if (!src) return;
    let live = true, revision = 0;
    const refresh = () => {
      const current = ++revision;
      setReady(null);
      void getPlayerCutout(player.id).then(cutout => {
        if (live && revision === current) setReady({ id: player.id, allowed: Boolean(uploaded) || !cutout });
      });
    };
    const unsubscribe = onPlayerCutoutChange(player.id, refresh);
    refresh();
    return () => { live = false; unsubscribe(); };
  }, [player.id, src, uploaded]);
  return { src: src && ready?.id === player.id && ready.allowed && failed !== src ? src : undefined, onError: () => { if (src) setFailed(src); } };
}

/** Complete user-provided image; its text is already part of the artwork. */
export function RatedPlayerPoster({ src, onError, player, note = 'TAP TO VIEW PROFILE' }: { src: string; onError: () => void; player: Player; note?: string }) {
  return <span className="rated-player-poster" style={{ '--poster-image': `url("${src}")` } as CSSProperties}>
    <img src={src} onError={onError} alt={`${player.name} illustrated card. Overall ${player.t20}, batting ${player.batting}, bowling ${player.bowling}, fielding ${player.fielding}. Base price ${player.basePrice} crore.`} />
    <span className="rated-poster-note">{note} ↗</span>
  </span>;
}

/** Inside duel/draft selection buttons, preserve their selection action. */
export function PosterOrDynamic({ player, showRatings, children, note }: { player: Player; showRatings: boolean; children: ReactNode; note: string }) {
  const poster = useRatedPlayerPoster(player, showRatings);
  return poster.src ? <RatedPlayerPoster player={player} src={poster.src} onError={poster.onError} note={note} /> : <>{children}</>;
}
