import type {
  AccentColorOption,
  AppSettings,
  FontScaleOption,
  NumeralStyleOption,
} from '../contract/types.ts';
import { ACCENT_TOKEN_SETS } from './designTokens.ts';

declare const __APP_VERSION__: string | undefined;

export const AUTO_BACKUP_INTERVAL_DAYS = 14;

export interface AccentPreset {
  id: AccentColorOption;
  hex: string;
  darkHex: string;
  labelAr: string;
  labelEn: string;
  swatchClass: string;
}

const ACCENT_SWATCH_CLASSES: Record<AccentColorOption, string> = {
  sky: 'bg-sky-700 dark:bg-sky-400',
  emerald: 'bg-emerald-700 dark:bg-emerald-400',
  violet: 'bg-violet-700 dark:bg-violet-300',
  amber: 'bg-amber-700 dark:bg-amber-400',
  rose: 'bg-rose-700 dark:bg-rose-300',
};

export const ACCENT_COLOR_PRESETS: AccentPreset[] = (
  ['sky', 'emerald', 'violet', 'amber', 'rose'] as AccentColorOption[]
).map((id) => {
  const tokens = ACCENT_TOKEN_SETS[id];
  return {
    id,
    hex: tokens.light,
    darkHex: tokens.dark,
    labelAr: tokens.labelAr,
    labelEn: tokens.labelEn,
    swatchClass: ACCENT_SWATCH_CLASSES[id],
  };
});

export const FONT_SCALE_PX: Record<FontScaleOption, number> = {
  small: 14,
  normal: 16,
  large: 18,
  xlarge: 20,
};

const VALID_LANGUAGES = new Set(['ar', 'en']);
const VALID_THEMES = new Set(['auto', 'light', 'dark']);
const VALID_FONT_SCALES = new Set<FontScaleOption>(['small', 'normal', 'large', 'xlarge']);
const VALID_ACCENTS = new Set<AccentColorOption>(['sky', 'emerald', 'violet', 'amber', 'rose']);
const VALID_NUMERAL_STYLES = new Set<NumeralStyleOption>(['western', 'arabic_indic']);
const VALID_AI_LANGS = new Set(['auto', 'ar', 'en']);

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
}

function normalizeTime(val: unknown, fallback: string): string {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.trim();
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(trimmed) ? trimmed : fallback;
}

function normalizeOffDays(val: unknown, fallback: number[]): number[] {
  if (!Array.isArray(val)) return [...fallback];
  const set = new Set<number>();
  for (const item of val) {
    const n = Number(item);
    if (Number.isInteger(n) && n >= 0 && n <= 6) set.add(n);
  }
  return Array.from(set).sort((a, b) => a - b);
}

