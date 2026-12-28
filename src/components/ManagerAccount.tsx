import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { SupabaseClient, User } from '@supabase/supabase-js';
import { addCampaign, emptyProfile, readGuestProfile, writeGuestProfile, type CampaignRecord, type ManagerProfile } from '../lib/manager-profile';
import { useModalFocus } from './useModalFocus';
import { Crest } from './Crest';
import { ConfirmDialog } from './ConfirmDialog';
import { ARENA_ASSETS } from '../data/arena-assets';
import { TEAM_PRESETS } from '../data/teams';
import { loadCareer } from '../lib/career';

const url = import.meta.env.VITE_SUPABASE_URL || 'https://hhricvzlgyseflrjnvfr.supabase.co';
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_TTscIS2PT59XRX9bePBF8A_k6vMEpcB';
let clientPromise: Promise<SupabaseClient> | null = null;
const cloudConfigured = !String(url).includes('your-project') && !String(key).includes('your-publishable');
function cloud() {
  if (!cloudConfigured) return null;
  return clientPromise ??= import('@supabase/supabase-js').then(({ createClient }) => createClient(url, key));
}
const PROFILE_FIELD = 'guru_manager_profile_v1';
const PROFILE_TABLE = 'manager_profiles';
function savedDisplayName() {
  try { return localStorage.getItem('ipl-auction-name')?.trim() ?? ''; } catch { return ''; }
}
function fromValue(value: unknown): ManagerProfile {
  if (!value || typeof value !== 'object') return emptyProfile();
  const p = value as Partial<ManagerProfile>;
  return p.totals && Array.isArray(p.records) && Array.isArray(p.seen)
    ? { ...emptyProfile(), ...p, totals: { ...emptyProfile().totals, ...p.totals }, gameHistory: Array.isArray(p.gameHistory) ? p.gameHistory : [], modes: p.modes ?? {} }
    : emptyProfile();
}
function fromUser(user: User): ManagerProfile {
  return fromValue(user.user_metadata?.[PROFILE_FIELD]);
}
function pendingKey(id: string) { return `guru-pending-campaigns-${id}`; }
function pending(id: string): CampaignRecord[] {
  try { const value = JSON.parse(localStorage.getItem(pendingKey(id)) ?? '[]'); return Array.isArray(value) ? value : []; } catch { return []; }
}
function setPending(id: string, records: CampaignRecord[]) {
  try { localStorage.setItem(pendingKey(id), JSON.stringify(records)); } catch { /* optional storage */ }
}
function cachedProfile(id: string): ManagerProfile | null {
  try { const value = localStorage.getItem(`guru-manager-cache-${id}`); return value ? fromValue(JSON.parse(value)) : null; }
  catch { return null; }
}
function cacheProfile(id: string, profile: ManagerProfile) {
  try { localStorage.setItem(`guru-manager-cache-${id}`, JSON.stringify(profile)); } catch { /* optional storage */ }
}

type Account = {
  profile: ManagerProfile; user: User | null; configured: boolean; message: string;
  open: () => void; close: () => void; record: (r: CampaignRecord) => void;
  save: (patch: Pick<ManagerProfile, 'name' | 'avatar' | 'favouriteTeam'>) => void;
  signIn: () => void; signOut: () => void; importGuest: () => void; clearHistory: () => void;
};
const Context = createContext<Account | null>(null);
export function useManagerAccount() { const ctx = useContext(Context); if (!ctx) throw new Error('Manager account unavailable'); return ctx; }

