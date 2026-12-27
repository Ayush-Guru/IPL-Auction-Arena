import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import postcss from 'postcss';

const css = postcss.parse(readFileSync('src/styles/landscape-phone.css', 'utf8'));
const app = readFileSync('src/App.tsx', 'utf8');

function declarations(selector) {
  const found = {};
  css.walkRules(rule => {
    if (rule.selector.split(',').map((part) => part.trim()).includes(selector)) {
      rule.walkDecls(decl => { found[decl.prop] = decl.value; });
    }
  });
  return found;
}

test('closed lobby seats render a small outlined lock instead of a filled black blob', () => {
  const lock = declarations('.manager-lock');
  assert.ok(lock.width && parseFloat(lock.width) <= 48, 'lock chip must stay seat-sized');
  assert.equal(lock['border-radius'], '50%', 'lock chip sits inside a dashed seat circle');

  const svg = declarations('.manager-lock svg');
  assert.equal(svg.fill, 'none', 'lock icon must not be filled with the default black');
  assert.equal(svg.stroke, 'currentColor');
  assert.ok(parseFloat(svg.width) <= 24, 'lock icon must stay small inside its chip');

  const closed = declarations('.manager-closed-state');
  assert.equal(closed.display, 'flex', 'lock and label share one row');
});

test('the free-slot GURU mark keeps breathing room inside the dashed circle', () => {
  const img = declarations('.manager-blank-avatar img');
  assert.ok(parseFloat(img.width) <= 70, 'crown and wordmark must not touch the dashed ring');
  assert.equal(img['object-fit'], 'contain');
});

test('room capacity is announced as one group', () => {
  assert.match(app, /className="host-capacity" role="group" aria-label=\{`Room capacity: \$\{pendingOpts\.teams\.length\} of \$\{roomTeamMax\} seats`\}/);
  assert.match(app, /className="host-joined-count" aria-live="polite"/);
});

