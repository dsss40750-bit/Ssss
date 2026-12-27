export type AppOwner = 'shell' | 'reader' | 'cloud';

export interface BaseEntity {
  id: string;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
  deviceId: string;
  rev: number;
}

export interface SemesterItem extends BaseEntity {
  name: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  breakStartDate?: string | null;
  breakEndDate?: string | null;
  breakLabel?: string;
  color?: string;
}

export interface Subject extends BaseEntity {
  semesterId?: string | null;
  name: string;
  color: string;
  semester: string;
  instructor: string;
  university: string;
  examDate?: string | null;
  progress: number; // 0..100
}

export interface DocumentMeta extends BaseEntity {
  semesterId?: string | null;
  name: string;
  size: number;
  contentHash: string; // sha256 hex lowercase (or fp1: fallback)
  pageCount: number;
  subjectId?: string | null;
  lastOpenedAt?: string | null;
  isPasswordProtected?: boolean;
  isIndexedInCloud?: boolean;
}

export type TaskPriority = 'low' | 'medium' | 'high';

export type ExamDifficulty = 'easy' | 'medium' | 'hard';

export type EventBgPattern = 'none' | 'lanterns' | 'calm_exam' | 'nature_holiday' | 'celebration';
export type PlanThemeStyle = 'default' | 'sky' | 'emerald' | 'amber' | 'violet' | 'lanterns';

export interface ExamItem extends BaseEntity {
  semesterId?: string | null;
  planId?: string | null;
  subjectId?: string | null;
  subjectName: string;
  examDate: string; // YYYY-MM-DD
  endDate?: string | null; // YYYY-MM-DD optional range end
  examTime: string; // HH:MM
  difficulty: ExamDifficulty;
  notes?: string;
  kind?: 'exam' | 'event' | 'occasion';
  title?: string;
  bgColor?: string;
  bgPattern?: EventBgPattern;
  isHoliday?: boolean;
  completed?: boolean;
}

export interface StudyPlanItem extends BaseEntity {
  semesterId?: string | null;
  name: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  weeklyOffDays: number[]; // 0=Sun .. 6=Sat
  isArchived?: boolean;
  status?: 'active' | 'pending' | 'archived';
  themeStyle?: PlanThemeStyle;
}

export interface LectureItem extends BaseEntity {
  semesterId?: string | null;
  planId?: string | null;
  subjectId?: string | null;
  subjectName: string;
  dayOfWeek: number; // 0=Sun .. 6=Sat
  specificDate?: string | null; // optional one-off date YYYY-MM-DD
  startTime: string; // HH:MM
  endTime: string; // HH:MM
  room: string;
  instructor: string;
  group?: string;
  color?: string;
}

export interface TaskSubtask {
  id: string;
  title: string;
  completed: boolean;
}

export type TaskRecurrence = 'none' | 'daily' | 'weekly';

export interface TaskItem extends BaseEntity {
  semesterId?: string | null;
  planId?: string | null;
  kind?: 'study' | 'assignment';
  title: string;
  subjectId?: string | null;
  dueDate: string; // YYYY-MM-DD or ISO
  endDate?: string | null; // YYYY-MM-DD optional range end
  scheduledTime?: string; // HH:MM
  priority: TaskPriority;
  estimatedMinutes: number;
  completed: boolean;
  completedAt?: string | null;
  rescheduleCount: number;
  documentId?: string | null;
  pageStart?: number | null;
  pageEnd?: number | null;
  examId?: string | null;
  aiGenerated?: boolean;
  bgPattern?: EventBgPattern;
  subtasks?: TaskSubtask[];
  recurrence?: TaskRecurrence;
  recurrenceGroupId?: string;
}

export interface StudySession extends BaseEntity {
  semesterId?: string | null;
  subjectId?: string | null;
  taskId?: string | null;
  documentId?: string | null;
  page?: number | null;
  startedAt: string;
  endedAt: string;
  durationMinutes: number;
  mode: 'pomodoro' | 'free';
  comprehensionRating?: 1 | 2 | 3 | 4 | 5 | null;
  notes?: string;
}

export type FlashcardType = 'qa' | 'mcq' | 'true_false' | 'cloze';

