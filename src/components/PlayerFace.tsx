import { useEffect, useRef, useState } from 'react';
import type { Player } from '../types';
import { PlayerSketch } from './PlayerSketch';
import { cachedFace, faceUrl } from '../lib/faces';
import { cartoonPortrait } from '../lib/cartoon';
import { getPlayerCutout, onPlayerCutoutChange } from '../lib/player-cutouts';

/** A softly cartoon-styled real portrait when available; otherwise the original photo or an illustrated fallback. */
export function PlayerFace({ player, size = 122 }: { player: Player; size?: number }) {
  const [src, setSrc] = useState<string | null>(() => cachedFace(player.name));
  const [cartoon, setCartoon] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [cutout, setCutout] = useState<string | null>(null);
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

  useEffect(() => {
    let live = true, currentUrl: string | null = null, revision = 0;
    const refresh = () => {
      const current = ++revision;
      void getPlayerCutout(player.id).then(blob => {
        if (!live || current !== revision) return;
        const next = blob ? URL.createObjectURL(blob) : null;
        setCutout(next);
        if (currentUrl) URL.revokeObjectURL(currentUrl);
        currentUrl = next;
      });
    };
    refresh();
    const unsubscribe = onPlayerCutoutChange(player.id, refresh);
    return () => { live = false; unsubscribe(); if (currentUrl) URL.revokeObjectURL(currentUrl); };
  }, [player.id]);

  const photoLoaded = () => {
    if (size < 80 || !src || cartoon) return;
    const name = player.name, original = src;
    void cartoonPortrait(original).then((result) => {
      if (result && current.current.name === name && current.current.src === original && current.current.size >= 80) setCartoon(result);
    });
  };

  return (
    <span className="face" style={{ width: size, height: size }}>
      {!cutout && <PlayerSketch player={player} size={size} />}
      {!cutout && src && !failed && <img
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
      {cutout && <img className="face-photo face-cutout" src={cutout} alt={`${player.name} user-provided cutout`} data-portrait-style="cutout" width={size} height={size} />}
    </span>
  );
}
