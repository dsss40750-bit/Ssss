export const TIMER_STORAGE_KEY = 'smax_pomodoro_wallclock_v1';

export type FocusPhase = 'focus' | 'break';
export type FocusTimerStatus = 'idle' | 'running' | 'paused' | 'rating';

export interface PersistedFocusTimerState {
  status: FocusTimerStatus;
  phase: FocusPhase;
  focusMinutes: number;
  breakMinutes: number;
  durationSec: number;
  endTimeMs: number | null;
  remainingSecWhenPaused: number;
  startedAtIso: string | null;
  completedAtIso: string | null;
  subjectId: string;
  taskId: string;
  documentId: string;
  page: number;
}

export function clampMinutes(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.round(value)));
}

export function createInitialTimerState(
  defaultFocusMin = 25,
  defaultBreakMin = 5
): PersistedFocusTimerState {
  const focusMinutes = clampMinutes(defaultFocusMin, 1, 180, 25);
  const breakMinutes = clampMinutes(defaultBreakMin, 1, 60, 5);
  return {
    status: 'idle',
    phase: 'focus',
    focusMinutes,
    breakMinutes,
    durationSec: focusMinutes * 60,
    endTimeMs: null,
    remainingSecWhenPaused: focusMinutes * 60,
    startedAtIso: null,
    completedAtIso: null,
    subjectId: '',
    taskId: '',
    documentId: '',
    page: 1,
  };
}

/**
 * Safely migrates legacy timer records stored before phase/taskId/breakMinutes existed.
 */
export function normalizeTimerState(
  raw: unknown,
  defaultFocusMin = 25,
  defaultBreakMin = 5
): PersistedFocusTimerState {
  const base = createInitialTimerState(defaultFocusMin, defaultBreakMin);
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Partial<PersistedFocusTimerState>;
  const phase: FocusPhase = r.phase === 'break' ? 'break' : 'focus';
  const status: FocusTimerStatus =
    r.status === 'running' || r.status === 'paused' || r.status === 'rating' ? r.status : 'idle';
  const durationSec =
    typeof r.durationSec === 'number' && Number.isFinite(r.durationSec) && r.durationSec >= 60
      ? Math.round(r.durationSec)
      : base.durationSec;
  const focusMinutes =
    typeof r.focusMinutes === 'number'
      ? clampMinutes(r.focusMinutes, 1, 180, base.focusMinutes)
      : phase === 'focus'
        ? clampMinutes(durationSec / 60, 1, 180, base.focusMinutes)
        : base.focusMinutes;
  const breakMinutes =
    typeof r.breakMinutes === 'number'
      ? clampMinutes(r.breakMinutes, 1, 60, base.breakMinutes)
      : phase === 'break'
        ? clampMinutes(durationSec / 60, 1, 60, base.breakMinutes)
        : base.breakMinutes;

  return {
    status,
    phase,
    focusMinutes,
    breakMinutes,
    durationSec,
    endTimeMs: typeof r.endTimeMs === 'number' && Number.isFinite(r.endTimeMs) ? r.endTimeMs : null,
    remainingSecWhenPaused:
      typeof r.remainingSecWhenPaused === 'number' && Number.isFinite(r.remainingSecWhenPaused)
        ? Math.max(0, Math.round(r.remainingSecWhenPaused))
        : durationSec,
    startedAtIso: typeof r.startedAtIso === 'string' ? r.startedAtIso : null,
    completedAtIso: typeof r.completedAtIso === 'string' ? r.completedAtIso : null,
    subjectId: typeof r.subjectId === 'string' ? r.subjectId : '',
    taskId: typeof r.taskId === 'string' ? r.taskId : '',
    documentId: typeof r.documentId === 'string' ? r.documentId : '',
    page: typeof r.page === 'number' && Number.isFinite(r.page) && r.page >= 1 ? Math.round(r.page) : 1,
  };
}

