import { useId, type CSSProperties } from 'react';

const SECTOR_COLORS: Record<string, string> = {
  MI: '#176296', CSK: '#a87413', RCB: '#a7283b', KKR: '#68418e', DC: '#2859a0',
  RR: '#a23d77', SRH: '#ad4b18', PK: '#9b3035', PBKS: '#9b3035', GT: '#246579', LSG: '#23847e',
};

export function wheelRotation(index: number, count: number) {
  return 360 * 5 - index * (360 / Math.max(1, count));
}

/** A fixed machined rim surrounds the independently rotating, indexed face. */
export function RouletteWheel({ labels, logos = [], rotation = 0, spinning = false }: {
  labels: string[]; logos?: (string | undefined)[]; rotation?: number; spinning?: boolean;
}) {
  const id = useId().replace(/:/g, '');
  const paint = (name: string) => `url(#${id}-${name})`;
  const step = 360 / Math.max(1, labels.length);
  const point = (angle: number, radius: number) => {
    const a = (angle - 90) * Math.PI / 180;
    return [120 + radius * Math.cos(a), 120 + radius * Math.sin(a)];
  };
  const sector = (i: number) => {
    const [a, b] = point(i * step - step / 2, 99);
    const [c, d] = point(i * step + step / 2 - .01, 99);
    return `M120 120 L${a} ${b} A99 99 0 ${step > 180 ? 1 : 0} 1 ${c} ${d} Z`;
  };
  return <div className={`roulette-disc ${spinning ? 'is-spinning' : ''}`} aria-hidden="true">
    <svg className="roulette-rim" viewBox="0 0 240 240">
      <defs>
        <linearGradient id={`${id}-gold`} x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#fff4c6"/><stop offset=".18" stopColor="#a86b2d"/><stop offset=".34" stopColor="#ffe6a0"/>
          <stop offset=".56" stopColor="#b77b32"/><stop offset=".75" stopColor="#5e351a"/><stop offset=".9" stopColor="#f9cb70"/><stop offset="1" stopColor="#fff2b8"/>
        </linearGradient>
        <radialGradient id={`${id}-hub`} cx=".32" cy=".24" r=".8"><stop stopColor="#fff6cc"/><stop offset=".45" stopColor="#d7a349"/><stop offset="1" stopColor="#70401e"/></radialGradient>
      </defs>
      <circle cx="120" cy="120" r="118" fill="#392519" stroke="#f5d18b" strokeWidth="1"/>
      <circle cx="120" cy="120" r="115" fill={paint('gold')}/>
      <circle cx="120" cy="120" r="109" fill="#211829" stroke="#8f642d" strokeWidth="2"/>
      <circle cx="120" cy="120" r="105" fill={paint('gold')}/>
      <circle cx="120" cy="120" r="100" fill="#151329" stroke="#fff0b2" strokeWidth="1.5"/>
      {Array.from({ length: 60 }, (_, i) => {
        const [x, y] = point(i * 6, 112);
        return <circle key={i} cx={x} cy={y} r={i % 5 === 0 ? 1.9 : .8} fill={i % 5 === 0 ? '#fff1b6' : '#55321a'}/>;
      })}
    </svg>
    <svg className="roulette-disc-face" viewBox="0 0 240 240" style={{ '--wheel-angle': `${rotation}deg` } as CSSProperties}>
      <defs>
        <linearGradient id={`${id}-blue`} x1="0" y1="0" x2="1" y2="1"><stop stopColor="#236b95"/><stop offset=".42" stopColor="#12344f"/><stop offset="1" stopColor="#091528"/></linearGradient>
        <linearGradient id={`${id}-violet`} x1="0" y1="0" x2="1" y2="1"><stop stopColor="#8866a8"/><stop offset=".4" stopColor="#493760"/><stop offset="1" stopColor="#1e1c37"/></linearGradient>
      </defs>
      {labels.map((label, i) => {
        const [x, y] = point(i * step, 76);
        return <g key={`${label}-${i}`}>
          <path d={sector(i)} fill={SECTOR_COLORS[label] ?? paint(i % 2 ? 'violet' : 'blue')} stroke="#e9c478" strokeWidth="1.5"/>
          <g transform={`rotate(${i * step} ${x} ${y})`}>
            {logos[i] ? <image href={logos[i]} x={x - 12} y={y - 17} width="24" height="24" preserveAspectRatio="xMidYMid meet"/> : null}
            <text x={x} y={y + (logos[i] ? 11 : 0)} textAnchor="middle" dominantBaseline="middle" fill="#fff1bd" fontSize={logos[i] ? 7 : 11} fontWeight="800">{label}</text>
          </g>
        </g>;
      })}
      <circle cx="120" cy="120" r="57" fill="#202039" stroke="#e4b968" strokeWidth="2"/>
      <circle cx="120" cy="120" r="51" fill="none" stroke="#a38652" strokeDasharray="1 4" strokeWidth="2"/>
      {Array.from({ length: 24 }, (_, i) => {
        const [x, y] = point(i * 15, 44);
        return <path key={i} d={`M120 120 L${x} ${y}`} stroke="#bc9956" strokeOpacity=".35"/>;
      })}
      <circle cx="120" cy="120" r="35" fill="#121727" stroke="#d6a957" strokeWidth="2"/>
      <circle cx="120" cy="120" r="26" fill={paint('hub')} stroke="#fff0b0" strokeWidth="2"/>
      <path d="M103 113l8 8 9-15 9 15 8-8-4 17h-26z M108 134h24" fill="#68431d" stroke="#fff2b9" strokeWidth="2" strokeLinejoin="round"/>
    </svg>
    <svg className="roulette-pointer" viewBox="0 0 32 40">
      <path d="M3 3h26l-4 13-9 21L7 16z" fill="#ad742e" stroke="#ffe7a8" strokeWidth="2"/>
      <path d="M7 5h18L16 30z" fill="#ffe18d"/><path d="M16 5v25l9-25z" fill="#c38b3a"/>
    </svg>
  </div>;
}
