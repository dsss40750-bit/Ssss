import { normalizeArabic } from '../contract/arabic.ts';
import { computeHijriTabularFallback } from './planClock.ts';

export type BgPatternId =
  | 'dots'
  | 'grid'
  | 'waves'
  | 'diagonal'
  | 'crescent'
  | 'graduation'
  | 'stars';

export interface PlannerCardBg {
  kind: 'none' | 'gradient' | 'pattern' | 'image';
  gradientId?: string;
  patternId?: BgPatternId;
  color?: string;
  imageDataUrl?: string;
}

export interface PlannerLecture {
  id: string;
  subjectName: string;
  day: string;
  startTime: string;
  endTime: string;
  room?: string;
  instructor?: string;
  group?: string;
}

export interface PlannerPlan {
  id: string;
  title: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  weeklyOffDays: number[]; // 0 = Sun ... 6 = Sat
  theme: 'default' | 'emerald' | 'indigo' | 'amber';
  customBg?: PlannerCardBg;
  lectures: PlannerLecture[];
}

export interface PlannerSubtask {
  id: string;
  title: string;
  completed: boolean;
}

export type PlannerRecurrence = 'none' | 'daily' | 'weekly';

export interface PlannerEvent {
  id: string;
  type: 'exam' | 'assignment' | 'occasion' | 'activity';
  title: string;
  subjectName?: string;
  startDate: string; // YYYY-MM-DD
  endDate?: string; // YYYY-MM-DD
  completed?: boolean;
  bgStyle?: 'none' | 'ramadan' | 'exams' | 'holiday';
  customBg?: PlannerCardBg;
  examTime?: string; // HH:MM
  difficulty?: 'easy' | 'medium' | 'hard';
  notes?: string;
  scheduledTime?: string; // HH:MM
  estimatedMinutes?: number;
  priority?: 'low' | 'medium' | 'high';
  subtasks?: PlannerSubtask[];
  recurrence?: PlannerRecurrence;
  recurrenceGroupId?: string;
}

export interface PlannerDataPayload<
  TPlan extends PlannerPlan = PlannerPlan,
  TEvent extends PlannerEvent = PlannerEvent,
> {
  plans: TPlan[];
  activePlanId: string;
  events: TEvent[];
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function parseIsoDateLocal(str: string): Date {
  const [y, m, d] = str.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

/**
 * Detects an auto-generated legacy "default-plan" that was never customized or populated
 * by the user so it does not generate phantom weekend holidays.
 */
export function isUntouchedLegacyDefaultPlan(plan: PlannerPlan | null | undefined): boolean {
  if (!plan) return false;
  return (
    plan.id === 'default-plan' &&
    plan.title === 'الفصل الحالي' &&
    (!Array.isArray(plan.lectures) || plan.lectures.length === 0)
  );
}

/**
 * Checks whether a study plan is a real user plan with valid explicit start and end dates.
 */
export function hasValidPlanDates(plan: PlannerPlan | null | undefined): plan is PlannerPlan {
  if (!plan) return false;
  if (!ISO_DATE_RE.test(plan.startDate || '') || !ISO_DATE_RE.test(plan.endDate || '')) {
    return false;
  }
  return plan.endDate >= plan.startDate;
}

/**
 * Normalizes loaded planner state from IndexedDB/localStorage without ever injecting
 * a synthetic default plan or phantom holidays.
 */
export function sanitizeLoadedPlannerState<
  TPlan extends PlannerPlan = PlannerPlan,
  TEvent extends PlannerEvent = PlannerEvent,
>(raw: Partial<PlannerDataPayload<TPlan, TEvent>> | null | undefined): PlannerDataPayload<TPlan, TEvent> {
  if (!raw || typeof raw !== 'object') {
    return { plans: [], activePlanId: '', events: [] };
  }

  const rawPlans = Array.isArray(raw.plans) ? raw.plans : [];
  const filteredPlans = rawPlans.filter((p) => p && !isUntouchedLegacyDefaultPlan(p));
  const events = Array.isArray(raw.events) ? raw.events : [];

  if (filteredPlans.length === 0) {
    return { plans: [], activePlanId: '', events };
  }

  const validActive = filteredPlans.some((p) => p.id === raw.activePlanId)
    ? (raw.activePlanId as string)
    : filteredPlans[0].id;

  return {
    plans: filteredPlans,
    activePlanId: validActive,
    events,
  };
}

/**
 * Computes TasksTab stats; returns offCount = 0 whenever no valid user plan exists.
 */
export function computePlannerStats(
  activePlan: PlannerPlan | null | undefined,
  events: PlannerEvent[],
  todayISO: string
): {
  completedAssignments: number;
  pendingAssignments: number;
  upcomingExams: number;
  offCount: number;
} {
  const completedAssignments = events.filter((e) => e.type === 'assignment' && e.completed).length;
  const pendingAssignments = events.filter((e) => e.type === 'assignment' && !e.completed).length;
  const upcomingExams = events.filter((e) => e.type === 'exam' && e.startDate >= todayISO).length;

  let offCount = 0;
  if (
    hasValidPlanDates(activePlan) &&
    Array.isArray(activePlan.weeklyOffDays) &&
    activePlan.weeklyOffDays.length > 0
  ) {
    const s = parseIsoDateLocal(activePlan.startDate);
    const e = parseIsoDateLocal(activePlan.endDate);
    const cursor = new Date(s);
    let safety = 0;
    while (cursor <= e && safety < 400) {
      if (activePlan.weeklyOffDays.includes(cursor.getDay())) {
        offCount++;
      }
      cursor.setDate(cursor.getDate() + 1);
      safety++;
    }
  }

  return { completedAssignments, pendingAssignments, upcomingExams, offCount };
}

/**
 * Computes green holiday bands on the timeline bar strictly from an active user plan
 * with explicit start/end dates. Returns [] when no active plan exists.
 */
export function computeTimelineGreenZones(
  activePlan: PlannerPlan | null | undefined,
  rangeStart: Date,
  rangeEnd: Date,
  totalSpanMs: number
): { startPct: number; widthPct: number }[] {
  if (
    !hasValidPlanDates(activePlan) ||
    !Array.isArray(activePlan.weeklyOffDays) ||
    activePlan.weeklyOffDays.length === 0 ||
    totalSpanMs <= 0
  ) {
    return [];
  }

  const planStart = parseIsoDateLocal(activePlan.startDate);
  planStart.setHours(0, 0, 0, 0);
  const planEnd = parseIsoDateLocal(activePlan.endDate);
  planEnd.setHours(23, 59, 59, 999);

  const effectiveStartMs = Math.max(rangeStart.getTime(), planStart.getTime());
  const effectiveEndMs = Math.min(rangeEnd.getTime(), planEnd.getTime());
  if (effectiveEndMs < effectiveStartMs) {
    return [];
  }

  const getPct = (ms: number) =>
    Math.max(0, Math.min(100, ((ms - rangeStart.getTime()) / totalSpanMs) * 100));

  const greenZones: { startPct: number; widthPct: number }[] = [];
  const dayCursor = new Date(effectiveStartMs);
  dayCursor.setHours(0, 0, 0, 0);
  const effectiveEndDate = new Date(effectiveEndMs);
  let guard = 0;

  while (dayCursor <= effectiveEndDate && guard < 240) {
    if (activePlan.weeklyOffDays.includes(dayCursor.getDay())) {
      const dStart = new Date(dayCursor);
      const dEnd = new Date(dayCursor);
      dEnd.setHours(23, 59, 59, 999);
      const sPct = getPct(dStart.getTime());
      const ePct = getPct(dEnd.getTime());
      if (ePct > sPct) {
        greenZones.push({ startPct: sPct, widthPct: Math.max(ePct - sPct, 1.5) });
      }
    }
    dayCursor.setDate(dayCursor.getDate() + 1);
    guard++;
  }

  return greenZones;
}

function normalizeTextBasic(value: string): string {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ');
}

export function timeToMinutes(hhmm: string): number | null {
  const m = String(hhmm || '').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (!Number.isInteger(h) || !Number.isInteger(min) || h < 0 || h > 23 || min < 0 || min > 59) {
    return null;
  }
  return h * 60 + min;
}

export function doLecturesOverlap(
  a: Pick<PlannerLecture, 'day' | 'startTime' | 'endTime'>,
  b: Pick<PlannerLecture, 'day' | 'startTime' | 'endTime'>
): boolean {
  if (normalizeTextBasic(a.day) !== normalizeTextBasic(b.day)) return false;
  const aStart = timeToMinutes(a.startTime);
  const aEnd = timeToMinutes(a.endTime);
  const bStart = timeToMinutes(b.startTime);
  const bEnd = timeToMinutes(b.endTime);
  if (aStart === null || aEnd === null || bStart === null || bEnd === null) return false;
  if (aEnd <= aStart || bEnd <= bStart) return false;
  return aStart < bEnd && bStart < aEnd;
}

const ARABIC_INDIC_DIGIT_MAP: Record<string, string> = {
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
};

function normalizeDigitsAndArabicChars(input: string): string {
  return String(input || '')
    .replace(/[٠-٩]/g, (d) => ARABIC_INDIC_DIGIT_MAP[d] ?? d)
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .toLowerCase();
}

const EXPLICIT_GROUP_PREFIX_RE =
  /^(?:المجموعه|مجموعه|الشعبه|شعبه|الفئه|فئه|الفوج|فوج|قروب|مجموعة|شعبة|group|grp|section|sec|g|م)\s*[:\-]?\s*/i;

const EMBEDDED_GROUP_PATTERNS: RegExp[] = [
  /(?:المجموعه|مجموعه|الشعبه|شعبه|الفئه|فئه|الفوج|فوج|قروب)\s*[:\-]?\s*([0-9]+|[ا-يa-z]{1,3})(?=$|[\s)\]}،,/-])/,
  /(?:group|grp|sec(?:tion)?)\s*[:\-]?\s*([0-9]+|[a-z]{1,3})(?=$|[\s)\]}،,/-])/,
  /(?:^|[\s([{،,/])g\s*([0-9]{1,2}|[a-z])(?=$|[\s)\]}،,/-])/,
  /(?:^|[\s([{،,/])م\s*([0-9]{1,2})(?=$|[\s)\]}،,/-])/,
];

/**
 * Extracts a normalized student group/section key from a lecture.
 * Checks explicit `lec.group` first, then falls back to explicit group/section markers
 * embedded in `subjectName` or `room` (never matching plain room numbers like "قاعة 101").
 */
