import { useState } from 'react';
import { createPortal } from 'react-dom';
import { stagePortalTarget } from '../lib/stage-portal';
import { useModalFocus } from './useModalFocus';
import { AuctioneerVoicePicker } from './AuctioneerVoicePicker';

const STEPS = [
  {
    title: 'Bid for a team',
    body: 'Choose an increment and tap Bid. Custom and Max show the purse impact before confirmation. Pass can be undone for four seconds; the clock closes the lot.',
  },
  {
    title: 'Build a legal squad',
    body: 'A squad has 12 to 15 players and at least 8 Indian players. A 12-player squad allows 4 overseas players, 13 allows 5, and 14 or 15 allow 6.',
  },
  {
    title: 'Pick the XI, then play',
    body: 'After the auction, pick 11 players with one keeper and five bowling options, plus one impact player. Then the season runs from the first ball to the final.',
  },
  {
    title: 'Watch every ball',
    body: 'Cinema shows an illustrative ground. Pause, step through the match, change speed or choose Lite. Replay revealed highlights, then open the scorecard for analysis and a shareable poster.',
  },
];

/** Short cards for a first-time player. Safe to skip. */
export function Guide({ onClose }: { onClose: () => void }) {
  const [step, setStep] = useState(0);
  const dialog = useModalFocus(onClose);
  const card = STEPS[step];
  const last = step === STEPS.length - 1;

  return createPortal(
    <div ref={dialog} tabIndex={-1} className="sheet-backdrop guide-backdrop" role="dialog" aria-modal="true" aria-label="How to play" onClick={onClose}>
      <div className="guide" onClick={(e) => e.stopPropagation()}>
        <span className="pill gold">How to play · {step + 1} of {STEPS.length}</span>
        <h3>{card.title}</h3>
        <p>{card.body}</p>
        {step === 0 && <AuctioneerVoicePicker />}
        <div className="guide-dots" aria-hidden="true">
          {STEPS.map((_, i) => (
            <span key={i} className={i === step ? 'on' : ''} />
          ))}
        </div>
        <div className="row" style={{ gap: 10, marginTop: 14 }}>
          <button className="btn ghost grow" onClick={onClose}>
            {last ? 'Close' : 'Skip'}
          </button>
          <button
            className="btn primary grow"
            onClick={() => (last ? onClose() : setStep(step + 1))}
          >
            {last ? 'Start bidding' : 'Next'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
