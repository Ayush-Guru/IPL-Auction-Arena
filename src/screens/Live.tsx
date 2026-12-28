import { fixtureLabel } from '../lib/season';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { Fixture, Match, Season } from '../types';
import { playerById } from '../lib/players';
import { Crest } from '../components/Crest';
import { CanvasStadium } from '../components/CanvasStadium';
import { oversText } from '../lib/format';
import { buzz } from '../lib/sound';
import { speak } from '../lib/speech';
import { isSpinner } from '../lib/sets';
import {
  autoIntent,
  availableBowlers,
  callToss,
  chooseBowler,
  createLive,
  currentPair,
  decideToss,
  nextBall,
  runsThisOver,
  setField,
  simRest,
  startChase,
  toMatch,
  winPulse,
  type FieldSet,
  type Intent,
  type CaptainPlan,
  type LiveState,
} from '../lib/live';

const INTENTS: { id: Intent; label: string; note: string }[] = [
  { id: 'block', label: 'Block', note: 'Safe. Fewer runs, less risk.' },
  { id: 'rotate', label: 'Rotate', note: 'Normal cricket.' },
  { id: 'attack', label: 'Attack', note: 'Go for boundaries. More risk.' },
];

const FIELDS: { id: FieldSet; label: string; hint: string }[] = [
  { id: 'defend', label: 'Save runs', hint: 'Fielders back. Fewer boundaries, more singles.' },
  { id: 'balanced', label: 'Balanced' , hint: 'A normal field. No big edge either way.' },
  { id: 'attack', label: 'Attack', hint: 'Catchers up. Wickets come, boundaries leak.' },
];

const BALL_GAP_MS = 520;

/** A small burst of colour when your team wins. */
const CONFETTI = Array.from({ length: 24 }, (_, i) => ({
  x: ((i * 47) % 260) - 130,
  y: 110 + ((i * 61) % 280),
  r: (i * 73) % 360,
  c: ['#f5c542', '#2fbf71', '#2a6df4', '#e2574c', '#7fe3ab'][i % 5],
  d: (i * 29) % 320,
}));

