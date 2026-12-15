export interface PosterData {
  champion: string;
  owner: string;
  color: string;
  seed: string;
  scoreline: string;
  xi: { name: string; role: string }[];
  impact: string | null;
  table: { name: string; points: number }[];
  awards: { label: string; name: string; value: string }[];
}

const W = 1080;
const H = 1350;

function fitFont(ctx: CanvasRenderingContext2D, text: string, max: number, start: number, weight = 800): number {
  let size = start;
  do {
    ctx.font = `${weight} ${size}px Georgia, 'Times New Roman', serif`;
    if (ctx.measureText(text).width <= max) return size;
    size -= 2;
  } while (size > 22);
  return size;
}

function spaced(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, gap: number) {
  let at = x;
  for (const ch of text) {
    ctx.fillText(ch, at, y);
    at += ctx.measureText(ch).width + gap;
  }
}

export function drawPoster(data: PosterData): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#0c193f');
  bg.addColorStop(0.55, '#091231');
  bg.addColorStop(1, '#060d24');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const glow = ctx.createRadialGradient(W / 2, 250, 20, W / 2, 250, 620);
  glow.addColorStop(0, data.color + '66');
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, 800);

  ctx.fillStyle = '#f2c14e';
  ctx.fillRect(0, 0, W, 10);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#f2c14e';
  ctx.font = '700 22px -apple-system, Helvetica, Arial, sans-serif';
  spaced(ctx, 'IPL AUCTION ARENA', W / 2 - 170, 84, 6);

  ctx.fillStyle = '#8fa0c6';
  ctx.font = '600 20px -apple-system, Helvetica, Arial, sans-serif';
  spaced(ctx, 'CHAMPIONS · SEASON 2026', W / 2 - 165, 122, 4);

  // crest
  ctx.beginPath();
  ctx.arc(W / 2, 232, 76, 0, Math.PI * 2);
  ctx.fillStyle = data.color;
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#f2c14e';
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 62px Georgia, serif';
  ctx.fillText(data.champion.trim().charAt(0).toUpperCase() || 'I', W / 2, 256);

  const size = fitFont(ctx, data.champion, 900, 84);
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 ${size}px Georgia, 'Times New Roman', serif`;
  ctx.fillText(data.champion, W / 2, 390, 940);

  if (data.owner) {
    ctx.fillStyle = '#93a2c6';
    ctx.font = '500 26px -apple-system, Helvetica, Arial, sans-serif';
    ctx.fillText(`Owner: ${data.owner}`, W / 2, 432);
  }

  ctx.fillStyle = '#e8cb84';
  ctx.font = '600 26px -apple-system, Helvetica, Arial, sans-serif';
  ctx.fillText(data.scoreline, W / 2, 482, 900);

  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(72, 516);
  ctx.lineTo(W - 72, 516);
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#f2c14e';
  ctx.font = '700 19px -apple-system, Helvetica, Arial, sans-serif';
  spaced(ctx, 'PLAYING XI', 72, 560, 3);

  const colW = 450;
  data.xi.forEach((p, i) => {
    const col = i < 6 ? 0 : 1;
    const row = i < 6 ? i : i - 6;
    const x = 72 + col * (colW + 24);
    const y = 606 + row * 46;
    ctx.fillStyle = '#ffffff';
    ctx.font = '600 27px -apple-system, Helvetica, Arial, sans-serif';
    ctx.fillText(p.name, x, y, colW - 110);
    ctx.fillStyle = '#7f8fb5';
    ctx.font = '500 19px -apple-system, Helvetica, Arial, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(p.role, x + colW, y);
    ctx.textAlign = 'left';
  });

  let y = 606 + 6 * 46 + 12;
  if (data.impact) {
    ctx.fillStyle = '#7ce0a3';
    ctx.font = '700 20px -apple-system, Helvetica, Arial, sans-serif';
    ctx.fillText('IMPACT', 72, y);
    ctx.fillStyle = '#dfe6f7';
    ctx.font = '600 24px -apple-system, Helvetica, Arial, sans-serif';
    ctx.fillText(data.impact, 160, y);
    y += 26;
  }

  y += 26;
  ctx.fillStyle = '#f2c14e';
  ctx.font = '700 19px -apple-system, Helvetica, Arial, sans-serif';
  spaced(ctx, 'TOP FOUR', 72, y, 3);
  y += 34;

  data.table.slice(0, 4).forEach((row, i) => {
    ctx.fillStyle = i === 0 ? '#f2c14e' : '#cfd8ee';
    ctx.font = '600 25px -apple-system, Helvetica, Arial, sans-serif';
    ctx.fillText(`${i + 1}`, 76, y);
    ctx.fillStyle = '#ffffff';
    ctx.font = '600 25px -apple-system, Helvetica, Arial, sans-serif';
    ctx.fillText(row.name, 112, y, 700);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#93a2c6';
    ctx.fillText(`${row.points} pts`, W - 76, y);
    ctx.textAlign = 'left';
    y += 38;
  });

  y += 14;
  ctx.fillStyle = '#f2c14e';
  ctx.font = '700 19px -apple-system, Helvetica, Arial, sans-serif';
  spaced(ctx, 'SEASON AWARDS', 72, y, 3);
  y += 34;

  data.awards.forEach((a) => {
    ctx.fillStyle = '#8fa0c6';
    ctx.font = '600 20px -apple-system, Helvetica, Arial, sans-serif';
    ctx.fillText(a.label, 76, y);
    ctx.fillStyle = '#ffffff';
    ctx.font = '600 24px -apple-system, Helvetica, Arial, sans-serif';
    ctx.fillText(a.name, 400, y, 460);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#e8cb84';
    ctx.fillText(a.value, W - 76, y);
    ctx.textAlign = 'left';
    y += 40;
  });

  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fillRect(0, H - 78, W, 1);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#6f7fa5';
  ctx.font = '500 20px -apple-system, Helvetica, Arial, sans-serif';
  ctx.fillText(`Season seed ${data.seed} · built from the auction to the final`, W / 2, H - 36);

  return canvas;
}

export interface SquadPosterData {
  team: string;
  owner: string;
  city: string;
  color: string;
  seed: string;
  /** The whole squad, XI plus impact plus bench. */
  size: number;
  spent: number;
  purse: number;
  draft?: boolean;
  overseas: number;
  xi: { name: string; role: string; country: string }[];
  impact: string | null;
  squad: { name: string; role: string }[];
}

/** A share card for the squad that came out of the auction, with the impact pick. */
export function drawSquadPoster(data: SquadPosterData): HTMLCanvasElement {
  // A squad card holds less than a champions card, so it is shorter.
  const SH = 1150;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = SH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#0c193f');
  bg.addColorStop(1, '#060d24');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, SH);

  const glow = ctx.createRadialGradient(W / 2, 210, 20, W / 2, 210, 560);
  glow.addColorStop(0, data.color + '66');
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, 720);
  ctx.fillStyle = data.color;
  ctx.fillRect(0, 0, W, 12);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#f2c14e';
  ctx.font = '700 22px -apple-system, Helvetica, Arial, sans-serif';
  spaced(ctx, 'IPL AUCTION ARENA', W / 2 - 170, 84, 6);
  ctx.fillStyle = '#8fa0c6';
  ctx.font = '600 20px -apple-system, Helvetica, Arial, sans-serif';
  spaced(ctx, 'SQUAD CARD · SEASON 2026', W / 2 - 178, 122, 4);

  ctx.beginPath();
  ctx.arc(W / 2, 218, 66, 0, Math.PI * 2);
  ctx.fillStyle = data.color;
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#f2c14e';
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 54px Georgia, serif';
  ctx.fillText(data.team.trim().charAt(0).toUpperCase() || 'I', W / 2, 238);

  const size = fitFont(ctx, data.team, 900, 74);
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 ${size}px Georgia, 'Times New Roman', serif`;
  ctx.fillText(data.team, W / 2, 352, 940);

  if (data.owner) {
    ctx.fillStyle = '#93a2c6';
    ctx.font = '500 24px -apple-system, Helvetica, Arial, sans-serif';
    ctx.fillText(`Owner: ${data.owner}`, W / 2, 390);
  }

  ctx.fillStyle = '#e8cb84';
  ctx.font = '600 23px -apple-system, Helvetica, Arial, sans-serif';
  ctx.fillText(
    `${data.city} · ${data.size} players · ${data.overseas} overseas${data.draft ? ' · Draft squad' : ` · ${data.purse.toFixed(1)} cr left`}`,
    W / 2,
    430,
    900,
  );

  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(72, 466);
  ctx.lineTo(W - 72, 466);
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#f2c14e';
  ctx.font = '700 19px -apple-system, Helvetica, Arial, sans-serif';
  spaced(ctx, 'PLAYING XI', 72, 510, 3);

  const colW = 430;
  data.xi.forEach((p, i) => {
    const col = i < 6 ? 0 : 1;
    const row = i < 6 ? i : i - 6;
    const x = 72 + col * (colW + 120);
    const y = 556 + row * 44;
    ctx.fillStyle = '#ffffff';
    ctx.font = '600 25px -apple-system, Helvetica, Arial, sans-serif';
    ctx.fillText(p.name, x, y, colW - 120);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#7f8fb5';
    ctx.font = '500 17px -apple-system, Helvetica, Arial, sans-serif';
    ctx.fillText(p.role, x + colW, y);
    ctx.textAlign = 'left';
  });

  let y = 556 + 6 * 44 + 14;
  if (data.impact) {
    ctx.fillStyle = '#7ce0a3';
    ctx.font = '700 19px -apple-system, Helvetica, Arial, sans-serif';
    ctx.fillText('IMPACT', 72, y);
    ctx.fillStyle = '#dfe6f7';
    ctx.font = '600 23px -apple-system, Helvetica, Arial, sans-serif';
    ctx.fillText(data.impact, 170, y);
    y += 30;
  }

  y += 24;
  if (data.squad.length > 0) {
    ctx.fillStyle = '#f2c14e';
    ctx.font = '700 19px -apple-system, Helvetica, Arial, sans-serif';
    spaced(ctx, 'BENCH', 72, y, 3);
    y += 34;
    data.squad.slice(0, 4).forEach((p) => {
      ctx.fillStyle = '#cfd8ee';
      ctx.font = '600 23px -apple-system, Helvetica, Arial, sans-serif';
      ctx.fillText(p.name, 76, y, 620);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#7f8fb5';
      ctx.font = '500 18px -apple-system, Helvetica, Arial, sans-serif';
      ctx.fillText(p.role, W - 76, y);
      ctx.textAlign = 'left';
      y += 36;
    });
  }

  if (data.spent > 0) {
    y += 20;
    ctx.fillStyle = '#f2c14e';
    ctx.font = '700 19px -apple-system, Helvetica, Arial, sans-serif';
    spaced(ctx, 'AUCTION', 72, y, 3);
    y += 34;
    ctx.fillStyle = '#cfd8ee';
    ctx.font = '600 23px -apple-system, Helvetica, Arial, sans-serif';
    ctx.fillText(`Spent ${data.spent.toFixed(1)} cr · ${data.purse.toFixed(1)} cr left`, 76, y);
  }

  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fillRect(0, SH - 78, W, 1);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#6f7fa5';
  ctx.font = '500 20px -apple-system, Helvetica, Arial, sans-serif';
  ctx.fillText(`Auction seed ${data.seed} · built from the auction to the final`, W / 2, SH - 36);

  return canvas;
}

