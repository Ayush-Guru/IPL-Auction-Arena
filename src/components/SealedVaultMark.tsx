/** Decorative vault indicator. Private bid values are never rendered here. */
export function SealedVaultMark() {
  return <svg className="sealed-vault-mark" viewBox="0 0 80 80" fill="none" aria-hidden="true">
    <circle cx="40" cy="40" r="35" stroke="currentColor" strokeWidth="1" strokeDasharray="3 5"/>
    <path d="M26 35V25a14 14 0 0 1 28 0v10M31 35V25a9 9 0 0 1 18 0v10" stroke="currentColor" strokeWidth="2.5"/>
    <rect x="20" y="34" width="40" height="31" rx="6" fill="#342650" stroke="currentColor" strokeWidth="2.5"/>
    <circle cx="40" cy="47" r="3.5" fill="currentColor"/><path d="M40 49v7" stroke="currentColor" strokeWidth="3" strokeLinecap="round"/>
  </svg>;
}
