/* The stadium team reveal, reused by the online lobby once the launch timer runs
   out. Same markup and classes as the setup reveal, minus the buttons: the host
   already pressed Start, so this stage only shows the room and hands over. */
import { useEffect, useState } from 'react';
import { Crest } from './Crest';
import { StartScreenEffects } from './StartScreenEffects';
import type { LaunchSeat } from '../lib/launch-reveal';

/* Same short labels the setup reveal uses. */
const TEAM_SHORT_NAMES: Record<string, string> = {
  'Mumbai Indians': 'MI', 'Chennai Super Kings': 'CSK', 'Royal Challengers Bengaluru': 'RCB',
  'Kolkata Knight Riders': 'KKR', 'Delhi Capitals': 'DC', 'Rajasthan Royals': 'RR',
  'Sunrisers Hyderabad': 'SRH', 'Punjab Kings': 'PBKS', 'Gujarat Titans': 'GT', 'Lucknow Super Giants': 'LSG',
};

/** Window width ek state mein, taaki grid resize par turant dobara bane. */
function useViewportWidth() {
  const [width, setWidth] = useState(() => (typeof window === 'undefined' ? 1280 : window.innerWidth));
  useEffect(() => {
    const sync = () => setWidth(window.innerWidth);
    window.addEventListener('resize', sync);
    window.addEventListener('orientationchange', sync);
    return () => {
      window.removeEventListener('resize', sync);
      window.removeEventListener('orientationchange', sync);
    };
  }, []);
  return width;
}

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
  // Columns device ki width ke hisaab se: phone par 2, tablet par 3, desktop par poore.
  const width = useViewportWidth();
  const desktopCols = count <= 3 ? count : count <= 6 ? 3 : count <= 8 ? 4 : 5;
  const maxCols = width < 520 ? 2 : width < 820 ? 3 : 5;
  const cols = Math.max(1, Math.min(desktopCols, maxCols));
  const rows = Math.max(1, Math.ceil(count / cols));
  // Har row ko barabar hissa; pehli rowon ko extra seat.
  const rowSizes = Array.from({ length: rows }, (_, row) => Math.ceil(count / rows) - (row < count % rows ? 0 : count % rows === 0 ? 0 : 1));
  const hostColor = seats.find((seat) => seat.isHostSeat)?.color ?? '#c9a24e';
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
      <div className={`team-reveal-cards roster-size-${count}`} style={{ ['--cols' as string]: String(cols), ['--rows' as string]: String(rows) }}>
        {seats.map((seat, index) => {
          let row = 0;
          let before = 0;
          for (let r = 0; r < rowSizes.length; r++) {
            if (index < before + rowSizes[r]) { row = r; break; }
            before += rowSizes[r];
          }
          const column = index - before + 1;
          return (
            <article
              key={seat.id}
              className={`team-reveal-card ${seat.isHostSeat ? 'you-card' : ''} ${revealed ? (revealed.has(seat.id) ? 'flipped' : '') : 'flipped'}`}
              style={{ ['--team' as string]: seat.color, gridColumn: column, gridRow: row + 1 }}
            >
              <div className="reveal-card-inner">
                {(revealed ? !revealed.has(seat.id) : false) && <div className="reveal-card-back">✦</div>}
                <div className="reveal-card-front">
                  {/* corner cluster: manager ka naam + YOU + crest, sab top-right */}
                  <span className="reveal-card-badges">
                    {seat.name && !seat.bot && <span className="reveal-card-manager">{seat.name}</span>}
                    {seat.isHostSeat && <span className="you-tag">YOU</span>}
                    {seat.bot && <span className="reveal-bot-tag">BOT</span>}
                  </span>
                  <Crest name={seat.team} color={seat.color} size={72} />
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