export async function shareSquadPoster(data: SquadPosterData): Promise<'shared' | 'saved' | 'failed'> {
  try {
    const canvas = drawSquadPoster(data);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) return 'failed';
    const file = new File([blob], 'ipl-squad.png', { type: 'image/png' });
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    if (nav.canShare?.({ files: [file] }) && navigator.share) {
      try {
        await navigator.share({ files: [file], title: `${data.team} · IPL Auction Arena` });
        return 'shared';
      } catch {
        /* the share sheet was blocked or closed, so save the file instead */
      }
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${data.team.replace(/[^\w]+/g, '-').toLowerCase()}-squad.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    return 'saved';
  } catch {
    return 'failed';
  }
}

export async function sharePoster(data: PosterData): Promise<'shared' | 'saved' | 'failed'> {
  try {
    const canvas = drawPoster(data);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) return 'failed';
    const file = new File([blob], 'ipl-champions.png', { type: 'image/png' });
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    if (nav.canShare?.({ files: [file] }) && navigator.share) {
      try {
        await navigator.share({ files: [file], title: `${data.champion} · IPL Auction Arena` });
        return 'shared';
      } catch {
        /* the share sheet was blocked or closed, so save the file instead */
      }
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${data.champion.replace(/[^\w]+/g, '-').toLowerCase()}-champions.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    return 'saved';
  } catch {
    return 'failed';
  }
}
