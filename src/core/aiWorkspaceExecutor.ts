import type {
  ActivePdfContext,
  AiExecutedAction,
  DocumentMeta,
  ExamDifficulty,
  ExamItem,
  Flashcard,
  LectureItem as DbLectureItem,
  Subject,
  TaskItem,
  TaskPriority,
} from '../contract/types.ts';
import { nowIsoUtc } from '../contract/uuid.ts';
import { getAllEntities, hardDeleteEntity, saveEntity, softDeleteEntity } from './db.ts';
import {
  areLecturesDifferentGroups,
  buildExamRevisionPlan,
  findLectureConflicts,
  isDuplicateLecture,
  mergeInstructorNames,
  sanitizeLoadedPlannerState,
} from './plannerLogic.ts';
import {
  loadUnifiedPlannerState,
  migrateLegacyPlannerToLocalDb,
  saveUnifiedPlannerState,
} from './plannerDb.ts';

export type PlannerCardBackground = {
  kind: 'none' | 'gradient' | 'pattern' | 'image';
  gradientId?: string;
  patternId?: 'dots' | 'grid' | 'waves' | 'diagonal' | 'crescent' | 'graduation' | 'stars';
  color?: string;
  imageDataUrl?: string;
};

export interface PlannerLectureItem {
  id: string;
  subjectName: string;
  day: string;
  startTime: string;
  endTime: string;
  room?: string;
  instructor?: string;
  group?: string;
}

export interface PlannerStudyPlan {
  id: string;
  title: string;
  startDate: string;
  endDate: string;
  weeklyOffDays: number[];
  theme: 'default' | 'emerald' | 'indigo' | 'amber';
  customBg?: PlannerCardBackground;
  lectures: PlannerLectureItem[];
}

export interface PlannerTimelineEvent {
  id: string;
  type: 'exam' | 'assignment' | 'occasion' | 'activity';
  title: string;
  subjectName?: string;
  startDate: string;
  endDate?: string;
  completed?: boolean;
  bgStyle?: 'none' | 'ramadan' | 'exams' | 'holiday';
  customBg?: PlannerCardBackground;
  examTime?: string;
  difficulty?: 'easy' | 'medium' | 'hard';
  notes?: string;
  scheduledTime?: string;
  estimatedMinutes?: number;
  priority?: 'low' | 'medium' | 'high';
}

export interface PlannerPersistedState {
  plans: PlannerStudyPlan[];
  activePlanId: string;
  events: PlannerTimelineEvent[];
}

export type UnifiedAiToolName =
  | 'manage_subjects'
  | 'manage_study_plan'
  | 'manage_lectures'
  | 'manage_calendar_events'
  | 'add_schedule_lectures'
  | 'add_exams'
  | 'add_study_tasks'
  | 'add_subjects'
  | 'add_flashcards'
  | 'build_exam_revision_plan';

export interface UnifiedAiToolCall {
  name: UnifiedAiToolName;
  args: Record<string, unknown>;
}

export interface UnifiedWorkspaceHandlers {
  subjects: Subject[];
  documents: DocumentMeta[];
  lectures?: DbLectureItem[];
  exams?: ExamItem[];
  tasks?: TaskItem[];
  ensureSubject: (name: string, instructor?: string) => Promise<{ subject: Subject; created: boolean }>;
  updateSubject?: (subject: Subject) => Promise<void>;
  deleteSubject?: (subjectId: string) => Promise<void>;
  saveLecture: (
    partial: Omit<DbLectureItem, 'id' | 'createdAt' | 'updatedAt' | 'deviceId' | 'rev'> & { id?: string }
  ) => Promise<void>;
  deleteLecture?: (lectureId: string) => Promise<void>;
  saveExam: (
    partial: Omit<ExamItem, 'id' | 'createdAt' | 'updatedAt' | 'deviceId' | 'rev'> & { id?: string }
  ) => Promise<void>;
  deleteExam?: (examId: string) => Promise<void>;
  saveTask: (
    partial: Omit<TaskItem, 'id' | 'createdAt' | 'updatedAt' | 'deviceId' | 'rev'> & { id?: string }
  ) => Promise<void>;
  deleteTask?: (taskId: string) => Promise<void>;
  saveCard: (
    partial: Omit<Flashcard, 'id' | 'createdAt' | 'updatedAt' | 'deviceId' | 'rev'>
  ) => Promise<void>;
}

export const PLANNER_DB_NAME = 'smax_planner_db';
export const PLANNER_STORE_NAME = 'planner_store';
export const PLANNER_STATE_KEY = 'tasks_tab_v2';
export const DATA_UPDATED_EVENT = 'smax-data-updated';

export const DAY_NAMES_AR_JS = [
  'الأحد',
  'الاثنين',
  'الثلاثاء',
  'الأربعاء',
  'الخميس',
  'الجمعة',
  'السبت',
];

const DAY_NAMES_EN_JS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

export function normalizeArabicText(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ');
}

export function resolveDayOfWeekAndLabel(
  dayInput: unknown,
  fallbackDow = 0
): { dayOfWeek: number; dayLabelAr: string } {
  if (typeof dayInput === 'number' && Number.isFinite(dayInput)) {
    const idx = ((Math.round(dayInput) % 7) + 7) % 7;
    return { dayOfWeek: idx, dayLabelAr: DAY_NAMES_AR_JS[idx] };
  }
  if (typeof dayInput === 'string' && dayInput.trim()) {
    const trimmed = dayInput.trim();
    if (/^\d$/.test(trimmed)) {
      const idx = Number(trimmed) % 7;
      return { dayOfWeek: idx, dayLabelAr: DAY_NAMES_AR_JS[idx] };
    }
    const norm = normalizeArabicText(trimmed);
    for (let i = 0; i < DAY_NAMES_AR_JS.length; i++) {
      const arNorm = normalizeArabicText(DAY_NAMES_AR_JS[i]);
      const enNorm = DAY_NAMES_EN_JS[i].toLowerCase();
      if (
        norm === arNorm ||
        norm.includes(arNorm) ||
        norm === enNorm ||
        norm.startsWith(enNorm.slice(0, 3))
      ) {
        return { dayOfWeek: i, dayLabelAr: DAY_NAMES_AR_JS[i] };
      }
    }
  }
  const safe = ((Math.round(fallbackDow) % 7) + 7) % 7;
  return { dayOfWeek: safe, dayLabelAr: DAY_NAMES_AR_JS[safe] };
}

export function normalizeTime24(raw: unknown, fallback = '09:00'): string {
  if (typeof raw !== 'string') return fallback;
  const m = raw.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return fallback;
  const h = Math.max(0, Math.min(23, Number(m[1])));
  const min = Math.max(0, Math.min(59, Number(m[2])));
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

export function normalizeIsoDate(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : fallback;
}

export function getLocalIsoDate(offsetDays = 0): { iso: string; dow: number } {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return { iso: `${y}-${m}-${day}`, dow: d.getDay() };
}

export function formatHijriDateForPrompt(date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('ar-SA-u-ca-islamic', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(date);
  } catch {
    return '';
  }
}

export function buildDefaultPlannerState(_todayIso: string): PlannerPersistedState {
  return {
    plans: [],
    activePlanId: '',
    events: [],
  };
}

export async function loadTasksTabPlannerState(_todayIso = getLocalIsoDate(0).iso): Promise<PlannerPersistedState> {
  const fromLocalStorage = (): PlannerPersistedState | null => {
    try {
      const ls = localStorage.getItem(PLANNER_STATE_KEY);
      if (!ls) return null;
      const parsed = JSON.parse(ls) as PlannerPersistedState;
      const sanitized = sanitizeLoadedPlannerState(parsed);
      if (sanitized.plans.length > 0 || sanitized.events.length > 0) {
        return sanitized;
      }
    } catch {
      // ignore
    }
    return null;
  };

  const emptyState: PlannerPersistedState = { plans: [], activePlanId: '', events: [] };

  if (typeof indexedDB === 'undefined') {
    return fromLocalStorage() ?? emptyState;
  }

  try {
    await migrateLegacyPlannerToLocalDb();
    const unified = await loadUnifiedPlannerState();
    return sanitizeLoadedPlannerState(unified as PlannerPersistedState);
  } catch {
    return fromLocalStorage() ?? emptyState;
  }
}

export async function saveTasksTabPlannerState(state: PlannerPersistedState): Promise<void> {
  if (typeof indexedDB === 'undefined') {
    try {
      localStorage.setItem(PLANNER_STATE_KEY, JSON.stringify(state));
    } catch {
      // ignore
    }
    return;
  }
  await saveUnifiedPlannerState(state);
}

function resolveColorToCardBackground(
  rawColor: unknown,
  bgStyle: PlannerTimelineEvent['bgStyle'],
  type: PlannerTimelineEvent['type']
): PlannerCardBackground | undefined {
  if (typeof rawColor !== 'string' || !rawColor.trim()) {
    if (type === 'occasion' && (!bgStyle || bgStyle === 'none')) {
      return { kind: 'gradient', gradientId: 'violet-bloom', color: '#7c3aed' };
    }
    return undefined;
  }

  const c = rawColor.trim().toLowerCase();
  const map: Array<{ match: string[]; bg: PlannerCardBackground }> = [
    {
      match: ['emerald', 'green', 'اخضر', 'أخضر', '#059669', '#10b981'],
      bg: { kind: 'gradient', gradientId: 'emerald-soft', color: '#059669' },
    },
    {
      match: ['sky', 'blue', 'ازرق', 'أزرق', '#0284c7', '#2563eb', '#0ea5e9'],
      bg: { kind: 'gradient', gradientId: 'sky-breeze', color: '#0284c7' },
    },
    {
      match: ['indigo', 'نيلي', '#4f46e5', '#6366f1'],
      bg: { kind: 'gradient', gradientId: 'indigo-soft', color: '#4f46e5' },
    },
    {
      match: ['amber', 'gold', 'yellow', 'ذهبي', 'اصفر', 'أصفر', '#d97706', '#f59e0b'],
      bg: { kind: 'gradient', gradientId: 'amber-soft', color: '#d97706' },
    },
    {
      match: ['rose', 'red', 'pink', 'احمر', 'أحمر', 'وردي', '#e11d48', '#dc2626', '#f43f5e'],
      bg: { kind: 'gradient', gradientId: 'rose-sunset', color: '#e11d48' },
    },
    {
      match: ['violet', 'purple', 'بنفسجي', '#7c3aed', '#8b5cf6'],
      bg: { kind: 'gradient', gradientId: 'violet-bloom', color: '#7c3aed' },
    },
    {
      match: ['teal', 'تركواز', '#0d9488', '#14b8a6'],
      bg: { kind: 'gradient', gradientId: 'teal-ocean', color: '#0d9488' },
    },
  ];

  for (const item of map) {
    if (item.match.some((k) => c.includes(k))) {
      return item.bg;
    }
  }

  if (/^#[0-9a-f]{3,8}$/i.test(rawColor.trim())) {
    return {
      kind: 'pattern',
      patternId: bgStyle === 'ramadan' ? 'crescent' : 'stars',
      color: rawColor.trim(),
    };
  }
  return undefined;
}

export interface PlannerTransformMetrics {
  lecturesAdded: string[];
  lecturesUpdated: string[];
  lecturesDeleted: string[];
  eventsAdded: Array<{ title: string; type: PlannerTimelineEvent['type'] }>;
  eventsUpdated: string[];
  eventsDeleted: string[];
  subjectsRenamed: Array<{ from: string; to: string }>;
  subjectsDeleted: string[];
  planChanges: string[];
  offDaysRemoved: string[];
  failed: string[];
}

export interface PendingDeletionItem {
  kind: 'subject' | 'lecture' | 'event' | 'exam' | 'task' | 'clear_all_lectures';
  label: string;
  detail?: string;
}

export interface WorkspaceUndoSnapshot {
  id: string;
  createdAt: string;
  label: string;
  planner: PlannerPersistedState;
  subjects: Subject[];
  lectures: DbLectureItem[];
  exams: ExamItem[];
  tasks: TaskItem[];
  flashcards: Flashcard[];
}

export interface AiExecutionReport {
  actions: AiExecutedAction[];
  failedReasons: string[];
  summaryText: string;
  hasAnyChange: boolean;
  snapshotId: string | null;
}

const UNDO_SNAPSHOT_STORAGE_KEY = 'smax_ai_last_undo_snapshot_v1';
let memoryUndoSnapshot: WorkspaceUndoSnapshot | null = null;

function cloneDeep<T>(val: T): T {
  return JSON.parse(JSON.stringify(val)) as T;
}

export function saveLastWorkspaceUndoSnapshot(snapshot: WorkspaceUndoSnapshot): void {
  memoryUndoSnapshot = cloneDeep(snapshot);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(UNDO_SNAPSHOT_STORAGE_KEY, JSON.stringify(memoryUndoSnapshot));
    }
  } catch {
    // ignore storage quota errors; memory snapshot remains available
  }
}

