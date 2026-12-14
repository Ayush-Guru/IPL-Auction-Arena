import { useEffect, useState } from 'react';
import type { Player } from '../types';
import { PlayerSketch } from './PlayerSketch';
import { cachedFace, faceUrl } from '../lib/faces';

/**
 * The real photo of the player when Wikipedia has one, and the ink caricature
 * underneath until the photo loads. Same size and shape on every screen.
 */
export function PlayerFace({ player, size = 122 }: { player: Player; size?: number }) {
  const [src, setSrc] = useState<string | null>(() => cachedFace(player.name));
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    setSrc(cachedFace(player.name));
    setFailed(false);
    faceUrl(player.name).then((url) => {
      if (live && url) setSrc(url);
    });
    return () => {
      live = false;
    };
  }, [player.name]);

  return (
    <span className="face" style={{ width: size, height: size }}>
      <PlayerSketch player={player} size={size} />
      {src && !failed && (
        <img
          className="face-photo"
          src={src}
          alt={`${player.name} photo`}
          width={size}
          height={size}
          loading="lazy"
          onError={() => setFailed(true)}
        />
      )}
    </span>
  );
}
