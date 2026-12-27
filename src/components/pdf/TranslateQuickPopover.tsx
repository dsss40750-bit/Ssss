import React from 'react';
import { ArrowLeftRight, Crop, FileText, Globe, WifiOff } from 'lucide-react';
import type { TranslateEnginePref } from '../../core/pdfLensLayout.ts';

interface TranslateQuickPopoverProps {
  open: boolean;
  engine: TranslateEnginePref;
  targetLang: 'ar' | 'en';
  translating: boolean;
  onChangeEngine: (engine: TranslateEnginePref) => void;
  onToggleTargetLang: () => void;
  onSelectRegion: () => void;
  onTranslatePage: () => void;
  onClose: () => void;
}

export const TranslateQuickPopover: React.FC<TranslateQuickPopoverProps> = ({
  open,
  engine,
  targetLang,
  translating,
  onChangeEngine,
  onToggleTargetLang,
  onSelectRegion,
  onTranslatePage,
  onClose,
}) => {
  if (!open) return null;

  return (
    <>
      <div
        className="fixed inset-0 z-[54]"
        aria-hidden="true"
        onClick={onClose}
      />
      <div
        dir="rtl"
        data-floating-card="true"
        role="dialog"
        aria-label="خيارات الترجمة السريعة"
        onClick={(e) => e.stopPropagation()}
        className="fixed top-[calc(env(safe-area-inset-top,0px)+3.25rem)] left-3 z-[55] w-[212px] rounded-2xl bg-slate-900/95 text-white backdrop-blur-md border border-white/15 shadow-2xl p-3 space-y-2.5"
      >
        {/* زر التبديل: بنت / بدون نت */}
        <div className="space-y-2">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-white/10">
            <button
              type="button"
              onClick={() => onChangeEngine('ai')}
              aria-pressed={engine === 'ai'}
              className={`flex-1 h-8 rounded-lg text-[11px] font-bold inline-flex items-center justify-center gap-1 transition cursor-pointer ${
                engine === 'ai'
                  ? 'bg-sky-500 text-white shadow-sm'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Globe className="w-3.5 h-3.5 shrink-0" />
              <span>بنت</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeEngine('offline')}
              aria-pressed={engine === 'offline'}
              className={`flex-1 h-8 rounded-lg text-[11px] font-bold inline-flex items-center justify-center gap-1 transition cursor-pointer ${
                engine === 'offline'
                  ? 'bg-emerald-500 text-white shadow-sm'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <WifiOff className="w-3.5 h-3.5 shrink-0" />
              <span>بدون نت</span>
            </button>
          </div>

          {/* زر واضح لتبديل اتجاه الترجمة */}
          <button
            type="button"
            onClick={onToggleTargetLang}
            aria-label={
              targetLang === 'ar'
                ? 'تبديل اتجاه الترجمة إلى عربي إلى إنجليزي'
                : 'تبديل اتجاه الترجمة إلى إنجليزي إلى عربي'
            }
            className="w-full h-9 px-2.5 rounded-xl bg-white/10 hover:bg-white/15 active:scale-[0.98] border border-white/15 text-[11px] font-bold text-white inline-flex items-center justify-between gap-2 transition cursor-pointer"
          >
            <span className="flex-1 text-center">
              {targetLang === 'ar' ? 'إنجليزي' : 'عربي'}
            </span>
            <span className="w-6 h-6 rounded-full bg-indigo-500/85 flex items-center justify-center shrink-0 shadow-xs">
              <ArrowLeftRight className="w-3.5 h-3.5 text-white" />
            </span>
            <span className="flex-1 text-center text-sky-300">
              {targetLang === 'ar' ? 'عربي' : 'إنجليزي'}
            </span>
          </button>
        </div>

        {/* الدائرتان الصغيرتان: تحديد جزء / ترجمة الصفحة كاملة */}
        <div className="flex items-center justify-around pt-0.5">
          <button
            type="button"
            disabled={translating}
            onClick={() => {
              onClose();
              onSelectRegion();
            }}
            aria-label="تحديد جزء من الصفحة للترجمة"
            title="تحديد جزء"
            className="group flex flex-col items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <span className="w-11 h-11 rounded-full bg-indigo-500/90 group-hover:bg-indigo-400 group-active:scale-95 text-white shadow-md flex items-center justify-center border border-white/20 transition">
              <Crop className="w-5 h-5" />
            </span>
            <span className="text-[10px] font-semibold text-slate-200">تحديد جزء</span>
          </button>

          <button
            type="button"
            disabled={translating}
            onClick={() => {
              onClose();
              onTranslatePage();
            }}
            aria-label="ترجمة الصفحة بالكامل"
            title="ترجمة الصفحة"
            className="group flex flex-col items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <span className="w-11 h-11 rounded-full bg-sky-500/90 group-hover:bg-sky-400 group-active:scale-95 text-white shadow-md flex items-center justify-center border border-white/20 transition">
              <FileText className="w-5 h-5" />
            </span>
            <span className="text-[10px] font-semibold text-slate-200">الصفحة</span>
          </button>
        </div>
      </div>
    </>
  );
};
