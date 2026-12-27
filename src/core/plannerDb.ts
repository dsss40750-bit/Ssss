import type {
  EventBgPattern,
  ExamDifficulty,
  ExamItem,
  LectureItem as DbLectureItem,
  PlanThemeStyle,
  StudyPlanItem as DbStudyPlanItem,
  TaskItem,
  TaskPriority,
} from '../contract/types.ts';
import { nowIsoUtc } from '../contract/uuid.ts';
import {
  getAllEntities,
  getKvValue,
  saveEntity,
  setKvValue,
  softDeleteEntity,
} from './db.ts';
import {
  isUntouchedLegacyDefaultPlan,
  sanitizeLoadedPlannerState,
  type PlannerCardBg,
  type PlannerDataPayload,
  type PlannerEvent,
  type PlannerLecture,
  type PlannerPlan,
} from './plannerLogic.ts';

export const PLANNER_META_KV_KEY = 'planner_meta_v1';
const LEGACY_PLANNER_DB_NAME = 'smax_planner_db';
const LEGACY_PLANNER_STORE = 'planner_store';
const LEGACY_PLANNER_KEY = 'tasks_tab_v2';

export interface PlannerMetaRecord {
  activePlanId: string;
  planThemes: Record<string, PlannerPlan['theme']>;
  planCustomBgs: Record<string, PlannerCardBg>;
  eventCustomBgs: Record<string, PlannerCardBg>;
  eventBgStyles: Record<string, NonNullable<PlannerEvent['bgStyle']>>;
  eventSubjects?: Record<string, string>;
}

export const EMPTY_PLANNER_META: PlannerMetaRecord = {
  activePlanId: '',
  planThemes: {},
  planCustomBgs: {},
  eventCustomBgs: {},
  eventBgStyles: {},
  eventSubjects: {},
};

const DAY_NAMES_AR = [
  'الأحد',
  'الاثنين',
  'الثلاثاء',
  'الأربعاء',
  'الخميس',
  'الجمعة',
  'السبت',
];

export function dayIndexToArabicName(idx: number): string {
  const safe = Number.isInteger(idx) && idx >= 0 && idx <= 6 ? idx : 6;
  return DAY_NAMES_AR[safe] || 'السبت';
}

export function arabicDayNameToIndex(day: string): number {
  const normalized = String(day || '')
    .trim()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه');
  if (normalized.includes('احد')) return 0;
  if (normalized.includes('اثن') || normalized.includes('تن')) return 1;
  if (normalized.includes('ثلا') || normalized.includes('تلا')) return 2;
  if (normalized.includes('اربع')) return 3;
  if (normalized.includes('خميس')) return 4;
  if (normalized.includes('جمع')) return 5;
  if (normalized.includes('سبت')) return 6;
  return 6;
}

function themeStyleToPlanTheme(
  style: PlanThemeStyle | undefined,
  fallback?: PlannerPlan['theme']
): PlannerPlan['theme'] {
  if (fallback) return fallback;
  if (style === 'emerald' || style === 'amber') return style;
  if (style === 'violet' || style === 'lanterns') return 'indigo';
  return 'default';
}

function planThemeToThemeStyle(theme: PlannerPlan['theme'] | undefined): PlanThemeStyle {
  if (theme === 'emerald') return 'emerald';
  if (theme === 'amber') return 'amber';
  if (theme === 'indigo') return 'violet';
  return 'default';
}

function bgPatternToBgStyle(
  pattern: EventBgPattern | undefined,
  fallback?: PlannerEvent['bgStyle']
): PlannerEvent['bgStyle'] {
  if (fallback) return fallback;
  if (pattern === 'lanterns') return 'ramadan';
  if (pattern === 'calm_exam') return 'exams';
  if (pattern === 'nature_holiday' || pattern === 'celebration') return 'holiday';
  return 'none';
}

function bgStyleToBgPattern(style: PlannerEvent['bgStyle'] | undefined): EventBgPattern {
  if (style === 'ramadan') return 'lanterns';
  if (style === 'exams') return 'calm_exam';
  if (style === 'holiday') return 'nature_holiday';
  return 'none';
}

