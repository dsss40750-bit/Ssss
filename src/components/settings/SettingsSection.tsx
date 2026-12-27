import React from 'react';
import { ChevronDown } from 'lucide-react';

interface SettingsSectionProps {
  id: string;
  title: string;
  subtitle?: string;
  icon: React.ComponentType<{ className?: string }>;
  iconTintClass: string;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}

export const SettingsSection: React.FC<SettingsSectionProps> = ({
  id,
  title,
  subtitle,
  icon: Icon,
  iconTintClass,
  open,
  onToggle,
  children,
}) => (
  <section
    id={`settings-section-${id}`}
    aria-labelledby={`settings-heading-${id}`}
    className="smax-surface overflow-hidden scroll-mt-20"
  >
    <button
      type="button"
      id={`settings-heading-${id}`}
      aria-expanded={open}
      aria-controls={`settings-panel-${id}`}
      onClick={onToggle}
      className="w-full min-h-[60px] px-4 py-3 flex items-center justify-between gap-3 text-start hover:bg-[var(--smax-surface-subtle)] transition-colors cursor-pointer"
    >
      <span className="flex items-center gap-3 min-w-0">
        <span
          className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${iconTintClass}`}
        >
          <Icon className="w-5 h-5" />
        </span>
        <span className="min-w-0">
          <span className="block text-sm font-bold text-[var(--smax-text)] truncate">
            {title}
          </span>
          {subtitle && (
            <span className="block text-[11px] text-[var(--smax-text-muted)] truncate">
              {subtitle}
            </span>
          )}
        </span>
      </span>

      <ChevronDown
        className={`w-5 h-5 text-[var(--smax-text-muted)] shrink-0 transition-transform duration-200 ${
          open ? 'rotate-180' : ''
        }`}
      />
    </button>

    {open && (
      <div
        id={`settings-panel-${id}`}
        role="region"
        aria-labelledby={`settings-heading-${id}`}
        className="px-4 pb-4 pt-3 border-t border-[var(--smax-border)] space-y-3.5"
      >
        {children}
      </div>
    )}
  </section>
);
