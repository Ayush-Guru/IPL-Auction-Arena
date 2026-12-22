import { teamLogoUrl } from './Crest';

const TEAM_CODES = [/mumbai|\bmi\b/i, /chennai|\bcsk\b/i, /bengaluru|bangalore|\brcb\b/i, /kolkata|\bkkr\b/i, /delhi|\bdc\b/i, /rajasthan|\brr\b/i, /hyderabad|\bsrh\b/i, /punjab|\bpk\b/i, /gujarat|\bgt\b/i, /lucknow|\blsg\b/i];
const KIT_CODES = ['MI', 'CSK', 'RCB', 'KKR', 'DC', 'RR', 'SRH', 'PK', 'GT', 'LSG'];

export function TeamJersey({ name, className = '' }: { name: string; className?: string }) {
  const index = TEAM_CODES.findIndex((pattern) => pattern.test(name));
  if (index < 0) return null;
  const code = KIT_CODES[index];
  return <img className={`team-jersey ${className}`.trim()} src={`/images/team-kits/${code}.webp`} alt={`${name} custom jersey`} loading="lazy" />;
}

export function TeamLogo({ name, className = '' }: { name: string; className?: string }) {
  const src = teamLogoUrl(name);
  return src ? <img className={`team-logo-art ${className}`.trim()} src={src} alt={`${name} logo`} loading="lazy" /> : null;
}