export function extractLectureGroupKey(
  lec: Pick<PlannerLecture, 'group' | 'subjectName' | 'room'>
): string | null {
  const rawGroup = typeof lec.group === 'string' ? lec.group.trim() : '';
  if (rawGroup) {
    const norm = normalizeDigitsAndArabicChars(rawGroup).replace(/\s+/g, ' ').trim();
    const stripped = norm.replace(EXPLICIT_GROUP_PREFIX_RE, '').replace(/[^\p{L}\p{N}]+/gu, '');
    if (stripped) return stripped;
    const fallback = norm.replace(/[^\p{L}\p{N}]+/gu, '');
    if (fallback) return fallback;
  }

  for (const field of [lec.subjectName, lec.room]) {
    if (typeof field !== 'string' || !field.trim()) continue;
    const norm = normalizeDigitsAndArabicChars(field);
    for (const pattern of EMBEDDED_GROUP_PATTERNS) {
      const m = norm.match(pattern);
      if (m && m[1]) {
        const key = m[1].replace(/[^\p{L}\p{N}]+/gu, '');
        if (key) return key;
      }
    }
  }

  return null;
}

/**
 * Returns true only when BOTH lectures explicitly belong to different student groups/sections.
 * Ungrouped lectures remain conservative and still conflict with overlapping lectures.
 */
export function areLecturesDifferentGroups(
  a: Pick<PlannerLecture, 'group' | 'subjectName' | 'room'>,
  b: Pick<PlannerLecture, 'group' | 'subjectName' | 'room'>
): boolean {
  const keyA = extractLectureGroupKey(a);
  const keyB = extractLectureGroupKey(b);
  return Boolean(keyA && keyB && keyA !== keyB);
}

const INSTRUCTOR_TITLE_PREFIX_RE =
  /^(?:ا\.?\s*د\.?|د\.?|م\.?|ا\.?|معيد|المعيد|دكتور|الدكتور|مهندس|المهندس|استاذ|الاستاذ|dr\.?|eng\.?|prof\.?|ta\.?)\s+/i;

/**
 * Merges doctor and TA names separated by " / ", deduplicating entries that refer
 * to the same person (e.g. "أحمد علي" vs "د. أحمد علي", keeping the titled form).
 */
export function mergeInstructorNames(
  existing?: string | null,
  incoming?: string | null
): string | undefined {
  const parts: string[] = [];
  for (const raw of [existing, incoming]) {
    if (typeof raw !== 'string' || !raw.trim()) continue;
    for (const piece of raw.split(/\s*(?:\/|،|,|;|\|)\s*/)) {
      const cleaned = piece.trim();
      if (cleaned) parts.push(cleaned);
    }
  }
  if (parts.length === 0) return undefined;

  const deduped: Array<{ key: string; value: string; hasTitle: boolean }> = [];
  for (const value of parts) {
    const norm = normalizeDigitsAndArabicChars(value).replace(/[.]+/g, '.').replace(/\s+/g, ' ').trim();
    const withoutTitle = norm.replace(INSTRUCTOR_TITLE_PREFIX_RE, '').trim();
    const hasTitle = withoutTitle.length < norm.length;
    const key = (withoutTitle || norm).replace(/[^\p{L}\p{N}]+/gu, '');
    if (!key) continue;

    const existingIdx = deduped.findIndex((item) => item.key === key);
    if (existingIdx < 0) {
      deduped.push({ key, value, hasTitle });
    } else {
      const prev = deduped[existingIdx];
      if ((hasTitle && !prev.hasTitle) || (hasTitle === prev.hasTitle && value.length > prev.value.length)) {
        deduped[existingIdx] = { key, value, hasTitle };
      }
    }
  }

  return deduped.length > 0 ? deduped.map((d) => d.value).join(' / ') : undefined;
}

export function isDuplicateLecture(
  existing: PlannerLecture[],
  candidate: Pick<PlannerLecture, 'subjectName' | 'day' | 'startTime' | 'endTime' | 'group' | 'room'>,
  excludeId?: string
): boolean {
  const cSub = normalizeTextBasic(candidate.subjectName);
  const cDay = normalizeTextBasic(candidate.day);
  const cStart = String(candidate.startTime || '').trim();
  const cEnd = String(candidate.endTime || '').trim();
  return existing.some(
    (lec) =>
      (!excludeId || lec.id !== excludeId) &&
      normalizeTextBasic(lec.subjectName) === cSub &&
      normalizeTextBasic(lec.day) === cDay &&
      String(lec.startTime || '').trim() === cStart &&
      String(lec.endTime || '').trim() === cEnd &&
      !areLecturesDifferentGroups(lec, candidate)
  );
}

export function findLectureConflicts(
  existing: PlannerLecture[],
  candidate: Pick<PlannerLecture, 'subjectName' | 'day' | 'startTime' | 'endTime' | 'group' | 'room'>,
  excludeId?: string
): PlannerLecture[] {
  return existing.filter(
    (lec) =>
      (!excludeId || lec.id !== excludeId) &&
      doLecturesOverlap(lec, candidate) &&
      !areLecturesDifferentGroups(lec, candidate)
  );
}

export interface PlanProgressSummary {
  completed: number;
  total: number;
  percent: number;
  completedTasks: number;
  totalTasks: number;
  completedAssignments: number;
  totalAssignments: number;
  reviewedTodayOrDone: number;
  totalReviews: number;
}

/**
 * Phase 4.1: Computes completion percentage for the active study plan
 * combining tasks, planner assignments, and flashcard reviews.
 */
export function computeActivePlanProgress(params: {
  tasks: Array<{ completed: boolean; deletedAt?: string | null }>;
  events?: PlannerEvent[];
  flashcards?: Array<{ due: string; lastReviewedAt?: string | null; deletedAt?: string | null }>;
  todayIso: string;
}): PlanProgressSummary {
  const activeTasks = params.tasks.filter((t) => !t.deletedAt);
  const completedTasks = activeTasks.filter((t) => t.completed).length;
  const totalTasks = activeTasks.length;

  const assignments = (params.events ?? []).filter((e) => e.type === 'assignment');
  const completedAssignments = assignments.filter((e) => e.completed).length;
  const totalAssignments = assignments.length;

  const activeCards = (params.flashcards ?? []).filter((c) => !c.deletedAt);
  const reviewedTodayOrDone = activeCards.filter((c) => {
    const dueDay = String(c.due || '').slice(0, 10);
    const revDay = String(c.lastReviewedAt || '').slice(0, 10);
    return revDay === params.todayIso || (dueDay && dueDay > params.todayIso);
  }).length;
  const totalReviews = activeCards.length;

  const completed = completedTasks + completedAssignments + reviewedTodayOrDone;
  const total = totalTasks + totalAssignments + totalReviews;
  const percent = total > 0 ? Math.min(100, Math.round((completed / total) * 100)) : 0;

  return {
    completed,
    total,
    percent,
    completedTasks,
    totalTasks,
    completedAssignments,
    totalAssignments,
    reviewedTodayOrDone,
    totalReviews,
  };
}

function formatLocalIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function isDateBlockedByEvents(dateIso: string, events: PlannerEvent[]): boolean {
  for (const ev of events) {
    if (ev.type === 'exam' || ev.type === 'occasion' || ev.bgStyle === 'holiday') {
      const start = String(ev.startDate || '').slice(0, 10);
      const end = String(ev.endDate || ev.startDate || '').slice(0, 10);
      if (start && dateIso >= start && dateIso <= end) {
        return true;
      }
    }
  }
  return false;
}

export interface RebalanceTaskInput {
  id: string;
  dueDate: string;
  completed: boolean;
  deletedAt?: string | null;
}

export interface RebalanceChange {
  taskId: string;
  oldDueDate: string;
  newDueDate: string;
}

/**
 * Phase 4.2: Pure overdue task redistributor.
 * Moves overdue incomplete tasks onto upcoming valid study days while strictly
 * respecting weekly off days, holiday/occasion events, and exam dates.
 */
export function rebalanceOverdueTasks<T extends RebalanceTaskInput>(params: {
  tasks: T[];
  activePlan: PlannerPlan | null | undefined;
  events: PlannerEvent[];
  todayIso: string;
  maxTasksPerDay?: number;
  lookaheadDays?: number;
}): {
  overdueCount: number;
  changes: RebalanceChange[];
  updatedTasks: T[];
} {
  const {
    tasks,
    activePlan,
    events,
    todayIso,
    maxTasksPerDay = 3,
    lookaheadDays = 21,
  } = params;

  const overdue = tasks.filter(
    (t) =>
      !t.deletedAt &&
      !t.completed &&
      typeof t.dueDate === 'string' &&
      t.dueDate.slice(0, 10) < todayIso
  );

  if (overdue.length === 0) {
    return { overdueCount: 0, changes: [], updatedTasks: tasks };
  }

  const offDays = new Set<number>(
    Array.isArray(activePlan?.weeklyOffDays) ? activePlan!.weeklyOffDays : []
  );

  // Track current scheduled load per upcoming day
  const loadByDate = new Map<string, number>();
  for (const t of tasks) {
    if (t.deletedAt || t.completed) continue;
    const d = String(t.dueDate || '').slice(0, 10);
    if (d >= todayIso) {
      loadByDate.set(d, (loadByDate.get(d) ?? 0) + 1);
    }
  }

  const startCursor = parseIsoDateLocal(todayIso);
  const candidateDays: string[] = [];
  for (let offset = 0; offset < lookaheadDays; offset += 1) {
    const d = new Date(startCursor);
    d.setDate(startCursor.getDate() + offset);
    const iso = formatLocalIsoDate(d);
    if (offDays.has(d.getDay())) continue;
    if (isDateBlockedByEvents(iso, events)) continue;
    candidateDays.push(iso);
  }

  // Safety fallback if every day in lookahead was blocked
  if (candidateDays.length === 0) {
    candidateDays.push(todayIso);
  }

  const changes: RebalanceChange[] = [];
  const reassignMap = new Map<string, string>();
  const sortedOverdue = [...overdue].sort((a, b) => a.dueDate.localeCompare(b.dueDate));

  for (const task of sortedOverdue) {
    // Pick earliest valid day under maxTasksPerDay, or least-loaded valid day
    let chosen = candidateDays.find((d) => (loadByDate.get(d) ?? 0) < maxTasksPerDay);
    if (!chosen) {
      chosen = candidateDays.reduce((best, cur) =>
        (loadByDate.get(cur) ?? 0) < (loadByDate.get(best) ?? 0) ? cur : best
      );
    }
    loadByDate.set(chosen, (loadByDate.get(chosen) ?? 0) + 1);
    reassignMap.set(task.id, chosen);
    changes.push({
      taskId: task.id,
      oldDueDate: task.dueDate.slice(0, 10),
      newDueDate: chosen,
    });
  }

  const updatedTasks = tasks.map((t) => {
    const nextDue = reassignMap.get(t.id);
    return nextDue ? { ...t, dueDate: nextDue } : t;
  });

  return {
    overdueCount: overdue.length,
    changes,
    updatedTasks,
  };
}