export function ManagerAccountProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState(readGuestProfile);
  const [opened, setOpened] = useState(false);
  const [message, setMessage] = useState('');
  const userRef = useRef<User | null>(null);
  const profileRef = useRef(profile);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const show = (p: ManagerProfile) => { profileRef.current = p; setProfile(p); };
  const accept = useCallback((next: User | null) => {
    userRef.current = next; setUser(next);
    const base = next ? cachedProfile(next.id) ?? fromUser(next) : readGuestProfile();
    const merged = next ? pending(next.id).reduce(addCampaign, base) : base;
    profileRef.current = merged; setProfile(merged);
  }, []);
  const persist = useCallback((id: string, change: (p: ManagerProfile) => ManagerProfile): Promise<boolean> => {
    let saved = false;
    queue.current = queue.current.catch(() => {}).then(async () => {
      const connection = cloud();
      if (!connection || userRef.current?.id !== id) return;
      const api = await connection;
      const { data, error } = await api.auth.getUser();
      if (error || data.user?.id !== id) throw error ?? new Error('Please sign in again.');
      const { data: row, error: readError } = await api.from(PROFILE_TABLE).select('profile').eq('id', id).maybeSingle();
      if (readError) throw readError;
      const next = change(row ? fromValue(row.profile) : fromUser(data.user));
      const result = await api.from(PROFILE_TABLE).upsert({ id, profile: next, updated_at: new Date().toISOString() });
      if (result.error) throw result.error;
      if (userRef.current?.id === id) { show(next); cacheProfile(id, next); setMessage('Profile saved to your account.'); saved = true; }
    }).catch(() => setMessage('Cloud save unavailable. Pending campaigns will retry when you sign in again.'));
    return queue.current.then(() => saved);
  }, []);
  useEffect(() => {
    const connection = cloud();
    if (!connection) return;
    let disposed = false; let unsubscribe: (() => void) | undefined;
    void connection.then(api => {
      if (disposed) return;
      const { data } = api.auth.onAuthStateChange((_event, session) => {
        if (disposed) return;
        const next = session?.user ?? null;
        if (userRef.current?.id !== next?.id || !next) accept(next);
        else { userRef.current = next; setUser(next); }
        if (next) window.setTimeout(async () => {
          const connection = cloud(); if (!connection) return;
          try {
            const api = await connection;
            const { data: row, error } = await api.from(PROFILE_TABLE).select('profile').eq('id', next.id).maybeSingle();
            if (disposed || userRef.current?.id !== next.id) return;
            if (error) { setMessage('Enable the manager profile database migration to turn on cloud saves.'); return; }
            const loaded = row ? fromValue(row.profile) : cachedProfile(next.id) ?? fromUser(next);
            show(loaded); cacheProfile(next.id, loaded);
            const waiting = pending(next.id);
            if (waiting.length) void persist(next.id, p => waiting.reduce(addCampaign, p)).then(saved => {
              if (!saved) return;
              const confirmed = profileRef.current.seen;
              setPending(next.id, pending(next.id).filter(r => !confirmed.includes(r.id)));
            });
          } catch { if (!disposed) setMessage('Could not load your cloud profile. Guest play is available.'); }
        }, 0);
      });
      unsubscribe = () => data.subscription.unsubscribe();
      void api.auth.getSession().then(({ data: session }) => { if (!disposed && !userRef.current) accept(session.session?.user ?? null); });
    }).catch(() => setMessage('Could not connect to account service. Guest play is available.'));
    return () => { disposed = true; unsubscribe?.(); };
  }, [accept, persist]);
  const record = (r: CampaignRecord) => {
    const current = profileRef.current;
    if (current.seen.includes(r.id)) return;
    const next = addCampaign(current, r); show(next);
    const id = userRef.current?.id;
    if (!id) { writeGuestProfile(next); return; }
    cacheProfile(id, next);
    setPending(id, [...pending(id).filter(x => x.id !== r.id), r]);
    void persist(id, p => addCampaign(p, r)).then(saved => {
      if (!saved) return;
      setPending(id, pending(id).filter(x => !profileRef.current.seen.includes(x.id)));
    });
  };
  const save = (patch: Pick<ManagerProfile, 'name' | 'avatar' | 'favouriteTeam'>) => {
    const next = { ...profileRef.current, ...patch }; show(next);
    const id = userRef.current?.id;
    if (id) { cacheProfile(id, next); void persist(id, p => ({ ...p, ...patch })); }
    else { writeGuestProfile(next); setMessage('Guest profile saved on this device.'); }
  };
  const signIn = () => {
    const connection = cloud();
    if (!connection) { setMessage('Google sign-in needs the Supabase project configuration.'); return; }
    setMessage('Opening Google sign-in…');
    void connection.then(api => api.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: `${window.location.origin}${window.location.pathname}` } }))
      .then(({ error }) => { if (error) setMessage(error.message); }).catch(() => setMessage('Sign-in could not start. Please try again.'));
  };
  const signOut = () => {
    const connection = cloud();
    if (connection) void connection.then(api => api.auth.signOut()).then(({ error }) => { if (error) setMessage(error.message); else { accept(null); setMessage('Signed out.'); } });
  };
  const clearHistory = () => {
    const id = userRef.current?.id;
    if (!id) { const fresh = emptyProfile(); show(fresh); writeGuestProfile(fresh); setMessage('Guest history cleared from this device.'); return; }
    const connection = cloud();
    if (!connection) return;
    setMessage('Clearing saved game history…');
    void connection.then(api => api.from(PROFILE_TABLE).delete().eq('id', id)).then(({ error }) => {
      if (error) { setMessage('Could not clear the cloud profile.'); return; }
      const fresh = { ...emptyProfile(), name: profileRef.current.name, favouriteTeam: profileRef.current.favouriteTeam, avatar: profileRef.current.avatar };
      show(fresh); cacheProfile(id, fresh); setPending(id, []); setMessage('Saved campaigns and match history cleared. Sign-in remains active.');
    }).catch(() => setMessage('Could not connect to your account to clear profile data.'));
  };
  const importGuest = () => {
    const id = userRef.current?.id; if (!id) return;
    const guest = readGuestProfile();
    const records = guest.records.filter(r => !profileRef.current.seen.includes(r.id));
    const next = records.reduce(addCampaign, profileRef.current); show(next); cacheProfile(id, next);
    setPending(id, [...pending(id), ...records]);
    void persist(id, p => records.reduce(addCampaign, p)).then(saved => {
      if (saved) setPending(id, pending(id).filter(r => !profileRef.current.seen.includes(r.id)));
    });
  };
  const value: Account = { profile, user, configured: cloudConfigured, message, record, save, signIn, signOut, importGuest, clearHistory,
    open: () => { setMessage(''); setOpened(true); }, close: () => setOpened(false) };
  return <Context.Provider value={value}>{children}{opened && <AccountDialog onClose={value.close} />}</Context.Provider>;
}

