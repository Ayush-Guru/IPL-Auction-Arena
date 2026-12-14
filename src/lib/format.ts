export function cr(n: number): string {
  const v = Math.round(n * 100) / 100;
  return `${Number.isInteger(v) ? v : v.toFixed(2).replace(/0+$/, '').replace(/\.$/, '')} cr`;
}

export function initials(name: string): string {
  const parts = name.replace(/[^A-Za-z .'-]/g, '').split(/[\s.]+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function oversText(balls: number): string {
  const o = Math.floor(balls / 6);
  const b = balls % 6;
  return b === 0 ? `${o}` : `${o}.${b}`;
}

export function slug(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