export interface WeeklyStudyReport {
  windowStartIso: string;
  windowEndIso: string;
  studyHours: number;
  studyMinutes: number;
  completedTasksCount: number;
  reviewedCardsCount: number;
  weakestSubjects: Array<{ subjectId: string; name: string; avgEase: number; lapses: number }>;
}

/**
 * Phase 4.3: Computes a concise 7-day study report locally from IndexedDB records.
 */
export function computeWeeklyStudyReport(params: {
  sessions: Array<{ startedAt?: string; endedAt?: string; durationMinutes: number; deletedAt?: string | null }>;
  tasks: Array<{ completed: boolean; completedAt?: string | null; dueDate: string; deletedAt?: string | null }>;
  flashcards: Array<{ subjectId?: string | null; lastReviewedAt?: string | null; ease: number; reviewLapses?: number; deletedAt?: string | null }>;
  subjects: Array<{ id: string; name: string }>;
  todayIso: string;
}): WeeklyStudyReport {
  const endDate = parseIsoDateLocal(params.todayIso);
  const startDate = new Date(endDate);
  startDate.setDate(endDate.getDate() - 6);
  const windowStartIso = formatLocalIsoDate(startDate);
  const windowEndIso = params.todayIso;

  const studyMinutes = params.sessions
    .filter((s) => !s.deletedAt)
    .filter((s) => {
      const day = String(s.startedAt || s.endedAt || '').slice(0, 10);
      return day >= windowStartIso && day <= windowEndIso;
    })
    .reduce((sum, s) => sum + Math.max(0, Number(s.durationMinutes) || 0), 0);

  const completedTasksCount = params.tasks
    .filter((t) => !t.deletedAt && t.completed)
    .filter((t) => {
      const day = String(t.completedAt || t.dueDate || '').slice(0, 10);
      return day >= windowStartIso && day <= windowEndIso;
    }).length;

  const reviewedCardsCount = params.flashcards
    .filter((c) => !c.deletedAt && c.lastReviewedAt)
    .filter((c) => {
      const day = String(c.lastReviewedAt || '').slice(0, 10);
      return day >= windowStartIso && day <= windowEndIso;
    }).length;

  const subjectMap = new Map(params.subjects.map((s) => [s.id, s.name]));
  const agg = new Map<string, { totalEase: number; count: number; lapses: number }>();
  for (const c of params.flashcards) {
    if (c.deletedAt || !c.subjectId) continue;
    const entry = agg.get(c.subjectId) ?? { totalEase: 0, count: 0, lapses: 0 };
    entry.totalEase += c.ease || 2.5;
    entry.count += 1;
    entry.lapses += c.reviewLapses ?? 0;
    agg.set(c.subjectId, entry);
  }

  const weakestSubjects = Array.from(agg.entries())
    .map(([subjectId, v]) => ({
      subjectId,
      name: subjectMap.get(subjectId) ?? 'مادة',
      avgEase: Math.round((v.totalEase / Math.max(1, v.count)) * 100) / 100,
      lapses: v.lapses,
    }))
    .filter((x) => x.lapses > 0 || x.avgEase < 2.4)
    .sort((a, b) => b.lapses - a.lapses || a.avgEase - b.avgEase)
    .slice(0, 3);

  return {
    windowStartIso,
    windowEndIso,
    studyHours: Math.round((studyMinutes / 60) * 10) / 10,
    studyMinutes: Math.round(studyMinutes),
    completedTasksCount,
    reviewedCardsCount,
    weakestSubjects,
  };
}

export interface ExamRevisionDocInput {
  id: string;
  name: string;
  pageCount: number;
}

export interface ExamRevisionPlanInput {
  examTitle: string;
  subjectName: string;
  examDate: string; // YYYY-MM-DD
  todayIso: string; // YYYY-MM-DD
  difficulty?: 'easy' | 'medium' | 'hard';
  dailyStudyMinutes?: number;
  weeklyOffDays?: number[];
  events?: PlannerEvent[];
  lectures?: PlannerLecture[];
  documents?: ExamRevisionDocInput[];
  language?: 'ar' | 'en';
}

export interface ExamRevisionDayItem {
  dateIso: string;
  phase: 'study' | 'quick_review';
  title: string;
  estimatedMinutes: number;
  documentId?: string;
  documentName?: string;
  pageStart?: number;
  pageEnd?: number;
  notes?: string;
}

export interface ExamRevisionPlanResult {
  ok: boolean;
  subjectName: string;
  examDate: string;
  totalAvailableDays: number;
  studyDaysCount: number;
  reviewDaysCount: number;
  totalPages: number;
  requiredMinutes: number;
  availableMinutes: number;
  recommendedDailyMinutes: number;
  insufficientDays: boolean;
  warning?: string;
  days: ExamRevisionDayItem[];
}

const DAY_NAMES_AR_LOOKUP = [
  'الأحد',
  'الاثنين',
  'الثلاثاء',
  'الأربعاء',
  'الخميس',
  'الجمعة',
  'السبت',
];

/**
 * Pure local exam revision planner (no AI required).
 * Distributes subject PDF pages & review sessions across valid study days up to examDate - 1,
 * skipping weekly off days and holiday/occasion/exam dates, and reserving the last 2 valid days
 * for quick review whenever enough days exist.
 */
