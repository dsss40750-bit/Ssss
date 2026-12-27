import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
  Pencil,
  Plus,
  Share2,
  Sparkles,
  Trash2,
  User,
} from 'lucide-react';
import {
  addDaysLocalIso,
  buildWeeklyScheduleLayout,
  computeSchedulePlanProgress,
  findLectureConflicts,
  formatHijriDateSafe,
  getDayLectureStatuses,
  getUpcomingExamBadges,
  getWeekStartSaturdayIso,
  type LectureLiveStatus,
  type ScheduledLectureBlock,
} from '../../core/plannerLogic.ts';
import { useLiveLocalClock } from '../../core/useLiveLocalClock.ts';
import { BottomSheet } from '../../ui/BottomSheet.tsx';
import { exportWeeklySchedulePng } from './exportSchedulePng.ts';
import type { LectureItem, StudyPlan, TimelineEvent } from './types.ts';

const ROW_HEIGHT = 56; // px per hour

interface WeeklyScheduleGridProps {
  activePlan: StudyPlan | null;
  events: TimelineEvent[];
  todayISO: string;
  onEditLecture: (lecture: LectureItem) => void;
  onDeleteLectureRequest: (lecture: LectureItem) => void;
  onAddLecturePrefill: (prefill: { day: string; startTime: string; endTime: string }) => void;
  onAddTaskForSubject: (subjectName: string) => void;
  onStartFocus?: (subjectName?: string) => void;
  onOpenCreatePlan: () => void;
  onNotify?: (msg: string) => void;
}

const STATUS_BADGE_MAP: Record<LectureLiveStatus, { label: string; cls: string }> = {
  current: {
    label: 'الآن',
    cls: 'bg-rose-600 text-white',
  },
  next: {
    label: 'التالية',
    cls: 'bg-sky-600 text-white',
  },
  upcoming: {
    label: 'قادمة',
    cls: 'bg-slate-200/80 dark:bg-slate-700/80 text-slate-700 dark:text-slate-200',
  },
  done: {
    label: 'انتهت',
    cls: 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300',
  },
};

