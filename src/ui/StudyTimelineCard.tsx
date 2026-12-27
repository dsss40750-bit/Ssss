import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ClipboardList,
  FileText,
  Pencil,
  X,
} from 'lucide-react';
import type {
  DocumentMeta,
  EventBgPattern,
  ExamItem,
  SemesterItem,
  StudyPlanItem,
  Subject,
  TaskItem,
} from '../contract/types.ts';
import {
  computeHijriTabularFallback,
  computeTimeElapsedPercent,
} from '../core/planClock.ts';
import { useLiveLocalClock } from '../core/useLiveLocalClock.ts';

export type TimelineHorizonMode = 'day' | 'week' | 'month' | 'semester';

export interface StudyTimelineCardProps {
  language: 'ar' | 'en';
  tasks: TaskItem[];
  exams: ExamItem[];
  subjects: Subject[];
  documents: DocumentMeta[];
  horizonMode?: TimelineHorizonMode;
  onHorizonChange?: (mode: TimelineHorizonMode) => void;
  selectedDay?: string;
  onSelectDay?: (dateIso: string) => void;
  activePlan?: StudyPlanItem | null;
  allPlans?: StudyPlanItem[];
  activeSemester?: SemesterItem | null;
  onToggleTask: (task: TaskItem) => Promise<void>;
  onToggleExam?: (exam: ExamItem) => Promise<void>;
  onOpenDocument?: (docId: string, page?: number) => void;
  onEditTask?: (task: TaskItem) => void;
  onEditExam?: (exam: ExamItem) => void;
  onAddSessionClick?: () => void;
}

export function getLocalTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysIso(baseIso: string, days: number): string {
  const [y, m, d] = baseIso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

export function getDayOfWeekFromIso(dateIso: string): number {
  const [y, m, d] = dateIso.split('-').map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1)).getUTCDay();
}

export function getDaysDiff(targetIso: string, baseIso: string): number {
  const [ey, em, ed] = targetIso.split('-').map(Number);
  const [ty, tm, td] = baseIso.split('-').map(Number);
  return Math.round(
    (Date.UTC(ey, (em || 1) - 1, ed || 1) - Date.UTC(ty, (tm || 1) - 1, td || 1)) / 86400_000
  );
}

function isoToNoonUtc(dateIso: string): Date {
  const [y, m, d] = dateIso.split('-').map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1, 12, 0, 0));
}

export function formatHijriInfo(dateIso: string, isAr: boolean): {
  shortLabel: string;
  monthDayLabel: string;
  fullLabel: string;
} {
  const dt = isoToNoonUtc(dateIso);
  const locales = isAr
    ? ['ar-SA-u-ca-islamic-umalqura', 'ar-SA-u-ca-islamic']
    : ['en-US-u-ca-islamic-umalqura', 'en-US-u-ca-islamic'];

  for (const locale of locales) {
    try {
      const partsShort = new Intl.DateTimeFormat(locale, {
        day: 'numeric',
        month: 'numeric',
        timeZone: 'UTC',
      }).formatToParts(dt);
      const partsFull = new Intl.DateTimeFormat(locale, {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      }).formatToParts(dt);

      const day = partsShort.find((p) => p.type === 'day')?.value ?? '';
      const monthNum = partsShort.find((p) => p.type === 'month')?.value ?? '';
      const monthName = partsFull.find((p) => p.type === 'month')?.value ?? '';
      const year = partsFull.find((p) => p.type === 'year')?.value ?? '';

      if (day && monthNum) {
        return {
          shortLabel: `${day}/${monthNum}`,
          monthDayLabel: `${day} ${monthName}`,
          fullLabel: isAr ? `${day} ${monthName} ${year} هـ` : `${day} ${monthName} ${year} AH`,
        };
      }
    } catch {
      // Fallback to next locale
    }
  }

  const fallback = computeHijriTabularFallback(dateIso, isAr);
  return {
    shortLabel: fallback.shortLabel,
    monthDayLabel: fallback.monthDayLabel,
    fullLabel: fallback.fullLabel,
  };
}

