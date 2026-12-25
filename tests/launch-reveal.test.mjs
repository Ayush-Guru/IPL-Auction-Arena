import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { launchSeats, launchTally } from '../src/lib/launch-reveal.ts';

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
  assert.match(app, /const requestLaunch = \(\) => \{[\s\S]{0,220}setLaunchReveal\(true\);/, 'Start opens the reveal page');
  assert.match(app, /onClick=\{requestLaunch\}/, 'the CTA uses the reveal step');
  assert.match(app, /if \(launchCount <= 0\) \{\s*setLaunchStage\('teams'\);/, 'the timer hands over to the reveal');
  assert.match(app, /setLaunchReveal\(false\);\s*void startHosted\(\);/, 'the auction starts on its own');
  assert.match(app, /setLaunchStage\('teams'\);\s*setLaunchCount\(5\);/, 'the reveal starts a five second timer');
  assert.match(app, /if \(launchCount <= 0\) \{\s*setLaunchReveal\(false\);\s*void startHosted\(\);/, 'zero on the reveal stage opens the auction');
  assert.match(app, /countdown=\{launchCount\}/, 'the countdown is shown on the stage');
  assert.ok(!/launch-reveal[\s\S]{0,400}onClick=\{startHosted\}/.test(app), 'the reveal page has no start button');
  assert.match(app, /launchNote/, 'the seat tally is shown');
  assert.match(app, /className="launch-reveal-cancel"/, 'the host can still back out');
  const css = readFileSync('src/styles/lobby-v3.css', 'utf8');
  assert.match(css, /@keyframes launchSeatIn/, 'seats reveal one by one');
  assert.match(css, /\.launch-reveal-seat\.is-bot/, 'bot seats read differently');
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)[\s\S]{0,120}launch-reveal-seat/, 'motion is respected');
});

test('after the timer the lobby shows the copied team reveal, buttons removed', () => {
  const app = readFileSync('src/App.tsx', 'utf8');
  assert.match(app, /setLaunchStage\('teams'\)/, 'the timer hands over to the reveal stage');
  assert.match(app, /launchStage === 'teams'[\s\S]{0,320}<TeamRevealStage seats=\{launchSeats\} note=\{launchNote\} countdown=\{launchCount\} \/>/, 'the stadium reveal is reused');
  assert.match(app, /if \(launchStage === 'teams'\)[\s\S]{0,200}void startHosted\(\);/, 'it starts itself after the reveal');
  const stage = readFileSync('src/components/TeamRevealStage.tsx', 'utf8');
  assert.match(stage, /className="team-reveal-screen lobby-team-reveal"/, 'same stage classes as setup');
  assert.match(stage, /className=\{`team-reveal-card/, 'same card markup');
  assert.match(stage, /you-tag/, 'the host seat keeps the YOU badge');
  assert.ok(!/reveal-start|START AUCTION|RESHUFFLE/.test(stage), 'no buttons on the reveal page');
  const css = readFileSync('src/styles/lobby-v3.css', 'utf8');
  assert.match(css, /\.launch-reveal-backdrop\.is-teams/, 'the reveal fills the screen');
  assert.match(css, /\.lobby-reveal-note/, 'the seat tally stays readable over the stadium');
});