export function buildExamRevisionPlan(input: ExamRevisionPlanInput): ExamRevisionPlanResult {
  const isAr = (input.language ?? 'ar') === 'ar';
  const subjectName = input.subjectName.trim() || input.examTitle.trim() || (isAr ? 'المادة' : 'Subject');
  const difficulty = input.difficulty ?? 'medium';
  const diffFactor = difficulty === 'hard' ? 1.3 : difficulty === 'easy' ? 0.85 : 1.0;
  const dailyBaseMinutes = Math.max(30, Math.min(480, Math.round(input.dailyStudyMinutes ?? 90)));
  const offDays = new Set<number>(Array.isArray(input.weeklyOffDays) ? input.weeklyOffDays : []);
  const events = input.events ?? [];
  const lectures = input.lectures ?? [];
  const docs = (input.documents ?? []).filter((d) => d && d.pageCount > 0);
  const totalPages = docs.reduce((sum, d) => sum + Math.max(0, Math.round(d.pageCount)), 0);

  if (!ISO_DATE_RE.test(input.examDate) || !ISO_DATE_RE.test(input.todayIso) || input.examDate <= input.todayIso) {
    return {
      ok: false,
      subjectName,
      examDate: input.examDate,
      totalAvailableDays: 0,
      studyDaysCount: 0,
      reviewDaysCount: 0,
      totalPages,
      requiredMinutes: 0,
      availableMinutes: 0,
      recommendedDailyMinutes: dailyBaseMinutes,
      insufficientDays: true,
      warning: isAr
        ? 'تاريخ الاختبار غير صالح أو فات موعده. اختر تاريخاً قادماً لبناء خطة المراجعة.'
        : 'Exam date is invalid or has passed. Choose an upcoming date.',
      days: [],
    };
  }

  // Collect valid study days from todayIso up to examDate - 1
  const validDays: Array<{ iso: string; capacityMinutes: number; existingLoad: number }> = [];
  const cursor = parseIsoDateLocal(input.todayIso);
  const examDt = parseIsoDateLocal(input.examDate);
  let safety = 0;

  while (cursor < examDt && safety < 180) {
    const iso = formatLocalIsoDate(cursor);
    const dow = cursor.getDay();
    safety += 1;

    const blockedByHoliday = events.some((ev) => {
      if (ev.type === 'occasion' || ev.bgStyle === 'holiday' || ev.type === 'exam') {
        const start = String(ev.startDate || '').slice(0, 10);
        const end = String(ev.endDate || ev.startDate || '').slice(0, 10);
        return Boolean(start && iso >= start && iso <= end);
      }
      return false;
    });

    if (!offDays.has(dow) && !blockedByHoliday) {
      const dayNameNorm = normalizeTextBasic(DAY_NAMES_AR_LOOKUP[dow] ?? '');
      const hasLectureThatDay = lectures.some(
        (l) => normalizeTextBasic(l.day) === dayNameNorm
      );
      const existingLoadMinutes = events
        .filter((ev) => (ev.type === 'assignment' || ev.type === 'activity') && !ev.completed && ev.startDate === iso)
        .reduce((sum, ev) => sum + Math.max(0, ev.estimatedMinutes ?? 30), 0);

      // Leave gentle breathing room on lecture days and days with existing tasks
      const lecturePenalty = hasLectureThatDay ? 15 : 0;
      const capacity = Math.max(30, dailyBaseMinutes - lecturePenalty - Math.min(existingLoadMinutes, Math.floor(dailyBaseMinutes * 0.4)));
      validDays.push({ iso, capacityMinutes: capacity, existingLoad: existingLoadMinutes });
    }
    cursor.setDate(cursor.getDate() + 1);
  }

  const totalAvailableDays = validDays.length;
  if (totalAvailableDays === 0) {
    return {
      ok: false,
      subjectName,
      examDate: input.examDate,
      totalAvailableDays: 0,
      studyDaysCount: 0,
      reviewDaysCount: 0,
      totalPages,
      requiredMinutes: 0,
      availableMinutes: 0,
      recommendedDailyMinutes: dailyBaseMinutes,
      insufficientDays: true,
      warning: isAr
        ? 'لا توجد أيام متاحة قبل الاختبار (كل الأيام إجازات أو اختبارات أخرى). يمكنك تقليل الإجازات أو المراجعة مباشرة اليوم.'
        : 'No valid study days remain before the exam due to holidays or other exams.',
      days: [],
    };
  }

  // Reserve last 2 valid days for quick review when at least 3 days exist
  const reviewDaysCount = totalAvailableDays >= 3 ? 2 : totalAvailableDays === 2 ? 1 : 0;
  const studyDaysCount = totalAvailableDays - reviewDaysCount;
  const studyDays = validDays.slice(0, studyDaysCount);
  const reviewDays = validDays.slice(studyDaysCount);

  const studyAvailableMinutes = studyDays.reduce((sum, d) => sum + d.capacityMinutes, 0);
  const totalAvailableMinutes = validDays.reduce((sum, d) => sum + d.capacityMinutes, 0);

  // Estimate required study minutes: ~4 min/page * difficultyFactor (or 240 min baseline if no linked PDFs)
  const minutesPerPage = 4 * diffFactor;
  const requiredStudyMinutes =
    totalPages > 0 ? Math.round(totalPages * minutesPerPage) : Math.round(240 * diffFactor);
  const requiredReviewMinutes = Math.round((reviewDaysCount || 1) * 60 * diffFactor);
  const requiredTotalMinutes = requiredStudyMinutes + requiredReviewMinutes;

  const recommendedDailyMinutes = Math.max(
    dailyBaseMinutes,
    Math.ceil(requiredTotalMinutes / Math.max(1, totalAvailableDays) / 15) * 15
  );

  const days: ExamRevisionDayItem[] = [];
  let insufficientDays = false;
  let warning: string | undefined;

  if (totalAvailableDays < 3) {
    insufficientDays = true;
    warning = isAr
      ? `الوقت ضيق جداً (${totalAvailableDays} ${totalAvailableDays === 1 ? 'يوم متاح' : 'يومان متاحان'} فقط قبل الاختبار). ركّز على الملخصات والأسئلة المتكررة بدلاً من محاولة حشر كامل المنهج في يوم واحد.`
      : `Time is very tight (${totalAvailableDays} available day(s)). Focus on summaries and past questions rather than cramming everything.`;
  } else if (requiredStudyMinutes > studyAvailableMinutes * 1.15) {
    insufficientDays = true;
    warning = isAr
      ? `الأيام المتاحة (${studyDaysCount} للدراسة + ${reviewDaysCount} للمراجعة السريعة) غير كافية تماماً لتغطية ${totalPages > 0 ? `${totalPages} صفحة` : 'كامل المادة'} بمعدل ${dailyBaseMinutes} دقيقة يومياً. يُنصح برفع الوقت اليومي إلى ~${recommendedDailyMinutes} دقيقة أو التركيز على الفصول الأهم.`
      : `Available days (${studyDaysCount} study + ${reviewDaysCount} review) are tight for ${totalPages > 0 ? `${totalPages} pages` : 'full syllabus'} at ${dailyBaseMinutes} min/day. Aim for ~${recommendedDailyMinutes} min/day or prioritize key chapters.`;
  }

  // Distribute linked PDF pages across studyDays
  if (totalPages > 0 && studyDays.length > 0) {
    // Flatten document page ranges into proportional segments
    const flattened: Array<{ doc: ExamRevisionDocInput; page: number }> = [];
    for (const doc of docs) {
      for (let p = 1; p <= doc.pageCount; p += 1) {
        flattened.push({ doc, page: p });
      }
    }

    // Weight distribution by each study day's capacity
    let cursorIdx = 0;
    const totalCap = Math.max(1, studyAvailableMinutes);
    for (let i = 0; i < studyDays.length && cursorIdx < flattened.length; i += 1) {
      const day = studyDays[i];
      const isLastStudyDay = i === studyDays.length - 1;
      const share = isLastStudyDay
        ? flattened.length - cursorIdx
        : Math.max(1, Math.round((day.capacityMinutes / totalCap) * flattened.length));
      const sliceEnd = Math.min(flattened.length, cursorIdx + share);
      const first = flattened[cursorIdx];
      const last = flattened[sliceEnd - 1];
      const pagesCount = sliceEnd - cursorIdx;
      const rawEst = Math.round(pagesCount * minutesPerPage);
      const estimatedMinutes = Math.min(day.capacityMinutes + 15, Math.max(25, rawEst));

      // Group summary if spanning one doc vs multiple docs
      const singleDoc = first.doc.id === last.doc.id;
      const docLabel = first.doc.name.replace(/_/g, ' ');
      const title = singleDoc
        ? isAr
          ? `مذاكرة ${subjectName}: ص ${first.page}–${last.page}`
          : `Study ${subjectName}: p.${first.page}–${last.page}`
        : isAr
          ? `مذاكرة ${subjectName}: ${pagesCount} صفحة (${docLabel}...)`
          : `Study ${subjectName}: ${pagesCount} pages`;

      days.push({
        dateIso: day.iso,
        phase: 'study',
        title,
        estimatedMinutes,
        documentId: first.doc.id,
        documentName: docLabel,
        pageStart: first.page,
        pageEnd: singleDoc ? last.page : undefined,
        notes: isAr
          ? `الهدف: ${pagesCount} صفحة · ${singleDoc ? docLabel : 'عدة ملفات'}`
          : `Goal: ${pagesCount} pages`,
      });
      cursorIdx = sliceEnd;
    }
  } else if (studyDays.length > 0) {
    // No linked PDF documents: distribute structured study/practice units
    const labelsAr = [
      'فهم المفاهيم والملخصات الأساسية',
      'حل مسائل وتطبيقات عملية',
      'مراجعة النقاط الصعبة والبطاقات',
      'حل نماذج اختبارات سابقة',
    ];
    const labelsEn = [
      'Core concepts & summaries',
      'Practice problems & exercises',
      'Weak points & flashcards',
      'Past exam papers & drills',
    ];
    studyDays.forEach((day, idx) => {
      const label = isAr ? labelsAr[idx % labelsAr.length] : labelsEn[idx % labelsEn.length];
      days.push({
        dateIso: day.iso,
        phase: 'study',
        title: isAr ? `${subjectName}: ${label}` : `${subjectName}: ${label}`,
        estimatedMinutes: Math.max(30, day.capacityMinutes),
        notes: isAr
          ? 'لا توجد ملفات PDF مرتبطة بهذه المادة — تم توزيع جلسات مراجعة مرنة.'
          : 'No linked PDFs — structured review session.',
      });
    });
  } else if (totalAvailableDays === 1) {
    const onlyDay = validDays[0];
    days.push({
      dateIso: onlyDay.iso,
      phase: 'quick_review',
      title: isAr ? `مراجعة مركّزة أخيرة: ${subjectName}` : `Final focused review: ${subjectName}`,
      estimatedMinutes: onlyDay.capacityMinutes,
      notes: isAr
        ? 'ركّز على القوانين، التعاريف، وأهم الأخطاء السابقة.'
        : 'Focus on formulas, definitions, and past mistakes.',
    });
  }

  // Add reserved final quick-review days
  reviewDays.forEach((day, idx) => {
    const isFinalEve = idx === reviewDays.length - 1;
    days.push({
      dateIso: day.iso,
      phase: 'quick_review',
      title: isFinalEve
        ? isAr
          ? `مراجعة سريعة ليلة الاختبار: ${subjectName}`
          : `Final quick review: ${subjectName}`
        : isAr
          ? `مراجعة سريعة واختبار تجريبي: ${subjectName}`
          : `Quick review & mock test: ${subjectName}`,
      estimatedMinutes: Math.min(day.capacityMinutes, 90),
      notes: isFinalEve
        ? isAr
          ? 'تثبيت القوانين والملخصات دون محتوى جديد.'
          : 'Consolidate summaries without new material.'
        : isAr
          ? 'اختبر نفسك في المواضيع الأضعف وأعد البطاقات.'
          : 'Quiz weak topics and review flashcards.',
    });
  });

  return {
    ok: true,
    subjectName,
    examDate: input.examDate,
    totalAvailableDays,
    studyDaysCount,
    reviewDaysCount,
    totalPages,
    requiredMinutes: requiredTotalMinutes,
    availableMinutes: totalAvailableMinutes,
    recommendedDailyMinutes,
    insufficientDays,
    warning,
    days,
  };
}

// =============================================================================
// Phase 1: Tasks Board Pure Logic (No AI, 100% Local & Testable)
// =============================================================================

export interface SubjectColorStyle {
  id: string;
  hex: string;
  softBg: string;
  text: string;
  border: string;
  gridBlock: string;
}

const SUBJECT_COLOR_PALETTE: SubjectColorStyle[] = [
  {
    id: 'sky',
    hex: '#0284c7',
    softBg: 'bg-sky-50 dark:bg-sky-950/50',
    text: 'text-sky-800 dark:text-sky-200',
    border: 'border-sky-200 dark:border-sky-800/70',
    gridBlock: 'bg-sky-100/95 dark:bg-sky-900/70 border-sky-300 dark:border-sky-700 text-sky-950 dark:text-sky-50',
  },
  {
    id: 'emerald',
    hex: '#059669',
    softBg: 'bg-emerald-50 dark:bg-emerald-950/50',
    text: 'text-emerald-800 dark:text-emerald-200',
    border: 'border-emerald-200 dark:border-emerald-800/70',
    gridBlock: 'bg-emerald-100/95 dark:bg-emerald-900/70 border-emerald-300 dark:border-emerald-700 text-emerald-950 dark:text-emerald-50',
  },
  {
    id: 'violet',
    hex: '#7c3aed',
    softBg: 'bg-violet-50 dark:bg-violet-950/50',
    text: 'text-violet-800 dark:text-violet-200',
    border: 'border-violet-200 dark:border-violet-800/70',
    gridBlock: 'bg-violet-100/95 dark:bg-violet-900/70 border-violet-300 dark:border-violet-700 text-violet-950 dark:text-violet-50',
  },
  {
    id: 'amber',
    hex: '#d97706',
    softBg: 'bg-amber-50 dark:bg-amber-950/50',
    text: 'text-amber-900 dark:text-amber-200',
    border: 'border-amber-200 dark:border-amber-800/70',
    gridBlock: 'bg-amber-100/95 dark:bg-amber-900/70 border-amber-300 dark:border-amber-700 text-amber-950 dark:text-amber-50',
  },
  {
    id: 'rose',
    hex: '#e11d48',
    softBg: 'bg-rose-50 dark:bg-rose-950/50',
    text: 'text-rose-800 dark:text-rose-200',
    border: 'border-rose-200 dark:border-rose-800/70',
    gridBlock: 'bg-rose-100/95 dark:bg-rose-900/70 border-rose-300 dark:border-rose-700 text-rose-950 dark:text-rose-50',
  },
  {
    id: 'teal',
    hex: '#0d9488',
    softBg: 'bg-teal-50 dark:bg-teal-950/50',
    text: 'text-teal-800 dark:text-teal-200',
    border: 'border-teal-200 dark:border-teal-800/70',
    gridBlock: 'bg-teal-100/95 dark:bg-teal-900/70 border-teal-300 dark:border-teal-700 text-teal-950 dark:text-teal-50',
  },
  {
    id: 'indigo',
    hex: '#4f46e5',
    softBg: 'bg-indigo-50 dark:bg-indigo-950/50',
    text: 'text-indigo-800 dark:text-indigo-200',
    border: 'border-indigo-200 dark:border-indigo-800/70',
    gridBlock: 'bg-indigo-100/95 dark:bg-indigo-900/70 border-indigo-300 dark:border-indigo-700 text-indigo-950 dark:text-indigo-50',
  },
  {
    id: 'cyan',
    hex: '#0891b2',
    softBg: 'bg-cyan-50 dark:bg-cyan-950/50',
    text: 'text-cyan-800 dark:text-cyan-200',
    border: 'border-cyan-200 dark:border-cyan-800/70',
    gridBlock: 'bg-cyan-100/95 dark:bg-cyan-900/70 border-cyan-300 dark:border-cyan-700 text-cyan-950 dark:text-cyan-50',
  },
];