function isIsoDate(val: unknown): boolean {
  return typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val.trim());
}

function toIsoDateOrFallback(val: string | undefined, fallback = ''): string {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.trim();
  if (isIsoDate(trimmed)) return trimmed;
  if (trimmed.length >= 10 && isIsoDate(trimmed.slice(0, 10))) {
    return trimmed.slice(0, 10);
  }
  return fallback;
}

/**
 * Pure converter: transforms canonical `smax_local_db` rows + `kv` UI metadata
 * into the `PlannerDataPayload` shape consumed by `TasksTab` and `aiWorkspaceExecutor`.
 */
export function localEntitiesToPlannerState(input: {
  plans: DbStudyPlanItem[];
  lectures: DbLectureItem[];
  tasks: TaskItem[];
  exams: ExamItem[];
  meta?: Partial<PlannerMetaRecord> | null;
}): PlannerDataPayload<PlannerPlan, PlannerEvent> {
  const meta: PlannerMetaRecord = {
    activePlanId: input.meta?.activePlanId || '',
    planThemes: input.meta?.planThemes || {},
    planCustomBgs: input.meta?.planCustomBgs || {},
    eventCustomBgs: input.meta?.eventCustomBgs || {},
    eventBgStyles: input.meta?.eventBgStyles || {},
    eventSubjects: input.meta?.eventSubjects || {},
  };

  const activeDbPlans = input.plans.filter((p) => !p.deletedAt);
  const activeDbLectures = input.lectures.filter((l) => !l.deletedAt);
  const activeDbTasks = input.tasks.filter((t) => !t.deletedAt);
  const activeDbExams = input.exams.filter((e) => !e.deletedAt);

  const plans: PlannerPlan[] = activeDbPlans.map((p) => {
    const planLectures: PlannerLecture[] = activeDbLectures
      .filter((l) => {
        if (l.planId) return l.planId === p.id;
        return activeDbPlans.length === 1;
      })
      .map((l) => ({
        id: l.id,
        subjectName: l.subjectName,
        day: dayIndexToArabicName(l.dayOfWeek),
        startTime: l.startTime || '08:00',
        endTime: l.endTime || '10:00',
        room: l.room || undefined,
        instructor: l.instructor || undefined,
        group: l.group || undefined,
      }));

    return {
      id: p.id,
      title: p.name,
      startDate: toIsoDateOrFallback(p.startDate),
      endDate: toIsoDateOrFallback(p.endDate),
      weeklyOffDays: Array.isArray(p.weeklyOffDays) ? p.weeklyOffDays : [],
      theme: themeStyleToPlanTheme(p.themeStyle, meta.planThemes[p.id]),
      customBg: meta.planCustomBgs[p.id],
      lectures: planLectures,
    };
  });

  const events: PlannerEvent[] = [];

  for (const ex of activeDbExams) {
    const type: PlannerEvent['type'] = ex.kind === 'occasion' ? 'occasion' : 'exam';
    const ev: PlannerEvent = {
      id: ex.id,
      type,
      title: ex.title || ex.subjectName || 'اختبار',
      subjectName: ex.subjectName || undefined,
      startDate: toIsoDateOrFallback(ex.examDate),
      endDate: ex.endDate ? toIsoDateOrFallback(ex.endDate) : undefined,
      completed: Boolean(ex.completed),
      bgStyle: bgPatternToBgStyle(ex.bgPattern, meta.eventBgStyles[ex.id]),
      customBg: meta.eventCustomBgs[ex.id],
      examTime: ex.examTime || undefined,
      difficulty: ex.difficulty || undefined,
      notes: ex.notes || undefined,
    };
    events.push(ev);
  }

  for (const tk of activeDbTasks) {
    const type: PlannerEvent['type'] = tk.kind === 'study' ? 'activity' : 'assignment';
    const ev: PlannerEvent = {
      id: tk.id,
      type,
      title: tk.title || 'مهمة',
      subjectName: meta.eventSubjects?.[tk.id] || undefined,
      startDate: toIsoDateOrFallback(tk.dueDate),
      endDate: tk.endDate ? toIsoDateOrFallback(tk.endDate) : undefined,
      completed: Boolean(tk.completed),
      bgStyle: bgPatternToBgStyle(tk.bgPattern, meta.eventBgStyles[tk.id]),
      customBg: meta.eventCustomBgs[tk.id],
      scheduledTime: tk.scheduledTime || undefined,
      estimatedMinutes: tk.estimatedMinutes || undefined,
      priority: tk.priority || undefined,
      subtasks: Array.isArray(tk.subtasks) ? tk.subtasks : undefined,
      recurrence: tk.recurrence || undefined,
      recurrenceGroupId: tk.recurrenceGroupId || undefined,
    };
    events.push(ev);
  }

  const activePlanId =
    plans.length === 0
      ? ''
      : plans.some((p) => p.id === meta.activePlanId)
        ? meta.activePlanId
        : plans[0].id;

  return { plans, activePlanId, events };
}

