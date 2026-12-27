import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { assignPresets, launchSeats, launchTally } from '../src/lib/launch-reveal.ts';

const teams = [
  { name: 'Chennai Super Kings', color: '#f2c230' },
  { name: 'Mumbai Indians', color: '#2a6df4' },
  { name: '', color: '#718096' },
  { name: '', color: '#718096' },
  { name: '', color: '#718096' },
  { name: '', color: '#718096' },
];
const lobbyTeams = [
  { name: 'Chennai Super Kings', color: '#f2c230', player: 'Ayush' },
  { name: 'Mumbai Indians', color: '#2a6df4', player: 'Rahul' },
  { name: 'Royal Challengers Bengaluru', color: '#e0343f', player: 'Neha' },
  { name: '', color: '#718096', player: null },
  { name: '', color: '#718096', player: null },
  { name: '', color: '#718096', player: null },
];

test('the reveal page names every seat and marks the bots', () => {
  const seats = launchSeats({ teams, lobbyTeams, hostSeat: 0, hostName: 'Ayush', fill: 'all', botSeat: () => true });
  assert.equal(seats.length, 6);
  assert.equal(seats[0].name, 'Ayush');
  assert.equal(seats[0].isHostSeat, true);
  assert.equal(seats[0].bot, false, 'the host seat is never a bot');
  assert.deepEqual(seats.map((seat) => seat.bot), [false, false, false, true, true, true]);
  assert.equal(seats[2].name, 'Neha', 'a joined manager keeps their name');
  assert.equal(seats[2].team, 'Royal Challengers Bengaluru', 'the franchise comes from the seat');
});

test('three of six joined leaves exactly three bot seats', () => {
  const seats = launchSeats({ teams, lobbyTeams, hostSeat: 0, hostName: 'Ayush', fill: 'all', botSeat: () => true });
  const tally = launchTally(seats);
  assert.equal(tally.joined, 3);
  assert.equal(tally.bots, 3);
  assert.equal(tally.open, 0);
  assert.equal(tally.capacity, 6);
  assert.equal(tally.note, '3 of 6 joined · remaining 3 seats will be filled by bots');
});

test('a partially filled room only bots the seats the host left to bots', () => {
  const seats = launchSeats({
    teams,
    lobbyTeams,
    hostSeat: 0,
    hostName: 'Ayush',
    fill: 'some',
    botSeat: (seat) => seat !== 5,
  });
  assert.deepEqual(seats.map((seat) => seat.bot), [false, false, false, true, true, false]);
  const tally = launchTally(seats);
  assert.equal(tally.bots, 2);
  assert.equal(tally.open, 1);
  assert.equal(tally.note, '3 of 6 joined · remaining 2 seats will be filled by bots');
});

test('a room with no bots says the open seats stay with the host', () => {
  const seats = launchSeats({ teams, lobbyTeams, hostSeat: 0, hostName: 'Ayush', fill: 'none', botSeat: () => false });
  const tally = launchTally(seats);
  assert.equal(tally.bots, 0);
  assert.equal(tally.open, 3);
  assert.match(tally.note, /3 open seats stay with you/);
});

test('a full room reads as ready', () => {
  const full = lobbyTeams.map((seat) => ({ ...seat, player: seat.player ?? 'Manager' }));
  const seats = launchSeats({ teams, lobbyTeams: full, hostSeat: 0, hostName: 'Ayush', fill: 'all', botSeat: () => true });
  assert.equal(launchTally(seats).note, 'All 6 managers ready');
  assert.equal(launchTally(seats).bots, 0);
});

