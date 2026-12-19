import { round2 } from './format';

/** Local calculator only; the host remains responsible for accepting the bid. */
export function bidPreview(purse: number, max: number, amount: number) {
  if (![purse, max, amount].every(Number.isFinite) || amount <= 0 || amount > max || amount > purse || Math.abs(amount * 100 - Math.round(amount * 100)) > 1e-7) return null;
  return { amount: round2(amount), after: round2(purse - amount), reserve: round2(Math.max(0, purse - max)), usedPercent: purse > 0 ? Math.min(100, Math.max(0, amount / purse * 100)) : 0 };
}
