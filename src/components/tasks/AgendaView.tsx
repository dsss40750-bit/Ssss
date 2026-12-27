import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  FileText,
  Palmtree,
  Sparkles,
} from 'lucide-react';
import {
  addDaysLocalIso,
  buildDailyAgenda,
  formatHijriDateSafe,
  type AgendaItem,
} from '../../core/plannerLogic.ts';
import { useLiveLocalClock } from '../../core/useLiveLocalClock.ts';
import type { LectureItem, StudyPlan, TimelineEvent } from './types.ts';

interface AgendaViewProps {
  activePlan: StudyPlan | null;
  events: TimelineEvent[];
  todayISO: string;
  nowMinutes?: number;
  onToggleEventCompleted: (id: string) => void;
  onEditEvent: (ev: TimelineEvent) => void;
  onEditLecture: (lec: LectureItem) => void;
  onStartFocus?: (subjectName?: string) => void;
}

const KIND_LABELS: Record<AgendaItem['kind'], string> = {
  lecture: 'محاضرة',
  exam: 'اختبار',
  assignment: 'مهمة',
  activity: 'نشاط',
  occasion: 'مناسبة',
};

export const AgendaView: React.FC<AgendaViewProps> = React.memo(
  ({
    activePlan,
    events,
    todayISO,
    nowMinutes: nowMinutesProp,
    onToggleEventCompleted,
    onEditEvent,
    onEditLecture,
    onStartFocus,
  }) => {
    const liveClock = useLiveLocalClock();
    const [selectedDateIso, setSelectedDateIso] = useState(todayISO);
    const [showHijri, setShowHijri] = useState(true);
    const nowMinutes = typeof nowMinutesProp === 'number' ? nowMinutesProp : liveClock.nowMinutes;

    const items = useMemo(
      () =>
        buildDailyAgenda(
          selectedDateIso,
          activePlan?.lectures ?? [],
          events,
          todayISO,
          nowMinutes
        ),
      [selectedDateIso, activePlan?.lectures, events, todayISO, nowMinutes]
    );

    const dayLabel = useMemo(() => {
      const [y, m, d] = selectedDateIso.split('-').map(Number);
      const dt = new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1, 12, 0, 0));
      return new Intl.DateTimeFormat('ar-SA', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        timeZone: 'UTC',
      }).format(dt);
    }, [selectedDateIso]);

    const isToday = selectedDateIso === todayISO;

    const renderKindIcon = (kind: AgendaItem['kind']) => {
      switch (kind) {
        case 'lecture':
          return <BookOpen className="w-4 h-4" aria-hidden="true" />;
        case 'exam':
          return <FileText className="w-4 h-4" aria-hidden="true" />;
        case 'occasion':
          return <Palmtree className="w-4 h-4" aria-hidden="true" />;
        default:
          return <ClipboardList className="w-4 h-4" aria-hidden="true" />;
      }
    };

    return (
      <div className="space-y-2.5">
        {/* Date navigation header */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 flex items-center justify-between gap-2">
          <button
            type="button"
            aria-label="اليوم السابق"
            onClick={() => setSelectedDateIso((d) => addDaysLocalIso(d, -1))}
            className="min-w-11 min-h-11 sm:min-w-9 sm:min-h-9 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-700 dark:text-slate-200 cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </button>

          <div className="text-center min-w-0 flex-1">
            <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
              {dayLabel}
              {isToday ? ' (اليوم)' : ''}
            </p>
            {showHijri && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {formatHijriDateSafe(selectedDateIso, { withYear: true })}
              </p>
            )}
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label="إظهار أو إخفاء التاريخ الهجري"
              aria-pressed={showHijri}
              onClick={() => setShowHijri((v) => !v)}
              className={`min-w-11 min-h-11 sm:min-w-9 sm:min-h-9 rounded-xl flex items-center justify-center cursor-pointer ${
                showHijri
                  ? 'bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
              }`}
            >
              <CalendarDays className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="اليوم التالي"
              onClick={() => setSelectedDateIso((d) => addDaysLocalIso(d, 1))}
              className="min-w-11 min-h-11 sm:min-w-9 sm:min-h-9 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {!isToday && (
          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => setSelectedDateIso(todayISO)}
              className="min-h-9 px-3 rounded-lg bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 text-xs font-semibold cursor-pointer"
            >
              العودة إلى اليوم
            </button>
          </div>
        )}

        {/* Merged chronological timeline */}
        {items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/50 p-6 text-center space-y-2.5">
            <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
              لا توجد محاضرات أو مهام في هذا اليوم
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              استمتع بوقتك أو ابدأ جلسة تركيز قصيرة لمراجعة بطاقاتك.
            </p>
            {onStartFocus && (
              <button
                type="button"
                onClick={() => onStartFocus()}
                className="min-h-11 px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Sparkles className="w-4 h-4 text-sky-600" aria-hidden="true" />
                <span>ابدأ جلسة تركيز</span>
              </button>
            )}
          </div>
        ) : (
          <ol className="space-y-2" aria-label="الأجندة اليومية المرتبة زمنياً">
            {items.map((item) => {
              const isEvent = Boolean(item.eventRef);
              return (
                <li
                  key={item.id}
                  className={`rounded-2xl border bg-white dark:bg-slate-900 p-3 flex items-center gap-3 transition ${
                    item.liveStatus === 'current'
                      ? 'border-rose-400 dark:border-rose-700 ring-1 ring-rose-400/50'
                      : item.liveStatus === 'next'
                        ? 'border-sky-400 dark:border-sky-700'
                        : 'border-slate-200 dark:border-slate-800'
                  } ${item.completed ? 'opacity-70' : ''}`}
                >
                  {/* Time column */}
                  <div className="w-14 shrink-0 text-center tabular-nums">
                    <span className="block text-xs font-bold text-slate-800 dark:text-slate-100">
                      {item.timeLabel || '—'}
                    </span>
                    {item.endTimeLabel && (
                      <span className="block text-[10px] text-slate-400 dark:text-slate-500">
                        {item.endTimeLabel}
                      </span>
                    )}
                  </div>

                  {/* Color indicator */}
                  <div
                    aria-hidden="true"
                    className="w-1 self-stretch rounded-full shrink-0"
                    style={{ backgroundColor: item.color.hex }}
                  />

                  {/* Main content */}
                  <button
                    type="button"
                    onClick={() => {
                      if (item.lectureRef) onEditLecture(item.lectureRef);
                      else if (item.eventRef) onEditEvent(item.eventRef);
                    }}
                    className="flex-1 min-w-0 text-right space-y-0.5 cursor-pointer"
                  >
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className={`inline-flex items-center gap-1 text-[10.5px] font-semibold ${item.color.text}`}>
                        {renderKindIcon(item.kind)}
                        <span>{KIND_LABELS[item.kind]}</span>
                      </span>
                      {item.liveStatus === 'current' && (
                        <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold leading-none">
                          الآن
                        </span>
                      )}
                      {item.liveStatus === 'next' && (
                        <span className="px-1.5 py-0.5 rounded bg-sky-600 text-white text-[10px] font-bold leading-none">
                          التالية
                        </span>
                      )}
                    </div>
                    <p
                      className={`text-xs font-bold text-slate-900 dark:text-slate-100 truncate ${
                        item.completed ? 'line-through' : ''
                      }`}
                    >
                      {item.title}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {[
                        item.subjectName && item.subjectName !== item.title ? item.subjectName : null,
                        item.room ? `قاعة ${item.room}` : null,
                        item.instructor || null,
                        item.estimatedMinutes ? `${item.estimatedMinutes} د` : null,
                      ]
                        .filter(Boolean)
                        .join(' · ') || '—'}
                    </p>
                  </button>

                  {/* Quick complete toggle for tasks/exams */}
                  {isEvent && item.kind !== 'occasion' && item.eventRef && (
                    <button
                      type="button"
                      aria-label={item.completed ? `إلغاء إكمال ${item.title}` : `إكمال ${item.title}`}
                      onClick={() => onToggleEventCompleted(item.eventRef!.id)}
                      className={`min-w-11 min-h-11 rounded-xl flex items-center justify-center shrink-0 cursor-pointer transition ${
                        item.completed
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-500 hover:bg-emerald-50 dark:hover:bg-emerald-950/30'
                      }`}
                    >
                      <Check className="w-4 h-4" aria-hidden="true" />
                    </button>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </div>
    );
  }
);
AgendaView.displayName = 'AgendaView';
