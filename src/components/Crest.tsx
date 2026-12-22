import { useEffect, useState } from 'react';
import { TEAM_ASSETS } from '../data/arena-assets';

const TEAM_ALIASES: Array<[RegExp, string]> = [
  [/mumbai|\bmi\b/i, 'Mumbai Indians'],
  [/chennai|\bcsk\b/i, 'Chennai Super Kings'],
  [/bengaluru|bangalore|\brcb\b/i, 'Royal Challengers Bengaluru'],
  [/kolkata|\bkkr\b/i, 'Kolkata Knight Riders'],
  [/delhi|\bdc\b/i, 'Delhi Capitals'],
  [/rajasthan|\brr\b/i, 'Rajasthan Royals'],
  [/hyderabad|\bsrh\b|\bsh\b/i, 'Sunrisers Hyderabad'],
  [/punjab|\bpk\b/i, 'Punjab Kings'],
  [/gujarat|\bgt\b/i, 'Gujarat Titans'],
  [/lucknow|\blsg\b/i, 'Lucknow Super Giants'],
];

export function teamLogoUrl(name: string): string | undefined {
  const teamName = TEAM_ALIASES.find(([pattern]) => pattern.test(name))?.[1] ?? name;
  return TEAM_ASSETS[teamName];
}

function initialsFor(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return (words.length >= 3
    ? words.map((word) => word[0]).join('').slice(0, 3)
    : words.length === 2
      ? words[0][0] + words[1][0]
      : (words[0] ?? 'IPL').slice(0, 2)
  ).toUpperCase();
}

/** Team PNGs come from TEAM_ASSETS; broken/missing artwork falls back to a colored monogram crest. */
export function Crest({ name, color, size = 26 }: { name: string; color: string; size?: number }) {
  const src = teamLogoUrl(name);
  const [failed, setFailed] = useState(false);

  useEffect(() => setFailed(false), [src]);

  if (src && !failed) {
    return <img
      src={src}
      alt={`${name} logo`}
      className="crest crest-image"
      width={size}
      height={size}
      loading="lazy"
      onError={() => setFailed(true)}
      style={{ width: size, height: size, flex: '0 0 auto', objectFit: 'contain' }}
    />;
  }

  return <span
    className="crest-fallback"
    role="img"
    aria-label={`${name} crest`}
    style={{
      width: size,
      height: size,
      flex: '0 0 auto',
      display: 'inline-grid',
      placeItems: 'center',
      overflow: 'hidden',
      border: '1px solid #f5c45199',
      borderRadius: '50%',
      background: `radial-gradient(circle at 30% 20%, #ffffff55, transparent 55%), ${color}`,
      boxShadow: `0 0 12px ${color}66`,
      color: '#fff',
      fontSize: Math.max(9, size * 0.32),
      fontWeight: 900,
      lineHeight: 1,
      textShadow: '0 1px 3px #000',
    }}
  >{initialsFor(name)}</span>;
}
