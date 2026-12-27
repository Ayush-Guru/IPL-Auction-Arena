import { createPortal } from 'react-dom';
import { stagePortalTarget } from '../lib/stage-portal';
import { useEffect, useState } from 'react';
import { getPlayerCutout, removePlayerCutout, savePlayerCutout } from '../lib/player-cutouts';
import { bundledCutout } from '../lib/bundled-cutouts';
import type { Player } from '../types';
import { cr } from '../lib/format';
import { PlayerFace } from './PlayerFace';
import { useModalFocus } from './useModalFocus';
import { kitColor } from './PlayerSketch';
import { iplCareer } from '../lib/ratings';
import { PlayerSkillBreakdown } from './PlayerSkillBreakdown';

/** Full player profile. Opens from a lot card so the small card stays tidy. */
export function PlayerSheet({ player, onClose, showRatings = true }: { player: Player; onClose: () => void; showRatings?: boolean }) {
  const career = iplCareer(player.name);
  const photo = bundledCutout(player.id);
  const dialog = useModalFocus(onClose);
  const [hasCutout, setHasCutout] = useState(false);
  const [photoStatus, setPhotoStatus] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { let live = true; void getPlayerCutout(player.id).then(blob => { if (live) setHasCutout(Boolean(blob)); }); return () => { live = false; }; }, [player.id]);

  return createPortal(
    <div ref={dialog} tabIndex={-1} className="sheet-backdrop" role="dialog" aria-modal="true" aria-label={`${player.name} profile`} onClick={onClose}>
      <div className="player-sheet" onClick={(e) => e.stopPropagation()}>
        <button className="sheet-close" onClick={onClose} aria-label="Close profile">
          ×
        </button>
        <div className="ps-head" style={{ ['--kit' as string]: kitColor(player.country) }}>
          <PlayerFace player={player} size={132} />
          <div>
            <span className="pc-role">{player.role}</span>
            <h3>{player.name}</h3>
            <div className="tiny muted">
              {player.country} · {player.battingHand}-hand bat
            </div>
            <div className="tiny muted">{player.bowlingStyle}</div>
            <div className="ps-price">
              Base price <b>{cr(player.basePrice)}</b>
            </div>
          </div>
        </div>

        {showRatings ? <>
          <PlayerSkillBreakdown player={player} className="ps-stats" />
          <p className="skill-explanation">Sub-skills are derived game proxies, not measured abilities. Fielding sub-skills reuse the same baseline; pace and spin reflect bowling style, not speed or turn.</p>
          <div className="rating-evidence">
            <div><span>IPL GAME RATING</span><strong>{player.t20}</strong></div>
            <p>{career ? `IPL career: ${career.runs} runs off ${career.batBalls} balls · ${career.wickets} wickets in ${Math.floor(career.bowlBalls / 6)}.${career.bowlBalls % 6} overs (2008–2026).` : 'No confidently matched IPL record available.'}</p>
            <p>IPL ratings are fantasy game estimates based on career data and editorial judgment, not official rankings.</p>
          </div>
        </> : <p className="tiny muted">Blind mode is on. Player ratings are hidden until the auction ends.</p>}

        <details className="cutout-settings"><summary>Use my player cutout</summary>
          <p>Choose a transparent PNG or WebP (max 4 MB, 2048 × 2048). Only use photos you have the rights to use. Saved on this device, not shared with the room.</p>
          <label className="cutout-upload">Choose cutout<input type="file" accept="image/png,image/webp" disabled={busy} aria-label="Choose player cutout" onChange={event => {
            const file = event.currentTarget.files?.[0]; event.currentTarget.value = '';
            if (!file) return;
            setBusy(true); setPhotoStatus('Saving…');
            void savePlayerCutout(player.id, file).then(() => { setHasCutout(true); setPhotoStatus('Cutout saved on this device.'); }).catch(error => setPhotoStatus(error instanceof Error ? error.message : 'Could not save cutout.')).finally(() => setBusy(false));
          }} /></label>
          {hasCutout && <button type="button" disabled={busy} onClick={() => { setBusy(true); void removePlayerCutout(player.id).then(() => { setHasCutout(false); setPhotoStatus('Cutout removed.'); }).catch(() => setPhotoStatus('Could not remove cutout.')).finally(() => setBusy(false)); }}>Remove cutout</button>}
          <p role="status">{photoStatus}</p>
        </details>
        {photo && <p className="tiny muted">Bundled photo: <a href={photo.source} target="_blank" rel="noreferrer">{photo.author}</a>, cropped and background removed · <a href={photo.license} target="_blank" rel="noreferrer">{photo.licenseLabel}</a>{photo.origin && <> · <a href={photo.origin} target="_blank" rel="noreferrer">original source</a></>}.</p>}
        <p className="tiny muted ps-note">
          Without your cutout, a bundled photo, Wikipedia photo or illustrated fallback is shown. Wikipedia photos may be cartoon-styled in your browser.
        </p>
      </div>
    </div>,
    document.body,
  );
}
