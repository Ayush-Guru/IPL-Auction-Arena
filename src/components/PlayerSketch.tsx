import type { Player } from '../types';
import { lookFor } from '../data/looks';

const SKIN = ['#e9c4a2', '#dcab7f', '#c78d5f', '#ac7448', '#8f5a37', '#72452a', '#56331f'];
const SHADE = ['#c99a76', '#bd8a60', '#a56f45', '#8c5a34', '#734427', '#5a351e', '#402514'];
const HAIR = ['#171416', '#241a16', '#33231a', '#0f0e11', '#3d2c1f', '#4a382a'];
const INK = '#1d140d';
const GOLD = '#e3c179';
const GOLD_DARK = '#bd9750';

const KIT: Record<string, { main: string; dark: string; trim: string }> = {
  India: { main: '#2f5fd0', dark: '#1b3a86', trim: '#f0c65a' },
  Australia: { main: '#e5b81e', dark: '#8f6f08', trim: '#0d6b3c' },
  England: { main: '#c8102e', dark: '#7d0a1d', trim: '#f4ece1' },
  'South Africa': { main: '#0f8a48', dark: '#075c2f', trim: '#f0c65a' },
  'New Zealand': { main: '#2b2b33', dark: '#141419', trim: '#d9d9d9' },
  Pakistan: { main: '#14713f', dark: '#0a4a29', trim: '#f4ece1' },
  'West Indies': { main: '#8a1f3f', dark: '#5a1028', trim: '#f0c65a' },
  'Sri Lanka': { main: '#2050a8', dark: '#123570', trim: '#f0c65a' },
  Afghanistan: { main: '#1d5fa8', dark: '#103c70', trim: '#d3202a' },
  Bangladesh: { main: '#0f6b3a', dark: '#084424', trim: '#d3202a' },
  Ireland: { main: '#168245', dark: '#09532d', trim: '#f6b665' },
  Zimbabwe: { main: '#c63831', dark: '#7c1c1b', trim: '#f4d074' },
  Nepal: { main: '#234da4', dark: '#142b68', trim: '#d84745' },
  Netherlands: { main: '#eb811d', dark: '#aa4e13', trim: '#223d78' },
  Namibia: { main: '#357ab6', dark: '#174676', trim: '#d94345' },
};

/** The jersey colour for a player's country, so cards can match the artwork. */
export function kitColor(country: string): string {
  return (KIT[country] ?? { main: '#2a3f7a', dark: '#17264d', trim: '#f0c65a' }).main;
}

function hashOf(text: string): number {
  let h = 7;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) % 1000003;
  return h;
}

/**
 * An ink-and-watercolour caricature, drawn from the player's own data. Known
 * players get hand-set features; everyone else gets a stable face from the
 * name. Same player, same face, on every screen.
 */
