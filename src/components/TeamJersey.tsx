import { teamLogoUrl } from './Crest';
import { TEAM_ASSET_CODES } from '../data/arena-assets';
import { getJerseyOption, type JerseyOption } from '../lib/jersey-options';

const TEAM_CODES = [/mumbai|\bmi\b/i, /chennai|\bcsk\b/i, /bengaluru|bangalore|\brcb\b/i, /kolkata|\bkkr\b/i, /delhi|\bdc\b/i, /rajasthan|\brr\b/i, /hyderabad|\bsrh\b/i, /punjab|\bpk\b/i, /gujarat|\bgt\b/i, /lucknow|\blsg\b/i];


export function TeamJersey({ name, manager, className = '', variant }: { name: string; manager?: string; className?: string; variant?: JerseyOption }) {
  const index = TEAM_CODES.findIndex((pattern) => pattern.test(name));
  if (index < 0) return null;
  const teamCode = ['MI','CSK','RCB','KKR','DC','RR','SRH','PK','GT','LSG'][index];
  const selectedVariant = variant ?? getJerseyOption(teamCode);
  const jerseyUrl = selectedVariant === 'alternate'
    ? `/images/team-kits/alternate-clean/${teamCode}.webp`
    : `/assets/teams/${TEAM_ASSET_CODES[index]}-jersey.png`;
  const managerName = manager?.trim();
  return <span className={`team-jersey-wrap ${className}`.trim()} aria-label={`${name} ${selectedVariant === 'alternate' ? 'alternate' : 'home'} jersey${managerName ? `, manager ${managerName}` : ''}`}>
    {/* Hero art: eager load. `loading="lazy"` ki wajah se chhoti screen par
        (jab container clamp se sikudta tha) image kabhi load nahi hoti thi. */}
    <img className={`team-jersey team-jersey-art ${selectedVariant === 'alternate' ? 'team-jersey-alt' : ''}`} src={jerseyUrl} alt={`${name} ${selectedVariant === 'alternate' ? 'alternate ' : ''}jersey`} loading="eager" decoding="async" fetchPriority="high" />
    {managerName && <span className="jersey-manager-name">{managerName}</span>}
  </span>;
}

export function TeamLogo({ name, className = '' }: { name: string; className?: string }) {
  const src = teamLogoUrl(name);
  return src ? <img className={`team-logo-art ${className}`.trim()} src={src} alt={`${name} logo`} loading="lazy" /> : null;
}
