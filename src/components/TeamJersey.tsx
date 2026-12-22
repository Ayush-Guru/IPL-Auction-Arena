import { teamLogoUrl } from './Crest';
import { TEAM_ASSET_CODES } from '../data/arena-assets';

const TEAM_CODES = [/mumbai|\bmi\b/i, /chennai|\bcsk\b/i, /bengaluru|bangalore|\brcb\b/i, /kolkata|\bkkr\b/i, /delhi|\bdc\b/i, /rajasthan|\brr\b/i, /hyderabad|\bsrh\b/i, /punjab|\bpk\b/i, /gujarat|\bgt\b/i, /lucknow|\blsg\b/i];


export function TeamJersey({ name, manager, className = '' }: { name: string; manager?: string; className?: string }) {
  const index = TEAM_CODES.findIndex((pattern) => pattern.test(name));
  if (index < 0) return null;
  const jerseyUrl = `/assets/teams/${TEAM_ASSET_CODES[index]}-jersey.png`;
  const managerName = manager?.trim();
  return <span className={`team-jersey-wrap ${className}`.trim()} aria-label={`${name} jersey${managerName ? `, manager ${managerName}` : ''}`}>
    {jerseyUrl && <img className="team-jersey team-jersey-art" src={jerseyUrl} alt={`${name} jersey`} loading="lazy" />}
    {!jerseyUrl && <img className="team-jersey" src={`/images/team-kits/${['MI','CSK','RCB','KKR','DC','RR','SRH','PK','GT','LSG'][index]}.webp`} alt="" loading="lazy" />}
    {managerName && <span className="jersey-manager-name">{managerName}</span>}
  </span>;
}

export function TeamLogo({ name, className = '' }: { name: string; className?: string }) {
  const src = teamLogoUrl(name);
  return src ? <img className={`team-logo-art ${className}`.trim()} src={src} alt={`${name} logo`} loading="lazy" /> : null;
}