test('the room details rail and seat cards match the approved lobby mock', () => {
  const v3 = readFileSync('src/styles/lobby-v3.css', 'utf8');
  const main = readFileSync('src/main.tsx', 'utf8');

  assert.match(app, /className="lobby host-lobby-layout lobby-v3"/, 'host lobby uses the v3 layout');
  assert.match(app, /className="lobby host-lobby-layout guest-manager-layout lobby-v3"/, 'guest lobby uses the v3 layout');
  assert.match(main, /import '\.\/styles\/lobby-v3\.css';/, 'the v3 stylesheet must be imported');

  // Seat copy uses the shared status helper and numbers closed slots.
  assert.match(app, /seatStatusNote\(botReserved \? 'bot' : 'waiting', botReserved\)/, 'host seats use the shared seat copy');
  assert.match(app, /seatStatusNote\('waiting'\)/, 'guest seats use the neutral copy');
  assert.match(app, /Slot \{id \+ 1\}<\/strong><span className="manager-seat-note">Locked<\/span>/);

  // Rail content.
  for (const label of ['Room details', 'Room code', 'Copy invite link', 'Room overview', 'Close room']) {
    assert.ok(app.includes(label), `room details rail is missing "${label}"`);
  }
  assert.ok(!/slots ready/.test(app), 'the start button no longer carries a subtitle');

  // Styles: cards, gold code tiles and the CTA live in the v3 sheet.
  assert.match(v3, /\.lobby-v3\.lobby-v3 \.host-lobby-managers \.manager-slot \{/);
  assert.match(v3, /\.lobby-v3\.lobby-v3 \.host-lobby-sidebar \.room-code span \{/);
  assert.match(v3, /\.lobby-v3\.lobby-v3 \.host-start-auction \{/);
});

test('claimed seats show a bare full-size crest, not a badge or a circle', () => {
  const root = postcss.parse(readFileSync('src/styles/lobby-v3.css', 'utf8'));
  let bare = null;
  let crest = null;
  root.walkRules(rule => {
    const decls = {};
    rule.walkDecls(decl => { decls[decl.prop] = decl.value; });
    if (/article\.manager-slot\.joined \.manager-avatar-pick/.test(rule.selector)) bare = decls;
    if (/\.manager-slot\.joined \.manager-avatar \.crest/.test(rule.selector) && decls.width) crest = decls;
  });
  assert.ok(bare, 'the bare crest rule is missing');
  assert.equal(bare.border, '0', 'the crest carries no frame');
  assert.equal(bare['box-shadow'], 'none', 'the crest carries no ring shadow');
  assert.equal(bare.background, 'transparent', 'the crest carries no plate');
  assert.ok(crest, 'claimed seat crest rule is missing');
  assert.equal(crest.width, '100%', 'claimed seat crest fills the whole slot');
  assert.equal(crest.height, '100%');
});

test('seat copy is small enough to stay on one line', () => {
  const v3 = readFileSync('src/styles/lobby-v3.css', 'utf8');
  const block = v3.slice(v3.indexOf('Type scale: every seat line stays on a single clean line'));
  assert.ok(block.length > 0, 'the seat type scale block is missing');
  assert.match(block, /\.manager-name-line strong \{[^}]*font-size: 14px !important/, 'player names step down a size');
  assert.match(block, /\.manager-team-line \{[^}]*font-size: 11\.5px !important/);
  assert.match(block, /\.manager-seat-note \{[^}]*font-size: 8px !important/);
  assert.match(block, /\.manager-ready \{[^}]*font-size: 8px !important/);
  assert.match(block, /white-space: nowrap/, 'seat lines never wrap');
});

test('lobby status stays wired to real room data', () => {
  const seats = readFileSync('src/lib/lobby-seats.ts', 'utf8');

  // Counts are derived once and reused by the pill, the overview and the start button.
  assert.match(app, /const seatCounts = lobbyCounts\(\{/);
  assert.match(app, /\{seatCounts\.joined\} \/ \{pendingOpts\.teams\.length\} joined/);
  assert.equal((app.match(/\{seatCounts\.joined\} connected/g) ?? []).length, 1, 'the host overview no longer repeats the join counts');
  assert.equal((app.match(/\{seatCounts\.bots\} bot/g) ?? []).length, 0, 'bot counts live in the seats, not the overview');
  assert.ok(!/seatCounts\.bots \? ` · /.test(app), 'the CTA no longer repeats the bot count');
  assert.match(seats, /export function lobbyCounts/);

  // Bot seats come from the real bot plan, never a static value.
  assert.match(app, /const hostBotIds = net\?\.role === 'host' \? botSeats\.map\(\(seat\) => seat\.id\) : \[\]/);
  assert.match(app, /botIds: hostBotIds/);
});

test('start auction shows readiness, a busy state and blocks double clicks', () => {
  assert.match(app, /const \[starting, setStarting\] = useState\(false\)/);
  assert.match(app, /if \(starting\) return;/);
  assert.match(app, /className=\{`btn primary wide host-start-auction \$\{auctionReady \? 'is-ready' : ''\}`\}/);
  assert.match(app, /disabled=\{starting \|\| pendingPlayers > 0/);
  assert.match(app, /aria-busy=\{starting\}/);
  assert.match(app, /lobby-settings-link/, 'the overview links to the mode settings');
});

test('the refinement styles cover seat states, copy feedback and ready glow', () => {
  const v3 = readFileSync('src/styles/lobby-v3.css', 'utf8');
  assert.match(v3, /\.manager-slot\.bot-reserved \{/);
  assert.ok(!/\.seat-bot-chip/.test(v3 + app), 'the bot chip is gone');
  assert.match(v3, /\.host-copy-invite\.is-copied \{/);
  assert.match(v3, /\.host-start-auction\.is-ready:not\(:disabled\)::before/);
  assert.match(v3, /prefers-reduced-motion: reduce/, 'glow and pulse respect reduced motion');
  assert.match(v3, /\.host-room-overview > \* \{ flex: 0 0 auto; \}/, 'overview rows never clip');
});

test('the room runs frameless: no outer card around the two panels', () => {
  const v3 = readFileSync('src/styles/lobby-v3.css', 'utf8').replace(/\r\n/g, '\n');
  const block = v3.slice(v3.indexOf('frameless room'));
  assert.ok(block.length > 0, 'the frameless room block is missing');
  assert.match(block, /\.host-lobby-card \{[^}]*border: 0 !important/, 'the outer frame must be gone');
  assert.match(block, /\.host-lobby-card \{[^}]*background: transparent !important/);
  assert.match(block, /\.host-lobby-card::before,[\s\S]{0,80}content: none !important/, 'the onboard hairline is hidden');
  // The panels wear a full gold frame instead of corner brackets.
  assert.match(block, /\.host-lobby-managers::before,[\s\S]{0,120}\.host-lobby-sidebar::before \{[^}]*content: none !important/, 'corner brackets are gone');
  // The mock pass flattens the panels: hairline slate border, gold only in the type and CTAs.
  assert.match(v3, /mock pass[\s\S]*?\.host-lobby-managers,\n\.lobby-v3\.lobby-v3 \.host-lobby-sidebar \{[^}]*border: 1px solid #ffffff12 !important/, 'panels wear a hairline slate border');
  assert.match(v3, /room-code span \{[\s\S]{0,400}?border: 1px solid #6b5a2f !important/, 'room code tiles use the quiet gold edge');
  assert.match(v3, /\.host-copy-invite \{[^}]*border: 1px solid #2c3a48 !important/, 'copy invite is a neutral button');
});

test('bot-reserved seats lead with the robot glyph instead of a dot', () => {
  assert.match(app, /manager-seat-note \$\{botReserved \? 'manager-seat-bot' : 'manager-seat-open'\}`\}>\{botReserved \? <Icon name="bot" size=\{12\} \/> : <b aria-hidden="true" \/>\}/, 'the bot seat shows the robot icon');
  const v3 = readFileSync('src/styles/lobby-v3.css', 'utf8');
  assert.match(v3, /\.manager-slot\.bot-reserved \.manager-seat-note svg \{[^}]*width: 12px/, 'the glyph is sized like the copy');
});

test('seat corners carry the role tag and the ready pill', () => {
  const v3 = readFileSync('src/styles/lobby-v3.css', 'utf8');
  assert.match(v3, /\.manager-slot \.manager-tags \{[^}]*position: absolute;[^}]*top: 7px;[^}]*right: 9px/, 'role tag sits top-right');
  assert.match(v3, /\.manager-slot \.manager-ready \{[^}]*position: static;[^}]*align-self: flex-end;/ , 'ready pill tucks under the team name, flush right');
});

test('corner badges anchor to the card, not to the copy block', () => {
  const v3 = readFileSync('src/styles/lobby-v3.css', 'utf8');
  const block = v3.slice(v3.indexOf('corner fix: tags must anchor'));
  assert.ok(block.length > 0, 'the corner fix block is missing');
  assert.match(block, /transform: none !important/, 'the copy must not create a containing block for the tag');
  assert.match(block, /\.manager-tags \{[^}]*position: absolute;[^}]*top: 8px;[^}]*right: 10px/, 'the role tag stays in the card corner');
  assert.match(block, /gap: 5px !important/, 'name and team get a little breathing room');
  assert.match(block, /\.manager-ready \{[^}]*align-self: flex-end/, 'ready tucks under the team line');
  const last = v3.slice(v3.indexOf('final placement + one size up'));
  assert.match(last, /\.manager-tags \{[^}]*top: 6px;[^}]*right: 7px/, 'role tag tucks into the corner');
  assert.match(last, /\.manager-ready \{[^}]*align-self: flex-start;[^}]*margin: 3px 0 0 15px/, 'ready starts under the team name');
  assert.match(last, /\.manager-name-line strong \{ font-size: 13px !important; \}/, 'seat type steps one size up');
});