export function loadTimerState(
  defaultFocusMin = 25,
  defaultBreakMin = 5
): PersistedFocusTimerState {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(TIMER_STORAGE_KEY);
      if (raw) {
        return normalizeTimerState(JSON.parse(raw), defaultFocusMin, defaultBreakMin);
      }
    }
  } catch {
    // ignore storage errors
  }
  return createInitialTimerState(defaultFocusMin, defaultBreakMin);
}

export function saveTimerState(state: PersistedFocusTimerState): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(TIMER_STORAGE_KEY, JSON.stringify(state));
    }
  } catch {
    // ignore storage errors
  }
}

export function getRemainingSeconds(state: PersistedFocusTimerState, nowMs: number): number {
  if (state.status === 'running' && state.endTimeMs !== null) {
    return Math.max(0, Math.ceil((state.endTimeMs - nowMs) / 1000));
  }
  return Math.max(0, Math.round(state.remainingSecWhenPaused));
}

export function startTimerState(
  state: PersistedFocusTimerState,
  nowMs: number,
  phase: FocusPhase = state.phase
): PersistedFocusTimerState {
  const durationSec = (phase === 'break' ? state.breakMinutes : state.focusMinutes) * 60;
  return {
    ...state,
    phase,
    status: 'running',
    durationSec,
    startedAtIso: new Date(nowMs).toISOString(),
    completedAtIso: null,
    endTimeMs: nowMs + durationSec * 1000,
    remainingSecWhenPaused: durationSec,
  };
}

export function pauseTimerState(
  state: PersistedFocusTimerState,
  nowMs: number
): PersistedFocusTimerState {
  if (state.status !== 'running') return state;
  const left = getRemainingSeconds(state, nowMs);
  return {
    ...state,
    status: 'paused',
    endTimeMs: null,
    remainingSecWhenPaused: left,
  };
}

export function resumeTimerState(
  state: PersistedFocusTimerState,
  nowMs: number
): PersistedFocusTimerState {
  if (state.status !== 'paused') return state;
  const left = Math.max(1, state.remainingSecWhenPaused);
  return {
    ...state,
    status: 'running',
    endTimeMs: nowMs + left * 1000,
  };
}

export function advanceTimerIfFinished(
  state: PersistedFocusTimerState,
  nowMs: number
): { state: PersistedFocusTimerState; finishedNow: boolean } {
  if (state.status !== 'running' || state.endTimeMs === null) {
    return { state, finishedNow: false };
  }
  if (nowMs < state.endTimeMs) {
    return { state, finishedNow: false };
  }
  return {
    finishedNow: true,
    state: {
      ...state,
      status: 'rating',
      endTimeMs: null,
      remainingSecWhenPaused: 0,
      completedAtIso: new Date(state.endTimeMs).toISOString(),
    },
  };
}

export function finishTimerEarly(
  state: PersistedFocusTimerState,
  nowMs: number
): PersistedFocusTimerState {
  const left = getRemainingSeconds(state, nowMs);
  return {
    ...state,
    status: 'rating',
    endTimeMs: null,
    remainingSecWhenPaused: left,
    completedAtIso: new Date(nowMs).toISOString(),
  };
}

export function resetTimerState(
  state: PersistedFocusTimerState,
  nextPhase: FocusPhase = 'focus',
  overrides?: { focusMinutes?: number; breakMinutes?: number }
): PersistedFocusTimerState {
  const focusMinutes = overrides?.focusMinutes
    ? clampMinutes(overrides.focusMinutes, 1, 180, state.focusMinutes)
    : state.focusMinutes;
  const breakMinutes = overrides?.breakMinutes
    ? clampMinutes(overrides.breakMinutes, 1, 60, state.breakMinutes)
    : state.breakMinutes;
  const durationSec = (nextPhase === 'break' ? breakMinutes : focusMinutes) * 60;
  return {
    ...state,
    status: 'idle',
    phase: nextPhase,
    focusMinutes,
    breakMinutes,
    durationSec,
    endTimeMs: null,
    remainingSecWhenPaused: durationSec,
    startedAtIso: null,
    completedAtIso: null,
  };
}

