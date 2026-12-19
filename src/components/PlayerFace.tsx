import { useEffect, useRef, useState } from 'react';
import type { Player } from '../types';
import { PlayerSketch } from './PlayerSketch';
import { cachedFace, faceUrl } from '../lib/faces';
import { cartoonPortrait } from '../lib/cartoon';

/** A softly cartoon-styled real portrait when available; otherwise the original photo or an illustrated fallback. */
export function PlayerFace({ player, size = 122 }: { player: Player; size?: number }) {
  const [src, setSrc] = useState<string | null>(() => cachedFace(player.name));
  const [cartoon, setCartoon] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const current = useRef({ name: player.name, src, size });
  current.current = { name: player.name, src, size };

  useEffect(() => {
    let live = true;
    setSrc(cachedFace(player.name));
    setCartoon(null);
    setFailed(false);
    faceUrl(player.name).then((url) => {
      if (live && url) setSrc(url);
    });
    return () => { live = false; };
  }, [player.name]);

  const photoLoaded = () => {
    if (size < 80 || !src || cartoon) return;
    const name = player.name, original = src;
    void cartoonPortrait(original).then((result) => {
      if (result && current.current.name === name && current.current.src === original && current.current.size >= 80) setCartoon(result);
    });
  };

  return (
    <span className="face" style={{ width: size, height: size }}>
      <PlayerSketch player={player} size={size} />
      {src && !failed && <img
        className="face-photo"
        src={cartoon ?? src}
        alt={`${player.name} ${cartoon ? 'cartoon-styled portrait' : 'photo'}`}
        data-portrait-style={cartoon ? 'cartoon' : 'photo'}
        width={size}
        height={size}
        loading="lazy"
        onLoad={photoLoaded}
        onError={() => { if (cartoon) setCartoon(null); else setFailed(true); }}
      />}
    </span>
  );
}
