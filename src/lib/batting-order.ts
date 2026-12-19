/** Move one position in a batting order without mutating the original array. */
export function moveOrderItem(order: string[], from: number, to: number): string[] {
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < 0 || from >= order.length || to >= order.length || from === to) return order;
  const next = [...order];
  const [player] = next.splice(from, 1);
  next.splice(to, 0, player);
  return next;
}