export const WeeklyScheduleGrid: React.FC<WeeklyScheduleGridProps> = React.memo(
  ({
    activePlan,
    events,
    todayISO,
    onEditLecture,
    onDeleteLectureRequest,
    onAddLecturePrefill,
    onAddTaskForSubject,
    onStartFocus,
    onOpenCreatePlan,
    onNotify,
  }) => {
    const [weekOffset, setWeekOffset] = useState(0);
    const [showHijri, setShowHijri] = useState(true);
    const [exporting, setExporting] = useState(false);
    const [selectedBlock, setSelectedBlock] = useState<ScheduledLectureBlock | null>(null);
    const [conflictModalBlock, setConflictModalBlock] = useState<ScheduledLectureBlock | null>(
      null
    );
    const { nowMinutes } = useLiveLocalClock();

    const longPressTimerRef = useRef<number | null>(null);
    const pointerStartRef = useRef<{ x: number; y: number } | null>(null);
    const scrollerRef = useRef<HTMLDivElement | null>(null);

    useEffect(() => {
      return () => {
        if (longPressTimerRef.current !== null) {
          window.clearTimeout(longPressTimerRef.current);
        }
      };
    }, []);

    const weekStartIso = useMemo(() => {
      const baseSat = getWeekStartSaturdayIso(todayISO);
      return addDaysLocalIso(baseSat, weekOffset * 7);
    }, [todayISO, weekOffset]);

    const lectures = useMemo(() => activePlan?.lectures ?? [], [activePlan]);

    const layout = useMemo(
      () =>
        buildWeeklyScheduleLayout(lectures, {
          weeklyOffDays: activePlan?.weeklyOffDays ?? [],
          minStartHour: 7,
          minEndHour: 17,
        }),
      [lectures, activePlan?.weeklyOffDays]
    );

    const hours = useMemo(() => {
      const list: number[] = [];
      for (let h = layout.startHour; h < layout.endHour; h += 1) list.push(h);
      return list;
    }, [layout.startHour, layout.endHour]);

    const upcomingExams = useMemo(
      () => getUpcomingExamBadges(events, todayISO, 3),
      [events, todayISO]
    );

    const scheduleProgress = useMemo(
      () =>
        computeSchedulePlanProgress({
          activePlan,
          events,
          todayIso: todayISO,
          nowMinutes,
        }),
      [activePlan, events, todayISO, nowMinutes]
    );

    const todayColumnIdx = useMemo(() => {
      for (let i = 0; i < 7; i += 1) {
        if (addDaysLocalIso(weekStartIso, i) === todayISO) return i;
      }
      return -1;
    }, [weekStartIso, todayISO]);

    // Auto-scroll mobile horizontal grid to today on mount/week reset
    useEffect(() => {
      if (todayColumnIdx < 0 || !scrollerRef.current) return;
      const el = scrollerRef.current.querySelector<HTMLElement>(
        `[data-day-idx="${todayColumnIdx}"]`
      );
      el?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
    }, [todayColumnIdx, weekStartIso]);

    const todayLiveStatuses = useMemo(() => {
      if (todayColumnIdx < 0) return {};
      const col = layout.days[todayColumnIdx];
      return getDayLectureStatuses(
        col.blocks.map((b) => b.lecture),
        nowMinutes,
        true
      );
    }, [todayColumnIdx, layout.days, nowMinutes]);

    const clearLongPress = () => {
      if (longPressTimerRef.current !== null) {
        window.clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = null;
      }
      pointerStartRef.current = null;
    };

    const startSlotLongPress = (
      e: React.PointerEvent,
      dayName: string,
      hour: number
    ) => {
      clearLongPress();
      pointerStartRef.current = { x: e.clientX, y: e.clientY };
      longPressTimerRef.current = window.setTimeout(() => {
        const startTime = `${String(hour).padStart(2, '0')}:00`;
        const endHour = Math.min(23, hour + 1);
        const endTime = `${String(endHour).padStart(2, '0')}:00`;
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          try {
            navigator.vibrate(20);
          } catch {
            // ignore
          }
        }
        onAddLecturePrefill({ day: dayName, startTime, endTime });
        clearLongPress();
      }, 480);
    };

    const handleSlotPointerMove = (e: React.PointerEvent) => {
      if (!pointerStartRef.current) return;
      const dx = Math.abs(e.clientX - pointerStartRef.current.x);
      const dy = Math.abs(e.clientY - pointerStartRef.current.y);
      if (dx > 8 || dy > 8) {
        clearLongPress();
      }
    };

    const handleSharePng = async () => {
      if (!activePlan || exporting) return;
      setExporting(true);
      try {
        const isDark =
          typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
        const status = await exportWeeklySchedulePng({
          title: activePlan.title,
          weekStartIso,
          lectures: activePlan.lectures,
          weeklyOffDays: activePlan.weeklyOffDays,
          showHijri,
          dark: isDark,
        });
        if (status === 'downloaded') {
          onNotify?.('تم حفظ صورة الجدول الأسبوعي على جهازك.');
        } else if (status === 'failed') {
          onNotify?.('تعذّر إنشاء صورة الجدول حالياً.');
        }
      } finally {
        setExporting(false);
      }
    };

    const conflictDetails = useMemo(() => {
      if (!conflictModalBlock) return [];
      return findLectureConflicts(
        lectures,
        conflictModalBlock.lecture,
        conflictModalBlock.lecture.id
      );
    }, [conflictModalBlock, lectures]);

    const nowLineTopPx = useMemo(() => {
      const startMin = layout.startHour * 60;
      const endMin = layout.endHour * 60;
      if (nowMinutes < startMin || nowMinutes > endMin) return null;
      return ((nowMinutes - startMin) / 60) * ROW_HEIGHT;
    }, [nowMinutes, layout.startHour, layout.endHour]);

    const weekEndIso = addDaysLocalIso(weekStartIso, 6);

    if (!activePlan) {
      return (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/50 p-6 text-center space-y-3">
          <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
            لا توجد خطة دراسية نشطة بعد
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            أنشئ خطتك الأسبوعية لعرض المحاضرات في جدول واضح مع كشف التعارضات وخط الوقت الحالي.
          </p>
          <button
            type="button"
            onClick={onOpenCreatePlan}
            className="min-h-11 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>إنشاء خطة دراسية</span>
          </button>
        </div>
      );
    }

    return (
      <div className="space-y-2.5">
        {/* 2.8 Upcoming exam countdown strip (nearest 3) */}
        {upcomingExams.length > 0 && (
          <div
            aria-label="الاختبارات القادمة القريبة"
            className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar"
          >
            {upcomingExams.map((ex) => (
              <div
                key={ex.id}
                className={`shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-[11px] font-semibold ${ex.color.softBg} ${ex.color.border} ${ex.color.text}`}
              >
                <span
                  aria-hidden="true"
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: ex.daysUntil <= 2 ? '#e11d48' : ex.color.hex }}
                />
                <span className="whitespace-nowrap">{ex.label}</span>
              </div>
            ))}
          </div>
        )}

        {/* Header: navigation, Hijri toggle, share PNG, and plan completion bar */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="الأسبوع السابق"
                onClick={() => setWeekOffset((w) => w - 1)}
                className="min-w-11 min-h-11 sm:min-w-9 sm:min-h-9 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => setWeekOffset(0)}
                className={`min-h-11 sm:min-h-9 px-3 rounded-xl text-xs font-bold cursor-pointer ${
                  weekOffset === 0
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                }`}
              >
                اليوم
              </button>

              <button
                type="button"
                aria-label="الأسبوع القادم"
                onClick={() => setWeekOffset((w) => w + 1)}
                className="min-w-11 min-h-11 sm:min-w-9 sm:min-h-9 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowHijri((v) => !v)}
                aria-pressed={showHijri}
                aria-label="إظهار أو إخفاء التاريخ الهجري"
                className={`min-h-11 sm:min-h-9 px-2.5 rounded-xl border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                  showHijri
                    ? 'border-sky-300 dark:border-sky-700 bg-sky-50 dark:bg-sky-950/40 text-sky-800 dark:text-sky-200'
                    : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                <CalendarDays className="w-3.5 h-3.5" aria-hidden="true" />
                <span>هجري</span>
              </button>

              <button
                type="button"
                onClick={() => void handleSharePng()}
                disabled={exporting}
                aria-label="تصدير أو مشاركة الجدول الأسبوعي كصورة"
                className="min-h-11 sm:min-h-9 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 disabled:opacity-50 cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">{exporting ? 'جاري التصدير...' : 'مشاركة'}</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-300">
            <span className="font-semibold tabular-nums">
              {weekStartIso.slice(5)} ← {weekEndIso.slice(5)}
              {showHijri && (
                <span className="text-slate-500 dark:text-slate-400">
                  {' '}· {formatHijriDateSafe(weekStartIso, { withYear: true })}
                </span>
              )}
            </span>
            {layout.totalConflicts > 0 && (
              <span className="inline-flex items-center gap-1 font-bold text-amber-700 dark:text-amber-400 tabular-nums">
                <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{layout.totalConflicts} تعارض</span>
              </span>
            )}
          </div>

          {/* 2.9 Plan completion progress bar */}
          {scheduleProgress.total > 0 && (
            <div className="space-y-1 pt-0.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  تقدّم الخطة هذا الأسبوع
                </span>
                <span className="font-bold text-sky-700 dark:text-sky-400 tabular-nums">
                  {scheduleProgress.percent}% ({scheduleProgress.completed}/{scheduleProgress.total})
                </span>
              </div>
              <div
                role="progressbar"
                aria-valuenow={scheduleProgress.percent}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="نسبة إنجاز الخطة الأسبوعية"
                className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"
              >
                <div
                  className="h-full bg-sky-600 dark:bg-sky-500 transition-all duration-300"
                  style={{ width: `${scheduleProgress.percent}%` }}
                />
              </div>
              <p className="text-[10.5px] text-slate-500 dark:text-slate-400 tabular-nums">
                المحاضرات: {scheduleProgress.lecturesDone}/{scheduleProgress.lecturesTotal}
                {' · '}المهام والاختبارات: {scheduleProgress.eventsDone}/{scheduleProgress.eventsTotal}
              </p>
            </div>
          )}
        </div>

        {/* 2.1 Weekly RTL grid: sticky time axis + sticky day headers; 3 days visible on mobile */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div
            ref={scrollerRef}
            className="overflow-x-auto max-h-[68vh] overflow-y-auto snap-x snap-mandatory scroll-smooth"
            aria-label="شبكة الجدول الأسبوعي"
          >
            <div className="flex min-w-full w-max sm:w-full">
              {/* Sticky time axis (in RTL this sits cleanly on the inline-start / right side) */}
              <div className="sticky right-0 z-30 w-12 sm:w-14 shrink-0 bg-slate-50 dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800">
                <div className="sticky top-0 z-40 h-14 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 flex items-center justify-center text-[10px] font-bold text-slate-500 dark:text-slate-400">
                  الوقت
                </div>
                <div className="relative" style={{ height: `${hours.length * ROW_HEIGHT}px` }}>
                  {hours.map((h, i) => (
                    <div
                      key={h}
                      style={{ top: `${i * ROW_HEIGHT}px`, height: `${ROW_HEIGHT}px` }}
                      className="absolute inset-x-0 border-b border-slate-100 dark:border-slate-800/80 flex items-start justify-center pt-1"
                    >
                      <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                        {String(h).padStart(2, '0')}:00
                      </span>
                    </div>
                  ))}
                  {todayColumnIdx >= 0 && nowLineTopPx !== null && (
                    <div
                      style={{ top: `${nowLineTopPx}px` }}
                      className="absolute inset-x-0 -translate-y-1/2 flex justify-center pointer-events-none z-20"
                    >
                      <span className="px-1 py-0.5 rounded bg-rose-600 text-white text-[9px] font-bold leading-none tabular-nums">
                        الآن
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Day columns: mobile ~3 columns visible (calc((100vw - 5rem)/3) / min 106px), desktop 7 equal */}
              <div className="flex flex-1">
                {layout.days.map((col, idx) => {
                  const dayIso = addDaysLocalIso(weekStartIso, idx);
                  const isToday = dayIso === todayISO;
                  return (
                    <div
                      key={col.dayName}
                      data-day-idx={idx}
                      className={`snap-start shrink-0 w-[108px] sm:w-auto sm:flex-1 sm:min-w-[100px] border-l last:border-l-0 border-slate-200 dark:border-slate-800 ${
                        col.isOffDay
                          ? 'bg-slate-100/70 dark:bg-slate-950/60'
                          : isToday
                            ? 'bg-sky-50/45 dark:bg-sky-950/20'
                            : 'bg-white dark:bg-slate-900'
                      }`}
                    >
                      {/* Sticky day header */}
                      <div
                        className={`sticky top-0 z-20 h-14 px-1 border-b border-slate-200 dark:border-slate-800 flex flex-col items-center justify-center text-center ${
                          isToday
                            ? 'bg-sky-100/95 dark:bg-sky-950/90 text-sky-900 dark:text-sky-100'
                            : col.isOffDay
                              ? 'bg-slate-100/95 dark:bg-slate-900/95 text-slate-400 dark:text-slate-500'
                              : 'bg-slate-50/95 dark:bg-slate-900/95 text-slate-800 dark:text-slate-100'
                        }`}
                      >
                        <span className="text-[11.5px] font-bold leading-tight">
                          {col.dayName}
                        </span>
                        <span className="text-[10px] leading-tight tabular-nums opacity-80">
                          {dayIso.slice(5)}
                        </span>
                        {showHijri && (
                          <span className="text-[9.5px] leading-tight opacity-75 truncate max-w-full">
                            {formatHijriDateSafe(dayIso, { short: true })}
                          </span>
                        )}
                      </div>

                      {/* Time slots container */}
                      <div
                        className="relative"
                        style={{ height: `${hours.length * ROW_HEIGHT}px` }}
                      >
                        {col.isOffDay && col.blocks.length === 0 ? (
                          <div className="absolute inset-0 flex items-start justify-center pt-6 pointer-events-none">
                            <span className="text-[10.5px] font-semibold text-slate-400 dark:text-slate-600">
                              إجازة
                            </span>
                          </div>
                        ) : (
                          hours.map((h, hIdx) => (
                            <div
                              key={h}
                              style={{ top: `${hIdx * ROW_HEIGHT}px`, height: `${ROW_HEIGHT}px` }}
                              onPointerDown={(e) => startSlotLongPress(e, col.dayName, h)}
                              onPointerMove={handleSlotPointerMove}
                              onPointerUp={clearLongPress}
                              onPointerCancel={clearLongPress}
                              onDoubleClick={() =>
                                onAddLecturePrefill({
                                  day: col.dayName,
                                  startTime: `${String(h).padStart(2, '0')}:00`,
                                  endTime: `${String(Math.min(23, h + 1)).padStart(2, '0')}:00`,
                                })
                              }
                              title={`اضغط مطولاً أو انقر مرتين لإضافة محاضرة ${col.dayName} ${String(h).padStart(2, '0')}:00`}
                              className="absolute inset-x-0 border-b border-slate-100 dark:border-slate-800/70 hover:bg-sky-50/40 dark:hover:bg-sky-950/25 transition-colors select-none"
                            />
                          ))
                        )}

                        {/* 2.2 Moving red "الآن" line on today's column */}
                        {isToday && nowLineTopPx !== null && (
                          <div
                            aria-hidden="true"
                            style={{ top: `${nowLineTopPx}px` }}
                            className="absolute inset-x-0 h-[2px] bg-rose-600 z-20 pointer-events-none"
                          >
                            <span className="w-2.5 h-2.5 rounded-full bg-rose-600 absolute -right-1 -top-[4px]" />
                          </div>
                        )}

                        {/* Lecture blocks (with side-by-side lanes for overlaps) */}
                        {col.blocks.map((block) => {
                          const topPx =
                            ((block.startMin - layout.startHour * 60) / 60) * ROW_HEIGHT + 2;
                          const heightPx = Math.max(
                            38,
                            ((block.endMin - block.startMin) / 60) * ROW_HEIGHT - 4
                          );
                          const widthPct = 100 / block.laneCount;
                          const startPct = block.laneIndex * widthPct;
                          const liveStatus = isToday
                            ? todayLiveStatuses[block.lecture.id] ?? 'upcoming'
                            : 'upcoming';
                          const isCurrentOrNext = liveStatus === 'current' || liveStatus === 'next';

                          return (
                            <button
                              key={block.lecture.id}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedBlock(block);
                              }}
                              aria-label={`${block.lecture.subjectName}، ${col.dayName} ${block.lecture.startTime} إلى ${block.lecture.endTime}${
                                block.hasConflict ? '، يوجد تعارض' : ''
                              }`}
                              style={{
                                top: `${topPx}px`,
                                height: `${heightPx}px`,
                                insetInlineStart: `calc(${startPct}% + 2px)`,
                                width: `calc(${widthPct}% - 4px)`,
                                borderColor: block.hasConflict ? '#d97706' : block.color.hex,
                              }}
                              className={`absolute z-10 rounded-lg border text-right px-1.5 py-1 overflow-hidden flex flex-col justify-start gap-0.5 cursor-pointer transition active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                                block.color.gridBlock
                              } ${
                                liveStatus === 'current'
                                  ? 'ring-2 ring-rose-500/80 shadow-sm'
                                  : liveStatus === 'next'
                                    ? 'ring-2 ring-sky-500/70'
                                    : liveStatus === 'done'
                                      ? 'opacity-65'
                                      : ''
                              }`}
                            >
                              <div className="flex items-start justify-between gap-1">
                                <span className="text-[10.5px] font-bold leading-tight line-clamp-2">
                                  {block.lecture.subjectName}
                                </span>
                                {block.hasConflict && (
                                  <span
                                    role="button"
                                    tabIndex={0}
                                    aria-label="عرض تفاصيل التعارض"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setConflictModalBlock(block);
                                    }}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter' || e.key === ' ') {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        setConflictModalBlock(block);
                                      }
                                    }}
                                    className="shrink-0 w-4 h-4 rounded-full bg-amber-500 text-white flex items-center justify-center"
                                  >
                                    <AlertTriangle className="w-2.5 h-2.5" aria-hidden="true" />
                                  </span>
                                )}
                              </div>

                              <span className="text-[9.5px] opacity-85 tabular-nums leading-tight">
                                {block.lecture.startTime}–{block.lecture.endTime}
                              </span>

                              {block.lecture.group && heightPx >= 48 && (
                                <span className="text-[9px] font-bold opacity-90 truncate leading-tight">
                                  {block.lecture.group}
                                </span>
                              )}

                              {block.lecture.room && heightPx >= 52 && (
                                <span className="text-[9.5px] opacity-80 truncate leading-tight">
                                  {block.lecture.room}
                                </span>
                              )}

                              {isCurrentOrNext && heightPx >= 64 && (
                                <span
                                  className={`self-start mt-auto px-1 py-0.5 rounded text-[8.5px] font-bold leading-none ${STATUS_BADGE_MAP[liveStatus].cls}`}
                                >
                                  {STATUS_BADGE_MAP[liveStatus].label}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
          <p className="px-3 py-1.5 text-[10.5px] text-slate-500 dark:text-slate-400 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-2">
            <span>اضغط مطولاً على خانة فارغة لإضافة محاضرة باليوم والوقت.</span>
            <button
              type="button"
              onClick={() =>
                onAddLecturePrefill({
                  day: 'السبت',
                  startTime: '08:00',
                  endTime: '09:30',
                })
              }
              className="text-blue-600 dark:text-blue-400 font-bold shrink-0 cursor-pointer"
            >
              + محاضرة
            </button>
          </p>
        </div>

        {/* 2.6 Lecture Details BottomSheet */}
        <BottomSheet
          open={Boolean(selectedBlock)}
          onClose={() => setSelectedBlock(null)}
          title={selectedBlock?.lecture.subjectName}
          subtitle={
            selectedBlock
              ? `${selectedBlock.lecture.day} · ${selectedBlock.lecture.startTime}–${selectedBlock.lecture.endTime}`
              : undefined
          }
        >
          {selectedBlock && (
            <div className="space-y-4">
              <div className="space-y-2 text-xs text-slate-700 dark:text-slate-200">
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-slate-400" aria-hidden="true" />
                  <span className="tabular-nums">
                    {selectedBlock.lecture.startTime} – {selectedBlock.lecture.endTime}
                  </span>
                </div>
                {selectedBlock.lecture.group && (
                  <div className="flex items-center gap-2">
                    <span className="w-4 h-4 rounded bg-blue-100 dark:bg-blue-900/50 text-blue-700 dark:text-blue-300 text-[10px] font-bold flex items-center justify-center shrink-0">
                      م
                    </span>
                    <span>المجموعة / الشعبة: {selectedBlock.lecture.group}</span>
                  </div>
                )}
                {selectedBlock.lecture.room && (
                  <div className="flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-slate-400" aria-hidden="true" />
                    <span>القاعة: {selectedBlock.lecture.room}</span>
                  </div>
                )}
                {selectedBlock.lecture.instructor && (
                  <div className="flex items-center gap-2">
                    <User className="w-4 h-4 text-slate-400" aria-hidden="true" />
                    <span>الدكتور / المعيد: {selectedBlock.lecture.instructor}</span>
                  </div>
                )}
                {selectedBlock.hasConflict && (
                  <button
                    type="button"
                    onClick={() => {
                      const blk = selectedBlock;
                      setSelectedBlock(null);
                      setConflictModalBlock(blk);
                    }}
                    className="w-full min-h-11 px-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 text-xs font-bold flex items-center gap-2 cursor-pointer"
                  >
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" aria-hidden="true" />
                    <span>توجد محاضرة متعارضة في نفس الوقت — عرض التفاصيل</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {onStartFocus && (
                  <button
                    type="button"
                    onClick={() => {
                      const subj = selectedBlock.lecture.subjectName;
                      setSelectedBlock(null);
                      onStartFocus(subj);
                    }}
                    className="min-h-11 px-3 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4" aria-hidden="true" />
                    <span>ابدأ جلسة تركيز لهذه المادة</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    const subj = selectedBlock.lecture.subjectName;
                    setSelectedBlock(null);
                    onAddTaskForSubject(subj);
                  }}
                  className="min-h-11 px-3 rounded-xl border border-blue-300 dark:border-blue-700 bg-blue-50 dark:bg-blue-950/40 text-blue-800 dark:text-blue-200 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span>أضف مهمة لهذه المادة</span>
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    const lec = selectedBlock.lecture;
                    setSelectedBlock(null);
                    onEditLecture(lec);
                  }}
                  className="min-h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Pencil className="w-4 h-4" aria-hidden="true" />
                  <span>تعديل</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const lec = selectedBlock.lecture;
                    setSelectedBlock(null);
                    onDeleteLectureRequest(lec);
                  }}
                  className="min-h-11 px-3 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                  <span>حذف</span>
                </button>
              </div>
            </div>
          )}
        </BottomSheet>

        {/* 2.5 Conflict details modal */}
        <BottomSheet
          open={Boolean(conflictModalBlock)}
          onClose={() => setConflictModalBlock(null)}
          title="تفاصيل التعارض في الجدول"
          subtitle={
            conflictModalBlock
              ? `${conflictModalBlock.lecture.subjectName} (${conflictModalBlock.lecture.day} ${conflictModalBlock.lecture.startTime}–${conflictModalBlock.lecture.endTime})`
              : undefined
          }
        >
          {conflictModalBlock && (
            <div className="space-y-3 text-xs">
              <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                تتداخل هذه المحاضرة زمنياً مع المحاضرات التالية:
              </p>
              <ul className="space-y-2">
                {conflictDetails.map((c) => (
                  <li
                    key={c.id}
                    className="rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/30 p-3 flex items-center justify-between gap-2"
                  >
                    <div>
                      <p className="font-bold text-amber-950 dark:text-amber-100">{c.subjectName}</p>
                      <p className="text-[11px] text-amber-800 dark:text-amber-300 tabular-nums">
                        {c.day} · {c.startTime}–{c.endTime}
                        {c.room ? ` · ${c.room}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setConflictModalBlock(null);
                        onEditLecture(c);
                      }}
                      className="min-h-10 px-3 rounded-lg bg-amber-600 text-white font-semibold cursor-pointer"
                    >
                      تعديل
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </BottomSheet>
      </div>
    );
  }
);
WeeklyScheduleGrid.displayName = 'WeeklyScheduleGrid';
