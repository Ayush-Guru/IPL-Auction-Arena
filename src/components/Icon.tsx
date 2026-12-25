type IconName =
  | 'trophy'
  | 'cap'
  | 'star'
  | 'ball'
  | 'mic'
  | 'micOff'
  | 'restart'
  | 'copy'
  | 'arrow'
  | 'bat'
  | 'shield'
  | 'help'
  | 'share'
  | 'settings'
  | 'lock'
  | 'glove'
  | 'users'
  | 'bot'
  | 'check';

const PATHS: Record<IconName, React.ReactNode> = {
  trophy: (
    <>
      <path d="M7 4h10v5a5 5 0 0 1-10 0Z" />
      <path d="M7 5H4v2a3 3 0 0 0 3 3M17 5h3v2a3 3 0 0 1-3 3" />
      <path d="M12 14v4M8.5 20h7l-.7-2h-5.6Z" />
    </>
  ),
  cap: (
    <>
      <path d="M5 15a7 7 0 0 1 14 0Z" />
      <path d="M3 15h16v2H3zM12 8v3" />
    </>
  ),
  star: <path d="m12 4 2.3 4.9 5.2.7-3.8 3.6 1 5.2-4.7-2.6-4.7 2.6 1-5.2L4.5 9.6l5.2-.7Z" />,
  ball: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M6.5 6.5c3 3 3 8 0 11M17.5 6.5c-3 3-3 8 0 11" />
    </>
  ),
  mic: (
    <>
      <rect x="9" y="3" width="6" height="10" rx="3" />
      <path d="M6 11a6 6 0 0 0 12 0M12 17v4M9 21h6" />
    </>
  ),
  micOff: (
    <>
      <rect x="9" y="3" width="6" height="10" rx="3" />
      <path d="M6 11a6 6 0 0 0 12 0M12 17v4M9 21h6M4 4l16 16" />
    </>
  ),
  restart: (
    <>
      <path d="M20 12a8 8 0 1 1-2.5-5.8" />
      <path d="M20 4v4h-4" />
    </>
  ),
  copy: (
    <>
      <rect x="8" y="8" width="11" height="12" rx="2" />
      <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h2" />
    </>
  ),
  arrow: <path d="M6 12h11M13 7l5 5-5 5" />,
  bat: (
    <>
      <path d="M9 15 19 5l2 2-10 10Z" />
      <path d="M9 15 4 20l1 1 5-5" />
      <path d="M18 4l2 2" />
    </>
  ),
  shield: <path d="M12 3 20 6v6c0 5-4 8-8 9-4-1-8-4-8-9V6Z" />,
  help: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.5 9.2a2.6 2.6 0 0 1 5 .9c0 1.7-2.5 2-2.5 3.9M12 17.2h.01" />
    </>
  ),
  share: (
    <>
      <circle cx="18" cy="5" r="2.6" />
      <circle cx="6" cy="12" r="2.6" />
      <circle cx="18" cy="19" r="2.6" />
      <path d="m8.4 10.8 7.2-4.2M8.4 13.2l7.2 4.2" />
    </>
  ),
  settings: <><circle cx="12" cy="12" r="3"/><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.6a7.6 7.6 0 0 1-1.6.9l-.3 1.8h-2.8l-.3-1.8a7.6 7.6 0 0 1-1.6-.9l-1.7.6-1.4-2.4 1.4-1.1a7.1 7.1 0 0 1 0-1.9l-1.4-1.1 1.4-2.4 1.7.6a7.6 7.6 0 0 1 1.6-.9l.3-1.8h2.8l.3 1.8a7.6 7.6 0 0 1 1.6.9l1.7-.6 1.4 2.4-1.4 1.1a7.1 7.1 0 0 1 0 1.9Z" transform="translate(-2 -2) scale(1.16)"/></>,
  lock: <><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/></>,
  glove: <><path d="M7 21 4.8 14a2 2 0 0 1 3.8-1.2l.8 2.1V5a1.7 1.7 0 0 1 3.4 0v7.2-5a1.6 1.6 0 0 1 3.2 0v5-3a1.5 1.5 0 0 1 3 0v6.2c0 3.1-2.1 5.6-5.2 5.6Z"/><path d="m9.4 15-1.1-2.2"/></>,
  users: (
    <>
      <circle cx="9.5" cy="8.2" r="3.2" />
      <path d="M3.6 19.6a6 6 0 0 1 11.8 0" />
      <path d="M16 5.7a3.1 3.1 0 0 1 0 5.4M17.8 14.3a6 6 0 0 1 2.6 4.9" />
    </>
  ),
  bot: (
    <>
      <rect x="4" y="8.5" width="16" height="10.5" rx="3.2" />
      <path d="M12 4.2v4.3M8.6 13.2h.01M15.4 13.2h.01M9.6 16.4h4.8" />
      <path d="M2.6 12.2v3.2M21.4 12.2v3.2" />
    </>
  ),
  check: <path d="m5 12.8 4.4 4.4L19 6.6" />,

};

export function Icon({
  name,
  size = 18,
  strokeWidth = 1.7,
  color = 'currentColor',
}: {
  name: IconName;
  size?: number;
  strokeWidth?: number;
  color?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="icon"
      style={{ flex: '0 0 auto' }}
    >
      {PATHS[name]}
    </svg>
  );
}
