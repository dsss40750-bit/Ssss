import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarClock,
  CalendarRange,
  ChevronDown,
  ClipboardList,
  ExternalLink,
  RotateCcw,
  Sun,
  X,
} from 'lucide-react';
import type {
  ExamItem,
  NumeralStyleOption,
  SemesterItem,
  StudyPlanItem,
  Subject,
  TaskItem,
} from '../../contract/types.ts';
import {
  addDaysIso,
  formatHijriInfo,
  getDaysDiff,
  getLocalTodayIso,
} from '../../ui/StudyTimelineCard.tsx';
import { triggerHaptic } from '../../core/haptics.ts';
import {
  computeCompactTimelinePercent,
  resolvePlanRolloverDate,
} from '../../core/planClock.ts';
import { useLiveLocalClock } from '../../core/useLiveLocalClock.ts';
import {
  TIMELINE_ZOOM_CONFIGS,
  buildHolidayBands,
  computeCenteredScrollLeft,
  computeRtlFillWidth,
  dayOffsetToRtlX,
  getHolidayInfoForDate,
  getRtlTrackWidth,
  loadTimelineZoomMode,
  rtlXToDayOffset,
  saveTimelineZoomMode,
  type HolidayBand,
  type TimelineZoomMode,
} from '../../core/planTimeline.ts';

interface CompactPlanTimelineProps {
  language: 'ar' | 'en';
  numeralStyle?: NumeralStyleOption;
  tasks: TaskItem[];
  exams: ExamItem[];
  subjects: Subject[];
  activePlan?: StudyPlanItem | null;
  activeSemester?: SemesterItem | null;
  hapticsEnabled?: boolean;
  onEditTask?: (taskId: string) => void;
  onEditExam?: (examId: string) => void;
}

interface TimelineMilestone {
  id: string;
  kind: 'exam' | 'task' | 'holiday';
  title: string;
  dateIso: string;
  endDateIso?: string;
  time?: string;
  dayOffset: number;
  subjectName?: string;
  subjectColor?: string;
  completed?: boolean;
  isOverdue?: boolean;
  rawId: string;
}

const ARABIC_INDIC_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
const ZOOM_MODES: TimelineZoomMode[] = ['day', 'week', 'month'];
const TRACK_LEFT_OVERLAP_PX = 24;

function isValidIsoDate(value?: string | null): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}/.test(value)) return false;
  const [y, m, d] = value.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function applyNumeralStyle(value: string | number, useArabicIndic: boolean): string {
  const str = String(value);
  if (useArabicIndic) {
    return str.replace(/\d/g, (d) => ARABIC_INDIC_DIGITS[Number(d)] ?? d);
  }
  return str.replace(/[٠-٩]/g, (d) => String(ARABIC_INDIC_DIGITS.indexOf(d)));
}