/**
 * Returns a deterministic, high-contrast color style for any subject name.
 */
export function getSubjectColor(subjectName?: string | null): SubjectColorStyle {
  const key = normalizeArabic(subjectName || '');
  if (!key) return SUBJECT_COLOR_PALETTE[0];
  let hash = 0;
  for (let i = 0; i < key.length; i += 1) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  return SUBJECT_COLOR_PALETTE[hash % SUBJECT_COLOR_PALETTE.length];
}

export function addDaysLocalIso(baseIso: string, days: number): string {
  const dt = parseIsoDateLocal(baseIso);
  dt.setDate(dt.getDate() + days);
  return formatLocalIsoDate(dt);
}

export function getDaysDiffLocal(targetIso: string, baseIso: string): number {
  const a = parseIsoDateLocal(targetIso);
  a.setHours(0, 0, 0, 0);
  const b = parseIsoDateLocal(baseIso);
  b.setHours(0, 0, 0, 0);
  return Math.round((a.getTime() - b.getTime()) / 86_400_000);
}

/**
 * Returns a natural Arabic relative due label (e.g. "بعد يومين", "متأخرة 3 أيام").
 */
export function getRelativeDueLabel(dateIso: string, todayIso: string): string {
  if (!ISO_DATE_RE.test(String(dateIso || '').slice(0, 10))) return '';
  const diff = getDaysDiffLocal(dateIso.slice(0, 10), todayIso);
  if (diff === 0) return 'اليوم';
  if (diff === 1) return 'غداً';
  if (diff === 2) return 'بعد يومين';
  if (diff > 2 && diff <= 10) return `بعد ${diff} أيام`;
  if (diff > 10) return `بعد ${diff} يوماً`;
  const late = Math.abs(diff);
  if (late === 1) return 'متأخرة يوم';
  if (late === 2) return 'متأخرة يومين';
  if (late <= 10) return `متأخرة ${late} أيام`;
  return `متأخرة ${late} يوماً`;
}

/**
 * Computes checklist subtask completion progress.
 */
export function getSubtaskProgress(subtasks?: PlannerSubtask[] | null): {
  done: number;
  total: number;
  percent: number;
} {
  if (!Array.isArray(subtasks) || subtasks.length === 0) {
    return { done: 0, total: 0, percent: 0 };
  }
  const done = subtasks.filter((s) => Boolean(s.completed)).length;
  const total = subtasks.length;
  return {
    done,
    total,
    percent: Math.round((done / total) * 100),
  };
}

export interface ParsedQuickTask {
  ok: boolean;
  confidence: 'high' | 'medium' | 'low';
  title: string;
  type: PlannerEvent['type'];
  subjectName?: string;
  startDate: string;
  time?: string;
  priority: 'low' | 'medium' | 'high';
  estimatedMinutes: number;
  matchedDateToken?: string;
  matchedTimeToken?: string;
}

const ARABIC_MONTHS: Array<{ pattern: RegExp; month: number }> = [
  { pattern: /(?:يناير|كانون الثاني|jan(?:uary)?)/i, month: 1 },
  { pattern: /(?:فبراير|شباط|feb(?:ruary)?)/i, month: 2 },
  { pattern: /(?:مارس|اذار|mar(?:ch)?)/i, month: 3 },
  { pattern: /(?:ابريل|نيسان|apr(?:il)?)/i, month: 4 },
  { pattern: /(?:مايو|ايار|may)/i, month: 5 },
  { pattern: /(?:يونيو|حزيران|jun(?:e)?)/i, month: 6 },
  { pattern: /(?:يوليو|تموز|jul(?:y)?)/i, month: 7 },
  { pattern: /(?:اغسطس|اب|aug(?:ust)?)/i, month: 8 },
  { pattern: /(?:سبتمبر|ايلول|sep(?:tember)?)/i, month: 9 },
  { pattern: /(?:اكتوبر|تشرين الاول|oct(?:ober)?)/i, month: 10 },
  { pattern: /(?:نوفمبر|تشرين الثاني|nov(?:ember)?)/i, month: 11 },
  { pattern: /(?:ديسمبر|كانون الاول|dec(?:ember)?)/i, month: 12 },
];

const WEEKDAY_PATTERNS: Array<{ re: RegExp; dayIndex: number }> = [
  { re: /(?:^|\s)(?:يوم\s+)?(?:الاحد|احد|sunday|sun)(?=$|[\s،,.:؛!?])/i, dayIndex: 0 },
  { re: /(?:^|\s)(?:يوم\s+)?(?:الاثنين|اثنين|التنين|monday|mon)(?=$|[\s،,.:؛!?])/i, dayIndex: 1 },
  { re: /(?:^|\s)(?:يوم\s+)?(?:الثلاثاء|ثلاثاء|التلات|تلات|tuesday|tue)(?=$|[\s،,.:؛!?])/i, dayIndex: 2 },
  { re: /(?:^|\s)(?:يوم\s+)?(?:الاربعاء|اربعاء|الاربع|wednesday|wed)(?=$|[\s،,.:؛!?])/i, dayIndex: 3 },
  { re: /(?:^|\s)(?:يوم\s+)?(?:الخميس|خميس|thursday|thu)(?=$|[\s،,.:؛!?])/i, dayIndex: 4 },
  { re: /(?:^|\s)(?:يوم\s+)?(?:الجمعه|جمعه|friday|fri)(?=$|[\s،,.:؛!?])/i, dayIndex: 5 },
  { re: /(?:^|\s)(?:يوم\s+)?(?:السبت|سبت|saturday|sat)(?=$|[\s،,.:؛!?])/i, dayIndex: 6 },
];

/**
 * Pure local Arabic/English single-line quick task parser (NO AI calls).
 * Handles examples like:
 * - "تقرير فيزياء الخميس 5م"
 * - "اختبار رياضيات 3 يناير"
 * - "مراجعة كيمياء بكرة ٩:٣٠ص"
 * - "واجب برمجة الأسبوع الجاي"
 */
