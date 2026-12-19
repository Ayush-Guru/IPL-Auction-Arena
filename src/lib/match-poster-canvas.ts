import type { MatchPosterData } from './match-poster';

export function drawMatchPoster(data: MatchPosterData): HTMLCanvasElement {
  const canvas = document.createElement('canvas'); canvas.width = 1080; canvas.height = 1350;
  const ctx = canvas.getContext('2d'); if (!ctx) throw new Error('Canvas unavailable');
  const bg = ctx.createLinearGradient(0,0,1080,1350); bg.addColorStop(0,'#14283b'); bg.addColorStop(1,'#07131d'); ctx.fillStyle=bg; ctx.fillRect(0,0,1080,1350);
  ctx.textAlign='center'; ctx.fillStyle='#f5c542'; ctx.font='700 28px sans-serif'; ctx.fillText('IPL AUCTION ARENA  ·  MATCH RESULT',540,105,950);
  ctx.fillStyle='#fff9e9'; ctx.font='800 55px sans-serif'; ctx.fillText(data.title,540,205,940);
  ctx.fillStyle='#bacad1'; ctx.font='500 26px sans-serif'; ctx.fillText(data.venue || 'Neutral ground',540,255,900);
  data.teams.forEach((team,i)=>{ const y=340+i*260; ctx.fillStyle='#ffffff12'; ctx.fillRect(90,y,900,210); ctx.fillStyle=team.color; ctx.fillRect(90,y,12,210); ctx.fillStyle='#fff'; ctx.font='700 37px sans-serif'; ctx.fillText(team.name,540,y+62,810); ctx.fillStyle='#f5c542'; ctx.font='800 73px sans-serif'; ctx.fillText(team.score,540,y+142,600); ctx.fillStyle='#c9d1d4'; ctx.font='500 24px sans-serif'; ctx.fillText(team.overs,540,y+184); });
  ctx.fillStyle='#f5c542'; ctx.font='700 25px sans-serif'; ctx.fillText('FULL TIME',540,945); ctx.fillStyle='#fff'; ctx.font='700 43px sans-serif'; ctx.fillText(data.result,540,1010,900);
  ctx.fillStyle='#bed0d3'; ctx.font='600 25px sans-serif'; ctx.fillText('PLAYER OF THE MATCH',540,1115); ctx.fillStyle='#f5c542'; ctx.font='700 42px sans-serif'; ctx.fillText(data.potm,540,1170,900);
  ctx.fillStyle='#91a9ab'; ctx.font='500 22px sans-serif'; ctx.fillText('Built from the auction to the final',540,1285);
  return canvas;
}
export async function shareMatchPoster(data: MatchPosterData): Promise<'shared' | 'saved' | 'failed'> {
  try {
    const blob = await new Promise<Blob | null>(resolve => drawMatchPoster(data).toBlob(resolve, 'image/png')); if (!blob) return 'failed';
    const file = new File([blob], 'ipl-match-result.png', { type:'image/png' });
    if (navigator.canShare?.({ files:[file] }) && navigator.share) { try { await navigator.share({ files:[file], title:data.title }); return 'shared'; } catch { /* offer download */ } }
    const url=URL.createObjectURL(blob), a=document.createElement('a'); a.href=url; a.download='ipl-match-result.png'; document.body.appendChild(a); a.click(); a.remove(); window.setTimeout(()=>URL.revokeObjectURL(url),4000); return 'saved';
  } catch { return 'failed'; }
}
