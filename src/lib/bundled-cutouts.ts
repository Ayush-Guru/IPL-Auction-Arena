/** Bundled photos have been individually sourced and credited. */
const cutouts: Record<string, { url: string; author: string; source: string; license: string }> = {
  'virat-kohli': {
    url: '/images/player-cutouts/virat-kohli.webp',
    author: 'NAPARAZZI',
    source: 'https://commons.wikimedia.org/wiki/File:Virat_Kohli_January_2015_(cropped).jpg',
    license: 'https://creativecommons.org/licenses/by-sa/2.0/',
  },
};
export function bundledCutout(id: string) { return cutouts[id.replace(/-ipl$/, '')]; }
