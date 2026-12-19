/** Keep every franchise available, but pin the human's team at the front. */
export function pinTeam(order: number[], team: number): number[] {
  if (!order.includes(team)) return order;
  return [team, ...order.filter((id) => id !== team)];
}

/** Replace one participating franchise with an unused franchise; never replace the host. */
export function replaceTeam(order: number[], activeCount: number, slot: number, team: number): number[] {
  const existing = order.indexOf(team);
  if (slot <= 0 || slot >= activeCount || slot >= order.length || existing < activeCount || existing < 0) return order;
  const next = [...order];
  [next[slot], next[existing]] = [next[existing], next[slot]];
  return next;
}

/** Move an active franchise out or fill the next empty slot, retaining all choices. */
export function toggleTeam(order: number[], activeCount: number, limit: number, team: number): { order: number[]; activeCount: number } | null {
  const index = order.indexOf(team);
  if (index <= 0 || activeCount < 1 || activeCount > limit || limit > order.length) return null;
  if (index < activeCount) return { order: [...order.slice(0, index), ...order.slice(index + 1), team], activeCount: activeCount - 1 };
  if (activeCount >= limit) return null;
  const next = [...order];
  next.splice(index, 1);
  next.splice(activeCount, 0, team);
  return { order: next, activeCount: activeCount + 1 };
}
