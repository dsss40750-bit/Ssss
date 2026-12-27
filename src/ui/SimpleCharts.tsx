import React from 'react';

export interface SimpleBarDatum {
  id: string;
  label: string;
  value: number;
  valueLabel: string;
  color?: string;
}

interface SimpleBarChartProps {
  data: SimpleBarDatum[];
  ariaLabel: string;
  maxBars?: number;
  className?: string;
}

/**
 * Lightweight, zero-dependency accessible horizontal bar chart rendered with semantic SVG
 * and paired text labels so information never relies on color alone.
 */
export const SimpleBarChart: React.FC<SimpleBarChartProps> = ({
  data,
  ariaLabel,
  maxBars = 5,
  className = '',
}) => {
  const rows = data.slice(0, maxBars);
  if (rows.length === 0) return null;

  const maxVal = Math.max(0.01, ...rows.map((r) => r.value));
  const summaryText = rows.map((r) => `${r.label}: ${r.valueLabel}`).join('، ');

  return (
    <div
      role="img"
      aria-label={`${ariaLabel}. ${summaryText}`}
      className={`space-y-2.5 ${className}`}
    >
      {rows.map((row) => {
        const pct = Math.max(2, Math.min(100, (row.value / maxVal) * 100));
        const fill = row.color || 'var(--smax-accent)';
        return (
          <div key={row.id} className="space-y-1">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-2 min-w-0">
                <span
                  aria-hidden="true"
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: fill }}
                />
                <span className="truncate text-[var(--smax-text-secondary)] font-medium">
                  {row.label}
                </span>
              </span>
              <span className="text-[var(--smax-text-muted)] tabular-nums shrink-0 text-[11px] font-semibold">
                {row.valueLabel}
              </span>
            </div>
            <svg
              width="100%"
              height="8"
              viewBox="0 0 100 8"
              preserveAspectRatio="none"
              aria-hidden="true"
              className="block rounded-full overflow-hidden"
            >
              <rect
                x="0"
                y="0"
                width="100"
                height="8"
                rx="4"
                fill="var(--smax-surface-subtle)"
              />
              <rect
                x="0"
                y="0"
                width={pct}
                height="8"
                rx="4"
                fill={fill}
              />
            </svg>
          </div>
        );
      })}
    </div>
  );
};

interface SimpleProgressRingProps {
  percent: number;
  size?: number;
  strokeWidth?: number;
  ariaLabel: string;
  label?: string;
  className?: string;
}

/**
 * Lightweight circular SVG progress ring with accessible role="img" and centered text label.
 */
export const SimpleProgressRing: React.FC<SimpleProgressRingProps> = ({
  percent,
  size = 56,
  strokeWidth = 6,
  ariaLabel,
  label,
  className = '',
}) => {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <div
      role="img"
      aria-label={`${ariaLabel}: ${clamped}%`}
      className={`relative inline-flex items-center justify-center shrink-0 ${className}`}
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--smax-surface-subtle)"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--smax-accent)"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          style={{ transition: 'stroke-dashoffset 250ms ease' }}
        />
      </svg>
      <span className="absolute text-xs font-bold text-[var(--smax-text)] tabular-nums">
        {label ?? `${clamped}%`}
      </span>
    </div>
  );
};