export function parseQuickTaskInput(
  rawInput: string,
  options: { todayIso: string; knownSubjects?: string[] }
): ParsedQuickTask {
  const original = String(rawInput || '').trim();
  const baseDate = ISO_DATE_RE.test(options.todayIso) ? options.todayIso : '2026-01-01';
  if (!original) {
    return {
      ok: false,
      confidence: 'low',
      title: '',
      type: 'assignment',
      startDate: baseDate,
      priority: 'medium',
      estimatedMinutes: 45,
    };
  }

  let working = normalizeArabic(original);
  let matchedDate = false;
  let matchedTime = false;
  let startDate = baseDate;
  let time: string | undefined;
  let matchedDateToken: string | undefined;
  let matchedTimeToken: string | undefined;

  // 1. Detect type
  let type: PlannerEvent['type'] = 'assignment';
  if (/(?:اختبار|امتحان|كويز|فاينل|ميدتيرم|ميد|exam|quiz|test|midterm|final)/i.test(working)) {
    type = 'exam';
  } else if (/(?:مناسبه|اجازه|عيد|عطله|holiday|occasion)/i.test(working)) {
    type = 'occasion';
  } else if (/(?:مراجعه|مذاكره|نشاط|جلسه|study|review)/i.test(working)) {
    type = 'activity';
  }

  // 2. Detect priority
  let priority: 'low' | 'medium' | 'high' = 'medium';
  if (/(?:عاجل|مهم جداً|مهم جدا|اولويه عاليه|ضروري|urgent|high)/i.test(working)) {
    priority = 'high';
    working = working.replace(/(?:عاجل|مهم جداً|مهم جدا|اولويه عاليه|ضروري|urgent|high)/gi, ' ');
  } else if (/(?:اولويه منخفضه|بسيط|غير مستعجل|low)/i.test(working)) {
    priority = 'low';
    working = working.replace(/(?:اولويه منخفضه|بسيط|غير مستعجل|low)/gi, ' ');
  }

  // 3. Parse explicit duration e.g. "ساعتين", "ساعة", "30 دقيقة", "45د"
  let estimatedMinutes = type === 'exam' ? 60 : 45;
  const durMinMatch = working.match(/(?:^|\s)(\d{1,3})\s*(?:دقيقه|دقائق|د|min|mins|minutes)(?=$|[\s،,.:؛!?])/i);
  if (durMinMatch) {
    const mins = Number(durMinMatch[1]);
    if (Number.isFinite(mins) && mins >= 5 && mins <= 480) {
      estimatedMinutes = mins;
      working = working.replace(durMinMatch[0], ' ');
    }
  } else if (/(?:^|\s)ساعتين(?=$|[\s،,.:؛!?])/i.test(working)) {
    estimatedMinutes = 120;
    working = working.replace(/(?:^|\s)ساعتين(?=$|[\s،,.:؛!?])/gi, ' ');
  } else if (/(?:^|\s)ساعه(?=$|[\s،,.:؛!?])/i.test(working)) {
    estimatedMinutes = 60;
    working = working.replace(/(?:^|\s)ساعه(?=$|[\s،,.:؛!?])/gi, ' ');
  }

  // 4. Parse explicit ISO date YYYY-MM-DD
  const isoMatch = working.match(/(?:^|\s)(\d{4}-\d{2}-\d{2})(?=$|[\s،,.:؛!?])/);
  if (isoMatch) {
    startDate = isoMatch[1];
    matchedDate = true;
    matchedDateToken = isoMatch[1];
    working = working.replace(isoMatch[0], ' ');
  }

  // 5. Parse explicit Arabic/English month date e.g. "3 يناير" or "15 مارس"
  if (!matchedDate) {
    for (const mObj of ARABIC_MONTHS) {
      const re = new RegExp(`(?:^|\\s)(\\d{1,2})\\s+${mObj.pattern.source}(?:\\s+(\\d{4}))?(?=$|[\\s،,.:؛!?])`, 'i');
      const m = working.match(re);
      if (m) {
        const dayNum = Number(m[1]);
        const todayDt = parseIsoDateLocal(baseDate);
        let year = m[2] ? Number(m[2]) : todayDt.getFullYear();
        if (dayNum >= 1 && dayNum <= 31) {
          const candidate = `${year}-${String(mObj.month).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
          if (!m[2] && candidate < baseDate) {
            year += 1;
          }
          startDate = `${year}-${String(mObj.month).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
          matchedDate = true;
          matchedDateToken = m[0];
          working = working.replace(m[0], ' ');
          break;
        }
      }
    }
  }

  // 6. Parse numeric D/M or M/D date e.g. "5/10"
  if (!matchedDate) {
    const slashMatch = working.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\b/);
    if (slashMatch) {
      const d = Number(slashMatch[1]);
      const mo = Number(slashMatch[2]);
      const todayDt = parseIsoDateLocal(baseDate);
      let yr = slashMatch[3] ? Number(slashMatch[3]) : todayDt.getFullYear();
      if (d >= 1 && d <= 31 && mo >= 1 && mo <= 12) {
        let candidate = `${yr}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        if (!slashMatch[3] && candidate < baseDate) {
          yr += 1;
          candidate = `${yr}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        }
        startDate = candidate;
        matchedDate = true;
        matchedDateToken = slashMatch[0];
        working = working.replace(slashMatch[0], ' ');
      }
    }
  }

  // 7. Relative Arabic dates: بعد بكرة, بكرة/غدا, اليوم, الأسبوع الجاي/القادم
  if (!matchedDate) {
    if (/(?:بعد\s*بكره|بعد\s*بكرة|بعد\s*غد)/.test(working)) {
      startDate = addDaysLocalIso(baseDate, 2);
      matchedDate = true;
      matchedDateToken = 'بعد بكرة';
      working = working.replace(/(?:بعد\s*بكره|بعد\s*بكرة|بعد\s*غد)/g, ' ');
    } else if (/(?:بكره|غدا|tomorrow)/.test(working)) {
      startDate = addDaysLocalIso(baseDate, 1);
      matchedDate = true;
      matchedDateToken = 'غداً';
      working = working.replace(/(?:بكره|غدا|tomorrow)/g, ' ');
    } else if (/(?:الاسبوع\s*الجاي|الاسبوع\s*القادم|next\s*week)/.test(working)) {
      startDate = addDaysLocalIso(baseDate, 7);
      matchedDate = true;
      matchedDateToken = 'الأسبوع القادم';
      working = working.replace(/(?:الاسبوع\s*الجاي|الاسبوع\s*القادم|next\s*week)/g, ' ');
    } else if (/(?:بعد\s+(\d{1,2})\s*(?:ايام|يوم))/.test(working)) {
      const m = working.match(/(?:بعد\s+(\d{1,2})\s*(?:ايام|يوم))/);
      if (m) {
        const n = Number(m[1]);
        if (Number.isFinite(n) && n >= 0 && n <= 365) {
          startDate = addDaysLocalIso(baseDate, n);
          matchedDate = true;
          matchedDateToken = m[0];
          working = working.replace(m[0], ' ');
        }
      }
    } else if (/(?:اليوم|today)/.test(working)) {
      startDate = baseDate;
      matchedDate = true;
      matchedDateToken = 'اليوم';
      working = working.replace(/(?:اليوم|today)/g, ' ');
    }
  }

  // 8. Weekday names ("الخميس", "يوم الاحد", etc.)
  if (!matchedDate) {
    const todayDow = parseIsoDateLocal(baseDate).getDay();
    for (const wp of WEEKDAY_PATTERNS) {
      const m = working.match(wp.re);
      if (m) {
        let delta = (wp.dayIndex - todayDow + 7) % 7;
        if (delta === 0) delta = 7; // next occurrence
        startDate = addDaysLocalIso(baseDate, delta);
        matchedDate = true;
        matchedDateToken = m[0].trim();
        working = working.replace(m[0], ' ');
        break;
      }
    }
  }

  // 9. Parse time e.g. "5م", "9:30ص", "الساعة 5 مساء", "17:30"
  const timeMatchAmPm = working.match(
    /(?:^|\s)(?:الساعه\s*)?(\d{1,2})(?::(\d{2}))?\s*(ص|صباحا|صباح|م|مساءا|مساء|ظهرا|عصرا|ليلا|am|pm)(?=$|[\s،,.:؛!?])/i
  );
  if (timeMatchAmPm) {
    let hh = Number(timeMatchAmPm[1]);
    const mm = Number(timeMatchAmPm[2] || '0');
    const suf = timeMatchAmPm[3].toLowerCase();
    const isPm = /^(م|مساء|ظهرا|عصرا|ليلا|pm)/.test(suf);
    const isAm = /^(ص|صباح|am)/.test(suf);
    if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
      if (isPm && hh < 12) hh += 12;
      if (isAm && hh === 12) hh = 0;
      time = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
      matchedTime = true;
      matchedTimeToken = timeMatchAmPm[0].trim();
      working = working.replace(timeMatchAmPm[0], ' ');
    }
  } else {
    const time24 = working.match(/(?:الساعه\s*)?\b(\d{1,2}):(\d{2})\b/);
    if (time24) {
      const hh = Number(time24[1]);
      const mm = Number(time24[2]);
      if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
        time = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
        matchedTime = true;
        matchedTimeToken = time24[0].trim();
        working = working.replace(time24[0], ' ');
      }
    }
  }

  // 10. Match subject from knownSubjects (longest match first)
  let subjectName: string | undefined;
  const knownSubjects = [...(options.knownSubjects ?? [])]
    .filter((s) => typeof s === 'string' && s.trim().length >= 2)
    .sort((a, b) => b.length - a.length);
  const normWorking = normalizeArabic(working);
  for (const subj of knownSubjects) {
    const ns = normalizeArabic(subj);
    if (ns && normWorking.includes(ns)) {
      subjectName = subj.trim();
      break;
    }
  }

  // Fallback common subject keywords if not in knownSubjects
  if (!subjectName) {
    const commonMap = [
      'رياضيات', 'فيزياء', 'كيمياء', 'احياء', 'برمجة', 'برمجه', 'انجليزي',
      'عربي', 'تاريخ', 'جغرافيا', 'حاسوب', 'هندسة', 'ميكانيك', 'دوائر',
      'اقتصاد', 'محاسبة', 'إحصاء', 'احصاء', 'تفاضل', 'تكامل', 'قانون',
    ];
    for (const kw of commonMap) {
      const nkw = normalizeArabic(kw);
      if (normWorking.includes(nkw)) {
        subjectName = kw;
        break;
      }
    }
  }

  // Clean title cleanly from original-ish text while keeping readable Arabic
  let cleanTitle = working
    .replace(/(?:^|\s)الساعه(?=$|\s)/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[-–—:،,.]+|[-–—:،,.]+$/g, '')
    .trim();

  // If cleaning emptied the title, keep original trimmed text
  if (!cleanTitle || cleanTitle.length < 2) {
    cleanTitle = original;
  } else {
    // Re-capitalize or prefer original title when no date/time token was stripped
    if (!matchedDate && !matchedTime) {
      cleanTitle = original;
    }
  }

  const confidence: ParsedQuickTask['confidence'] =
    matchedDate && (matchedTime || subjectName)
      ? 'high'
      : matchedDate || matchedTime || subjectName
        ? 'medium'
        : 'low';

  return {
    ok: Boolean(cleanTitle.trim()),
    confidence,
    title: cleanTitle,
    type,
    subjectName,
    startDate,
    time,
    priority,
    estimatedMinutes,
    matchedDateToken,
    matchedTimeToken,
  };
}

export interface TaskSections {
  overdue: PlannerEvent[];
  today: PlannerEvent[];
  upcoming: PlannerEvent[];
  completed: PlannerEvent[];
}

const PRIORITY_WEIGHT: Record<string, number> = { high: 0, medium: 1, low: 2 };

/**
 * Groups planner items into Overdue, Today, Upcoming, and Completed sections.
 */
export function groupTasksIntoSections(
  events: PlannerEvent[],
  todayIso: string
): TaskSections {
  const overdue: PlannerEvent[] = [];
  const today: PlannerEvent[] = [];
  const upcoming: PlannerEvent[] = [];
  const completed: PlannerEvent[] = [];

  for (const ev of events) {
    if (ev.completed) {
      completed.push(ev);
      continue;
    }
    const d = String(ev.startDate || '').slice(0, 10);
    if (d && d < todayIso) {
      overdue.push(ev);
    } else if (d === todayIso) {
      today.push(ev);
    } else {
      upcoming.push(ev);
    }
  }

  overdue.sort((a, b) => a.startDate.localeCompare(b.startDate));
  today.sort((a, b) => {
    const tA = a.examTime || a.scheduledTime || '23:59';
    const tB = b.examTime || b.scheduledTime || '23:59';
    return tA.localeCompare(tB) || (PRIORITY_WEIGHT[a.priority || 'medium'] - PRIORITY_WEIGHT[b.priority || 'medium']);
  });
  upcoming.sort((a, b) => {
    const dCmp = String(a.startDate || '').localeCompare(String(b.startDate || ''));
    if (dCmp !== 0) return dCmp;
    const tA = a.examTime || a.scheduledTime || '23:59';
    const tB = b.examTime || b.scheduledTime || '23:59';
    return tA.localeCompare(tB);
  });
  completed.sort((a, b) => String(b.startDate || '').localeCompare(String(a.startDate || '')));

  return { overdue, today, upcoming, completed };
}

export type TaskStatusFilter = 'all' | 'active' | 'overdue' | 'completed';
export type TaskSortBy = 'date' | 'priority' | 'subject';

export interface TaskFilterState {
  subject: string; // 'all' or subject name
  type: 'all' | PlannerEvent['type'];
  priority: 'all' | 'high' | 'medium' | 'low';
  status: TaskStatusFilter;
  sortBy: TaskSortBy;
  searchQuery: string;
}

export const DEFAULT_TASK_FILTERS: TaskFilterState = {
  subject: 'all',
  type: 'all',
  priority: 'all',
  status: 'all',
  sortBy: 'date',
  searchQuery: '',
};

/**
 * Filters and sorts tasks/events using normalizeArabic for diacritic/hamza-insensitive search.
 */