export interface LegacyPlannerMigrationDiff {
  plansToSave: Array<Omit<DbStudyPlanItem, 'createdAt' | 'updatedAt' | 'deviceId' | 'rev' | 'deletedAt'>>;
  lecturesToSave: Array<Omit<DbLectureItem, 'createdAt' | 'updatedAt' | 'deviceId' | 'rev' | 'deletedAt'>>;
  tasksToSave: Array<Omit<TaskItem, 'createdAt' | 'updatedAt' | 'deviceId' | 'rev' | 'deletedAt'>>;
  examsToSave: Array<Omit<ExamItem, 'createdAt' | 'updatedAt' | 'deviceId' | 'rev' | 'deletedAt'>>;
  meta: PlannerMetaRecord;
  hasChanges: boolean;
}

/**
 * Pure diff helper for migrating legacy `smax_planner_db` / `localStorage['tasks_tab_v2']`
 * data into `smax_local_db` without duplicating or resurrecting soft-deleted records.
 */
export function computeLegacyPlannerMigration(
  legacyRaw: Partial<PlannerDataPayload<PlannerPlan, PlannerEvent>> | null | undefined,
  existing: {
    allPlans: DbStudyPlanItem[]; // includeDeleted=true
    allLectures: DbLectureItem[]; // includeDeleted=true
    allTasks: TaskItem[]; // includeDeleted=true
    allExams: ExamItem[]; // includeDeleted=true
    meta?: Partial<PlannerMetaRecord> | null;
    semesterId?: string | null;
  }
): LegacyPlannerMigrationDiff {
  const sanitized = sanitizeLoadedPlannerState<PlannerPlan, PlannerEvent>(legacyRaw);
  const existingPlanIds = new Set(existing.allPlans.map((p) => p.id));
  const existingLectureIds = new Set(existing.allLectures.map((l) => l.id));
  const existingTaskIds = new Set(existing.allTasks.map((t) => t.id));
  const existingExamIds = new Set(existing.allExams.map((e) => e.id));

  const meta: PlannerMetaRecord = {
    activePlanId: existing.meta?.activePlanId || '',
    planThemes: { ...(existing.meta?.planThemes || {}) },
    planCustomBgs: { ...(existing.meta?.planCustomBgs || {}) },
    eventCustomBgs: { ...(existing.meta?.eventCustomBgs || {}) },
    eventBgStyles: { ...(existing.meta?.eventBgStyles || {}) },
  };

  const plansToSave: LegacyPlannerMigrationDiff['plansToSave'] = [];
  const lecturesToSave: LegacyPlannerMigrationDiff['lecturesToSave'] = [];
  const tasksToSave: LegacyPlannerMigrationDiff['tasksToSave'] = [];
  const examsToSave: LegacyPlannerMigrationDiff['examsToSave'] = [];
  let metaChanged = false;

  for (const plan of sanitized.plans) {
    if (!plan || !plan.id || isUntouchedLegacyDefaultPlan(plan)) continue;
    if (!existingPlanIds.has(plan.id)) {
      plansToSave.push({
        id: plan.id,
        semesterId: existing.semesterId ?? null,
        name: plan.title || 'خطة دراسية',
        startDate: toIsoDateOrFallback(plan.startDate),
        endDate: toIsoDateOrFallback(plan.endDate),
        weeklyOffDays: Array.isArray(plan.weeklyOffDays) ? plan.weeklyOffDays : [],
        status: plan.id === sanitized.activePlanId ? 'active' : 'pending',
        themeStyle: planThemeToThemeStyle(plan.theme),
      });
    }
    if (plan.theme && !meta.planThemes[plan.id]) {
      meta.planThemes[plan.id] = plan.theme;
      metaChanged = true;
    }
    if (plan.customBg && !meta.planCustomBgs[plan.id]) {
      meta.planCustomBgs[plan.id] = plan.customBg;
      metaChanged = true;
    }

    const lecs = Array.isArray(plan.lectures) ? plan.lectures : [];
    for (const lec of lecs) {
      if (!lec || !lec.id || existingLectureIds.has(lec.id)) continue;
      lecturesToSave.push({
        id: lec.id,
        semesterId: existing.semesterId ?? null,
        planId: plan.id,
        subjectId: null,
        subjectName: lec.subjectName || 'مادة',
        dayOfWeek: arabicDayNameToIndex(lec.day),
        specificDate: null,
        startTime: lec.startTime || '08:00',
        endTime: lec.endTime || '10:00',
        room: lec.room || '',
        instructor: lec.instructor || '',
        group: lec.group || undefined,
      });
    }
  }

  for (const ev of sanitized.events) {
    if (!ev || !ev.id) continue;
    if (ev.customBg && !meta.eventCustomBgs[ev.id]) {
      meta.eventCustomBgs[ev.id] = ev.customBg;
      metaChanged = true;
    }
    if (ev.bgStyle && !meta.eventBgStyles[ev.id]) {
      meta.eventBgStyles[ev.id] = ev.bgStyle;
      metaChanged = true;
    }

    if (ev.type === 'exam' || ev.type === 'occasion') {
      if (existingExamIds.has(ev.id)) continue;
      examsToSave.push({
        id: ev.id,
        semesterId: existing.semesterId ?? null,
        subjectId: null,
        subjectName: ev.subjectName || ev.title || 'اختبار',
        examDate: toIsoDateOrFallback(ev.startDate),
        endDate: ev.endDate ? toIsoDateOrFallback(ev.endDate) : null,
        examTime: ev.examTime || '09:00',
        difficulty: (ev.difficulty as ExamDifficulty) || 'medium',
        notes: ev.notes || '',
        kind: ev.type === 'occasion' ? 'occasion' : 'exam',
        title: ev.title || ev.subjectName || 'حدث',
        bgPattern: bgStyleToBgPattern(ev.bgStyle),
        isHoliday: ev.bgStyle === 'holiday',
        completed: Boolean(ev.completed),
      });
    } else {
      if (existingTaskIds.has(ev.id)) continue;
      tasksToSave.push({
        id: ev.id,
        semesterId: existing.semesterId ?? null,
        kind: ev.type === 'activity' ? 'study' : 'assignment',
        title: ev.title || 'مهمة',
        subjectId: null,
        dueDate: toIsoDateOrFallback(ev.startDate),
        endDate: ev.endDate ? toIsoDateOrFallback(ev.endDate) : null,
        scheduledTime: ev.scheduledTime || '17:00',
        priority: (ev.priority as TaskPriority) || 'medium',
        estimatedMinutes:
          typeof ev.estimatedMinutes === 'number' && Number.isFinite(ev.estimatedMinutes)
            ? ev.estimatedMinutes
            : 45,
        completed: Boolean(ev.completed),
        completedAt: ev.completed ? nowIsoUtc() : null,
        rescheduleCount: 0,
        bgPattern: bgStyleToBgPattern(ev.bgStyle),
      });
    }
  }

  if (!meta.activePlanId && sanitized.activePlanId) {
    meta.activePlanId = sanitized.activePlanId;
    metaChanged = true;
  }

  return {
    plansToSave,
    lecturesToSave,
    tasksToSave,
    examsToSave,
    meta,
    hasChanges:
      metaChanged ||
      plansToSave.length > 0 ||
      lecturesToSave.length > 0 ||
      tasksToSave.length > 0 ||
      examsToSave.length > 0,
  };
}

