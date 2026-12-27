export type BgPatternId =
  | 'dots'
  | 'grid'
  | 'waves'
  | 'diagonal'
  | 'crescent'
  | 'graduation'
  | 'stars';

export interface CardBackground {
  kind: 'none' | 'gradient' | 'pattern' | 'image';
  gradientId?: string;
  patternId?: BgPatternId;
  color?: string;
  imageDataUrl?: string;
}

export interface LectureItem {
  id: string;
  subjectName: string;
  day: string; // السبت .. الجمعة
  startTime: string;
  endTime: string;
  room?: string;
  instructor?: string;
}

export interface StudyPlan {
  id: string;
  title: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  weeklyOffDays: number[]; // 0 = الأحد ... 6 = السبت
  theme: 'default' | 'emerald' | 'indigo' | 'amber';
  customBg?: CardBackground;
  lectures: LectureItem[];
}

export interface TaskSubtaskItem {
  id: string;
  title: string;
  completed: boolean;
}

export type TaskRecurrence = 'none' | 'daily' | 'weekly';

export interface TimelineEvent {
  id: string;
  type: 'exam' | 'assignment' | 'occasion' | 'activity';
  title: string;
  subjectName?: string;
  startDate: string; // YYYY-MM-DD
  endDate?: string; // YYYY-MM-DD للمناسبات الممتدة
  completed?: boolean;
  bgStyle?: 'none' | 'ramadan' | 'exams' | 'holiday';
  customBg?: CardBackground;
  examTime?: string; // HH:MM
  difficulty?: 'easy' | 'medium' | 'hard';
  notes?: string;
  scheduledTime?: string; // HH:MM
  estimatedMinutes?: number;
  priority?: 'low' | 'medium' | 'high';
  subtasks?: TaskSubtaskItem[];
  recurrence?: TaskRecurrence;
  recurrenceGroupId?: string;
}

export type TimelineScale = 'day' | 'week' | 'month' | 'semester';
export type BgPickerTab = 'gradients' | 'patterns' | 'image';
export type PlannerViewMode = 'board' | 'week_grid' | 'agenda' | 'day';

export const DAYS_AR = [
  { index: 6, label: 'السبت' },
  { index: 0, label: 'الأحد' },
  { index: 1, label: 'الاثنين' },
  { index: 2, label: 'الثلاثاء' },
  { index: 3, label: 'الأربعاء' },
  { index: 4, label: 'الخميس' },
  { index: 5, label: 'الجمعة' },
] as const;

export const DAY_NAMES_BY_JS_INDEX = [
  'الأحد',
  'الاثنين',
  'الثلاثاء',
  'الأربعاء',
  'الخميس',
  'الجمعة',
  'السبت',
];

export const BG_GRADIENTS: Array<{ id: string; label: string; css: string; color: string }> = [
  {
    id: 'sky-breeze',
    label: 'أزرق سماوي',
    css: 'linear-gradient(135deg, rgba(14,165,233,0.30) 0%, rgba(56,189,248,0.14) 52%, rgba(99,102,241,0.26) 100%)',
    color: '#0284c7',
  },
  {
    id: 'emerald-soft',
    label: 'زمردي هادئ',
    css: 'linear-gradient(135deg, rgba(16,185,129,0.30) 0%, rgba(52,211,153,0.14) 52%, rgba(20,184,166,0.26) 100%)',
    color: '#059669',
  },
  {
    id: 'indigo-soft',
    label: 'نيلي ليلي',
    css: 'linear-gradient(135deg, rgba(99,102,241,0.30) 0%, rgba(129,140,248,0.14) 52%, rgba(168,85,247,0.26) 100%)',
    color: '#4f46e5',
  },
  {
    id: 'amber-soft',
    label: 'ذهبي دافئ',
    css: 'linear-gradient(135deg, rgba(245,158,11,0.30) 0%, rgba(251,191,36,0.14) 52%, rgba(249,115,22,0.24) 100%)',
    color: '#d97706',
  },
  {
    id: 'rose-sunset',
    label: 'وردي غروب',
    css: 'linear-gradient(135deg, rgba(244,63,94,0.28) 0%, rgba(251,113,133,0.14) 52%, rgba(245,158,11,0.22) 100%)',
    color: '#e11d48',
  },
  {
    id: 'violet-bloom',
    label: 'بنفسجي ناعم',
    css: 'linear-gradient(135deg, rgba(139,92,246,0.30) 0%, rgba(236,72,153,0.16) 100%)',
    color: '#7c3aed',
  },
  {
    id: 'teal-ocean',
    label: 'تركواز بحري',
    css: 'linear-gradient(135deg, rgba(20,184,166,0.30) 0%, rgba(14,165,233,0.18) 100%)',
    color: '#0d9488',
  },
  {
    id: 'slate-silk',
    label: 'رمادي حريري',
    css: 'linear-gradient(135deg, rgba(100,116,139,0.24) 0%, rgba(148,163,184,0.12) 100%)',
    color: '#475569',
  },
];

export const PATTERN_COLORS: Array<{ color: string; label: string }> = [
  { color: '#2563eb', label: 'أزرق' },
  { color: '#059669', label: 'أخضر' },
  { color: '#d97706', label: 'ذهبي' },
  { color: '#e11d48', label: 'وردي' },
  { color: '#4f46e5', label: 'نيلي' },
  { color: '#0d9488', label: 'تركواز' },
];

export const BG_PATTERNS: Array<{ id: BgPatternId; label: string }> = [
  { id: 'dots', label: 'نقاط' },
  { id: 'grid', label: 'شبكة هندسية' },
  { id: 'waves', label: 'موجات' },
  { id: 'diagonal', label: 'خطوط مائلة' },
  { id: 'crescent', label: 'هلال ونجوم' },
  { id: 'graduation', label: 'قبعة أكاديمية' },
  { id: 'stars', label: 'نجوم متلألئة' },
];

export const NONE_BG: CardBackground = { kind: 'none' };
export const DAY_MS = 24 * 60 * 60 * 1000;