export function normalizeAndMigrateSettings(
  raw: unknown,
  defaults: AppSettings
): AppSettings {
  if (!raw || typeof raw !== 'object') {
    return {
      ...defaults,
      accentColor: defaults.accentColor ?? 'sky',
      numeralStyle: defaults.numeralStyle ?? 'western',
      preferredStudyTime: defaults.preferredStudyTime ?? '18:00',
      defaultWeeklyOffDays: defaults.defaultWeeklyOffDays ? [...defaults.defaultWeeklyOffDays] : [5],
      dailyReviewTime: defaults.dailyReviewTime ?? '20:00',
      aiResponseLanguage: defaults.aiResponseLanguage ?? 'auto',
      allowFallbackProvider: defaults.allowFallbackProvider ?? true,
      backupReminderEnabled: defaults.backupReminderEnabled ?? true,
      highContrast: defaults.highContrast ?? false,
      readableFont: defaults.readableFont ?? false,
      largerButtons: defaults.largerButtons ?? false,
    };
  }

  const obj = raw as Record<string, unknown>;
  const language = VALID_LANGUAGES.has(String(obj.language))
    ? (obj.language as 'ar' | 'en')
    : defaults.language;
  const theme = VALID_THEMES.has(String(obj.theme))
    ? (obj.theme as 'auto' | 'light' | 'dark')
    : defaults.theme;
  const fontScale = VALID_FONT_SCALES.has(obj.fontScale as FontScaleOption)
    ? (obj.fontScale as FontScaleOption)
    : defaults.fontScale;
  const accentColor = VALID_ACCENTS.has(obj.accentColor as AccentColorOption)
    ? (obj.accentColor as AccentColorOption)
    : (defaults.accentColor ?? 'sky');
  const numeralStyle = VALID_NUMERAL_STYLES.has(obj.numeralStyle as NumeralStyleOption)
    ? (obj.numeralStyle as NumeralStyleOption)
    : (defaults.numeralStyle ?? 'western');
  const aiResponseLanguage = VALID_AI_LANGS.has(String(obj.aiResponseLanguage))
    ? (obj.aiResponseLanguage as 'auto' | 'ar' | 'en')
    : (defaults.aiResponseLanguage ?? 'auto');

  return {
    language,
    theme,
    fontScale,
    reduceMotion: typeof obj.reduceMotion === 'boolean' ? obj.reduceMotion : defaults.reduceMotion,
    haptics: typeof obj.haptics === 'boolean' ? obj.haptics : defaults.haptics,
    dailyGoalMinutes: clampInt(obj.dailyGoalMinutes, 10, 720, defaults.dailyGoalMinutes),
    weeklyGoalMinutes: clampInt(obj.weeklyGoalMinutes, 30, 5040, defaults.weeklyGoalMinutes),
    onboardingCompleted:
      typeof obj.onboardingCompleted === 'boolean'
        ? obj.onboardingCompleted
        : defaults.onboardingCompleted,
    studyGoalText: typeof obj.studyGoalText === 'string' ? obj.studyGoalText : defaults.studyGoalText,
    aiEnabled: typeof obj.aiEnabled === 'boolean' ? obj.aiEnabled : defaults.aiEnabled,
    cloudSyncEnabled:
      typeof obj.cloudSyncEnabled === 'boolean' ? obj.cloudSyncEnabled : defaults.cloudSyncEnabled,
    pomodoroFocusMin: clampInt(obj.pomodoroFocusMin, 5, 180, defaults.pomodoroFocusMin),
    pomodoroBreakMin: clampInt(obj.pomodoroBreakMin, 1, 60, defaults.pomodoroBreakMin),
    activeSemesterId:
      typeof obj.activeSemesterId === 'string'
        ? obj.activeSemesterId
        : (defaults.activeSemesterId ?? ''),
    lastBackupAt:
      typeof obj.lastBackupAt === 'string' ? obj.lastBackupAt : (defaults.lastBackupAt ?? ''),
    backupReminderDismissedAt:
      typeof obj.backupReminderDismissedAt === 'string'
        ? obj.backupReminderDismissedAt
        : (defaults.backupReminderDismissedAt ?? ''),
    accentColor,
    numeralStyle,
    preferredStudyTime: normalizeTime(obj.preferredStudyTime, defaults.preferredStudyTime ?? '18:00'),
    defaultWeeklyOffDays: normalizeOffDays(
      obj.defaultWeeklyOffDays,
      defaults.defaultWeeklyOffDays ?? [5]
    ),
    dailyReviewTime: normalizeTime(obj.dailyReviewTime, defaults.dailyReviewTime ?? '20:00'),
    aiResponseLanguage,
    allowFallbackProvider:
      typeof obj.allowFallbackProvider === 'boolean'
        ? obj.allowFallbackProvider
        : (defaults.allowFallbackProvider ?? true),
    backupReminderEnabled:
      typeof obj.backupReminderEnabled === 'boolean'
        ? obj.backupReminderEnabled
        : (defaults.backupReminderEnabled ?? true),
    highContrast:
      typeof obj.highContrast === 'boolean' ? obj.highContrast : (defaults.highContrast ?? false),
    readableFont:
      typeof obj.readableFont === 'boolean' ? obj.readableFont : (defaults.readableFont ?? false),
    largerButtons:
      typeof obj.largerButtons === 'boolean' ? obj.largerButtons : (defaults.largerButtons ?? false),
  };
}

export function getAppVersion(): string {
  try {
    if (typeof __APP_VERSION__ === 'string' && __APP_VERSION__.trim()) {
      return __APP_VERSION__.trim();
    }
  } catch {
    // Node/test environment where Vite define is absent
  }
  return '0.0.0';
}

export function getBackupAgeDays(lastBackupAt?: string, nowMs: number = Date.now()): number | null {
  if (!lastBackupAt) return null;
  const ts = new Date(lastBackupAt).getTime();
  if (!Number.isFinite(ts) || ts <= 0) return null;
  return Math.max(0, Math.floor((nowMs - ts) / 86400_000));
}

export function shouldShowBackupReminder(
  lastBackupAt?: string,
  enabled = true,
  nowMs: number = Date.now(),
  intervalDays = AUTO_BACKUP_INTERVAL_DAYS
): boolean {
  if (!enabled) return false;
  const age = getBackupAgeDays(lastBackupAt, nowMs);
  return age === null || age >= intervalDays;
}
