import type { ExamItem, SemesterItem, StudyPlanItem } from '../contract/types.ts';

export type TimelineZoomMode = 'day' | 'week' | 'month';

export interface TimelineZoomConfig {
  id: TimelineZoomMode;
  dayPx: number;
  majorTickStep: number;
  minorTickStep: number;
  edgePad: number;
  labelAr: string;
  labelEn: string;
  shortAr: string;
  shortEn: string;
}

export const TIMELINE_ZOOM_CONFIGS: Record<TimelineZoomMode, TimelineZoomConfig> = {
  day: {
    id: 'day',
    dayPx: 84,
    majorTickStep: 1,
    minorTickStep: 0,
    edgePad: 76,
    labelAr: 'يوم',
    labelEn: 'Day',
    shortAr: 'يوم',
    shortEn: 'Day',
  },
  week: {
    id: 'week',
    dayPx: 26,
    majorTickStep: 4,
    minorTickStep: 1,
    edgePad: 58,
    labelAr: 'أسبوع',
    labelEn: 'Week',
    shortAr: 'أسبوع',
    shortEn: 'Wk',
  },
  month: {
    id: 'month',
    dayPx: 11,
    majorTickStep: 9,
    minorTickStep: 3,
    edgePad: 50,
    labelAr: 'شهر',
    labelEn: 'Month',
    shortAr: 'شهر',
    shortEn: 'Mo',
  },
};

export const TIMELINE_ZOOM_STORAGE_KEY = 'smax_timeline_zoom_v1';

export function loadTimelineZoomMode(): TimelineZoomMode {
  try {
    const raw = window.localStorage.getItem(TIMELINE_ZOOM_STORAGE_KEY);
    if (raw === 'day' || raw === 'week' || raw === 'month') return raw;
  } catch {
    // ignore storage errors
  }
  return 'week';
}

export function saveTimelineZoomMode(mode: TimelineZoomMode): void {
  try {
    window.localStorage.setItem(TIMELINE_ZOOM_STORAGE_KEY, mode);
  } catch {
    // ignore storage errors
  }
}

export interface HolidayBand {
  id: string;
  startOffset: number; // inclusive day offset from minIso
  endOffset: number; // inclusive day offset from minIso
  startIso: string;
  endIso: string;
  label?: string;
  source: 'plan_weekly' | 'semester_break' | 'exam_holiday';
}

function addDaysUtc(iso: string, delta: number): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  const dt = new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1, 12, 0, 0));
  dt.setUTCDate(dt.getUTCDate() + delta);
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function getDayOfWeekUtc(iso: string): number {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  const dt = new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1, 12, 0, 0));
  return dt.getUTCDay();
}

/**
 * Computes track pixel width for a given day span and zoom config.
 */
export function getRtlTrackWidth(totalDays: number, config: TimelineZoomConfig): number {
  return Math.max(1, totalDays) * config.dayPx + config.edgePad * 2;
}

/**
 * Maps a chronological day offset (0 = oldest/minIso, totalDays-1 = newest/maxIso)
 * to a physical X coordinate in an RTL timeline where time flows RIGHT → LEFT
 * directly TOWARD the fixed percentage circle on the physical LEFT.
 */
export function dayOffsetToRtlX(
  dayOffset: number,
  totalDays: number,
  config: TimelineZoomConfig
): number {
  const lastIdx = Math.max(0, totalDays - 1);
  return config.edgePad + (lastIdx - dayOffset) * config.dayPx;
}

/**
 * Inverse mapping from physical X inside the scrollable track back to day offset.
 */
export function rtlXToDayOffset(
  x: number,
  totalDays: number,
  config: TimelineZoomConfig
): number {
  const lastIdx = Math.max(0, totalDays - 1);
  const raw = lastIdx - Math.round((x - config.edgePad) / config.dayPx);
  return Math.max(0, Math.min(lastIdx, raw));
}