export interface Flashcard extends BaseEntity {
  semesterId?: string | null;
  subjectId?: string | null;
  documentId?: string | null;
  page?: number | null;
  front: string;
  back: string;
  // Optional Phase 3 smart review metadata (old cards default to 'qa')
  cardType?: FlashcardType;
  options?: string[];
  correctOptionIndex?: number;
  topic?: string | null;
  reviewAttempts?: number;
  reviewLapses?: number;
  // SM-2 state
  ease: number; // initial 2.5
  interval: number; // days
  reps: number;
  due: string; // ISO date
  lastReviewedAt?: string | null;
}

export type ViewMode = 'single' | 'continuous' | 'two_page';
export type ReaderTheme = 'light' | 'warm_paper' | 'high_contrast' | 'dark';

export interface ReadingState extends BaseEntity {
  documentId: string;
  page: number; // 1-based
  offsetX: number;
  offsetY: number;
  zoom: number;
  viewMode: ViewMode;
  readerTheme?: ReaderTheme;
}

export type AnnotationKind =
  | 'note'
  | 'file'
  | 'translation'
  | 'calc'
  | 'ocr'
  | 'audio'
  | 'image'
  | 'video'
  | 'drawing'
  | 'highlight'
  | 'underline'
  | 'strike'
  | 'question'
  | 'card'
  | 'link'
  | 'quote'
  | 'definition'
  | 'formula'
  | 'mistake';

export interface NormalizedRect {
  x: number; // 0..1 of CropBox
  y: number; // 0..1 of CropBox
  w: number; // 0..1
  h: number; // 0..1
}

export interface AnnotationRevision {
  rev: number;
  updatedAt: string;
  title: string;
  body: string;
}

export interface Annotation extends BaseEntity {
  documentId: string;
  page: number; // 1-based
  kind: AnnotationKind;
  x: number; // 0..1
  y: number; // 0..1
  w: number; // 0..1
  h: number; // 0..1
  rects: NormalizedRect[];
  selectedText?: string;
  color: string;
  title: string;
  body: string;
  locked: boolean;
  payload?: Record<string, unknown>;
  history?: AnnotationRevision[];
}

export interface Bookmark extends BaseEntity {
  documentId: string;
  page: number; // 1-based
  label: string;
}

export type ConsentType =
  | 'ai_document'
  | 'ai_chat_history'
  | 'audio_transcription'
  | 'community'
  | 'analytics';

export interface ConsentRecord {
  type: ConsentType;
  subjectId?: string;
  granted: boolean;
  updatedAt: string;
}

export interface AiCitation {
  chunkId: string;
  page: number;
  quote: string;
}

export interface AiResponse {
  answer: string;
  citations: AiCitation[];
  disclaimers: string[];
  noSource?: boolean;
}

export type AiAttachmentKind = 'image' | 'audio' | 'pdf';

export interface AiAttachment {
  id: string;
  kind: AiAttachmentKind;
  name: string;
  mimeType: string;
  sizeBytes?: number;
  durationSec?: number;
  pageCount?: number;
  pageNumber?: number | null;
  selectedPageText?: string;
  documentId?: string | null;
  contentHash?: string;
  savedToLibrary?: boolean;
  mediaId?: string;
  previewDataUrl?: string;
}

export type AiExecutedActionKind =
  | 'lectures_added'
  | 'lectures_updated'
  | 'lectures_deleted'
  | 'subjects_added'
  | 'subjects_updated'
  | 'subjects_deleted'
  | 'exams_added'
  | 'tasks_added'
  | 'events_added'
  | 'events_updated'
  | 'events_deleted'
  | 'plan_updated'
  | 'flashcards_added';

export interface AiExecutedAction {
  kind: AiExecutedActionKind;
  op?: 'add' | 'update' | 'delete' | 'fail';
  count: number;
  summary: string;
  targetTab: 'tasks' | 'library' | 'review';
  details?: string[];
  failed?: boolean;
}

export interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  attachments?: AiAttachment[];
  citations?: AiCitation[];
  disclaimers?: string[];
  noSource?: boolean;
  executedActions?: AiExecutedAction[];
  actionFailures?: string[];
  modelUsed?: string;
  switchedModel?: boolean;
  switchReason?: string;
  fallbackProviderUsed?: boolean;
  fallbackNotice?: string;
  pendingAppActions?: Array<{ name: string; args: Record<string, unknown> }>;
  backupNoActionNotice?: string;
  primaryFailureReason?: string;
  canUndoLastAction?: boolean;
  createdAt: string;
}

