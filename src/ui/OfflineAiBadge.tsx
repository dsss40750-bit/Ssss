import React from 'react';
import { WifiOff } from 'lucide-react';

interface OfflineAiBadgeProps {
  language: 'ar' | 'en';
  variant?: 'compact' | 'capsule';
}

export const OfflineAiBadge: React.FC<OfflineAiBadgeProps> = ({
  language,
  variant = 'compact',
}) => {
  const isAr = language === 'ar';
  if (variant === 'capsule') {
    return (
      <div
        role="status"
        className="flex items-center justify-center gap-2 px-3 py-1.5 rounded-xl bg-amber-50/90 dark:bg-amber-950/50 border border-amber-200/80 dark:border-amber-800/60 text-amber-800 dark:text-amber-200 text-xs font-medium"
      >
        <WifiOff className="w-3.5 h-3.5 shrink-0" />
        <span>
          {isAr
            ? 'أنت في وضع عدم الاتصال — يلزم الإنترنت للمساعد الذكي'
            : 'You are offline — internet is required for AI Assistant'}
        </span>
      </div>
    );
  }

  return (
    <span
      role="status"
      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-amber-200/80 dark:border-amber-800/70 bg-amber-50/80 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 text-[11px] font-medium whitespace-nowrap"
    >
      <WifiOff className="w-3 h-3 shrink-0" />
      <span>{isAr ? 'وضع عدم الاتصال' : 'Offline Mode'}</span>
    </span>
  );
};