async function readLegacyPlannerRaw(): Promise<Partial<PlannerDataPayload<PlannerPlan, PlannerEvent>> | null> {
  const fromLocalStorage = () => {
    try {
      const ls = localStorage.getItem(LEGACY_PLANNER_KEY);
      if (!ls) return null;
      const parsed = JSON.parse(ls) as Partial<PlannerDataPayload<PlannerPlan, PlannerEvent>>;
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
      return null;
    }
  };

  if (typeof indexedDB === 'undefined') return fromLocalStorage();

  return new Promise((resolve) => {
    let settled = false;
    const finish = (val: Partial<PlannerDataPayload<PlannerPlan, PlannerEvent>> | null) => {
      if (settled) return;
      settled = true;
      resolve(val);
    };
    const timer = setTimeout(() => finish(fromLocalStorage()), 1500);
    try {
      const req = indexedDB.open(LEGACY_PLANNER_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(LEGACY_PLANNER_STORE)) {
          db.createObjectStore(LEGACY_PLANNER_STORE);
        }
      };
      req.onblocked = () => {
        clearTimeout(timer);
        finish(fromLocalStorage());
      };
      req.onsuccess = () => {
        const db = req.result;
        try {
          if (!db.objectStoreNames.contains(LEGACY_PLANNER_STORE)) {
            clearTimeout(timer);
            db.close();
            finish(fromLocalStorage());
            return;
          }
          const tx = db.transaction(LEGACY_PLANNER_STORE, 'readonly');
          const getReq = tx.objectStore(LEGACY_PLANNER_STORE).get(LEGACY_PLANNER_KEY);
          getReq.onsuccess = () => {
            clearTimeout(timer);
            const res = getReq.result as Partial<PlannerDataPayload<PlannerPlan, PlannerEvent>> | undefined;
            db.close();
            if (res && typeof res === 'object') {
              finish(res);
              return;
            }
            finish(fromLocalStorage());
          };
          getReq.onerror = () => {
            clearTimeout(timer);
            db.close();
            finish(fromLocalStorage());
          };
        } catch {
          clearTimeout(timer);
          db.close();
          finish(fromLocalStorage());
        }
      };
      req.onerror = () => {
        clearTimeout(timer);
        finish(fromLocalStorage());
      };
    } catch {
      clearTimeout(timer);
      finish(fromLocalStorage());
    }
  });
}