export function filterAndSortTasks(
  events: PlannerEvent[],
  filters: TaskFilterState,
  todayIso: string
): PlannerEvent[] {
  const normQuery = normalizeArabic(filters.searchQuery || '');
  const normSubject = filters.subject && filters.subject !== 'all' ? normalizeArabic(filters.subject) : '';

  const filtered = events.filter((ev) => {
    if (filters.type !== 'all' && ev.type !== filters.type) return false;
    if (filters.priority !== 'all') {
      const p = ev.priority || 'medium';
      if (p !== filters.priority) return false;
    }
    if (normSubject) {
      const evSub = normalizeArabic(ev.subjectName || '');
      if (evSub !== normSubject) return false;
    }
    if (filters.status === 'active' && ev.completed) return false;
    if (filters.status === 'completed' && !ev.completed) return false;
    if (filters.status === 'overdue') {
      if (ev.completed || !ev.startDate || ev.startDate.slice(0, 10) >= todayIso) return false;
    }
    if (normQuery) {
      const hay = normalizeArabic(
        `${ev.title || ''} ${ev.subjectName || ''} ${ev.notes || ''}`
      );
      if (!hay.includes(normQuery)) return false;
    }
    return true;
  });

  return [...filtered].sort((a, b) => {
    if (filters.sortBy === 'priority') {
      const diff = (PRIORITY_WEIGHT[a.priority || 'medium'] ?? 1) - (PRIORITY_WEIGHT[b.priority || 'medium'] ?? 1);
      if (diff !== 0) return diff;
    } else if (filters.sortBy === 'subject') {
      const sA = normalizeArabic(a.subjectName || 'zzzz');
      const sB = normalizeArabic(b.subjectName || 'zzzz');
      const cmp = sA.localeCompare(sB, 'ar');
      if (cmp !== 0) return cmp;
    }
    const dCmp = String(a.startDate || '').localeCompare(String(b.startDate || ''));
    if (dCmp !== 0) return dCmp;
    return (a.examTime || a.scheduledTime || '23:59').localeCompare(
      b.examTime || b.scheduledTime || '23:59'
    );
  });
}

/**
 * Generates missing recurring task instances (daily/weekly) safely without duplicates.
 * Uses deterministic (recurrenceGroupId, startDate) matching so repeated calls are idempotent.
 */
export function computeMissingRecurringInstances(
  events: PlannerEvent[],
  todayIso: string,
  horizonDays = 14
): PlannerEvent[] {
  if (!ISO_DATE_RE.test(todayIso)) return [];

  const existingKeys = new Set<string>();
  const templatesByGroup = new Map<string, PlannerEvent>();

  for (const ev of events) {
    if (!ev.recurrence || ev.recurrence === 'none') continue;
    const gid = ev.recurrenceGroupId || ev.id;
    const d = String(ev.startDate || '').slice(0, 10);
    if (d) {
      existingKeys.add(`${gid}|${d}`);
    }
    const currentTpl = templatesByGroup.get(gid);
    if (!currentTpl || d < String(currentTpl.startDate || '').slice(0, 10)) {
      templatesByGroup.set(gid, { ...ev, recurrenceGroupId: gid });
    }
  }

  // Also register all event IDs directly in case an instance was edited
  const existingIds = new Set(events.map((e) => e.id));
  const endIso = addDaysLocalIso(todayIso, Math.max(1, horizonDays));
  const created: PlannerEvent[] = [];

  for (const [gid, tpl] of templatesByGroup.entries()) {
    const stepDays = tpl.recurrence === 'weekly' ? 7 : 1;
    let cursorIso = String(tpl.startDate || '').slice(0, 10);
    if (!ISO_DATE_RE.test(cursorIso)) continue;

    // Advance cursor efficiently if far in the past
    if (cursorIso < todayIso) {
      const diff = getDaysDiffLocal(todayIso, cursorIso);
      const jumps = Math.floor(diff / stepDays);
      cursorIso = addDaysLocalIso(cursorIso, jumps * stepDays);
      if (cursorIso < todayIso) {
        cursorIso = addDaysLocalIso(cursorIso, stepDays);
      }
    }

    let guard = 0;
    while (cursorIso <= endIso && guard < 30) {
      guard += 1;
      const key = `${gid}|${cursorIso}`;
      const detId = `rec_${gid}_${cursorIso}`;
      if (!existingKeys.has(key) && !existingIds.has(detId)) {
        existingKeys.add(key);
        existingIds.add(detId);
        created.push({
          ...tpl,
          id: detId,
          startDate: cursorIso,
          completed: false,
          recurrenceGroupId: gid,
          subtasks: Array.isArray(tpl.subtasks)
            ? tpl.subtasks.map((s) => ({ ...s, completed: false }))
            : undefined,
        });
      }
      cursorIso = addDaysLocalIso(cursorIso, stepDays);
    }
  }

  return created;
}

// =============================================================================
// Phase 2: Weekly Schedule Grid, Agenda, Hijri & Progress (Pure & Testable)
// =============================================================================

export interface ScheduledLectureBlock {
  lecture: PlannerLecture;
  startMin: number;
  endMin: number;
  laneIndex: number;
  laneCount: number;
  hasConflict: boolean;
  conflictIds: string[];
  color: SubjectColorStyle;
}

export interface WeeklyScheduleDayColumn {
  dayIndex: number; // 0 = Sun .. 6 = Sat
  dayName: string;
  isOffDay: boolean;
  blocks: ScheduledLectureBlock[];
}

export interface WeeklyScheduleLayout {
  startHour: number;
  endHour: number;
  days: WeeklyScheduleDayColumn[];
  totalConflicts: number;
}

const ARABIC_WEEK_ORDER: Array<{ dayIndex: number; dayName: string }> = [
  { dayIndex: 6, dayName: 'السبت' },
  { dayIndex: 0, dayName: 'الأحد' },
  { dayIndex: 1, dayName: 'الاثنين' },
  { dayIndex: 2, dayName: 'الثلاثاء' },
  { dayIndex: 3, dayName: 'الأربعاء' },
  { dayIndex: 4, dayName: 'الخميس' },
  { dayIndex: 5, dayName: 'الجمعة' },
];

/**
 * Returns the Saturday ISO date starting the week that contains anchorIso.
 */
export function getWeekStartSaturdayIso(anchorIso: string): string {
  const dt = parseIsoDateLocal(ISO_DATE_RE.test(anchorIso) ? anchorIso : '2026-01-01');
  const dow = dt.getDay(); // 0=Sun..6=Sat
  const offsetFromSat = (dow + 1) % 7; // Sat=0, Sun=1, ..., Fri=6
  dt.setDate(dt.getDate() - offsetFromSat);
  return formatLocalIsoDate(dt);
}

/**
 * Builds the weekly schedule grid layout with connected-component side-by-side
 * lanes for overlapping lectures detected via findLectureConflicts.
 */
export function buildWeeklyScheduleLayout(
  lectures: PlannerLecture[],
  options: { weeklyOffDays?: number[]; minStartHour?: number; minEndHour?: number } = {}
): WeeklyScheduleLayout {
  const offSet = new Set<number>(options.weeklyOffDays ?? []);
  let minMin = (options.minStartHour ?? 7) * 60;
  let maxMin = (options.minEndHour ?? 18) * 60;

  for (const lec of lectures) {
    const s = timeToMinutes(lec.startTime);
    const e = timeToMinutes(lec.endTime);
    if (s !== null && s < minMin) minMin = s;
    if (e !== null && e > maxMin) maxMin = e;
  }

  const startHour = Math.max(0, Math.floor(minMin / 60));
  const endHour = Math.min(24, Math.max(startHour + 4, Math.ceil(maxMin / 60)));
  let conflictPairCount = 0;

  const days: WeeklyScheduleDayColumn[] = ARABIC_WEEK_ORDER.map(({ dayIndex, dayName }) => {
    const dayNorm = normalizeTextBasic(dayName);
    const dayLectures = lectures
      .filter((l) => normalizeTextBasic(l.day) === dayNorm)
      .map((lecture) => {
        const s = timeToMinutes(lecture.startTime) ?? 8 * 60;
        const eRaw = timeToMinutes(lecture.endTime) ?? s + 60;
        const e = Math.max(s + 15, eRaw);
        return { lecture, startMin: s, endMin: e };
      })
      .sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);

    // Find conflicts using existing findLectureConflicts
    const conflictMap = new Map<string, string[]>();
    for (const item of dayLectures) {
      const conflicts = findLectureConflicts(
        dayLectures.map((x) => x.lecture),
        item.lecture,
        item.lecture.id
      );
      if (conflicts.length > 0) {
        conflictMap.set(
          item.lecture.id,
          conflicts.map((c) => c.id)
        );
        conflictPairCount += conflicts.length;
      }
    }

    // Group overlapping items into connected clusters to compute laneCount cleanly
    const blocks: ScheduledLectureBlock[] = [];
    let cluster: typeof dayLectures = [];
    let clusterEnd = -1;

    const flushCluster = () => {
      if (cluster.length === 0) return;
      const laneEndTimes: number[] = [];
      const assigned: Array<{
        entry: (typeof dayLectures)[number];
        laneIndex: number;
      }> = [];

      for (const entry of cluster) {
        let foundLane = -1;
        for (let i = 0; i < laneEndTimes.length; i += 1) {
          if (laneEndTimes[i] <= entry.startMin) {
            foundLane = i;
            break;
          }
        }
        if (foundLane === -1) {
          foundLane = laneEndTimes.length;
          laneEndTimes.push(entry.endMin);
        } else {
          laneEndTimes[foundLane] = entry.endMin;
        }
        assigned.push({ entry, laneIndex: foundLane });
      }

      const laneCount = Math.max(1, laneEndTimes.length);
      for (const { entry, laneIndex } of assigned) {
        const conflictIds = conflictMap.get(entry.lecture.id) ?? [];
        blocks.push({
          lecture: entry.lecture,
          startMin: entry.startMin,
          endMin: entry.endMin,
          laneIndex,
          laneCount,
          hasConflict: conflictIds.length > 0,
          conflictIds,
          color: getSubjectColor(entry.lecture.subjectName),
        });
      }
      cluster = [];
      clusterEnd = -1;
    };

    for (const entry of dayLectures) {
      if (cluster.length === 0 || entry.startMin < clusterEnd) {
        cluster.push(entry);
        clusterEnd = Math.max(clusterEnd, entry.endMin);
      } else {
        flushCluster();
        cluster.push(entry);
        clusterEnd = entry.endMin;
      }
    }
    flushCluster();

    return {
      dayIndex,
      dayName,
      isOffDay: offSet.has(dayIndex),
      blocks,
    };
  });

  return {
    startHour,
    endHour,
    days,
    totalConflicts: Math.floor(conflictPairCount / 2),
  };
}

export type LectureLiveStatus = 'current' | 'next' | 'upcoming' | 'done';

/**
 * Classifies a single lecture's status relative to the current time on that day.
 */
