import type { ExamItem, LectureItem, TaskItem } from '../contract/types.ts';

export type ReminderKind = 'lecture' | 'exam_day' | 'exam_hour' | 'task' | 'daily_review';

export interface ReminderSettings {
  enabled: boolean;
  lectureEnabled: boolean;
  lectureLeadMinutes: number;
  examEnabled: boolean;
  taskEnabled: boolean;
  dailyReviewEnabled: boolean;
  dailyReviewTime: string; // HH:MM
  quietHoursEnabled: boolean;
  quietHoursStart: string; // HH:MM
  quietHoursEnd: string; // HH:MM
}

export interface ScheduledReminder {
  id: string;
  kind: ReminderKind;
  title: string;
  body: string;
  triggerAtMs: number;
  triggerIso: string;
}

export type NotificationPermissionState = 'granted' | 'denied' | 'default' | 'unsupported';

export interface NotificationAdapter {
  readonly kind: 'web' | 'native';
  getPermissionState: () => Promise<NotificationPermissionState>;
  requestPermission: () => Promise<NotificationPermissionState>;
  scheduleBatch: (reminders: ScheduledReminder[]) => Promise<void>;
  cancelAll: () => Promise<void>;
}

export const REMINDER_SETTINGS_KEY = 'smax_reminder_settings_v1';
export const REMINDERS_UPDATED_EVENT = 'smax-reminders-updated';

export const DEFAULT_REMINDER_SETTINGS: ReminderSettings = {
  enabled: false,
  lectureEnabled: true,
  lectureLeadMinutes: 15,
  examEnabled: true,
  taskEnabled: true,
  dailyReviewEnabled: false,
  dailyReviewTime: '20:00',
  quietHoursEnabled: true,
  quietHoursStart: '22:00',
  quietHoursEnd: '07:00',
};

function normalizeHHMM(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const m = raw.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return fallback;
  const h = Math.max(0, Math.min(23, Number(m[1])));
  const min = Math.max(0, Math.min(59, Number(m[2])));
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

export function normalizeReminderSettings(raw: unknown): ReminderSettings {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_REMINDER_SETTINGS };
  const r = raw as Partial<ReminderSettings>;
  const lead = Number(r.lectureLeadMinutes);
  return {
    enabled: Boolean(r.enabled),
    lectureEnabled: r.lectureEnabled !== undefined ? Boolean(r.lectureEnabled) : true,
    lectureLeadMinutes:
      Number.isFinite(lead) && lead >= 5 && lead <= 180 ? Math.round(lead) : 15,
    examEnabled: r.examEnabled !== undefined ? Boolean(r.examEnabled) : true,
    taskEnabled: r.taskEnabled !== undefined ? Boolean(r.taskEnabled) : true,
    dailyReviewEnabled: Boolean(r.dailyReviewEnabled),
    dailyReviewTime: normalizeHHMM(r.dailyReviewTime, DEFAULT_REMINDER_SETTINGS.dailyReviewTime),
    quietHoursEnabled: r.quietHoursEnabled !== undefined ? Boolean(r.quietHoursEnabled) : true,
    quietHoursStart: normalizeHHMM(r.quietHoursStart, DEFAULT_REMINDER_SETTINGS.quietHoursStart),
    quietHoursEnd: normalizeHHMM(r.quietHoursEnd, DEFAULT_REMINDER_SETTINGS.quietHoursEnd),
  };
}

export function loadReminderSettings(): ReminderSettings {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(REMINDER_SETTINGS_KEY);
      if (raw) return normalizeReminderSettings(JSON.parse(raw));
    }
  } catch {
    // ignore storage errors
  }
  return { ...DEFAULT_REMINDER_SETTINGS };
}

export function saveReminderSettings(partial: Partial<ReminderSettings>): ReminderSettings {
  const next = normalizeReminderSettings({ ...loadReminderSettings(), ...partial });
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(REMINDER_SETTINGS_KEY, JSON.stringify(next));
      window.dispatchEvent(new Event(REMINDERS_UPDATED_EVENT));
    }
  } catch {
    // ignore storage errors
  }
  return next;
}

function hhmmToMinutes(hhmm: string): number {
  const [h, m] = normalizeHHMM(hhmm, '00:00').split(':').map(Number);
  return h * 60 + m;
}

/**
 * Checks whether a timestamp falls within quiet hours.
 * Correctly handles overnight spans such as 22:00 -> 07:00.
 */
export function isWithinQuietHours(
  date: Date,
  startHHMM: string,
  endHHMM: string
): boolean {
  const current = date.getHours() * 60 + date.getMinutes();
  const start = hhmmToMinutes(startHHMM);
  const end = hhmmToMinutes(endHHMM);
  if (start === end) return false;
  if (start < end) {
    return current >= start && current < end;
  }
  // Overnight wrap (e.g., 22:00 to 07:00)
  return current >= start || current < end;
}