export function formatGregorianInfo(dateIso: string, isAr: boolean): {
  shortLabel: string;
  monthDayLabel: string;
  fullLabel: string;
  weekday: string;
} {
  const dt = isoToNoonUtc(dateIso);
  const [y, m, d] = dateIso.split('-').map(Number);
  const weekday = new Intl.DateTimeFormat(isAr ? 'ar-SA' : 'en-US', {
    weekday: 'long',
    timeZone: 'UTC',
  }).format(dt);
  const monthLong = new Intl.DateTimeFormat(isAr ? 'ar-SA' : 'en-US', {
    month: 'long',
    timeZone: 'UTC',
  }).format(dt);
  const monthShort = new Intl.DateTimeFormat(isAr ? 'ar-SA' : 'en-US', {
    month: 'short',
    timeZone: 'UTC',
  }).format(dt);

  return {
    shortLabel: `${d}/${m}`,
    monthDayLabel: `${d} ${monthShort}`,
    fullLabel: isAr ? `${d} ${monthLong} ${y}` : `${d} ${monthLong} ${y}`,
    weekday,
  };
}

export function isHolidayDate(
  dateIso: string,
  activePlan?: StudyPlanItem | null,
  activeSemester?: SemesterItem | null,
  exams: ExamItem[] = []
): boolean {
  const dow = getDayOfWeekFromIso(dateIso);
  if (activePlan?.weeklyOffDays?.includes(dow)) {
    return true;
  }
  if (
    activeSemester?.breakStartDate &&
    activeSemester?.breakEndDate &&
    dateIso >= activeSemester.breakStartDate &&
    dateIso <= activeSemester.breakEndDate
  ) {
    return true;
  }
  if (
    exams.some((ex) => {
      if (!ex.isHoliday) return false;
      const end = ex.endDate && ex.endDate >= ex.examDate ? ex.endDate : ex.examDate;
      return dateIso >= ex.examDate && dateIso <= end;
    })
  ) {
    return true;
  }
  return false;
}

function parseTimeToHours(hhmm?: string | null, fallback = 12): number {
  if (!hhmm || !hhmm.includes(':')) return fallback;
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h)) return fallback;
  return Math.max(0, Math.min(24, h + (Number.isFinite(m) ? m / 60 : 0)));
}

function formatArabicHourShort(hour: number, isAr: boolean): string {
  if (!isAr) return `${String(hour).padStart(2, '0')}:00`;
  if (hour === 0 || hour === 24) return '١٢ص';
  if (hour === 12) return '١٢م';
  const suffix = hour < 12 ? 'ص' : 'م';
  const h12 = hour > 12 ? hour - 12 : hour;
  return `${h12.toLocaleString('ar-SA')}${suffix}`;
}

interface VerticalLineTick {
  id: string;
  pct: number;
  dateIso: string;
  hijriLabel: string;
  gregorianLabel: string;
  isCurrent: boolean;
}

interface TimelineMarker {
  key: string;
  kind: 'exam' | 'task';
  id: string;
  pct: number;
  staggerRow: 0 | 1;
  title: string;
  subjectName?: string;
  dateIso: string;
  timeStr: string;
  completed: boolean;
  isUrgent?: boolean;
  taskRef?: TaskItem;
  examRef?: ExamItem;
}

interface OccasionZone {
  id: string;
  startPct: number;
  endPct: number;
  pattern: EventBgPattern;
  bgColor?: string;
}

const PLAN_SURFACE_MAP: Record<string, string> = {
  default: 'bg-white dark:bg-slate-900',
  sky: 'bg-sky-50/45 dark:bg-sky-950/20',
  emerald: 'bg-emerald-50/45 dark:bg-emerald-950/20',
  amber: 'bg-amber-50/45 dark:bg-amber-950/20',
  violet: 'bg-violet-50/45 dark:bg-violet-950/20',
  lanterns: 'bg-amber-50/35 dark:bg-slate-900',
};

const LanternsSvgBackdrop: React.FC<{ idSuffix: string }> = ({ idSuffix }) => (
  <svg
    aria-hidden="true"
    className="w-full h-full text-amber-500/35 dark:text-amber-300/25"
    preserveAspectRatio="none"
  >
    <defs>
      <pattern
        id={`ramadan-pattern-${idSuffix}`}
        width="64"
        height="64"
        patternUnits="userSpaceOnUse"
      >
        {/* Subtle Crescent Moon */}
        <path
          d="M16 14a7 7 0 1 0 7.2 9.4A5.6 5.6 0 1 1 16 14z"
          fill="currentColor"
          opacity="0.45"
        />
        {/* Delicate Hanging Lantern 1 */}
        <line x1="46" y1="0" x2="46" y2="10" stroke="currentColor" strokeWidth="0.9" opacity="0.5" />
        <path
          d="M42 10h8l2 5-3 9h-6l-3-9 2-5z"
          fill="currentColor"
          opacity="0.32"
        />
        <circle cx="46" cy="17" r="1.4" fill="currentColor" opacity="0.7" />
        {/* Delicate Hanging Lantern 2 */}
        <line x1="28" y1="0" x2="28" y2="28" stroke="currentColor" strokeWidth="0.7" opacity="0.35" />
        <path
          d="M25 28h6l1.5 4-2 6h-5l-2-6 1.5-4z"
          fill="currentColor"
          opacity="0.25"
        />
        {/* Tiny Star */}
        <circle cx="14" cy="48" r="1.2" fill="currentColor" opacity="0.45" />
        <circle cx="52" cy="46" r="1" fill="currentColor" opacity="0.35" />
      </pattern>
    </defs>
    <rect width="100%" height="100%" fill={`url(#ramadan-pattern-${idSuffix})`} />
  </svg>
);

