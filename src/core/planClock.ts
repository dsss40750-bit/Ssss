/**
 * Pure offline-safe local clock, Hijri fallback, and plan percentage utilities.
 * Zero DOM or network dependencies so they can be verified cleanly with node:test.
 */

const HIJRI_MONTHS_AR = [
  'محرم',
  'صفر',
  'ربيع الأول',
  'ربيع الآخر',
  'جمادى الأولى',
  'جمادى الآخرة',
  'رجب',
  'شعبان',
  'رمضان',
  'شوال',
  'ذو القعدة',
  'ذو الحجة',
];

const HIJRI_MONTHS_EN = [
  'Muharram',
  'Safar',
  'Rabi I',
  'Rabi II',
  'Jumada I',
  'Jumada II',
  'Rajab',
  'Shaban',
  'Ramadan',
  'Shawwal',
  'Dhu al-Qadah',
  'Dhu al-Hijjah',
];

export function toLocalIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getLocalMinutesOfDay(date: Date): number {
  return date.getHours() * 60 + date.getMinutes();
}

export function getMsUntilNextMinute(date: Date): number {
  const remainderMs = date.getSeconds() * 1000 + date.getMilliseconds();
  const waitMs = 60_000 - remainderMs;
  return Math.max(1000, Math.min(60_000, waitMs));
}

/**
 * Pure tabular (Kuwaiti algorithm) Gregorian -> Hijri fallback.
 * Guarantees Hijri dates render 100% offline even on WebViews lacking ICU Islamic calendar data.
 */
export function computeHijriTabularFallback(
  dateIso: string,
  isAr: boolean
): {
  day: number;
  month: number;
  year: number;
  shortLabel: string;
  monthDayLabel: string;
  fullLabel: string;
} {
  const [rawY, rawM, rawD] = String(dateIso || '').slice(0, 10).split('-').map(Number);
  const y = Number.isFinite(rawY) && rawY > 0 ? rawY : 2026;
  const m = Number.isFinite(rawM) && rawM >= 1 && rawM <= 12 ? rawM : 1;
  const d = Number.isFinite(rawD) && rawD >= 1 && rawD <= 31 ? rawD : 1;

  // Gregorian to Julian Day Number
  const a = Math.floor((14 - m) / 12);
  const yAdj = y + 4800 - a;
  const mAdj = m + 12 * a - 3;
  const jd =
    d +
    Math.floor((153 * mAdj + 2) / 5) +
    365 * yAdj +
    Math.floor(yAdj / 4) -
    Math.floor(yAdj / 100) +
    Math.floor(yAdj / 400) -
    32045;

  // Julian Day Number to Islamic tabular date (Kuwaiti algorithm)
  const l0 = jd - 1948440 + 10632;
  const n = Math.floor((l0 - 1) / 10631);
  let l = l0 - 10631 * n + 354;
  const j =
    Math.floor((10985 - l) / 5316) * Math.floor((50 * l) / 17719) +
    Math.floor(l / 5670) * Math.floor((43 * l) / 15238);
  l =
    l -
    Math.floor((30 - j) / 15) * Math.floor((17719 * j) / 50) -
    Math.floor(j / 16) * Math.floor((15238 * j) / 43) +
    29;
  const hMonth = Math.max(1, Math.min(12, Math.floor((24 * l) / 709)));
  const hDay = Math.max(1, Math.min(30, l - Math.floor((709 * hMonth) / 24)));
  const hYear = 30 * n + j - 30;

  const monthName = (isAr ? HIJRI_MONTHS_AR : HIJRI_MONTHS_EN)[hMonth - 1] ?? String(hMonth);

  return {
    day: hDay,
    month: hMonth,
    year: hYear,
    shortLabel: `${hDay}/${hMonth}`,
    monthDayLabel: `${hDay} ${monthName}`,
    fullLabel: isAr ? `${hDay} ${monthName} ${hYear} هـ` : `${hDay} ${monthName} ${hYear} AH`,
  };
}

function daysBetweenIsoUtc(targetIso: string, baseIso: string): number {
  const [ey, em, ed] = targetIso.slice(0, 10).split('-').map(Number);
  const [ty, tm, td] = baseIso.slice(0, 10).split('-').map(Number);
  return Math.round(
    (Date.UTC(ey, (em || 1) - 1, ed || 1) - Date.UTC(ty, (tm || 1) - 1, td || 1)) / 86_400_000
  );
}

/**
 * Computes completion percentage for the compact home timeline safely offline.
 * Excludes soft-deleted tasks; falls back to active plan elapsed span when no tasks exist.
 */
export function computeCompactTimelinePercent(params: {
  tasks: Array<{ completed?: boolean; deletedAt?: string | null }>;
  hasValidPlanDates: boolean;
  planStart: string;
  planEnd: string;
  todayIso: string;
}): number {
  const activeTasks = params.tasks.filter((t) => !t.deletedAt);
  if (activeTasks.length > 0) {
    const done = activeTasks.filter((t) => Boolean(t.completed)).length;
    const raw = Math.round((done / activeTasks.length) * 100);
    return Number.isFinite(raw) ? Math.max(0, Math.min(100, raw)) : 0;
  }
  if (params.hasValidPlanDates) {
    const span = Math.max(1, daysBetweenIsoUtc(params.planEnd, params.planStart));
    const elapsed = Math.max(0, Math.min(span, daysBetweenIsoUtc(params.todayIso, params.planStart)));
    const raw = Math.round((elapsed / span) * 100);
    return Number.isFinite(raw) ? Math.max(0, Math.min(100, raw)) : 0;
  }
  return 0;
}

/**
 * Computes horizontal elapsed-time fill percentage for StudyTimelineCard.
 */
export function computeTimeElapsedPercent(params: {
  horizon: 'day' | 'week' | 'month' | 'semester';
  focusDay: string;
  todayIso: string;
  startIso: string;
  endIso: string;
  totalDays: number;
  nowMinutes: number;
}): number {
  if (params.horizon === 'day') {
    if (params.focusDay < params.todayIso) return 100;
    if (params.focusDay > params.todayIso) return 0;
    const safeMin = Math.max(0, Math.min(1440, params.nowMinutes));
    return Math.round((safeMin / 1440) * 100);
  }
  if (params.todayIso < params.startIso) return 0;
  if (params.todayIso > params.endIso) return 100;
  const elapsed = daysBetweenIsoUtc(params.todayIso, params.startIso) + 0.5;
  return Math.max(2, Math.min(100, Math.round((elapsed / Math.max(1, params.totalDays)) * 100)));
}

/**
 * Automatically advances focused date when local midnight rolls over
 * if the user was currently pinned on the previous "today".
 */
export function resolvePlanRolloverDate(params: {
  currentFocusedIso: string;
  prevTodayIso: string;
  nextTodayIso: string;
}): string {
  if (params.prevTodayIso !== params.nextTodayIso && params.currentFocusedIso === params.prevTodayIso) {
    return params.nextTodayIso;
  }
  return params.currentFocusedIso;
}
