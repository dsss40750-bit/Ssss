import React from 'react';
import { ArrowDown, ArrowUp, Check, RotateCcw } from 'lucide-react';
import {
  ALL_HOME_SHORTCUT_IDS,
  DEFAULT_HOME_SHORTCUT_IDS,
  type HomeShortcutId,
} from '../../core/homeDashboard.ts';
import { BottomSheet } from '../../ui/BottomSheet.tsx';

export interface ShortcutMeta {
  id: HomeShortcutId;
  title: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  tintClass: string;
}

interface ShortcutCustomizerSheetProps {
  open: boolean;
  onClose: () => void;
  isAr: boolean;
  selectedIds: HomeShortcutId[];
  catalog: Record<HomeShortcutId, ShortcutMeta>;
  onChange: (nextIds: HomeShortcutId[]) => void;
}

export const ShortcutCustomizerSheet: React.FC<ShortcutCustomizerSheetProps> = ({
  open,
  onClose,
  isAr,
  selectedIds,
  catalog,
  onChange,
}) => {
  const orderedAll = [
    ...selectedIds,
    ...ALL_HOME_SHORTCUT_IDS.filter((id) => !selectedIds.includes(id)),
  ];

  const handleToggle = (id: HomeShortcutId) => {
    if (selectedIds.includes(id)) {
      if (selectedIds.length <= 1) return; // keep at least one visible shortcut
      onChange(selectedIds.filter((item) => item !== id));
    } else {
      onChange([...selectedIds, id]);
    }
  };

  const handleMove = (id: HomeShortcutId, direction: -1 | 1) => {
    const idx = selectedIds.indexOf(id);
    if (idx === -1) return;
    const targetIdx = idx + direction;
    if (targetIdx < 0 || targetIdx >= selectedIds.length) return;
    const next = [...selectedIds];
    const [moved] = next.splice(idx, 1);
    next.splice(targetIdx, 0, moved);
    onChange(next);
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={isAr ? 'تخصيص الاختصارات السريعة' : 'Customize Quick Shortcuts'}
    >
      <div className="space-y-3 pb-2">

        <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-white dark:bg-slate-900">
          {orderedAll.map((id) => {
            const meta = catalog[id];
            if (!meta) return null;
            const Icon = meta.icon;
            const activeIndex = selectedIds.indexOf(id);
            const isSelected = activeIndex !== -1;
            const canMoveUp = isSelected && activeIndex > 0;
            const canMoveDown = isSelected && activeIndex < selectedIds.length - 1;
            const isLastRemaining = isSelected && selectedIds.length === 1;

            return (
              <div
                key={id}
                className="flex items-center justify-between gap-2 px-3 py-2 min-h-[56px]"
              >
                <button
                  type="button"
                  onClick={() => handleToggle(id)}
                  disabled={isLastRemaining}
                  aria-label={`${isSelected ? (isAr ? 'إخفاء' : 'Hide') : isAr ? 'إظهار' : 'Show'} ${meta.title}`}
                  aria-pressed={isSelected}
                  className="flex-1 min-w-0 flex items-center gap-3 text-start min-h-12 cursor-pointer disabled:cursor-not-allowed"
                >
                  <span
                    className={`w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 transition-colors ${
                      isSelected
                        ? 'bg-sky-600 border-sky-600 text-white'
                        : 'border-slate-300 dark:border-slate-600 bg-transparent'
                    }`}
                  >
                    {isSelected && <Check className="w-3.5 h-3.5" />}
                  </span>
                  <span
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${meta.tintClass}`}
                  >
                    <Icon className="w-4 h-4" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {meta.title}
                    </span>
                    <span className="block text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {meta.subtitle}
                    </span>
                  </span>
                </button>

                {isSelected && (
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={!canMoveUp}
                      onClick={() => handleMove(id, -1)}
                      aria-label={isAr ? `تحريك ${meta.title} للأعلى` : `Move ${meta.title} up`}
                      className="w-11 h-11 rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                    >
                      <ArrowUp className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={!canMoveDown}
                      onClick={() => handleMove(id, 1)}
                      aria-label={isAr ? `تحريك ${meta.title} للأسفل` : `Move ${meta.title} down`}
                      className="w-11 h-11 rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                    >
                      <ArrowDown className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={() => onChange([...DEFAULT_HOME_SHORTCUT_IDS])}
            className="min-h-12 px-3.5 rounded-xl border border-[var(--smax-border)] text-xs font-semibold text-[var(--smax-text-secondary)] hover:bg-[var(--smax-surface-subtle)] inline-flex items-center gap-2 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>{isAr ? 'الوضع الافتراضي' : 'Reset Default'}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="min-h-12 px-5 rounded-xl smax-accent-bg text-xs font-semibold cursor-pointer"
          >
            {isAr ? 'تم' : 'Done'}
          </button>
        </div>
      </div>
    </BottomSheet>
  );
};
