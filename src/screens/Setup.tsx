import { useEffect, useState } from 'react';
import type { AuctionMode, BotLevel, PlayerPool, Team, TournamentFormat } from '../types';
import type { GameOptions } from '../lib/auction';
import { cr } from '../lib/format';
import { PLAYERS, POOL_NAMES, playersForPool } from '../lib/players';
import { TEAM_PRESETS, teamPreset } from '../data/teams';
import { Crest } from '../components/Crest';
import { CountUp } from '../components/CountUp';
import { pinTeam, toggleTeam } from '../lib/team-selection';
import {
  BID_TIMERS,
  BOT_LEVELS,
  DEFAULT_BID_TIMER,
  MAX_OVERSEAS_XI,
  MIN_BOWLING_OPTIONS,
  MIN_INDIAN_SQUAD,
  MIN_SQUAD,
  PICK_SECONDS,
  maxOverseasFor,
} from '../lib/constants';

const NAME_KEY = 'ipl-auction-name';

/** Decorative navigation mark; button labels remain clear to screen readers. */
function ActionArrow() {
  return <span className="action-arrow" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><path d="M5 12h13M13 6l6 6-6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg></span>;
}

function makeTeams(): Team[] {
  return TEAM_PRESETS.map((p) => ({
    name: p.name,
    owner: '',
    city: p.city,
    venue: p.venue,
    pitch: p.pitch,
    color: p.color,
    bot: true,
  }));
}

function readName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? '';
  } catch {
    return '';
  }
}

function keepName(name: string) {
  try {
    localStorage.setItem(NAME_KEY, name);
  } catch {
    /* storage blocked */
  }
}

