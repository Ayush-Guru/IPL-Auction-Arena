import type { CSSProperties } from 'react';
import { useState } from 'react';
import type { GameState } from '../types';
import { cr } from '../lib/format';
import { playerById } from '../lib/players';
import { Crest } from './Crest';
import { DUEL_RESULT_MS } from '../lib/duel';

type Result = NonNullable<GameState['duelResults']>[number];

export function DuelRevealEnvelopes({ results, state }: { results: Result[]; state: GameState }) {
  const [elapsed] = useState(() => Math.max(0, DUEL_RESULT_MS - ((state.duelNextMs ?? Date.now() + DUEL_RESULT_MS) - Date.now())));
  return <div className="duel-results duel-envelope-stack">
    {[...results].reverse().map((r, index) => {
      const team = state.teams[r.teamId];
      return <div className="duel-envelope" key={r.teamId} style={{
        '--envelope-color': team.color, '--envelope-delay': `${Math.max(0, 650 + index * 2300 - elapsed)}ms`,
      } as CSSProperties}>
        <div className="envelope-flip">
          <div className="envelope-closed" aria-hidden="true"><svg viewBox="0 0 120 64" preserveAspectRatio="none"><path d="M1 1l59 36L119 1M1 63l40-29m78 29L79 34" fill="none" stroke="currentColor" strokeWidth="1.5"/></svg><i>♛</i><span>SEALED BID</span></div>
          <div className="envelope-open"><span><Crest name={team.name} color={team.color} size={23}/><b>{team.name}</b></span>
            <strong>{cr(r.amount)}</strong><small>{playerById(r.playerId).name} · {r.auto ? 'AUTO' : r.fallback ? 'FALLBACK' : 'DIRECT'}</small>
          </div>
        </div>
      </div>;
    })}
  </div>;
}
