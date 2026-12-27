import React, { useMemo, useRef } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  User,
} from 'lucide-react';
import { normalizeArabic } from '../../contract/arabic.ts';
import { DAY_NAMES_BY_JS_INDEX, type LectureItem, type StudyPlan } from './types.ts';

interface DayViewProps {
  now: Date;
  activePlan: StudyPlan | null;
  selectedDayIdx: number;
  onSelectDayIdx: (idx: number) => void;
  searchQuery: string;
  onOpenAddLecture: () => void;
  onEditLecture: (lec: LectureItem) => void;
  onDeleteLectureRequest: (lec: LectureItem) => void;
  onOpenCreatePlan: () => void;
  onOpenAiAssistant?: () => void;
  onOpenAiImport?: () => void;
}

export const DayView: React.FC<DayViewProps> = React.memo(({
  now,
  activePlan,
  selectedDayIdx,
  onSelectDayIdx,
  searchQuery,
  onOpenAddLecture,
  onEditLecture,
  onDeleteLectureRequest,
  onOpenCreatePlan,
  onOpenAiAssistant,
  onOpenAiImport,
}) => {
  const dayWheelTouchStartRef = useRef<{ x: number; y: number } | null>(null);
  const selectedDayName = DAY_NAMES_BY_JS_INDEX[selectedDayIdx];

  const dayLectures = useMemo(() => {
    if (!activePlan) return [];
    const normQ = normalizeArabic(searchQuery);
    return activePlan.lectures.filter((l) => {
      const matchDay = normalizeArabic(l.day) === normalizeArabic(selectedDayName);
      if (!normQ) return matchDay;
      return (
        matchDay &&
        (normalizeArabic(l.subjectName).includes(normQ) ||
          (l.room && normalizeArabic(l.room).includes(normQ)) ||
          (l.instructor && normalizeArabic(l.instructor).includes(normQ)))
      );
    });
  }, [activePlan, selectedDayName, searchQuery]);

  const stepDayWheel = (dir: -1 | 1) => {
    const order = [6, 0, 1, 2, 3, 4, 5]; // السبت -> الجمعة
    const pos = order.indexOf(selectedDayIdx);
    const nextPos = (pos + dir + 7) % 7;
    onSelectDayIdx(order[nextPos]);
  };

  return (
    <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-2.5">
      <div
        onTouchStart={(e) => {
          const t = e.touches[0];
          if (!t) return;
          dayWheelTouchStartRef.current = { x: t.clientX, y: t.clientY };
        }}
        onTouchEnd={(e) => {
          const start = dayWheelTouchStartRef.current;
          dayWheelTouchStartRef.current = null;
          if (!start) return;
          const t = e.changedTouches[0];
          if (!t) return;
          const dx = t.clientX - start.x;
          const dy = t.clientY - start.y;
          if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.25) {
            stepDayWheel(dx > 0 ? -1 : 1);
          }
        }}
        className="flex items-center justify-between mb-2 touch-pan-y"
      >
        <button
          type="button"
          onClick={() => stepDayWheel(-1)}
          aria-label="اليوم السابق"
          className="w-11 h-11 sm:w-9 sm:h-9 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 active:scale-90 cursor-pointer"
        >
          <ChevronRight className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-2">
          <span className="text-sm font-bold text-slate-900 dark:text-white">
            {selectedDayName}
          </span>
          {selectedDayIdx === now.getDay() && (
            <span className="text-[10px] font-bold text-blue-600 dark:text-blue-400">اليوم</span>
          )}
          {activePlan && (
            <button
              type="button"
              onClick={onOpenAddLecture}
              className="min-h-8 px-2.5 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-300 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
              aria-label="إضافة محاضرة"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>محاضرة</span>
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => stepDayWheel(1)}
          aria-label="اليوم التالي"
          className="w-11 h-11 sm:w-9 sm:h-9 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 active:scale-90 cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
      </div>

      {!activePlan ? (
        <div
          data-testid="tasks-empty-plan"
          className="rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-dashed border-slate-200 dark:border-slate-700 p-3 flex flex-col items-center text-center gap-2"
        >
          <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
            لا توجد خطة دراسية نشطة بعد
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 max-w-xs leading-relaxed">
            أنشئ خطتك الدراسية عبر المساعد الذكي أو يدوياً لتفعيل الجدول الأسبوعي وتواريخ الإجازات
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-0.5">
            {(onOpenAiAssistant || onOpenAiImport) && (
              <button
                type="button"
                onClick={() => {
                  if (onOpenAiAssistant) onOpenAiAssistant();
                  else if (onOpenAiImport) onOpenAiImport();
                }}
                className="min-h-11 px-3.5 rounded-xl bg-blue-600 text-white text-xs font-bold inline-flex items-center gap-1.5 active:scale-95 transition cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>إنشاء عبر المساعد الذكي</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenCreatePlan}
              className="min-h-11 px-3.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 active:scale-95 transition cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>إضافة خطة يدوياً</span>
            </button>
          </div>
        </div>
      ) : dayLectures.length > 0 ? (
        <div
          onTouchStart={(e) => e.stopPropagation()}
          onTouchMove={(e) => e.stopPropagation()}
          onTouchEnd={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          className="flex gap-2 overflow-x-auto pb-1 snap-x snap-mandatory touch-pan-x"
        >
          {dayLectures.map((lec) => (
            <div
              key={lec.id}
              className="min-w-[180px] shrink-0 snap-start flex-1 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700 p-2.5 flex flex-col justify-between gap-1.5"
            >
              <div className="flex items-start justify-between gap-1">
                <div className="font-bold text-xs text-slate-900 dark:text-white truncate">
                  {lec.subjectName}
                </div>
                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onEditLecture(lec)}
                    aria-label={`تعديل محاضرة ${lec.subjectName}`}
                    className="min-w-10 min-h-10 sm:min-w-8 sm:min-h-8 flex items-center justify-center rounded-lg text-slate-500 hover:text-blue-600 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                  >
                    <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteLectureRequest(lec)}
                    aria-label={`حذف محاضرة ${lec.subjectName}`}
                    className="min-w-10 min-h-10 sm:min-w-8 sm:min-h-8 flex items-center justify-center rounded-lg text-slate-500 hover:text-rose-600 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-1 text-[11px] text-blue-600 dark:text-blue-400 font-medium tabular-nums">
                <Clock className="w-3 h-3 shrink-0" />
                <span dir="ltr">
                  {lec.startTime} - {lec.endTime}
                </span>
              </div>

              <div className="flex flex-col gap-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                {lec.room && (
                  <div className="flex items-center gap-1 truncate">
                    <MapPin className="w-3 h-3 shrink-0" />
                    <span className="truncate">{lec.room}</span>
                  </div>
                )}
                {lec.instructor && (
                  <div className="flex items-center gap-1 truncate">
                    <User className="w-3 h-3 shrink-0" />
                    <span className="truncate">{lec.instructor}</span>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="h-14 rounded-xl bg-slate-50 dark:bg-slate-800/40 flex items-center justify-center text-xs text-slate-500 dark:text-slate-400">
          {activePlan.weeklyOffDays.includes(selectedDayIdx) ? 'إجازة أسبوعية' : 'لا محاضرات في هذا اليوم'}
        </div>
      )}
    </div>
  );
});
