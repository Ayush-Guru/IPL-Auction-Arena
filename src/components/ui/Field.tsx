import type { ReactNode } from 'react';

export interface FieldProps {
  label: ReactNode;
  hint?: ReactNode;
  htmlFor?: string;
  className?: string;
  children: ReactNode;
}

/** Label + control + hint, always the same vertical rhythm and label style. */
export function Field({ label, hint, htmlFor, className, children }: FieldProps) {
  return (
    <label className={['ds-field', className ?? ''].filter(Boolean).join(' ')} htmlFor={htmlFor}>
      <span className="ds-field-label" id={htmlFor ? `${htmlFor}-label` : undefined}>
        {label}
      </span>
      {children}
      {hint ? <span className="ds-field-hint">{hint}</span> : null}
    </label>
  );
}