export function getLastWorkspaceUndoSnapshot(): WorkspaceUndoSnapshot | null {
  if (memoryUndoSnapshot) return cloneDeep(memoryUndoSnapshot);
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(UNDO_SNAPSHOT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as WorkspaceUndoSnapshot;
        if (parsed && parsed.planner && parsed.id) {
          memoryUndoSnapshot = parsed;
          return cloneDeep(parsed);
        }
      }
    }
  } catch {
    // ignore malformed storage
  }
  return null;
}

export function clearLastWorkspaceUndoSnapshot(): void {
  memoryUndoSnapshot = null;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(UNDO_SNAPSHOT_STORAGE_KEY);
    }
  } catch {
    // ignore
  }
}

export async function captureWorkspaceUndoSnapshot(label: string): Promise<WorkspaceUndoSnapshot> {
  const todayIso = getLocalIsoDate(0).iso;
  const planner = await loadTasksTabPlannerState(todayIso);
  let subjects: Subject[] = [];
  let lectures: DbLectureItem[] = [];
  let exams: ExamItem[] = [];
  let tasks: TaskItem[] = [];
  let flashcards: Flashcard[] = [];
  try {
    [subjects, lectures, exams, tasks, flashcards] = await Promise.all([
      getAllEntities<Subject>('subjects', false),
      getAllEntities<DbLectureItem>('lectures', false),
      getAllEntities<ExamItem>('exams', false),
      getAllEntities<TaskItem>('tasks', false),
      getAllEntities<Flashcard>('flashcards', false),
    ]);
  } catch {
    // Outside browser IndexedDB context (e.g. unit tests)
  }
  return {
    id: `undo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    createdAt: nowIsoUtc(),
    label,
    planner: cloneDeep(planner),
    subjects: cloneDeep(subjects),
    lectures: cloneDeep(lectures),
    exams: cloneDeep(exams),
    tasks: cloneDeep(tasks),
    flashcards: cloneDeep(flashcards),
  };
}

export async function undoLastWorkspaceAction(
  targetSnapshotId?: string
): Promise<{ ok: boolean; messageAr: string; messageEn: string }> {
  const snap = getLastWorkspaceUndoSnapshot();
  if (!snap || (targetSnapshotId && snap.id !== targetSnapshotId)) {
    return {
      ok: false,
      messageAr: 'لا توجد لقطة سابقة متاحة للتراجع عنها حالياً.',
      messageEn: 'No previous snapshot is available to undo right now.',
    };
  }

  await saveTasksTabPlannerState(cloneDeep(snap.planner));

  try {
    const restoreStore = async <T extends { id: string }>(
      storeName: 'subjects' | 'lectures' | 'exams' | 'tasks' | 'flashcards',
      savedRows: T[]
    ) => {
      const currentRows = await getAllEntities<T & { id: string; createdAt: string; updatedAt: string; deviceId: string; rev: number }>(
        storeName,
        false
      );
      const savedIds = new Set(savedRows.map((r) => r.id));
      for (const cur of currentRows) {
        if (!savedIds.has(cur.id)) {
          await hardDeleteEntity(storeName, cur.id);
        }
      }
      for (const row of savedRows) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await saveEntity(storeName, { ...(row as any), deletedAt: null });
      }
    };

    await restoreStore('subjects', snap.subjects);
    await restoreStore('lectures', snap.lectures);
    await restoreStore('exams', snap.exams);
    await restoreStore('tasks', snap.tasks);
    await restoreStore('flashcards', snap.flashcards);
  } catch {
    // Planner state is already restored even if IndexedDB store wasn't available
  }

  clearLastWorkspaceUndoSnapshot();

  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event(DATA_UPDATED_EVENT));
    }
  } catch {
    // ignore outside browser
  }

  return {
    ok: true,
    messageAr: 'تم التراجع عن آخر عملية واستعادة البيانات السابقة بنجاح.',
    messageEn: 'Reverted the last action and restored previous workspace data.',
  };
}

export function extractPendingDeletions(
  calls: UnifiedAiToolCall[],
  plannerState: PlannerPersistedState,
  handlers: Pick<UnifiedWorkspaceHandlers, 'subjects' | 'lectures' | 'exams' | 'tasks'>
): PendingDeletionItem[] {
  const items: PendingDeletionItem[] = [];
  const seen = new Set<string>();
  const pushUnique = (item: PendingDeletionItem) => {
    const key = `${item.kind}:${item.label}:${item.detail ?? ''}`;
    if (seen.has(key)) return;
    seen.add(key);
    items.push(item);
  };

  const activePlan =
    plannerState.plans.find((p) => p.id === plannerState.activePlanId) ?? plannerState.plans[0] ?? null;

  for (const call of calls) {
    const args = call.args ?? {};

    if (call.name === 'manage_study_plan' && Boolean(args.clearLectures || args.clearExisting)) {
      const targetPlan =
        typeof args.title === 'string' && args.title.trim()
          ? plannerState.plans.find((p) => {
              const normTarget = normalizeArabicText(String(args.title));
              const normP = normalizeArabicText(p.title);
              return normP === normTarget || normP.includes(normTarget) || normTarget.includes(normP);
            }) ?? activePlan
          : activePlan;
      const count = targetPlan?.lectures.length ?? 0;
      if (count > 0) {
        pushUnique({
          kind: 'clear_all_lectures',
          label: `مسح جميع المحاضرات (${count})`,
          detail: targetPlan?.title,
        });
      }
    }

    if (call.name === 'manage_subjects') {
      const ops = Array.isArray(args.operations) ? args.operations : [];
      for (const raw of ops) {
        if (!raw || typeof raw !== 'object') continue;
        const rec = raw as Record<string, unknown>;
        if (rec.op !== 'delete') continue;
        const name = String(rec.matchName ?? rec.name ?? '').trim();
        if (!name) continue;
        const norm = normalizeArabicText(name);
        const matched = handlers.subjects.find(
          (s) =>
            normalizeArabicText(s.name) === norm ||
            normalizeArabicText(s.name).includes(norm)
        );
        const label = matched?.name ?? name;
        const linkedLectures =
          activePlan?.lectures.filter((l) => normalizeArabicText(l.subjectName) === normalizeArabicText(label))
            .length ?? 0;
        pushUnique({
          kind: 'subject',
          label: `مادة: ${label}`,
          detail: linkedLectures > 0 ? `ومرتبط بها ${linkedLectures} محاضرة في الجدول` : undefined,
        });
      }
    }

    if (call.name === 'manage_lectures') {
      if (args.clearExisting === true) {
        const count = activePlan?.lectures.length ?? handlers.lectures?.length ?? 0;
        if (count > 0) {
          pushUnique({
            kind: 'clear_all_lectures',
            label: `مسح جميع المحاضرات (${count})`,
            detail: activePlan?.title,
          });
        }
      }
      const ops = Array.isArray(args.operations) ? args.operations : [];
      for (const raw of ops) {
        if (!raw || typeof raw !== 'object') continue;
        const rec = raw as Record<string, unknown>;
        const op = typeof rec.op === 'string' ? rec.op.trim().toLowerCase() : 'add';
        if (op === 'clear_all') {
          const matchSubRaw = String(rec.matchSubjectName ?? '').trim();
          if (!matchSubRaw) {
            const count = activePlan?.lectures.length ?? handlers.lectures?.length ?? 0;
            if (count > 0) {
              pushUnique({
                kind: 'clear_all_lectures',
                label: `مسح جميع المحاضرات (${count})`,
                detail: activePlan?.title,
              });
            }
          } else {
            const normSub = normalizeArabicText(matchSubRaw);
            const matchedLecs = (activePlan?.lectures ?? []).filter((l) =>
              normalizeArabicText(l.subjectName).includes(normSub)
            );
            for (const lec of matchedLecs) {
              pushUnique({
                kind: 'lecture',
                label: `محاضرة: ${lec.subjectName}`,
                detail: `${lec.day} ${lec.startTime}–${lec.endTime}`,
              });
            }
          }
        } else if (op === 'delete') {
          const targetId = typeof rec.lectureId === 'string' ? rec.lectureId.trim() : '';
          const matchSubRaw = String(rec.matchSubjectName ?? rec.subjectName ?? '').trim();
          const normSub = matchSubRaw ? normalizeArabicText(matchSubRaw) : '';
          const hasMatchDay =
            rec.matchDayOfWeek !== undefined ||
            rec.matchDayNameAr !== undefined ||
            rec.dayOfWeek !== undefined ||
            rec.dayNameAr !== undefined;
          const matchDayLabel = hasMatchDay
            ? resolveDayOfWeekAndLabel(
                rec.matchDayNameAr ?? rec.matchDayOfWeek ?? rec.dayNameAr ?? rec.dayOfWeek
              ).dayLabelAr
            : '';
          const matchStart =
            typeof rec.matchStartTime === 'string' && rec.matchStartTime.trim()
              ? normalizeTime24(rec.matchStartTime)
              : '';
          const matchedLecs = (activePlan?.lectures ?? []).filter((lec) => {
            if (targetId && lec.id === targetId) return true;
            if (targetId && lec.id !== targetId) return false;
            const subOk =
              !normSub ||
              normalizeArabicText(lec.subjectName) === normSub ||
              normalizeArabicText(lec.subjectName).includes(normSub) ||
              normSub.includes(normalizeArabicText(lec.subjectName));
            const dayOk = !matchDayLabel || normalizeArabicText(lec.day) === normalizeArabicText(matchDayLabel);
            const timeOk = !matchStart || lec.startTime === matchStart;
            return (Boolean(normSub) || Boolean(matchDayLabel) || Boolean(matchStart)) && subOk && dayOk && timeOk;
          });
          if (matchedLecs.length > 0) {
            for (const lec of matchedLecs) {
              pushUnique({
                kind: 'lecture',
                label: `محاضرة: ${lec.subjectName}`,
                detail: `${lec.day} ${lec.startTime}–${lec.endTime}`,
              });
            }
          } else if (matchSubRaw) {
            pushUnique({
              kind: 'lecture',
              label: `محاضرة: ${matchSubRaw}`,
              detail: matchDayLabel || undefined,
            });
          }
        }
      }
    }

    if (call.name === 'manage_calendar_events') {
      const ops = Array.isArray(args.operations) ? args.operations : [];
      for (const raw of ops) {
        if (!raw || typeof raw !== 'object') continue;
        const rec = raw as Record<string, unknown>;
        if (rec.op !== 'delete') continue;
        const targetId = typeof rec.eventId === 'string' ? rec.eventId.trim() : '';
        const matchTitleRaw = String(rec.matchTitle ?? rec.title ?? '').trim();
        const normTitle = matchTitleRaw ? normalizeArabicText(matchTitleRaw) : '';
        const matchDate =
          typeof rec.matchDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rec.matchDate.trim())
            ? rec.matchDate.trim()
            : typeof rec.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rec.startDate.trim())
              ? rec.startDate.trim()
              : '';
        const matchedEvents = plannerState.events.filter((ev) => {
          if (targetId && ev.id === targetId) return true;
          if (targetId && ev.id !== targetId) return false;
          const titleOk =
            !normTitle ||
            normalizeArabicText(ev.title) === normTitle ||
            normalizeArabicText(ev.title).includes(normTitle) ||
            normTitle.includes(normalizeArabicText(ev.title)) ||
            (ev.subjectName ? normalizeArabicText(ev.subjectName).includes(normTitle) : false);
          const dateOk = !matchDate || ev.startDate === matchDate;
          return (Boolean(normTitle) || Boolean(matchDate)) && titleOk && dateOk;
        });
        if (matchedEvents.length > 0) {
          for (const ev of matchedEvents) {
            pushUnique({
              kind: ev.type === 'exam' ? 'exam' : ev.type === 'assignment' ? 'task' : 'event',
              label:
                ev.type === 'exam'
                  ? `اختبار: ${ev.title}`
                  : ev.type === 'assignment'
                    ? `مهمة: ${ev.title}`
                    : `حدث: ${ev.title}`,
              detail: ev.startDate,
            });
          }
        } else if (matchTitleRaw) {
          pushUnique({
            kind: rec.type === 'exam' ? 'exam' : rec.type === 'assignment' ? 'task' : 'event',
            label: `حدث: ${matchTitleRaw}`,
            detail: matchDate || undefined,
          });
        }
      }
    }
  }

  return items;
}

export interface PendingLectureConflict {
  candidateSubject: string;
  candidateDay: string;
  candidateStart: string;
  candidateEnd: string;
  candidateGroup?: string;
  conflictsWith: Array<{
    subjectName: string;
    day: string;
    startTime: string;
    endTime: string;
    group?: string;
  }>;
}

export function extractPendingLectureConflicts(
  calls: UnifiedAiToolCall[],
  plannerState: PlannerPersistedState
): PendingLectureConflict[] {
  const activePlan =
    plannerState.plans.find((p) => p.id === plannerState.activePlanId) ?? plannerState.plans[0] ?? null;
  const workingLectures: PlannerLectureItem[] = activePlan ? [...activePlan.lectures] : [];
  const conflicts: PendingLectureConflict[] = [];

  for (const call of calls) {
    if (call.name !== 'add_schedule_lectures' && call.name !== 'manage_lectures') continue;
    const args = call.args ?? {};
    if (args.clearExisting === true) {
      workingLectures.length = 0;
    }
    const list =
      call.name === 'add_schedule_lectures'
        ? Array.isArray(args.lectures)
          ? args.lectures.map((l) => ({ ...(l as Record<string, unknown>), op: 'add' }))
          : []
        : Array.isArray(args.operations)
          ? args.operations
          : [];

    for (const raw of list) {
      if (!raw || typeof raw !== 'object') continue;
      const rec = raw as Record<string, unknown>;
      const rawOp = typeof rec.op === 'string' ? rec.op.trim().toLowerCase() : 'add';
      if (rawOp === 'clear_all') {
        const matchSub = String(rec.matchSubjectName ?? '').trim();
        if (!matchSub) {
          workingLectures.length = 0;
        }
        continue;
      }
      if (rawOp === 'delete') continue;

      const subjectName = String(rec.subjectName ?? rec.matchSubjectName ?? '').trim();
      if (!subjectName) continue;
      const { dayLabelAr } = resolveDayOfWeekAndLabel(rec.dayNameAr ?? rec.day ?? rec.dayOfWeek, 0);
      const startTime = normalizeTime24(rec.startTime, '08:00');
      const endTime = normalizeTime24(rec.endTime, '09:30');
      const room = typeof rec.room === 'string' && rec.room.trim() ? rec.room.trim() : undefined;
      const group = typeof rec.group === 'string' && rec.group.trim() ? rec.group.trim() : undefined;
      const candidate = { subjectName, day: dayLabelAr, startTime, endTime, room, group };

      if (rawOp === 'add' && isDuplicateLecture(workingLectures, candidate)) {
        continue;
      }

      let excludeId: string | undefined;
      if (rawOp === 'update') {
        const targetId = typeof rec.lectureId === 'string' ? rec.lectureId.trim() : '';
        const normSub = normalizeArabicText(String(rec.matchSubjectName ?? rec.subjectName ?? ''));
        const existingMatch = workingLectures.find(
          (l) =>
            (targetId && l.id === targetId) ||
            (!targetId && normSub && normalizeArabicText(l.subjectName).includes(normSub))
        );
        excludeId = existingMatch?.id;
      }

      const hits = findLectureConflicts(workingLectures, candidate, excludeId);
      if (hits.length > 0) {
        conflicts.push({
          candidateSubject: subjectName,
          candidateDay: dayLabelAr,
          candidateStart: startTime,
          candidateEnd: endTime,
          candidateGroup: group,
          conflictsWith: hits.map((h) => ({
            subjectName: h.subjectName,
            day: h.day,
            startTime: h.startTime,
            endTime: h.endTime,
            group: h.group,
          })),
        });
      }

      if (rawOp === 'add') {
        workingLectures.push({ id: `tmp-${workingLectures.length}`, ...candidate });
      }
    }
  }

  return conflicts;
}

export function buildExecutionSummaryReport(
  actions: AiExecutedAction[],
  failedReasons: string[],
  language: 'ar' | 'en'
): string {
  const isAr = language === 'ar';
  const successActions = actions.filter((a) => !a.failed && a.op !== 'fail');
  const lines: string[] = [];

  if (successActions.length > 0) {
    lines.push(isAr ? '**ملخص التنفيذ الفعلي:**' : '**Verified Execution Summary:**');
    for (const act of successActions) {
      const detailStr =
        act.details && act.details.length > 0 ? ` (${act.details.join('، ')})` : '';
      lines.push(`- ${act.summary}${detailStr}`);
    }
  }

  if (failedReasons.length > 0) {
    lines.push(
      isAr
        ? '**عمليات لم تُنفّذ أو فشلت:**'
        : '**Operations that failed or were skipped:**'
    );
    for (const reason of failedReasons) {
      lines.push(`- ${reason}`);
    }
  }

  if (lines.length === 0) {
    return isAr
      ? 'لم يتم تنفيذ أي تغييرات فعلية على البيانات.'
      : 'No actual changes were applied to your workspace data.';
  }

  return lines.join('\n');
}

export function orderWorkspaceToolCalls(calls: UnifiedAiToolCall[]): UnifiedAiToolCall[] {
  const priority = (name: UnifiedAiToolCall['name']): number =>
    name === 'manage_study_plan' ? 0 : 1;
  return calls
    .map((call, idx) => ({ call, idx }))
    .sort((a, b) => priority(a.call.name) - priority(b.call.name) || a.idx - b.idx)
    .map((entry) => entry.call);
}

export function applyPlannerToolCallsPure(
  initialState: PlannerPersistedState,
  calls: UnifiedAiToolCall[],
  todayIso: string
): {
  nextState: PlannerPersistedState;
  metrics: PlannerTransformMetrics;
} {
  let plans: PlannerStudyPlan[] = Array.isArray(initialState.plans)
    ? initialState.plans.map((p) => ({
        ...p,
        weeklyOffDays: [...(p.weeklyOffDays || [])],
        lectures: (p.lectures || []).map((l) => ({ ...l })),
      }))
    : [];
  let activePlanId = plans.some((p) => p.id === initialState.activePlanId)
    ? initialState.activePlanId
    : plans[0]?.id || '';
  let events: PlannerTimelineEvent[] = (initialState.events || []).map((e) => ({ ...e }));

  const metrics: PlannerTransformMetrics = {
    lecturesAdded: [],
    lecturesUpdated: [],
    lecturesDeleted: [],
    eventsAdded: [],
    eventsUpdated: [],
    eventsDeleted: [],
    subjectsRenamed: [],
    subjectsDeleted: [],
    planChanges: [],
    offDaysRemoved: [],
    failed: [],
  };

  const getActivePlan = (): PlannerStudyPlan | null => {
    if (plans.length === 0) return null;
    const found = plans.find((p) => p.id === activePlanId);
    if (found) return found;
    activePlanId = plans[0].id;
    return plans[0];
  };

  const ensureActivePlan = (): PlannerStudyPlan => {
    const existing = getActivePlan();
    if (existing) return existing;
    const created: PlannerStudyPlan = {
      id: makeId('plan'),
      title: 'خطة الفصل',
      startDate: todayIso,
      endDate: getLocalIsoDate(110).iso,
      weeklyOffDays: [],
      theme: 'default',
      lectures: [],
    };
    plans = [created];
    activePlanId = created.id;
    metrics.planChanges.push(`إنشاء خطة: ${created.title}`);
    return created;
  };

  let uidCounter = 1;
  const makeId = (prefix: string) =>
    `${prefix}-${Date.now()}-${uidCounter++}-${Math.random().toString(36).slice(2, 5)}`;

  const orderedCalls = orderWorkspaceToolCalls(calls);

  for (const call of orderedCalls) {
    const args = call.args ?? {};

    // 1. Study Plan Management
    if (call.name === 'manage_study_plan') {
      const rawOp = typeof args.op === 'string' ? args.op.trim().toLowerCase() : '';
      const op: 'add' | 'switch' | 'update' =
        rawOp === 'add' || rawOp === 'create' || rawOp === 'new'
          ? 'add'
          : rawOp === 'switch' ||
              rawOp === 'activate' ||
              rawOp === 'set_active' ||
              rawOp === 'enable' ||
              rawOp === 'select'
            ? 'switch'
            : 'update';

      const parsedOffDays = Array.isArray(args.weeklyOffDays)
        ? Array.from(
            new Set(
              args.weeklyOffDays
                .map((d) => resolveDayOfWeekAndLabel(d).dayOfWeek)
                .filter((n) => Number.isFinite(n))
            )
          )
        : null;
      const parsedTheme: PlannerStudyPlan['theme'] | null =
        args.theme === 'emerald' || args.theme === 'indigo' || args.theme === 'amber' || args.theme === 'default'
          ? args.theme
          : null;
      const shouldClearLectures = Boolean(args.clearLectures || args.clearExisting);

      if (op === 'switch') {
        const targetId = typeof args.planId === 'string' ? args.planId.trim() : '';
        const rawTitle = typeof args.title === 'string' ? args.title.trim() : '';
        const targetTitle = rawTitle ? normalizeArabicText(rawTitle) : '';
        const matched = plans.find((p) => {
          if (targetId && p.id === targetId) return true;
          if (!targetTitle) return false;
          const pNorm = normalizeArabicText(p.title);
          return pNorm === targetTitle || pNorm.includes(targetTitle) || targetTitle.includes(pNorm);
        });
        if (matched) {
          activePlanId = matched.id;
          if (typeof args.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(args.startDate.trim())) {
            matched.startDate = args.startDate.trim();
          }
          if (typeof args.endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(args.endDate.trim())) {
            matched.endDate = args.endDate.trim();
          }
          if (parsedOffDays) matched.weeklyOffDays = parsedOffDays;
          if (parsedTheme) matched.theme = parsedTheme;
          if (shouldClearLectures && matched.lectures.length > 0) {
            metrics.lecturesDeleted.push(...matched.lectures.map((l) => `${l.subjectName} (${l.day})`));
            matched.lectures = [];
          }
          metrics.planChanges.push(`تفعيل خطة: ${matched.title}`);
        } else if (rawTitle) {
          // If the requested plan does not exist yet (e.g. "فعّل خطة الميكانيك"), create & activate it
          const startDate = normalizeIsoDate(args.startDate, todayIso);
          const defaultEnd = getLocalIsoDate(110).iso;
          const endDate = normalizeIsoDate(args.endDate, defaultEnd);
          const newPlan: PlannerStudyPlan = {
            id: makeId('plan'),
            title: rawTitle,
            startDate,
            endDate,
            weeklyOffDays: parsedOffDays ?? [],
            theme: parsedTheme ?? 'default',
            lectures: [],
          };
          plans = [newPlan, ...plans];
          activePlanId = newPlan.id;
          metrics.planChanges.push(`إنشاء وتفعيل خطة: ${rawTitle}`);
        }
      } else if (op === 'add') {
        const title = typeof args.title === 'string' && args.title.trim() ? args.title.trim() : 'خطة دراسية جديدة';
        const startDate = normalizeIsoDate(args.startDate, todayIso);
        const defaultEnd = getLocalIsoDate(110).iso;
        const endDate = normalizeIsoDate(args.endDate, defaultEnd);
        const newPlan: PlannerStudyPlan = {
          id: makeId('plan'),
          title,
          startDate,
          endDate,
          weeklyOffDays: parsedOffDays ?? [],
          theme: parsedTheme ?? 'default',
          lectures: [],
        };
        plans = [newPlan, ...plans];
        activePlanId = newPlan.id;
        metrics.planChanges.push(`إنشاء خطة: ${title}`);
      } else {
        const hasPlanFields =
          (typeof args.title === 'string' && Boolean(args.title.trim())) ||
          (typeof args.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(args.startDate.trim())) ||
          (typeof args.endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(args.endDate.trim())) ||
          Boolean(parsedOffDays) ||
          Boolean(parsedTheme) ||
          shouldClearLectures;
        const active = getActivePlan() ?? (hasPlanFields ? ensureActivePlan() : null);
        if (active) {
          if (typeof args.title === 'string' && args.title.trim()) {
            active.title = args.title.trim();
          }
          if (typeof args.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(args.startDate.trim())) {
            active.startDate = args.startDate.trim();
          }
          if (typeof args.endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(args.endDate.trim())) {
            active.endDate = args.endDate.trim();
          }
          if (parsedOffDays) {
            active.weeklyOffDays = parsedOffDays;
          }
          if (parsedTheme) {
            active.theme = parsedTheme;
          }
          if (shouldClearLectures && active.lectures.length > 0) {
            metrics.lecturesDeleted.push(...active.lectures.map((l) => `${l.subjectName} (${l.day})`));
            active.lectures = [];
          }
          metrics.planChanges.push(`تحديث الخطة: ${active.title}`);
        }
      }
    }

    // 2. Subject Management (sync names/deletions into Planner lectures & events)
    if (call.name === 'manage_subjects') {
      const ops = Array.isArray(args.operations) ? args.operations : [];
      for (const rawOp of ops) {
        if (!rawOp || typeof rawOp !== 'object') continue;
        const rec = rawOp as Record<string, unknown>;
        const op = rec.op === 'update' || rec.op === 'delete' ? rec.op : 'add';
        const oldName =
          typeof rec.matchName === 'string' && rec.matchName.trim()
            ? rec.matchName.trim()
            : typeof rec.name === 'string'
              ? rec.name.trim()
              : '';
        const newName =
          typeof rec.newName === 'string' && rec.newName.trim()
            ? rec.newName.trim()
            : typeof rec.matchName === 'string' && typeof rec.name === 'string'
              ? rec.name.trim()
              : '';

        if (op === 'update' && oldName && newName) {
          const normOld = normalizeArabicText(oldName);
          for (const plan of plans) {
            plan.lectures = plan.lectures.map((lec) =>
              normalizeArabicText(lec.subjectName) === normOld ||
              normalizeArabicText(lec.subjectName).includes(normOld)
                ? { ...lec, subjectName: newName }
                : lec
            );
          }
          events = events.map((ev) =>
            ev.subjectName && normalizeArabicText(ev.subjectName) === normOld
              ? { ...ev, subjectName: newName }
              : ev
          );
          metrics.subjectsRenamed.push({ from: oldName, to: newName });
        } else if (op === 'delete' && oldName) {
          const normOld = normalizeArabicText(oldName);
          const active = getActivePlan();
          if (active) {
            active.lectures = active.lectures.filter(
              (lec) => normalizeArabicText(lec.subjectName) !== normOld
            );
          }
          metrics.subjectsDeleted.push(oldName);
        }
      }
    }

    // 3. Lectures Management (full CRUD + legacy add_schedule_lectures)
    if (call.name === 'manage_lectures' || call.name === 'add_schedule_lectures') {
      const items =
        call.name === 'add_schedule_lectures'
          ? Array.isArray(args.lectures)
            ? args.lectures.map((l) => ({ ...(l as Record<string, unknown>), op: 'add' }))
            : []
          : Array.isArray(args.operations)
            ? args.operations
            : [];

      if (args.clearExisting === true) {
        const active = getActivePlan();
        if (active && active.lectures.length > 0) {
          metrics.lecturesDeleted.push(...active.lectures.map((l) => `${l.subjectName} (${l.day})`));
          active.lectures = [];
        }
      }

      for (const rawItem of items) {
        if (!rawItem || typeof rawItem !== 'object') continue;
        const rec = rawItem as Record<string, unknown>;
        const rawLecOp = typeof rec.op === 'string' ? rec.op.trim().toLowerCase() : 'add';
        const op =
          rawLecOp === 'clear_all'
            ? 'clear_all'
            : rawLecOp === 'update'
              ? 'update'
              : rawLecOp === 'delete'
                ? 'delete'
                : 'add';

        if (op === 'clear_all') {
          const active = getActivePlan();
          if (!active) continue;
          const matchSubRaw =
            typeof rec.matchSubjectName === 'string' && rec.matchSubjectName.trim()
              ? rec.matchSubjectName.trim()
              : '';
          if (!matchSubRaw) {
            if (active.lectures.length > 0) {
              metrics.lecturesDeleted.push(...active.lectures.map((l) => `${l.subjectName} (${l.day})`));
              active.lectures = [];
            }
          } else {
            const normSub = normalizeArabicText(matchSubRaw);
            const removed: string[] = [];
            active.lectures = active.lectures.filter((lec) => {
              const hit = normalizeArabicText(lec.subjectName).includes(normSub);
              if (hit) removed.push(`${lec.subjectName} (${lec.day})`);
              return !hit;
            });
            metrics.lecturesDeleted.push(...removed);
          }
          continue;
        }

        if (op === 'add') {
          const subjectName = typeof rec.subjectName === 'string' ? rec.subjectName.trim() : '';
          if (!subjectName) continue;
          const active = ensureActivePlan();
          const { dayLabelAr } = resolveDayOfWeekAndLabel(rec.dayNameAr ?? rec.day ?? rec.dayOfWeek, 0);
          const startTime = normalizeTime24(rec.startTime, '08:00');
          const endTime = normalizeTime24(rec.endTime, '09:30');
          const room = typeof rec.room === 'string' && rec.room.trim() ? rec.room.trim() : undefined;
          const instructor =
            typeof rec.instructor === 'string' && rec.instructor.trim()
              ? rec.instructor.trim()
              : undefined;
          const group =
            typeof rec.group === 'string' && rec.group.trim() ? rec.group.trim() : undefined;
          const normSub = normalizeArabicText(subjectName);
          const normDay = normalizeArabicText(dayLabelAr);
          const candidateMeta = { subjectName, room, group };
          const existingIdx = active.lectures.findIndex(
            (existing) =>
              normalizeArabicText(existing.subjectName) === normSub &&
              normalizeArabicText(existing.day) === normDay &&
              existing.startTime === startTime &&
              existing.endTime === endTime &&
              !areLecturesDifferentGroups(existing, candidateMeta)
          );
          if (existingIdx >= 0) {
            const existing = active.lectures[existingIdx];
            active.lectures[existingIdx] = {
              ...existing,
              room: room ?? existing.room,
              instructor: mergeInstructorNames(existing.instructor, instructor),
              group: group ?? existing.group,
            };
          } else {
            const lec: PlannerLectureItem = {
              id: makeId('lec'),
              subjectName,
              day: dayLabelAr,
              startTime,
              endTime,
              room,
              instructor,
              group,
            };
            active.lectures.push(lec);
            const groupSuffix = lec.group ? ` [${lec.group}]` : '';
            metrics.lecturesAdded.push(`${lec.subjectName}${groupSuffix} (${lec.day})`);
          }
        } else {
          const active = getActivePlan();
          if (!active) continue;
          const targetId = typeof rec.lectureId === 'string' ? rec.lectureId.trim() : '';
          const matchSubRaw =
            typeof rec.matchSubjectName === 'string' && rec.matchSubjectName.trim()
              ? rec.matchSubjectName.trim()
              : typeof rec.subjectName === 'string' && op === 'delete'
                ? rec.subjectName.trim()
                : typeof rec.matchSubjectName === 'string'
                  ? rec.matchSubjectName.trim()
                  : '';
          const normSub = matchSubRaw ? normalizeArabicText(matchSubRaw) : '';
          const hasMatchDay =
            rec.matchDayOfWeek !== undefined || rec.matchDayNameAr !== undefined || (op === 'delete' && (rec.dayOfWeek !== undefined || rec.dayNameAr !== undefined));
          const matchDayLabel = hasMatchDay
            ? resolveDayOfWeekAndLabel(
                rec.matchDayNameAr ?? rec.matchDayOfWeek ?? rec.dayNameAr ?? rec.dayOfWeek
              ).dayLabelAr
            : '';
          const matchStart =
            typeof rec.matchStartTime === 'string' && rec.matchStartTime.trim()
              ? normalizeTime24(rec.matchStartTime)
              : '';

          const matchesLecture = (lec: PlannerLectureItem): boolean => {
            if (targetId && lec.id === targetId) return true;
            if (targetId && lec.id !== targetId) return false;
            const subOk =
              !normSub ||
              normalizeArabicText(lec.subjectName) === normSub ||
              normalizeArabicText(lec.subjectName).includes(normSub) ||
              normSub.includes(normalizeArabicText(lec.subjectName));
            const dayOk = !matchDayLabel || normalizeArabicText(lec.day) === normalizeArabicText(matchDayLabel);
            const timeOk = !matchStart || lec.startTime === matchStart;
            return (Boolean(normSub) || Boolean(matchDayLabel) || Boolean(matchStart)) && subOk && dayOk && timeOk;
          };

          if (op === 'update') {
            let matchedCount = 0;
            active.lectures = active.lectures.map((lec) => {
              if (!matchesLecture(lec)) return lec;
              matchedCount += 1;
              const nextDay =
                rec.dayNameAr !== undefined || rec.dayOfWeek !== undefined || rec.day !== undefined
                  ? resolveDayOfWeekAndLabel(rec.dayNameAr ?? rec.day ?? rec.dayOfWeek).dayLabelAr
                  : lec.day;
              const nextSub =
                typeof rec.subjectName === 'string' && rec.subjectName.trim()
                  ? rec.subjectName.trim()
                  : lec.subjectName;
              const updated: PlannerLectureItem = {
                ...lec,
                subjectName: nextSub,
                day: nextDay,
                startTime: rec.startTime ? normalizeTime24(rec.startTime, lec.startTime) : lec.startTime,
                endTime: rec.endTime ? normalizeTime24(rec.endTime, lec.endTime) : lec.endTime,
                room:
                  rec.room !== undefined
                    ? typeof rec.room === 'string' && rec.room.trim()
                      ? rec.room.trim()
                      : undefined
                    : lec.room,
                instructor:
                  rec.instructor !== undefined
                    ? typeof rec.instructor === 'string' && rec.instructor.trim()
                      ? mergeInstructorNames(lec.instructor, rec.instructor)
                      : lec.instructor
                    : lec.instructor,
                group:
                  rec.group !== undefined
                    ? typeof rec.group === 'string' && rec.group.trim()
                      ? rec.group.trim()
                      : undefined
                    : lec.group,
              };
              metrics.lecturesUpdated.push(`${updated.subjectName} (${updated.day})`);
              return updated;
            });

            // Fallback: if no match found when matchSubjectName was omitted or unmatched, check subjectName field
            if (matchedCount === 0 && typeof rec.subjectName === 'string' && rec.subjectName.trim() && !normSub) {
              const fallbackNorm = normalizeArabicText(rec.subjectName);
              active.lectures = active.lectures.map((lec) => {
                if (
                  normalizeArabicText(lec.subjectName).includes(fallbackNorm) &&
                  (!matchDayLabel || normalizeArabicText(lec.day) === normalizeArabicText(matchDayLabel))
                ) {
                  matchedCount += 1;
                  const nextDay =
                    rec.dayNameAr !== undefined || rec.dayOfWeek !== undefined
                      ? resolveDayOfWeekAndLabel(rec.dayNameAr ?? rec.dayOfWeek).dayLabelAr
                      : lec.day;
                  const updated = {
                    ...lec,
                    day: nextDay,
                    startTime: rec.startTime ? normalizeTime24(rec.startTime, lec.startTime) : lec.startTime,
                    endTime: rec.endTime ? normalizeTime24(rec.endTime, lec.endTime) : lec.endTime,
                    room: typeof rec.room === 'string' && rec.room.trim() ? rec.room.trim() : lec.room,
                    instructor:
                      typeof rec.instructor === 'string' && rec.instructor.trim()
                        ? mergeInstructorNames(lec.instructor, rec.instructor)
                        : lec.instructor,
                    group:
                      typeof rec.group === 'string' && rec.group.trim()
                        ? rec.group.trim()
                        : lec.group,
                  };
                  metrics.lecturesUpdated.push(`${updated.subjectName} (${updated.day})`);
                  return updated;
                }
                return lec;
              });
            }
            if (matchedCount === 0) {
              const label = matchSubRaw || (typeof rec.subjectName === 'string' ? rec.subjectName.trim() : '');
              metrics.failed.push(
                `لم يُعثر على محاضرة مطابقة لتعديلها${label ? `: ${label}` : ''}`
              );
            }
          } else {
            const beforeLen = active.lectures.length;
            const deletedTitles: string[] = [];
            active.lectures = active.lectures.filter((lec) => {
              const hit = matchesLecture(lec);
              if (hit) deletedTitles.push(`${lec.subjectName} (${lec.day})`);
              return !hit;
            });
            if (active.lectures.length < beforeLen) {
              metrics.lecturesDeleted.push(...deletedTitles);
            } else {
              metrics.failed.push(
                `لم يُعثر على محاضرة مطابقة لحذفها${matchSubRaw ? `: ${matchSubRaw}` : ''}`
              );
            }
          }
        }
      }
    }

    // 4. Calendar Events / Holidays / Occasions / Exams / Tasks (full CRUD + legacy add_exams / add_study_tasks)
    if (call.name === 'manage_calendar_events') {
      const ops = Array.isArray(args.operations) ? args.operations : [];
      const active = getActivePlan();

      for (const rawItem of ops) {
        if (!rawItem || typeof rawItem !== 'object') continue;
        const rec = rawItem as Record<string, unknown>;
        const op = rec.op === 'update' || rec.op === 'delete' ? rec.op : 'add';

        if (op === 'add') {
          const title = typeof rec.title === 'string' ? rec.title.trim() : '';
          if (!title) continue;
          const evType: PlannerTimelineEvent['type'] =
            rec.type === 'exam' ||
            rec.type === 'assignment' ||
            rec.type === 'occasion' ||
            rec.type === 'activity'
              ? rec.type
              : rec.isHoliday
                ? 'occasion'
                : 'occasion';
          const bgStyle: PlannerTimelineEvent['bgStyle'] =
            rec.bgStyle === 'ramadan' || rec.bgStyle === 'exams' || rec.bgStyle === 'holiday'
              ? rec.bgStyle
              : rec.isHoliday
                ? 'holiday'
                : evType === 'exam'
                  ? 'exams'
                  : 'none';
          const customBg = resolveColorToCardBackground(rec.color, bgStyle, evType);
          const startDate = normalizeIsoDate(rec.startDate, todayIso);
          const endDate =
            typeof rec.endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rec.endDate.trim())
              ? rec.endDate.trim()
              : undefined;

          const newEv: PlannerTimelineEvent = {
            id: makeId('ev'),
            type: evType,
            title,
            subjectName:
              typeof rec.subjectName === 'string' && rec.subjectName.trim()
                ? rec.subjectName.trim()
                : undefined,
            startDate,
            endDate,
            completed: Boolean(rec.completed),
            bgStyle,
            customBg,
            examTime:
              evType === 'exam' && rec.time ? normalizeTime24(rec.time, '09:00') : undefined,
            difficulty:
              evType === 'exam'
                ? rec.difficulty === 'easy' || rec.difficulty === 'hard'
                  ? rec.difficulty
                  : 'medium'
                : undefined,
            notes: typeof rec.notes === 'string' && rec.notes.trim() ? rec.notes.trim() : undefined,
            scheduledTime:
              evType === 'assignment' || evType === 'activity'
                ? rec.time
                  ? normalizeTime24(rec.time, '17:00')
                  : undefined
                : undefined,
            priority:
              evType === 'assignment' || evType === 'activity'
                ? rec.priority === 'high' || rec.priority === 'low'
                  ? rec.priority
                  : 'medium'
                : undefined,
            estimatedMinutes:
              (evType === 'assignment' || evType === 'activity') &&
              typeof rec.estimatedMinutes === 'number' &&
              Number.isFinite(rec.estimatedMinutes)
                ? Math.max(5, Math.min(240, Math.round(rec.estimatedMinutes)))
                : undefined,
          };
          events.push(newEv);
          metrics.eventsAdded.push({ title: newEv.title, type: newEv.type });
        } else {
          const targetId = typeof rec.eventId === 'string' ? rec.eventId.trim() : '';
          const matchTitleRaw =
            typeof rec.matchTitle === 'string' && rec.matchTitle.trim()
              ? rec.matchTitle.trim()
              : typeof rec.title === 'string' && rec.title.trim()
                ? rec.title.trim()
                : '';
          const normTitle = matchTitleRaw ? normalizeArabicText(matchTitleRaw) : '';
          const matchDate =
            typeof rec.matchDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rec.matchDate.trim())
              ? rec.matchDate.trim()
              : op === 'delete' &&
                  typeof rec.startDate === 'string' &&
                  /^\d{4}-\d{2}-\d{2}$/.test(rec.startDate.trim())
                ? rec.startDate.trim()
                : '';

          const matchesEvent = (ev: PlannerTimelineEvent): boolean => {
            if (targetId && ev.id === targetId) return true;
            if (targetId && ev.id !== targetId) return false;
            const titleOk =
              !normTitle ||
              normalizeArabicText(ev.title) === normTitle ||
              normalizeArabicText(ev.title).includes(normTitle) ||
              normTitle.includes(normalizeArabicText(ev.title)) ||
              (ev.subjectName ? normalizeArabicText(ev.subjectName).includes(normTitle) : false);
            const dateOk =
              !matchDate ||
              ev.startDate === matchDate ||
              (Boolean(ev.endDate) && matchDate >= ev.startDate && matchDate <= (ev.endDate ?? ev.startDate));
            return (Boolean(normTitle) || Boolean(matchDate)) && titleOk && dateOk;
          };

          if (op === 'update') {
            let matchedEvents = 0;
            events = events.map((ev) => {
              if (!matchesEvent(ev)) return ev;
              matchedEvents += 1;
              const nextType: PlannerTimelineEvent['type'] =
                rec.type === 'exam' ||
                rec.type === 'assignment' ||
                rec.type === 'occasion' ||
                rec.type === 'activity'
                  ? rec.type
                  : ev.type;
              const nextBgStyle: PlannerTimelineEvent['bgStyle'] =
                rec.bgStyle === 'none' ||
                rec.bgStyle === 'ramadan' ||
                rec.bgStyle === 'exams' ||
                rec.bgStyle === 'holiday'
                  ? rec.bgStyle
                  : ev.bgStyle;
              const nextCustomBg =
                rec.color !== undefined
                  ? resolveColorToCardBackground(rec.color, nextBgStyle, nextType) ?? ev.customBg
                  : ev.customBg;
              const updated: PlannerTimelineEvent = {
                ...ev,
                type: nextType,
                title:
                  typeof rec.title === 'string' && rec.title.trim() ? rec.title.trim() : ev.title,
                subjectName:
                  rec.subjectName !== undefined
                    ? typeof rec.subjectName === 'string' && rec.subjectName.trim()
                      ? rec.subjectName.trim()
                      : undefined
                    : ev.subjectName,
                startDate: rec.startDate ? normalizeIsoDate(rec.startDate, ev.startDate) : ev.startDate,
                endDate:
                  rec.endDate !== undefined
                    ? typeof rec.endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rec.endDate.trim())
                      ? rec.endDate.trim()
                      : undefined
                    : ev.endDate,
                completed: typeof rec.completed === 'boolean' ? rec.completed : ev.completed,
                bgStyle: nextBgStyle,
                customBg: nextCustomBg,
              };
              metrics.eventsUpdated.push(updated.title);
              return updated;
            });
            if (matchedEvents === 0) {
              metrics.failed.push(
                `لم يُعثر على حدث مطابق لتعديله${matchTitleRaw ? `: ${matchTitleRaw}` : ''}`
              );
            }
          } else {
            const removed: string[] = [];
            events = events.filter((ev) => {
              const hit = matchesEvent(ev);
              if (hit) removed.push(ev.title);
              return !hit;
            });
            metrics.eventsDeleted.push(...removed);

            // Also support deleting a weekly off-day if a holiday/vacation on that weekday had no point event
            if (active && removed.length === 0 && (rec.isHoliday || normTitle.includes('اجاز') || normTitle.includes('عطل'))) {
              for (let dow = 0; dow < 7; dow++) {
                const arNorm = normalizeArabicText(DAY_NAMES_AR_JS[dow]);
                if (normTitle.includes(arNorm) && active.weeklyOffDays.includes(dow)) {
                  active.weeklyOffDays = active.weeklyOffDays.filter((d) => d !== dow);
                  metrics.offDaysRemoved.push(DAY_NAMES_AR_JS[dow]);
                }
              }
            } else if (removed.length === 0) {
              metrics.failed.push(
                `لم يُعثر على حدث مطابق لحذفه${matchTitleRaw ? `: ${matchTitleRaw}` : ''}`
              );
            }
          }
        }
      }
    }

    if (call.name === 'add_exams') {
      const list = Array.isArray(args.exams) ? args.exams : [];
      for (const raw of list) {
        if (!raw || typeof raw !== 'object') continue;
        const rec = raw as Record<string, unknown>;
        const subjectName = typeof rec.subjectName === 'string' ? rec.subjectName.trim() : '';
        if (!subjectName) continue;
        const ev: PlannerTimelineEvent = {
          id: makeId('ev'),
          type: 'exam',
          title: `اختبار ${subjectName}`,
          subjectName,
          startDate: normalizeIsoDate(rec.examDate, todayIso),
          examTime: normalizeTime24(rec.examTime, '09:00'),
          difficulty: rec.difficulty === 'easy' || rec.difficulty === 'hard' ? rec.difficulty : 'medium',
          notes: typeof rec.notes === 'string' ? rec.notes.trim() : undefined,
          completed: false,
          bgStyle: 'exams',
        };
        events.push(ev);
        metrics.eventsAdded.push({ title: ev.title, type: 'exam' });
      }
    }

    if (call.name === 'add_study_tasks') {
      const list = Array.isArray(args.tasks) ? args.tasks : [];
      for (const raw of list) {
        if (!raw || typeof raw !== 'object') continue;
        const rec = raw as Record<string, unknown>;
        const title = typeof rec.title === 'string' ? rec.title.trim() : '';
        if (!title) continue;
        const mins = Number(rec.estimatedMinutes);
        const ev: PlannerTimelineEvent = {
          id: makeId('ev'),
          type: 'assignment',
          title,
          subjectName:
            typeof rec.subjectName === 'string' && rec.subjectName.trim()
              ? rec.subjectName.trim()
              : undefined,
          startDate: normalizeIsoDate(rec.dueDate, todayIso),
          scheduledTime: normalizeTime24(rec.scheduledTime, '17:00'),
          estimatedMinutes: Number.isFinite(mins) && mins >= 5 ? Math.min(240, Math.round(mins)) : 45,
          priority: rec.priority === 'high' || rec.priority === 'low' ? rec.priority : 'medium',
          completed: false,
          bgStyle: 'none',
        };
        events.push(ev);
        metrics.eventsAdded.push({ title: ev.title, type: 'assignment' });
      }
    }

    if (call.name === 'build_exam_revision_plan') {
      const subjectName = typeof args.subjectName === 'string' ? args.subjectName.trim() : '';
      const examDate = typeof args.examDate === 'string' ? args.examDate.trim() : '';
      if (!subjectName || !/^\d{4}-\d{2}-\d{2}$/.test(examDate)) {
        metrics.failed.push(
          'تعذّر بناء خطة المراجعة: يرجى تحديد اسم المادة وتاريخ الاختبار (YYYY-MM-DD).'
        );
        continue;
      }
      const difficulty =
        args.difficulty === 'easy' || args.difficulty === 'hard' ? args.difficulty : 'medium';
      const dailyStudyMinutes =
        typeof args.dailyMinutes === 'number' && Number.isFinite(args.dailyMinutes)
          ? Math.max(30, Math.min(480, Math.round(args.dailyMinutes)))
          : 90;
      const activePlan = plans.find((p) => p.id === activePlanId) ?? plans[0] ?? null;
      const planResult = buildExamRevisionPlan({
        examTitle: subjectName,
        subjectName,
        examDate,
        todayIso,
        difficulty,
        dailyStudyMinutes,
        weeklyOffDays: activePlan?.weeklyOffDays ?? [],
        events,
        lectures: activePlan?.lectures ?? [],
        documents: [],
        language: 'ar',
      });
      if (!planResult.ok || planResult.days.length === 0) {
        metrics.failed.push(planResult.warning || 'لا توجد أيام متاحة لبناء خطة المراجعة.');
        continue;
      }
      for (const d of planResult.days) {
        const ev: PlannerTimelineEvent = {
          id: makeId('ev'),
          type: 'assignment',
          title: d.title,
          subjectName,
          startDate: d.dateIso,
          scheduledTime: '17:00',
          estimatedMinutes: d.estimatedMinutes,
          priority: d.phase === 'quick_review' ? 'high' : 'medium',
          completed: false,
          bgStyle: d.phase === 'quick_review' ? 'exams' : 'none',
          notes: d.notes,
        };
        events.push(ev);
        metrics.eventsAdded.push({ title: ev.title, type: 'assignment' });
      }
      if (planResult.warning) {
        metrics.failed.push(planResult.warning);
      }
    }
  }

  return {
    nextState: {
      plans,
      activePlanId,
      events,
    },
    metrics,
  };
}

export async function executeWorkspaceActionCallsDetailed(
  calls: UnifiedAiToolCall[],
  handlers: UnifiedWorkspaceHandlers,
  options: {
    language: 'ar' | 'en';
    activePdfContext?: ActivePdfContext | null;
    skipSnapshot?: boolean;
  }
): Promise<AiExecutionReport> {
  const isAr = options.language === 'ar';
  let snapshotId: string | null = null;
  if (!options.skipSnapshot && calls.length > 0) {
    try {
      const snap = await captureWorkspaceUndoSnapshot(
        isAr ? 'حالة ما قبل آخر عملية ذكاء اصطناعي' : 'State before last AI action'
      );
      saveLastWorkspaceUndoSnapshot(snap);
      snapshotId = snap.id;
    } catch {
      snapshotId = null;
    }
  }
  const todayIso = getLocalIsoDate(0).iso;
  const failedReasons: string[] = [];
  const localSubjectCache = new Map<string, Subject>(
    handlers.subjects.map((s) => [s.name.trim().toLowerCase(), s])
  );
  const newSubjectNames: string[] = [];

  async function resolveSubject(nameRaw: unknown, instructorRaw?: unknown): Promise<Subject | null> {
    if (typeof nameRaw !== 'string') return null;
    const clean = nameRaw.trim();
    if (!clean) return null;
    const instructor = typeof instructorRaw === 'string' ? instructorRaw.trim() : '';

    const maybeBackfillInstructor = async (existing: Subject): Promise<Subject> => {
      if (!instructor) return existing;
      const merged = mergeInstructorNames(existing.instructor, instructor) || '';
      if (!merged || merged === (existing.instructor || '').trim()) return existing;
      const updated: Subject = { ...existing, instructor: merged };
      if (handlers.updateSubject) {
        await handlers.updateSubject(updated);
      } else {
        await saveEntity<Subject>('subjects', updated);
      }
      localSubjectCache.set(existing.name.trim().toLowerCase(), updated);
      return updated;
    };

    const key = clean.toLowerCase();
    const cached = localSubjectCache.get(key);
    if (cached) return maybeBackfillInstructor(cached);

    const norm = normalizeArabicText(clean);
    for (const [, existing] of localSubjectCache.entries()) {
      const existingNorm = normalizeArabicText(existing.name);
      if (existingNorm === norm || existingNorm.includes(norm) || norm.includes(existingNorm)) {
        return maybeBackfillInstructor(existing);
      }
    }

    const { subject, created } = await handlers.ensureSubject(clean, instructor);
    localSubjectCache.set(subject.name.trim().toLowerCase(), subject);
    if (created) {
      newSubjectNames.push(subject.name);
    }
    return subject;
  }

  const orderedCalls = orderWorkspaceToolCalls(calls);

  // 1. Apply full CRUD on TasksTab planner IndexedDB store (smax_planner_db)
  const currentPlanner = await loadTasksTabPlannerState(todayIso);
  const { nextState: nextPlanner, metrics } = applyPlannerToolCallsPure(
    currentPlanner,
    orderedCalls,
    todayIso
  );
  await saveTasksTabPlannerState(nextPlanner);

  // 2. Mirror CRUD operations to smax_local_db (Home, Subjects, Library, Review)
  let addedSubjectsCount = 0;
  const addedSubjectDetails: string[] = [];
  let updatedSubjectsCount = 0;
  const updatedSubjectDetails: string[] = [];
  let deletedSubjectsCount = 0;
  const deletedSubjectDetails: string[] = [];
  let addedFlashcardsCount = 0;
  const flashcardDetails: string[] = [];
  const targetPlanId = nextPlanner.activePlanId || null;
  let workingLectures: DbLectureItem[] = [...(handlers.lectures ?? [])];

  const deleteLocalLecture = async (lectureId: string) => {
    if (handlers.deleteLecture) await handlers.deleteLecture(lectureId);
    else await softDeleteEntity('lectures', lectureId);
    workingLectures = workingLectures.filter((l) => l.id !== lectureId);
  };

  for (const call of orderedCalls) {
    const args = call.args ?? {};

    if (call.name === 'manage_study_plan' && Boolean(args.clearLectures || args.clearExisting)) {
      const toRemove = workingLectures.filter(
        (l) => !targetPlanId || !l.planId || l.planId === targetPlanId
      );
      for (const rem of toRemove) {
        await deleteLocalLecture(rem.id);
      }
    }

    if (call.name === 'add_subjects') {
      const list = Array.isArray(args.subjects) ? args.subjects : [];
      for (const item of list) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as Record<string, unknown>;
        const name = typeof rec.name === 'string' ? rec.name.trim() : '';
        if (!name) continue;
        const before = newSubjectNames.length;
        const sub = await resolveSubject(name, rec.instructor);
        if (sub && newSubjectNames.length > before) {
          addedSubjectsCount += 1;
          addedSubjectDetails.push(sub.name);
        }
      }
    }

    if (call.name === 'manage_subjects') {
      const ops = Array.isArray(args.operations) ? args.operations : [];
      for (const item of ops) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as Record<string, unknown>;
        const op = rec.op === 'update' || rec.op === 'delete' ? rec.op : 'add';
        const name = typeof rec.name === 'string' ? rec.name.trim() : '';
        if (!name) continue;

        if (op === 'add') {
          const before = newSubjectNames.length;
          const sub = await resolveSubject(name, rec.instructor);
          if (sub && newSubjectNames.length > before) {
            addedSubjectsCount += 1;
            addedSubjectDetails.push(sub.name);
          }
        } else if (op === 'update') {
          const normTarget = normalizeArabicText(name);
          const matched = handlers.subjects.find(
            (s) =>
              normalizeArabicText(s.name) === normTarget ||
              normalizeArabicText(s.name).includes(normTarget)
          );
          if (matched && handlers.updateSubject) {
            const newName =
              typeof rec.newName === 'string' && rec.newName.trim()
                ? rec.newName.trim()
                : matched.name;
            const nextInstructor =
              typeof rec.instructor === 'string' && rec.instructor.trim()
                ? mergeInstructorNames(matched.instructor, rec.instructor) || ''
                : matched.instructor;
            const updatedSubject: Subject = {
              ...matched,
              name: newName,
              instructor: nextInstructor,
            };
            await handlers.updateSubject(updatedSubject);
            localSubjectCache.set(matched.name.trim().toLowerCase(), updatedSubject);
            localSubjectCache.set(newName.trim().toLowerCase(), updatedSubject);
            updatedSubjectsCount += 1;
            updatedSubjectDetails.push(newName);
          } else if (!matched) {
            failedReasons.push(
              isAr ? `لم يُعثر على المادة لتعديلها: ${name}` : `Subject not found to update: ${name}`
            );
          }
        } else if (op === 'delete') {
          const normTarget = normalizeArabicText(name);
          const matched = handlers.subjects.find(
            (s) =>
              normalizeArabicText(s.name) === normTarget ||
              normalizeArabicText(s.name).includes(normTarget)
          );
          if (matched) {
            if (handlers.deleteSubject) {
              await handlers.deleteSubject(matched.id);
            } else {
              await softDeleteEntity('subjects', matched.id);
            }
            deletedSubjectsCount += 1;
            deletedSubjectDetails.push(matched.name);
          } else {
            failedReasons.push(
              isAr ? `لم يُعثر على المادة لحذفها: ${name}` : `Subject not found to delete: ${name}`
            );
          }
        }
      }
    }

    if (call.name === 'add_schedule_lectures' || call.name === 'manage_lectures') {
      // Lectures are persisted canonically inside smax_local_db by saveTasksTabPlannerState above.
      // Here we only ensure referenced subjects exist in the Subjects library.
      const list =
        call.name === 'add_schedule_lectures'
          ? Array.isArray(args.lectures)
            ? args.lectures.map((l) => ({ ...(l as Record<string, unknown>), op: 'add' }))
            : []
          : Array.isArray(args.operations)
            ? args.operations
            : [];

      for (const item of list) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as Record<string, unknown>;
        const rawLecOp = typeof rec.op === 'string' ? rec.op.trim().toLowerCase() : 'add';
        if (rawLecOp === 'add' || rawLecOp === 'update') {
          const subjectName = typeof rec.subjectName === 'string' ? rec.subjectName.trim() : '';
          if (subjectName) {
            const instructor = typeof rec.instructor === 'string' ? rec.instructor.trim() : '';
            await resolveSubject(subjectName, instructor);
          }
        }
      }
    }

    if (call.name === 'add_exams') {
      // Exams are persisted canonically in smax_local_db by saveTasksTabPlannerState above.
      const list = Array.isArray(args.exams) ? args.exams : [];
      for (const item of list) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as Record<string, unknown>;
        const subjectName = typeof rec.subjectName === 'string' ? rec.subjectName.trim() : '';
        if (subjectName) await resolveSubject(subjectName);
      }
    }

    if (call.name === 'add_study_tasks') {
      // Tasks are persisted canonically in smax_local_db by saveTasksTabPlannerState above.
      const list = Array.isArray(args.tasks) ? args.tasks : [];
      for (const item of list) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as Record<string, unknown>;
        if (typeof rec.subjectName === 'string' && rec.subjectName.trim()) {
          await resolveSubject(rec.subjectName);
        }
      }
    }

    if (call.name === 'manage_calendar_events') {
      // Calendar events/exams/tasks are persisted canonically in smax_local_db by saveTasksTabPlannerState above.
      const ops = Array.isArray(args.operations) ? args.operations : [];
      for (const item of ops) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as Record<string, unknown>;
        const op = rec.op === 'update' || rec.op === 'delete' ? rec.op : 'add';
        if (op === 'add' && (rec.type === 'exam' || rec.type === 'assignment')) {
          const subName =
            typeof rec.subjectName === 'string' && rec.subjectName.trim()
              ? rec.subjectName.trim()
              : rec.type === 'exam' && typeof rec.title === 'string'
                ? rec.title.trim()
                : '';
          if (subName) await resolveSubject(subName);
        }
      }
    }

    if (call.name === 'add_flashcards') {
      const list = Array.isArray(args.cards) ? args.cards : [];
      const now = nowIsoUtc();
      for (const item of list) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as Record<string, unknown>;
        const front = typeof rec.front === 'string' ? rec.front.trim() : '';
        const back = typeof rec.back === 'string' ? rec.back.trim() : '';
        if (!front || !back) continue;
        const subject = rec.subjectName ? await resolveSubject(rec.subjectName) : null;
        const docId =
          typeof rec.documentId === 'string' &&
          handlers.documents.some((d) => d.id === rec.documentId)
            ? rec.documentId
            : options.activePdfContext?.docId ?? null;
        const linkedDoc = docId ? handlers.documents.find((d) => d.id === docId) : null;
        const pageNum =
          typeof rec.page === 'number' && Number.isFinite(rec.page)
            ? Math.max(1, Math.round(rec.page))
            : options.activePdfContext?.page ?? null;

        await handlers.saveCard({
          subjectId: subject?.id ?? linkedDoc?.subjectId ?? null,
          documentId: docId,
          page: pageNum,
          front: front.slice(0, 800),
          back: back.slice(0, 1000),
          ease: 2.5,
          interval: 0,
          reps: 0,
          due: now,
        });
        addedFlashcardsCount += 1;
        flashcardDetails.push(front.slice(0, 50));
      }
    }
  }

  // 3. Dispatch real-time UI sync signal so TasksTab & App immediately reflect changes
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event(DATA_UPDATED_EVENT));
    }
  } catch {
    // ignore outside browser
  }

  // 4. Build concise confirmation summary cards
  const actions: AiExecutedAction[] = [];

  if (metrics.lecturesAdded.length > 0) {
    actions.push({
      kind: 'lectures_added',
      op: 'add',
      count: metrics.lecturesAdded.length,
      summary: isAr
        ? `تمت إضافة ${metrics.lecturesAdded.length} محاضرات إلى الجدول الأسبوعي`
        : `Added ${metrics.lecturesAdded.length} lectures to schedule`,
      targetTab: 'tasks',
      details: Array.from(new Set(metrics.lecturesAdded)).slice(0, 5),
    });
  }

  if (metrics.lecturesUpdated.length > 0) {
    actions.push({
      kind: 'lectures_updated',
      op: 'update',
      count: metrics.lecturesUpdated.length,
      summary: isAr
        ? `تم تعديل ${metrics.lecturesUpdated.length} محاضرات في الجدول`
        : `Updated ${metrics.lecturesUpdated.length} lectures`,
      targetTab: 'tasks',
      details: Array.from(new Set(metrics.lecturesUpdated)).slice(0, 5),
    });
  }

  if (metrics.lecturesDeleted.length > 0) {
    actions.push({
      kind: 'lectures_deleted',
      op: 'delete',
      count: metrics.lecturesDeleted.length,
      summary: isAr
        ? `تم حذف ${metrics.lecturesDeleted.length} محاضرات من الجدول`
        : `Deleted ${metrics.lecturesDeleted.length} lectures`,
      targetTab: 'tasks',
      details: Array.from(new Set(metrics.lecturesDeleted)).slice(0, 5),
    });
  }

  const addedExams = metrics.eventsAdded.filter((e) => e.type === 'exam');
  const addedTasks = metrics.eventsAdded.filter((e) => e.type === 'assignment');
  const addedOccasions = metrics.eventsAdded.filter(
    (e) => e.type === 'occasion' || e.type === 'activity'
  );

  if (addedExams.length > 0) {
    actions.push({
      kind: 'exams_added',
      op: 'add',
      count: addedExams.length,
      summary: isAr
        ? `تمت إضافة ${addedExams.length} اختبارات إلى المخطط`
        : `Added ${addedExams.length} exams`,
      targetTab: 'tasks',
      details: addedExams.map((e) => e.title).slice(0, 5),
    });
  }

  if (addedTasks.length > 0) {
    actions.push({
      kind: 'tasks_added',
      op: 'add',
      count: addedTasks.length,
      summary: isAr
        ? `تمت إضافة ${addedTasks.length} مهام وتكاليف للخطة`
        : `Added ${addedTasks.length} tasks`,
      targetTab: 'tasks',
      details: addedTasks.map((e) => e.title).slice(0, 5),
    });
  }

  if (addedOccasions.length > 0) {
    actions.push({
      kind: 'events_added',
      op: 'add',
      count: addedOccasions.length,
      summary: isAr
        ? `تمت إضافة ${addedOccasions.length} مناسبات وأعياد/إجازات إلى التقويم`
        : `Added ${addedOccasions.length} calendar occasions & holidays`,
      targetTab: 'tasks',
      details: addedOccasions.map((e) => e.title).slice(0, 5),
    });
  }

  if (metrics.eventsUpdated.length > 0) {
    actions.push({
      kind: 'events_updated',
      op: 'update',
      count: metrics.eventsUpdated.length,
      summary: isAr
        ? `تم تعديل ${metrics.eventsUpdated.length} أحداث في التقويم`
        : `Updated ${metrics.eventsUpdated.length} calendar events`,
      targetTab: 'tasks',
      details: Array.from(new Set(metrics.eventsUpdated)).slice(0, 5),
    });
  }

  const totalDeletedEvents = metrics.eventsDeleted.length + metrics.offDaysRemoved.length;
  if (totalDeletedEvents > 0) {
    const delDetails = [
      ...metrics.eventsDeleted,
      ...metrics.offDaysRemoved.map((d) => `إجازة يوم ${d}`),
    ];
    actions.push({
      kind: 'events_deleted',
      op: 'delete',
      count: totalDeletedEvents,
      summary: isAr
        ? `تم حذف ${totalDeletedEvents} عناصر من التقويم والإجازات`
        : `Deleted ${totalDeletedEvents} calendar items`,
      targetTab: 'tasks',
      details: delDetails.slice(0, 5),
    });
  }

  if (metrics.planChanges.length > 0) {
    actions.push({
      kind: 'plan_updated',
      op: 'update',
      count: metrics.planChanges.length,
      summary: isAr
        ? `تم تحديث الخطة الدراسية بنجاح`
        : `Updated study plan`,
      targetTab: 'tasks',
      details: metrics.planChanges.slice(0, 4),
    });
  }

  const totalCreatedSubjects = Math.max(newSubjectNames.length, addedSubjectsCount);
  if (totalCreatedSubjects > 0) {
    const details =
      newSubjectNames.length > 0
        ? Array.from(new Set(newSubjectNames)).slice(0, 5)
        : addedSubjectDetails.slice(0, 5);
    actions.push({
      kind: 'subjects_added',
      op: 'add',
      count: totalCreatedSubjects,
      summary: isAr
        ? `تم إنشاء ${totalCreatedSubjects} مواد دراسية جديدة ومجلداتها`
        : `Created ${totalCreatedSubjects} subjects`,
      targetTab: 'library',
      details,
    });
  }

  const totalUpdatedSubjects = Math.max(updatedSubjectsCount, metrics.subjectsRenamed.length);
  if (totalUpdatedSubjects > 0) {
    const details =
      updatedSubjectDetails.length > 0
        ? updatedSubjectDetails
        : metrics.subjectsRenamed.map((r) => `${r.from} → ${r.to}`);
    actions.push({
      kind: 'subjects_updated',
      op: 'update',
      count: totalUpdatedSubjects,
      summary: isAr
        ? `تم تحديث ${totalUpdatedSubjects} مواد دراسية`
        : `Updated ${totalUpdatedSubjects} subjects`,
      targetTab: 'library',
      details: details.slice(0, 5),
    });
  }

  const totalDeletedSubjects = Math.max(deletedSubjectsCount, metrics.subjectsDeleted.length);
  if (totalDeletedSubjects > 0) {
    const details =
      deletedSubjectDetails.length > 0 ? deletedSubjectDetails : metrics.subjectsDeleted;
    actions.push({
      kind: 'subjects_deleted',
      op: 'delete',
      count: totalDeletedSubjects,
      summary: isAr
        ? `تم حذف ${totalDeletedSubjects} مواد دراسية`
        : `Deleted ${totalDeletedSubjects} subjects`,
      targetTab: 'library',
      details: details.slice(0, 5),
    });
  }

  if (addedFlashcardsCount > 0) {
    actions.push({
      kind: 'flashcards_added',
      op: 'add',
      count: addedFlashcardsCount,
      summary: isAr
        ? `تم حفظ ${addedFlashcardsCount} بطاقات مراجعة في تبويب المراجعة`
        : `Saved ${addedFlashcardsCount} flashcards`,
      targetTab: 'review',
      details: flashcardDetails.slice(0, 4),
    });
  }

  const allFailedReasons = Array.from(new Set([...metrics.failed, ...failedReasons]));
  if (allFailedReasons.length > 0) {
    actions.push({
      kind: 'plan_updated',
      op: 'fail',
      failed: true,
      count: allFailedReasons.length,
      summary: isAr
        ? `تعذّر تنفيذ ${allFailedReasons.length} عناصر`
        : `${allFailedReasons.length} items could not be executed`,
      targetTab: 'tasks',
      details: allFailedReasons.slice(0, 6),
    });
  }

  const hasAnyChange = actions.some((a) => !a.failed && a.op !== 'fail');
  const summaryText = buildExecutionSummaryReport(actions, allFailedReasons, options.language);

  return {
    actions,
    failedReasons: allFailedReasons,
    summaryText,
    hasAnyChange,
    snapshotId: hasAnyChange ? snapshotId : null,
  };
}

export async function executeWorkspaceActionCalls(
  calls: UnifiedAiToolCall[],
  handlers: UnifiedWorkspaceHandlers,
  options: {
    language: 'ar' | 'en';
    activePdfContext?: ActivePdfContext | null;
    skipSnapshot?: boolean;
  }
): Promise<AiExecutedAction[]> {
  const report = await executeWorkspaceActionCallsDetailed(calls, handlers, options);
  return report.actions;
}