function parseLocalDateTime(isoDate: string, hhmm: string): Date | null {
  const m = String(isoDate || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]) - 1;
  const day = Number(m[3]);
  const [hours, minutes] = normalizeHHMM(hhmm, '09:00').split(':').map(Number);
  const d = new Date(year, month, day, hours, minutes, 0, 0);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function formatLocalIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatReminderBody(
  kind: ReminderKind,
  label: string,
  language: 'ar' | 'en' = 'ar',
  detail?: string
): string {
  const isAr = language === 'ar';
  switch (kind) {
    case 'lecture':
      return isAr
        ? `تبدأ المحاضرة قريباً: ${label}${detail ? ` (${detail})` : ''}`
        : `Lecture starting soon: ${label}${detail ? ` (${detail})` : ''}`;
    case 'exam_day':
      return isAr ? `غداً موعد الاختبار: ${label}` : `Exam tomorrow: ${label}`;
    case 'exam_hour':
      return isAr ? `بعد ساعة موعد الاختبار: ${label}` : `Exam in 1 hour: ${label}`;
    case 'task':
      return isAr ? `مهمة مستحقة اليوم: ${label}` : `Task due today: ${label}`;
    case 'daily_review':
      return isAr
        ? 'حان وقت مراجعتك اليومية للبطاقات والمواد.'
        : 'Time for your daily review session.';
  }
}

/**
 * Pure scheduling function computing upcoming local reminders within horizonHours (default 48h).
 * Skips past reminders, completed/deleted items, and any trigger falling in quiet hours.
 */
export function computeScheduledReminders(params: {
  lectures: LectureItem[];
  exams: ExamItem[];
  tasks: TaskItem[];
  settings: ReminderSettings;
  nowMs?: number;
  horizonHours?: number;
  language?: 'ar' | 'en';
}): ScheduledReminder[] {
  const {
    lectures,
    exams,
    tasks,
    settings,
    nowMs = Date.now(),
    horizonHours = 48,
    language = 'ar',
  } = params;

  if (!settings.enabled) return [];

  const isAr = language === 'ar';
  const maxMs = nowMs + Math.max(1, horizonHours) * 3_600_000;
  const reminders: ScheduledReminder[] = [];
  const seenIds = new Set<string>();

  const pushIfValid = (
    id: string,
    kind: ReminderKind,
    title: string,
    body: string,
    triggerAtMs: number
  ) => {
    if (seenIds.has(id)) return;
    if (!Number.isFinite(triggerAtMs) || triggerAtMs <= nowMs || triggerAtMs > maxMs) return;
    const triggerDate = new Date(triggerAtMs);
    if (
      settings.quietHoursEnabled &&
      isWithinQuietHours(triggerDate, settings.quietHoursStart, settings.quietHoursEnd)
    ) {
      return;
    }
    seenIds.add(id);
    reminders.push({
      id,
      kind,
      title,
      body,
      triggerAtMs,
      triggerIso: triggerDate.toISOString(),
    });
  };

  const today = new Date(nowMs);
  const horizonDays = Math.ceil(horizonHours / 24) + 1;

  // 1) Upcoming Lectures (recurring by dayOfWeek or one-off specificDate)
  if (settings.lectureEnabled) {
    const leadMs = Math.max(5, settings.lectureLeadMinutes) * 60_000;
    for (const lec of lectures) {
      if (lec.deletedAt) continue;
      if (lec.specificDate) {
        const startDate = parseLocalDateTime(lec.specificDate, lec.startTime);
        if (!startDate) continue;
        pushIfValid(
          `lec_${lec.id}_${lec.specificDate}`,
          'lecture',
          isAr ? `محاضرة: ${lec.subjectName}` : `Lecture: ${lec.subjectName}`,
          formatReminderBody('lecture', lec.subjectName, language, lec.room || lec.startTime),
          startDate.getTime() - leadMs
        );
        continue;
      }
      for (let dOffset = 0; dOffset <= horizonDays; dOffset += 1) {
        const candidateDay = new Date(today.getFullYear(), today.getMonth(), today.getDate() + dOffset);
        if (candidateDay.getDay() !== lec.dayOfWeek) continue;
        const iso = formatLocalIsoDate(candidateDay);
        const startDate = parseLocalDateTime(iso, lec.startTime);
        if (!startDate) continue;
        pushIfValid(
          `lec_${lec.id}_${iso}`,
          'lecture',
          isAr ? `محاضرة: ${lec.subjectName}` : `Lecture: ${lec.subjectName}`,
          formatReminderBody('lecture', lec.subjectName, language, lec.room || lec.startTime),
          startDate.getTime() - leadMs
        );
      }
    }
  }

  // 2) Exams (1 day before & 1 hour before)
  if (settings.examEnabled) {
    for (const ex of exams) {
      if (ex.deletedAt || ex.completed || ex.isHoliday) continue;
      if (ex.kind && ex.kind !== 'exam') continue;
      const examDt = parseLocalDateTime(ex.examDate, ex.examTime || '09:00');
      if (!examDt) continue;
      const label = ex.title?.trim() || ex.subjectName;
      pushIfValid(
        `exam_day_${ex.id}`,
        'exam_day',
        isAr ? `تذكير اختبار (غداً)` : 'Exam Reminder (Tomorrow)',
        formatReminderBody('exam_day', label, language),
        examDt.getTime() - 24 * 3_600_000
      );
      pushIfValid(
        `exam_hour_${ex.id}`,
        'exam_hour',
        isAr ? `اختبار بعد ساعة` : 'Exam in 1 Hour',
        formatReminderBody('exam_hour', label, language),
        examDt.getTime() - 3_600_000
      );
    }
  }

  // 3) Due Tasks
  if (settings.taskEnabled) {
    for (const tk of tasks) {
      if (tk.deletedAt || tk.completed) continue;
      const dueDt = parseLocalDateTime(tk.dueDate, tk.scheduledTime || '09:00');
      if (!dueDt) continue;
      pushIfValid(
        `task_${tk.id}`,
        'task',
        isAr ? 'مهمة مستحقة' : 'Task Due',
        formatReminderBody('task', tk.title, language),
        dueDt.getTime()
      );
    }
  }

  // 4) Daily Review Time
  if (settings.dailyReviewEnabled) {
    for (let dOffset = 0; dOffset <= horizonDays; dOffset += 1) {
      const candidateDay = new Date(today.getFullYear(), today.getMonth(), today.getDate() + dOffset);
      const iso = formatLocalIsoDate(candidateDay);
      const reviewDt = parseLocalDateTime(iso, settings.dailyReviewTime);
      if (!reviewDt) continue;
      pushIfValid(
        `daily_review_${iso}`,
        'daily_review',
        isAr ? 'وقت المراجعة اليومية' : 'Daily Review Time',
        formatReminderBody('daily_review', '', language),
        reviewDt.getTime()
      );
    }
  }

  return reminders.sort((a, b) => a.triggerAtMs - b.triggerAtMs);
}