function formatGregorianFull(dateIso: string, isAr: boolean): string {
  if (!isValidIsoDate(dateIso)) return dateIso || '';
  const [y, m, d] = dateIso.slice(0, 10).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  try {
    return new Intl.DateTimeFormat(isAr ? 'ar-EG' : 'en-US', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(dt);
  } catch {
    return dateIso;
  }
}

function formatDayName(dateIso: string, isAr: boolean): string {
  if (!isValidIsoDate(dateIso)) return '';
  const [y, m, d] = dateIso.slice(0, 10).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  try {
    return new Intl.DateTimeFormat(isAr ? 'ar-EG' : 'en-US', {
      weekday: 'long',
      timeZone: 'UTC',
    }).format(dt);
  } catch {
    return '';
  }
}

function formatShortWeekday(dateIso: string, isAr: boolean): string {
  if (!isValidIsoDate(dateIso)) return '';
  const [y, m, d] = dateIso.slice(0, 10).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  try {
    return new Intl.DateTimeFormat(isAr ? 'ar-EG' : 'en-US', {
      weekday: 'short',
      timeZone: 'UTC',
    }).format(dt);
  } catch {
    return '';
  }
}

function formatGregorianTick(dateIso: string, isMonthZoom: boolean, isAr: boolean): string {
  if (!isValidIsoDate(dateIso)) return '';
  const [y, m, d] = dateIso.slice(0, 10).split('-').map(Number);
  if (!isMonthZoom) return `${d}/${m}`;
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  try {
    return new Intl.DateTimeFormat(isAr ? 'ar-EG' : 'en-US', {
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    }).format(dt);
  } catch {
    return `${d}/${m}`;
  }
}

export const CompactPlanTimeline: React.FC<CompactPlanTimelineProps> = ({
  language,
  numeralStyle = 'western',
  tasks,
  exams,
  subjects,
  activePlan,
  activeSemester,
  hapticsEnabled = true,
  onEditTask,
  onEditExam,
}) => {
  const isAr = language === 'ar';
  const useArabicIndic = isAr && numeralStyle === 'arabic_indic';
  const { todayIso } = useLiveLocalClock();
  const prevTodayIsoRef = useRef<string>(todayIso);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const zoomMenuRef = useRef<HTMLDivElement | null>(null);
  const isProgrammaticScrollRef = useRef(true);
  const scrollGuardTimerRef = useRef<number | null>(null);
  const dragStateRef = useRef<{ active: boolean; startX: number; scrollLeft: number }>({
    active: false,
    startX: 0,
    scrollLeft: 0,
  });

  const [zoomMode, setZoomMode] = useState<TimelineZoomMode>(() => loadTimelineZoomMode());
  const [zoomMenuOpen, setZoomMenuOpen] = useState(false);
  const [selectedMilestone, setSelectedMilestone] = useState<TimelineMilestone | null>(null);
  const [focusedDateIso, setFocusedDateIso] = useState<string>(todayIso);
  const focusedDateRef = useRef<string>(todayIso);

  useEffect(() => {
    const prevToday = prevTodayIsoRef.current;
    if (prevToday !== todayIso) {
      prevTodayIsoRef.current = todayIso;
      setFocusedDateIso((curr) =>
        resolvePlanRolloverDate({
          currentFocusedIso: curr,
          prevTodayIso: prevToday,
          nextTodayIso: todayIso,
        })
      );
    }
  }, [todayIso]);

  useEffect(() => {
    focusedDateRef.current = focusedDateIso;
  }, [focusedDateIso]);

  const zoomConfig = TIMELINE_ZOOM_CONFIGS[zoomMode];

  // Close zoom popover on outside click or Escape
  useEffect(() => {
    if (!zoomMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (zoomMenuRef.current && !zoomMenuRef.current.contains(e.target as Node)) {
        setZoomMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setZoomMenuOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [zoomMenuOpen]);

  const subjectById = useMemo(() => {
    const map = new Map<string, Subject>();
    for (const s of subjects) map.set(s.id, s);
    return map;
  }, [subjects]);

  // Compute plan progress bounds & completion percent safely anchored around today
  const timelineMeta = useMemo(() => {
    const defaultStart = addDaysIso(todayIso, -18);
    const defaultEnd = addDaysIso(todayIso, 48);

    const hasValidPlanDates =
      isValidIsoDate(activePlan?.startDate) && isValidIsoDate(activePlan?.endDate);
    const rawPlanStart = isValidIsoDate(activePlan?.startDate)
      ? activePlan!.startDate.slice(0, 10)
      : defaultStart;
    const rawPlanEnd = isValidIsoDate(activePlan?.endDate)
      ? activePlan!.endDate.slice(0, 10)
      : defaultEnd;
    const planStart = rawPlanStart <= rawPlanEnd ? rawPlanStart : rawPlanEnd;
    const planEnd = rawPlanStart <= rawPlanEnd ? rawPlanEnd : rawPlanStart;

    let minIso = planStart < addDaysIso(todayIso, -18) ? planStart : addDaysIso(todayIso, -18);
    let maxIso = planEnd > addDaysIso(todayIso, 36) ? planEnd : addDaysIso(todayIso, 36);

    if (isValidIsoDate(activeSemester?.breakEndDate)) {
      const bEnd = activeSemester!.breakEndDate!.slice(0, 10);
      if (bEnd > maxIso && getDaysDiff(bEnd, todayIso) <= 140) {
        maxIso = bEnd;
      }
    }

    for (const ex of exams) {
      if (!isValidIsoDate(ex.examDate)) continue;
      const d = ex.examDate.slice(0, 10);
      if (d < minIso && getDaysDiff(todayIso, d) <= 45) minIso = d;
      if (d > maxIso && getDaysDiff(d, todayIso) <= 120) maxIso = d;
    }
    for (const tk of tasks) {
      if (!isValidIsoDate(tk.dueDate) || tk.completed) continue;
      const d = tk.dueDate.slice(0, 10);
      if (d < minIso && getDaysDiff(todayIso, d) <= 30) minIso = d;
      if (d > maxIso && getDaysDiff(d, todayIso) <= 90) maxIso = d;
    }

    // Keep spans > 180 days centered around today so today and upcoming events never fall off the track
    const rawSpan = getDaysDiff(maxIso, minIso) + 1;
    if (!Number.isFinite(rawSpan) || rawSpan < 32) {
      maxIso = addDaysIso(minIso, 31);
    } else if (rawSpan > 180) {
      const anchoredMin = addDaysIso(todayIso, -60);
      minIso = minIso > anchoredMin ? minIso : anchoredMin;
      maxIso = addDaysIso(minIso, 179);
    }

    const totalDays = Math.max(32, Math.min(180, getDaysDiff(maxIso, minIso) + 1));
    const todayOffset = Math.max(0, Math.min(totalDays - 1, getDaysDiff(todayIso, minIso)));

    const percent = computeCompactTimelinePercent({
      tasks,
      hasValidPlanDates,
      planStart,
      planEnd,
      todayIso,
    });

    return {
      minIso,
      maxIso,
      totalDays,
      todayOffset,
      percent,
    };
  }, [activePlan, activeSemester, exams, tasks, todayIso]);

  const trackWidth = useMemo(
    () => getRtlTrackWidth(timelineMeta.totalDays, zoomConfig),
    [timelineMeta.totalDays, zoomConfig]
  );

  // Merge contiguous real holidays (exam holidays, semester break, weekly off-days)
  const holidayBands = useMemo<HolidayBand[]>(
    () =>
      buildHolidayBands(
        timelineMeta.minIso,
        timelineMeta.totalDays,
        activePlan,
        activeSemester,
        exams
      ),
    [timelineMeta.minIso, timelineMeta.totalDays, activePlan, activeSemester, exams]
  );

  // Build crisp Hijri & Gregorian major ticks + subtle minor hairline ticks anchored to Today
  const { majorTicks, minorTicks } = useMemo(() => {
    const majorStep = zoomConfig.majorTickStep;
    const minorStep = zoomConfig.minorTickStep;
    const anchorMod = timelineMeta.todayOffset % majorStep;
    const major: Array<{
      iso: string;
      x: number;
      hijriShort: string;
      gregShort: string;
      weekdayShort: string;
      isToday: boolean;
      isHoliday: boolean;
    }> = [];
    const minor: Array<{ iso: string; x: number }> = [];

    for (let i = 0; i < timelineMeta.totalDays; i += 1) {
      const iso = addDaysIso(timelineMeta.minIso, i);
      const x = dayOffsetToRtlX(i, timelineMeta.totalDays, zoomConfig);
      const isMajor = (i - anchorMod + majorStep * 100) % majorStep === 0;

      if (isMajor) {
        const hijri = formatHijriInfo(iso, isAr);
        const hol = getHolidayInfoForDate(iso, activePlan, activeSemester, exams);
        major.push({
          iso,
          x,
          hijriShort: applyNumeralStyle(hijri.shortLabel, useArabicIndic),
          gregShort: applyNumeralStyle(
            formatGregorianTick(iso, zoomMode === 'month', isAr),
            useArabicIndic
          ),
          weekdayShort: zoomMode === 'day' ? formatShortWeekday(iso, isAr) : '',
          isToday: iso === todayIso,
          isHoliday: hol.isHoliday,
        });
      } else if (minorStep > 0 && (i - anchorMod + majorStep * 100) % minorStep === 0) {
        minor.push({ iso, x });
      }
    }

    return { majorTicks: major, minorTicks: minor };
  }, [
    zoomConfig,
    zoomMode,
    timelineMeta.minIso,
    timelineMeta.totalDays,
    timelineMeta.todayOffset,
    isAr,
    useArabicIndic,
    todayIso,
    activePlan,
    activeSemester,
    exams,
  ]);

  // Build interactive milestone dots (exams, pending tasks, explicit holiday events)
  const milestones = useMemo<TimelineMilestone[]>(() => {
    const items: TimelineMilestone[] = [];
    for (const ex of exams) {
      if (!isValidIsoDate(ex.examDate)) continue;
      const d = ex.examDate.slice(0, 10);
      const offset = getDaysDiff(d, timelineMeta.minIso);
      if (offset < 0 || offset >= timelineMeta.totalDays) continue;
      const sub = ex.subjectId ? subjectById.get(ex.subjectId) : null;
      items.push({
        id: `exam-${ex.id}`,
        rawId: ex.id,
        kind: ex.isHoliday ? 'holiday' : 'exam',
        title: ex.title || ex.subjectName,
        dateIso: d,
        endDateIso: isValidIsoDate(ex.endDate) ? ex.endDate.slice(0, 10) : undefined,
        time: ex.examTime || undefined,
        dayOffset: offset,
        subjectName: sub?.name,
        subjectColor: sub?.color,
        completed: ex.completed,
      });
    }
    for (const tk of tasks) {
      if (tk.completed || !isValidIsoDate(tk.dueDate)) continue;
      const d = tk.dueDate.slice(0, 10);
      const offset = getDaysDiff(d, timelineMeta.minIso);
      if (offset < 0 || offset >= timelineMeta.totalDays) continue;
      const sub = tk.subjectId ? subjectById.get(tk.subjectId) : null;
      items.push({
        id: `task-${tk.id}`,
        rawId: tk.id,
        kind: 'task',
        title: tk.title,
        dateIso: d,
        time: tk.scheduledTime || undefined,
        dayOffset: offset,
        subjectName: sub?.name,
        subjectColor: sub?.color,
        isOverdue: getDaysDiff(d, todayIso) < 0,
      });
    }
    return items.sort((a, b) => a.dayOffset - b.dayOffset);
  }, [exams, tasks, timelineMeta.minIso, timelineMeta.totalDays, subjectById, todayIso]);

  // Count how many upcoming exams/tasks exist so the top bar gives a tiny calm symbolic cue
  const upcomingCounts = useMemo(() => {
    let examCount = 0;
    let taskCount = 0;
    for (const m of milestones) {
      if (m.kind === 'exam' && !m.completed && m.dateIso >= todayIso) examCount += 1;
      if (m.kind === 'task' && m.dateIso >= todayIso) taskCount += 1;
    }
    return { examCount, taskCount };
  }, [milestones, todayIso]);

  const releaseProgrammaticScrollGuard = useCallback((delayMs = 200) => {
    if (scrollGuardTimerRef.current !== null) {
      window.clearTimeout(scrollGuardTimerRef.current);
    }
    scrollGuardTimerRef.current = window.setTimeout(() => {
      isProgrammaticScrollRef.current = false;
      scrollGuardTimerRef.current = null;
    }, delayMs);
  }, []);

  useEffect(() => {
    return () => {
      if (scrollGuardTimerRef.current !== null) {
        window.clearTimeout(scrollGuardTimerRef.current);
      }
    };
  }, []);

  // Center Today (or focused date when switching zoom) cleanly on mount / zoom change
  const lastZoomRef = useRef<TimelineZoomMode>(zoomMode);
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const zoomChanged = lastZoomRef.current !== zoomMode;
    lastZoomRef.current = zoomMode;
    const anchorIso = zoomChanged ? focusedDateRef.current : todayIso;
    const anchorOffset = Math.max(
      0,
      Math.min(timelineMeta.totalDays - 1, getDaysDiff(anchorIso, timelineMeta.minIso))
    );

    const applyCenter = () => {
      if (el.clientWidth <= 0) return;
      isProgrammaticScrollRef.current = true;
      const visibleTrackW = Math.max(120, el.clientWidth - TRACK_LEFT_OVERLAP_PX);
      const rawTarget = computeCenteredScrollLeft(
        anchorOffset,
        timelineMeta.totalDays,
        zoomConfig,
        visibleTrackW
      );
      const maxScroll = Math.max(0, trackWidth - el.clientWidth);
      const target = Math.max(0, Math.min(maxScroll, rawTarget - TRACK_LEFT_OVERLAP_PX));
      el.scrollLeft = target;
      if (!zoomChanged) setFocusedDateIso(todayIso);
      releaseProgrammaticScrollGuard(240);
    };

    applyCenter();
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      let lastW = el.clientWidth;
      ro = new ResizeObserver(() => {
        if (el.clientWidth > 0 && Math.abs(el.clientWidth - lastW) > 8) {
          lastW = el.clientWidth;
          applyCenter();
        }
      });
      ro.observe(el);
    }
    return () => {
      ro?.disconnect();
    };
  }, [
    zoomMode,
    zoomConfig,
    trackWidth,
    timelineMeta.todayOffset,
    timelineMeta.totalDays,
    timelineMeta.minIso,
    todayIso,
    releaseProgrammaticScrollGuard,
  ]);

  const scrollToToday = useCallback(() => {
    triggerHaptic('light', hapticsEnabled);
    setSelectedMilestone(null);
    setFocusedDateIso(todayIso);
    const el = scrollerRef.current;
    if (!el) return;
    isProgrammaticScrollRef.current = true;
    const visibleTrackW = Math.max(120, el.clientWidth - TRACK_LEFT_OVERLAP_PX);
    const rawTarget = computeCenteredScrollLeft(
      timelineMeta.todayOffset,
      timelineMeta.totalDays,
      zoomConfig,
      visibleTrackW
    );
    const maxScroll = Math.max(0, trackWidth - el.clientWidth);
    const target = Math.max(0, Math.min(maxScroll, rawTarget - TRACK_LEFT_OVERLAP_PX));
    el.scrollTo({ left: target, behavior: 'smooth' });
    releaseProgrammaticScrollGuard(480);
  }, [hapticsEnabled, todayIso, trackWidth, timelineMeta.todayOffset, timelineMeta.totalDays, zoomConfig, releaseProgrammaticScrollGuard]);

  const handleSelectZoom = useCallback(
    (mode: TimelineZoomMode) => {
      triggerHaptic('light', hapticsEnabled);
      setZoomMode(mode);
      saveTimelineZoomMode(mode);
      setZoomMenuOpen(false);
    },
    [hapticsEnabled]
  );

  // Smooth horizontal drag with mouse on desktop
  const handlePointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    isProgrammaticScrollRef.current = false;
    if (e.pointerType !== 'mouse') return;
    const el = scrollerRef.current;
    if (!el) return;
    dragStateRef.current = {
      active: true,
      startX: e.clientX,
      scrollLeft: el.scrollLeft,
    };
  }, []);

  const handlePointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStateRef.current.active || !scrollerRef.current) return;
    const delta = e.clientX - dragStateRef.current.startX;
    scrollerRef.current.scrollLeft = dragStateRef.current.scrollLeft - delta;
  }, []);

  const handlePointerUp = useCallback(() => {
    dragStateRef.current.active = false;
  }, []);

  const handleTouchStart = useCallback(() => {
    isProgrammaticScrollRef.current = false;
  }, []);

  const handleScroll = useCallback(() => {
    if (isProgrammaticScrollRef.current) return;
    const el = scrollerRef.current;
    if (!el || selectedMilestone || el.clientWidth <= 0) return;
    const visibleCenterOffset = TRACK_LEFT_OVERLAP_PX + (el.clientWidth - TRACK_LEFT_OVERLAP_PX) * 0.5;
    const centerX = el.scrollLeft + visibleCenterOffset;
    const idx = rtlXToDayOffset(centerX, timelineMeta.totalDays, zoomConfig);
    setFocusedDateIso(addDaysIso(timelineMeta.minIso, idx));
  }, [selectedMilestone, timelineMeta.minIso, timelineMeta.totalDays, zoomConfig]);

  const activeDateIso = selectedMilestone?.dateIso ?? focusedDateIso;
  const activeHolidayInfo = useMemo(
    () => getHolidayInfoForDate(activeDateIso, activePlan, activeSemester, exams),
    [activeDateIso, activePlan, activeSemester, exams]
  );
  const hijriFull = useMemo(
    () => applyNumeralStyle(formatHijriInfo(activeDateIso, isAr).fullLabel, useArabicIndic),
    [activeDateIso, isAr, useArabicIndic]
  );
  const gregorianFull = useMemo(
    () => applyNumeralStyle(formatGregorianFull(activeDateIso, isAr), useArabicIndic),
    [activeDateIso, isAr, useArabicIndic]
  );
  const dayName = useMemo(() => formatDayName(activeDateIso, isAr), [activeDateIso, isAr]);
  const percentText = useMemo(
    () => `${applyNumeralStyle(timelineMeta.percent, useArabicIndic)}${useArabicIndic ? '٪' : '%'}`,
    [timelineMeta.percent, useArabicIndic]
  );

  const todayX = dayOffsetToRtlX(timelineMeta.todayOffset, timelineMeta.totalDays, zoomConfig);
  const fillWidth = computeRtlFillWidth(timelineMeta.todayOffset, timelineMeta.totalDays, zoomConfig);
  const isAwayFromToday = focusedDateIso !== todayIso && !selectedMilestone;

  // SVG circular gauge geometry — concentric inside 64×64 button
  const buttonSize = 64;
  const ringSize = 54;
  const strokeWidth = 4.5;
  const radius = (ringSize - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (timelineMeta.percent / 100) * circumference;

  const daysUntilSelected = selectedMilestone
    ? getDaysDiff(selectedMilestone.dateIso, todayIso)
    : 0;

  return (
    <section
      aria-label={isAr ? 'شريط تقدم الخطة' : 'Plan progress timeline'}
      className={`smax-matte-card rounded-[24px] px-3 pt-2.5 pb-2.5 space-y-1.5 relative overflow-visible ${
        zoomMenuOpen ? 'z-30' : 'z-10'
      }`}
    >
      {/* Compact Header Row: Subtle Plan Title / Legend Dots (start) + Small Timeframe Selector Button (top corner) */}
      <div dir={isAr ? 'rtl' : 'ltr'} className="flex items-center justify-between gap-2 px-0.5 min-h-[28px]">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-[12px] font-bold text-[var(--smax-text)] truncate">
            {activePlan?.name || (isAr ? 'الخطة الحالية' : 'Current Plan')}
          </span>
          <div className="flex items-center gap-1.5 shrink-0" aria-hidden="true">
            {upcomingCounts.examCount > 0 && (
              <span
                className="inline-flex items-center gap-1 text-[10px] font-semibold text-rose-600 dark:text-rose-400 tabular-nums"
                title={isAr ? 'اختبارات' : 'Exams'}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                {applyNumeralStyle(upcomingCounts.examCount, useArabicIndic)}
              </span>
            )}
            {upcomingCounts.taskCount > 0 && (
              <span
                className="inline-flex items-center gap-1 text-[10px] font-semibold text-sky-600 dark:text-sky-400 tabular-nums"
                title={isAr ? 'مهام' : 'Tasks'}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-sky-400" />
                {applyNumeralStyle(upcomingCounts.taskCount, useArabicIndic)}
              </span>
            )}
            {holidayBands.length > 0 && (
              <span
                className="w-3 h-1.5 rounded-full bg-emerald-400/45 border border-emerald-500/40"
                title={isAr ? 'إجازات' : 'Holidays'}
              />
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {isAwayFromToday && (
            <button
              type="button"
              onClick={scrollToToday}
              className="h-6 px-2 rounded-full bg-[var(--smax-accent-soft)] text-[var(--smax-accent)] text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer active:scale-95 transition-transform"
            >
              <RotateCcw className="w-2.5 h-2.5" />
              <span>{isAr ? 'اليوم' : 'Today'}</span>
            </button>
          )}

          {/* Small Timeframe Switcher Button (يوم / أسبوع / شهر) */}
          <div ref={zoomMenuRef} className="relative">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light', hapticsEnabled);
                setZoomMenuOpen((prev) => !prev);
              }}
              aria-expanded={zoomMenuOpen}
              aria-haspopup="menu"
              aria-label={isAr ? 'تغيير الفترة الزمنية للشريط' : 'Change timeline period'}
              className="h-7 px-2.5 rounded-full bg-[var(--smax-surface-subtle)] hover:bg-[var(--smax-accent-soft)] border border-[var(--smax-border)] text-[var(--smax-text-secondary)] hover:text-[var(--smax-accent)] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer active:scale-95 transition-all"
            >
              <CalendarRange className="w-3 h-3 shrink-0" />
              <span>{isAr ? zoomConfig.labelAr : zoomConfig.labelEn}</span>
              <ChevronDown
                className={`w-3 h-3 shrink-0 transition-transform duration-200 ${
                  zoomMenuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {zoomMenuOpen && (
              <div
                role="menu"
                aria-label={isAr ? 'الفترة الزمنية' : 'Timeframe'}
                className={`smax-glass bg-[var(--smax-surface)]/95 backdrop-blur-xl absolute top-full mt-1.5 z-40 rounded-full p-0.5 flex items-center gap-0.5 min-w-[162px] shadow-xl ${
                  isAr ? 'left-0' : 'right-0'
                }`}
              >
                {ZOOM_MODES.map((mode) => {
                  const cfg = TIMELINE_ZOOM_CONFIGS[mode];
                  const active = zoomMode === mode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      role="menuitemradio"
                      aria-checked={active}
                      onClick={() => handleSelectZoom(mode)}
                      className={`flex-1 h-6 px-2 rounded-full text-[10.5px] font-bold transition-all cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-[var(--smax-accent)] text-[var(--smax-accent-contrast)] shadow-xs'
                          : 'text-[var(--smax-text-secondary)] hover:bg-black/5 dark:hover:bg-white/10'
                      }`}
                    >
                      {isAr ? cfg.labelAr : cfg.labelEn}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Middle Row: Fixed LEFT Percentage Circle + RTL Draggable Track filling RIGHT → LEFT TOWARD the Circle */}
      <div dir="ltr" className="relative flex items-center min-h-[76px]">
        {/* Fixed Left Percentage Circle Anchor */}
        <button
          type="button"
          onClick={scrollToToday}
          aria-label={
            isAr
              ? `تقدم الخطة ${timelineMeta.percent} بالمئة، اضغط للعودة لليوم`
              : `Plan progress ${timelineMeta.percent}%, tap to jump to today`
          }
          style={{ width: `${buttonSize}px`, height: `${buttonSize}px` }}
          className="relative z-20 shrink-0 rounded-full bg-[var(--smax-surface)] shadow-[8px_0_20px_-6px_rgba(2,6,23,0.22),0_0_0_1px_var(--smax-border)] flex items-center justify-center cursor-pointer active:scale-[0.95] transition-transform"
        >
          {/* Ambient glow strictly behind the circle */}
          <span
            aria-hidden="true"
            className="smax-ai-orb-halo absolute -inset-1 rounded-full opacity-35 pointer-events-none"
          />
          <svg
            width={ringSize}
            height={ringSize}
            viewBox={`0 0 ${ringSize} ${ringSize}`}
            className="-rotate-90 relative shrink-0 block"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="smaxPlanGaugeGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="var(--smax-accent)" />
                <stop offset="55%" stopColor="#6366F1" />
                <stop offset="100%" stopColor="#06B6D4" />
              </linearGradient>
            </defs>
            <circle
              cx={ringSize / 2}
              cy={ringSize / 2}
              r={radius}
              fill="none"
              stroke="var(--smax-border)"
              strokeOpacity="0.6"
              strokeWidth={strokeWidth}
            />
            <circle
              cx={ringSize / 2}
              cy={ringSize / 2}
              r={radius}
              fill="none"
              stroke="url(#smaxPlanGaugeGrad)"
              strokeWidth={strokeWidth}
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              className="transition-[stroke-dashoffset] duration-500 ease-out"
            />
          </svg>
          <span className="absolute inset-0 flex items-center justify-center leading-none pointer-events-none">
            <span className="text-[12.5px] font-extrabold text-[var(--smax-text)] tabular-nums">
              {percentText}
            </span>
          </span>
        </button>

        {/* Scrollable / Draggable RTL Track gliding smoothly into the left circle */}
        <div
          ref={scrollerRef}
          onScroll={handleScroll}
          onTouchStart={handleTouchStart}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={handlePointerUp}
          style={{
            WebkitMaskImage:
              'linear-gradient(to right, transparent 0px, transparent 24px, rgba(0,0,0,0.45) 44px, black 70px, black calc(100% - 14px), transparent 100%)',
            maskImage:
              'linear-gradient(to right, transparent 0px, transparent 24px, rgba(0,0,0,0.45) 44px, black 70px, black calc(100% - 14px), transparent 100%)',
          }}
          className="flex-1 -ml-6 pl-6 overflow-x-auto no-scrollbar touch-pan-x cursor-grab active:cursor-grabbing relative z-10 select-none"
        >
          <div className="relative h-[74px]" style={{ width: `${trackWidth}px` }}>
            {/* Soft Ambient Pale-Green Vertical Columns behind Holiday Dates */}
            {holidayBands.map((band) => {
              const startRightX = dayOffsetToRtlX(band.startOffset, timelineMeta.totalDays, zoomConfig);
              const endLeftX = dayOffsetToRtlX(band.endOffset, timelineMeta.totalDays, zoomConfig);
              const halfDay = zoomConfig.dayPx * 0.5;
              const left = Math.max(0, endLeftX - halfDay);
              const width = Math.max(10, startRightX - endLeftX + zoomConfig.dayPx);
              return (
                <div
                  key={`col-${band.id}`}
                  aria-hidden="true"
                  className="smax-holiday-column absolute top-1 bottom-1 rounded-xl pointer-events-none"
                  style={{ left: `${left}px`, width: `${width}px` }}
                />
              );
            })}

            {/* Top Hijri Ruler Ticks */}
            {majorTicks.map((tick) => (
              <div
                key={`hj-${tick.iso}`}
                className="absolute top-0 -translate-x-1/2 flex flex-col items-center pointer-events-none"
                style={{ left: `${tick.x}px` }}
              >
                <span
                  dir={isAr ? 'rtl' : 'ltr'}
                  className={`text-[9.5px] sm:text-[10px] tabular-nums whitespace-nowrap leading-tight ${
                    tick.isToday
                      ? 'font-extrabold text-[var(--smax-accent)]'
                      : tick.isHoliday
                        ? 'font-semibold text-emerald-700/85 dark:text-emerald-300/90'
                        : 'font-semibold text-[var(--smax-text-muted)]'
                  }`}
                >
                  {tick.weekdayShort ? `${tick.weekdayShort} · ` : ''}
                  {tick.hijriShort}
                </span>
                <span
                  className={`w-px h-2 mt-0.5 rounded-full ${
                    tick.isToday
                      ? 'bg-[var(--smax-accent)]'
                      : tick.isHoliday
                        ? 'bg-emerald-500/55'
                        : 'bg-[var(--smax-border-strong)]/40'
                  }`}
                />
              </div>
            ))}

            {/* Minor Hairline Ruler Ticks for Precision Feel */}
            {minorTicks.map((tick) => (
              <span
                key={`mn-${tick.iso}`}
                aria-hidden="true"
                className="absolute top-[19px] -translate-x-1/2 w-px h-1 bg-[var(--smax-border-strong)]/28 pointer-events-none"
                style={{ left: `${tick.x}px` }}
              />
            ))}

            {/* Track Groove + Liquid Progress Fill flowing RIGHT → LEFT toward the circle */}
            <div className="absolute left-0 right-0 top-[29px] h-[16px] rounded-full bg-[var(--smax-surface-subtle)] shadow-[inset_0_2px_4px_rgba(2,6,23,0.16)] border border-[var(--smax-border)]/75 overflow-hidden">
              {/* Elegant Pale-Green Holiday Bands on the Track */}
              {holidayBands.map((band) => {
                const startRightX = dayOffsetToRtlX(band.startOffset, timelineMeta.totalDays, zoomConfig);
                const endLeftX = dayOffsetToRtlX(band.endOffset, timelineMeta.totalDays, zoomConfig);
                const halfDay = zoomConfig.dayPx * 0.5;
                const left = Math.max(0, endLeftX - halfDay);
                const width = Math.max(8, startRightX - endLeftX + zoomConfig.dayPx);
                return (
                  <div
                    key={band.id}
                    aria-hidden="true"
                    className="smax-holiday-band absolute top-0 bottom-0 z-[1] rounded-sm pointer-events-none"
                    style={{ left: `${left}px`, width: `${width}px` }}
                  />
                );
              })}

              {/* Liquid Progress Fill anchored on the RIGHT edge, growing LEFTWARD into the circle */}
              <div
                className="smax-liquid-fill-rtl top-0 bottom-0 right-0 z-[2] rounded-l-full transition-[width] duration-300"
                style={{ width: `${fillWidth}px` }}
              >
                {/* Luminous leading droplet edge pointing LEFT toward the percentage circle */}
                <span
                  aria-hidden="true"
                  className="absolute left-0 top-0 bottom-0 w-3 bg-gradient-to-r from-white/55 to-transparent rounded-l-full pointer-events-none"
                />
              </div>

              {/* Re-layer subtle pale-green overlay on elapsed holiday bands so they remain delicately visible */}
              {holidayBands.map((band) => {
                const startRightX = dayOffsetToRtlX(band.startOffset, timelineMeta.totalDays, zoomConfig);
                const endLeftX = dayOffsetToRtlX(band.endOffset, timelineMeta.totalDays, zoomConfig);
                const halfDay = zoomConfig.dayPx * 0.5;
                const left = Math.max(0, endLeftX - halfDay);
                const width = Math.max(8, startRightX - endLeftX + zoomConfig.dayPx);
                const ovLeft = Math.max(todayX, left);
                const ovWidth = left + width - ovLeft;
                if (ovWidth <= 0) return null;
                return (
                  <div
                    key={`ov-${band.id}`}
                    aria-hidden="true"
                    className="absolute top-0 bottom-0 z-[3] pointer-events-none bg-emerald-200/22 dark:bg-emerald-300/20 border-x border-emerald-200/35"
                    style={{
                      left: `${ovLeft}px`,
                      width: `${ovWidth}px`,
                    }}
                  />
                );
              })}
            </div>

            {/* Interactive Holiday Band Tap Targets */}
            {holidayBands.map((band) => {
              const startRightX = dayOffsetToRtlX(band.startOffset, timelineMeta.totalDays, zoomConfig);
              const endLeftX = dayOffsetToRtlX(band.endOffset, timelineMeta.totalDays, zoomConfig);
              const centerX = (startRightX + endLeftX) * 0.5;
              const width = Math.max(20, startRightX - endLeftX + zoomConfig.dayPx);
              const title =
                band.label ||
                (band.source === 'semester_break'
                  ? isAr
                    ? 'إجازة الفصل'
                    : 'Semester break'
                  : isAr
                    ? 'إجازة أسبوعية'
                    : 'Weekly day off');
              return (
                <button
                  key={`btn-${band.id}`}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    triggerHaptic('light', hapticsEnabled);
                    setSelectedMilestone({
                      id: band.id,
                      rawId: band.id,
                      kind: 'holiday',
                      title,
                      dateIso: band.startIso,
                      endDateIso: band.endIso !== band.startIso ? band.endIso : undefined,
                      dayOffset: band.startOffset,
                    });
                  }}
                  aria-label={`${title} · ${band.startIso}`}
                  className="absolute top-[24px] h-[26px] -translate-x-1/2 z-[15] cursor-pointer rounded-md hover:bg-emerald-400/10 transition-colors"
                  style={{ left: `${centerX}px`, width: `${width}px` }}
                />
              );
            })}

            {/* Today Leading-Edge Glowing Pin pointing/flowing leftward toward the circle */}
            <div
              className="absolute top-[21px] -translate-x-1/2 flex flex-col items-center pointer-events-none z-20"
              style={{ left: `${todayX}px` }}
            >
              <span className="w-2.5 h-2.5 rounded-full bg-white dark:bg-sky-50 ring-2 ring-[var(--smax-accent)] shadow-[0_0_12px_var(--smax-glow-primary)]" />
              <span className="w-[2.5px] h-5 bg-white/95 dark:bg-sky-100 rounded-full shadow-[0_0_8px_var(--smax-glow-primary)]" />
            </div>

            {/* Interactive Milestone Dots (Exams, Pending Tasks, Explicit Holidays) */}
            {milestones.map((m) => {
              const x = dayOffsetToRtlX(m.dayOffset, timelineMeta.totalDays, zoomConfig);
              const isSelected = selectedMilestone?.id === m.id;
              const dotClass =
                m.kind === 'exam'
                  ? 'bg-rose-500 ring-rose-300/75 dark:ring-rose-400/55 shadow-[0_0_10px_rgba(244,63,94,0.62)]'
                  : m.kind === 'holiday'
                    ? 'bg-emerald-500 ring-emerald-200/80 dark:ring-emerald-400/55 shadow-[0_0_8px_rgba(16,185,129,0.5)]'
                    : m.isOverdue
                      ? 'bg-amber-500 ring-amber-300/75 dark:ring-amber-400/55 shadow-[0_0_10px_rgba(245,158,11,0.55)]'
                      : 'bg-sky-400 ring-sky-200/75 dark:ring-sky-300/55 shadow-[0_0_8px_rgba(56,189,248,0.55)]';

              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    triggerHaptic('light', hapticsEnabled);
                    setSelectedMilestone((prev) => (prev?.id === m.id ? null : m));
                  }}
                  aria-label={`${m.title} · ${m.dateIso}`}
                  className="absolute top-[23px] -translate-x-1/2 w-7 h-7 flex items-center justify-center rounded-full cursor-pointer z-[25] active:scale-90 transition-transform"
                  style={{ left: `${x}px` }}
                >
                  <span
                    className={`rounded-full transition-transform duration-150 ${dotClass} ${
                      isSelected ? 'w-4 h-4 ring-4 scale-110' : 'w-2.5 h-2.5 ring-2 hover:scale-125'
                    }`}
                  />
                </button>
              );
            })}

            {/* Bottom Gregorian Ruler Ticks */}
            {majorTicks.map((tick) => (
              <div
                key={`gr-${tick.iso}`}
                className="absolute bottom-0 -translate-x-1/2 flex flex-col items-center pointer-events-none"
                style={{ left: `${tick.x}px` }}
              >
                <span
                  className={`w-px h-2 mb-0.5 rounded-full ${
                    tick.isToday
                      ? 'bg-[var(--smax-accent)]'
                      : tick.isHoliday
                        ? 'bg-emerald-500/55'
                        : 'bg-[var(--smax-border-strong)]/40'
                  }`}
                />
                <span
                  dir={isAr ? 'rtl' : 'ltr'}
                  className={`text-[9.5px] sm:text-[10px] tabular-nums whitespace-nowrap leading-tight ${
                    tick.isToday
                      ? 'font-extrabold text-[var(--smax-accent)]'
                      : tick.isHoliday
                        ? 'font-semibold text-emerald-700/85 dark:text-emerald-300/90'
                        : 'font-medium text-[var(--smax-text-muted)]'
                  }`}
                >
                  {tick.gregShort}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Interactive Milestone / Holiday Detail Popover */}
      {selectedMilestone && (
        <div
          dir={isAr ? 'rtl' : 'ltr'}
          className="smax-glass rounded-2xl px-3 py-2 flex items-center justify-between gap-2 text-xs sheet-slide-up"
        >
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`w-7 h-7 rounded-xl inline-flex items-center justify-center shrink-0 ${
                selectedMilestone.kind === 'exam'
                  ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                  : selectedMilestone.kind === 'holiday'
                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                    : 'bg-sky-500/15 text-sky-600 dark:text-sky-400'
              }`}
            >
              {selectedMilestone.kind === 'exam' ? (
                <CalendarClock className="w-4 h-4" />
              ) : selectedMilestone.kind === 'holiday' ? (
                <Sun className="w-4 h-4" />
              ) : (
                <ClipboardList className="w-4 h-4" />
              )}
            </span>
            <div className="min-w-0">
              <div className="font-bold text-[var(--smax-text)] truncate">
                {selectedMilestone.title}
              </div>
              <div className="text-[11px] text-[var(--smax-text-muted)] tabular-nums truncate">
                {selectedMilestone.subjectName ? `${selectedMilestone.subjectName} · ` : ''}
                {selectedMilestone.time
                  ? `${applyNumeralStyle(selectedMilestone.time, useArabicIndic)} · `
                  : ''}
                {selectedMilestone.endDateIso
                  ? `${applyNumeralStyle(formatGregorianTick(selectedMilestone.dateIso, false, isAr), useArabicIndic)} – ${applyNumeralStyle(formatGregorianTick(selectedMilestone.endDateIso, false, isAr), useArabicIndic)} · `
                  : ''}
                {daysUntilSelected === 0
                  ? isAr
                    ? 'اليوم'
                    : 'Today'
                  : daysUntilSelected === 1
                    ? isAr
                      ? 'غداً'
                      : 'Tomorrow'
                    : daysUntilSelected === 2
                      ? isAr
                        ? 'بعد يومين'
                        : `In ${applyNumeralStyle(2, useArabicIndic)}d`
                      : daysUntilSelected > 2
                        ? isAr
                          ? `بعد ${applyNumeralStyle(daysUntilSelected, useArabicIndic)} ${daysUntilSelected <= 10 ? 'أيام' : 'يوماً'}`
                          : `In ${applyNumeralStyle(daysUntilSelected, useArabicIndic)}d`
                        : Math.abs(daysUntilSelected) === 1
                          ? isAr
                            ? 'متأخر يوم'
                            : '1d overdue'
                          : isAr
                            ? `متأخر ${applyNumeralStyle(Math.abs(daysUntilSelected), useArabicIndic)} ${Math.abs(daysUntilSelected) <= 10 ? 'أيام' : 'يوماً'}`
                            : `${applyNumeralStyle(Math.abs(daysUntilSelected), useArabicIndic)}d overdue`}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {(selectedMilestone.kind === 'exam' && onEditExam) ||
            (selectedMilestone.kind === 'task' && onEditTask) ? (
              <button
                type="button"
                onClick={() => {
                  if (selectedMilestone.kind === 'exam') onEditExam?.(selectedMilestone.rawId);
                  else onEditTask?.(selectedMilestone.rawId);
                }}
                aria-label={isAr ? 'فتح التفاصيل' : 'Open details'}
                className="w-8 h-8 rounded-xl inline-flex items-center justify-center text-[var(--smax-accent)] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                <ExternalLink className="w-4 h-4" />
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => setSelectedMilestone(null)}
              aria-label={isAr ? 'إغلاق' : 'Close'}
              className="w-8 h-8 rounded-xl inline-flex items-center justify-center text-[var(--smax-text-muted)] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Footer: Full Hijri (physical RIGHT) · Larger Day Name (CENTER, soft emerald tint on holidays) · Full Gregorian (physical LEFT) */}
      <div
        dir="ltr"
        className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 pt-1.5 px-1 border-t border-[var(--smax-border)]/50"
      >
        <span
          dir={isAr ? 'rtl' : 'ltr'}
          className="text-[11px] font-medium text-[var(--smax-text-muted)] tabular-nums truncate text-left"
        >
          {gregorianFull}
        </span>
        <span
          className={`text-[14.5px] sm:text-[15.5px] font-extrabold whitespace-nowrap px-2 py-0.5 rounded-full inline-flex items-center gap-1 transition-colors ${
            activeHolidayInfo.isHoliday
              ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
              : 'text-[var(--smax-text)]'
          }`}
        >
          {activeHolidayInfo.isHoliday && (
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" aria-hidden="true" />
          )}
          {dayName}
        </span>
        <span
          className="text-[11px] font-medium text-[var(--smax-text-muted)] tabular-nums truncate text-right"
          dir="rtl"
        >
          {hijriFull}
        </span>
      </div>
    </section>
  );
};

export default CompactPlanTimeline;