export function Setup({
  onStart,
  onHost,
  onJoin,
  joinError,
  busy,
  initialName,
  initialCode,
}: {
  onStart: (opts: GameOptions) => void;
  onHost: (opts: GameOptions, hostTeam: number) => void;
  onJoin: (code: string, name: string) => void;
  joinError: string;
  busy: boolean;
  initialName: string;
  initialCode: string;
}) {
  const [step, setStep] = useState<'name' | 'team' | 'rules'>('name');
  const [name, setName] = useState(() => initialName || readName());
  const [joinCode, setJoinCode] = useState(initialCode);
  const [teamIdx, setTeamIdx] = useState<number | null>(null);
  const [count, setCount] = useState(10);
  const [teams, setTeams] = useState<Team[]>(makeTeams);
  const [rosterOrder, setRosterOrder] = useState<number[]>(() => TEAM_PRESETS.map((_, i) => i));
  const [vacancies, setVacancies] = useState(0);
  const [purse, setPurse] = useState(120);
  const [maxSquad, setMaxSquad] = useState(15);
  const [mode, setMode] = useState<AuctionMode>('open');
  const [pool, setPool] = useState<PlayerPool>('mixed');
  const [tournamentFormat, setTournamentFormat] = useState<TournamentFormat>('classic');
  const [duelSeconds, setDuelSeconds] = useState<10 | 20 | 30>(30);
  const [bidTimer, setBidTimer] = useState(DEFAULT_BID_TIMER);
  const [botLevel, setBotLevel] = useState<BotLevel>('hard');
  const [showRatings, setShowRatings] = useState(true);
  const [error, setError] = useState('');

  const cleanName = name.trim();
  const named = cleanName.length >= 2;
  const codeReady = joinCode.trim().length === 4;

  const poolPlayers = playersForPool(pool);
  const poolCount = poolPlayers.length;
  const maxTeamsForPool = Math.floor(poolCount / MIN_SQUAD);
  const indianCount = poolPlayers.filter((p) => p.country === 'India').length;
  const teamsThatFitOverseas = Math.floor(indianCount / (11 - MAX_OVERSEAS_XI));

  useEffect(() => {
    if (step === 'rules') window.scrollTo({ top: 0 });
  }, [step]);

  const minCount = 2;
  const effectiveMaxSquad = pool === 'goated' || mode === 'duel' || mode === 'draft' ? MIN_SQUAD : maxSquad;
  const activeIndices = rosterOrder.slice(0, count - vacancies);
  const myActiveIndex = teamIdx === null ? -1 : activeIndices.indexOf(teamIdx);

  const changeCount = (n: number) => {
    setCount(Math.min(mode === 'draft' ? 2 : mode === 'duel' ? 2 : pool === 'goated' ? 5 : 10, Math.max(minCount, n)));
    setVacancies(0);
    setError('');
  };

  const toggleFranchise = (id: number) => {
    const next = toggleTeam(rosterOrder, activeIndices.length, count, id);
    if (!next) { setError(`Remove a selected team first, then choose another. You can pick ${count} teams.`); return; }
    setRosterOrder(next.order);
    setVacancies(count - next.activeCount);
    setError('');
  };

  const update = (index: number, patch: Partial<Team>) => {
    setTeams((prev) => prev.map((t, i) => (i === index ? { ...t, ...patch } : t)));
  };

  const chooseTeam = (index: number) => {
    setTeamIdx(index);
    setRosterOrder((prev) => pinTeam(prev, index));
    setVacancies(0);
    setTeams((prev) =>
      prev.map((t, i) => ({
        ...t,
        bot: i === index ? false : i === teamIdx ? true : t.bot,
        owner: i === index ? t.owner || cleanName : t.owner,
      })),
    );
  };

  const goTeam = () => {
    if (!named) return;
    keepName(cleanName);
    setError('');
    setStep('team');
  };

  const goRules = () => {
    if (teamIdx === null) return;
    setError('');
    setStep('rules');
  };

  const build = (allowOpenSeats = false): GameOptions | null => {
    if (!allowOpenSeats && activeIndices.length !== count) { setError(`Choose ${count - activeIndices.length} more team${count - activeIndices.length === 1 ? '' : 's'} from all 10 franchises before starting on this phone.`); return null; }
    // Online vacancies use temporary default franchises; each friend may replace an open slot.
    const chosenIndices = allowOpenSeats ? rosterOrder.slice(0, count) : activeIndices;
    const active = chosenIndices.map((i) => ({ ...teams[i], name: teams[i].name.trim() || teamPreset(i).name }));
    if (new Set(active.map((t) => t.name.toLowerCase())).size !== active.length) {
      setError('Two teams have the same name. Make them different.');
      return null;
    }
    if (!Number.isFinite(purse) || purse < 10) {
      setError('Purse must be at least 10 crore.');
      return null;
    }
    if (count > maxTeamsForPool) {
      setError(
        `${POOL_NAMES[pool]} has ${poolCount} players. ${count} teams need at least ${count * MIN_SQUAD}. Pick a bigger pool or ${maxTeamsForPool} teams or fewer.`,
      );
      return null;
    }
    if (count > teamsThatFitOverseas) {
      setError(
        `${POOL_NAMES[pool]} has ${indianCount} Indian players. That is only enough for ${teamsThatFitOverseas} teams with at most ${MAX_OVERSEAS_XI} overseas players in each XI. Pick a bigger pool or fewer teams.`,
      );
      return null;
    }
    if (tournamentFormat === 'playoffs' && count < 4) {
      setError('IPL playoffs need at least four teams. Add teams or pick another format.');
      return null;
    }
    if (active.every((t) => t.bot)) {
      setError('Keep at least one human team. Bots can fill the empty seats.');
      return null;
    }
    setError('');
    return { teams: active, purse, maxSquad: effectiveMaxSquad, mode, showRatings, pool, bidTimer, duelSeconds, botLevel, tournamentFormat };
  };

  const start = () => {
    if (teamIdx === null) return;
    const opts = build();
    if (!opts) return;
    const own = opts.teams[myActiveIndex];
    if (own) own.bot = false;
    if (own) own.owner = own.owner || cleanName;
    keepName(cleanName);
    onStart(opts);
  };

  const host = () => {
    if (teamIdx === null) return;
    const opts = build(true);
    if (!opts) return;
    const own = opts.teams[myActiveIndex];
    if (own) own.bot = false;
    if (own) own.owner = own.owner || cleanName;
    keepName(cleanName);
    onHost(opts, myActiveIndex);
  };

  const join = () => {
    if (!named || !codeReady || busy) return;
    keepName(cleanName);
    onJoin(joinCode, cleanName);
  };

  const chosen = teamIdx === null ? null : TEAM_PRESETS[teamIdx];

  return (
    <div className="setup">
      {step === 'name' ? (
        <div className="hero hero-stage setup-arena">
          <div className="setup-scanlines" aria-hidden="true" />
          <div className="setup-spotlight setup-spotlight-one" aria-hidden="true" />
          <div className="setup-spotlight setup-spotlight-two" aria-hidden="true" />
          <div className="setup-sparks" aria-hidden="true"><i /><i /><i /><i /><i /><i /></div>
          <div className="setup-hero-top"><span><i /> THE ARENA AWAITS</span><span>SEASON 2026 <b> / </b> PLAYER AUCTION</span></div>
          <div className="setup-hero-copy">
            <div className="hero-kicker"><span>//</span> YOUR TEAM. YOUR LEGACY.</div>
            <h2>RUN YOUR OWN <span className="gold-text">IPL AUCTION.</span></h2>
            <p>Build your squad. Own the bidding war. Take your team all the way.</p>
          </div>
          <div className="hero-path" aria-label="Auction, squad, season"><span>✦ Auction</span><span>◉ Squad</span><span>◆ Season</span></div>
          <div className="hero-meta">
            <span><b><CountUp value={PLAYERS.length} /></b><small>REAL PLAYERS</small></span>
            <span><b><CountUp value={6} pad={2} /></b><small>AUCTION SETS</small></span>
            <span><b><CountUp value={10} pad={2} /></b><small>HOME GROUNDS</small></span>
          </div>
        </div>
      ) : (
        <div className="setup-bar">
          <button className="back-link" onClick={() => setStep(step === 'rules' ? 'team' : 'name')}>
            ← Back
          </button>
          <div className="setup-by">
            {cleanName}
            {chosen && (
              <>
                <span className="dot-sep" /> {chosen.city}
              </>
            )}
          </div>
        </div>
      )}

      <div className="step-track" role="group" aria-label="Setup progress">
        {(['name', 'team', 'rules'] as const).map((id, i) => {
          const order = ['name', 'team', 'rules'].indexOf(step);
          return (
            <div className={`step ${i <= order ? 'on' : ''} ${i === order ? 'current' : ''}`} aria-current={i === order ? 'step' : undefined} key={id}>
              <span className="step-num">{i + 1}</span>
              <span className="step-label">{id === 'name' ? 'You' : id === 'team' ? 'Team' : 'Rules'}</span>
            </div>
          );
        })}
      </div>

      {step === 'name' && (
        <div className="card onboard">
          <div className="onboard-kicker"><span className="eyebrow">Step 1 of 3</span><span className="entry-tag">YOUR AUCTION JOURNEY STARTS HERE</span></div>
          <h2 className="onboard-title">{initialCode ? 'Join your friend’s room' : 'Who is bidding'}<span className="setup-accent">{initialCode ? '' : '?'}</span></h2>
          <p className="small muted">{initialCode ? `Room ${initialCode} · Enter your name, join, then pick a free team.` : 'Your name shows in the auction room and on the team sheet.'}</p>
          <input
            className="name-input"
            type="text"
            value={name}
            maxLength={18}
            autoComplete="name"
            placeholder="Your name"
            aria-label="Your name"
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && named) goTeam();
            }}
          />
          <button className="btn primary wide setup-action" disabled={!named || (Boolean(initialCode) && (busy || !codeReady))} onClick={initialCode ? join : goTeam}>
            <span className="action-copy"><strong>{initialCode ? (busy ? 'Joining…' : 'Join room') : 'Continue'}</strong><small aria-hidden="true">NEXT UP · CHOOSE YOUR TEAM</small></span><ActionArrow />
          </button>

          <div className="divider">
            <span>{initialCode ? 'Room code' : "or join a friend's room"}</span>
          </div>

          <div className="join-row">
            <input
              className="join-code"
              type="text"
              value={joinCode}
              maxLength={4}
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              placeholder="CODE"
              aria-label="Room code"
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
            />
            <button className="btn gold-outline join-action" disabled={busy || !named || !codeReady} onClick={join}>
              <span>{busy ? 'Joining…' : 'Join'}</span><ActionArrow />
            </button>
          </div>
          {!named && <p className="tiny muted" style={{ marginTop: 8 }}>Enter your name first, then join to pick a free team.</p>}
          {joinError && (
            <div className="error" style={{ marginTop: 10 }}>
              {joinError}
            </div>
          )}
        </div>
      )}

      {step === 'team' && (
        <>
          <div className="setup-head">
            <span className="eyebrow">Step 2 of 3</span>
            <h2 className="onboard-title">Choose your team</h2>
            <p className="small muted">
              You play this team. In an online room the other players pick their own teams after they join with your code.
            </p>
          </div>

          <div className="team-grid">
            {TEAM_PRESETS.map((preset, i) => (
              <button
                key={preset.name}
                className={`team-pick ${teamIdx === i ? 'on' : ''}`}
                style={{ ['--team' as string]: preset.color, ['--i' as string]: i }}
                onClick={() => chooseTeam(i)}
                aria-pressed={teamIdx === i}
              >
                <span className="tp-glow" />
                <span className="tp-top">
                  <Crest name={preset.name} color={preset.color} size={34} />
                  {teamIdx === i && <span className="tp-tick">✓</span>}
                </span>
                <span className="tp-name">{preset.name}</span>
                <span className="tp-city">{preset.city}</span>
                <span className="tp-pitch">{preset.pitch}</span>
              </button>
            ))}
          </div>

          <button className="btn primary wide start-btn setup-action" disabled={teamIdx === null} onClick={goRules}>
            <span className="action-copy"><strong>{teamIdx === null ? 'Pick a team to continue' : `Continue with ${chosen?.name}`}</strong><small aria-hidden="true">NEXT UP · AUCTION RULES</small></span><ActionArrow />
          </button>
        </>
      )}

      {step === 'rules' && chosen && teamIdx !== null && (
        <>
          <div className="your-team" style={{ ['--team' as string]: chosen.color }}>
            <Crest name={chosen.name} color={chosen.color} size={44} />
            <div className="yt-text">
              <div className="yt-label">Your team</div>
              <div className="yt-name">{teams[teamIdx]?.name || chosen.name}</div>
              <div className="yt-meta">
                {chosen.city} · {chosen.venue} · {chosen.pitch}
              </div>
            </div>
            <button className="btn small ghost" onClick={() => setStep('team')}>
              Change
            </button>
          </div>

          <section className="franchise-picker" aria-label="Choose participating teams">
            <div className="franchise-heading">
              <div><span>YOUR AUCTION · YOUR TEAMS</span><h3>Choose the franchises</h3><p>All 10 teams are available. Tap a selected team to remove it, then pick any other franchise.</p></div>
              <div className="franchise-count"><small>TEAMS</small><div className="stepper"><button type="button" onClick={() => changeCount(count - 1)} disabled={count <= 2} aria-label="Fewer teams">−</button><div className="value">{count}</div><button type="button" onClick={() => changeCount(count + 1)} disabled={count >= (mode === 'draft' ? 2 : mode === 'duel' ? 2 : pool === 'goated' ? 5 : 10)} aria-label="More teams">+</button></div></div>
            </div>
            <div className="franchise-progress" aria-live="polite"><strong>{activeIndices.length} / {count} selected</strong><span>{vacancies ? `Choose ${vacancies} more or leave open online` : 'Tap a selected team to swap it'}</span></div>
            {error && (vacancies > 0 || error.startsWith('Remove a selected team')) && <p className="franchise-selection-error" role="status">{error}</p>}
            <div className="franchise-slots">{TEAM_PRESETS.map((preset, id) => {
              const selected = activeIndices.includes(id);
              const mine = id === teamIdx;
              return <div className={`franchise-choice ${selected ? 'selected' : ''}`} key={id} style={{ '--team': teams[id].color } as React.CSSProperties}>
                <button type="button" className="franchise-select" aria-pressed={selected} aria-label={`${teams[id].name}, ${mine ? 'your team' : selected ? 'selected, tap to remove' : 'not selected, tap to add'}`} disabled={mine} onClick={() => toggleFranchise(id)}>
                  <Crest name={teams[id].name} color={teams[id].color} size={28} /><span className="franchise-name"><strong>{teams[id].name}</strong><small>{mine ? 'YOUR TEAM' : selected ? 'SELECTED · TAP TO REMOVE' : 'TAP TO ADD'}</small></span><span className="franchise-check" aria-hidden="true">{selected ? '✓' : '+'}</span>
                </button>
                {selected && !mine && <button type="button" className={`franchise-bot ${teams[id].bot ? 'on' : ''}`} aria-label={`${teams[id].name}: ${teams[id].bot ? 'bot' : 'human'}, tap to switch`} aria-pressed={teams[id].bot} onClick={() => update(id, { bot: !teams[id].bot })}>{teams[id].bot ? 'BOT' : 'HUMAN'}</button>}
              </div>;
            })}</div>
            <p className="franchise-note">For online rooms you can leave slots open: friends choose any untaken IPL team. Default teams fill slots that nobody claims. BOT / HUMAN applies to this phone.</p>
          </section>

          <div className="card auction-rules-card">
            <div className="section-title">Auction rules</div>
            <div className="field">
              <label htmlFor="player-pool">Player pool</label>
              <select id="player-pool" disabled={mode === 'draft'} value={pool} onChange={(e) => {
                const next = e.target.value as PlayerPool;
                setPool(next);
                setVacancies(0);
                setCount((old) => mode === 'duel' ? Math.min(2, old) : next === 'goated' ? Math.min(5, old) : old);
                setError('');
              }}>
                <option value="goated">GOATED IPL 60 · IPL legends & stars</option>
                <option value="mixed">All players — {playersForPool('mixed').length} (current stars and legends)</option>
                <option value="current">Current stars only — {playersForPool('current').length}</option>
                <option value="legends">IPL legends — {playersForPool('legends').length} (playing and retired greats)</option>
              </select>
              <div className="tiny muted" style={{ marginTop: 6 }}>
                {pool === 'goated' ? 'GOATED IPL 60: 60 curated IPL stars, 2–5 teams, 12 players per squad. IPL fantasy OVRs. To complete legal XIs, auto-fill may exchange players between squads.' : `${poolCount} players · up to ${Math.min(10, maxTeamsForPool)} squads of 12 · ${indianCount} Indian players.`}
              </div>
            </div>

            <div className="field">
              <label>Auction mode</label>
              <div className="option-grid">
                <button className={`option ${mode === 'open' ? 'active' : ''}`} aria-pressed={mode === 'open'} onClick={() => setMode('open')}>
                  <div className="opt-title">Open bidding</div>
                  <div className="opt-sub">Teams raise the bid with quick increments up to 5 crore.</div>
                </button>
                <button className={`option ${mode === 'sealed' ? 'active' : ''}`} aria-pressed={mode === 'sealed'} onClick={() => setMode('sealed')}>
                  <div className="opt-title">Sealed bids</div>
                  <div className="opt-sub">Edit your hidden bid before the reveal. Highest wins.</div>
                </button>
                <button className={`option duel-setup-option ${mode === 'duel' ? 'active' : ''}`} aria-pressed={mode === 'duel'} onClick={() => { setMode('duel'); setVacancies(0); setCount(2); if (tournamentFormat === 'playoffs') setTournamentFormat('quick'); }}>
                  <div className="opt-title">⚡ DUEL DRAFT <span>NEW</span></div>
                  <div className="opt-sub">1v1 · two cards. One secret bid each, one player guaranteed every round. Straight to the final!</div>
                </button>
                <button className={`option draft-setup-option ${mode === 'draft' ? 'active' : ''}`} aria-pressed={mode === 'draft'} onClick={() => { setMode('draft'); setPool('goated'); setVacancies(0); setCount(2); if (tournamentFormat === 'playoffs') setTournamentFormat('quick'); }}>
                  <div className="opt-title">✦ KEEP OR GIVE <span>NEW</span></div>
                  <div className="opt-sub">1v1 · six picks each. Choose one GOATED IPL star, give the other away.</div>
                </button>
              </div>
            </div>

            {mode === 'draft' && <p className="duel-setup-note">12 pairs · 6 turns per team · Pick one and the other goes to your opponent. Matching roles and nationalities make balanced 12-player squads. No bids or purse.</p>}
            {mode === 'duel' && <p className="duel-setup-note">12 rounds · Bowlers → all-rounders → wicketkeepers → batters · Your bid buys exactly one player. If your pick is taken, you get a remaining card at your own bid. Equal bids use rotating priority. Each round has a ₹0.5cr minimum; player base prices don’t apply here. Missed bids automatically get a remaining player for ₹0.5cr.</p>}
            {mode !== 'draft' && <div className="field rules-purse">
              <label htmlFor="rules-purse">Purse per team <span>₹ crore</span></label>
              <div className="row">
                <input aria-label="Purse slider" type="range" min={20} max={300} step={5} value={purse} onChange={(e) => setPurse(Number(e.target.value))} />
                <input id="rules-purse" type="number" min={10} max={500} value={purse} onChange={(e) => setPurse(Number(e.target.value))} />
              </div>
            </div>}

            <div className="rules-settings">
              <div className="rules-settings-head"><span aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M4 7h16M4 17h16M8 4v6m8 4v6" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/></svg></span><div><strong>Match setup</strong><small>The finishing touches</small></div></div>
              <div className="rules-settings-grid">
                <div className="field rules-setting">
                  <label htmlFor="tournament-format">Tournament</label>
                  <select id="tournament-format" disabled={mode === 'duel'} value={mode === 'duel' ? 'final-only' : tournamentFormat} onChange={(e) => setTournamentFormat(e.target.value as TournamentFormat)}>
                    <option value="final-only" disabled>1v1 · straight to final</option>
                    <option value="classic">Classic · home &amp; away + final</option>
                    <option value="quick">Quick cup · single round + final</option>
                    <option value="playoffs" disabled={mode === 'duel' || mode === 'draft'}>IPL playoffs · top four</option>
                  </select>
                  {mode === 'duel' && <small>1v1 · straight to the final after XI selection</small>}
                  {mode !== 'duel' && tournamentFormat === 'playoffs' && <small>Qualifier 1, Eliminator, Qualifier 2 &amp; Final · 4+ teams</small>}
                </div>
                <div className="field rules-setting">
                  <label htmlFor="rules-squad-size">Squad size</label>
                  <select id="rules-squad-size" value={effectiveMaxSquad} disabled={pool === 'goated' || mode === 'duel' || mode === 'draft'} onChange={(e) => setMaxSquad(Number(e.target.value))}>
                    {[12, 13, 14, 15].map((n) => <option key={n} value={n}>{n} players</option>)}
                  </select>
                  <small>Max {maxOverseasFor(effectiveMaxSquad)} overseas · min {MIN_INDIAN_SQUAD} Indian</small>
                </div>
                <div className="field rules-setting">
                  <label htmlFor="rules-bot-level">Bot strength</label>
                  <select id="rules-bot-level" value={botLevel} onChange={(e) => setBotLevel(e.target.value as BotLevel)}>
                    {BOT_LEVELS.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                  </select>
                </div>
                {mode !== 'draft' && <div className="field rules-setting">
                  <label htmlFor="auction-timer">{mode === 'duel' ? 'Duel timer' : 'Time after each bid'}</label>
                  {mode === 'duel' ? <select id="auction-timer" value={duelSeconds} onChange={(e) => setDuelSeconds(Number(e.target.value) as 10 | 20 | 30)}>{[10, 20, 30].map(n => <option key={n} value={n}>{n} seconds</option>)}</select> : <select id="auction-timer" value={bidTimer} onChange={(e) => setBidTimer(Number(e.target.value))}>{BID_TIMERS.map(n => <option key={n} value={n}>{n} seconds</option>)}</select>}
                </div>}
              </div>
              <div className="rules-tip">{mode === 'draft' ? 'No clock · pick on your turn' : mode === 'duel' ? 'Missed bid: ₹0.5cr · auto-next in 6 seconds' : `${BOT_LEVELS.find((l) => l.id === botLevel)?.note} Clock resets after each bid.`}</div>
            </div>

            <div className="switch-row" style={{ marginTop: 12 }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: 14 }}>Show player ratings</div>
                <div className="muted small">Turn off for blind mode.</div>
              </div>
              <button
                className={`switch ${showRatings ? 'on' : ''}`}
                onClick={() => setShowRatings(!showRatings)}
                role="switch"
                aria-checked={showRatings}
                aria-label="Show player ratings"
              />
            </div>
          </div>

          <details className="card sheet">
            <summary>Teams · {count} in this auction</summary>
            <div className="seat-actions">
              <span className="tiny muted">
                {activeIndices.filter((i) => teams[i].bot).length} bot ·{' '}
                {activeIndices.length - activeIndices.filter((i) => teams[i].bot).length} human
              </span>
            </div>
            <div className="bot-modes">
              <button
                className="bot-mode"
                onClick={() =>
                  setTeams((prev) =>
                    prev.map((t, i) => (i === teamIdx ? { ...t, bot: false } : activeIndices.includes(i) ? { ...t, bot: true } : t)),
                  )
                }
              >
                <b>All bots</b>
                <span>Every other team bids on its own.</span>
              </button>
              <button
                className="bot-mode"
                onClick={() => setTeams((prev) => prev.map((t) => ({ ...t, bot: false })))}
              >
                <b>No bots</b>
                <span>You bid for every team on this phone.</span>
              </button>
            </div>
            <p className="tiny muted" style={{ marginTop: 8 }}>
              For some bots, tap the Bot button on a team below.
            </p>
            <div className="team-inputs">
              {activeIndices.map((i) => { const team = teams[i]; return (
                <div className={`team-box ${i === teamIdx ? 'mine' : ''}`} key={i}>
                  <div className="team-box-head">
                    <Crest name={team.name || teamPreset(i).name} color={team.color} size={22} />
                    <span className="team-no">{String(i + 1).padStart(2, '0')}</span>
                    <span className="city-tag">
                      {i === teamIdx ? 'Your team · ' : ''}
                      {team.city}
                    </span>
                    {i !== teamIdx && (
                      <button
                        className={`seat ${team.bot ? 'bot' : ''}`}
                        aria-label={`Toggle bot for team ${i + 1}`}
                        aria-pressed={team.bot}
                        onClick={() => update(i, { bot: !team.bot })}
                      >
                        {team.bot ? 'Bot' : 'Human'}
                      </button>
                    )}
                  </div>
                  <div className="two-cols">
                    <input
                      type="text"
                      value={team.name}
                      maxLength={28}
                      placeholder={`Team ${i + 1} name`}
                      aria-label={`Team ${i + 1} name`}
                      onChange={(e) => update(i, { name: e.target.value })}
                    />
                    <input
                      type="text"
                      value={i === teamIdx && !team.owner ? cleanName : team.owner}
                      maxLength={24}
                      placeholder="Owner name"
                      aria-label={`Team ${i + 1} owner`}
                      onChange={(e) => update(i, { owner: e.target.value })}
                    />
                  </div>
                </div>
              ); })}
            </div>
            <p className="tiny muted" style={{ marginTop: 10 }}>
              Online friends pick any unclaimed IPL franchise, replacing an open team slot and its bot setting.
            </p>
          </details>

          <details className="card sheet">
            <summary>Squad and XI rules</summary>
            <ul className="rule-list" style={{ marginTop: 12 }}>
              <li>Every squad has {MIN_SQUAD} to {effectiveMaxSquad} players.</li>
              <li>
                At least {MIN_INDIAN_SQUAD} Indian players, and at most {maxOverseasFor(effectiveMaxSquad)} overseas players in
                a {effectiveMaxSquad}-player squad.
              </li>
              <li>Playing XI: 11 players, one wicketkeeper, {MIN_BOWLING_OPTIONS} bowling options, at most {MAX_OVERSEAS_XI} overseas.</li>
              <li>Every team also picks 1 impact player in {PICK_SECONDS / 60} minutes.</li>
              <li>{mode === 'draft' ? '12 rounds, six turns each. Keep one of each matched pair and give the other to your rival.' : mode === 'duel' ? '12 rounds, bowlers first. Every team receives one player per round.' : 'Sets: Marquee, Batters, Wicketkeepers, All-rounders, Fast bowlers, Spinners. The host can skip a set.'}</li>
              <li>The selected tournament format controls the season and final.</li>
            </ul>
          </details>

          <details className="card sheet">
            <summary>How it works</summary>
            <p className="small muted" style={{ marginTop: 10 }}>
              {mode === 'draft' ? 'There are no bids or purse in Keep or Give. Each team chooses six times and receives 12 players.' : mode === 'duel' ? `Every team starts with ${cr(purse)}. Each round, secretly pick one card and bid at least 0.5 crore. Direct winners are settled first; other teams get remaining cards at their own bid. Ties use rotating priority.` : `Every team starts with ${cr(purse)}. Base prices run from 0.5 to 2 crore. The game keeps 0.5 crore back for each player a team still needs. Short squads are filled from the unsold pool.`} Then each team picks its XI and impact player before the season.
            </p>
          </details>

          {(error || joinError) && (
            <div className="error" role="alert" style={{ marginTop: 12 }}>
              {error || joinError}
            </div>
          )}

          <div className="start-actions">
            <button className="btn primary wide setup-action" onClick={start}>
              <span className="action-copy"><strong>Start auction on this phone</strong><small aria-hidden="true">SOLO / LOCAL MULTIPLAYER</small></span><ActionArrow />
            </button>
            <button className="btn gold-outline wide setup-action secondary-action" onClick={host} disabled={busy}>
              <span className="action-copy"><strong>{busy ? 'Opening the room…' : 'Host a room with friends'}</strong><small aria-hidden="true">ONLINE MULTIPLAYER</small></span><ActionArrow />
            </button>
            <div className="footer-note">
              {named ? `Playing as ${cleanName}. ` : ''}The starting order is drawn at random.
            </div>
          </div>
        </>
      )}
    </div>
  );
}