export function getLectureStatus(
  lecture: Pick<PlannerLecture, 'startTime' | 'endTime'>,
  nowMinutes: number,
  isToday: boolean,
  isEarliestUpcoming = false
): LectureLiveStatus {
  if (!isToday) return 'upcoming';
  const s = timeToMinutes(lecture.startTime);
  const e = timeToMinutes(lecture.endTime);
  if (s === null || e === null) return 'upcoming';
  if (nowMinutes >= s && nowMinutes < e) return 'current';
  if (nowMinutes >= e) return 'done';
  return isEarliestUpcoming ? 'next' : 'upcoming';
}

/**
 * Returns a map from lecture.id -> live status ('current' | 'next' | 'upcoming' | 'done').
 */
export function getDayLectureStatuses(
  lectures: PlannerLecture[],
  nowMinutes: number,
  isToday: boolean
): Record<string, LectureLiveStatus> {
  const result: Record<string, LectureLiveStatus> = {};
  if (!isToday) {
    for (const lec of lectures) result[lec.id] = 'upcoming';
    return result;
  }
  const upcomingSorted = lectures
    .map((l) => ({ lec: l, s: timeToMinutes(l.startTime) ?? 9999 }))
    .filter((x) => x.s > nowMinutes)
    .sort((a, b) => a.s - b.s);
  const nextId = upcomingSorted[0]?.lec.id ?? null;

  for (const lec of lectures) {
    result[lec.id] = getLectureStatus(lec, nowMinutes, true, lec.id === nextId);
  }
  return result;
}

export interface AgendaItem {
  id: string;
  kind: 'lecture' | 'exam' | 'assignment' | 'activity' | 'occasion';
  title: string;
  subjectName?: string;
  timeLabel?: string;
  endTimeLabel?: string;
  sortMinutes: number;
  completed: boolean;
  liveStatus?: LectureLiveStatus;
  room?: string;
  instructor?: string;
  group?: string;
  priority?: 'low' | 'medium' | 'high';
  estimatedMinutes?: number;
  color: SubjectColorStyle;
  lectureRef?: PlannerLecture;
  eventRef?: PlannerEvent;
}

/**
 * Merges lectures, tasks, exams, and occasions for a single day into one
 * chronological agenda list.
 */
export function buildDailyAgenda(
  dayDateIso: string,
  lectures: PlannerLecture[],
  events: PlannerEvent[],
  todayIso: string,
  nowMinutes?: number
): AgendaItem[] {
  const dt = parseIsoDateLocal(dayDateIso);
  const dow = dt.getDay();
  const dayNameNorm = normalizeTextBasic(DAY_NAMES_AR_LOOKUP[dow] ?? '');
  const isToday = dayDateIso === todayIso;
  const effectiveNowMin = typeof nowMinutes === 'number' ? nowMinutes : -1;

  const dayLectures = lectures.filter((l) => normalizeTextBasic(l.day) === dayNameNorm);
  const statuses = getDayLectureStatuses(
    dayLectures,
    effectiveNowMin >= 0 ? effectiveNowMin : 0,
    isToday && effectiveNowMin >= 0
  );

  const items: AgendaItem[] = [];

  for (const lec of dayLectures) {
    const startMin = timeToMinutes(lec.startTime) ?? 8 * 60;
    const status = statuses[lec.id];
    items.push({
      id: `lec:${lec.id}`,
      kind: 'lecture',
      title: lec.subjectName,
      subjectName: lec.subjectName,
      timeLabel: lec.startTime,
      endTimeLabel: lec.endTime,
      sortMinutes: startMin,
      completed: status === 'done',
      liveStatus: status,
      room: lec.room,
      instructor: lec.instructor,
      group: lec.group,
      color: getSubjectColor(lec.subjectName),
      lectureRef: lec,
    });
  }

  for (const ev of events) {
    const start = String(ev.startDate || '').slice(0, 10);
    const end = String(ev.endDate || ev.startDate || '').slice(0, 10);
    if (!start) continue;
    const matches =
      ev.type === 'occasion' ? dayDateIso >= start && dayDateIso <= end : start === dayDateIso;
    if (!matches) continue;

    const rawTime = ev.type === 'exam' ? ev.examTime : ev.scheduledTime;
    const parsedMin = rawTime ? timeToMinutes(rawTime) : null;
    items.push({
      id: `ev:${ev.id}`,
      kind: ev.type,
      title: ev.title,
      subjectName: ev.subjectName,
      timeLabel: rawTime || undefined,
      sortMinutes: ev.type === 'occasion' ? -1 : parsedMin ?? 23 * 60 + 50,
      completed: Boolean(ev.completed),
      priority: ev.priority,
      estimatedMinutes: ev.estimatedMinutes,
      color: getSubjectColor(ev.subjectName || ev.title),
      eventRef: ev,
    });
  }

  return items.sort((a, b) => a.sortMinutes - b.sortMinutes || a.title.localeCompare(b.title, 'ar'));
}

export interface UpcomingExamBadge {
  id: string;
  title: string;
  subjectName?: string;
  dateIso: string;
  daysUntil: number;
  label: string;
  color: SubjectColorStyle;
}

/**
 * Returns the nearest upcoming exams (default 3) with exact Arabic countdown labels.
 */
export function getUpcomingExamBadges(
  events: PlannerEvent[],
  todayIso: string,
  limit = 3
): UpcomingExamBadge[] {
  const upcoming = events
    .filter((ev) => ev.type === 'exam' && !ev.completed && ISO_DATE_RE.test(String(ev.startDate || '').slice(0, 10)))
    .map((ev) => {
      const dateIso = ev.startDate.slice(0, 10);
      const daysUntil = getDaysDiffLocal(dateIso, todayIso);
      return { ev, dateIso, daysUntil };
    })
    .filter((x) => x.daysUntil >= 0)
    .sort((a, b) => a.daysUntil - b.daysUntil)
    .slice(0, Math.max(1, limit));

  return upcoming.map(({ ev, dateIso, daysUntil }) => {
    const cleanTitle = ev.subjectName?.trim()
      ? ev.title.includes(ev.subjectName.trim())
        ? ev.title
        : `اختبار ${ev.subjectName.trim()}`
      : ev.title;
    let countdown = '';
    if (daysUntil === 0) countdown = 'اليوم';
    else if (daysUntil === 1) countdown = 'غداً';
    else if (daysUntil === 2) countdown = 'بعد يومين';
    else if (daysUntil <= 10) countdown = `بعد ${daysUntil} أيام`;
    else countdown = `بعد ${daysUntil} يوماً`;

    return {
      id: ev.id,
      title: ev.title,
      subjectName: ev.subjectName,
      dateIso,
      daysUntil,
      label: `${cleanTitle} ${countdown}`,
      color: getSubjectColor(ev.subjectName || ev.title),
    };
  });
}

/**
 * Formats an ISO date or Date using the Umm al-Qura Hijri calendar when supported.
 */
export function formatHijriDateSafe(
  dateInput: string | Date,
  options: { withYear?: boolean; short?: boolean } = {}
): string {
  let dt: Date;
  if (typeof dateInput === 'string') {
    const [y, m, d] = dateInput.slice(0, 10).split('-').map(Number);
    dt = new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1, 12, 0, 0));
  } else {
    dt = dateInput;
  }
  const locales = ['ar-SA-u-ca-islamic-umalqura', 'ar-SA-u-ca-islamic'];
  for (const locale of locales) {
    try {
      const fmt = new Intl.DateTimeFormat(locale, {
        day: 'numeric',
        month: options.short ? 'numeric' : 'long',
        ...(options.withYear ? { year: 'numeric' } : {}),
        timeZone: 'UTC',
      });
      const out = fmt.format(dt);
      if (out && out.trim()) return out;
    } catch {
      // try fallback
    }
  }
  const iso = typeof dateInput === 'string' ? dateInput.slice(0, 10) : formatLocalIsoDate(dateInput);
  const fb = computeHijriTabularFallback(iso, true);
  if (options.short) return fb.shortLabel;
  return options.withYear ? fb.fullLabel : fb.monthDayLabel;
}

/**
 * Computes combined completion progress across lectures (elapsed this week),
 * tasks/assignments, exams, and optional flashcard reviews.
 */
export function computeSchedulePlanProgress(input: {
  activePlan: PlannerPlan | null;
  events: PlannerEvent[];
  todayIso: string;
  nowMinutes?: number;
  reviewsDone?: number;
  reviewsTotal?: number;
}): {
  completed: number;
  total: number;
  percent: number;
  lecturesDone: number;
  lecturesTotal: number;
  eventsDone: number;
  eventsTotal: number;
  reviewsDone: number;
  reviewsTotal: number;
} {
  const weekStartIso = getWeekStartSaturdayIso(input.todayIso);
  let lecturesTotal = 0;
  let lecturesDone = 0;

  if (input.activePlan && Array.isArray(input.activePlan.lectures)) {
    const offSet = new Set<number>(input.activePlan.weeklyOffDays ?? []);
    for (let i = 0; i < 7; i += 1) {
      const dayIso = addDaysLocalIso(weekStartIso, i);
      const dow = parseIsoDateLocal(dayIso).getDay();
      if (offSet.has(dow)) continue;
      const dayNameNorm = normalizeTextBasic(DAY_NAMES_AR_LOOKUP[dow] ?? '');
      const dayLecs = input.activePlan.lectures.filter(
        (l) => normalizeTextBasic(l.day) === dayNameNorm
      );
      lecturesTotal += dayLecs.length;
      if (dayIso < input.todayIso) {
        lecturesDone += dayLecs.length;
      } else if (dayIso === input.todayIso && typeof input.nowMinutes === 'number') {
        for (const lec of dayLecs) {
          const endMin = timeToMinutes(lec.endTime);
          if (endMin !== null && input.nowMinutes >= endMin) {
            lecturesDone += 1;
          }
        }
      }
    }
  }

  const actionableEvents = input.events.filter((ev) => ev.type !== 'occasion');
  const eventsTotal = actionableEvents.length;
  const eventsDone = actionableEvents.filter((ev) => Boolean(ev.completed)).length;

  const reviewsTotal = Math.max(0, Math.round(input.reviewsTotal ?? 0));
  const reviewsDone = Math.min(reviewsTotal, Math.max(0, Math.round(input.reviewsDone ?? 0)));

  const total = lecturesTotal + eventsTotal + reviewsTotal;
  const completed = lecturesDone + eventsDone + reviewsDone;
  const percent = total > 0 ? Math.min(100, Math.round((completed / total) * 100)) : 0;

  return {
    completed,
    total,
    percent,
    lecturesDone,
    lecturesTotal,
    eventsDone,
    eventsTotal,
    reviewsDone,
    reviewsTotal,
  };
}