test('Start opens the reveal page, which starts the auction by itself', () => {
  const app = readFileSync('src/App.tsx', 'utf8');
  assert.match(app, /const requestLaunch = \(\) => \{[\s\S]{0,900}setLaunchReveal\(true\);/, 'Start opens the reveal page');
  assert.match(app, /onClick=\{requestLaunch\}/, 'the CTA uses the reveal step');
  assert.match(app, /setLaunchFrozen\(launchSeatsRef\.current\);\s*void startHosted\(launchPresets\);/, 'the auction starts on its own and the stage stays put');
  assert.match(app, /setLaunchRevealed\(0\);\s*setLaunchCount\(5\);/, 'the reveal starts with a five second timer');
  assert.match(app, /if \(launchCount <= 0\) \{[\s\S]{0,220}void startHosted\(launchPresets\);/, 'zero on the reveal stage opens the auction');
  assert.ok(!/countdown=\{/.test(app), 'no timer number on the stage');
  assert.match(app, /setLaunchCount\(\(count\) => count - 1\)/, 'the five second handover still ticks');
  assert.ok(!/launch-reveal[\s\S]{0,400}onClick=\{startHosted\}/.test(app), 'the reveal page has no start button');
  assert.ok(!/note=\{/.test(app), 'the seat tally pill is gone from the reveal page');
  assert.ok(!/lobby-reveal-note/.test(readFileSync('src/components/TeamRevealStage.tsx', 'utf8')), 'no note pill under the cards');
  assert.match(app, /setLaunchFrozen\(launchSeatsRef\.current\)/, 'the stage freezes for the handover');
  assert.match(app, /launchFrozen \? undefined : \(\) => setLaunchReveal\(false\)/, 'no cancel once the auction is opening');
  assert.match(app, /if \(launchFrozen && state\)|if \(!launchFrozen\) return;\s*if \(state\)/, 'the overlay clears when the auction opens');
  assert.match(app, /onCancel=\{launchFrozen \? undefined : \(\) => setLaunchReveal\(false\)\}/, 'the host can still back out before the handover');
  assert.match(readFileSync('src/components/TeamRevealStage.tsx', 'utf8'), /className="launch-reveal-cancel"/, 'the cancel sits on the reveal stage');
  const css = readFileSync('src/styles/lobby-v3.css', 'utf8');
  assert.match(css, /\.lobby-team-reveal \.team-reveal-card:not\(\.flipped\)/, 'unrevealed cards stay hidden');
  assert.match(css, /\.lobby-team-reveal \.reveal-bot-tag/, 'bot cards are tagged');
  const head = css.indexOf('naam + YOU + crest ek hi corner cluster');
  assert.ok(head > -1, 'the corner cluster block exists');
  assert.match(css.slice(head, head + 1400), /reveal-card-badges[\s\S]{0,220}top: 6px;\s*right: 6px;/, 'crest and YOU sit top-right');
  assert.match(css.slice(head, head + 2200), /reveal-card-manager[\s\S]{0,400}text-transform: uppercase/, 'player names show in the corner');
  assert.ok(!/Auction starts in/.test(readFileSync('src/components/TeamRevealStage.tsx', 'utf8')), 'no start-in timer under the cards');
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)[\s\S]{0,120}lobby-reveal-countdown/, 'motion is respected');
});

test('after the timer the lobby shows the copied team reveal, buttons removed', () => {
  const app = readFileSync('src/App.tsx', 'utf8').replace(/\r\n/g, '\n');
  assert.match(app, /setLaunchRevealed\(\(count\) => count \+ 1\), 420/, 'seats reveal one at a time');
  assert.match(app, /<TeamRevealStage[\s\S]{0,260}revealed=\{launchRevealedIds\}/, 'the stadium reveal gets the reveal set');
  assert.match(app, /launchRevealed < total[\s\S]{0,420}void startHosted\(launchPresets\);/, 'it starts itself once the reveal and timer are done');
  const stage = readFileSync('src/components/TeamRevealStage.tsx', 'utf8');
  assert.match(stage, /className="team-reveal-screen lobby-team-reveal"/, 'same stage classes as setup');
  assert.match(stage, /className=\{`team-reveal-card/, 'same card markup');
  assert.match(stage, /you-tag/, 'the host seat keeps the YOU badge');
  assert.ok(!/reveal-start|START AUCTION|RESHUFFLE/.test(stage), 'no buttons on the reveal page');
  const css = readFileSync('src/styles/lobby-v3.css', 'utf8');
  assert.match(css, /\.launch-reveal-backdrop\.is-teams/, 'the reveal fills the screen');
  assert.match(css, /\.lobby-reveal-note/, 'the seat tally stays readable over the stadium');
});

test('empty seats get their franchise before the reveal, so bots are not blank', () => {
  const selected = [1, -1, -1, -1];
  const plan = assignPresets(selected, [0, 2, 3, 4, 5, 6, 7, 8, 9], () => 0.42);
  assert.equal(plan[0], 1, 'a picked franchise never moves');
  for (const preset of plan.slice(1)) assert.ok(preset >= 0, 'every empty seat gets a real franchise');
  const unique = new Set(plan.filter((preset) => preset >= 0));
  assert.equal(unique.size, plan.filter((preset) => preset >= 0).length, 'no franchise is handed out twice');

  const seats = launchSeats({
    teams: [{ name: 'Chennai Super Kings', color: '#f2c230' }, { name: '', color: '#718096' }, { name: '', color: '#718096' }],
    lobbyTeams: [
      { name: 'Chennai Super Kings', color: '#f2c230', player: 'Ayush' },
      { name: '', color: '#718096', player: null },
      { name: '', color: '#718096', player: null },
    ],
    hostSeat: 0,
    hostName: 'Ayush',
    fill: 'all',
    botSeat: () => true,
    planned: (seat) => (seat === 1 ? { name: 'Mumbai Indians', color: '#2a6df4' } : seat === 2 ? { name: 'Rajasthan Royals', color: '#e94b9a' } : undefined),
  });
  assert.equal(seats[1].team, 'Mumbai Indians', 'the bot card shows its franchise');
  assert.equal(seats[1].color, '#2a6df4');
  assert.equal(seats[1].bot, true);
  assert.equal(seats[2].team, 'Rajasthan Royals');
});

test('the planned franchises are the ones the auction starts with', () => {
  const app = readFileSync('src/App.tsx', 'utf8');
  assert.match(app, /setLaunchPresets\(assignPresets\(selected, TEAM_PRESETS/, 'the plan is made when Start is pressed');
  assert.match(app, /const startHosted = async \(presetPlan\?: number\[\] \| null\) =>/, 'the start accepts the plan');
  assert.match(app, /const finalPresets = planned \? \[\.\.\.planned\] : \[\.\.\.selected\];/, 'the plan wins over a fresh draw');
  assert.match(app, /void startHosted\(launchPresets\);/, 'the reveal plan is handed to the start');
  assert.match(app, /planned: \(seat\) => \{[\s\S]{0,160}TEAM_PRESETS\[preset\]/, 'the reveal paints the planned crest');
});

test('real managers reveal first, bots after them', () => {
  const lib = readFileSync('src/lib/launch-reveal.ts', 'utf8');
  assert.ok(lib.includes('planned'), 'the planned franchise feeds the reveal');
  const app = readFileSync('src/App.tsx', 'utf8');
  assert.match(app, /const launchOrder = \[\.\.\.launchSeats\.filter\(\(seat\) => !seat\.bot\)\.map\(\(seat\) => seat\.id\), \.\.\.launchSeats\.filter\(\(seat\) => seat\.bot\)\.map\(\(seat\) => seat\.id\)\];/, 'humans first, bots after');
  assert.match(app, /new Set\(launchOrder\.slice\(0, launchRevealed\)\)/, 'one card per tick');
  const stage = readFileSync('src/components/TeamRevealStage.tsx', 'utf8');
  assert.match(stage, /revealed\.has\(seat\.id\) \? 'flipped' : ''/, 'a card flips only on its turn');
  assert.match(stage, /reveal-card-back/, 'unrevealed cards keep the back face');
  assert.ok(!/launchStage/.test(app), 'the old two-stage page is gone');
});

test('lobby reveal keeps card faces flat so every crest is visible', () => {
  const css = readFileSync('src/styles/lobby-v3.css', 'utf8');
  const start = css.indexOf('Lobby reveal does not spin the card');
  assert.ok(start > -1, 'the flat face block exists');
  const block = css.slice(start, start + 1400);
  assert.match(block, /reveal-card-inner[\s\S]{0,220}transform: none !important/, 'the card does not rotate in the lobby');
  assert.match(block, /reveal-card-front[\s\S]{0,420}transform: none !important/, 'the front face is not left at rotateY(180deg)');
  assert.match(block, /backface-visibility: visible/, 'backfaces are no longer culled');
  assert.ok(!/lobby-team-reveal \.reveal-card-inner \{ transform: rotateY/.test(css), 'the old broken override is gone');
  assert.match(css, /@keyframes lobbyCardFace/, 'revealed faces fade in');
});