export const StudyTimelineCard: React.FC<StudyTimelineCardProps> = ({
  language,
  tasks,
  exams,
  subjects,
  horizonMode,
  onHorizonChange,
  selectedDay,
  onSelectDay,
  activePlan,
  allPlans = [],
  activeSemester,
  onToggleTask,
  onToggleExam,
  onEditTask,
  onEditExam,
}) => {
  const isAr = language === 'ar';
  const { todayIso, nowMinutes } = useLiveLocalClock();
  const focusDay = selectedDay || todayIso;

  const [internalHorizon, setInternalHorizon] = useState<TimelineHorizonMode>(
    horizonMode ?? 'week'
  );
  const activeHorizon = horizonMode ?? internalHorizon;

  const [selectedMarkerKey, setSelectedMarkerKey] = useState<string | null>(null);

  useEffect(() => {
    setSelectedMarkerKey(null);
  }, [activeHorizon, focusDay]);

  const handleSwitchHorizon = (mode: TimelineHorizonMode) => {
    if (onHorizonChange) onHorizonChange(mode);
    else setInternalHorizon(mode);
  };

  // Compute global range start/end ISO strings for the selected horizon
  const rangeBounds = useMemo(() => {
    if (activeHorizon === 'day') {
      return { startIso: focusDay, endIso: focusDay, totalDays: 1 };
    }
    if (activeHorizon === 'week') {
      const dow = getDayOfWeekFromIso(focusDay); // 0=Sun..6=Sat
      const startOffset = isAr ? -((dow + 1) % 7) : -dow;
      const startIso = addDaysIso(focusDay, startOffset);
      const endIso = addDaysIso(startIso, 6);
      return { startIso, endIso, totalDays: 7 };
    }
    if (activeHorizon === 'month') {
      const [y, m] = focusDay.split('-').map(Number);
      const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
      const prefix = `${y}-${String(m).padStart(2, '0')}`;
      return {
        startIso: `${prefix}-01`,
        endIso: `${prefix}-${String(daysInMonth).padStart(2, '0')}`,
        totalDays: daysInMonth,
      };
    }

    // 'semester': continuous general timeline covering active plan, semester, AND upcoming pending plans
    const pendingFutureEnd = allPlans
      .filter((p) => !p.isArchived && p.endDate >= todayIso)
      .reduce((acc, p) => (p.endDate > acc ? p.endDate : acc), '');

    const baseStart =
      activePlan?.startDate || activeSemester?.startDate || addDaysIso(todayIso, -7);
    let baseEnd = activePlan?.endDate || activeSemester?.endDate || addDaysIso(baseStart, 90);
    if (pendingFutureEnd && pendingFutureEnd > baseEnd) {
      baseEnd = pendingFutureEnd;
    }
    if (baseEnd < baseStart) baseEnd = addDaysIso(baseStart, 30);
    const totalDays = Math.max(7, getDaysDiff(baseEnd, baseStart) + 1);
    return { startIso: baseStart, endIso: baseEnd, totalDays };
  }, [activeHorizon, focusDay, isAr, activePlan, activeSemester, allPlans, todayIso]);

  // Helper: map any (dateIso, timeStr) -> percentage [0..100] inside the current range
  const positionToPct = (dateIso: string, timeStr?: string | null): number => {
    if (activeHorizon === 'day') {
      const hrs = parseTimeToHours(timeStr, 12);
      return Math.max(2, Math.min(98, (hrs / 24) * 100));
    }
    const dayIdx = getDaysDiff(dateIso, rangeBounds.startIso);
    const totalSpan = Math.max(1, rangeBounds.totalDays);
    const hrFraction = parseTimeToHours(timeStr, 12) / 24;
    const pct = ((dayIdx + hrFraction) / totalSpan) * 100;
    return Math.max(1.5, Math.min(98.5, pct));
  };

  // Build Vertical Lines with Top Hijri Label (10px) & Bottom Gregorian Label (10px)
  const verticalTicks = useMemo<VerticalLineTick[]>(() => {
    if (activeHorizon === 'day') {
      const hijriDay = formatHijriInfo(focusDay, isAr).shortLabel;
      const gregDay = formatGregorianInfo(focusDay, isAr).shortLabel;
      const hours = [0, 4, 8, 12, 16, 20, 24];
      const nowH = Math.floor(nowMinutes / 60);
      return hours.map((hr, idx) => ({
        id: `h-${hr}`,
        pct: Math.max(2, Math.min(98, (hr / 24) * 100)),
        dateIso: focusDay,
        hijriLabel: idx === 0 ? hijriDay : formatArabicHourShort(hr, isAr),
        gregorianLabel:
          idx === 0 ? gregDay : `${String(hr === 24 ? 0 : hr).padStart(2, '0')}:00`,
        isCurrent: focusDay === todayIso && Math.abs(nowH - hr) <= 2,
      }));
    }

    if (activeHorizon === 'week') {
      return Array.from({ length: 7 }, (_, i) => {
        const dIso = addDaysIso(rangeBounds.startIso, i);
        const hijri = formatHijriInfo(dIso, isAr);
        const greg = formatGregorianInfo(dIso, isAr);
        return {
          id: dIso,
          pct: ((i + 0.5) / 7) * 100,
          dateIso: dIso,
          hijriLabel: hijri.shortLabel,
          gregorianLabel: greg.shortLabel,
          isCurrent: dIso === todayIso || dIso === focusDay,
        };
      });
    }

    if (activeHorizon === 'month') {
      const weekMarkers = [1, 8, 15, 22, 29].filter((d) => d <= rangeBounds.totalDays);
      const prefix = rangeBounds.startIso.slice(0, 7);
      return weekMarkers.map((dayNum) => {
        const dIso = `${prefix}-${String(dayNum).padStart(2, '0')}`;
        const hijri = formatHijriInfo(dIso, isAr);
        const greg = formatGregorianInfo(dIso, isAr);
        return {
          id: dIso,
          pct: Math.max(3, Math.min(97, ((dayNum - 0.5) / rangeBounds.totalDays) * 100)),
          dateIso: dIso,
          hijriLabel: hijri.shortLabel,
          gregorianLabel: greg.shortLabel,
          isCurrent: Math.abs(getDaysDiff(todayIso, dIso)) <= 3,
        };
      });
    }

    // 'semester': monthly divisions across the plan & upcoming plans
    const ticks: VerticalLineTick[] = [];
    const [sy, sm] = rangeBounds.startIso.split('-').map(Number);
    const [ey, em] = rangeBounds.endIso.split('-').map(Number);
    let cy = sy;
    let cm = sm;
    let guard = 0;
    while ((cy < ey || (cy === ey && cm <= em)) && guard < 18) {
      guard += 1;
      const monthFirst = `${cy}-${String(cm).padStart(2, '0')}-01`;
      const anchorIso = monthFirst < rangeBounds.startIso ? rangeBounds.startIso : monthFirst;
      const diff = getDaysDiff(anchorIso, rangeBounds.startIso);
      const pct = Math.max(3, Math.min(97, (diff / Math.max(1, rangeBounds.totalDays)) * 100));
      // Keep minimum spacing between labels (~11%)
      if (ticks.length === 0 || pct - ticks[ticks.length - 1].pct >= 10) {
        const hijri = formatHijriInfo(anchorIso, isAr);
        const greg = formatGregorianInfo(anchorIso, isAr);
        ticks.push({
          id: anchorIso,
          pct,
          dateIso: anchorIso,
          hijriLabel: hijri.monthDayLabel,
          gregorianLabel: greg.monthDayLabel,
          isCurrent:
            todayIso.slice(0, 7) === anchorIso.slice(0, 7),
        });
      }
      cm += 1;
      if (cm > 12) {
        cm = 1;
        cy += 1;
      }
    }
    return ticks;
  }, [activeHorizon, focusDay, isAr, rangeBounds, todayIso]);

  // Background occasion / custom pattern regions (z-0)
  const occasionZones = useMemo<OccasionZone[]>(() => {
    const zones: OccasionZone[] = [];
    const total = Math.max(1, rangeBounds.totalDays);

    for (const ex of exams) {
      const pattern: EventBgPattern =
        ex.bgPattern && ex.bgPattern !== 'none'
          ? ex.bgPattern
          : ex.kind === 'occasion'
            ? 'lanterns'
            : 'none';
      if (pattern === 'none' && !ex.bgColor) continue;

      const exEnd = ex.endDate && ex.endDate >= ex.examDate ? ex.endDate : ex.examDate;
      if (exEnd < rangeBounds.startIso || ex.examDate > rangeBounds.endIso) continue;

      if (activeHorizon === 'day') {
        zones.push({
          id: ex.id,
          startPct: 0,
          endPct: 100,
          pattern,
          bgColor: ex.bgColor,
        });
        continue;
      }

      const clampedStart = ex.examDate < rangeBounds.startIso ? rangeBounds.startIso : ex.examDate;
      const clampedEnd = exEnd > rangeBounds.endIso ? rangeBounds.endIso : exEnd;
      const startIdx = getDaysDiff(clampedStart, rangeBounds.startIso);
      const endIdx = getDaysDiff(clampedEnd, rangeBounds.startIso) + 1;
      zones.push({
        id: ex.id,
        startPct: Math.max(0, (startIdx / total) * 100),
        endPct: Math.min(100, (endIdx / total) * 100),
        pattern,
        bgColor: ex.bgColor,
      });
    }
    return zones;
  }, [exams, rangeBounds, activeHorizon]);

  // Pending future plans markers on the continuous timeline
  const pendingPlanZones = useMemo(() => {
    if (activeHorizon === 'day' || activeHorizon === 'week') return [];
    const total = Math.max(1, rangeBounds.totalDays);
    return allPlans
      .filter((p) => !p.isArchived && p.startDate > todayIso)
      .filter((p) => p.endDate >= rangeBounds.startIso && p.startDate <= rangeBounds.endIso)
      .map((p) => {
        const s = p.startDate < rangeBounds.startIso ? rangeBounds.startIso : p.startDate;
        const e = p.endDate > rangeBounds.endIso ? rangeBounds.endIso : p.endDate;
        const startIdx = getDaysDiff(s, rangeBounds.startIso);
        const endIdx = getDaysDiff(e, rangeBounds.startIso) + 1;
        return {
          id: p.id,
          name: p.name,
          startDate: p.startDate,
          startPct: Math.max(0, (startIdx / total) * 100),
          endPct: Math.min(100, (endIdx / total) * 100),
        };
      });
  }, [allPlans, activeHorizon, rangeBounds, todayIso]);

  // Contiguous green holiday segments ON the central horizontal bar (no text)
  const greenHolidaySegments = useMemo<Array<{ startPct: number; widthPct: number }>>(() => {
    if (activeHorizon === 'day') {
      return isHolidayDate(focusDay, activePlan, activeSemester, exams)
        ? [{ startPct: 0, widthPct: 100 }]
        : [];
    }

    const total = Math.max(1, rangeBounds.totalDays);
    const segments: Array<{ startPct: number; widthPct: number }> = [];
    let runStart: number | null = null;

    for (let i = 0; i < total; i += 1) {
      const dIso = addDaysIso(rangeBounds.startIso, i);
      const isOff = isHolidayDate(dIso, activePlan, activeSemester, exams);
      if (isOff && runStart === null) {
        runStart = i;
      } else if (!isOff && runStart !== null) {
        segments.push({
          startPct: (runStart / total) * 100,
          widthPct: ((i - runStart) / total) * 100,
        });
        runStart = null;
      }
    }
    if (runStart !== null) {
      segments.push({
        startPct: (runStart / total) * 100,
        widthPct: ((total - runStart) / total) * 100,
      });
    }
    return segments;
  }, [activeHorizon, focusDay, rangeBounds, activePlan, activeSemester, exams]);

  // Horizontal progress fill along the center bar (time elapsed up to "now" inside range)
  const timeProgressPct = useMemo(
    () =>
      computeTimeElapsedPercent({
        horizon: activeHorizon,
        focusDay,
        todayIso,
        startIso: rangeBounds.startIso,
        endIso: rangeBounds.endIso,
        totalDays: rangeBounds.totalDays,
        nowMinutes,
      }),
    [activeHorizon, focusDay, todayIso, rangeBounds, nowMinutes]
  );

  // Markers (18px small circles ABOVE the central progress bar)
  const markers = useMemo<TimelineMarker[]>(() => {
    const raw: TimelineMarker[] = [];

    for (const ex of exams) {
      if (ex.isHoliday) continue;
      if (ex.examDate < rangeBounds.startIso || ex.examDate > rangeBounds.endIso) continue;
      const linkedSub = ex.subjectId ? subjects.find((s) => s.id === ex.subjectId) : null;
      const diff = getDaysDiff(ex.examDate, todayIso);
      raw.push({
        key: `exam:${ex.id}`,
        kind: 'exam',
        id: ex.id,
        pct: positionToPct(ex.examDate, ex.examTime || '09:00'),
        staggerRow: 0,
        title: ex.title || ex.subjectName,
        subjectName: linkedSub?.name || (ex.kind === 'exam' || !ex.kind ? ex.subjectName : undefined),
        dateIso: ex.examDate,
        timeStr: ex.examTime || '09:00',
        completed: Boolean(ex.completed),
        isUrgent: diff >= 0 && diff <= 3 && !ex.completed,
        examRef: ex,
      });
    }

    for (const tk of tasks) {
      if (tk.dueDate < rangeBounds.startIso || tk.dueDate > rangeBounds.endIso) continue;
      const linkedSub = tk.subjectId ? subjects.find((s) => s.id === tk.subjectId) : null;
      raw.push({
        key: `task:${tk.id}`,
        kind: 'task',
        id: tk.id,
        pct: positionToPct(tk.dueDate, tk.scheduledTime || '17:00'),
        staggerRow: 0,
        title: tk.title,
        subjectName: linkedSub?.name,
        dateIso: tk.dueDate,
        timeStr: tk.scheduledTime || '17:00',
        completed: tk.completed,
        taskRef: tk,
      });
    }

    raw.sort((a, b) => a.pct - b.pct);
    for (let i = 1; i < raw.length; i += 1) {
      if (Math.abs(raw[i].pct - raw[i - 1].pct) < 4.5 && raw[i - 1].staggerRow === 0) {
        raw[i].staggerRow = 1;
      }
    }
    return raw;
  }, [exams, tasks, subjects, rangeBounds, activeHorizon, todayIso]);

  const activeMarker = useMemo(
    () => (selectedMarkerKey ? markers.find((m) => m.key === selectedMarkerKey) ?? null : null),
    [selectedMarkerKey, markers]
  );

  const planBgClass =
    (activePlan?.themeStyle && PLAN_SURFACE_MAP[activePlan.themeStyle]) ||
    PLAN_SURFACE_MAP.default;
  const isPendingPlan = Boolean(activePlan && activePlan.startDate > todayIso);

  return (
    <section
      aria-label={isAr ? 'المخطط الزمني للخطة' : 'Study Timeline'}
      className={`relative rounded-xl border border-slate-200/80 dark:border-slate-800 ${planBgClass} p-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-2 min-w-0`}
    >
      {/* Top Switcher Bar inside the Timeline Card: (يوم | أسبوع | شهر | فصل) */}
      <div className="flex items-center justify-between gap-2 min-w-0">
        <div
          role="tablist"
          aria-label={isAr ? 'نطاق المخطط الزمني' : 'Timeline View'}
          className="inline-grid grid-cols-4 rounded-xl bg-slate-100/90 dark:bg-slate-800/90 p-0.5 gap-0.5 flex-1 max-w-sm"
        >
          {(
            [
              { id: 'day', label: isAr ? 'يوم' : 'Day' },
              { id: 'week', label: isAr ? 'أسبوع' : 'Week' },
              { id: 'month', label: isAr ? 'شهر' : 'Month' },
              { id: 'semester', label: isAr ? 'فصل' : 'Term' },
            ] as const
          ).map((tab) => {
            const active = activeHorizon === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => handleSwitchHorizon(tab.id)}
                className={`min-h-8 px-2 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-white dark:bg-slate-900 text-sky-700 dark:text-sky-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {activePlan && (
          <div className="flex items-center gap-1.5 min-w-0 shrink">
            {isPendingPlan && (
              <span className="text-[10px] font-semibold text-violet-700 dark:text-violet-300 whitespace-nowrap">
                {isAr ? 'معلّقة' : 'Pending'}
              </span>
            )}
            <span
              dir="auto"
              className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 truncate max-w-[110px] sm:max-w-[170px]"
            >
              {activePlan.name}
            </span>
          </div>
        )}
      </div>

      {/* Dual Geometric Timeline Container — Fixed Height 140px, Zero Text Overlap */}
      <div
        className="relative h-[140px] w-full rounded-xl border border-slate-100 dark:border-slate-800/80 bg-slate-50/45 dark:bg-slate-950/35 overflow-hidden select-none"
        onClick={() => setSelectedMarkerKey(null)}
      >
        {/* Layer 0: Occasions & Background Patterns (e.g. Ramadan crescent & lanterns) */}
        {occasionZones.map((zone) => {
          const patternBg =
            zone.pattern === 'lanterns'
              ? 'bg-amber-400/12 dark:bg-amber-400/10'
              : zone.pattern === 'calm_exam'
                ? 'bg-sky-400/10 dark:bg-sky-400/10'
                : zone.pattern === 'nature_holiday'
                  ? 'bg-emerald-400/10 dark:bg-emerald-400/10'
                  : zone.pattern === 'celebration'
                    ? 'bg-violet-400/10 dark:bg-violet-400/10'
                    : '';

          return (
            <div
              key={zone.id}
              aria-hidden="true"
              style={{
                insetInlineStart: `${zone.startPct}%`,
                width: `${Math.max(2, zone.endPct - zone.startPct)}%`,
                ...(zone.bgColor && zone.pattern === 'none'
                  ? { backgroundColor: `${zone.bgColor}44` }
                  : {}),
              }}
              className={`pointer-events-none absolute inset-y-0 z-0 overflow-hidden ${patternBg}`}
            >
              {zone.pattern === 'lanterns' && <LanternsSvgBackdrop idSuffix={zone.id} />}
            </div>
          );
        })}

        {/* Pending Future Plans subtle zone */}
        {pendingPlanZones.map((pz) => (
          <div
            key={`pending-${pz.id}`}
            aria-hidden="true"
            style={{
              insetInlineStart: `${pz.startPct}%`,
              width: `${Math.max(3, pz.endPct - pz.startPct)}%`,
            }}
            className="pointer-events-none absolute inset-y-0 z-0 border-x border-dashed border-violet-400/45 bg-violet-500/5"
          />
        ))}

        {/* Layer 1: Full-Height Vertical Lines with Top Hijri (10px) & Bottom Gregorian (10px) */}
        {verticalTicks.map((tick) => (
          <div
            key={tick.id}
            style={{ insetInlineStart: `${tick.pct}%` }}
            className="absolute inset-y-0 z-10 pointer-events-none"
          >
            {/* Top Hijri Cap (10px) */}
            <button
              type="button"
              aria-label={isAr ? `عرض يوم ${tick.hijriLabel}` : `Select day ${tick.dateIso}`}
              onClick={(e) => {
                e.stopPropagation();
                onSelectDay?.(tick.dateIso);
              }}
              style={{ marginInlineStart: '-24px' }}
              className={`pointer-events-auto absolute top-1 w-12 text-center text-[10px] leading-none tabular-nums whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 rounded ${
                tick.isCurrent
                  ? 'font-bold text-sky-700 dark:text-sky-400'
                  : 'font-medium text-slate-500 dark:text-slate-400'
              }`}
            >
              {tick.hijriLabel}
            </button>

            {/* Full-Height Thin Vertical Divider */}
            <div
              aria-hidden="true"
              className={`absolute top-4 bottom-4 w-px ${
                tick.isCurrent
                  ? 'bg-sky-500/70 dark:bg-sky-400/70'
                  : 'bg-slate-200/90 dark:bg-slate-700/70'
              }`}
            />

            {/* Bottom Gregorian Cap (10px) */}
            <button
              type="button"
              aria-label={isAr ? `تحديد ${tick.dateIso}` : `Select ${tick.dateIso}`}
              onClick={(e) => {
                e.stopPropagation();
                onSelectDay?.(tick.dateIso);
              }}
              style={{ marginInlineStart: '-24px' }}
              className={`pointer-events-auto absolute bottom-1 w-12 text-center text-[10px] leading-none tabular-nums whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 rounded ${
                tick.isCurrent
                  ? 'font-bold text-sky-700 dark:text-sky-400'
                  : 'font-medium text-slate-400 dark:text-slate-500'
              }`}
            >
              {tick.gregorianLabel}
            </button>
          </div>
        ))}

        {/* Layer 2: Exact Vertical Center Horizontal Progress Bar + Green Holiday Bands (no text) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 h-2.5 bg-slate-200/80 dark:bg-slate-800/90 z-20 overflow-hidden"
        >
          {/* Elapsed/Progress Track */}
          <div
            className="h-full bg-sky-600/85 dark:bg-sky-500/85 transition-all duration-300"
            style={{ width: `${timeProgressPct}%` }}
          />

          {/* Green Bands for Weekly Off Days & Official Holidays (pure color, zero text) */}
          {greenHolidaySegments.map((seg, i) => (
            <div
              key={`hol-${i}`}
              style={{
                insetInlineStart: `${seg.startPct}%`,
                width: `${seg.widthPct}%`,
              }}
              className="absolute inset-y-0 bg-emerald-500/85 dark:bg-emerald-400/80"
            />
          ))}
        </div>

        {/* Layer 3: Small 18px Circles ABOVE the Center Progress Bar */}
        {markers.map((m) => {
          const isSelected = selectedMarkerKey === m.key;
          const topOffset = m.staggerRow === 1 ? 'calc(50% - 42px)' : 'calc(50% - 23px)';
          const circleColor =
            m.kind === 'exam'
              ? m.completed
                ? 'bg-emerald-600 text-white'
                : m.isUrgent
                  ? 'bg-rose-600 text-white'
                  : 'bg-amber-500 text-white'
              : m.completed
                ? 'bg-emerald-600 text-white'
                : 'bg-sky-600 text-white';

          return (
            <button
              key={m.key}
              type="button"
              aria-label={m.title}
              aria-expanded={isSelected}
              onClick={(e) => {
                e.stopPropagation();
                onSelectDay?.(m.dateIso);
                setSelectedMarkerKey((prev) => (prev === m.key ? null : m.key));
              }}
              style={{
                insetInlineStart: `${m.pct}%`,
                marginInlineStart: '-9px',
                top: topOffset,
              }}
              className={`absolute z-30 w-[18px] h-[18px] rounded-full flex items-center justify-center ring-2 ring-white dark:ring-slate-900 shadow-xs transition-transform cursor-pointer ${circleColor} ${
                isSelected ? 'scale-125 ring-sky-500' : 'hover:scale-115'
              }`}
            >
              {m.kind === 'exam' ? (
                <FileText className="w-2.5 h-2.5" />
              ) : (
                <ClipboardList className="w-2.5 h-2.5" />
              )}
            </button>
          );
        })}
      </div>

      {/* Mini Popover on Circle Click: Name, Date, Subject, Toggle Status (مسلّم / غير مسلّم) */}
      {activeMarker && (
        <div
          role="dialog"
          aria-label={activeMarker.title}
          className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 shadow-md flex items-center justify-between gap-2 text-xs"
        >
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="flex items-center gap-1.5 min-w-0">
              <span dir="auto" className="font-bold text-slate-900 dark:text-slate-100 truncate">
                {activeMarker.title}
              </span>
              {activeMarker.subjectName && (
                <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  · {activeMarker.subjectName}
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums truncate">
              {formatHijriInfo(activeMarker.dateIso, isAr).monthDayLabel} · {activeMarker.dateIso}
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={async () => {
                if (activeMarker.kind === 'task' && activeMarker.taskRef) {
                  await onToggleTask(activeMarker.taskRef);
                } else if (activeMarker.kind === 'exam' && activeMarker.examRef && onToggleExam) {
                  await onToggleExam(activeMarker.examRef);
                }
              }}
              className={`min-h-11 sm:min-h-8 px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                activeMarker.completed
                  ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              <Check className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {activeMarker.completed
                  ? isAr
                    ? 'مسلّم'
                    : 'Done'
                  : isAr
                    ? 'غير مسلّم'
                    : 'Pending'}
              </span>
            </button>

            {(onEditTask || onEditExam) && (
              <button
                type="button"
                aria-label={isAr ? 'تعديل' : 'Edit'}
                onClick={() => {
                  if (activeMarker.kind === 'task' && activeMarker.taskRef) {
                    onEditTask?.(activeMarker.taskRef);
                  } else if (activeMarker.kind === 'exam' && activeMarker.examRef) {
                    onEditExam?.(activeMarker.examRef);
                  }
                  setSelectedMarkerKey(null);
                }}
                className="min-w-11 min-h-11 sm:min-w-8 sm:min-h-8 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center justify-center cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}

            <button
              type="button"
              aria-label={isAr ? 'إغلاق' : 'Close'}
              onClick={() => setSelectedMarkerKey(null)}
              className="min-w-11 min-h-11 sm:min-w-8 sm:min-h-8 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 inline-flex items-center justify-center cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