/**
 * Safely and idempotently migrates legacy `smax_planner_db` / `localStorage['tasks_tab_v2']`
 * data into `smax_local_db` (`study_plans`, `lectures`, `tasks`, `exams`, `kv`).
 * Never deletes legacy records so existing data cannot be lost.
 */
export async function migrateLegacyPlannerToLocalDb(semesterId?: string | null): Promise<number> {
  if (typeof indexedDB === 'undefined') return 0;
  try {
    const legacy = await readLegacyPlannerRaw();
    if (!legacy) return 0;

    const [allPlans, allLectures, allTasks, allExams, existingMeta] = await Promise.all([
      getAllEntities<DbStudyPlanItem>('study_plans', true),
      getAllEntities<DbLectureItem>('lectures', true),
      getAllEntities<TaskItem>('tasks', true),
      getAllEntities<ExamItem>('exams', true),
      getKvValue<PlannerMetaRecord>(PLANNER_META_KV_KEY),
    ]);

    const diff = computeLegacyPlannerMigration(legacy, {
      allPlans,
      allLectures,
      allTasks,
      allExams,
      meta: existingMeta,
      semesterId,
    });

    if (!diff.hasChanges) return 0;

    let count = 0;
    for (const p of diff.plansToSave) {
      await saveEntity<DbStudyPlanItem>('study_plans', p);
      count++;
    }
    for (const l of diff.lecturesToSave) {
      await saveEntity<DbLectureItem>('lectures', l);
      count++;
    }
    for (const ex of diff.examsToSave) {
      await saveEntity<ExamItem>('exams', ex);
      count++;
    }
    for (const tk of diff.tasksToSave) {
      await saveEntity<TaskItem>('tasks', tk);
      count++;
    }
    await setKvValue(PLANNER_META_KV_KEY, diff.meta);
    return count;
  } catch {
    return 0;
  }
}

