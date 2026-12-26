import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Visual weight. `primary` is the gold CTA — use it once per view. */
  variant?: ButtonVariant;
  /** Height token. Omit for the default control height (44px). */
  size?: ButtonSize;
  /** Square icon-only control; children should be a single icon. */
  iconOnly?: boolean;
  /** Stretch to the width of the container. */
  block?: boolean;
  iconLeft?: ReactNode;
  iconRight?: ReactNode;
}

/**
 * The single button primitive. Geometry, colour, typography and states all
 * come from design-system.css tokens via the `.ds-btn*` classes, so two
 * buttons of the same variant/size are always identical.
 */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size, iconOnly, block, iconLeft, iconRight, className, children, type = 'button', ...rest },
  ref,
) {
  const classes = [
    'ds-btn',
    `ds-btn--${variant}`,
    size ? `ds-btn--${size}` : '',
    iconOnly ? 'ds-btn--icon' : '',
    block ? 'ds-btn--block' : '',
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <button ref={ref} type={type} className={classes} {...rest}>
      {iconLeft}
      {children}
      {iconRight}
    </button>
  );
});
