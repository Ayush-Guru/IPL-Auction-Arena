import { useEffect, useState } from 'react';
import type { AuctionMode, BotLevel, PlayerPool, Team } from '../types';
import type { GameOptions } from '../lib/auction';
import { cr } from '../lib/format';
import { PLAYERS, POOL_NAMES, playersForPool } from '../lib/players';
import { TEAM_PRESETS, teamPreset } from '../data/teams';
import { Crest } from '../components/Crest';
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
  const [purse, setPurse] = useState(120);
  const [maxSquad, setMaxSquad] = useState(15);
  const [mode, setMode] = useState<AuctionMode>('open');
  const [pool, setPool] = useState<PlayerPool>('mixed');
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

  const minCount = Math.max(2, (teamIdx ?? 0) + 1);

  const changeCount = (n: number) => setCount(Math.min(10, Math.max(minCount, n)));

  const update = (index: number, patch: Partial<Team>) => {
    setTeams((prev) => prev.map((t, i) => (i === index ? { ...t, ...patch } : t)));
  };

  const chooseTeam = (index: number) => {
    setTeamIdx(index);
    setTeams((prev) =>
      prev.map((t, i) => ({
        ...t,
        bot: i !== index,
        owner: i === index ? t.owner || cleanName : t.owner,
      })),
    );
    if (index + 1 > count) setCount(index + 1);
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

  const build = (): GameOptions | null => {
    const active = teams.slice(0, count).map((t, i) => ({ ...t, name: t.name.trim() || teamPreset(i).name }));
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
    if (active.every((t) => t.bot)) {
      setError('Keep at least one human team. Bots can fill the empty seats.');
      return null;
    }
    setError('');
    return { teams: active, purse, maxSquad, mode, showRatings, pool, bidTimer, botLevel };
  };

  const start = () => {
    if (teamIdx === null) return;
    const opts = build();
    if (!opts) return;
    const own = opts.teams[teamIdx];
    if (own) own.bot = false;
    if (own) own.owner = own.owner || cleanName;
    keepName(cleanName);
    onStart(opts);
  };

  const host = () => {
    if (teamIdx === null) return;
    const opts = build();
    if (!opts) return;
    const own = opts.teams[teamIdx];
    if (own) own.bot = false;
    if (own) own.owner = own.owner || cleanName;
    keepName(cleanName);
    onHost(opts, teamIdx);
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
        <div className="hero hero-stage">
          <div className="glow-orb one" />
          <div className="glow-orb two" />
          <div className="hero-kicker">Season 2026 · player auction</div>
          <h2>
            Run your own <span className="gold-text">IPL auction</span>.
          </h2>
          <p>Pick your team, bid in sets, then play a seeded season on real grounds.</p>
          <div className="hero-meta">
            <span>{PLAYERS.length} real players</span>
            <span>6 auction sets</span>
            <span>10 home grounds</span>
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

      <div className="step-track" aria-hidden={step === 'name'}>
        {(['name', 'team', 'rules'] as const).map((id, i) => {
          const order = ['name', 'team', 'rules'].indexOf(step);
          return (
            <div className={`step ${i <= order ? 'on' : ''}`} key={id}>
              <span className="step-num">{i + 1}</span>
              <span className="step-label">{id === 'name' ? 'You' : id === 'team' ? 'Team' : 'Rules'}</span>
            </div>
          );
        })}
      </div>

      {step === 'name' && (
        <div className="card onboard">
          <span className="eyebrow">Step 1 of 3</span>
          <h2 className="onboard-title">Who is bidding?</h2>
          <p className="small muted">Your name shows in the auction room and on the team sheet.</p>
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
          <button className="btn primary wide" disabled={!named} onClick={goTeam}>
            Continue
          </button>

          <div className="divider">
            <span>or join a friend's room</span>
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
            <button className="btn gold-outline" disabled={busy || !named || !codeReady} onClick={join}>
              {busy ? 'Joining…' : 'Join'}
            </button>
          </div>
          {!named && <p className="tiny muted" style={{ marginTop: 8 }}>Enter your name first. Then the host lets you pick a free team.</p>}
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

          <button className="btn primary wide start-btn" disabled={teamIdx === null} onClick={goRules}>
            {teamIdx === null ? 'Pick a team to continue' : `Continue with ${chosen?.name}`}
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

          <div className="card">
            <div className="section-title">Auction rules</div>
            <div className="field">
              <label>Player pool</label>
              <select value={pool} onChange={(e) => setPool(e.target.value as PlayerPool)}>
                <option value="mixed">All players — {playersForPool('mixed').length} (current stars and legends)</option>
                <option value="current">Current stars only — {playersForPool('current').length}</option>
                <option value="legends">IPL legends — {playersForPool('legends').length} (playing and retired greats)</option>
              </select>
              <div className="tiny muted" style={{ marginTop: 6 }}>
                {poolCount} players. Enough for {Math.min(10, maxTeamsForPool)} teams of 11, with {indianCount} Indian
                players.
              </div>
            </div>

            <div className="field">
              <label>Auction mode</label>
              <div className="option-grid">
                <button className={`option ${mode === 'open' ? 'active' : ''}`} onClick={() => setMode('open')}>
                  <div className="opt-title">Open bidding</div>
                  <div className="opt-sub">Teams raise the bid, 0.25 to 1 crore steps.</div>
                </button>
                <button className={`option ${mode === 'sealed' ? 'active' : ''}`} onClick={() => setMode('sealed')}>
                  <div className="opt-title">Sealed bids</div>
                  <div className="opt-sub">One hidden bid each. Highest wins.</div>
                </button>
              </div>
            </div>

            <div className="field">
              <label>Purse for each team (crore)</label>
              <div className="row">
                <input
                  type="range"
                  min={20}
                  max={300}
                  step={5}
                  value={purse}
                  onChange={(e) => setPurse(Number(e.target.value))}
                />
                <input
                  type="number"
                  min={10}
                  max={500}
                  value={purse}
                  onChange={(e) => setPurse(Number(e.target.value))}
                  style={{ width: 92, minHeight: 44, textAlign: 'right' }}
                />
              </div>
            </div>

            <div className="field">
              <label>Maximum squad size</label>
              <select value={maxSquad} onChange={(e) => setMaxSquad(Number(e.target.value))}>
                {[12, 13, 14, 15].map((n) => (
                  <option key={n} value={n}>
                    {n} players (minimum is {MIN_SQUAD})
                  </option>
                ))}
              </select>
              <div className="tiny muted" style={{ marginTop: 6 }}>
                With {maxSquad} players you can buy at most {maxOverseasFor(maxSquad)} overseas players, because
                every squad needs {MIN_INDIAN_SQUAD} Indian players.
              </div>
            </div>

            <div className="two-fields">
              <div className="field">
                <label>Bot strength</label>
                <select value={botLevel} onChange={(e) => setBotLevel(e.target.value as BotLevel)}>
                  {BOT_LEVELS.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Time after each bid</label>
                <select value={bidTimer} onChange={(e) => setBidTimer(Number(e.target.value))}>
                  {BID_TIMERS.map((n) => (
                    <option key={n} value={n}>
                      {n} seconds
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="tiny muted">
              {BOT_LEVELS.find((l) => l.id === botLevel)?.note} The clock restarts after every bid.
            </div>

            <div className="switch-row" style={{ marginTop: 12 }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: 14 }}>Show player ratings</div>
                <div className="muted small">Turn off for blind mode.</div>
              </div>
              <button
                className={`switch ${showRatings ? 'on' : ''}`}
                onClick={() => setShowRatings(!showRatings)}
                aria-label="Toggle player ratings"
              />
            </div>
          </div>

          <details className="card sheet">
            <summary>Teams · {count} in this auction</summary>
            <div className="field" style={{ marginTop: 12 }}>
              <label>Number of teams</label>
              <div className="stepper">
                <button onClick={() => changeCount(count - 1)} aria-label="Fewer teams">
                  −
                </button>
                <div className="value">{count}</div>
                <button onClick={() => changeCount(count + 1)} aria-label="More teams">
                  +
                </button>
              </div>
            </div>
            <div className="seat-actions">
              <span className="tiny muted">
                {teams.slice(0, count).filter((t) => t.bot).length} bot ·{' '}
                {count - teams.slice(0, count).filter((t) => t.bot).length} human
              </span>
            </div>
            <div className="bot-modes">
              <button
                className="bot-mode"
                onClick={() =>
                  setTeams((prev) =>
                    prev.map((t, i) => (i === teamIdx ? { ...t, bot: false } : i < count ? { ...t, bot: true } : t)),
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
              {teams.slice(0, count).map((team, i) => (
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
              ))}
            </div>
            <p className="tiny muted" style={{ marginTop: 10 }}>
              In an online room every team that a friend picks on their phone becomes human. You never pick for them.
            </p>
          </details>

          <details className="card sheet">
            <summary>Squad and XI rules</summary>
            <ul className="rule-list" style={{ marginTop: 12 }}>
              <li>Every squad has {MIN_SQUAD} to 15 players.</li>
              <li>
                At least {MIN_INDIAN_SQUAD} Indian players, and at most {maxOverseasFor(maxSquad)} overseas players in
                a {maxSquad}-player squad.
              </li>
              <li>Playing XI: 11 players, one wicketkeeper, {MIN_BOWLING_OPTIONS} bowling options, at most {MAX_OVERSEAS_XI} overseas.</li>
              <li>Every team also picks 1 impact player in {PICK_SECONDS / 60} minutes.</li>
              <li>Sets: Marquee, Batters, Wicketkeepers, All-rounders, Fast bowlers, Spinners. The host can skip a set.</li>
              <li>Each team plays the others home and away. The top two play the final.</li>
            </ul>
          </details>

          <details className="card sheet">
            <summary>How it works</summary>
            <p className="small muted" style={{ marginTop: 10 }}>
              Every team starts with {cr(purse)}. Base prices run from 0.5 to 2 crore. The game keeps 0.5 crore back
              for each player a team still needs. After the auction, short squads are filled from the unsold pool, then
              each team picks its XI and impact player. Finally the season runs and the awards are handed out.
            </p>
          </details>

          {error && (
            <div className="error" style={{ marginTop: 12 }}>
              {error}
            </div>
          )}

          <div className="start-actions">
            <button className="btn primary wide" onClick={start}>
              Start auction on this phone
            </button>
            <button className="btn gold-outline wide" onClick={host} disabled={busy}>
              {busy ? 'Opening the room…' : 'Host a room with friends'}
            </button>
            <div className="footer-note">
              {named ? `Playing as ${cleanName}. ` : ''}The auction order is drawn at random.
            </div>
          </div>
        </>
      )}
    </div>
  );
}
