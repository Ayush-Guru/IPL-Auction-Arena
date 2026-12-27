import type { ElementType, HTMLAttributes, ReactNode } from 'react';

export type SurfaceTone = 'base' | 'raised' | 'glass' | 'sunken';

export interface CardProps extends HTMLAttributes<HTMLElement> {
  tone?: SurfaceTone;
  /** Interactive card: adds hover + `aria-pressed` styling. */
  selectable?: boolean;
  selected?: boolean;
  as?: ElementType;
  children?: ReactNode;
}

/** Small surface: radius 12, card padding, hairline border, card shadow. */
export function Card({ tone = 'base', selectable, selected, as, className, children, ...rest }: CardProps) {
  const Tag = (as ?? 'div') as ElementType;
  const classes = [
    'ds-card',
    tone !== 'base' ? `ds-card--${tone}` : '',
    selectable ? 'ds-card--selectable' : '',
    selected ? 'ds-card--selected' : '',
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <Tag className={classes} aria-pressed={selectable ? Boolean(selected) : undefined} {...rest}>
      {children}
    </Tag>
  );
}

export interface PanelProps extends CardProps {
  header?: ReactNode;
  footer?: ReactNode;
}

/** Larger surface: radius 14, gradient surface, full elevation. */
export function Panel({ header, footer, className, children, as, ...rest }: PanelProps) {
  const Tag = (as ?? 'section') as ElementType;
  return (
    <Tag className={['ds-panel', className ?? ''].filter(Boolean).join(' ')} {...rest}>
      {header ? <div className="ds-panel-header">{header}</div> : null}
      {children}
      {footer}
    </Tag>
  );
}
