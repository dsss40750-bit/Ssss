import React, { useEffect, useRef } from 'react';

export interface SegmentedTabItem<T extends string = string> {
  id: T;
  label: string;
  icon?: React.ComponentType<{ className?: string }>;
  badge?: number | string;
}

interface SegmentedTabsProps<T extends string = string> {
  items: Array<SegmentedTabItem<T>>;
  activeId: T;
  onChange: (id: T) => void;
  ariaLabel: string;
  className?: string;
  storageKey?: string;
  dir?: 'rtl' | 'ltr';
}

const TAB_STORAGE_PREFIX = 'smax_last_tab_v1_';

export function loadLastScreenTab<T extends string>(
  storageKey: string,
  validIds: readonly T[],
  fallback: T
): T {
  try {
    const saved = localStorage.getItem(TAB_STORAGE_PREFIX + storageKey);
    if (saved && (validIds as readonly string[]).includes(saved)) {
      return saved as T;
    }
  } catch {
    // ignore storage restrictions
  }
  return fallback;
}

export function saveLastScreenTab(storageKey: string, tabId: string): void {
  try {
    localStorage.setItem(TAB_STORAGE_PREFIX + storageKey, tabId);
  } catch {
    // ignore storage restrictions
  }
}

export function SegmentedTabs<T extends string = string>({
  items,
  activeId,
  onChange,
  ariaLabel,
  className = '',
  storageKey,
  dir = 'rtl',
}: SegmentedTabsProps<T>) {
  const activeBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (storageKey) {
      saveLastScreenTab(storageKey, activeId);
    }
  }, [storageKey, activeId]);

  useEffect(() => {
    activeBtnRef.current?.scrollIntoView({
      block: 'nearest',
      inline: 'nearest',
      behavior: 'smooth',
    });
  }, [activeId]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (items.length === 0) return;
    const idx = items.findIndex((item) => item.id === activeId);
    const current = idx === -1 ? 0 : idx;
    const isRtl = dir === 'rtl';

    if (e.key === 'ArrowRight') {
      e.preventDefault();
      const next = isRtl
        ? (current - 1 + items.length) % items.length
        : (current + 1) % items.length;
      onChange(items[next].id);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      const next = isRtl
        ? (current + 1) % items.length
        : (current - 1 + items.length) % items.length;
      onChange(items[next].id);
    } else if (e.key === 'Home') {
      e.preventDefault();
      onChange(items[0].id);
    } else if (e.key === 'End') {
      e.preventDefault();
      onChange(items[items.length - 1].id);
    }
  };

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      onKeyDown={handleKeyDown}
      className={`flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 -mx-1 px-1 ${className}`}
    >
      {items.map((item) => {
        const Icon = item.icon;
        const active = item.id === activeId;
        return (
          <button
            key={item.id}
            ref={active ? activeBtnRef : undefined}
            type="button"
            role="tab"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(item.id)}
            className={`min-h-12 px-4 rounded-xl border inline-flex items-center gap-2 text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              active
                ? 'smax-accent-bg border-transparent shadow-xs'
                : 'border-[var(--smax-border)] bg-[var(--smax-surface)] text-[var(--smax-text-secondary)] hover:bg-[var(--smax-surface-subtle)] hover:text-[var(--smax-text)]'
            }`}
          >
            {Icon && <Icon className="w-4 h-4 shrink-0" />}
            <span>{item.label}</span>
            {item.badge !== undefined && Number(item.badge) !== 0 && (
              <span
                className={`min-w-5 h-5 px-1.5 rounded-full text-[11px] font-bold inline-flex items-center justify-center tabular-nums ${
                  active
                    ? 'bg-white/25 text-current'
                    : 'bg-[var(--smax-accent-soft)] text-[var(--smax-accent)]'
                }`}
              >
                {item.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