export function Live({
  season,
  fixture,
  lite = false,
  night = true,
  myTeam,
  names,
  colors,
  onResult,
  onExit,
}: {
  season: Season;
  fixture: Fixture;
  lite?: boolean;
  night?: boolean;
  myTeam: number;
  names: string[];
  colors: string[];
  onResult: (match: Match) => void;
  onExit: () => void;
}) {
  const [live, setLive] = useState<LiveState>(() =>
    createLive(fixture, season.teams, season.seed, myTeam),
  );
  const liveRef = useRef(live);
  liveRef.current = live;
  /** Balls that are already played but still being shown one by one. */
  const [queue, setQueue] = useState<LiveState[]>([]);
  const [mode, setMode] = useState<'ball' | 'over'>('ball');
  const [captainPlan, setCaptainPlan] = useState<CaptainPlan>('balanced');
  const [coinCall, setCoinCall] = useState<'heads' | 'tails' | null>(null);

  const commit = (next: LiveState) => {
    const prev = liveRef.current;
    const newest = next.notes[0];
    if (newest && next.noteId > prev.noteId && queue.length === 0 && ['four', 'six', 'wicket', 'milestone'].includes(newest.kind)) {
      speak(newest.text);
    }
    if (next.wickets > prev.wickets) buzz([45, 60, 45]);
    else if (next.runs - prev.runs >= 6) buzz(30);
    liveRef.current = next;
    setLive(next);
  };

  const runBalls = (intentFor: (s: LiveState) => Intent, max: number) => {
    if (queue.length > 0) return;
    let s = live;
    const states: LiveState[] = [];
    for (let i = 0; i < max && s.phase === 'play'; i += 1) {
      if (i > 0 && s.balls % 6 === 0) break;
      s = nextBall(s, intentFor(s));
      states.push(s);
    }
    if (states.length === 0) return;
    commit(states[0]);
    setQueue(states.slice(1));
  };

  // Reveal the balls of an over one at a time, like a broadcast.
  useEffect(() => {
    if (queue.length === 0) return;
    const timer = setTimeout(() => {
      const [next, ...rest] = queue;
      commit(next);
      setQueue(rest);
    }, BALL_GAP_MS);
    return () => clearTimeout(timer);
  }, [queue]);

  // The coin spins for a moment before it lands.
  useEffect(() => {
    if (!coinCall) return;
    const timer = setTimeout(() => {
      commit(callToss(liveRef.current, coinCall));
      setCoinCall(null);
    }, 950);
    return () => clearTimeout(timer);
  }, [coinCall]);

  const busy = queue.length > 0 || coinCall !== null;
  const batting = live.batTeam === myTeam;
  const pair = currentPair(live);
  const striker = pair.striker ? playerById(pair.striker.playerId) : null;
  const nonStriker = pair.nonStriker ? playerById(pair.nonStriker.playerId) : null;
  const bowler = live.bowlerId ? playerById(live.bowlerId) : null;
  const bowlerRow = live.bowlerId ? live.bowlRows[live.bowlerId] : null;
  const firstInnings = live.first;
  const ballsLeft = Math.max(0, 120 - live.balls);
  const need = live.target !== null ? Math.max(0, live.target - live.runs) : 0;
  const crr = live.balls ? ((live.runs * 6) / live.balls).toFixed(2) : '0.00';
  const rrr = live.target !== null && ballsLeft > 0 ? ((need * 6) / ballsLeft).toFixed(2) : '—';
  const pulse = winPulse(live);
  const thisOver = runsThisOver(live);
  const overNumber = Math.floor(live.balls / 6) + 1;

  const situation = (() => {
    if (live.phase === 'done' || live.phase === 'break') return '';
    if (live.target !== null) {
      if (need <= 0) return 'Target done.';
      return `Need ${need} off ${ballsLeft} balls · ${10 - live.wickets} wickets in hand`;
    }
    return `${ballsLeft} balls left · ${10 - live.wickets} wickets in hand`;
  })();

  const head = (
    <div className="live-top">
      <button className="btn small ghost" onClick={onExit}>
        ← Season
      </button>
      <span className="tiny muted">
        {fixtureLabel(live.fixture).toUpperCase()} · {live.city}
      </span>
    </div>
  );

  const pulseBar = (
    <div className="win-pulse">
      <div className="wp-top">
        <span className="wp-side">{names[myTeam]}</span>
        <b>{Math.round(pulse * 100)}% win</b>
        <span className="wp-side right">{names[live.batTeam === myTeam ? live.bowlTeam : live.batTeam]}</span>
      </div>
      <div className="wp-track">
        <span
          className={pulse > 0.55 ? 'up' : pulse < 0.45 ? 'down' : 'even'}
          style={{ width: `${Math.max(4, pulse * 100)}%` }}
        />
      </div>
    </div>
  );

  if (live.phase === 'call') {
    return (
      <div>
        {head}
        <div className="live-toss">
          <div className="eyebrow">The toss</div>
          <div className="toss-teams">
            <div className="toss-side">
              <Crest name={names[fixture.home]} color={colors[fixture.home]} size={44} />
              <b>{names[fixture.home]}</b>
              <span className="tiny muted">Home</span>
            </div>
            <span className="toss-vs">vs</span>
            <div className="toss-side">
              <Crest name={names[fixture.away]} color={colors[fixture.away]} size={44} />
              <b>{names[fixture.away]}</b>
              <span className="tiny muted">Away</span>
            </div>
          </div>
          <p className="small muted" style={{ marginTop: 10 }}>
            {live.venue} · {live.pitch}
          </p>
          <div className="section-title" style={{ marginTop: 18 }}>
            Call the coin
          </div>
          {coinCall ? (
            <div className="coin-stage">
              <div className={`coin ${coinCall}`}>{coinCall === 'heads' ? 'H' : 'T'}</div>
              <span className="small gold-text">You called {coinCall}…</span>
            </div>
          ) : (
            <>
              <div className="row" style={{ gap: 10 }}>
                <button className="btn primary grow" onClick={() => setCoinCall('heads')}>
                  Heads
                </button>
                <button className="btn primary grow" onClick={() => setCoinCall('tails')}>
                  Tails
                </button>
              </div>
              <p className="tiny muted" style={{ marginTop: 12, textAlign: 'center' }}>
                Win the toss and you pick first. Lose it and the other captain decides.
              </p>
            </>
          )}
        </div>
      </div>
    );
  }

  if (live.phase === 'decide') {
    return (
      <div>
        {head}
        <div className="live-toss">
          <span className="pill gold">You won the toss</span>
          <h3 className="live-decide-title">What will you do first?</h3>
          <p className="small muted">{live.pitch} · {live.venue}</p>
          <div className="row" style={{ gap: 10, marginTop: 16 }}>
            <button className="btn primary grow" onClick={() => commit(decideToss(live, 'bat'))}>
              Bat first
            </button>
            <button className="btn gold-outline grow" onClick={() => commit(decideToss(live, 'bowl'))}>
              Bowl first
            </button>
          </div>
        </div>
      </div>
    );
  }

  const scoreline = (
    <div className="live-score">
      <div className="ls-left">
        <span className="tiny muted">
          {live.inningsIndex === 0 ? '1st innings' : 'Chase'} · {names[live.batTeam]}
        </span>
        <div className="ls-big">
          {live.runs}
          <span className="ls-wk">/{live.wickets}</span>
          <span className="ls-ov">({oversText(live.balls)})</span>
        </div>
        <div className="tiny muted">
          CRR {crr}
          {live.target !== null && (
            <> · need {need} in {ballsLeft} · RRR {rrr}</>
          )}
        </div>
      </div>
      <div className="ls-right">
        <Crest name={names[live.bowlTeam]} color={colors[live.bowlTeam]} size={30} />
        <span className="tiny muted">{names[live.bowlTeam]}</span>
      </div>
    </div>
  );

  if (live.phase === 'break' && firstInnings) {
    return (
      <div>
        {head}
        {scoreline}
        {pulseBar}
        <div className="card" style={{ marginTop: 12 }}>
          <div className="section-title">Innings break</div>
          <p className="small">
            {names[firstInnings.teamId]} made {firstInnings.runs}/{firstInnings.wickets} in{' '}
            {oversText(firstInnings.balls)} overs. {names[live.bowlTeam]} need {firstInnings.runs + 1} to win.
          </p>
          <div className="top-scorer">
            {firstInnings.batting
              .slice()
              .sort((a, b) => b.runs - a.runs)
              .slice(0, 3)
              .map((row) => (
                <div className="leader-row" key={row.playerId}>
                  <span className="lr-name">{playerById(row.playerId).name}</span>
                  <span className="lr-val">
                    {row.runs} <span className="tiny muted">({row.balls})</span>
                  </span>
                </div>
              ))}
          </div>
          <button className="btn primary wide" style={{ marginTop: 12 }} onClick={() => commit(startChase(live))}>
            Start the chase
          </button>
        </div>
      </div>
    );
  }

  if (live.phase === 'done') {
    const match = toMatch(live);
    const won = match?.winner === myTeam;
    return (
      <div>
        {head}
        {scoreline}
        {won && (
          <div className="win-layer" aria-hidden="true">
            {CONFETTI.map((c, i) => (
              <span
                key={i}
                className="confetti"
                style={
                  {
                    '--x': `${c.x}px`,
                    '--y': `${c.y}px`,
                    '--r': `${c.r}deg`,
                    '--c': c.c,
                    animationDelay: `${c.d}ms`,
                  } as CSSProperties
                }
              />
            ))}
          </div>
        )}
        <div className={`card live-result ${won ? 'won' : ''}`} style={{ marginTop: 12 }}>
          <span className="pill gold">Full time</span>
          <h3 style={{ marginTop: 8 }}>
            {match?.winner !== null && match?.winner !== undefined
              ? `${names[match.winner]} win`
              : 'Match tied'}
          </h3>
          <p className="small muted">{match?.result}</p>
          {match && (
            <div className="tiny muted" style={{ marginTop: 6 }}>
              Player of the match: <b>{playerById(match.potm).name}</b>
            </div>
          )}
          <button
            className="btn primary wide"
            style={{ marginTop: 14 }}
            onClick={() => match && onResult(match)}
          >
            Back to the season
          </button>
        </div>
      </div>
    );
  }

  const bowlers = availableBowlers(live);
  const overDone = !live.bowlerId;
  const lastNote = live.notes[0];
  const fieldHint = FIELDS.find((f) => f.id === live.fieldSet)?.hint ?? '';

  return (
    <div>
      {head}
      {scoreline}
      {pulseBar}
      {!lite && <CanvasStadium ball={live.deliveries[live.deliveries.length - 1]} ballKey={`${live.inningsIndex}-${live.deliveries.length}`} battingColor={colors[live.batTeam]} fieldingColor={colors[live.bowlTeam]} paused={false} duration={BALL_GAP_MS} night={night} />}

      {situation && <div className="live-situation">{situation}</div>}

      <div className="live-batsmen">
        <div className="lb-row strike">
          <span className="lb-name">{striker?.name ?? '—'}</span>
          <span className="lb-score">
            {pair.striker?.runs ?? 0}
            <span className="tiny muted"> ({pair.striker?.balls ?? 0})</span>
          </span>
        </div>
        {nonStriker && (
          <div className="lb-row">
            <span className="lb-name">{nonStriker.name}</span>
            <span className="lb-score">
              {pair.nonStriker?.runs ?? 0}
              <span className="tiny muted"> ({pair.nonStriker?.balls ?? 0})</span>
            </span>
          </div>
        )}
        <div className="lb-bowler">
          {bowler ? (
            <>
              <span>
                {bowler.name}
                {bowlerRow ? ` · ${oversText(bowlerRow.balls)}-${bowlerRow.maidens}-${bowlerRow.runs}-${bowlerRow.wickets}` : ''}
              </span>
              <span className="tiny muted">
                {isSpinner(bowler) ? 'spin' : 'pace'} ·{' '}
                {live.fieldSet === 'attack' ? 'attacking field' : live.fieldSet === 'defend' ? 'saving runs' : 'balanced field'}
              </span>
            </>
          ) : (
            <span className="tiny muted">
              {batting ? 'The other side will bowl this over.' : 'Choose the bowler for this over.'}
            </span>
          )}
        </div>
      </div>

      <div className="live-balls">
        <span className="over-tag">
          {live.bowlerId
            ? `Ov ${overNumber} · ${thisOver} run${thisOver === 1 ? '' : 's'}`
            : live.balls === 0
              ? 'New innings'
              : `${Math.floor(live.balls / 6)} over${live.balls >= 12 ? 's' : ''} done`}
        </span>
        {live.recent.slice(-6).map((b, i) => (
          <span
            key={`${lastNote?.id ?? 0}-${i}`}
            className={`ball-chip ${b === 'W' ? 'w' : b === '4' ? 'four' : b === '6' ? 'six' : ''}`}
          >
            {b}
          </span>
        ))}
        {live.recent.length === 0 && <span className="tiny muted">The first ball is coming up.</span>}
      </div>

      <section className="captain-plan" aria-label="Captain strategy">
        <div><span>CAPTAIN’S PLAN</span><small>{batting ? 'Used by Sim rest for your innings' : 'Sets the field when Sim rest runs their innings'}</small></div>
        <div role="group" aria-label="Choose match strategy">
          {([['balanced', 'Balanced'], ['attack', 'Attack'], ['protect', 'Protect']] as const).map(([id, label]) =>
            <button type="button" key={id} aria-pressed={captainPlan === id} className={captainPlan === id ? 'selected' : ''} onClick={() => setCaptainPlan(id)}>{label}</button>)}
        </div>
      </section>

      {batting ? (
        <div className="live-actions">
          <div className="live-actions-top">
            <span className="tiny muted">
              {busy ? 'Ball in play…' : 'Your call on this ball'}
            </span>
            <div className="mode-row">
              <button
                className={`mode-chip ${mode === 'ball' ? 'on' : ''}`}
                onClick={() => setMode('ball')}
                disabled={busy}
              >
                1 ball
              </button>
              <button
                className={`mode-chip ${mode === 'over' ? 'on' : ''}`}
                onClick={() => setMode('over')}
                disabled={busy}
              >
                Full over
              </button>
            </div>
          </div>
          <div className="intent-row">
            {INTENTS.map((it) => (
              <button
                key={it.id}
                className={`intent-btn ${it.id}`}
                disabled={busy}
                onClick={() => runBalls(() => it.id, mode === 'ball' ? 1 : 6)}
              >
                <b>{it.label}</b>
                <span>{it.note}</span>
              </button>
            ))}
          </div>
          <button
            className="btn ghost wide"
            style={{ marginTop: 10 }}
            disabled={busy}
            onClick={() => {
              commit(simRest(live, captainPlan));
              setQueue([]);
            }}
          >
            Sim rest · {captainPlan === 'balanced' ? 'balanced' : captainPlan === 'attack' ? 'attack' : 'protect'}
          </button>
        </div>
      ) : (
        <div className="live-actions">
          {overDone ? (
            <>
              <div className="live-actions-top">
                <span className="tiny muted">Pick the bowler for this over</span>
              </div>
              <div className="bowler-grid">
                {bowlers.map((p) => {
                  const row = live.bowlRows[p.id];
                  return (
                    <button
                      key={p.id}
                      className={`bowler-card ${live.bowlerId === p.id ? 'on' : ''}`}
                      disabled={busy}
                      onClick={() => commit(chooseBowler(live, p.id))}
                    >
                      <b>{p.name}</b>
                      <span>
                        {row ? `${oversText(row.balls)} ov · ${row.runs}r · ${row.wickets}w` : 'yet to bowl'}
                      </span>
                      <span className="bc-tag">{isSpinner(p) ? 'spin' : 'pace'}</span>
                    </button>
                  );
                })}
                {bowlers.length === 0 && <span className="tiny muted">No bowler can bowl now.</span>}
              </div>
            </>
          ) : null}
          <div className="field-row">
            {FIELDS.map((f) => (
              <button
                key={f.id}
                className={`field-chip ${live.fieldSet === f.id ? 'on' : ''}`}
                disabled={busy}
                onClick={() => commit(setField(live, f.id))}
              >
                {f.label}
              </button>
            ))}
          </div>
          <p className="field-hint">{fieldHint}</p>
          <button
            className="btn primary wide"
            style={{ marginTop: 6 }}
            disabled={!live.bowlerId || busy}
            onClick={() => runBalls((s) => autoIntent(s), 6)}
          >
            {busy ? 'Bowling…' : live.bowlerId ? 'Bowl this over' : 'Pick a bowler first'}
          </button>
          <button
            className="btn ghost wide"
            style={{ marginTop: 8 }}
            disabled={!live.bowlerId || busy}
            onClick={() => runBalls(() => 'rotate', 1)}
          >
            Bowl one ball
          </button>
          <button
            className="btn ghost wide"
            style={{ marginTop: 8 }}
            disabled={busy}
            onClick={() => {
              commit(simRest(live, captainPlan));
              setQueue([]);
            }}
          >
            Sim rest · {captainPlan === 'balanced' ? 'balanced' : captainPlan === 'attack' ? 'attack' : 'protect'}
          </button>
        </div>
      )}

      <div className="live-feed">
        {live.notes.slice(0, 6).map((n) => (
          <div key={n.id} className={`feed-row ${n.kind}`}>
            {n.ball && <span className="feed-ball">{n.ball}</span>}
            <span>{n.text}</span>
          </div>
        ))}
      </div>

      {lastNote && lastNote.kind === 'wicket' && (
        <div className="live-flash" key={lastNote.id}>
          WICKET
        </div>
      )}
      {lastNote && lastNote.kind === 'six' && (
        <div className="live-flash six" key={`six-${lastNote.id}`}>
          SIX
        </div>
      )}
      {lastNote && lastNote.kind === 'four' && (
        <div className="live-flash four" key={`four-${lastNote.id}`}>
          FOUR
        </div>
      )}
      {lastNote && lastNote.kind === 'milestone' && (
        <div className="live-flash gold" key={`ms-${lastNote.id}`}>
          {lastNote.text.split('!')[0]}
        </div>
      )}
    </div>
  );
}
