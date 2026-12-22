import { TEAM_PRESETS } from './teams';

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
    return { name: team.name, code, crest: `/images/team-logos/${code}.webp`, homeKit: `/images/team-kits/${code}.webp`, awayKitOptional: `/assets/team-kits/${code}-away.webp`, retroKitOptional: `/assets/team-kits/${code}-retro.webp`, fallbackKit: `/images/team-kits/${code}.webp` };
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