export function PlayerSketch({
  player,
  size = 104,
  flat = false,
}: {
  player: Player;
  size?: number;
  flat?: boolean;
}) {
  const look = lookFor(player.id.replace(/-ipl$/, ''));
  const h = hashOf(player.name);
  const skin = SKIN[look.skin ?? h % SKIN.length];
  const shade = SHADE[look.skin ?? h % SHADE.length];
  const hair = HAIR[look.hairColor ?? (h >> 3) % HAIR.length];
  const hairStyle = look.hair ?? Math.floor(h / 7) % 6;
  const beard = look.beard ?? Math.floor(h / 5) % 5;
  const gear = look.gear ?? Math.floor(h / 13) % 4;
  const smile = look.smile ?? Math.floor(h / 17) % 3;
  const long = look.long ?? (hairStyle === 2 || hairStyle === 5);
  const bald = look.bald ?? false;
  const turban = look.turban ?? false;
  const moustache = look.moustache ?? false;
  const face = look.face ?? 0;
  const kit = KIT[player.country] ?? { main: '#2a3f7a', dark: '#17264d', trim: '#f0c65a' };
  const ids = `p${h}`;

  const rx = face === 1 ? 19.6 : face === 2 ? 22.6 : 21.4;
  const ry = face === 1 ? 27 : face === 2 ? 24.4 : 25.6;

  return (
    <svg
      className={`sketch ${size < 50 ? 'sm' : ''} ${flat ? 'flat' : ''}`}
      width={size}
      height={size}
      viewBox="0 0 120 120"
      role="img"
      aria-label={`Ink caricature of ${player.name}`}
    >
      <defs>
        <linearGradient id={`bg-${ids}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#16264f" />
          <stop offset="100%" stopColor="#0a1330" />
        </linearGradient>
        <linearGradient id={`gold-${ids}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#f0d79a" />
          <stop offset="55%" stopColor={GOLD} />
          <stop offset="100%" stopColor={GOLD_DARK} />
        </linearGradient>
        <linearGradient id={`cap-${ids}`} x1="0" y1="0" x2="0.7" y2="1"><stop offset="0%" stopColor={kit.main}/><stop offset="100%" stopColor={kit.dark}/></linearGradient>
        <linearGradient id={`shirt-${ids}`} x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0%" stopColor={kit.main} />
          <stop offset="100%" stopColor={kit.dark} />
        </linearGradient>
        <linearGradient id={`skin-${ids}`} x1="0" y1="0" x2="0.3" y2="1">
          <stop offset="0%" stopColor={skin} />
          <stop offset="100%" stopColor={shade} stopOpacity="0.72" />
        </linearGradient>
        <clipPath id={`face-${ids}`}>
          <ellipse cx="60" cy="51" rx={rx} ry={ry} />
        </clipPath>
        <clipPath id={`hair-${ids}`}>
          <ellipse cx="60" cy="34" rx="27" ry="21" />
        </clipPath>
        <radialGradient id={`glow-${ids}`} cx="0.5" cy="0.42" r="0.5">
          <stop offset="0%" stopColor="#ffd998" stopOpacity="0.62" />
          <stop offset="55%" stopColor={GOLD} stopOpacity="0.22" />
          <stop offset="100%" stopColor={GOLD} stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`vignette-${ids}`} cx="0.5" cy="0.45" r="0.72">
          <stop offset="55%" stopColor="#04081a" stopOpacity="0" />
          <stop offset="100%" stopColor="#03060f" stopOpacity="0.85" />
        </radialGradient>
        <radialGradient id={`iris-${ids}`} cx="0.4" cy="0.35" r="0.7">
          <stop offset="0%" stopColor="#7a5230" />
          <stop offset="60%" stopColor="#4a2c18" />
          <stop offset="100%" stopColor="#1a0f08" />
        </radialGradient>
        <linearGradient id={`hairSheen-${ids}`} x1="0" y1="0" x2="0.6" y2="1">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
        <filter id={`soft-${ids}`} x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="2.6" />
        </filter>
        <filter id={`soft2-${ids}`} x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="1.1" />
        </filter>
        <filter id={`grain-${ids}`} x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" stitchTiles="stitch" />
          <feColorMatrix type="saturate" values="0" />
        </filter>
      </defs>

      <rect width="120" height="120" rx="16" fill={`url(#bg-${ids})`} />
      {!flat && (
        <g opacity="0.05" fill="#ffffff">
          <circle cx="18" cy="20" r="1.2" />
          <circle cx="98" cy="16" r="1" />
          <circle cx="106" cy="70" r="1.4" />
          <circle cx="14" cy="86" r="1" />
          <circle cx="88" cy="104" r="1.2" />
          <circle cx="30" cy="108" r="1" />
        </g>
      )}

      {/* soft studio light behind the head, so the portrait reads like a photo */}
      <ellipse cx="60" cy="50" rx="47" ry="46" fill={`url(#glow-${ids})`} />
      <circle cx="60" cy="52" r="39" fill={`url(#gold-${ids})`} opacity="0.22" />
      <circle cx="58" cy="48" r="33" fill="#fff3d0" opacity="0.1" />
      <path d="M31 64c-3-14 5-31 21-39" fill="none" stroke="#ffffff" strokeOpacity="0.16" strokeWidth="3" strokeLinecap="round" filter={`url(#soft2-${ids})`} />
      <circle cx="60" cy="52" r="39" fill="none" stroke="#f7e6b8" strokeOpacity="0.22" strokeWidth="1" />

      {/* long hair behind the shoulders */}
      {long && !bald && (
        <path
          d="M39 43c-3 17-4 30-1 40 3-6 6-9 8-11zm42 0c3 17 4 30 1 40-3-6-6-9-8-11z"
          fill={hair}
          stroke={INK}
          strokeWidth="1.1"
          strokeLinejoin="round"
        />
      )}

      {/* shoulders and jersey */}
      <path
        d="M8 120c1-24 18-38 41-41l11 9 11-9c23 3 40 17 41 41z"
        fill={`url(#shirt-${ids})`}
        stroke={INK}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path d="M14 118c2-19 12-32 28-39" fill="none" stroke="#ffffff" strokeOpacity="0.16" strokeWidth="5" filter={`url(#soft-${ids})`} />
      <path d="M106 118c-2-19-12-32-28-39" fill="none" stroke="#000000" strokeOpacity="0.16" strokeWidth="6" filter={`url(#soft-${ids})`} />
      <path d="M49 79l11 12 11-12" fill="none" stroke={kit.trim} strokeWidth="3.4" strokeLinejoin="round" />
      <path d="M49 79l11 12 11-12" fill="none" stroke={INK} strokeWidth="1" strokeOpacity="0.55" />
      <path d="M17 120c1-14 7-24 17-31" fill="none" stroke={kit.trim} strokeWidth="2" opacity="0.85" />
      <path d="M103 120c-1-14-7-24-17-31" fill="none" stroke={kit.trim} strokeWidth="2" opacity="0.85" />
      <path d="M38 120c1-13 4-22 10-29" fill="none" stroke="#ffffff" strokeOpacity="0.14" strokeWidth="3" />
      <path d="M84 120c-1-13-4-22-10-29" fill="none" stroke="#000000" strokeOpacity="0.22" strokeWidth="3" />
      <circle cx="86" cy="106" r="6.5" fill="none" stroke={kit.trim} strokeWidth="1.1" opacity="0.75" />
      <path d="M83 107c2-3 5-3 6 0" fill="none" stroke={kit.trim} strokeWidth="1" opacity="0.75" />

      {/* neck */}
      <ellipse cx="60" cy="77" rx="14" ry="6" fill={shade} opacity="0.5" filter={`url(#soft2-${ids})`} />
      <path d="M51 72h18v15c0 5-4 8-9 8s-9-3-9-8z" fill={skin} stroke="#2a1a10" strokeOpacity="0.85" strokeWidth="1" />
      <path d="M51 74c6 3 12 3 18 0v6c-6 3-12 3-18 0z" fill={shade} opacity="0.55" />
      <path d="M55 82c4 2 6 3 10 3" stroke={shade} strokeWidth="1.4" fill="none" opacity="0.8" />

      {/* ears */}
      <ellipse cx="38.5" cy="54" rx="4.6" ry="6" fill={skin} stroke={INK} strokeWidth="1.3" />
      <ellipse cx="81.5" cy="54" rx="4.6" ry="6" fill={skin} stroke={INK} strokeWidth="1.3" />
      <path d="M37 52c-1 2-1 4 0 6M83 52c1 2 1 4 0 6" stroke={shade} strokeWidth="1.1" fill="none" />

      {/* face */}
      <ellipse cx="60" cy="51" rx={rx} ry={ry} fill={`url(#skin-${ids})`} stroke="#2a1a10" strokeOpacity="0.85" strokeWidth="1.1" />
      <g clipPath={`url(#face-${ids})`}>
        {/* soft light from the top left, shadow on the right cheek and jaw */}
        <ellipse cx="50" cy="44" rx="15" ry="14" fill="#ffffff" opacity="0.14" filter={`url(#soft-${ids})`} />
        <ellipse cx="70" cy="66" rx="14" ry="12" fill={shade} opacity="0.34" filter={`url(#soft-${ids})`} />
        <ellipse cx="41" cy="58" rx="6" ry="12" fill={shade} opacity="0.22" filter={`url(#soft-${ids})`} />
        <ellipse cx="60" cy="76" rx="16" ry="8" fill={shade} opacity="0.32" filter={`url(#soft-${ids})`} />
        <ellipse cx="45" cy="50" rx="7" ry="5" fill={shade} opacity="0.25" filter={`url(#soft2-${ids})`} />
        <ellipse cx="75" cy="50" rx="7" ry="5" fill={shade} opacity="0.25" filter={`url(#soft2-${ids})`} />
        <ellipse cx="49" cy="58" rx="9" ry="7" fill="#ffffff" opacity="0.1" />
        <ellipse cx="71" cy="58" rx="9" ry="7" fill="#ffffff" opacity="0.07" />
        <ellipse cx="60" cy="66" rx="12" ry="7" fill={shade} opacity="0.24" />
        <path d="M38 46c3-10 11-17 22-17s19 7 22 17c-6-7-13-10-22-10s-16 3-22 10z" fill={shade} opacity="0.22" />
        <ellipse cx="80" cy="62" rx="6" ry="9" fill={shade} opacity="0.22" />
        <path d="M78 33c8 13 6 32-3 43" stroke="#321d13" strokeOpacity="0.16" strokeWidth="4" fill="none" filter={`url(#soft2-${ids})`} />
        {(gear === 0 || gear === 1 || turban) && <ellipse cx="60" cy="40" rx="22" ry="5" fill="#1b100c" opacity="0.18" filter={`url(#soft2-${ids})`} />}
      </g>

      {/* hair */}
      {!bald && hairStyle === 0 && (
        <>
          <path
            d="M38 47c-2-15 8-27 22-27 13 0 22 9 23 22-4-6-9-9-14-9-7 0-11 4-18 5-5 1-9 0-13-2 1 4 1 8 0 11z"
            fill={hair}
            stroke={INK}
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <path d="M40 34c7 5 16 6 24 3s13-3 17 3" fill="none" stroke="#ffffff" strokeOpacity="0.18" strokeWidth="2" strokeLinecap="round" />
          <path d="M44 27c6-4 12-5 18-4" fill="none" stroke="#ffffff" strokeOpacity="0.14" strokeWidth="1.6" strokeLinecap="round" />
        </>
      )}
      {!bald && hairStyle === 1 && (
        <g fill={hair} stroke={INK} strokeWidth="1.2">
          <circle cx="43" cy="35" r="8" />
          <circle cx="54" cy="28" r="9" />
          <circle cx="66" cy="28" r="9" />
          <circle cx="77" cy="35" r="8" />
          <circle cx="60" cy="33" r="6" />
        </g>
      )}
      {!bald && hairStyle === 2 && (
        <path d="M35 52c-5-19 8-32 25-32s30 13 25 32c-2-11-8-17-8-17-6 5-10 6-17 6s-12-1-17-6c0 0-6 6-8 17z" fill={hair} stroke={INK} strokeWidth="1.4" />
      )}
      {!bald && hairStyle === 3 && (
        <path d="M39 45c-1-12 8-20 21-20s22 8 21 20c-5-6-12-9-21-9s-16 3-21 9z" fill={hair} stroke={INK} strokeWidth="1.3" />
      )}
      {!bald && hairStyle === 4 && (
        <>
          <path d="M39 44c1-13 9-22 21-22s20 9 21 22c-6-7-12-10-21-10s-15 3-21 10z" fill={hair} stroke={INK} strokeWidth="1.4" />
          <circle cx="60" cy="17" r="7.2" fill={hair} stroke={INK} strokeWidth="1.2" />
          <path d="M52 17c5-4 11-4 16 0" stroke={kit.trim} strokeWidth="1.8" fill="none" />
        </>
      )}
      {!bald && hairStyle === 5 && (
        <>
          <path d="M37 48c-2-17 9-28 23-28 13 0 22 10 22 26-4-9-10-13-18-13-9 0-14 4-19 9-3 3-6 4-8 6z" fill={hair} stroke={INK} strokeWidth="1.4" />
          <path d="M40 30c8 4 15 4 21 1" stroke="#ffffff" strokeOpacity="0.18" strokeWidth="2" fill="none" strokeLinecap="round" />
        </>
      )}
      {bald && <ellipse cx="60" cy="38" rx="16" ry="8" fill="#ffffff" opacity="0.12" />}

      {/* fine hair strands, so the hair is not one flat shape */}
      {!bald && !turban && gear !== 0 && gear !== 1 && (
        <g clipPath={`url(#hair-${ids})`} fill="none" strokeLinecap="round">
          <path
            d="M44 16c-4 7-6 15-5 22M51 13c-3 8-4 16-3 24M60 12c0 9 1 17 2 25M69 13c3 8 4 16 3 24M76 16c4 7 6 15 5 22"
            stroke="#ffffff"
            strokeOpacity="0.14"
            strokeWidth="1.4"
          />
          <path
            d="M47 14c-5 8-7 17-6 25M56 12c-2 9-2 18 0 26M65 12c1 9 2 18 1 26M74 14c5 8 7 17 6 25"
            stroke="#000000"
            strokeOpacity="0.22"
            strokeWidth="1.2"
          />
          <path d="M38 40c8-6 16-8 22-8s14 2 22 8" stroke={`url(#hairSheen-${ids})`} strokeWidth="2.4" />
        </g>
      )}

      {/* headgear */}
      {turban ? (
        <>
          <path d="M35 42c-1-17 10-28 25-28s26 11 25 28q-5-3-8-7-4 6-9 7-4-6-8-7-4 4-9 3-3 2-8 4z" fill={kit.main} stroke={INK} strokeWidth="1.5" strokeLinejoin="round" />
          <path d="M36 36c6 4 12 5 18 4M68 40c6 0 11-2 16-5M45 20c5 6 10 9 16 10" fill="none" stroke={kit.trim} strokeWidth="1.6" opacity="0.9" />
          <path d="M35 42q25 9 50 0l-1 4q-24 9-48 0z" fill={kit.dark} opacity="0.55" />
        </>
      ) : gear === 0 ? (
        <>
          <path d="M36 43c0-16 10-26 24-26s24 10 24 26z" fill={`url(#cap-${ids})`} stroke={INK} strokeWidth="1.5" strokeLinejoin="round" />
          <path d="M36 42c0-15 10-25 24-25s24 10 24 25z" fill="#ffffff" opacity="0.09" />
          <path d="M32 42c-4 0-7 1-9 3 3 2 6 3 10 3l27-2z" fill={kit.trim} stroke={INK} strokeWidth="1.2" strokeLinejoin="round" />
          <path d="M33 47c8 2 17 1 27-1" fill="none" stroke="#120d0b" strokeWidth="2" strokeOpacity="0.45" />
          <circle cx="60" cy="18" r="2.2" fill={kit.trim} stroke={INK} strokeWidth="0.9" />
          <path d="M42 28c4-5 10-8 18-8" stroke="#ffffff" strokeOpacity="0.25" strokeWidth="2" fill="none" strokeLinecap="round" />
        </>
      ) : gear === 1 ? (
        <>
          <path d="M34 44c0-18 11-27 26-27s26 9 26 27z" fill="#eef2f8" stroke={INK} strokeWidth="1.5" strokeLinejoin="round" />
          <path d="M60 17v27" stroke={kit.main} strokeWidth="4.5" />
          <path d="M34 41h52" stroke={kit.main} strokeWidth="4.5" />
          <path d="M27 39h20" stroke="#eef2f8" strokeWidth="5.5" strokeLinecap="round" />
          <path d="M42 50h30M41 56h32" stroke={INK} strokeWidth="1.4" opacity="0.7" />
          <path d="M41 50v6M71 50v6" stroke={INK} strokeWidth="1.4" opacity="0.7" />
        </>
      ) : gear === 2 ? (
        <>
          <rect x="36" y="32" width="48" height="7" rx="3.4" fill={kit.trim} stroke={INK} strokeWidth="1.2" />
          <path d="M39 33c2-10 10-15 21-15s19 5 21 15c-6-6-12-8-21-8s-15 2-21 8z" fill={hair} stroke={INK} strokeWidth="1.3" />
        </>
      ) : (
        !turban && !bald && hairStyle < 2 && (
          <path d="M39 44c1-12 8-19 21-19s20 7 21 19c-5-6-12-8-21-8s-16 2-21 8z" fill={hair} opacity="0.35" />
        )
      )}

      {/* brows */}
      <path d="M45 45c4-3 8-3 11-1" fill="none" stroke={hair} strokeWidth="2.8" strokeLinecap="round" />
      <path d="M64 44c4-2 8-2 11 1" fill="none" stroke={hair} strokeWidth="2.8" strokeLinecap="round" />

      {/* eyes */}
      <path d="M46 51c3-3 7-3 10 0M64 51c3-3 7-3 10 0" stroke="#20140c" strokeWidth="1.8" opacity="0.35" fill="none" filter={`url(#soft2-${ids})`} />
      <ellipse cx="51" cy="53.5" rx="4.8" ry="3.3" fill="#f4f0e8" stroke="#3a2a1d" strokeWidth="0.8" />
      <ellipse cx="69" cy="53.5" rx="4.8" ry="3.3" fill="#f4f0e8" stroke="#3a2a1d" strokeWidth="0.8" />
      <circle cx="51.6" cy="53.6" r="2.6" fill={`url(#iris-${ids})`} />
      <circle cx="69.6" cy="53.6" r="2.6" fill={`url(#iris-${ids})`} />
      <circle cx="51.6" cy="53.6" r="1.2" fill="#120c08" />
      <circle cx="69.6" cy="53.6" r="1.2" fill="#120c08" />
      <circle cx="52.7" cy="52.4" r="0.9" fill="#ffffff" />
      <circle cx="70.7" cy="52.4" r="0.9" fill="#ffffff" />
      <path d="M46.4 52.2c2-2 6-2 9 0M64.6 52.2c2-2 6-2 9 0" stroke={INK} strokeWidth="1.1" fill="none" strokeLinecap="round" />
      <path d="M45 58c1 1 2 1 3 0M72 58c1 1 2 1 3 0" stroke={shade} strokeWidth="0.8" fill="none" opacity="0.8" />
      <path d="M47 57c2 1.2 6 1.2 8 0M65 57c2 1.2 6 1.2 8 0" stroke="#ffffff" strokeOpacity="0.22" strokeWidth="1" fill="none" />

      {/* nose */}
      <ellipse cx="64" cy="61" rx="5" ry="2" fill={shade} opacity="0.34" filter={`url(#soft2-${ids})`} />
      <path d="M61.6 49c1 4 2.2 8 3.4 11" fill="none" stroke={shade} strokeWidth="4" opacity="0.45" strokeLinecap="round" filter={`url(#soft2-${ids})`} />
      <path d="M56 47c-1 5-2 8-3 10" fill="none" stroke="#ffffff" strokeOpacity="0.22" strokeWidth="2.4" strokeLinecap="round" filter={`url(#soft2-${ids})`} />
      <path d="M59 50c-0.6 5-1.6 8-3.4 10.5" fill="none" stroke={shade} strokeWidth="1.4" strokeLinecap="round" />
      <path d="M55.6 61c2.4 1.8 6.8 1.8 9.2 0" fill="none" stroke={INK} strokeWidth="1.4" strokeLinecap="round" />
      <ellipse cx="55" cy="61.4" rx="1" ry="0.6" fill={INK} opacity="0.7" />
      <ellipse cx="65.4" cy="61.4" rx="1" ry="0.6" fill={INK} opacity="0.7" />
      <ellipse cx="60" cy="57" rx="2.6" ry="3" fill="#ffffff" opacity="0.2" />

      {/* cheeks */}
      <path d="M46 63c1.6 2 2.6 4 3 6M74 63c-1.6 2-2.6 4-3 6" stroke={shade} strokeWidth="1" fill="none" opacity="0.7" />
      <path d="M44 52c2.6-1.6 4.6-1.6 6 0M70 52c1.4-1.6 3.4-1.6 6 0" stroke={shade} strokeWidth="0.9" fill="none" opacity="0.55" />

      {/* facial hair */}
      {beard === 2 && (
        <g clipPath={`url(#face-${ids})`}>
          <path
            d="M40 54c0 19 8 30 20 30s20-11 20-30l-6 8c-4 3-9 5-14 5s-10-2-14-5z"
            fill={hair}
            stroke={INK}
            strokeWidth="1"
            strokeLinejoin="round"
          />
          <path d="M41 52v10M79 52v10" stroke={hair} strokeWidth="4" strokeLinecap="round" />
        </g>
      )}
      {beard === 1 && (
        <g clipPath={`url(#face-${ids})`}>
          <path d="M41 55c0 18 8 28 19 28s19-10 19-28l-5 7c-4 3-9 4-14 4s-10-1-14-4z" fill={hair} opacity="0.24" />
        </g>
      )}
      {beard === 1 && (
        <g stroke={hair} strokeWidth="0.9" opacity="0.5" strokeLinecap="round">
          <path d="M47 68v6M52 70v7M68 70v7M73 68v6M58 74v6M63 74v6" />
        </g>
      )}
      {beard === 3 && (
        <>
          <path d="M53 69c2-1 12-1 14 0-1 6-3 9-7 9s-6-3-7-9z" fill={hair} stroke={INK} strokeWidth="0.9" />
          <path d="M53 63c2-1.5 5-1.5 7 0 2-1.5 5-1.5 7 0-2 2-5 2.4-7 1.6-2 0.8-5 0.4-7-1.6z" fill={hair} />
        </>
      )}
      {beard === 4 && (
        <>
          <path d="M52 64c3-2 13-2 16 0-1 3-4 4-8 4s-7-1-8-4z" fill={hair} />
          <path d="M55 72h10q1 5-5 6-6-1-5-6z" fill={hair} stroke={INK} strokeWidth="0.8" />
        </>
      )}

      {/* moustache and chin hair sit above the beard, below the smile */}
      {moustache && (
        <path d="M52 63c2-1.6 5-1.6 8 0 3-1.6 6-1.6 8 0-2 2.2-5 2.6-8 1.8-3 0.8-6 0.4-8-1.8z" fill={hair} strokeLinejoin="round" />
      )}

      {/* mouth sits on top of the beard, so the smile always shows */}
      {smile === 1 ? (
        <>
          <path d="M52 66c2-1.4 14-1.4 16 0-1 4.6-4 7-8 7s-7-2.4-8-7z" fill="#5b2b26" stroke="#2a1a10" strokeWidth="1" strokeLinejoin="round" />
          <path d="M53.4 66.6h13.2" stroke="#fdf6e9" strokeWidth="2" strokeLinecap="round" />
          <ellipse cx="60" cy="70.4" rx="4.2" ry="1.3" fill="#ffffff" opacity="0.2" />
          <path d="M54 71.6c3 1.6 9 1.6 12 0" stroke="#fdf6e9" strokeWidth="1.2" strokeLinecap="round" opacity="0.85" />
        </>
      ) : smile === 0 ? (
        <path d="M51 68c3 4 15 4 18 0" fill="none" stroke={INK} strokeWidth="1.7" strokeLinecap="round" />
      ) : (
        <path d="M52 69h16" fill="none" stroke={INK} strokeWidth="1.7" strokeLinecap="round" />
      )}
      {/* beard texture and chin shade */}
      {(beard === 2 || beard === 3 || beard === 4) && (
        <g stroke="#ffffff" strokeOpacity="0.08" strokeWidth="0.8" strokeLinecap="round">
          <path d="M45 68l2 6M50 71l1 6M70 71l-1 6M75 68l-2 6" />
        </g>
      )}
      <path d="M56 78c1.5 1 6.5 1 8 0" stroke={shade} strokeWidth="1" fill="none" opacity="0.6" />

      {/* corners fall away, like a camera lens, and a faint grain removes the flat vector look */}
      <rect width="120" height="120" fill={`url(#vignette-${ids})`} />
      <rect width="120" height="120" filter={`url(#grain-${ids})`} opacity="0.05" />
      <rect x="0.6" y="0.6" width="118.8" height="118.8" rx="15.4" fill="none" stroke={kit.trim} strokeOpacity="0.38" strokeWidth="1.2" />
    </svg>
  );
}