/**
 * Computes actual elapsed duration in minutes (minimum 1 minute for saved sessions).
 */
export function computeActualSessionMinutes(
  state: PersistedFocusTimerState,
  nowMs: number
): number {
  const remaining = getRemainingSeconds(state, nowMs);
  const elapsedByTimer = Math.max(0, state.durationSec - remaining);
  if (elapsedByTimer > 0) {
    return Math.max(1, Math.round(elapsedByTimer / 60));
  }
  if (state.startedAtIso && state.completedAtIso) {
    const startMs = Date.parse(state.startedAtIso);
    const endMs = Date.parse(state.completedAtIso);
    if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs) {
      return Math.max(1, Math.round((endMs - startMs) / 60_000));
    }
  }
  return Math.max(1, Math.round(state.durationSec / 60));
}

export interface SubjectStudyHoursRow {
  subjectId: string;
  subjectName: string;
  color: string;
  todayMinutes: number;
  weekMinutes: number;
  todayHours: number;
  weekHours: number;
}

export interface StudyHoursSummary {
  todayMinutes: number;
  weekMinutes: number;
  todayHours: number;
  weekHours: number;
  rows: SubjectStudyHoursRow[];
}

function shiftIsoDate(iso: string, deltaDays: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() + deltaDays);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

export function formatMinutesToHours(minutes: number): number {
  return Math.round((Math.max(0, minutes) / 60) * 10) / 10;
}

/**
 * Aggregates study hours for Today and Last 7 Days per subject.
 */
export function computeStudyHoursBySubject(
  sessions: Array<{
    subjectId?: string | null;
    startedAt?: string;
    endedAt?: string;
    durationMinutes: number;
    deletedAt?: string | null;
  }>,
  subjects: Array<{ id: string; name: string; color?: string }>,
  todayIso: string
): StudyHoursSummary {
  const weekStartIso = shiftIsoDate(todayIso, -6);
  const subjectById = new Map(subjects.map((s) => [s.id, s]));
  const totals = new Map<string, { todayMinutes: number; weekMinutes: number }>();

  let todayMinutes = 0;
  let weekMinutes = 0;

  for (const s of sessions) {
    if (s.deletedAt) continue;
    const rawDay = String(s.endedAt || s.startedAt || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(rawDay)) continue;
    if (rawDay < weekStartIso || rawDay > todayIso) continue;
    const mins = Math.max(0, Number(s.durationMinutes) || 0);
    if (mins <= 0) continue;

    weekMinutes += mins;
    const isToday = rawDay === todayIso;
    if (isToday) todayMinutes += mins;

    const key = s.subjectId && subjectById.has(s.subjectId) ? s.subjectId : '__free__';
    const cur = totals.get(key) ?? { todayMinutes: 0, weekMinutes: 0 };
    cur.weekMinutes += mins;
    if (isToday) cur.todayMinutes += mins;
    totals.set(key, cur);
  }

  const rows: SubjectStudyHoursRow[] = Array.from(totals.entries())
    .map(([key, val]) => {
      const sub = subjectById.get(key);
      return {
        subjectId: key,
        subjectName: sub?.name ?? 'دراسة عامة',
        color: sub?.color ?? '#64748b',
        todayMinutes: Math.round(val.todayMinutes),
        weekMinutes: Math.round(val.weekMinutes),
        todayHours: formatMinutesToHours(val.todayMinutes),
        weekHours: formatMinutesToHours(val.weekMinutes),
      };
    })
    .sort((a, b) => b.weekMinutes - a.weekMinutes || b.todayMinutes - a.todayMinutes);

  return {
    todayMinutes: Math.round(todayMinutes),
    weekMinutes: Math.round(weekMinutes),
    todayHours: formatMinutesToHours(todayMinutes),
    weekHours: formatMinutesToHours(weekMinutes),
    rows,
  };
}
