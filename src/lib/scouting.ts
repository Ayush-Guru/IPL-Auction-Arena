/** The shortlist is private to this browser, never sent to the room. */
export const SHORTLIST_KEY = 'ipl-auction-shortlist-v1';

export function loadShortlist(): string[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(SHORTLIST_KEY) ?? '[]');
    return Array.isArray(parsed) ? [...new Set(parsed.filter((id): id is string => typeof id === 'string'))] : [];
  } catch {
    return [];
  }
}

export function saveShortlist(ids: string[]): void {
  try { localStorage.setItem(SHORTLIST_KEY, JSON.stringify(ids)); } catch { /* storage may be disabled */ }
}