// --- Web Notification Adapter + Capacitor Hook ---

const activeWebTimers = new Map<string, number>();

const webNotificationAdapter: NotificationAdapter = {
  kind: 'web',
  async getPermissionState(): Promise<NotificationPermissionState> {
    if (typeof window === 'undefined' || typeof Notification === 'undefined') {
      return 'unsupported';
    }
    return Notification.permission;
  },
  async requestPermission(): Promise<NotificationPermissionState> {
    if (typeof window === 'undefined' || typeof Notification === 'undefined') {
      return 'unsupported';
    }
    try {
      return await Notification.requestPermission();
    } catch {
      return Notification.permission;
    }
  },
  async cancelAll(): Promise<void> {
    for (const timer of activeWebTimers.values()) {
      window.clearTimeout(timer);
    }
    activeWebTimers.clear();
  },
  async scheduleBatch(reminders: ScheduledReminder[]): Promise<void> {
    await this.cancelAll();
    if (typeof window === 'undefined' || typeof Notification === 'undefined') return;
    if (Notification.permission !== 'granted') return;

    const nowMs = Date.now();
    // Cap browser setTimeout scheduling to 24h (max safe timeout ~24.8 days)
    const maxBrowserDelayMs = 24 * 3_600_000;

    for (const rem of reminders) {
      const delay = rem.triggerAtMs - nowMs;
      if (delay <= 0 || delay > maxBrowserDelayMs) continue;
      const timerId = window.setTimeout(() => {
        activeWebTimers.delete(rem.id);
        try {
          // Re-check permission at fire time
          if (Notification.permission === 'granted') {
            new Notification(rem.title, {
              body: rem.body,
              tag: rem.id,
            });
          }
        } catch {
          // ignore web notification errors in restricted iframes
        }
      }, delay);
      activeWebTimers.set(rem.id, timerId);
    }
  },
};

let activeAdapter: NotificationAdapter = webNotificationAdapter;
let lastScheduledReminders: ScheduledReminder[] = [];

/**
 * Extension point for future native Android builds using @capacitor/local-notifications.
 * Call once during native bootstrap without changing any caller code.
 */
export function registerNativeNotificationAdapter(adapter: NotificationAdapter): void {
  activeAdapter = adapter;
}

export const notificationService = {
  getAdapterKind(): 'web' | 'native' {
    return activeAdapter.kind;
  },
  getPermissionState(): Promise<NotificationPermissionState> {
    return activeAdapter.getPermissionState();
  },
  requestPermission(): Promise<NotificationPermissionState> {
    return activeAdapter.requestPermission();
  },
  getScheduledReminders(): ScheduledReminder[] {
    return lastScheduledReminders;
  },
  async cancelAll(): Promise<void> {
    lastScheduledReminders = [];
    await activeAdapter.cancelAll();
  },
  async rescheduleAll(params: {
    lectures: LectureItem[];
    exams: ExamItem[];
    tasks: TaskItem[];
    settings?: ReminderSettings;
    language?: 'ar' | 'en';
  }): Promise<ScheduledReminder[]> {
    const settings = params.settings ?? loadReminderSettings();
    const list = computeScheduledReminders({
      lectures: params.lectures,
      exams: params.exams,
      tasks: params.tasks,
      settings,
      language: params.language ?? 'ar',
    });
    lastScheduledReminders = list;
    await activeAdapter.scheduleBatch(list);
    return list;
  },
};