export interface AiConversation extends BaseEntity {
  semesterId?: string | null;
  title: string;
  messages: AiChatMessage[];
}

export type ApiErrorCode =
  | 'unauthenticated'
  | 'forbidden'
  | 'validation_failed'
  | 'not_found'
  | 'conflict'
  | 'payload_too_large'
  | 'rate_limited'
  | 'ai_quota_exceeded'
  | 'ai_consent_required'
  | 'ai_no_source'
  | 'provider_unavailable'
  | 'offline_pack_unavailable';

export interface ApiError {
  error: {
    code: ApiErrorCode;
    message: string;
    requestId: string;
    retryAfterSec?: number;
  };
}

export interface FeatureFlags {
  aiAssistant: boolean;
  cloudSync: boolean;
  centralLibrary: boolean;
  community: boolean;
}

export interface CloudConfigResponse {
  features: FeatureFlags;
  quotas: {
    dailyAiRequests: number;
    maxDocumentBytes: number;
  };
  minAppVersion: string;
  links: {
    privacy: string;
    terms: string;
  };
}

export interface LanguagePack {
  id: string;
  from: string;
  to: string;
  name: string;
  version: string;
  sizeBytes: number;
  sha256: string;
  coverage: string;
  installed?: boolean;
}

export interface ActivePdfContext {
  docId: string;
  docName: string;
  page: number;
  pageCount: number;
  pageText: string;
}

export type FontScaleOption = 'small' | 'normal' | 'large' | 'xlarge';
export type AccentColorOption = 'sky' | 'emerald' | 'violet' | 'amber' | 'rose';
export type NumeralStyleOption = 'western' | 'arabic_indic';

export interface AppSettings {
  language: 'ar' | 'en';
  theme: 'auto' | 'light' | 'dark';
  fontScale: FontScaleOption;
  reduceMotion: boolean;
  haptics: boolean;
  dailyGoalMinutes: number;
  weeklyGoalMinutes: number;
  onboardingCompleted: boolean;
  studyGoalText: string;
  aiEnabled: boolean;
  cloudSyncEnabled: boolean;
  pomodoroFocusMin: number;
  pomodoroBreakMin: number;
  activeSemesterId?: string;
  lastBackupAt?: string;
  backupReminderDismissedAt?: string;
  // Optional Phase 2 settings (migrated safely when missing)
  accentColor?: AccentColorOption;
  numeralStyle?: NumeralStyleOption;
  preferredStudyTime?: string; // HH:MM
  defaultWeeklyOffDays?: number[]; // 0=Sun .. 6=Sat
  dailyReviewTime?: string; // HH:MM
  aiResponseLanguage?: 'auto' | 'ar' | 'en';
  allowFallbackProvider?: boolean;
  backupReminderEnabled?: boolean;
  highContrast?: boolean;
  readableFont?: boolean;
  largerButtons?: boolean;
}

export interface SyncQueueItem {
  id: string;
  entityType: string;
  entityId: string;
  owner: AppOwner;
  op: 'upsert' | 'delete';
  createdAt: string;
}

export type EntityOwnershipMap = {
  semester: 'shell';
  study_plan: 'shell';
  lecture: 'shell';
  subject: 'shell';
  document: 'shell';
  task: 'shell';
  exam: 'shell';
  session: 'shell';
  flashcard: 'shell';
  ai_conversation: 'shell';
  setting: 'shell';
  reading_state: 'reader';
  annotation: 'reader';
  bookmark: 'reader';
};

export const ENTITY_OWNERSHIP: EntityOwnershipMap = {
  semester: 'shell',
  study_plan: 'shell',
  lecture: 'shell',
  subject: 'shell',
  document: 'shell',
  task: 'shell',
  exam: 'shell',
  session: 'shell',
  flashcard: 'shell',
  ai_conversation: 'shell',
  setting: 'shell',
  reading_state: 'reader',
  annotation: 'reader',
  bookmark: 'reader',
};