test('panels are glass with ambient motion behind the content', () => {
  const v3 = readFileSync('src/styles/lobby-v3.css', 'utf8');
  const block = v3.slice(v3.indexOf('glass pass: see-through surfaces'));
  assert.ok(block.length > 0, 'the glass pass is missing');
  assert.match(block, /backdrop-filter: blur\(10px\)/, 'panels blur what is behind them');
  assert.match(block, /#ffffff1c/, 'panels use a hairline edge, not a heavy frame');
  assert.match(block, /@keyframes lobbyAmbient/, 'the ambient animation is defined');
  assert.match(block, /animation: lobbyAmbient 22s/, 'the ambient glow keeps drifting');
  assert.match(block, /> \* \{[\s\S]{0,60}z-index: 1;/, 'content stays above the ambient layer');
  assert.match(block, /manager-slot\.closed \{[^}]*background: #ffffff05/, 'seat cards are thin glass');
  assert.match(block, /prefers-reduced-motion: reduce[\s\S]{0,160}animation: none/, 'ambient motion respects reduced motion');
});

test('seat cards do not react to hover and stay see-through', () => {
  const v3 = readFileSync('src/styles/lobby-v3.css', 'utf8');
  const block = v3.slice(v3.indexOf('no hover reactions'));
  assert.ok(block.length > 0, 'the no-hover block is missing');
  assert.match(block, /\.manager-slot\.is-host:hover \{[\s\S]{0,320}?#ffffff12 !important/, 'hover keeps the resting fill');
  assert.match(block, /\.manager-avatar-pick:hover \{ transform: none; \}/, 'the pick avatar stops scaling on hover');
  assert.match(block, /\.manager-slot \{ transition: none !important; \}/, 'seats no longer animate on hover');
  assert.match(block, /manager-slot\.waiting,[\s\S]{0,90}background: #ffffff10 !important/, 'waiting seats are lighter glass');
});

test('a light sweep animates behind the room and the copy stays readable', () => {
  const v3 = readFileSync('src/styles/lobby-v3.css', 'utf8');
  const block = v3.slice(v3.indexOf('moving light behind the room'));
  assert.ok(block.length > 0, 'the moving-light block is missing');
  assert.match(block, /@keyframes lobbySweep/, 'the sweep animation is defined');
  assert.match(block, /animation: lobbySweep 11s linear infinite/, 'the sweep runs continuously');
  assert.match(block, /prefers-reduced-motion: reduce[\s\S]{0,200}animation: none/, 'the sweep respects reduced motion');
  assert.match(block, /manager-name-line strong \{ color: #d7e2ef !important/, 'player names step down from pure white');
  assert.match(block, /manager-team-line \{ font-size: 11\.5px !important/, 'the team name grows one size');
});

test('firecracker sparks twinkle behind the room', () => {
  const v3 = readFileSync('src/styles/lobby-v3.css', 'utf8');
  const block = v3.slice(v3.indexOf('background brightness eased back'));
  assert.ok(block.length > 0, 'the firecracker layer is missing');
  assert.match(block, /@keyframes firecrackerTwinkle/, 'the spark animation is defined');
  assert.match(block, /animation: firecrackerTwinkle 5\.4s/, 'warm sparks twinkle');
  assert.match(block, /firecrackerTwinkle 7\.1s ease-in-out infinite -2\.3s/, 'cool sparks run on their own rhythm');
  assert.match(block, /manager-slot \{ position: relative; z-index: 1; \}/, 'seats sit above the sparks');
  assert.match(block, /linear-gradient\(180deg, #0a16265c, #0711206b/, 'the stage dims a notch');
  assert.match(block, /prefers-reduced-motion: reduce[\s\S]{0,220}animation: none/, 'sparks respect reduced motion');
});

test('the room shows no scrollbars', () => {
  const v3 = readFileSync('src/styles/lobby-v3.css', 'utf8');
  const block = v3.slice(v3.indexOf('no visible scrollbars'));
  assert.ok(block.length > 0, 'the scrollbar reset is missing');
  assert.match(block, /scrollbar-width: none/, 'firefox scrollbars are hidden');
  assert.match(block, /host-manager-slots::-webkit-scrollbar[\s\S]{0,400}display: none !important/, 'seat grid scrollbar is hidden');
  assert.match(block, /host-room-overview::-webkit-scrollbar[\s\S]{0,400}display: none !important/, 'overview scrollbar is hidden');
  assert.match(block, /host-manager-slots \{ overflow: hidden !important; \}/, 'the seat grid fits the room exactly');
});

test('mode emblems replace the mode name in the room overview', () => {
  for (const file of ['mode-open-bid-clean.webp', 'mode-blind-bid-clean.webp', 'mode-face-off-clean.webp', 'mode-keep-give-clean.webp', 'mode-roulette-clean.webp']) {
    assert.ok(existsSync(`public/images/${file}`), `${file} is missing`);
  }
  assert.match(app, /className="lobby-mode-logo" role="img" aria-label=\{`\$\{modeName\} mode`\} style=\{\{ backgroundImage: `url\(\$\{modeLogo\}\)` \}\}/, 'the overview paints the mode emblem');
  for (const logo of ['/images/mode-open-bid-clean.webp', '/images/mode-blind-bid-clean.webp', '/images/mode-face-off-clean.webp', '/images/mode-keep-give-clean.webp', '/images/mode-roulette-clean.webp']) {
    assert.ok(app.includes(logo), `${logo} should be wired to a mode`);
  }
  assert.ok(!/\{seatCounts\.bots\} bot/.test(app), 'the bot row is gone');
  assert.equal((app.match(/player pool/g) ?? []).length, 0, 'the player-pool row is gone');
  const v3 = readFileSync('src/styles/lobby-v3.css', 'utf8');
  assert.match(v3, /\.lobby-mode-logo \{[^}]*filter: drop-shadow/, 'the emblem keeps a glow shadow');
  assert.match(v3, /\.lobby-mode-logo \{[^}]*background-size: contain/, 'the emblem is painted as a plain background layer');
  assert.ok(!/mix-blend-mode: screen/.test(v3), 'no blend mode: it can vanish inside backdrop-filter panels');
});

test('the room overview emblem avoids the setup picker row', () => {
  assert.match(app, /className="host-mode-banner"/, 'the emblem uses its own class');
  assert.ok(!/className="lobby-mode-row"/.test(app), 'the setup grid class is not reused in the rail');
  const v3 = readFileSync('src/styles/lobby-v3.css', 'utf8').replace(/\r\n/g, '\n');
  const block = v3.slice(v3.indexOf('mode emblem banner'));
  assert.match(block, /flex-direction: column !important/, 'emblem sits above the button');
  assert.equal((block.match(/lobby-settings-link/g) ?? []).length >= 2, true, 'View settings is styled under the emblem');
  assert.match(block, /height: auto !important/, 'the setup grid height cannot leak in');
  assert.match(block, /height: clamp\(104px, 15dvh, 158px\)/, 'the emblem is big and definite');
  assert.match(block, /flex-direction: column !important/, 'the button stacks under the emblem');
  assert.match(block, /host-start-auction,\n[\s\S]{0,80}host-close-room \{\n  min-height: 44px/, 'start auction matches close room');
});

test('rail polish: centred CTA copy, bigger emblem higher up, smaller close room', () => {
  const v3 = readFileSync('src/styles/lobby-v3.css', 'utf8');
  const block = v3.slice(v3.indexOf('rail polish round'));
  assert.match(block, /host-start-auction \{[\s\S]{0,260}justify-content: center/, 'start auction copy is centred');
  assert.match(block, /host-close-room \{[\s\S]{0,120}min-height: 36px/, 'close room is smaller than start');
  assert.match(block, /lobby-mode-logo \{[\s\S]{0,120}height: clamp\(180px, 32dvh, 300px\)/, 'the emblem is ~2x and up to 300px');
  assert.match(block, /host-mode-banner \{[\s\S]{0,80}margin-top: -14px/, 'the emblem block shifts up');
  assert.match(block, /lobby-settings-link \{[\s\S]{0,80}margin-top: -8px/, 'View settings sits a touch higher');
});

test('the emblem fills the overview and never hides View settings', () => {
  const v3 = readFileSync('src/styles/lobby-v3.css', 'utf8');
  const block = v3.slice(v3.indexOf('final emblem layout'));
  assert.match(block, /grid-template-rows: minmax\(0, 1fr\) auto/, 'logo row + button row');
  assert.match(block, /max-height: 320px/, 'the emblem can grow to 320px');
  assert.match(block, /overflow: hidden !important/, 'nothing spills over the CTA');
  assert.match(block, /lobby-settings-link \{[\s\S]{0,60}margin: 0 !important/, 'View settings keeps its own row');
});

test('the lobby header is full-bleed and a touch shorter', () => {
  const v3 = readFileSync('src/styles/lobby-v3.css', 'utf8');
  const block = v3.slice(v3.indexOf('lobby header: full-bleed'));
  assert.match(block, /height: 56px !important/, 'the bar is 56px tall');
  assert.match(block, /margin: 0 calc\(50% - 50vw\) 8px !important/, 'it bleeds to both screen edges');
  assert.match(block, /border-radius: 0 !important/, 'no rounded corners against the edges');
  assert.match(block, /width: 38px !important/, 'the header controls shrink with it');
});

test('mode cards fill their grid cell and never bleed over the next card', () => {
  const css = readFileSync('src/styles/landscape-phone.css', 'utf8');
  const block = css.slice(css.indexOf('Cards must fill their grid cell exactly'));
  // 1693x843 par row 1404px thi -> column 266px, par card 323px wide nikla
  // (484 * 2/3) aur index 1,2,3,4 par overlap. Cell fill is the guard.
  assert.match(
    block,
    /\.lobby-mode-row > \.lobby-mode-card\{width:100%;height:100%;aspect-ratio:auto\}/,
    'cards fill the cell instead of deriving width from the row height',
  );
  assert.match(block, /@media\(max-width:760px\) and \(orientation:portrait\)\{\.lobby-mode-row > \.lobby-mode-card\{height:auto;aspect-ratio:2\/3\}\}/, 'portrait keeps the 2:3 ratio');
});

test('the room page gets the full viewport width, not the 680px reading column', () => {
  const v3 = readFileSync('src/styles/lobby-v3.css', 'utf8');
  const block = v3.slice(v3.indexOf('room needs the full viewport'));
  // 1693px viewport par .app 680px tha -> .lobby.host-lobby-layout 632px par squeeze ho gaya,
  // jabki uski width min(100% - 48px, 1240px) hai.
  assert.match(block, /body:has\(\.host-lobby-layout\) \.app:not\(\.app-setup\) \{\s*width: 100%;\s*max-width: none;/, 'room app spans the viewport');
});
