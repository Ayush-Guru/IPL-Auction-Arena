import { useEffect, useRef } from 'react';

/** A visual transition only: assistive technology gets the current value once. */
export function Odometer({ value }: { value: string }) {
  const previous = useRef(value);
  const old = previous.current;
  useEffect(() => { previous.current = value; }, [value]);
  return <span className="odometer">
    <span className="sr-only">{value}</span>
    {old !== value && <span key={`old-${old}`} className="odometer-old" aria-hidden="true">{old}</span>}
    <span key={value} className="odometer-new" aria-hidden="true">{value}</span>
  </span>;
}
