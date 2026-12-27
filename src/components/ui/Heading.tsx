import type { ElementType, ReactNode } from 'react';

export type HeadingVariant = 'hero' | 'page' | 'section' | 'card';

const CLASS: Record<HeadingVariant, string> = {
  hero: 'ds-hero',
  page: 'ds-page-title',
  section: 'ds-section-title',
  card: 'ds-card-title',
};

const DEFAULT_TAG: Record<HeadingVariant, ElementType> = {
  hero: 'h1',
  page: 'h1',
  section: 'h2',
  card: 'h3',
};

export interface HeadingProps {
  variant?: HeadingVariant;
  as?: ElementType;
  className?: string;
  id?: string;
  children?: ReactNode;
}

/** One heading per role — hero, page, section, card — at one size each. */
export function Heading({ variant = 'section', as, className, children, id }: HeadingProps) {
  const Tag = (as ?? DEFAULT_TAG[variant]) as ElementType;
  return (
    <Tag id={id} className={[CLASS[variant], className ?? ''].filter(Boolean).join(' ')}>
      {children}
    </Tag>
  );
}
