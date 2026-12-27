import type { HTMLAttributes, ReactNode } from 'react';

export type BadgeTone = 'neutral' | 'gold' | 'success' | 'warning' | 'danger' | 'info' | 'solid';

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
  children?: ReactNode;
}

/** Status pill: LIVE, YOU, SOLD, ₹120 Cr, 3/8 … */
export function Badge({ tone = 'neutral', className, children, ...rest }: BadgeProps) {
  return (
    <span
      className={['ds-badge', tone !== 'neutral' ? `ds-badge--${tone}` : '', className ?? ''].filter(Boolean).join(' ')}
      {...rest}
    >
      {children}
    </span>
  );
}
