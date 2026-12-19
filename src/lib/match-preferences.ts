import type { MatchView } from '../types';
export interface MatchPreferences { rate: 1 | 2 | 4; lite: boolean; night: boolean; view: MatchView }
/** Device-local defaults; shared room playback remains host-authoritative. */
export function readMatchPreferences(): MatchPreferences {
  try {
    const rate = Number(localStorage.getItem('ipl-match-rate'));
    const view = localStorage.getItem('ipl-match-view');
    return { rate: rate === 2 || rate === 4 ? rate : 1, lite: localStorage.getItem('ipl-match-lite') === '1', night: localStorage.getItem('ipl-match-night') !== '0', view: view === 'cinema' || view === 'fast' ? view : 'watch' };
  } catch { return { rate: 1, lite: false, night: true, view: 'watch' }; }
}
