import React from 'react';
import { Loader2 } from 'lucide-react';

export interface UiButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  loading?: boolean;
  fullWidth?: boolean;
}

export const UiButton: React.FC<UiButtonProps> = ({
  variant = 'primary',
  loading = false,
  fullWidth = false,
  disabled,
  className = '',
  children,
  type = 'button',
  ...rest
}) => {
  const base =
    'min-h-12 min-w-12 px-4 py-2 rounded-[var(--smax-radius-md)] inline-flex items-center justify-center gap-2 text-sm font-semibold transition-all duration-[var(--smax-duration-fast)] active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap';

  const variantClass =
    variant === 'primary'
      ? 'smax-accent-bg'
      : variant === 'danger'
        ? 'bg-[var(--smax-danger)] text-white dark:text-slate-950 hover:opacity-90'
        : variant === 'ghost'
          ? 'bg-transparent text-[var(--smax-text-secondary)] hover:bg-[var(--smax-surface-subtle)]'
          : 'bg-[var(--smax-surface)] text-[var(--smax-text)] border border-[var(--smax-border)] hover:bg-[var(--smax-surface-subtle)]';

  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`${base} ${variantClass} ${fullWidth ? 'w-full' : ''} ${className}`}
      {...rest}
    >
      {loading && <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />}
      {children}
    </button>
  );
};

export interface UiCardProps extends React.HTMLAttributes<HTMLElement> {
  as?: 'section' | 'div' | 'article';
  padded?: boolean;
}

export const UiCard: React.FC<UiCardProps> = ({
  as = 'section',
  padded = true,
  className = '',
  children,
  ...rest
}) => {
  const Tag = as;
  return (
    <Tag
      className={`rounded-[var(--smax-radius-lg)] border smax-surface ${padded ? 'p-4' : ''} ${className}`}
      {...rest}
    >
      {children}
    </Tag>
  );
};

export interface UiBadgeProps {
  tone?: 'neutral' | 'accent' | 'success' | 'warning' | 'danger';
  icon?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

export const UiBadge: React.FC<UiBadgeProps> = ({
  tone = 'neutral',
  icon,
  children,
  className = '',
}) => {
  const toneClass =
    tone === 'accent'
      ? 'smax-accent-soft'
      : tone === 'success'
        ? 'bg-[var(--smax-success-soft)] text-[var(--smax-success)]'
        : tone === 'warning'
          ? 'bg-[var(--smax-warning-soft)] text-[var(--smax-warning)]'
          : tone === 'danger'
            ? 'bg-[var(--smax-danger-soft)] text-[var(--smax-danger)]'
            : 'bg-[var(--smax-surface-subtle)] text-[var(--smax-text-secondary)]';

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[var(--smax-radius-full)] text-xs font-semibold tabular-nums ${toneClass} ${className}`}
    >
      {icon}
      <span>{children}</span>
    </span>
  );
};

export interface UiInputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  hint?: string;
}

export const UiInput: React.FC<UiInputProps> = ({
  label,
  error,
  hint,
  id,
  className = '',
  ...rest
}) => {
  const errorId = id && error ? `${id}-error` : undefined;
  const hintId = id && hint ? `${id}-hint` : undefined;

  return (
    <div className="space-y-1.5 min-w-0">
      {label && (
        <label
          htmlFor={id}
          className="block text-xs font-semibold text-[var(--smax-text-secondary)]"
        >
          {label}
        </label>
      )}
      <input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={errorId ?? hintId}
        className={`w-full min-h-12 px-3.5 py-2.5 rounded-[var(--smax-radius-md)] border bg-[var(--smax-surface)] text-sm text-[var(--smax-text)] placeholder:text-[var(--smax-text-muted)] transition-colors duration-[var(--smax-duration-fast)] disabled:opacity-50 disabled:cursor-not-allowed ${
          error
            ? 'border-[var(--smax-danger)]'
            : 'border-[var(--smax-border)] focus:border-[var(--smax-accent)]'
        } ${className}`}
        {...rest}
      />
      {error && (
        <p id={errorId} role="alert" className="text-xs font-medium text-[var(--smax-danger)]">
          {error}
        </p>
      )}
      {!error && hint && (
        <p id={hintId} className="text-xs text-[var(--smax-text-muted)]">
          {hint}
        </p>
      )}
    </div>
  );
};

export interface UiEmptyStateProps {
  title: string;
  description?: string;
  icon?: React.ReactNode;
  action?: React.ReactNode;
}

export const UiEmptyState: React.FC<UiEmptyStateProps> = ({
  title,
  description,
  icon,
  action,
}) => (
  <div className="rounded-[var(--smax-radius-lg)] border border-[var(--smax-border)] bg-[var(--smax-surface)] p-6 text-center space-y-3">
    <div className="mx-auto w-14 h-14 rounded-[var(--smax-radius-lg)] bg-[var(--smax-surface-subtle)] text-[var(--smax-accent)] flex items-center justify-center">
      {icon ?? (
        <svg viewBox="0 0 24 24" className="w-7 h-7" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
          <rect x="4" y="5" width="16" height="14" rx="3" />
          <path d="M8 10h8M8 14h5" strokeLinecap="round" />
        </svg>
      )}
    </div>
    <div className="space-y-1 max-w-sm mx-auto">
      <h3 className="text-sm font-bold text-[var(--smax-text)]">{title}</h3>
      {description && (
        <p className="text-xs text-[var(--smax-text-muted)] leading-relaxed">{description}</p>
      )}
    </div>
    {action && <div className="pt-1 flex justify-center">{action}</div>}
  </div>
);

export const UiSkeletonRow: React.FC<{ lines?: number }> = ({ lines = 3 }) => (
  <div className="rounded-[var(--smax-radius-lg)] border border-[var(--smax-border)] bg-[var(--smax-surface)] p-4 space-y-2.5 animate-pulse" aria-hidden="true">
    {Array.from({ length: lines }).map((_, idx) => (
      <div
        key={idx}
        className={`h-3.5 rounded bg-[var(--smax-surface-subtle)] ${
          idx === 0 ? 'w-2/5' : idx === lines - 1 ? 'w-3/5' : 'w-full'
        }`}
      />
    ))}
  </div>
);
