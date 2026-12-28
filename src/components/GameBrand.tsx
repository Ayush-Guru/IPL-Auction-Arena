/** Shared artwork and wordmark for every arena header. */
export function GameBrand({ className = '', markOnly = false }: { className?: string; markOnly?: boolean }) {
  return <span className={`game-brand ${className}`} aria-label="GURU IPL Auction Arena">
    <img src={`${import.meta.env.BASE_URL}images/guru-gold-logo.png`} alt="GURU" />
    {!markOnly && <b>IPL AUCTION ARENA</b>}
  </span>;
}
