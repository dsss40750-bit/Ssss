import type {
  DocumentMeta,
  ExamItem,
  LectureItem,
  ReadingState,
  StudySession,
  TaskItem,
  TaskPriority,
} from '../contract/types.ts';

export type HomeShortcutId =
  | 'ai'
  | 'review'
  | 'reader'
  | 'calculator'
  | 'library'
  | 'focus'
  | 'subjects'
  | 'tasks'
  | 'settings';

export const HOME_SHORTCUTS_STORAGE_KEY = 'smax_home_shortcuts_v2';

export const DEFAULT_HOME_SHORTCUT_IDS: HomeShortcutId[] = [
  'ai',
  'review',
  'reader',
  'calculator',
  'library',
  'focus',
];

export const ALL_HOME_SHORTCUT_IDS: HomeShortcutId[] = [
  'ai',
  'review',
  'reader',
  'calculator',
  'library',
  'focus',
  'subjects',
  'tasks',
  'settings',
];

export function getLocalTodayIso(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getLocalNowMinutes(now: Date = new Date()): number {
  return now.getHours() * 60 + now.getMinutes();
}

export function parseTimeToMinutes(timeStr?: string | null): number | null {
  if (!timeStr) return null;
  const match = /^(\d{1,2}):(\d{2})/.exec(timeStr.trim());
  if (!match) return null;
  const hh = Number(match[1]);
  const mm = Number(match[2]);
  if (!Number.isFinite(hh) || !Number.isFinite(mm) || hh < 0 || hh > 23 || mm < 0 || mm > 59) {
    return null;
  }
  return hh * 60 + mm;
}

export function getDaysUntilLocal(dateIso: string, todayIso: string): number {
  const [ey, em, ed] = dateIso.slice(0, 10).split('-').map(Number);
  const [ty, tm, td] = todayIso.slice(0, 10).split('-').map(Number);
  return Math.round(
    (Date.UTC(ey || 1970, (em || 1) - 1, ed || 1) - Date.UTC(ty || 1970, (tm || 1) - 1, td || 1)) /
      86400_000
  );
}

export function shiftIsoDate(dateIso: string, deltaDays: number): string {
  const [y, m, d] = dateIso.slice(0, 10).split('-').map(Number);
  const dt = new Date(Date.UTC(y || 1970, (m || 1) - 1, d || 1));
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

export function getDayOfWeekUtc(dateIso: string): number {
  const [y, m, d] = dateIso.slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(y || 1970, (m || 1) - 1, d || 1)).getUTCDay();
}

export function getTimeGreeting(hour: number, isAr: boolean): string {
  const normalized = ((Math.floor(hour) % 24) + 24) % 24;
  if (normalized >= 4 && normalized < 12) {
    return isAr ? 'صباح الخير' : 'Good morning';
  }
  if (normalized >= 12 && normalized < 17) {
    return isAr ? 'مساء الخير' : 'Good afternoon';
  }
  return isAr ? 'مساء الخير' : 'Good evening';
}

export function formatGregorianDate(dateIso: string, isAr: boolean): string {
  try {
    const [y, m, d] = dateIso.slice(0, 10).split('-').map(Number);
    const dt = new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1, 12, 0, 0));
    return new Intl.DateTimeFormat(isAr ? 'ar-EG' : 'en-US', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(dt);
  } catch {
    return dateIso;
  }
}

