const TEAM_LOGOS: Array<[RegExp, string]> = [
  [/mumbai|\bmi\b/i, 'MI'], [/chennai|\bcsk\b/i, 'CSK'], [/bengaluru|bangalore|\brcb\b/i, 'RCB'],
  [/kolkata|\bkkr\b/i, 'KKR'], [/delhi|\bdc\b/i, 'DC'], [/rajasthan|\brr\b/i, 'RR'],
  [/hyderabad|\bsrh\b/i, 'SRH'], [/punjab|\bpk\b/i, 'PK'], [/gujarat|\bgt\b/i, 'GT'], [/lucknow|\blsg\b/i, 'LSG'],
];

export function teamLogoUrl(name: string): string | undefined {
  const code = TEAM_LOGOS.find(([pattern]) => pattern.test(name))?.[1];
  return code ? `/images/team-logos/${code}.webp` : undefined;
}

/** Uploaded franchise logos, with the original monogram crest as a safe fallback. */
export function Crest({ name, color, size = 26 }: { name: string; color: string; size?: number }) {
  const logo = teamLogoUrl(name);
  if (logo) return <img src={logo} alt={`${name} logo`} className="crest crest-image" width={size} height={size} loading="lazy" style={{ width: size, height: size, flex: '0 0 auto', objectFit: 'contain' }} />;
  const words = name.trim().split(/\s+/).filter(Boolean);
  const initials = (words.length >= 3 ? words.map((w) => w[0]).join('').slice(0, 3) : words.length === 2 ? words[0][0] + words[1][0] : (words[0] ?? 'IPL').slice(0, 2)).toUpperCase();
  const id = `crest-${color.replace('#', '')}-${words.join('').length}`;
  return <svg width={size} height={size * 1.1} viewBox="0 0 40 44" aria-hidden="true" className="crest" style={{ flex: '0 0 auto' }}>
    <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={color} /><stop offset="100%" stopColor="#070c1f" /></linearGradient></defs>
    <path d="M20 1.5 38.5 7v17.5c0 8.6-8.2 15-18.5 18.5C9.7 39.5 1.5 33.1 1.5 24.5V7Z" fill={`url(#${id})`} />
    <path d="M20 1.5 38.5 7v17.5c0 8.6-8.2 15-18.5 18.5C9.7 39.5 1.5 33.1 1.5 24.5V7Z" fill="none" stroke="#f2c14e" strokeOpacity="0.55" strokeWidth="1.4" />
    <path d="M20 4.5 35.5 9v15c0 7.2-7 12.6-15.5 15.6C11.5 36.6 4.5 31.2 4.5 24V9Z" fill="#050a1c" opacity="0.28" />
    <text x="20" y="26" textAnchor="middle" fontFamily="Georgia, 'Times New Roman', serif" fontWeight="700" fontSize={initials.length > 2 ? 9.5 : 12} fill="#fffdf6" letterSpacing="0.5">{initials}</text>
  </svg>;
}
