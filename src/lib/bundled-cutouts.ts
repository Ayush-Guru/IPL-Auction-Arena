/** Individually sourced photographs; URLs and license terms travel with exports. */
export interface BundledCutout {
  name: string;
  url: string;
  author: string;
  source: string;
  origin?: string;
  license: string;
  licenseLabel: string;
}

export const bundledCutouts: Record<string, BundledCutout> = {
  'virat-kohli': {
    name: 'Virat Kohli', url: '/images/player-cutouts/virat-kohli.webp', author: 'NAPARAZZI',
    source: 'https://commons.wikimedia.org/wiki/File:Virat_Kohli_January_2015_(cropped).jpg',
    license: 'https://creativecommons.org/licenses/by-sa/2.0/', licenseLabel: 'CC BY-SA 2.0',
  },
  'rohit-sharma': {
    name: 'Rohit Sharma', url: '/images/player-cutouts/rohit-sharma.webp', author: 'Bollywood Hungama',
    source: 'https://commons.wikimedia.org/wiki/File:Rohit_Sharma_November_2016_(cropped).jpg',
    origin: 'http://www.bollywoodhungama.com/news/parties-and-events/rohit-sharma-unveils-new-collection-adidas/rohit-sharma-unveils-new-collection-by-adidas-2/',
    license: 'https://creativecommons.org/licenses/by/3.0/', licenseLabel: 'CC BY 3.0',
  },
  'ms-dhoni': {
    name: 'MS Dhoni', url: '/images/player-cutouts/ms-dhoni.webp', author: 'Bollywood Hungama',
    source: 'https://commons.wikimedia.org/wiki/File:MS_Dhoni_in_2011.jpg',
    origin: 'https://www.bollywoodhungama.com/news/parties-and-events/ms-dhoni-and-other-cricketers-at-harsha-bhogles-book-launch/ms-dhoni-and-other-cricketers-at-harsha-bhogles-book-launch-5/',
    license: 'https://creativecommons.org/licenses/by/3.0/', licenseLabel: 'CC BY 3.0',
  },
  'jasprit-bumrah': {
    name: 'Jasprit Bumrah', url: '/images/player-cutouts/jasprit-bumrah.webp', author: 'CRICKETNEXT',
    source: 'https://commons.wikimedia.org/wiki/File:Jasprit_Bumrah_(1).jpg',
    origin: 'https://www.youtube.com/watch?v=gyztWHJ3WkE',
    license: 'https://creativecommons.org/licenses/by/3.0/', licenseLabel: 'CC BY 3.0',
  },
  'hardik-pandya': {
    name: 'Hardik Pandya', url: '/images/player-cutouts/hardik-pandya.webp', author: 'Bollywood Hungama',
    source: 'https://commons.wikimedia.org/wiki/File:Hardik_Pandya_(cropped).jpg',
    origin: 'http://www.bollywoodhungama.com/more/photos/view/stills/parties-and-events/id/15765155',
    license: 'https://creativecommons.org/licenses/by/3.0/', licenseLabel: 'CC BY 3.0',
  },
  'suryakumar-yadav': {
    name: 'Suryakumar Yadav', url: '/images/player-cutouts/suryakumar-yadav.webp', author: 'Kolkata Knight Riders - Official',
    source: 'https://commons.wikimedia.org/wiki/File:Suryakumar_Yadav_(1).jpg',
    origin: 'https://www.youtube.com/watch?v=n0OKDCd27cE',
    license: 'https://creativecommons.org/licenses/by/3.0/', licenseLabel: 'CC BY 3.0',
  },
};
export function bundledCutout(id: string) { return bundledCutouts[id.replace(/-ipl$/, '')]; }