export function formatRemainingDuration(minutes: number, isAr: boolean): string {
  const safe = Math.max(0, Math.round(minutes));
  if (safe < 60) {
    if (safe === 0) return isAr ? 'الآن' : 'Now';
    return isAr ? `${safe} د` : `${safe}m`;
  }
  const hrs = Math.floor(safe / 60);
  const mins = safe % 60;
  if (isAr) {
    return mins > 0 ? `${hrs} س ${mins} د` : `${hrs} س`;
  }
  return mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`;
}

export type NextScheduleEntry =
  | {
      kind: 'lecture';
      id: string;
      title: string;
      subjectId?: string | null;
      startTime: string;
      endTime: string;
      room: string;
      isCurrent: boolean;
      remainingMinutes: number;
    }
  | {
      kind: 'exam';
      id: string;
      title: string;
      subjectId?: string | null;
      dateIso: string;
      time?: string;
      daysUntil: number;
    }
  | {
      kind: 'task';
      id: string;
      title: string;
      subjectId?: string | null;
      dateIso: string;
      time?: string;
      daysUntil: number;
      estimatedMinutes: number;
      isOverdue: boolean;
    };

export function pickNextInSchedule(params: {
  lectures: LectureItem[];
  tasks: TaskItem[];
  exams: ExamItem[];
  todayIso: string;
  nowMinutes: number;
}): NextScheduleEntry | null {
  const { lectures, tasks, exams, todayIso, nowMinutes } = params;
  const todayDow = getDayOfWeekUtc(todayIso);

  const todayLectures = lectures
    .filter((lec) => {
      if (lec.specificDate) return lec.specificDate.slice(0, 10) === todayIso;
      return lec.dayOfWeek === todayDow;
    })
    .map((lec) => {
      const startMin = parseTimeToMinutes(lec.startTime);
      const endMin = parseTimeToMinutes(lec.endTime);
      return { lec, startMin, endMin };
    })
    .filter(
      (entry): entry is { lec: LectureItem; startMin: number; endMin: number } =>
        entry.startMin !== null && entry.endMin !== null && entry.endMin > entry.startMin
    )
    .sort((a, b) => a.startMin - b.startMin);

  // 1. Currently running lecture
  const activeLec = todayLectures.find(
    (entry) => nowMinutes >= entry.startMin && nowMinutes < entry.endMin
  );
  if (activeLec) {
    return {
      kind: 'lecture',
      id: activeLec.lec.id,
      title: activeLec.lec.subjectName,
      subjectId: activeLec.lec.subjectId,
      startTime: activeLec.lec.startTime,
      endTime: activeLec.lec.endTime,
      room: activeLec.lec.room,
      isCurrent: true,
      remainingMinutes: activeLec.endMin - nowMinutes,
    };
  }

  // 2. Next upcoming lecture today
  const upcomingLec = todayLectures.find((entry) => entry.startMin > nowMinutes);
  if (upcomingLec) {
    return {
      kind: 'lecture',
      id: upcomingLec.lec.id,
      title: upcomingLec.lec.subjectName,
      subjectId: upcomingLec.lec.subjectId,
      startTime: upcomingLec.lec.startTime,
      endTime: upcomingLec.lec.endTime,
      room: upcomingLec.lec.room,
      isCurrent: false,
      remainingMinutes: upcomingLec.startMin - nowMinutes,
    };
  }

  // 3. Nearest upcoming exam or active task
  const upcomingExams = exams
    .filter((ex) => !ex.isHoliday && !ex.completed && ex.kind !== 'occasion')
    .map((ex) => ({ ex, diff: getDaysUntilLocal(ex.examDate, todayIso) }))
    .filter((entry) => entry.diff >= 0)
    .sort((a, b) => a.diff - b.diff || (a.ex.examTime || '99:99').localeCompare(b.ex.examTime || '99:99'));

  const activeTasks = tasks
    .filter((tk) => !tk.completed && Boolean(tk.dueDate))
    .map((tk) => ({ tk, diff: getDaysUntilLocal(tk.dueDate, todayIso) }))
    .sort((a, b) => {
      if (a.diff !== b.diff) {
        if (a.diff >= 0 && b.diff >= 0) return a.diff - b.diff;
        if (a.diff >= 0) return -1;
        if (b.diff >= 0) return 1;
        return b.diff - a.diff; // most recently overdue first
      }
      return (a.tk.scheduledTime || '99:99').localeCompare(b.tk.scheduledTime || '99:99');
    });

  const bestExam = upcomingExams[0] ?? null;
  const bestTask = activeTasks[0] ?? null;

  // Prefer today's items by time; otherwise whichever upcoming date is closer
  if (bestExam && bestTask && bestTask.diff >= 0) {
    if (bestExam.diff === bestTask.diff) {
      const exMin = parseTimeToMinutes(bestExam.ex.examTime) ?? 9999;
      const tkMin = parseTimeToMinutes(bestTask.tk.scheduledTime) ?? 9999;
      if (exMin <= tkMin) {
        return {
          kind: 'exam',
          id: bestExam.ex.id,
          title: bestExam.ex.title || bestExam.ex.subjectName,
          subjectId: bestExam.ex.subjectId,
          dateIso: bestExam.ex.examDate,
          time: bestExam.ex.examTime || undefined,
          daysUntil: bestExam.diff,
        };
      }
      return {
        kind: 'task',
        id: bestTask.tk.id,
        title: bestTask.tk.title,
        subjectId: bestTask.tk.subjectId,
        dateIso: bestTask.tk.dueDate,
        time: bestTask.tk.scheduledTime || undefined,
        daysUntil: bestTask.diff,
        estimatedMinutes: bestTask.tk.estimatedMinutes,
        isOverdue: false,
      };
    }
    if (bestExam.diff < bestTask.diff) {
      return {
        kind: 'exam',
        id: bestExam.ex.id,
        title: bestExam.ex.title || bestExam.ex.subjectName,
        subjectId: bestExam.ex.subjectId,
        dateIso: bestExam.ex.examDate,
        time: bestExam.ex.examTime || undefined,
        daysUntil: bestExam.diff,
      };
    }
    return {
      kind: 'task',
      id: bestTask.tk.id,
      title: bestTask.tk.title,
      subjectId: bestTask.tk.subjectId,
      dateIso: bestTask.tk.dueDate,
      time: bestTask.tk.scheduledTime || undefined,
      daysUntil: bestTask.diff,
      estimatedMinutes: bestTask.tk.estimatedMinutes,
      isOverdue: false,
    };
  }

  if (bestExam) {
    return {
      kind: 'exam',
      id: bestExam.ex.id,
      title: bestExam.ex.title || bestExam.ex.subjectName,
      subjectId: bestExam.ex.subjectId,
      dateIso: bestExam.ex.examDate,
      time: bestExam.ex.examTime || undefined,
      daysUntil: bestExam.diff,
    };
  }

  if (bestTask) {
    return {
      kind: 'task',
      id: bestTask.tk.id,
      title: bestTask.tk.title,
      subjectId: bestTask.tk.subjectId,
      dateIso: bestTask.tk.dueDate,
      time: bestTask.tk.scheduledTime || undefined,
      daysUntil: bestTask.diff,
      estimatedMinutes: bestTask.tk.estimatedMinutes,
      isOverdue: bestTask.diff < 0,
    };
  }

  return null;
}

const PRIORITY_WEIGHT: Record<TaskPriority, number> = {
  high: 0,
  medium: 1,
  low: 2,
};

export function pickTopTodayTasks(
  tasks: TaskItem[],
  todayIso: string,
  limit = 3
): { tasks: TaskItem[]; overdueCount: number; todayCount: number; totalRelevantCount: number } {
  const overdue: TaskItem[] = [];
  const today: TaskItem[] = [];

  for (const tk of tasks) {
    if (tk.completed || !tk.dueDate) continue;
    const diff = getDaysUntilLocal(tk.dueDate, todayIso);
    if (diff < 0) overdue.push(tk);
    else if (diff === 0) today.push(tk);
  }

  overdue.sort((a, b) => {
    const dateCmp = a.dueDate.localeCompare(b.dueDate);
    if (dateCmp !== 0) return dateCmp;
    return PRIORITY_WEIGHT[a.priority] - PRIORITY_WEIGHT[b.priority];
  });

  today.sort((a, b) => {
    const priCmp = PRIORITY_WEIGHT[a.priority] - PRIORITY_WEIGHT[b.priority];
    if (priCmp !== 0) return priCmp;
    return (a.scheduledTime || '99:99').localeCompare(b.scheduledTime || '99:99');
  });

  const combined = [...overdue, ...today];
  return {
    tasks: combined.slice(0, Math.max(0, limit)),
    overdueCount: overdue.length,
    todayCount: today.length,
    totalRelevantCount: combined.length,
  };
}

function getSessionLocalDateIso(session: StudySession): string | null {
  const raw = session.startedAt || session.endedAt;
  if (!raw) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) {
    const match = /^(\d{4}-\d{2}-\d{2})/.exec(raw);
    return match ? match[1] : null;
  }
  return getLocalTodayIso(parsed);
}

export function computeStudyStreak(sessions: StudySession[], todayIso: string): number {
  const activeDates = new Set<string>();
  for (const s of sessions) {
    if (!Number.isFinite(s.durationMinutes) || s.durationMinutes <= 0) continue;
    const dateKey = getSessionLocalDateIso(s);
    if (!dateKey) continue;
    if (getDaysUntilLocal(dateKey, todayIso) <= 0) {
      activeDates.add(dateKey);
    }
  }

  if (activeDates.size === 0) return 0;

  let cursor = todayIso;
  if (!activeDates.has(cursor)) {
    const yesterday = shiftIsoDate(todayIso, -1);
    if (!activeDates.has(yesterday)) {
      return 0;
    }
    cursor = yesterday;
  }

  let streak = 0;
  while (activeDates.has(cursor) && streak < 3650) {
    streak += 1;
    cursor = shiftIsoDate(cursor, -1);
  }
  return streak;
}

export function computeDailyFocusProgress(
  sessions: StudySession[],
  todayIso: string,
  dailyGoalMinutes: number
): {
  todayMinutes: number;
  goalMinutes: number;
  percent: number;
  hasAnySessions: boolean;
  todaySessionsCount: number;
} {
  let todayMinutes = 0;
  let todaySessionsCount = 0;
  let hasAnySessions = false;

  for (const s of sessions) {
    if (!Number.isFinite(s.durationMinutes) || s.durationMinutes <= 0) continue;
    hasAnySessions = true;
    const dateKey = getSessionLocalDateIso(s);
    if (dateKey === todayIso) {
      todayMinutes += Math.round(s.durationMinutes);
      todaySessionsCount += 1;
    }
  }

  const safeGoal = Math.max(10, Math.round(dailyGoalMinutes || 60));
  const percent = Math.min(100, Math.round((todayMinutes / safeGoal) * 100));

  return {
    todayMinutes,
    goalMinutes: safeGoal,
    percent,
    hasAnySessions,
    todaySessionsCount,
  };
}

export type ExamUrgency = 'critical' | 'soon' | 'near' | 'normal';

export function computeNearestUpcomingExam(
  exams: ExamItem[],
  todayIso: string
): { exam: ExamItem; daysUntil: number; urgency: ExamUrgency } | null {
  const candidates = exams
    .filter((ex) => !ex.isHoliday && !ex.completed && ex.kind !== 'occasion')
    .map((exam) => ({ exam, daysUntil: getDaysUntilLocal(exam.examDate, todayIso) }))
    .filter((entry) => entry.daysUntil >= 0)
    .sort((a, b) => {
      if (a.daysUntil !== b.daysUntil) return a.daysUntil - b.daysUntil;
      return (a.exam.examTime || '99:99').localeCompare(b.exam.examTime || '99:99');
    });

  const best = candidates[0];
  if (!best) return null;

  let urgency: ExamUrgency = 'normal';
  if (best.daysUntil <= 1) urgency = 'critical';
  else if (best.daysUntil <= 3) urgency = 'soon';
  else if (best.daysUntil <= 7) urgency = 'near';

  return { exam: best.exam, daysUntil: best.daysUntil, urgency };
}

export interface ContinueReadingEntry {
  doc: DocumentMeta;
  page: number;
  pageCount: number;
  progressPct: number;
}

export function getContinueReadingDocs(
  documents: DocumentMeta[],
  readingStates: ReadingState[],
  limit = 3
): ContinueReadingEntry[] {
  const stateMap = new Map<string, ReadingState>();
  for (const rs of readingStates) {
    stateMap.set(rs.documentId, rs);
  }

  return [...documents]
    .sort((a, b) => {
      const ta = a.lastOpenedAt ? new Date(a.lastOpenedAt).getTime() : 0;
      const tb = b.lastOpenedAt ? new Date(b.lastOpenedAt).getTime() : 0;
      return tb - ta;
    })
    .slice(0, Math.max(0, limit))
    .map((doc) => {
      const pageCount = Math.max(1, doc.pageCount || 1);
      const rawPage = stateMap.get(doc.id)?.page ?? 1;
      const page = Math.min(pageCount, Math.max(1, rawPage));
      const progressPct = Math.min(100, Math.round((page / pageCount) * 100));
      return { doc, page, pageCount, progressPct };
    });
}

export type HomeCardKey =
  | 'onboarding'
  | 'next_schedule'
  | 'today_tasks'
  | 'review_today'
  | 'upcoming_exam'
  | 'daily_progress'
  | 'continue_reading'
  | 'shortcuts'
  | 'timeline'
  | 'plan_progress'
  | 'rebalance'
  | 'weekly_report';

export interface HomeCardOrderInput {
  hasNextSchedule: boolean;
  hasTodayTasks: boolean;
  dueCardsCount: number;
  hasUpcomingExam: boolean;
  isNextScheduleSameExam?: boolean;
  hasSessions: boolean;
  hasDocs: boolean;
  hasSubjects: boolean;
  hasAnyTasks: boolean;
  hasAnyExams: boolean;
  hasPlanProgress: boolean;
  hasRebalance: boolean;
}

export function buildHomeCardOrder(input: HomeCardOrderInput): HomeCardKey[] {
  const isBrandNewUser =
    !input.hasSubjects &&
    !input.hasDocs &&
    !input.hasAnyTasks &&
    !input.hasAnyExams &&
    !input.hasSessions;

  const order: HomeCardKey[] = [];

  if (isBrandNewUser) {
    order.push('onboarding');
  }

  // Primary quick actions always stay at the top for instant access
  order.push('shortcuts');

  // Reminders, schedule, and progress sit below quick shortcuts
  if (!isBrandNewUser && input.hasNextSchedule) {
    order.push('next_schedule');
  }

  if (input.hasTodayTasks) order.push('today_tasks');
  if (input.dueCardsCount > 0) order.push('review_today');
  if (input.hasUpcomingExam && !input.isNextScheduleSameExam) {
    order.push('upcoming_exam');
  }
  if (input.hasRebalance) order.push('rebalance');

  // Show daily progress card below reminders (skip for brand-new users)
  if (!isBrandNewUser) {
    order.push('daily_progress');
  }

  if (input.hasPlanProgress) order.push('plan_progress');
  if (input.hasAnyTasks || input.hasAnyExams) order.push('timeline');
  if (input.hasSessions || input.hasAnyTasks) order.push('weekly_report');

  return order;
}

export function normalizeHomeShortcuts(raw: unknown): HomeShortcutId[] {
  if (!Array.isArray(raw)) return [...DEFAULT_HOME_SHORTCUT_IDS];
  const validSet = new Set<string>(ALL_HOME_SHORTCUT_IDS);
  const seen = new Set<HomeShortcutId>();
  const result: HomeShortcutId[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && validSet.has(item) && !seen.has(item as HomeShortcutId)) {
      seen.add(item as HomeShortcutId);
      result.push(item as HomeShortcutId);
    }
  }
  return result.length > 0 ? result : [...DEFAULT_HOME_SHORTCUT_IDS];
}

export function loadHomeShortcuts(
  storageArg?: Pick<Storage, 'getItem'> | null
): HomeShortcutId[] {
  try {
    const store = storageArg ?? (typeof localStorage !== 'undefined' ? localStorage : null);
    if (!store) return [...DEFAULT_HOME_SHORTCUT_IDS];
    const raw = store.getItem(HOME_SHORTCUTS_STORAGE_KEY);
    if (!raw) return [...DEFAULT_HOME_SHORTCUT_IDS];
    return normalizeHomeShortcuts(JSON.parse(raw));
  } catch {
    return [...DEFAULT_HOME_SHORTCUT_IDS];
  }
}

export function saveHomeShortcuts(
  ids: HomeShortcutId[],
  storageArg?: Pick<Storage, 'setItem'> | null
): HomeShortcutId[] {
  const normalized = normalizeHomeShortcuts(ids);
  try {
    const store = storageArg ?? (typeof localStorage !== 'undefined' ? localStorage : null);
    store?.setItem(HOME_SHORTCUTS_STORAGE_KEY, JSON.stringify(normalized));
  } catch {
    // ignore quota errors
  }
  return normalized;
}
