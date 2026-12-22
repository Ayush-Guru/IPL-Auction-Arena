import { TEAM_PRESETS } from './teams';

export const TEAM_ASSET_CODES = ['mi', 'csk', 'rcb', 'kkr', 'dc', 'rr', 'sh', 'pk', 'gt', 'lsg'] as const;

/** Generated PNG export map used by franchise crests in setup and the room UI. */
export const TEAM_ASSETS: Readonly<Record<string, string>> = Object.fromEntries(
  TEAM_PRESETS.map((team, index) => [team.name, `/assets/teams/${TEAM_ASSET_CODES[index]}-clear.png`]),
);

/** Centralized public asset map for the setup, auction arena and optional future artwork. */
export const ARENA_ASSETS = {
  stadium: {
    desktop: '/images/arena-stadium-night.jpg',
    mobile: '/bg-mobile.jpg',
    entrance: '/images/arena-entrance.jpg',
    auctionFloor: '/images/auction-floor.jpg',
    gameNight: '/images/arena-game-night.jpg',
  },
  teams: TEAM_PRESETS.map((team, index) => {
    const code = ['MI', 'CSK', 'RCB', 'KKR', 'DC', 'RR', 'SRH', 'PK', 'GT', 'LSG'][index];
    return { name: team.name, code: TEAM_ASSET_CODES[index].toUpperCase(), crest: TEAM_ASSETS[team.name], homeKit: `/images/team-kits/${code}.webp`, awayKitOptional: `/assets/team-kits/${TEAM_ASSET_CODES[index]}-away.webp`, retroKitOptional: `/assets/team-kits/${TEAM_ASSET_CODES[index]}-retro.webp`, fallbackKit: `/images/team-kits/${code}.webp` };
  }),
  abilityArtwork: {
    spin: null,
    pace: null,
    batting: null,
    fielding: null,
  },
  fanCallouts: [
    { team: 'MI', text: 'Duniya Hila Denge Hum!' },
    { team: 'CSK', text: 'Whistle Podu!' },
    { team: 'RCB', text: 'Ee Sala Cup Namde!' },
    { team: 'KKR', text: 'Korbo, Lorbo, Jeetbo!' },
    { team: 'DC', text: 'Roar Macha!' },
    { team: 'RR', text: 'Halla Bol!' },
    { team: 'SRH', text: 'Orange Army, Ready!' },
    { team: 'PK', text: 'Sadda Punjab!' },
    { team: 'GT', text: 'Aava De!' },
    { team: 'LSG', text: 'Ab Apni Baari Hai!' },
  ],
} as const;
