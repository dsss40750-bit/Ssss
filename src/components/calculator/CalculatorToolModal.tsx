import React, { useEffect } from 'react';
import { ArrowLeft, ArrowRight, X } from 'lucide-react';
import type { CalcToolView } from './CalculatorDrawer.tsx';
import type { CalcTheme } from './calculatorThemes.ts';

interface CalculatorToolModalProps {
  activeTool: CalcToolView | null;
  onClose: () => void;
  title: string;
  isAr: boolean;
  theme: CalcTheme;
  wide?: boolean;
  children: React.ReactNode;
}

export const CalculatorToolModal: React.FC<CalculatorToolModalProps> = ({
  activeTool,
  onClose,
  title,
  isAr,
  theme,
  wide,
  children,
}) => {
  useEffect(() => {
    if (!activeTool) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTool, onClose]);

  if (!activeTool) return null;
  return (
    <div
      className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center px-1.5 sm:px-3 pt-[max(0.5rem,env(safe-area-inset-top,0px))] pb-[max(0.5rem,env(safe-area-inset-bottom,0px))]"
      dir={isAr ? 'rtl' : 'ltr'}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="fixed inset-0 bg-black/65 backdrop-blur-[2px]" onClick={onClose} />
      <div
        data-floating-card="true"
        className={`relative z-10 w-full ${
          wide ? 'max-w-5xl h-full max-h-[92dvh]' : 'max-w-2xl max-h-[88dvh]'
        } flex flex-col rounded-2xl border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-slate-900 dark:text-slate-100 shadow-2xl overflow-hidden`}
      >
        <div
          className={`flex items-center justify-between gap-2 px-2.5 sm:px-4 py-2 border-b border-slate-200 dark:border-zinc-800 shrink-0 ${theme.drawerCardBg} ${theme.drawerText}`}
        >
          <button
            type="button"
            onClick={onClose}
            aria-label={isAr ? 'رجوع' : 'Back'}
            className="inline-flex items-center gap-1 h-9 px-2.5 rounded-xl bg-white/15 hover:bg-white/25 active:scale-95 text-xs font-bold shrink-0 cursor-pointer transition-all"
          >
            {isAr ? <ArrowRight className="w-4 h-4" /> : <ArrowLeft className="w-4 h-4" />}
            <span>{isAr ? 'رجوع' : 'Back'}</span>
          </button>
          <h2 className="text-sm sm:text-base font-bold truncate flex-1 text-center">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={isAr ? 'إغلاق' : 'Close'}
            className="w-9 h-9 rounded-xl inline-flex items-center justify-center hover:bg-white/20 active:scale-95 cursor-pointer shrink-0 transition-all"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-3 sm:p-4 overflow-y-auto flex-1 min-h-0">{children}</div>
      </div>
    </div>
  );
};