export async function loadUnifiedPlannerState(): Promise<PlannerDataPayload<PlannerPlan, PlannerEvent>> {
  const [plans, lectures, tasks, exams, meta] = await Promise.all([
    getAllEntities<DbStudyPlanItem>('study_plans', false),
    getAllEntities<DbLectureItem>('lectures', false),
    getAllEntities<TaskItem>('tasks', false),
    getAllEntities<ExamItem>('exams', false),
    getKvValue<PlannerMetaRecord>(PLANNER_META_KV_KEY),
  ]);
  return localEntitiesToPlannerState({ plans, lectures, tasks, exams, meta });
}

export async function saveUnifiedPlannerState(
  state: PlannerDataPayload<PlannerPlan, PlannerEvent>,
  semesterId?: string | null
): Promise<void> {
  const [existingPlans, existingLectures, existingTasks, existingExams, existingMeta] =
    await Promise.all([
      getAllEntities<DbStudyPlanItem>('study_plans', false),
      getAllEntities<DbLectureItem>('lectures', false),
      getAllEntities<TaskItem>('tasks', false),
      getAllEntities<ExamItem>('exams', false),
      getKvValue<PlannerMetaRecord>(PLANNER_META_KV_KEY),
    ]);

  const planMap = new Map(existingPlans.map((p) => [p.id, p]));
  const lecMap = new Map(existingLectures.map((l) => [l.id, l]));
  const taskMap = new Map(existingTasks.map((t) => [t.id, t]));
  const examMap = new Map(existingExams.map((e) => [e.id, e]));

  const nextPlanIds = new Set<string>();
  const nextLecIds = new Set<string>();
  const nextTaskIds = new Set<string>();
  const nextExamIds = new Set<string>();

  const nextMeta: PlannerMetaRecord = {
    activePlanId: state.activePlanId || '',
    planThemes: {},
    planCustomBgs: {},
    eventCustomBgs: {},
    eventBgStyles: {},
    eventSubjects: {},
  };

  for (const plan of state.plans || []) {
    if (!plan || !plan.id) continue;
    nextPlanIds.add(plan.id);
    if (plan.theme) nextMeta.planThemes[plan.id] = plan.theme;
    if (plan.customBg && plan.customBg.kind !== 'none') {
      nextMeta.planCustomBgs[plan.id] = plan.customBg;
    }

    const prevPlan = planMap.get(plan.id);
    const nextPlanPayload: Omit<
      DbStudyPlanItem,
      'createdAt' | 'updatedAt' | 'deviceId' | 'rev' | 'deletedAt'
    > = {
      id: plan.id,
      semesterId: prevPlan?.semesterId ?? semesterId ?? null,
      name: plan.title || 'خطة دراسية',
      startDate: toIsoDateOrFallback(plan.startDate),
      endDate: toIsoDateOrFallback(plan.endDate),
      weeklyOffDays: Array.isArray(plan.weeklyOffDays) ? plan.weeklyOffDays : [],
      status: plan.id === state.activePlanId ? 'active' : prevPlan?.status === 'archived' ? 'archived' : 'pending',
      themeStyle: planThemeToThemeStyle(plan.theme),
    };
    const planUnchanged =
      prevPlan &&
      prevPlan.name === nextPlanPayload.name &&
      prevPlan.startDate === nextPlanPayload.startDate &&
      prevPlan.endDate === nextPlanPayload.endDate &&
      prevPlan.status === nextPlanPayload.status &&
      prevPlan.themeStyle === nextPlanPayload.themeStyle &&
      JSON.stringify(prevPlan.weeklyOffDays || []) === JSON.stringify(nextPlanPayload.weeklyOffDays);
    if (!planUnchanged) {
      await saveEntity<DbStudyPlanItem>('study_plans', {
        ...prevPlan,
        ...nextPlanPayload,
      });
    }

    for (const lec of plan.lectures || []) {
      if (!lec || !lec.id) continue;
      nextLecIds.add(lec.id);
      const prevLec = lecMap.get(lec.id);
      const dayOfWeek = arabicDayNameToIndex(lec.day);
      const nextLecPayload = {
        id: lec.id,
        semesterId: prevLec?.semesterId ?? semesterId ?? null,
        planId: plan.id,
        subjectId: prevLec?.subjectId ?? null,
        subjectName: lec.subjectName || 'مادة',
        dayOfWeek,
        specificDate: prevLec?.specificDate ?? null,
        startTime: lec.startTime || '08:00',
        endTime: lec.endTime || '10:00',
        room: lec.room || '',
        instructor: lec.instructor || '',
        group: lec.group || undefined,
        color: prevLec?.color,
      };
      const lecUnchanged =
        prevLec &&
        prevLec.planId === nextLecPayload.planId &&
        prevLec.subjectName === nextLecPayload.subjectName &&
        prevLec.dayOfWeek === nextLecPayload.dayOfWeek &&
        prevLec.startTime === nextLecPayload.startTime &&
        prevLec.endTime === nextLecPayload.endTime &&
        (prevLec.room || '') === nextLecPayload.room &&
        (prevLec.instructor || '') === nextLecPayload.instructor &&
        (prevLec.group || '') === (nextLecPayload.group || '');
      if (!lecUnchanged) {
        await saveEntity<DbLectureItem>('lectures', {
          ...prevLec,
          ...nextLecPayload,
        });
      }
    }
  }

  for (const ev of state.events || []) {
    if (!ev || !ev.id) continue;
    if (ev.customBg && ev.customBg.kind !== 'none') {
      nextMeta.eventCustomBgs[ev.id] = ev.customBg;
    }
    if (ev.bgStyle && ev.bgStyle !== 'none') {
      nextMeta.eventBgStyles[ev.id] = ev.bgStyle;
    }
    if (ev.subjectName && ev.subjectName.trim()) {
      nextMeta.eventSubjects![ev.id] = ev.subjectName.trim();
    }

    if (ev.type === 'exam' || ev.type === 'occasion') {
      nextExamIds.add(ev.id);
      const prevEx = examMap.get(ev.id);
      const nextExPayload = {
        id: ev.id,
        semesterId: prevEx?.semesterId ?? semesterId ?? null,
        planId: prevEx?.planId ?? (state.activePlanId || null),
        subjectId: prevEx?.subjectId ?? null,
        subjectName: ev.subjectName || ev.title || prevEx?.subjectName || 'اختبار',
        examDate: toIsoDateOrFallback(ev.startDate),
        endDate: ev.endDate ? toIsoDateOrFallback(ev.endDate) : null,
        examTime: ev.examTime ?? prevEx?.examTime ?? '09:00',
        difficulty: (ev.difficulty ?? prevEx?.difficulty ?? 'medium') as ExamDifficulty,
        notes: ev.notes ?? prevEx?.notes ?? '',
        kind: (ev.type === 'occasion' ? 'occasion' : 'exam') as 'exam' | 'occasion',
        title: ev.title || ev.subjectName || 'حدث',
        bgColor: prevEx?.bgColor,
        bgPattern: bgStyleToBgPattern(ev.bgStyle),
        isHoliday: ev.bgStyle === 'holiday',
        completed: Boolean(ev.completed),
      };
      const exUnchanged =
        prevEx &&
        prevEx.subjectName === nextExPayload.subjectName &&
        prevEx.title === nextExPayload.title &&
        prevEx.kind === nextExPayload.kind &&
        prevEx.examDate === nextExPayload.examDate &&
        (prevEx.endDate || null) === nextExPayload.endDate &&
        (prevEx.examTime || '') === nextExPayload.examTime &&
        prevEx.difficulty === nextExPayload.difficulty &&
        (prevEx.notes || '') === nextExPayload.notes &&
        prevEx.bgPattern === nextExPayload.bgPattern &&
        Boolean(prevEx.completed) === nextExPayload.completed;
      if (!exUnchanged) {
        await saveEntity<ExamItem>('exams', { ...prevEx, ...nextExPayload });
      }
    } else {
      nextTaskIds.add(ev.id);
      const prevTk = taskMap.get(ev.id);
      const nextTkPayload = {
        id: ev.id,
        semesterId: prevTk?.semesterId ?? semesterId ?? null,
        planId: prevTk?.planId ?? (state.activePlanId || null),
        kind: (ev.type === 'activity' ? 'study' : 'assignment') as 'study' | 'assignment',
        title: ev.title || 'مهمة',
        subjectId: prevTk?.subjectId ?? null,
        dueDate: toIsoDateOrFallback(ev.startDate),
        endDate: ev.endDate ? toIsoDateOrFallback(ev.endDate) : null,
        scheduledTime: ev.scheduledTime ?? prevTk?.scheduledTime ?? '17:00',
        priority: (ev.priority ?? prevTk?.priority ?? 'medium') as TaskPriority,
        estimatedMinutes:
          typeof ev.estimatedMinutes === 'number' && Number.isFinite(ev.estimatedMinutes)
            ? Math.max(5, Math.round(ev.estimatedMinutes))
            : prevTk?.estimatedMinutes ?? 45,
        completed: Boolean(ev.completed),
        completedAt: ev.completed ? prevTk?.completedAt || nowIsoUtc() : null,
        rescheduleCount: prevTk?.rescheduleCount ?? 0,
        documentId: prevTk?.documentId ?? null,
        pageStart: prevTk?.pageStart ?? null,
        pageEnd: prevTk?.pageEnd ?? null,
        examId: prevTk?.examId ?? null,
        aiGenerated: prevTk?.aiGenerated ?? false,
        bgPattern: bgStyleToBgPattern(ev.bgStyle),
        subtasks: Array.isArray(ev.subtasks) ? ev.subtasks : prevTk?.subtasks,
        recurrence: ev.recurrence ?? prevTk?.recurrence,
        recurrenceGroupId: ev.recurrenceGroupId ?? prevTk?.recurrenceGroupId,
      };
      const tkUnchanged =
        prevTk &&
        prevTk.kind === nextTkPayload.kind &&
        prevTk.title === nextTkPayload.title &&
        prevTk.dueDate === nextTkPayload.dueDate &&
        (prevTk.endDate || null) === nextTkPayload.endDate &&
        (prevTk.scheduledTime || '') === nextTkPayload.scheduledTime &&
        prevTk.priority === nextTkPayload.priority &&
        prevTk.estimatedMinutes === nextTkPayload.estimatedMinutes &&
        Boolean(prevTk.completed) === nextTkPayload.completed &&
        prevTk.bgPattern === nextTkPayload.bgPattern &&
        JSON.stringify(prevTk.subtasks || []) === JSON.stringify(nextTkPayload.subtasks || []) &&
        (prevTk.recurrence || 'none') === (nextTkPayload.recurrence || 'none') &&
        (prevTk.recurrenceGroupId || '') === (nextTkPayload.recurrenceGroupId || '');
      if (!tkUnchanged) {
        await saveEntity<TaskItem>('tasks', { ...prevTk, ...nextTkPayload });
      }
    }
  }

  // Soft-delete entities removed from the unified state
  for (const prevPlan of existingPlans) {
    if (!nextPlanIds.has(prevPlan.id)) {
      await softDeleteEntity<DbStudyPlanItem>('study_plans', prevPlan.id);
    }
  }
  for (const prevLec of existingLectures) {
    if (!nextLecIds.has(prevLec.id)) {
      await softDeleteEntity<DbLectureItem>('lectures', prevLec.id);
    }
  }
  for (const prevEx of existingExams) {
    if (!nextExamIds.has(prevEx.id)) {
      await softDeleteEntity<ExamItem>('exams', prevEx.id);
    }
  }
  for (const prevTk of existingTasks) {
    if (!nextTaskIds.has(prevTk.id)) {
      await softDeleteEntity<TaskItem>('tasks', prevTk.id);
    }
  }

  if (JSON.stringify(existingMeta || {}) !== JSON.stringify(nextMeta)) {
    await setKvValue(PLANNER_META_KV_KEY, nextMeta);
  }
}
