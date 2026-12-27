import React from 'react';
import { createPortal } from 'react-dom';
import { Check, Pencil, Trash2, X } from 'lucide-react';
import { useBackHandler } from '../../core/androidBack.ts';
import type { StudyPlan } from './types.ts';

interface ArchiveSheetProps {
  open: boolean;
  onClose: () => void;
  plans: StudyPlan[];
  activePlan: StudyPlan | null;
  todayISO: string;
  onSelectPlan: (planId: string) => void;
  onEditPlan: (plan: StudyPlan) => void;
  onDeletePlanRequest: (plan: StudyPlan) => void;
  onOpenCreatePlan: () => void;
}

export const ArchiveSheet: React.FC<ArchiveSheetProps> = ({
  open,
  onClose,
  plans,
  activePlan,
  todayISO,
  onSelectPlan,
  onEditPlan,
  onDeletePlanRequest,
  onOpenCreatePlan,
}) => {
  useBackHandler(open, onClose);
  if (!open) return null;

  const sheet = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="أرشيف الخطط"
      className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-end justify-center"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-t-3xl bg-white dark:bg-slate-900 p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] space-y-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <span className="text-sm font-bold text-slate-900 dark:text-slate-100">أرشيف الخطط</span>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق أرشيف الخطط"
            className="w-11 h-11 sm:w-9 sm:h-9 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-2 max-h-72 overflow-y-auto">
          {plans.length === 0 ? (
            <div className="py-5 px-3 text-center space-y-2.5">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                لا توجد خطط دراسية محفوظة بعد
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenCreatePlan();
                }}
                className="min-h-11 px-4 rounded-xl bg-blue-600 text-white text-xs font-bold cursor-pointer"
              >
                إضافة خطة دراسية
              </button>
            </div>
          ) : (
            plans.map((p) => {
              const isFuture = p.startDate > todayISO;
              const isActive = activePlan ? p.id === activePlan.id : false;
              return (
                <div
                  key={p.id}
                  className={`w-full p-2.5 rounded-xl border flex items-center justify-between gap-2 ${
                    isActive
                      ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-950/30'
                      : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelectPlan(p.id);
                      onClose();
                    }}
                    className="flex-1 text-right min-w-0 cursor-pointer py-1"
                  >
                    <div className="text-xs font-bold flex items-center gap-1.5 text-slate-900 dark:text-slate-100">
                      <span className="truncate">{p.title}</span>
                      {isFuture && (
                        <span className="text-[10px] font-semibold text-amber-700 dark:text-amber-300 shrink-0">
                          · معلّقة
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums" dir="ltr">
                      {p.startDate} → {p.endDate} • {p.lectures.length} محاضرة
                    </div>
                  </button>
                  <div className="flex items-center gap-1 shrink-0">
                    {isActive && <Check className="w-4 h-4 text-blue-600" aria-label="الخطة النشطة" />}
                    <button
                      type="button"
                      onClick={() => onEditPlan(p)}
                      aria-label={`تعديل خطة ${p.title}`}
                      className="w-11 h-11 sm:w-9 sm:h-9 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/50 flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                    >
                      <Pencil className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeletePlanRequest(p)}
                      aria-label={`حذف خطة ${p.title}`}
                      className="w-11 h-11 sm:w-9 sm:h-9 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(sheet, document.body) : sheet;
};
