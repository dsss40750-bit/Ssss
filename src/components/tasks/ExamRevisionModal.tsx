import React from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { buildExamRevisionPlan, type ExamRevisionPlanResult } from '../../core/plannerLogic.ts';
import type { StudyPlan, TimelineEvent } from './types.ts';

interface ExamRevisionModalProps {
  examPlanSource: TimelineEvent | null;
  onClose: () => void;
  dailyMin: number;
  setDailyMin: (n: number) => void;
  todayISO: string;
  activePlan: StudyPlan | null;
  events: TimelineEvent[];
  subjects: Array<{ id: string; name: string }>;
  documents: Array<{ id: string; name: string; pageCount: number; subjectId?: string | null }>;
  onApprove: (created: TimelineEvent[]) => void;
}

export const ExamRevisionModal: React.FC<ExamRevisionModalProps> = ({
  examPlanSource,
  onClose,
  dailyMin,
  setDailyMin,
  todayISO,
  activePlan,
  events,
  subjects,
  documents,
  onApprove,
}) => {
  if (!examPlanSource) return null;

  const subjectName = examPlanSource.subjectName || examPlanSource.title;
  const matchedSubject = subjects.find(
    (s) => s.name.trim().toLowerCase() === subjectName.trim().toLowerCase()
  );
  const linkedDocs = matchedSubject
    ? documents.filter((d) => d.subjectId === matchedSubject.id)
    : [];
  const planPreview: ExamRevisionPlanResult = buildExamRevisionPlan({
    examTitle: examPlanSource.title,
    subjectName,
    examDate: examPlanSource.startDate,
    todayIso: todayISO,
    difficulty: examPlanSource.difficulty ?? 'medium',
    dailyStudyMinutes: dailyMin,
    weeklyOffDays: activePlan?.weeklyOffDays ?? [],
    events,
    lectures: activePlan?.lectures ?? [],
    documents: linkedDocs.map((d) => ({ id: d.id, name: d.name, pageCount: d.pageCount })),
    language: 'ar',
  });

  const modal = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`معاينة خطة المراجعة: ${subjectName}`}
      className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-3"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[85vh] flex flex-col rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              معاينة خطة المراجعة: {subjectName}
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              الاختبار: {examPlanSource.startDate} · متاح {planPreview.totalAvailableDays} يوم
              {planPreview.totalPages > 0 ? ` · ${planPreview.totalPages} صفحة` : ' · بدون ملفات مرتبطة'}
            </p>
          </div>
          <button
            type="button"
            aria-label="إغلاق معاينة خطة المراجعة"
            onClick={onClose}
            className="w-10 h-10 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto space-y-3 text-xs">
          <label className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 px-3 py-2">
            <span className="font-semibold text-slate-700 dark:text-slate-200">
              وقت المذاكرة اليومي (دقيقة):
            </span>
            <input
              type="number"
              min={30}
              max={480}
              step={15}
              value={dailyMin}
              onChange={(e) => setDailyMin(Math.max(30, Math.min(480, Number(e.target.value) || 90)))}
              className="w-20 min-h-9 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs tabular-nums"
            />
          </label>

          {planPreview.warning && (
            <div className="rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 p-3 text-amber-900 dark:text-amber-100 leading-relaxed">
              {planPreview.warning}
            </div>
          )}

          {planPreview.days.length > 0 ? (
            <ul className="space-y-2">
              {planPreview.days.map((d, idx) => (
                <li
                  key={`${d.dateIso}-${idx}`}
                  className={`rounded-xl border p-2.5 flex items-start justify-between gap-2 ${
                    d.phase === 'quick_review'
                      ? 'border-rose-200 dark:border-rose-900/60 bg-rose-50/50 dark:bg-rose-950/20'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40'
                  }`}
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                        {d.dateIso}
                      </span>
                      <span
                        className={`text-[10px] font-semibold ${
                          d.phase === 'quick_review'
                            ? 'text-rose-700 dark:text-rose-300'
                            : 'text-sky-700 dark:text-sky-300'
                        }`}
                      >
                        · {d.phase === 'quick_review' ? 'مراجعة سريعة' : 'مذاكرة'}
                      </span>
                    </div>
                    <p className="font-medium text-slate-800 dark:text-slate-200">{d.title}</p>
                    {d.notes && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">{d.notes}</p>
                    )}
                  </div>
                  <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 tabular-nums shrink-0">
                    {d.estimatedMinutes} د
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-center text-slate-500 py-4">لا توجد أيام متاحة لبناء الخطة.</p>
          )}
        </div>

        <div className="p-3.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-11 px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold cursor-pointer"
          >
            إلغاء
          </button>
          <button
            type="button"
            disabled={!planPreview.ok || planPreview.days.length === 0}
            onClick={() => {
              const created: TimelineEvent[] = planPreview.days.map((d, i) => ({
                id: `rev_${Date.now().toString(36)}_${i}`,
                type: 'assignment',
                title: d.title,
                subjectName,
                startDate: d.dateIso,
                scheduledTime: '17:00',
                estimatedMinutes: d.estimatedMinutes,
                priority: d.phase === 'quick_review' ? 'high' : 'medium',
                completed: false,
                bgStyle: d.phase === 'quick_review' ? 'exams' : 'none',
                notes: d.notes,
              }));
              onApprove(created);
            }}
            className="min-h-11 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            اعتماد وحفظ الخطة ({planPreview.days.length})
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modal, document.body) : modal;
};
