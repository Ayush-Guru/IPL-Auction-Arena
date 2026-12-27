export function HiddenRating() {
  return <span className="hidden-rating-chip" aria-label="Rating hidden">
    <svg viewBox="0 0 32 36" aria-hidden="true"><path d="M16 2 29 7v12c0 7-6 12-13 15C9 31 3 26 3 19V7z" fill="#30214e" stroke="#c0a2ff" strokeWidth="2"/><path d="M11 13c0-6 10-6 10 0 0 4-5 4-5 8" fill="none" stroke="#f2e8ff" strokeWidth="2.5" strokeLinecap="round"/><circle cx="16" cy="26" r="1.6" fill="#f2e8ff"/></svg>
    <small>HIDDEN</small>
  </span>;
}
