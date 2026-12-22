/** Card-only illustrations; these are not documentary player photographs. */
type CardArtwork = { url: string; origin: 'user' | 'ai' };
const artwork: Record<string, CardArtwork> = {
  'virat-kohli': { url: '/images/player-art/virat-kohli.webp', origin: 'user' },
  'rohit-sharma': { url: '/images/player-art/rohit-sharma.webp', origin: 'ai' },
  'ms-dhoni': { url: '/images/player-art/ms-dhoni.webp', origin: 'ai' },
  'jasprit-bumrah': { url: '/images/player-art/jasprit-bumrah.webp', origin: 'ai' },
};

export function playerCardArt(id: string): CardArtwork | undefined {
  return artwork[id.replace(/-ipl$/, '')];
}