/**
 * Computes the liquid progress fill width anchored on the physical RIGHT edge
 * of the track and extending LEFTWARD directly toward the percentage circle.
 */
export function computeRtlFillWidth(
  todayOffset: number,
  totalDays: number,
  config: TimelineZoomConfig
): number {
  const trackWidth = getRtlTrackWidth(totalDays, config);
  const todayX = dayOffsetToRtlX(todayOffset, totalDays, config);
  return Math.max(18, Math.min(trackWidth, trackWidth - todayX));
}

/**
 * Computes the horizontal scrollLeft that places a specific day offset dead-center
 * inside the visible scroller container.
 */
export function computeCenteredScrollLeft(
  dayOffset: number,
  totalDays: number,
  config: TimelineZoomConfig,
  viewportWidth: number
): number {
  const trackWidth = getRtlTrackWidth(totalDays, config);
  const x = dayOffsetToRtlX(dayOffset, totalDays, config);
  const maxScroll = Math.max(0, trackWidth - viewportWidth);
  return Math.max(0, Math.min(maxScroll, x - viewportWidth * 0.5));
}

/**
 * Determines holiday metadata for a single YYYY-MM-DD date using real app entities.
 */
export function getHolidayInfoForDate(
  dateIso: string,
  activePlan?: StudyPlanItem | null,
  activeSemester?: SemesterItem | null,
  exams: ExamItem[] = []
): { isHoliday: boolean; label?: string; source?: HolidayBand['source'] } {
  const matchedHolidayExam = exams.find((ex) => {
    if (!ex.isHoliday) return false;
    const start = ex.examDate?.slice(0, 10);
    if (!start) return false;
    const end = ex.endDate && ex.endDate.slice(0, 10) >= start ? ex.endDate.slice(0, 10) : start;
    return dateIso >= start && dateIso <= end;
  });
  if (matchedHolidayExam) {
    return {
      isHoliday: true,
      label: matchedHolidayExam.title || matchedHolidayExam.subjectName,
      source: 'exam_holiday',
    };
  }

  if (activeSemester?.breakStartDate && activeSemester?.breakEndDate) {
    const start = activeSemester.breakStartDate.slice(0, 10);
    const end = activeSemester.breakEndDate.slice(0, 10);
    if (dateIso >= start && dateIso <= end) {
      return {
        isHoliday: true,
        label: activeSemester.breakLabel || undefined,
        source: 'semester_break',
      };
    }
  }

  const dow = getDayOfWeekUtc(dateIso);
  if (Array.isArray(activePlan?.weeklyOffDays) && activePlan.weeklyOffDays.includes(dow)) {
    return {
      isHoliday: true,
      source: 'plan_weekly',
    };
  }

  return { isHoliday: false };
}

/**
 * Merges consecutive holiday dates into sleek contiguous bands for soft pale-green
 * rendering along the timeline groove without visual noise.
 */
export function buildHolidayBands(
  minIso: string,
  totalDays: number,
  activePlan?: StudyPlanItem | null,
  activeSemester?: SemesterItem | null,
  exams: ExamItem[] = []
): HolidayBand[] {
  const bands: HolidayBand[] = [];
  let current: HolidayBand | null = null;

  for (let i = 0; i < totalDays; i += 1) {
    const iso = addDaysUtc(minIso, i);
    const info = getHolidayInfoForDate(iso, activePlan, activeSemester, exams);

    if (info.isHoliday && info.source) {
      if (
        current &&
        current.endOffset === i - 1 &&
        current.source === info.source &&
        current.label === info.label
      ) {
        current.endOffset = i;
        current.endIso = iso;
      } else {
        if (current) bands.push(current);
        current = {
          id: `hol-${iso}-${info.source}`,
          startOffset: i,
          endOffset: i,
          startIso: iso,
          endIso: iso,
          label: info.label,
          source: info.source,
        };
      }
    } else if (current) {
      bands.push(current);
      current = null;
    }
  }

  if (current) bands.push(current);
  return bands;
}