export function AccountButton({ compact = false }: { compact?: boolean }) {
  const account = useManagerAccount();
  return <button type="button" className={`account-trigger ${compact ? 'account-trigger--compact' : ''}`} onClick={account.open} aria-label="Manager profile and career vault" title="Manager profile and career vault">♙ <span>{account.user ? 'Profile' : 'Sign in'}</span></button>;
}

function AccountDialog({ onClose }: { onClose: () => void }) {
  const account = useManagerAccount(); const focus = useModalFocus(onClose);
  const [confirmClear, setConfirmClear] = useState(false);
  const [tab, setTab] = useState<'profile' | 'career'>('profile');
  const displayName = account.profile.name || savedDisplayName() || 'Manager';
  const [name, setName] = useState(displayName);
  const [team, setTeam] = useState(account.profile.favouriteTeam);
  const [avatar, setAvatar] = useState(account.profile.avatar);
  const p = account.profile, t = p.totals;
  const favouriteIndex = ARENA_ASSETS.teams.findIndex(item => item.code === p.favouriteTeam);
  const favourite = favouriteIndex >= 0 ? TEAM_PRESETS[favouriteIndex] : undefined;
  const rate = t.matches ? Math.round(t.wins * 100 / t.matches) : 0;
  useEffect(() => { setName(account.profile.name || savedDisplayName()); }, [account.profile.name]);
  return <>{createPortal(<div className="command-drawer-backdrop" onClick={onClose}><div className="command-drawer account-dialog" ref={focus} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Manager profile" onClick={e => e.stopPropagation()}>
    <header><h2>Manager profile</h2><button type="button" onClick={onClose} aria-label="Close profile">×</button></header>
    <nav className="account-tabs" role="tablist" aria-label="Manager profile sections">
      <button type="button" role="tab" aria-selected={tab === 'profile'} className={tab === 'profile' ? 'active' : ''} onClick={() => setTab('profile')}>Profile</button>
      <button type="button" role="tab" aria-selected={tab === 'career'} className={tab === 'career' ? 'active' : ''} onClick={() => setTab('career')}>Career vault</button>
    </nav>
    <div className="command-drawer-body account-content">
      {tab === 'profile' ? <>
      <div className="account-banner"><span>{p.avatar === 'bolt' ? 'ϟ' : p.avatar === 'star' ? '★' : '♛'}</span><Crest name={favourite?.name ?? p.favouriteTeam} color={favourite?.color ?? '#dcb760'} size={46}/><div><small>{account.user ? 'CLOUD MANAGER' : 'GUEST MANAGER'}</small><h3>{displayName}</h3><b>{favourite?.name ?? p.favouriteTeam}</b></div></div>
      {!account.user && <div className="account-box"><p>Sign in to keep your profile across devices.</p><button type="button" className="btn primary" onClick={account.signIn} disabled={!account.configured}>Continue with Google</button>{!account.configured && <small>Cloud sign-in is not configured on this build. Guest progress stays on this device.</small>}</div>}
      <div className="career-stats">{[['Campaigns', t.campaigns], ['Match wins', t.wins], ['Win rate', `${rate}%`], ['Trophies', t.trophies], ['Best title streak', t.bestStreak], ['Matches', t.matches]].map(([label, value]) => <div key={label}><small>{label}</small><b>{value}</b></div>)}</div>
      <form className="account-box" onSubmit={e => { e.preventDefault(); account.save({ name: name.trim() || 'Manager', favouriteTeam: team, avatar }); }}>
        <label>Display name<input value={name} maxLength={24} onChange={e => setName(e.target.value)} placeholder="Manager name" /></label>
        <label>Favourite team<select value={team} onChange={e => setTeam(e.target.value)}>{['CSK','MI','RCB','KKR','DC','RR','SRH','PK','GT','LSG'].map(code => <option key={code}>{code}</option>)}</select></label>
        <label>Avatar<select value={avatar} onChange={e => setAvatar(e.target.value)}><option value="crown">Crown</option><option value="bolt">Lightning</option><option value="star">Star</option></select></label>
        <button className="btn gold-outline" type="submit">Save profile</button>
      </form>
      <div className="account-box"><h3>Mode records</h3>{(['open','sealed','duel','draft','roulette'] as const).map(mode => <div className="account-line" key={mode}><span>{({open:'Open Bid',sealed:'Blind Bid',duel:'Face Off',draft:'Keep or Give',roulette:'Roulette'})[mode]}</span><b>{p.modes[mode]?.won ?? 0} / {p.modes[mode]?.played ?? 0} campaigns</b></div>)}</div>
      <div className="account-box"><h3>Recent campaigns</h3>{p.records.length ? p.records.map(r => <article key={r.id}><b>{r.team} {r.champion ? '🏆' : ''}</b><small>{new Date(r.date).toLocaleDateString()} · {r.mode} · {r.wins}/{r.matches} wins</small><details><summary>Squad &amp; awards</summary><p>{r.squad.join(' · ')}</p><p>{r.awards.join(' · ') || 'No awards'}</p><small>Spent ₹{r.spend.toFixed(2)} Cr</small></details></article>) : <p>Complete a campaign to see your history here.</p>}</div>
      {p.gameHistory.length > 0 && <div className="account-box"><h3>Match history · recent {Math.min(p.gameHistory.length, 100)}</h3>{p.gameHistory.slice(0, 20).map(game => <article key={game.id}>
        <b>{game.team} vs {game.opponent}</b><small>{new Date(game.date).toLocaleDateString()} · {game.mode} · {game.result.toUpperCase()}</small>
        <small>{game.scores} · {game.outcome}</small><small>Player of the match · {game.potm}</small>
      </article>)}</div>}
      {account.user && <div className="account-box"><button className="btn ghost" onClick={account.importGuest}>Import this device’s guest campaigns</button><button className="btn ghost account-clear" onClick={() => setConfirmClear(true)}>Clear saved game history</button><button className="btn ghost" onClick={account.signOut}>Sign out</button><small>Your Google account remains active after clearing game history.</small></div>}
      {!account.user && p.records.length > 0 && <div className="account-box"><button className="btn ghost account-clear" type="button" onClick={() => setConfirmClear(true)}>Clear guest game history</button><small>Removes campaign records from this device.</small></div>}
      </> : <CareerVaultTab />}
      {account.message && <p role="status">{account.message}</p>}
    </div>
  </div></div>, document.body)}
    {confirmClear && <ConfirmDialog title="Clear saved game history?" message={account.user ? 'This removes saved campaigns and match history from your account. Your sign-in remains active.' : 'This removes campaign records saved on this device.'} action="Clear history" onClose={() => setConfirmClear(false)} onConfirm={() => { setConfirmClear(false); account.clearHistory(); }} />}
  </>;
}

function CareerVaultTab() {
  const entries = loadCareer();
  const wins = entries.reduce((sum, entry) => sum + entry.wins, 0);
  const trophies = entries.filter((entry) => entry.champion).length;
  return <section className="career-vault-tab">
    <div className="career-intro"><span>MANAGER RECORD</span><h3>Career vault</h3><p>Completed campaigns saved on this device.</p></div>
    <div className="career-stats">{[['Seasons', entries.length], ['Wins', wins], ['Trophies', trophies]].map(([label, value]) => <div key={label}><small>{label}</small><b>{value}</b></div>)}</div>
    {entries.length ? <div className="career-list">{entries.map(entry => <article key={entry.id}>
      <div><strong>{entry.team}</strong><small>{entry.manager} · {entry.wins}/{entry.matches} wins</small></div>
      <div className="career-badges">{entry.awards.map(award => <span key={award}>{award}</span>)}</div>
      {entry.biggestSigning && <small>Top signing · {entry.biggestSigning}</small>}
    </article>)}</div> : <p className="career-empty">Finish a season to unlock your first campaign record and achievements.</p>}
  </section>;
}
