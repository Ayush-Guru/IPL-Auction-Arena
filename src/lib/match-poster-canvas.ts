import type { MatchPosterData } from './match-poster';
import { getPlayerCutout } from './player-cutouts';
import { bundledCutout, type BundledCutout } from './bundled-cutouts';

const safeColor = (value: string | undefined, fallback: string) => value && /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(value) ? value : fallback;

export function drawMatchPoster(data: MatchPosterData, cutout?: HTMLImageElement, credit?: BundledCutout): HTMLCanvasElement {
  const canvas = document.createElement('canvas'); canvas.width = 1080; canvas.height = 1350;
  const ctx = canvas.getContext('2d'); if (!ctx) throw new Error('Canvas unavailable');
  const bg = ctx.createLinearGradient(0,0,1080,1350); bg.addColorStop(0,'#14283b'); bg.addColorStop(1,'#07131d'); ctx.fillStyle=bg; ctx.fillRect(0,0,1080,1350);
  // Team colours remain decorative: no external photo is required to export offline.
  ctx.save(); ctx.globalAlpha=.22;
  const glow=ctx.createLinearGradient(0,0,1080,850); glow.addColorStop(0,safeColor(data.teams[0]?.color, '#d3ae54')); glow.addColorStop(1,safeColor(data.teams[1]?.color, '#174d4e'));
  ctx.fillStyle=glow; ctx.beginPath(); ctx.moveTo(0,0); ctx.lineTo(1080,0); ctx.lineTo(1080,580); ctx.lineTo(0,900); ctx.closePath(); ctx.fill(); ctx.restore();
  ctx.textAlign='center'; ctx.fillStyle='#f5c542'; ctx.font='700 28px sans-serif'; ctx.fillText('IPL AUCTION ARENA  ·  MATCH RESULT',540,105,950);
  ctx.fillStyle='#fff9e9'; ctx.font='800 55px sans-serif'; ctx.fillText(data.title,540,205,940);
  ctx.fillStyle='#bacad1'; ctx.font='500 26px sans-serif'; ctx.fillText(data.venue || 'Neutral ground',540,255,900);
  data.teams.forEach((team,i)=>{ const y=340+i*260; const stripe=ctx.createLinearGradient(90,y,990,y+210); stripe.addColorStop(0,safeColor(team.color, '#d3ae54')); stripe.addColorStop(1,'#102138'); ctx.globalAlpha=.4; ctx.fillStyle=stripe; ctx.fillRect(90,y,900,210); ctx.globalAlpha=1; ctx.fillStyle=team.color; ctx.fillRect(90,y,12,210); ctx.fillStyle='#fff'; ctx.font='700 37px sans-serif'; ctx.fillText(team.name,540,y+62,810); ctx.fillStyle='#f5c542'; ctx.font='800 73px sans-serif'; ctx.fillText(team.score,540,y+142,600); ctx.fillStyle='#c9d1d4'; ctx.font='500 24px sans-serif'; ctx.fillText(team.overs,540,y+184); });
  ctx.fillStyle='#f5c542'; ctx.font='700 25px sans-serif'; ctx.fillText('FULL TIME',540,945); ctx.fillStyle='#fff'; ctx.font='700 43px sans-serif'; ctx.fillText(data.result,540,1010,900);
  // A locally imported or bundled cutout, with an offline illustrated fallback.
  if (cutout) {
    ctx.save();
    const scale = Math.min(180 / cutout.naturalWidth, 200 / cutout.naturalHeight);
    const width = cutout.naturalWidth * scale, height = cutout.naturalHeight * scale;
    ctx.drawImage(cutout, 200 - width / 2, 1205 - height, width, height);
    ctx.restore();
  } else {
  ctx.save(); ctx.globalAlpha=.48; ctx.translate(120,1015);
  ctx.fillStyle=safeColor(data.teams[0]?.color, '#d3ae54');
  ctx.beginPath(); ctx.arc(78,38,30,0,Math.PI*2); ctx.fill();
  ctx.beginPath(); ctx.moveTo(28,180); ctx.quadraticCurveTo(22,96,51,85); ctx.lineTo(105,85); ctx.quadraticCurveTo(136,96,128,180); ctx.closePath(); ctx.fill();
  ctx.fillStyle='#fff'; ctx.globalAlpha=.23; ctx.fillRect(62,94,32,6); ctx.restore();
  }
  ctx.fillStyle='#bed0d3'; ctx.font='600 25px sans-serif'; ctx.fillText('PLAYER OF THE MATCH',540,1115); ctx.fillStyle='#f5c542'; ctx.font='700 42px sans-serif'; ctx.fillText(data.potm,540,1170,900);
  ctx.fillStyle='#c5d5d5';
  if (credit) {
    // Keep creator, change notice, license and both source links in the exported
    // image itself, not just in the app. Wrap long source URLs without dropping text.
    ctx.font='500 15px sans-serif';
    const lines: string[] = [];
    const wrap = (text: string) => {
      let line = '';
      for (const character of text) {
        if (line && ctx.measureText(line + character).width > 1010) { lines.push(line); line = ''; }
        line += character;
      }
      if (line) lines.push(line);
    };
    wrap(`Photo: ${credit.author} · cropped, background removed · ${credit.licenseLabel}`);
    wrap(credit.source);
    if (credit.origin) wrap(credit.origin);
    wrap(credit.license);
    lines.forEach((line, index) => ctx.fillText(line, 540, 1250 + index * 19));
  } else {
    ctx.font='500 22px sans-serif'; ctx.fillText('Built from the auction to the final',540,1285);
  }
  return canvas;
}
export async function shareMatchPoster(data: MatchPosterData): Promise<'shared' | 'saved' | 'failed'> {
  try {
    // Load a user-local or same-origin bundled image; never taint the export canvas.
    const photo = data.potmId ? await getPlayerCutout(data.potmId) : null;
    const bundle = data.potmId ? bundledCutout(data.potmId) : undefined;
    let cutout: HTMLImageElement | undefined;
    const bundled = !photo && Boolean(bundle);
    if (photo || bundle) {
      const url = photo ? URL.createObjectURL(photo) : bundle!.url;
      try {
        const image = new Image();
        await new Promise<void>((resolve, reject) => { image.onload = () => resolve(); image.onerror = () => reject(new Error('Cutout unavailable')); image.src = url; });
        cutout = image;
      } catch { /* Keep the offline illustrated fallback. */ }
      finally { if (photo) URL.revokeObjectURL(url); }
    }
    const blob = await new Promise<Blob | null>(resolve => drawMatchPoster(data, cutout, bundled && cutout ? bundle : undefined).toBlob(resolve, 'image/png')); if (!blob) return 'failed';
    const file = new File([blob], 'ipl-match-result.png', { type:'image/png' });
    if (navigator.canShare?.({ files:[file] }) && navigator.share) { try { await navigator.share({ files:[file], title:data.title }); return 'shared'; } catch { /* offer download */ } }
    const url=URL.createObjectURL(blob), a=document.createElement('a'); a.href=url; a.download='ipl-match-result.png'; document.body.appendChild(a); a.click(); a.remove(); window.setTimeout(()=>URL.revokeObjectURL(url),4000); return 'saved';
  } catch { return 'failed'; }
}
