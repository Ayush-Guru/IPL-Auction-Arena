/* The stadium team reveal, reused by the online lobby once the launch timer runs
   out. Same markup and classes as the setup reveal, minus the buttons: the host
   already pressed Start, so this stage only shows the room and hands over. */
import { Crest } from './Crest';
import { StartScreenEffects } from './StartScreenEffects';
import type { LaunchSeat } from '../lib/launch-reveal';

/* Same short labels the setup reveal uses. */
const TEAM_SHORT_NAMES: Record<string, string> = {
  'Mumbai Indians': 'MI', 'Chennai Super Kings': 'CSK', 'Royal Challengers Bengaluru': 'RCB',
  'Kolkata Knight Riders': 'KKR', 'Delhi Capitals': 'DC', 'Rajasthan Royals': 'RR',
  'Sunrisers Hyderabad': 'SRH', 'Punjab Kings': 'PBKS', 'Gujarat Titans': 'GT', 'Lucknow Super Giants': 'LSG',
};

function shortName(name: string) {
  return TEAM_SHORT_NAMES[name] ?? name.split(/\s+/).map((part) => part[0]).join('').toUpperCase();
}

export function TeamRevealStage({ seats, revealed, onCancel }: {
  seats: LaunchSeat[];
  /** Seats already shown. Omit to show everything at once. */
  revealed?: Set<number>;
  onCancel?: () => void;
}) {
  const count = Math.max(1, seats.length);
  const cols = count <= 3 ? count : count <= 6 ? 3 : count <= 8 ? 4 : 5;
  const rows = count <= 3 ? 1 : 2;
  const rowSizes = count <= 3 ? [count] : count <= 6 ? [Math.ceil(count / 2), Math.floor(count / 2)] : [cols, count - cols];
  const hostColor = seats.find((seat) => seat.isHostSeat)?.color ?? '#c9a24e';
  const firstRow = rowSizes[0];
  return (
    <section className="team-reveal-screen lobby-team-reveal" style={{ ['--team' as string]: hostColor }} aria-label="Team reveal">
      <StartScreenEffects />
      <header>
        <div>
          <small>AUCTION LOBBY</small>
          <h1>TEAM REVEAL</h1>
        </div>
        <span className="reveal-team-count">{count} TEAMS</span>
      </header>
      <p className="reveal-progress" role="status">{revealed ? seats.filter(seat => revealed.has(seat.id)).length : count} / {count} TEAMS REVEALED</p>
      {/* The grid runs on half-card tracks (2 × --cols), so an incomplete last
          row can be centred by a half card: track = 1 + (cols - rowSize).
          Offset used to be a `transform`, which the entrance animation's
          `transform: none` wiped out — the row stayed left-aligned. */}
      <div className={`team-reveal-cards roster-size-${count}`} style={{ ['--cols' as string]: String(cols), ['--rows' as string]: String(rows), ['--tracks' as string]: String(cols * 2) }}>
        {seats.map((seat, index) => {
          const lastSize = rowSizes[1] ?? 0;
          const column = index < firstRow ? index + 1 : index - firstRow + 1;
          const row = index < firstRow ? 1 : 2;
          const start = 1 + (row === 1 ? 2 * (column - 1) : cols - lastSize + 2 * (column - 1));
          return (
            <article
              key={seat.id}
              className={`team-reveal-card ${seat.isHostSeat ? 'you-card' : ''} ${revealed ? (revealed.has(seat.id) ? 'flipped' : '') : 'flipped'}`}
              style={{ ['--team' as string]: seat.color, ['--col-start' as string]: String(start), ['--row-start' as string]: String(row) }}
            >
              <div className="reveal-card-inner">
                {(revealed ? !revealed.has(seat.id) : false) && <div className="reveal-card-back"><span>✦</span><small>UNREVEALED</small></div>}
                <div className="reveal-card-front" aria-hidden={revealed ? !revealed.has(seat.id) : false}>
                  {/* corner cluster: manager ka naam + YOU + crest, sab top-right */}
                  <span className="reveal-card-badges">
                    {seat.name && !seat.bot && <span className="reveal-card-manager">{seat.name}</span>}
                    {seat.isHostSeat && <span className="you-tag">YOU</span>}
                    {seat.bot && <span className="reveal-bot-tag">BOT</span>}
                  </span>
                  <Crest name={seat.team} color={seat.color} size={128} />
                  <b className="reveal-card-code">{shortName(seat.team)}</b>
                </div>
              </div>
            </article>
          );
        })}
      </div>
      {onCancel && <button type="button" className="launch-reveal-cancel" onClick={onCancel}>Cancel</button>}
    </section>
  );
}
