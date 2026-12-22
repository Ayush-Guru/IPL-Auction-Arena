import { useEffect, useRef, useState } from 'react';
import type { Player } from '../types';
import { PlayerSketch } from './PlayerSketch';
import { cachedFace, faceUrl } from '../lib/faces';
import { cartoonPortrait } from '../lib/cartoon';
import { getPlayerCutout, onPlayerCutoutChange } from '../lib/player-cutouts';
import { bundledCutout } from '../lib/bundled-cutouts';
import { playerCardArt } from '../lib/player-card-art';

/** Uploaded player-card artwork is the default across every game mode; local cutouts always take precedence. */
export function PlayerFace({ player, size = 122, cardArtwork = true }: { player: Player; size?: number; cardArtwork?: boolean }) {
  const [src, setSrc] = useState<string | null>(() => cachedFace(player.name));
  const [cartoon, setCartoon] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [artFailed, setArtFailed] = useState(false);
  const [cutout, setCutout] = useState<{ url: string; local: boolean } | null>(null);
  const current = useRef({ name: player.name, src, size });
  current.current = { name: player.name, src, size };

  useEffect(() => { setArtFailed(false); }, [player.id]);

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
        const bundled = bundledCutout(player.id);
        setCutout(next ? { url: next, local: true } : bundled ? { url: bundled.url, local: false } : null);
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

  const art = cardArtwork ? playerCardArt(player.id) : undefined;
  const showArt = Boolean(art && !artFailed && !cutout?.local);

  return (
    <span className="face" style={{ width: size, height: size }}>
      {!showArt && !cutout && <PlayerSketch player={player} size={size} />}
      {!showArt && !cutout && src && !failed && <img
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
      {showArt && art && <><img className="face-art" src={art.url} alt={`${art.origin === 'ai' ? 'AI-generated' : 'User-provided'} illustration of ${player.name}`} data-portrait-style={art.origin === 'ai' ? 'ai-artwork' : 'user-artwork'} width={size} height={size} loading="lazy" onError={() => setArtFailed(true)} /><span className="face-art-badge" aria-hidden="true">{art.origin === 'ai' ? 'AI ART' : 'ART'}</span></>}
      {!showArt && cutout && <img className="face-photo face-cutout" src={cutout.url} alt={`${player.name} ${cutout.local ? 'user-provided' : 'licensed'} cutout`} data-portrait-style={cutout.local ? "cutout" : "bundled-cutout"} width={size} height={size} onError={() => setCutout(null)} />}
    </span>
  );
}
