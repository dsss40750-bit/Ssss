import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Calculator,
  CheckSquare,
  FolderKanban,
  Home,
  Languages,
  Layers,
  Library,
  MoreHorizontal,
  Search,
  Settings,
  Sparkles,
  Timer,
  X,
} from 'lucide-react';
import { TRANSLATIONS } from './contract/i18n.ts';
import type {
  ActivePdfContext,
  AiChatMessage,
  AiConversation,
  Annotation,
  AppSettings,
  BaseEntity,
  Bookmark,
  DocumentMeta,
  ExamItem,
  Flashcard,
  LectureItem,
  ReadingState,
  SemesterItem,
  StudyPlanItem,
  StudySession,
  Subject,
  TaskItem,
} from './contract/types.ts';
import { nowIsoUtc } from './contract/uuid.ts';
import { mergeInstructorNames } from './core/plannerLogic.ts';
import { type UnifiedWorkspaceHandlers } from './core/unifiedAiService.ts';
import {
  cleanupLegacySeedDataOnce,
  clearAllLocalData,
  ensureSemestersInitialized,
  getAllEntities,
  getPdfBytes,
  hardDeleteEntity,
  isOnboardingDone,
  loadSettings,
  markOnboardingDone,
  migrateAllLegacyPdfPinsToLocalDb,
  restoreEntity,
  saveEntity,
  savePdfBytes,
  saveSettings,
  softDeleteEntity,
} from './core/db.ts';
import {
  computeContentHash,
  inspectPdfQuick,
  readFileAsArrayBuffer,
  verifyPdfMagicHeader,
} from './core/pdfEngine.ts';
import {
  indexDocumentInBackground,
  rebuildAllDocumentIndexes,
  type PdfIndexProgress,
} from './core/localPdfIndex.ts';
import { applyEdgeThemeColor } from './core/themeColor.ts';
import { useBackHandler } from './core/androidBack.ts';
import { advanceTimerIfFinished, loadTimerState, saveTimerState } from './core/focusTimer.ts';
import { REMINDERS_UPDATED_EVENT, notificationService } from './core/notificationService.ts';
import { requestPersistentStorage } from './core/storagePersistence.ts';
import { DATA_UPDATED_EVENT } from './core/aiWorkspaceExecutor.ts';
import { installDiagnosticCapture } from './core/diagnostics.ts';
import { FONT_SCALE_PX } from './core/settingsMigration.ts';
import { migrateLegacyPlannerToLocalDb } from './core/plannerDb.ts';
import {
  SUBSCRIPTION_UPDATED_EVENT,
  clearAuthSession,
  loadAuthSession,
  type AuthSession,
} from './core/subscription.ts';
import type { ReaderAiLaunchPayload } from './screens/AiAssistantScreen.tsx';
import { HomeScreen } from './screens/HomeScreen.tsx';
import {
  InteractiveWallpaperCanvas,
  type InteractiveWallpaperKind,
} from './components/home/InteractiveWallpaperCanvas.tsx';
import {
  installSpatialLightingEngine,
  setSpatialLightingOptions,
} from './core/spatialLighting.ts';
import type { PlannerEditIntent } from './screens/TasksScreen.tsx';

const AiAssistantScreen = lazy(() =>
  import('./screens/AiAssistantScreen.tsx').then((m) => ({ default: m.AiAssistantScreen }))
);
const CalculatorScreen = lazy(() =>
  import('./screens/CalculatorScreen.tsx').then((m) => ({ default: m.CalculatorScreen }))
);
const FocusScreen = lazy(() =>
  import('./screens/FocusScreen.tsx').then((m) => ({ default: m.FocusScreen }))
);
const LibraryScreen = lazy(() =>
  import('./screens/LibraryScreen.tsx').then((m) => ({ default: m.LibraryScreen }))
);
const PdfReader = lazy(() =>
  import('./components/PdfReader.tsx').then((m) => ({ default: m.PdfReader }))
);
const ReviewScreen = lazy(() =>
  import('./screens/ReviewScreen.tsx').then((m) => ({ default: m.ReviewScreen }))
);
const SettingsScreen = lazy(() =>
  import('./screens/SettingsScreen.tsx').then((m) => ({ default: m.SettingsScreen }))
);
const SubjectsScreen = lazy(() =>
  import('./screens/SubjectsScreen.tsx').then((m) => ({ default: m.SubjectsScreen }))
);
const TranslationSettingsScreen = lazy(() =>
  import('./screens/TranslationSettingsScreen.tsx').then((m) => ({
    default: m.TranslationSettingsScreen,
  }))
);
import { TasksTab } from './components/TasksTab.tsx';
import { AuthScreen } from './ui/AuthScreen.tsx';
import { OnboardingFlow } from './ui/OnboardingFlow.tsx';
import { ScheduleImportModal } from './ui/ScheduleImportModal.tsx';
import { WorkspaceBootSkeleton } from './ui/SkeletonLoaders.tsx';
import { isCardDue } from './contract/sm2.ts';
import { formatLocaleNumber } from './core/designTokens.ts';
import { BottomSheet } from './ui/BottomSheet.tsx';
import { PWAInstallButton } from './ui/PWAInstallButton.tsx';
import { ErrorBoundary } from './ui/ErrorBoundary.tsx';
import { SideDrawerMenu } from './components/home/SideDrawerMenu.tsx';
import { AppearanceStudioSheet } from './components/home/AppearanceStudioSheet.tsx';
import { FaqFeedbackSheet } from './components/home/FaqFeedbackSheet.tsx';
import { RateAppSheet } from './components/home/RateAppSheet.tsx';
import { computeCustomAccentTokens, useAppearanceConfig } from './core/appearanceStudio.ts';
import type { SettingsGroupId } from './screens/SettingsScreen.tsx';

type NavTab =
  | 'home'
  | 'library'
  | 'subjects'
  | 'tasks'
  | 'focus'
  | 'review'
  | 'ai'
  | 'calculator'
  | 'translation'
  | 'settings';

const VALID_NAV_TABS: ReadonlySet<NavTab> = new Set([
  'home',
  'library',
  'subjects',
  'tasks',
  'focus',
  'review',
  'ai',
  'calculator',
  'translation',
  'settings',
]);

function resolveInitialTabFromUrl(): NavTab {
  try {
    if (typeof window === 'undefined') return 'home';
    const param = new URLSearchParams(window.location.search).get('tab')?.trim().toLowerCase();
    if (param && VALID_NAV_TABS.has(param as NavTab)) {
      return param as NavTab;
    }
  } catch {
    // ignore malformed URL
  }
  return 'home';
}

export default function App() {
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [ready, setReady] = useState(false);
  const [activeTab, setActiveTab] = useState<NavTab>(() => resolveInitialTabFromUrl());
  const [readerTarget, setReaderTarget] = useState<{
    docId: string;
    page?: number;
    doc?: DocumentMeta;
  } | null>(null);
  const [readerPdfState, setReaderPdfState] = useState<{
    docId: string;
    bytes: ArrayBuffer | null;
    loading: boolean;
  }>({ docId: '', bytes: null, loading: false });
  const [toast, setToast] = useState<string | null>(null);

  const [semesters, setSemesters] = useState<SemesterItem[]>([]);
  const [studyPlans, setStudyPlans] = useState<StudyPlanItem[]>([]);
  const [lectures, setLectures] = useState<LectureItem[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [documents, setDocuments] = useState<DocumentMeta[]>([]);
  const [trashedDocs, setTrashedDocs] = useState<DocumentMeta[]>([]);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [exams, setExams] = useState<ExamItem[]>([]);
  const [sessions, setSessions] = useState<StudySession[]>([]);
  const [flashcards, setFlashcards] = useState<Flashcard[]>([]);
  const [readingStates, setReadingStates] = useState<ReadingState[]>([]);
  const [annotations, setAnnotations] = useState<Annotation[]>([]);
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  const [aiConversations, setAiConversations] = useState<AiConversation[]>([]);
  const [activePdfContext, setActivePdfContext] = useState<ActivePdfContext | null>(null);
  const [readerAiLaunch, setReaderAiLaunch] = useState<ReaderAiLaunchPayload | null>(null);
  const [plannerEditIntent, setPlannerEditIntent] = useState<PlannerEditIntent | null>(null);
  const [showImageImportModal, setShowImageImportModal] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState<boolean>(() => !isOnboardingDone());
  const [uploadingPdf, setUploadingPdf] = useState(false);
  const [pdfIndexProgress, setPdfIndexProgress] = useState<PdfIndexProgress | null>(null);
  const [homeSearchOpen, setHomeSearchOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [studioOpen, setStudioOpen] = useState(false);
  const [faqFeedbackOpen, setFaqFeedbackOpen] = useState(false);
  const [rateAppOpen, setRateAppOpen] = useState(false);
  const [settingsFocusGroup, setSettingsFocusGroup] = useState<SettingsGroupId | null>(null);
  const [settingsFocusNonce, setSettingsFocusNonce] = useState(0);
  const [appearanceConfig, updateAppearanceConfig] = useAppearanceConfig();
  const [activeAiConvId, setActiveAiConvId] = useState<string | null | undefined>(() => {
    try {
      const stored = localStorage.getItem('smax_active_ai_conv_id_v1');
      if (stored === '__none__') return null;
      return stored || undefined;
    } catch {
      return undefined;
    }
  });
  const [authSession, setAuthSession] = useState<AuthSession | null>(() => loadAuthSession());

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const scopedSubjectsRef = useRef<Subject[]>([]);
  const t = TRANSLATIONS[settings.language];
  const isAr = settings.language === 'ar';

  function showToast(msg: string) {
    setToast(msg);
    window.setTimeout(() => setToast(null), 4000);
  }

  function upsertInList<T extends BaseEntity>(list: T[], item: T): T[] {
    const idx = list.findIndex((x) => x.id === item.id);
    if (idx === -1) return [...list, item];
    const next = list.slice();
    next[idx] = item;
    return next;
  }

  async function refreshAll() {
    const [sems, plans, lecs, subs, allDocs, tsks, exms, sess, cards, convs, rStates, anns, bms] =
      await Promise.all([
        getAllEntities<SemesterItem>('semesters'),
        getAllEntities<StudyPlanItem>('study_plans'),
        getAllEntities<LectureItem>('lectures'),
        getAllEntities<Subject>('subjects'),
        getAllEntities<DocumentMeta>('documents', true),
        getAllEntities<TaskItem>('tasks'),
        getAllEntities<ExamItem>('exams'),
        getAllEntities<StudySession>('sessions'),
        getAllEntities<Flashcard>('flashcards'),
        getAllEntities<AiConversation>('ai_conversations'),
        getAllEntities<ReadingState>('reading_states'),
        getAllEntities<Annotation>('annotations'),
        getAllEntities<Bookmark>('bookmarks'),
      ]);
    setSemesters([...sems].sort((a, b) => a.startDate.localeCompare(b.startDate)));
    setStudyPlans(plans);
    setLectures(lecs);
    setSubjects(subs);
    setDocuments(allDocs.filter((d) => !d.deletedAt));
    setTrashedDocs(allDocs.filter((d) => Boolean(d.deletedAt)));
    setTasks(tsks);
    setExams(exms);
    setSessions(sess);
    setFlashcards(cards);
    setAiConversations(convs);
    setReadingStates(rStates);
    setAnnotations(anns);
    setBookmarks(bms);
  }

  useEffect(() => {
    void requestPersistentStorage();
    let cancelled = false;
    let retryTimer: number | null = null;

    async function boot(isRetry = false) {
      try {
        await cleanupLegacySeedDataOnce();
        await migrateAllLegacyPdfPinsToLocalDb();
        const activeSemId = await ensureSemestersInitialized();
        await migrateLegacyPlannerToLocalDb(activeSemId || null);
        if (!cancelled) {
          setSettings((prev) => ({ ...prev, activeSemesterId: prev.activeSemesterId || activeSemId }));
        }
        await refreshAll();
      } catch (err) {
        console.error('Boot initialization warning:', err);
        if (!isRetry && !cancelled) {
          retryTimer = window.setTimeout(() => {
            void boot(true);
          }, 600);
        }
      } finally {
        if (!cancelled) {
          setReady(true);
        }
      }
    }
    void boot();
    return () => {
      cancelled = true;
      if (retryTimer !== null) window.clearTimeout(retryTimer);
    };
  }, []);

  useEffect(() => {
    const onWorkspaceUpdated = () => {
      void refreshAll().catch(() => {});
    };
    const onWake = () => {
      if (!document.hidden) {
        void refreshAll().catch(() => {});
      }
    };
    const onSubscriptionUpdated = () => {
      setAuthSession(loadAuthSession());
    };
    window.addEventListener(DATA_UPDATED_EVENT, onWorkspaceUpdated);
    window.addEventListener(SUBSCRIPTION_UPDATED_EVENT, onSubscriptionUpdated);
    document.addEventListener('visibilitychange', onWake);
    window.addEventListener('pageshow', onWake);
    return () => {
      window.removeEventListener(DATA_UPDATED_EVENT, onWorkspaceUpdated);
      window.removeEventListener(SUBSCRIPTION_UPDATED_EVENT, onSubscriptionUpdated);
      document.removeEventListener('visibilitychange', onWake);
      window.removeEventListener('pageshow', onWake);
    };
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.lang = settings.language;
    root.dir = settings.language === 'ar' ? 'rtl' : 'ltr';

    const media = window.matchMedia?.('(prefers-color-scheme: dark)');
    const applyAppearance = () => {
      const prefersDark = Boolean(media?.matches);
      const isDark =
        settings.theme === 'dark' || (settings.theme === 'auto' && prefersDark);
      root.classList.toggle('dark', isDark);
      root.classList.toggle('reduce-motion', settings.reduceMotion);
      root.classList.toggle('high-contrast', Boolean(settings.highContrast));
      root.classList.toggle('readable-font', Boolean(settings.readableFont));
      root.classList.toggle('larger-buttons', Boolean(settings.largerButtons));
      root.setAttribute('data-accent', settings.accentColor ?? 'sky');
      root.setAttribute('data-smax-theme', appearanceConfig.uiTheme);
      root.setAttribute('data-smax-icon-style', appearanceConfig.iconStyle);
      root.setAttribute(
        'data-smax-glow',
        appearanceConfig.animatedGlow ? appearanceConfig.glowSpeed : 'static'
      );
      const useChatSpecificWp =
        activeTab === 'ai' && appearanceConfig.chatWallpaper !== 'default';
      const hasActiveWp = useChatSpecificWp
        ? true
        : appearanceConfig.homeWallpaper !== 'default' &&
          (activeTab === 'home' || appearanceConfig.applyWallpaperGlobally);
      root.setAttribute('data-smax-has-wp', hasActiveWp ? 'true' : 'false');

      const customTokens = appearanceConfig.customAccentHex
        ? computeCustomAccentTokens(appearanceConfig.customAccentHex, isDark)
        : null;
      if (customTokens) {
        root.style.setProperty('--smax-accent', customTokens.accent);
        root.style.setProperty('--smax-accent-hover', customTokens.hover);
        root.style.setProperty('--smax-accent-contrast', customTokens.contrast);
        root.style.setProperty('--smax-accent-soft', customTokens.soft);
        root.style.setProperty('--smax-glow-primary', customTokens.glowPrimary);
        root.style.setProperty('--smax-glow-secondary', customTokens.glowSecondary);
      } else {
        root.style.removeProperty('--smax-accent');
        root.style.removeProperty('--smax-accent-hover');
        root.style.removeProperty('--smax-accent-contrast');
        root.style.removeProperty('--smax-accent-soft');
        root.style.removeProperty('--smax-glow-primary');
        root.style.removeProperty('--smax-glow-secondary');
      }

      const px = FONT_SCALE_PX[settings.fontScale] ?? 16;
      root.style.fontSize = `${px}px`;
      installDiagnosticCapture();
      if (!readerTarget) {
        applyEdgeThemeColor(isDark ? '#0c0f14' : '#f6f5f1');
      }
    };

    applyAppearance();
    media?.addEventListener?.('change', applyAppearance);
    return () => media?.removeEventListener?.('change', applyAppearance);
  }, [settings, readerTarget, appearanceConfig, activeTab]);

  useEffect(() => {
    const cleanup = installSpatialLightingEngine();
    return cleanup;
  }, []);

  useEffect(() => {
    setSpatialLightingOptions({
      animated: appearanceConfig.animatedGlow && !settings.reduceMotion,
      speed: appearanceConfig.glowSpeed,
    });
  }, [appearanceConfig.animatedGlow, appearanceConfig.glowSpeed, settings.reduceMotion]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [activeTab, readerTarget]);

  const activeReaderDoc = readerTarget
    ? documents.find((d) => d.id === readerTarget.docId) ?? readerTarget.doc
    : undefined;
  const [readerRetryNonce, setReaderRetryNonce] = useState(0);

  useEffect(() => {
    if (!readerTarget) {
      setReaderPdfState({ docId: '', bytes: null, loading: false });
      return;
    }
    if (!activeReaderDoc) {
      setReaderPdfState({ docId: readerTarget.docId, bytes: null, loading: false });
      return;
    }
    let cancelled = false;
    setReaderPdfState({ docId: activeReaderDoc.id, bytes: null, loading: true });
    getPdfBytes(activeReaderDoc.contentHash)
      .then((bytes) => {
        if (cancelled) return;
        setReaderPdfState({ docId: activeReaderDoc.id, bytes: bytes ?? null, loading: false });
      })
      .catch(() => {
        if (cancelled) return;
        setReaderPdfState({ docId: activeReaderDoc.id, bytes: null, loading: false });
      });
    return () => {
      cancelled = true;
    };
  }, [readerTarget?.docId, activeReaderDoc?.contentHash, readerRetryNonce]);

  const readerFileProp = useMemo(() => {
    if (!activeReaderDoc || !readerPdfState.bytes || readerPdfState.docId !== activeReaderDoc.id) {
      return null;
    }
    return {
      id: activeReaderDoc.id,
      name: activeReaderDoc.name,
      data: readerPdfState.bytes,
    };
  }, [activeReaderDoc?.id, activeReaderDoc?.name, readerPdfState.bytes, readerPdfState.docId]);

  const readerFallbackActive = Boolean(
    readerTarget &&
      (!activeReaderDoc ||
        readerPdfState.loading ||
        readerPdfState.docId !== activeReaderDoc.id ||
        !readerFileProp)
  );
  useBackHandler(readerFallbackActive, () => setReaderTarget(null));

  useEffect(() => {
    const checkTimer = () => {
      if (activeTab === 'focus') return;
      const loaded = loadTimerState(settings.pomodoroFocusMin, settings.pomodoroBreakMin);
      const checked = advanceTimerIfFinished(loaded, Date.now());
      if (checked.finishedNow) {
        saveTimerState(checked.state);
        showToast(
          checked.state.phase === 'break'
            ? isAr
              ? 'انتهت الاستراحة! يمكنك العودة للتركيز.'
              : 'Break finished! Ready to focus again.'
            : isAr
              ? 'انتهت جلسة التركيز! افتح تبويب التركيز لحفظها.'
              : 'Focus session finished! Open Focus to save it.'
        );
      }
    };
    const id = window.setInterval(checkTimer, 3000);
    document.addEventListener('visibilitychange', checkTimer);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', checkTimer);
    };
  }, [activeTab, settings.pomodoroFocusMin, settings.pomodoroBreakMin, isAr]);

  useEffect(() => {
    if (!ready) return;
    const syncReminders = () => {
      void notificationService.rescheduleAll({
        lectures,
        exams,
        tasks,
        language: settings.language,
      });
    };
    syncReminders();
    window.addEventListener(REMINDERS_UPDATED_EVENT, syncReminders);
    return () => {
      window.removeEventListener(REMINDERS_UPDATED_EVENT, syncReminders);
      void notificationService.cancelAll();
    };
  }, [ready, lectures, exams, tasks, settings.language]);

  function updateSettings(partial: Partial<AppSettings>) {
    setSettings((prev) => {
      const next = { ...prev, ...partial };
      saveSettings(next);
      return next;
    });
  }

  const activeSemester =
    semesters.find((s) => s.id === settings.activeSemesterId) ?? semesters[0] ?? null;
  const activeSemesterId = activeSemester?.id ?? '';
  const firstSemesterId = semesters[0]?.id ?? '';

  function belongsToActiveSemester(item: { semesterId?: string | null }): boolean {
    if (!activeSemesterId) return true;
    if (item.semesterId) return item.semesterId === activeSemesterId;
    return activeSemesterId === firstSemesterId;
  }

  const scopedSubjects = subjects.filter(belongsToActiveSemester);
  const scopedDocuments = documents.filter(belongsToActiveSemester);
  const scopedTrashedDocs = trashedDocs.filter(belongsToActiveSemester);
  const scopedTasks = tasks.filter(belongsToActiveSemester);
  const scopedExams = exams.filter(belongsToActiveSemester);
  const scopedStudyPlans = studyPlans.filter(belongsToActiveSemester);
  const scopedLectures = lectures.filter(belongsToActiveSemester);
  const scopedFlashcards = flashcards.filter(belongsToActiveSemester);
  const dueFlashcardsCount = useMemo(
    () => scopedFlashcards.filter((c) => isCardDue(c)).length,
    [scopedFlashcards]
  );
  const dueBadgeLabel =
    dueFlashcardsCount > 99
      ? isAr && settings.numeralStyle === 'arabic_indic'
        ? '+٩٩'
        : '99+'
      : formatLocaleNumber(
          dueFlashcardsCount,
          isAr ? 'ar' : 'en',
          settings.numeralStyle ?? 'western'
        );
  const scopedSessions = sessions.filter(belongsToActiveSemester);
  const scopedAiConversations = aiConversations
    .filter(belongsToActiveSemester)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const activeAiConversation =
    activeAiConvId === null
      ? null
      : activeAiConvId
        ? scopedAiConversations.find((c) => c.id === activeAiConvId) ?? scopedAiConversations[0] ?? null
        : scopedAiConversations[0] ?? null;
  const scopedDocIds = new Set(scopedDocuments.map((d) => d.id));
  const scopedAnnotations = annotations.filter((a) => scopedDocIds.has(a.documentId));
  scopedSubjectsRef.current = scopedSubjects;

  const SUBJECT_COLOR_PALETTE = [
    '#0284c7',
    '#059669',
    '#d97706',
    '#7c3aed',
    '#dc2626',
    '#0f766e',
    '#db2777',
    '#4f46e5',
  ];

  async function ensureSubjectInActiveSemester(
    name: string,
    instructor?: string
  ): Promise<{ subject: Subject; created: boolean }> {
    const cleanName = name.trim();
    const norm = cleanName.toLowerCase();
    const existing = scopedSubjectsRef.current.find(
      (s) => !s.deletedAt && s.name.trim().toLowerCase() === norm
    );
    if (existing) {
      const mergedInstructor = mergeInstructorNames(existing.instructor, instructor) || '';
      if (mergedInstructor && mergedInstructor !== (existing.instructor || '').trim()) {
        const updated = await saveEntity<Subject>('subjects', {
          ...existing,
          instructor: mergedInstructor,
        });
        scopedSubjectsRef.current = scopedSubjectsRef.current.map((s) =>
          s.id === updated.id ? updated : s
        );
        setSubjects((prev) => upsertInList(prev, updated));
        return { subject: updated, created: false };
      }
      return { subject: existing, created: false };
    }
    const createdSub = await saveEntity<Subject>('subjects', {
      semesterId: activeSemesterId || null,
      name: cleanName,
      color: SUBJECT_COLOR_PALETTE[scopedSubjectsRef.current.length % SUBJECT_COLOR_PALETTE.length],
      semester: activeSemester?.name || '',
      instructor: instructor?.trim() || '',
      university: '',
      examDate: null,
      progress: 0,
    });
    scopedSubjectsRef.current = [...scopedSubjectsRef.current, createdSub];
    setSubjects((prev) => upsertInList(prev, createdSub));
    return { subject: createdSub, created: true };
  }

  const unifiedWorkspaceHandlers: UnifiedWorkspaceHandlers = {
    subjects: scopedSubjects,
    documents: scopedDocuments,
    lectures: scopedLectures,
    exams: scopedExams,
    tasks: scopedTasks,
    ensureSubject: ensureSubjectInActiveSemester,
    updateSubject: async (subject) => {
      const saved = await saveEntity<Subject>('subjects', subject);
      setSubjects((prev) => upsertInList(prev, saved));
    },
    deleteSubject: async (subjectId) => {
      await softDeleteEntity<Subject>('subjects', subjectId);
      setSubjects((prev) => prev.filter((s) => s.id !== subjectId));
    },
    saveLecture: async (partial) => {
      const saved = await saveEntity<LectureItem>('lectures', {
        ...partial,
        semesterId: partial.semesterId ?? (activeSemesterId || null),
      });
      setLectures((prev) => upsertInList(prev, saved));
    },
    deleteLecture: async (lectureId) => {
      await softDeleteEntity<LectureItem>('lectures', lectureId);
      setLectures((prev) => prev.filter((l) => l.id !== lectureId));
    },
    saveExam: async (partial) => {
      const saved = await saveEntity<ExamItem>('exams', {
        ...partial,
        semesterId: partial.semesterId ?? (activeSemesterId || null),
      });
      setExams((prev) => upsertInList(prev, saved));
    },
    deleteExam: async (examId) => {
      await softDeleteEntity<ExamItem>('exams', examId);
      setExams((prev) => prev.filter((e) => e.id !== examId));
    },
    saveTask: async (partial) => {
      const saved = await saveEntity<TaskItem>('tasks', {
        ...partial,
        semesterId: partial.semesterId ?? (activeSemesterId || null),
      });
      setTasks((prev) => upsertInList(prev, saved));
    },
    deleteTask: async (taskId) => {
      await softDeleteEntity<TaskItem>('tasks', taskId);
      setTasks((prev) => prev.filter((t) => t.id !== taskId));
    },
    saveCard: async (partial) => {
      const saved = await saveEntity<Flashcard>('flashcards', {
        ...partial,
        semesterId: partial.semesterId ?? (activeSemesterId || null),
      });
      setFlashcards((prev) => upsertInList(prev, saved));
    },
  };

  async function handleUploadFiles(
    files: FileList | File[],
    target?: { subjectId?: string | null; semesterId?: string | null }
  ) {
    const fileList = Array.from(files);
    if (fileList.length === 0) return;

    const targetSemesterId =
      target?.semesterId !== undefined ? target.semesterId : activeSemesterId || null;
    const targetSubjectId = target?.subjectId ?? null;

    setUploadingPdf(true);
    let docToOpen: DocumentMeta | null = null;
    let firstValidPage: number | undefined = 1;

    try {
      const existingAll = await getAllEntities<DocumentMeta>('documents', true);

      for (const file of fileList) {
        let buffer: ArrayBuffer;
        try {
          buffer = await readFileAsArrayBuffer(file);
        } catch {
          showToast(isAr ? `تعذر قراءة الملف ${file.name}` : `Could not read ${file.name}`);
          continue;
        }

        if (!buffer || buffer.byteLength === 0 || !verifyPdfMagicHeader(buffer)) {
          showToast(`${file.name}: ${t.invalidPdfHeader}`);
          continue;
        }

        let contentHash: string;
        try {
          contentHash = await computeContentHash(buffer);
        } catch {
          showToast(isAr ? `تعذر معالجة بصمة الملف ${file.name}` : `Failed to hash ${file.name}`);
          continue;
        }

        const duplicate = existingAll.find(
          (d) =>
            !d.deletedAt &&
            d.contentHash === contentHash &&
            (!d.semesterId || !targetSemesterId || d.semesterId === targetSemesterId)
        );
        if (duplicate) {
          const existingBytes = await getPdfBytes(contentHash);
          if (!existingBytes) {
            await savePdfBytes(contentHash, buffer);
          }
          const updatedDup = await saveEntity<DocumentMeta>('documents', {
            ...duplicate,
            semesterId: duplicate.semesterId ?? targetSemesterId,
            subjectId: targetSubjectId ?? duplicate.subjectId ?? null,
            lastOpenedAt: nowIsoUtc(),
          });
          if (!docToOpen) {
            docToOpen = updatedDup;
            const prevRs = readingStates.find((r) => r.documentId === duplicate.id);
            firstValidPage = prevRs?.page ?? 1;
          }
          showToast(
            isAr
              ? `الملف موجود مسبقًا وتم فتح "${file.name}" (${updatedDup.pageCount} صفحة)`
              : `Opened existing "${file.name}" (${updatedDup.pageCount} pages)`
          );
          continue;
        }

        const inspected = await inspectPdfQuick(buffer);
        if (!inspected.valid) {
          showToast(`${file.name}: ${inspected.error || t.invalidPdfHeader}`);
          continue;
        }
        if (inspected.isPasswordProtected) {
          showToast(`${file.name}: ${t.passwordProtectedPdf}`);
          continue;
        }

        await savePdfBytes(contentHash, buffer);
        const created = await saveEntity<DocumentMeta>('documents', {
          semesterId: targetSemesterId,
          name: file.name || 'document.pdf',
          size: buffer.byteLength,
          contentHash,
          pageCount: inspected.pageCount || 1,
          subjectId: targetSubjectId,
          lastOpenedAt: nowIsoUtc(),
          isPasswordProtected: false,
          isIndexedInCloud: false,
        });

        existingAll.push(created);
        // Build offline local PDF search index in the background without blocking UI
        void indexDocumentInBackground({
          doc: created,
          buffer,
          onProgress: (p) => setPdfIndexProgress(p.active ? p : null),
        });

        if (!docToOpen) {
          docToOpen = created;
          firstValidPage = 1;
        }
        showToast(
          isAr
            ? `تم رفع "${created.name}" (${created.pageCount} صفحة) وحفظه بنجاح`
            : `Uploaded "${created.name}" (${created.pageCount} pages) successfully`
        );
      }

      await refreshAll();
      if (docToOpen) {
        setReaderTarget({ docId: docToOpen.id, page: firstValidPage, doc: docToOpen });
      }
    } catch {
      showToast(
        isAr
          ? 'تعذر حفظ ملف PDF في التخزين المحلي (IndexedDB).'
          : 'Failed to save PDF to local storage.'
      );
    } finally {
      setUploadingPdf(false);
    }
  }

  function openDocumentInReader(docId: string, page?: number) {
    const doc = documents.find((d) => d.id === docId);
    const touchedDoc = doc ? { ...doc, lastOpenedAt: nowIsoUtc() } : undefined;
    if (touchedDoc) {
      setDocuments((prev) => upsertInList(prev, touchedDoc));
      void saveEntity<DocumentMeta>('documents', touchedDoc);
    }
    setReaderTarget({ docId, page, doc: touchedDoc });
  }

  if (!ready) {
    return <WorkspaceBootSkeleton />;
  }

  if (readerTarget) {
    const doc = activeReaderDoc;
    if (!doc) {
      return (
        <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-slate-100 dark:bg-slate-950 text-slate-700 dark:text-slate-200 p-4 text-center">
          <p className="text-sm font-semibold">
            {isAr ? 'تعذر العثور على هذا المستند.' : 'Document could not be found.'}
          </p>
          <button
            type="button"
            onClick={() => setReaderTarget(null)}
            className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold cursor-pointer"
          >
            {isAr ? 'رجوع' : 'Back'}
          </button>
        </div>
      );
    }

    const isLoadingPdf = readerPdfState.loading || readerPdfState.docId !== doc.id;
    return (
      <>
        {isLoadingPdf ? (
          <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-slate-100 dark:bg-slate-950 text-slate-700 dark:text-slate-200 p-4">
            <div className="w-8 h-8 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
            <p className="text-sm font-medium">
              {isAr ? `جاري فتح "${doc.name}"...` : `Opening "${doc.name}"...`}
            </p>
            <button
              type="button"
              onClick={() => setReaderTarget(null)}
              className="px-4 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-semibold cursor-pointer"
            >
              {isAr ? 'رجوع' : 'Back'}
            </button>
          </div>
        ) : !readerFileProp ? (
          <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-slate-100 dark:bg-slate-950 text-slate-700 dark:text-slate-200 p-4 text-center">
            <p className="text-sm font-semibold">
              {isAr
                ? 'تعذر العثور على بيانات ملف PDF في التخزين المحلي.'
                : 'Could not find PDF bytes in local storage.'}
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setReaderRetryNonce((n) => n + 1)}
                className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold cursor-pointer"
              >
                {isAr ? 'إعادة المحاولة' : 'Retry'}
              </button>
              <button
                type="button"
                onClick={() => setReaderTarget(null)}
                className="px-4 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-semibold cursor-pointer"
              >
                {isAr ? 'العودة إلى المكتبة' : 'Back to Library'}
              </button>
            </div>
          </div>
        ) : (
          <ErrorBoundary
            language={settings.language}
            resetKey={doc.id}
            onGoHome={() => setReaderTarget(null)}
          >
            <Suspense fallback={<WorkspaceBootSkeleton />}>
              <PdfReader
            file={readerFileProp}
            document={doc}
            docId={doc.id}
            docHash={doc.contentHash}
            initialPage={readerTarget.page}
            subjectName={scopedSubjects.find((s) => s.id === doc.subjectId)?.name || ''}
            flashcards={scopedFlashcards.filter((c) => c.documentId === doc.id || (doc.subjectId && c.subjectId === doc.subjectId))}
            onAddRevisionTask={async (params: {
              subjectId: string | null;
              subjectName: string;
              weakTopics: string[];
            }) => {
              const tomorrow = new Date();
              tomorrow.setDate(tomorrow.getDate() + 1);
              const dueDate = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`;
              const topicsLabel = params.weakTopics.slice(0, 3).join('، ');
              const saved = await saveEntity<TaskItem>('tasks', {
                semesterId: activeSemesterId || null,
                kind: 'study',
                title: isAr
                  ? `مراجعة مواضيع ضعيفة (${params.subjectName}): ${topicsLabel}`
                  : `Review weak topics (${params.subjectName}): ${topicsLabel}`,
                subjectId: params.subjectId ?? doc.subjectId ?? null,
                dueDate,
                scheduledTime: '18:00',
                priority: 'high',
                estimatedMinutes: 30,
                completed: false,
                rescheduleCount: 0,
                documentId: doc.id,
              });
              setTasks((prev) => upsertInList(prev, saved));
              showToast(
                isAr ? 'أُضيفت مهمة المراجعة إلى خطتك ليوم غد' : 'Added review task for tomorrow'
              );
            }}
            onCreateFlashcards={async (
              drafts: Array<{
                front: string;
                back: string;
                cardType?: Flashcard['cardType'];
                options?: string[];
                correctOptionIndex?: number;
                documentId?: string | null;
                page?: number | null;
                subjectId?: string | null;
                topic?: string | null;
              }>
            ) => {
              const savedCards: Flashcard[] = [];
              for (const d of drafts) {
                const saved = await saveEntity<Flashcard>('flashcards', {
                  semesterId: activeSemesterId || null,
                  front: d.front.slice(0, 1000),
                  back: d.back.slice(0, 1000),
                  cardType: d.cardType ?? 'qa',
                  ...(Array.isArray(d.options) && d.options.length > 0
                    ? { options: d.options, correctOptionIndex: d.correctOptionIndex ?? 0 }
                    : {}),
                  documentId: d.documentId ?? doc.id,
                  page: d.page ?? null,
                  subjectId: d.subjectId ?? doc.subjectId ?? null,
                  topic: d.topic ?? null,
                  reviewAttempts: 0,
                  reviewLapses: 0,
                  ease: 2.5,
                  interval: 0,
                  reps: 0,
                  due: nowIsoUtc(),
                });
                savedCards.push(saved);
              }
              if (savedCards.length > 0) {
                setFlashcards((prev) => [...prev, ...savedCards]);
                const firstTopic = savedCards[0].topic?.trim();
                const subName = scopedSubjects.find((s) => s.id === (savedCards[0].subjectId ?? doc.subjectId))?.name;
                const pathParts = [
                  subName || (isAr ? 'عام' : 'General'),
                  doc.name.replace(/\.pdf$/i, '').replace(/_/g, ' '),
                  ...(firstTopic ? [firstTopic] : []),
                ].join(isAr ? ' ‹ ' : ' › ');
                showToast(
                  isAr
                    ? `تم حفظ ${savedCards.length} بطاقة في: ${pathParts}`
                    : `Saved ${savedCards.length} flashcards in: ${pathParts}`
                );
              }
            }}
            onPageChange={(page: number) => {
              const existingRs = readingStates.find((r) => r.documentId === doc.id);
              if (existingRs?.page === page) return;
              void saveEntity<ReadingState>('reading_states', {
                id: existingRs?.id,
                documentId: doc.id,
                page,
                zoom: existingRs?.zoom ?? 1,
                viewMode: existingRs?.viewMode ?? 'continuous',
                readerTheme: existingRs?.readerTheme ?? 'light',
                offsetX: existingRs?.offsetX ?? 0,
                offsetY: existingRs?.offsetY ?? 0,
              }).then((saved) => {
                setReadingStates((prev) => upsertInList(prev, saved));
              });
            }}
            onBack={() => {
              setReaderTarget(null);
            }}
            onAskAi={({
              pageNumber,
              docTitle,
            }: {
              pageNumber: number;
              docTitle: string;
              prompt?: string;
            }) => {
              const pageCanvas = document
                .getElementById(`pdf-page-${pageNumber}`)
                ?.querySelector('canvas') as HTMLCanvasElement | null;
              const pageDataUrl = pageCanvas
                ? pageCanvas.toDataURL('image/jpeg', 0.78)
                : undefined;
              const pageImageBase64 = pageDataUrl ? pageDataUrl.split(',')[1] : undefined;
              setActivePdfContext({
                docId: doc.id,
                docName: docTitle || doc.name,
                page: pageNumber,
                pageCount: doc.pageCount,
                pageText: '',
              });
              setReaderAiLaunch({
                docId: doc.id,
                docName: docTitle || doc.name,
                page: pageNumber,
                pageCount: doc.pageCount,
                pageText: '',
                pageImageBase64,
                pagePreviewDataUrl: pageDataUrl,
                token: Date.now(),
              });
              setReaderTarget(null);
              setActiveTab('ai');
            }}
          />
            </Suspense>
          </ErrorBoundary>
        )}
        {toast && (
          <div
            role="status"
            aria-live="polite"
            className="fixed inset-x-4 sm:inset-x-auto sm:end-4 sm:max-w-sm bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] z-50 rounded-xl bg-slate-800 dark:bg-slate-100 text-white dark:text-slate-900 px-4 py-3 text-sm font-medium shadow-md text-center sm:text-start"
          >
            {toast}
          </div>
        )}
      </>
    );
  }

  // 5 clean core mobile bottom tabs: Home, Library, centered AI orb, Tasks, More
  const isOverflowTabActive =
    activeTab === 'review' ||
    activeTab === 'subjects' ||
    activeTab === 'focus' ||
    activeTab === 'calculator' ||
    activeTab === 'translation' ||
    activeTab === 'settings';

  const overflowNavItems: Array<{
    id: NavTab;
    label: string;
    desc: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    {
      id: 'review',
      label: t.navReview,
      desc: isAr ? 'بطاقات التكرار المتباعد' : 'Spaced repetition cards',
      icon: Layers,
      badge: dueFlashcardsCount,
    },
    {
      id: 'subjects',
      label: isAr ? 'المواد الدراسية' : 'Subjects',
      desc: isAr ? 'تنظيم المقررات والألوان والمحتوى' : 'Organize courses and colors',
      icon: FolderKanban,
    },
    {
      id: 'focus',
      label: isAr ? 'مؤقت التركيز' : 'Focus Timer',
      desc: isAr ? 'جلسات بومودورو وتتبع الدقائق' : 'Pomodoro sessions and tracking',
      icon: Timer,
    },
    {
      id: 'calculator',
      label: isAr ? 'الحاسبة العلمية' : 'Calculator',
      desc: isAr ? 'معادلات ودوال وسجل حسابات' : 'Equations, functions & history',
      icon: Calculator,
    },
    {
      id: 'translation',
      label: isAr ? 'الترجمة' : 'Translation',
      desc: isAr ? 'حزم بدون نت، الوضع الافتراضي، القاموس والسجل' : 'Offline packs, mode, glossary & history',
      icon: Languages,
    },
    {
      id: 'settings',
      label: t.navSettings,
      desc: isAr ? 'المظهر واللغة والنسخ الاحتياطي' : 'Appearance, language & backup',
      icon: Settings,
    },
  ];

  const bottomTabs: Array<{
    id: NavTab | 'more';
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
    isCenterOrb?: boolean;
  }> = [
    { id: 'home', label: t.navHome, icon: Home },
    { id: 'library', label: t.navLibrary, icon: Library },
    { id: 'ai', label: isAr ? 'الذكاء' : 'AI', icon: Sparkles, isCenterOrb: true },
    { id: 'tasks', label: t.navTasks, icon: CheckSquare },
    { id: 'more', label: isAr ? 'المزيد' : 'More', icon: MoreHorizontal, badge: dueFlashcardsCount },
  ];

  const desktopNavItems: Array<{
    id: NavTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'home', label: t.navHome, icon: Home },
    { id: 'library', label: t.navLibrary, icon: Library },
    { id: 'tasks', label: t.navTasks, icon: CheckSquare },
    { id: 'review', label: t.navReview, icon: Layers },
    { id: 'subjects', label: isAr ? 'المواد' : 'Subjects', icon: FolderKanban },
    { id: 'focus', label: isAr ? 'التركيز' : 'Focus', icon: Timer },
    { id: 'ai', label: isAr ? 'المساعد الذكي' : 'AI Assistant', icon: Sparkles },
    { id: 'calculator', label: isAr ? 'الحاسبة العلمية' : 'Calculator', icon: Calculator },
    { id: 'translation', label: isAr ? 'الترجمة' : 'Translation', icon: Languages },
    { id: 'settings', label: t.navSettings, icon: Settings },
  ];

  const useChatSpecificWp =
    activeTab === 'ai' && appearanceConfig.chatWallpaper !== 'default';
  const activeWpKind = useChatSpecificWp
    ? appearanceConfig.chatWallpaper
    : appearanceConfig.homeWallpaper;
  const activeWpCustomImage = useChatSpecificWp
    ? appearanceConfig.chatCustomImage
    : appearanceConfig.homeCustomImage;
  const activeWpDimOpacity = useChatSpecificWp
    ? appearanceConfig.chatDimOpacity
    : appearanceConfig.homeDimOpacity;
  const showGlobalWp =
    activeWpKind !== 'default' &&
    (useChatSpecificWp ||
      activeTab === 'home' ||
      appearanceConfig.applyWallpaperGlobally);
  const isGlobalAnimWp = showGlobalWp && activeWpKind.startsWith('anim_');
  const isDarkEffective =
    settings.theme === 'dark' ||
    (settings.theme === 'auto' &&
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);
  const globalWpClass =
    showGlobalWp && activeWpKind !== 'custom' && !isGlobalAnimWp
      ? useChatSpecificWp
        ? `smax-wp-chat-${activeWpKind}`
        : `smax-wp-home-${activeWpKind}`
      : '';

  return (
    <div className="relative min-h-screen w-full max-w-full overflow-x-clip flex flex-col bg-[var(--smax-bg)] text-[var(--smax-text)]">
      {/* Global Wallpaper Backdrop (Interactive 4K Canvas, Static, or Uploaded from Phone) */}
      {showGlobalWp && (
        <div
          aria-hidden="true"
          className={`fixed inset-0 z-0 pointer-events-none transition-opacity duration-300 ${globalWpClass}`}
          style={
            activeWpKind === 'custom' && activeWpCustomImage
              ? {
                  backgroundImage: `url("${activeWpCustomImage}")`,
                  backgroundSize: 'cover',
                  backgroundPosition: 'center',
                }
              : undefined
          }
        >
          {isGlobalAnimWp && (
            <InteractiveWallpaperCanvas
              kind={activeWpKind as InteractiveWallpaperKind}
              isDark={isDarkEffective}
              animated={appearanceConfig.animatedGlow}
              speed={appearanceConfig.glowSpeed}
            />
          )}
          {activeWpKind === 'custom' && (
            <div
              className="absolute inset-0 bg-slate-950"
              style={{ opacity: activeWpDimOpacity }}
            />
          )}
        </div>
      )}
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,application/pdf"
        multiple
        tabIndex={-1}
        aria-hidden="true"
        className="sr-only"
        onChange={(e) => {
          const picked = e.currentTarget.files ? Array.from(e.currentTarget.files) : [];
          e.currentTarget.value = '';
          if (picked.length > 0) {
            void handleUploadFiles(picked);
          }
        }}
      />

      {/* Minimal Top Header — hidden on mobile Home and completely hidden on Calculator to maximize viewport height */}
      <header
        className={`sticky top-0 z-30 pt-safe border-b border-[var(--smax-border)] bg-[var(--smax-glass-bg)] backdrop-blur-xl px-3 sm:px-5 lg:px-6 ${
          activeTab === 'calculator' ? 'hidden' : activeTab === 'home' ? 'hidden lg:block' : ''
        }`}
      >
        <div className="max-w-6xl mx-auto h-14 flex items-center justify-between gap-2 min-w-0">
          <button
            type="button"
            onClick={() => {
              setActiveTab('home');
              setHomeSearchOpen(false);
            }}
            className="min-h-12 inline-flex items-center gap-2 text-lg font-bold font-display tracking-tight text-[var(--smax-text)] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span className="w-7 h-7 rounded-xl smax-accent-bg inline-flex items-center justify-center shadow-xs shrink-0">
              <BookOpen className="w-4 h-4" />
            </span>
            <span>{t.appName}</span>
          </button>

          <div className="flex items-center gap-2 shrink-0">
            {activeTab === 'home' ? (
              <button
                type="button"
                aria-label={isAr ? (homeSearchOpen ? 'إغلاق البحث' : 'بحث') : homeSearchOpen ? 'Close search' : 'Search'}
                aria-expanded={homeSearchOpen}
                onClick={() => setHomeSearchOpen((prev) => !prev)}
                className={`min-w-12 min-h-12 rounded-full inline-flex items-center justify-center border transition-colors cursor-pointer ${
                  homeSearchOpen
                    ? 'smax-accent-bg border-transparent'
                    : 'border-[var(--smax-border)] bg-[var(--smax-surface-subtle)] hover:opacity-90 text-[var(--smax-text-secondary)]'
                }`}
              >
                {homeSearchOpen ? <X className="w-5 h-5" /> : <Search className="w-5 h-5" />}
              </button>
            ) : (
              <>
                <PWAInstallButton language={settings.language} variant="header" />
                {(activeTab === 'subjects' ||
                  activeTab === 'focus' ||
                  activeTab === 'ai' ||
                  activeTab === 'calculator') && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('home')}
                    className="lg:hidden min-h-12 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--smax-border)] bg-[var(--smax-surface)] hover:bg-[var(--smax-surface-subtle)] active:scale-[0.98] text-[var(--smax-text-secondary)] text-xs font-medium transition-all whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {isAr ? <ArrowRight className="w-4 h-4 shrink-0" /> : <ArrowLeft className="w-4 h-4 shrink-0" />}
                    <span>{t.navHome}</span>
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </header>

      {/* Responsive Body Shell: Desktop Sidebar (>=1024px) + Main Content */}
      <div className="flex-1 flex w-full min-w-0 max-w-6xl mx-auto">
        <aside
          aria-label={isAr ? 'القائمة الجانبية' : 'Sidebar Navigation'}
          className={`hidden lg:flex lg:flex-col lg:w-60 shrink-0 border-e border-[var(--smax-border)] bg-[var(--smax-surface)]/80 px-3 py-4 gap-1 sticky self-start overflow-y-auto ${
            activeTab === 'calculator' ? 'top-0 h-[100dvh]' : 'top-14 h-[calc(100dvh-3.5rem)]'
          }`}
        >
          {desktopNavItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => setActiveTab(item.id)}
                className={`min-h-12 w-full flex items-center gap-3 px-3 rounded-xl text-sm font-semibold transition-colors cursor-pointer text-start ${
                  active
                    ? 'bg-[var(--smax-accent-soft)] text-[var(--smax-accent)]'
                    : 'text-[var(--smax-text-secondary)] hover:bg-[var(--smax-surface-subtle)] hover:text-[var(--smax-text)]'
                }`}
              >
                <Icon className="w-5 h-5 shrink-0" />
                <span className="truncate flex-1">{item.label}</span>
                {item.id === 'review' && dueFlashcardsCount > 0 && (
                  <span
                    aria-label={isAr ? `${dueFlashcardsCount} بطاقة مستحقة` : `${dueFlashcardsCount} due`}
                    className="min-w-6 h-5 px-1.5 rounded-full text-[11px] font-bold bg-[var(--smax-accent)] text-[var(--smax-accent-fg)] inline-flex items-center justify-center tabular-nums"
                  >
                    {dueBadgeLabel}
                  </span>
                )}
              </button>
            );
          })}
        </aside>

        {/* Main Content Area */}
        <main
          className={
            activeTab === 'calculator'
              ? 'relative flex-1 w-full min-w-0 max-w-5xl mx-auto h-[100dvh] overflow-hidden px-1 sm:px-3 lg:px-4 pt-[max(0.25rem,env(safe-area-inset-top,0px))] pb-[max(0.25rem,env(safe-area-inset-bottom,0px))] lg:py-2'
              : 'relative flex-1 w-full min-w-0 max-w-5xl mx-auto px-3 sm:px-5 lg:px-6 pt-3 sm:pt-4 pb-safe-nav'
          }
        >
          <div
            key={activeTab}
            className={activeTab === 'calculator' ? 'smax-page-enter h-full min-h-0' : 'smax-page-enter space-y-3.5'}
          >
          <ErrorBoundary
            language={settings.language}
            resetKey={activeTab}
            onGoHome={() => setActiveTab('home')}
          >
          <Suspense fallback={<WorkspaceBootSkeleton />}>
        {activeTab === 'home' && (
          <HomeScreen
            t={t}
            settings={settings}
            subjects={scopedSubjects}
            documents={scopedDocuments}
            tasks={scopedTasks}
            exams={scopedExams}
            lectures={scopedLectures}
            studyPlans={scopedStudyPlans}
            activeSemester={activeSemester}
            flashcards={scopedFlashcards}
            sessions={scopedSessions}
            readingStates={readingStates}
            annotations={scopedAnnotations}
            searchOpen={homeSearchOpen}
            onCloseSearch={() => setHomeSearchOpen(false)}
            onOpenMenu={() => setDrawerOpen(true)}
            onOpenDocument={openDocumentInReader}
            onNavigate={(tab) => {
              setHomeSearchOpen(false);
              setActiveTab(tab);
            }}
            uploadingPdf={uploadingPdf}
            onTriggerUpload={() => fileInputRef.current?.click()}
            onSaveTask={async (partial) => {
              const saved = await saveEntity<TaskItem>('tasks', {
                ...partial,
                semesterId: partial.semesterId ?? (activeSemesterId || null),
              });
              setTasks((prev) => upsertInList(prev, saved));
            }}
            onEditTaskInPlanner={(taskId) => {
              setPlannerEditIntent({ kind: 'task', id: taskId });
              setActiveTab('tasks');
            }}
            onEditExamInPlanner={(examId) => {
              setPlannerEditIntent({ kind: 'exam', id: examId });
              setActiveTab('tasks');
            }}
          />
        )}

        {activeTab === 'library' && (
          <LibraryScreen
            t={t}
            language={settings.language}
            documents={scopedDocuments}
            trashedDocuments={scopedTrashedDocs}
            subjects={scopedSubjects}
            semesters={semesters}
            activeSemesterId={activeSemesterId}
            allDocuments={documents}
            allSubjects={subjects}
            readingStates={readingStates}
            uploadingPdf={uploadingPdf}
            indexProgress={pdfIndexProgress}
            onUploadFiles={handleUploadFiles}
            onOpenDocument={openDocumentInReader}
            onRenameDocument={async (doc, nextName) => {
              await saveEntity<DocumentMeta>('documents', { ...doc, name: nextName });
              await refreshAll();
            }}
            onMoveDocument={async (doc, subjectId) => {
              await saveEntity<DocumentMeta>('documents', { ...doc, subjectId });
              await refreshAll();
            }}
            onTrashDocument={async (docId) => {
              await softDeleteEntity<DocumentMeta>('documents', docId);
              await refreshAll();
            }}
            onRestoreDocument={async (docId) => {
              await restoreEntity<DocumentMeta>('documents', docId);
              await refreshAll();
            }}
            onHardDeleteDocument={async (docId) => {
              await hardDeleteEntity('documents', docId);
              await refreshAll();
            }}
          />
        )}

        {activeTab === 'subjects' && (
          <SubjectsScreen
            t={t}
            language={settings.language}
            subjects={scopedSubjects}
            documents={scopedDocuments}
            tasks={scopedTasks}
            flashcards={scopedFlashcards}
            onSaveSubject={async (partial) => {
              const saved = await saveEntity<Subject>('subjects', {
                ...partial,
                semesterId: partial.semesterId ?? (activeSemesterId || null),
                semester: partial.semester || activeSemester?.name || '',
              });
              setSubjects((prev) => upsertInList(prev, saved));
            }}
            onDeleteSubject={async (id) => {
              await softDeleteEntity<Subject>('subjects', id);
              setSubjects((prev) => prev.filter((s) => s.id !== id));
            }}
            onSaveFlashcards={async (drafts) => {
              const savedCards: Flashcard[] = [];
              for (const d of drafts) {
                const saved = await saveEntity<Flashcard>('flashcards', {
                  front: d.front.slice(0, 1000),
                  back: d.back.slice(0, 1000),
                  cardType: d.cardType ?? 'qa',
                  documentId: d.documentId ?? null,
                  page: d.page ?? null,
                  subjectId: d.subjectId ?? null,
                  topic: d.topic ?? null,
                  reviewAttempts: 0,
                  reviewLapses: 0,
                  ease: 2.5,
                  interval: 0,
                  reps: 0,
                  due: nowIsoUtc(),
                });
                savedCards.push(saved);
              }
              if (savedCards.length > 0) {
                setFlashcards((prev) => [...prev, ...savedCards]);
                showToast(
                  isAr
                    ? `تم تحويل ${savedCards.length} خطأ إلى بطاقات مراجعة`
                    : `Saved ${savedCards.length} mistake cards`
                );
              }
            }}
            onAddRevisionTask={async (params) => {
              const tomorrow = new Date();
              tomorrow.setDate(tomorrow.getDate() + 1);
              const dueDate = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`;
              const topicsLabel = params.weakTopics.slice(0, 3).join('، ');
              const saved = await saveEntity<TaskItem>('tasks', {
                semesterId: activeSemesterId || null,
                kind: 'study',
                title: isAr
                  ? `مراجعة مواضيع ضعيفة (${params.subjectName}): ${topicsLabel}`
                  : `Review weak topics (${params.subjectName}): ${topicsLabel}`,
                subjectId: params.subjectId,
                dueDate,
                scheduledTime: '18:00',
                priority: 'high',
                estimatedMinutes: 30,
                completed: false,
                rescheduleCount: 0,
              });
              setTasks((prev) => upsertInList(prev, saved));
              showToast(
                isAr ? 'أُضيفت مهمة المراجعة إلى خطتك ليوم غد' : 'Added review task for tomorrow'
              );
            }}
          />
        )}

        {activeTab === 'tasks' && (
          <TasksTab
            t={t}
            settings={settings}
            tasks={scopedTasks}
            subjects={scopedSubjects}
            exams={scopedExams}
            documents={scopedDocuments}
            dailyGoalMinutes={settings.dailyGoalMinutes}
            studyPlans={scopedStudyPlans}
            allStudyPlans={studyPlans}
            lectures={scopedLectures}
            activeSemester={activeSemester}
            activeSemesterId={activeSemesterId}
            initialEditIntent={plannerEditIntent}
            onConsumeEditIntent={() => setPlannerEditIntent(null)}
            ensureSubjectInActiveSemester={ensureSubjectInActiveSemester}
            onTasksChange={setTasks}
            onExamsChange={setExams}
            onStudyPlansChange={setStudyPlans}
            onLecturesChange={setLectures}
            onSessionsChange={setSessions}
            onOpenDocument={openDocumentInReader}
            onNotify={showToast}
            onOpenAiImport={() => setShowImageImportModal(true)}
            onOpenAiAssistant={() => setActiveTab('ai')}
            onStartFocus={() => setActiveTab('focus')}
          />
        )}

        {activeTab === 'focus' && (
          <FocusScreen
            t={t}
            language={settings.language}
            hapticsEnabled={settings.haptics}
            subjects={scopedSubjects}
            tasks={scopedTasks}
            documents={scopedDocuments}
            sessions={scopedSessions}
            defaultFocusMin={settings.pomodoroFocusMin}
            defaultBreakMin={settings.pomodoroBreakMin}
            onUpdateFocusDefaults={(focusMin, breakMin) => {
              updateSettings({ pomodoroFocusMin: focusMin, pomodoroBreakMin: breakMin });
            }}
            onCompleteTask={async (taskId) => {
              const target = tasks.find((tk) => tk.id === taskId);
              if (!target) return;
              const saved = await saveEntity<TaskItem>('tasks', {
                ...target,
                completed: true,
                completedAt: nowIsoUtc(),
              });
              setTasks((prev) => upsertInList(prev, saved));
              showToast(isAr ? 'تم تحديد المهمة كمُنجزة' : 'Task marked complete');
            }}
            onSaveSession={async (partial) => {
              const saved = await saveEntity<StudySession>('sessions', {
                ...partial,
                semesterId: partial.semesterId ?? (activeSemesterId || null),
              });
              setSessions((prev) => upsertInList(prev, saved));
              showToast(isAr ? 'تم حفظ جلسة التركيز' : 'Study session saved');
            }}
          />
        )}

        {activeTab === 'review' && (
          <ReviewScreen
            t={t}
            language={settings.language}
            hapticsEnabled={settings.haptics}
            flashcards={scopedFlashcards}
            subjects={scopedSubjects}
            documents={scopedDocuments}
            onSaveCard={async (partial) => {
              const saved = await saveEntity<Flashcard>('flashcards', {
                ...partial,
                semesterId: partial.semesterId ?? (activeSemesterId || null),
              });
              setFlashcards((prev) => upsertInList(prev, saved));
            }}
            onDeleteCard={async (id) => {
              await softDeleteEntity<Flashcard>('flashcards', id);
              setFlashcards((prev) => prev.filter((c) => c.id !== id));
            }}
            onOpenDocument={openDocumentInReader}
          />
        )}

        {activeTab === 'ai' && !authSession && (
          <AuthScreen
            language={settings.language}
            cloudMode
            onAuthenticated={(session) => {
              setAuthSession(session);
            }}
            onBack={() => setActiveTab('home')}
          />
        )}

        {activeTab === 'ai' && authSession && (
          <AiAssistantScreen
            t={t}
            settings={settings}
            documents={scopedDocuments}
            readingStates={readingStates}
            activeSemester={activeSemester}
            studyPlans={scopedStudyPlans}
            subjects={scopedSubjects}
            lectures={scopedLectures}
            exams={scopedExams}
            tasks={scopedTasks}
            workspaceHandlers={unifiedWorkspaceHandlers}
            activePdfContext={activePdfContext}
            readerAiLaunch={readerAiLaunch}
            onConsumeReaderAiLaunch={() => setReaderAiLaunch(null)}
            conversation={activeAiConversation}
            conversations={scopedAiConversations}
            onSelectConversation={(convId) => {
              setActiveAiConvId(convId);
              try {
                localStorage.setItem(
                  'smax_active_ai_conv_id_v1',
                  convId === null ? '__none__' : convId
                );
              } catch {
                // ignore storage errors
              }
            }}
            onNavigateTab={(tab) => setActiveTab(tab)}
            onOpenDocument={openDocumentInReader}
            onSaveCard={async (partial) => {
              const saved = await saveEntity<Flashcard>('flashcards', {
                ...partial,
                semesterId: partial.semesterId ?? (activeSemesterId || null),
              });
              setFlashcards((prev) => upsertInList(prev, saved));
            }}
            onSaveNoteToLibrary={async ({ documentId, page, title, body }) => {
              const saved = await saveEntity<Annotation>('annotations', {
                documentId,
                page,
                kind: 'note',
                x: 0.5,
                y: 0.45,
                w: 0.05,
                h: 0.05,
                rects: [],
                color: '#0284c7',
                title,
                body,
                locked: false,
              });
              setAnnotations((prev) => upsertInList(prev, saved));
              const doc = documents.find((d) => d.id === documentId);
              showToast(
                isAr
                  ? `تم حفظ الملاحظة في "${doc?.name.replace(/_/g, ' ') || 'المكتبة'}" (صفحة ${page})`
                  : `Saved note to "${doc?.name.replace(/_/g, ' ') || 'Library'}" (p.${page})`
              );
            }}
            onPinReplyToPdfPage={async ({ documentId, page, title, body }) => {
              const saved = await saveEntity<Annotation>('annotations', {
                documentId,
                page,
                kind: 'note',
                x: 0.5,
                y: 0.45,
                w: 0.05,
                h: 0.05,
                rects: [],
                color: '#0284c7',
                title,
                body,
                locked: false,
              });
              setAnnotations((prev) => upsertInList(prev, saved));
              openDocumentInReader(documentId, page);
              showToast(
                isAr
                  ? `تم تثبيت الرد كملصق في الصفحة ${page}`
                  : `Pinned reply as sticker on page ${page}`
              );
            }}
            onSaveConversation={async ({ id, title, messages: nextMsgs }: { id?: string; title: string; messages: AiChatMessage[] }) => {
              const saved = await saveEntity<AiConversation>('ai_conversations', {
                id,
                semesterId: activeSemesterId || null,
                title,
                messages: nextMsgs,
              });
              setAiConversations((prev) => upsertInList(prev, saved));
              setActiveAiConvId(saved.id);
              try {
                localStorage.setItem('smax_active_ai_conv_id_v1', saved.id);
              } catch {
                // ignore storage errors
              }
              return saved;
            }}
            onClearConversation={async (conversationId) => {
              await softDeleteEntity<AiConversation>('ai_conversations', conversationId);
              setAiConversations((prev) => prev.filter((c) => c.id !== conversationId));
              setActiveAiConvId((prev) => {
                const next = prev === conversationId || prev === undefined ? null : prev;
                try {
                  localStorage.setItem(
                    'smax_active_ai_conv_id_v1',
                    next === null ? '__none__' : next
                  );
                } catch {
                  // ignore storage errors
                }
                return next;
              });
            }}
            onNotify={showToast}
            onSavePdfToLibrary={async ({ buffer, fileName, pageCount, contentHash }) => {
              const duplicate = scopedDocuments.find(
                (d) => !d.deletedAt && d.contentHash === contentHash
              );
              if (duplicate) {
                const existingBytes = await getPdfBytes(contentHash);
                if (!existingBytes) {
                  await savePdfBytes(contentHash, buffer);
                }
                showToast(isAr ? `${fileName} موجود بالفعل في المكتبة` : `${fileName} already in library`);
                return duplicate;
              }
              await savePdfBytes(contentHash, buffer);
              const created = await saveEntity<DocumentMeta>('documents', {
                semesterId: activeSemesterId || null,
                name: fileName,
                size: buffer.byteLength,
                contentHash,
                pageCount: pageCount || 1,
                subjectId: null,
                lastOpenedAt: nowIsoUtc(),
                isPasswordProtected: false,
                isIndexedInCloud: false,
              });
              setDocuments((prev) => upsertInList(prev, created));
              showToast(isAr ? `تم حفظ ${fileName} في المكتبة` : `Saved ${fileName} to library`);
              return created;
            }}
          />
        )}

        {activeTab === 'calculator' && (
          <CalculatorScreen
            language={settings.language}
            documents={scopedDocuments}
            onGoHome={() => setActiveTab('home')}
            onPinToDocument={async ({ documentId, page, expr, result }) => {
              const saved = await saveEntity<Annotation>('annotations', {
                documentId,
                page,
                kind: 'calc',
                x: 0.5,
                y: 0.45,
                w: 0.05,
                h: 0.05,
                rects: [],
                color: '#0284c7',
                title: `${expr} = ${result}`,
                body: isAr
                  ? `حساب مسجل من الحاسبة العلمية في الصفحة ${page}`
                  : `Saved from Scientific Calculator on page ${page}`,
                locked: false,
              });
              setAnnotations((prev) => upsertInList(prev, saved));
              showToast(isAr ? `تم إدراج النتيجة في الصفحة ${page}` : `Pinned to page ${page}`);
            }}
          />
        )}

        {activeTab === 'translation' && (
          <TranslationSettingsScreen
            language={settings.language}
            onNotify={showToast}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsScreen
            t={t}
            settings={settings}
            focusGroup={settingsFocusGroup}
            focusNonce={settingsFocusNonce}
            semesters={semesters}
            subjects={subjects}
            studyPlans={studyPlans}
            activeSemesterId={activeSemesterId}
            onSelectSemester={(id) => updateSettings({ activeSemesterId: id })}
            onSaveSemester={async (partial) => {
              const saved = await saveEntity<SemesterItem>('semesters', partial);
              setSemesters((prev) =>
                upsertInList(prev, saved).sort((a, b) => a.startDate.localeCompare(b.startDate))
              );
              updateSettings({ activeSemesterId: saved.id });
            }}
            onDeleteSemester={async (id) => {
              await softDeleteEntity<SemesterItem>('semesters', id);
              const remaining = semesters.filter((s) => s.id !== id);
              setSemesters(remaining);
              if (activeSemesterId === id) {
                updateSettings({ activeSemesterId: remaining[0]?.id ?? '' });
              }
            }}
            onMoveSubjectToSemester={async (subjectId, targetSemesterId) => {
              const target = subjects.find((s) => s.id === subjectId);
              if (!target) return;
              const saved = await saveEntity<Subject>('subjects', {
                ...target,
                id: target.id,
                semesterId: targetSemesterId,
              });
              setSubjects((prev) => upsertInList(prev, saved));
              window.dispatchEvent(new Event(DATA_UPDATED_EVENT));
              showToast(isAr ? 'تم نقل المادة إلى الفصل المحدد' : 'Subject moved to semester');
            }}
            onMovePlanToSemester={async (planId, targetSemesterId) => {
              const target = studyPlans.find((p) => p.id === planId);
              if (!target) return;
              const saved = await saveEntity<StudyPlanItem>('study_plans', {
                ...target,
                id: target.id,
                semesterId: targetSemesterId,
              });
              setStudyPlans((prev) => upsertInList(prev, saved));
              window.dispatchEvent(new Event(DATA_UPDATED_EVENT));
              showToast(isAr ? 'تم نقل الخطة إلى الفصل المحدد' : 'Study plan moved to semester');
            }}
            onOpenImageImport={() => setShowImageImportModal(true)}
            onUpdateSettings={updateSettings}
            onReplayOnboarding={() => setShowOnboarding(true)}
            indexProgress={pdfIndexProgress}
            onRebuildPdfIndex={() =>
              rebuildAllDocumentIndexes({
                docs: documents.filter((d) => !d.deletedAt),
                getBytes: getPdfBytes,
                onProgress: (p) => setPdfIndexProgress(p.active ? p : null),
              })
            }
            onRefreshAfterBackupImport={async () => {
              const nextActiveId = await ensureSemestersInitialized();
              setSettings({ ...loadSettings(), activeSemesterId: loadSettings().activeSemesterId || nextActiveId });
              await refreshAll();
              showToast(isAr ? 'تمت استعادة النسخة الاحتياطية بنجاح' : 'Backup restored');
            }}
            onClearLocalData={async () => {
              await clearAllLocalData();
              setSemesters([]);
              setStudyPlans([]);
              setLectures([]);
              setSubjects([]);
              setDocuments([]);
              setTrashedDocs([]);
              setTasks([]);
              setExams([]);
              setSessions([]);
              setFlashcards([]);
              setAiConversations([]);
              setReadingStates([]);
              setAnnotations([]);
              setBookmarks([]);
              setActiveAiConvId(undefined);
              setActivePdfContext(null);
              setReaderAiLaunch(null);
              setPlannerEditIntent(null);
              setReaderTarget(null);
              const nextSemId = await ensureSemestersInitialized();
              setSettings({
                ...loadSettings(),
                activeSemesterId: nextSemId,
                onboardingCompleted: isOnboardingDone(),
              });
              await refreshAll();
              window.dispatchEvent(new Event(DATA_UPDATED_EVENT));
              showToast(isAr ? 'تم مسح البيانات المحلية وإعادة التهيئة' : 'Local data cleared');
            }}
            onSignOut={() => {
              clearAuthSession();
              setAuthSession(null);
            }}
          />
        )}
          </Suspense>
        </ErrorBoundary>
          </div>
        </main>
      </div>

      <OnboardingFlow
        open={showOnboarding}
        language={settings.language}
        hapticsEnabled={settings.haptics}
        onComplete={() => {
          markOnboardingDone();
          updateSettings({ onboardingCompleted: true });
          setShowOnboarding(false);
        }}
        onSkip={() => {
          markOnboardingDone();
          updateSettings({ onboardingCompleted: true });
          setShowOnboarding(false);
        }}
      />

      <ScheduleImportModal
        open={showImageImportModal}
        language={settings.language}
        semesters={semesters}
        activeSemesterId={activeSemesterId}
        onClose={() => setShowImageImportModal(false)}
        onSelectSemester={(id) => updateSettings({ activeSemesterId: id })}
        onSaveSemester={async (partial) => {
          const saved = await saveEntity<SemesterItem>('semesters', partial);
          setSemesters((prev) =>
            upsertInList(prev, saved).sort((a, b) => a.startDate.localeCompare(b.startDate))
          );
          return saved;
        }}
        onSaveSubject={async (partial) => {
          const saved = await saveEntity<Subject>('subjects', partial);
          setSubjects((prev) => upsertInList(prev, saved));
          return saved;
        }}
        onSaveExam={async (partial) => {
          const saved = await saveEntity<ExamItem>('exams', partial);
          setExams((prev) => upsertInList(prev, saved));
          return saved;
        }}
        onSaveTask={async (partial) => {
          const saved = await saveEntity<TaskItem>('tasks', partial);
          setTasks((prev) => upsertInList(prev, saved));
          return saved;
        }}
      />

      <BottomSheet
        open={moreMenuOpen}
        onClose={() => setMoreMenuOpen(false)}
        title={isAr ? 'المزيد من الأقسام' : 'More sections'}
        subtitle={isAr ? 'انتقل سريعاً إلى أدوات الدراسة والإعدادات' : 'Quickly jump to study tools and settings'}
        closeLabel={isAr ? 'إغلاق' : 'Close'}
      >
        <div className="space-y-2">
          {overflowNavItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => {
                  setMoreMenuOpen(false);
                  setActiveTab(item.id);
                }}
                className={`min-h-14 w-full px-3.5 py-2.5 rounded-2xl border flex items-center gap-3 text-start transition-colors cursor-pointer ${
                  active
                    ? 'border-transparent bg-[var(--smax-accent-soft)] text-[var(--smax-accent)]'
                    : 'border-[var(--smax-border)] bg-[var(--smax-surface)] hover:bg-[var(--smax-surface-subtle)] text-[var(--smax-text)]'
                }`}
              >
                <span
                  className={`w-10 h-10 rounded-xl inline-flex items-center justify-center shrink-0 ${
                    active
                      ? 'smax-accent-bg'
                      : 'bg-[var(--smax-surface-subtle)] text-[var(--smax-text-secondary)]'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold truncate">{item.label}</span>
                  <span className="block text-xs text-[var(--smax-text-muted)] truncate">
                    {item.desc}
                  </span>
                </span>
                {item.badge !== undefined && item.badge > 0 && (
                  <span className="min-w-[22px] h-[22px] px-1.5 rounded-full text-[11px] font-bold bg-rose-700 text-white inline-flex items-center justify-center tabular-nums shrink-0">
                    {dueBadgeLabel}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </BottomSheet>

      {/* Floating Micro-Glass 5-Slot Bottom Dock with Centered Living-Glow AI Orb (hidden in full-screen Calculator mode) */}
      <div className={`lg:hidden fixed bottom-0 inset-x-0 z-30 pb-safe pointer-events-none px-3 ${activeTab === 'calculator' ? 'hidden' : ''}`}>
        <nav
          aria-label={isAr ? 'شريط التنقل السفلي' : 'Bottom Navigation'}
          className="pointer-events-auto smax-glass-dock max-w-md mx-auto mb-2.5 rounded-[28px] px-1.5 py-1.5"
        >
          <div className="grid grid-cols-5 items-end gap-0.5">
            {bottomTabs.map((item) => {
              const Icon = item.icon;
              const active =
                item.id === 'more' ? isOverflowTabActive || moreMenuOpen : activeTab === item.id;

              if (item.isCenterOrb) {
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-label={isAr ? 'المساعد الذكي' : 'AI Assistant'}
                    aria-current={active ? 'page' : undefined}
                    onClick={() => {
                      setMoreMenuOpen(false);
                      setActiveTab('ai');
                    }}
                    className="smax-air-press relative -mt-6 flex flex-col items-center justify-end gap-1 pb-0.5 min-h-[60px] min-w-[48px] cursor-pointer group transition-transform duration-300"
                  >
                    <span className="relative inline-flex items-center justify-center w-[54px] h-[54px]">
                      <span
                        aria-hidden="true"
                        className={`smax-ai-orb-halo absolute -inset-2 rounded-full pointer-events-none ${
                          active ? 'opacity-100' : 'opacity-70'
                        }`}
                      />
                      <span
                        className={`relative w-[52px] h-[52px] rounded-full smax-ai-orb inline-flex items-center justify-center transition-transform duration-200 ${
                          active ? 'scale-105 ring-2 ring-white/55' : 'group-hover:scale-[1.03]'
                        }`}
                      >
                        <Icon className="w-6 h-6 shrink-0" />
                      </span>
                    </span>
                    <span
                      className={`text-[11px] leading-none font-bold whitespace-nowrap ${
                        active ? 'text-[var(--smax-accent)]' : 'text-[var(--smax-text-secondary)]'
                      }`}
                    >
                      {item.label}
                    </span>
                  </button>
                );
              }

              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={active && item.id !== 'more' ? 'page' : undefined}
                  aria-expanded={item.id === 'more' ? moreMenuOpen : undefined}
                  aria-haspopup={item.id === 'more' ? 'dialog' : undefined}
                  onClick={() => {
                    if (item.id === 'more') {
                      setMoreMenuOpen((prev) => !prev);
                    } else {
                      setMoreMenuOpen(false);
                      setActiveTab(item.id);
                    }
                  }}
                  className={`smax-air-press relative min-h-12 min-w-12 flex flex-col items-center justify-center gap-1 px-1 py-1.5 rounded-2xl text-[11px] font-medium leading-none transition-all duration-300 whitespace-nowrap cursor-pointer ${
                    active
                      ? 'text-[var(--smax-accent)] font-bold'
                      : 'text-[var(--smax-text-muted)] hover:text-[var(--smax-text)]'
                  }`}
                >
                  <span
                    className={`relative px-3 py-1 rounded-2xl inline-flex items-center justify-center transition-colors duration-150 ${
                      active ? 'bg-[var(--smax-accent-soft)]' : ''
                    }`}
                  >
                    <Icon className="w-5 h-5 shrink-0" />
                    {item.badge !== undefined && item.badge > 0 && (
                      <span
                        aria-label={
                          isAr ? `${item.badge} بطاقة مستحقة` : `${item.badge} due cards`
                        }
                        className="absolute -top-1 -end-1 min-w-[17px] h-[17px] px-1 rounded-full text-[9px] font-bold bg-rose-600 text-white inline-flex items-center justify-center tabular-nums shadow-sm"
                      >
                        {dueBadgeLabel}
                      </span>
                    )}
                  </span>
                  <span className="truncate max-w-full">{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed inset-x-4 sm:inset-x-auto sm:end-4 sm:max-w-sm z-50 rounded-xl bg-slate-800 dark:bg-slate-100 text-white dark:text-slate-900 px-4 py-3 text-sm font-medium shadow-md text-center sm:text-start ${
            activeTab === 'ai'
              ? 'bottom-[calc(10.5rem+env(safe-area-inset-bottom,0px))] lg:bottom-24'
              : activeTab === 'calculator'
                ? 'bottom-[max(1rem,env(safe-area-inset-bottom,0px))] lg:bottom-6'
                : 'bottom-[calc(6rem+env(safe-area-inset-bottom,0px))] lg:bottom-6'
          }`}
        >
          {toast}
        </div>
      )}
      <SideDrawerMenu
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        isAr={isAr}
        isDark={
          settings.theme === 'dark' ||
          (settings.theme === 'auto' &&
            typeof window !== 'undefined' &&
            Boolean(window.matchMedia?.('(prefers-color-scheme: dark)').matches))
        }
        hapticsEnabled={settings.haptics}
        authSession={authSession}
        onOpenSettingsGroup={(group) => {
          setSettingsFocusGroup(group);
          setSettingsFocusNonce((n) => n + 1);
          setActiveTab('settings');
        }}
        onToggleDark={() => {
          const currentlyDark =
            settings.theme === 'dark' ||
            (settings.theme === 'auto' &&
              typeof window !== 'undefined' &&
              Boolean(window.matchMedia?.('(prefers-color-scheme: dark)').matches));
          updateSettings({ theme: currentlyDark ? 'light' : 'dark' });
        }}
        onToggleLanguage={() => {
          updateSettings({ language: isAr ? 'en' : 'ar' });
        }}
        onOpenAppearanceStudio={() => setStudioOpen(true)}
        onOpenFaqFeedback={() => setFaqFeedbackOpen(true)}
        onShareApp={() => {
          const url = typeof window !== 'undefined' ? window.location.origin : '';
          const title = 'smax';
          const text = isAr
            ? 'تطبيق smax للمذاكرة وقراءة PDF والمراجعة الذكية'
            : 'smax — Study workspace & PDF reader';
          if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
            void navigator.share({ title, text, url }).catch(() => {
              // User cancelled share sheet
            });
          } else if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
            void navigator.clipboard
              .writeText(`${text}\n${url}`)
              .then(() => showToast(isAr ? 'تم نسخ رابط التطبيق للمشاركة' : 'App link copied'))
              .catch(() => showToast(url));
          }
        }}
        onOpenRateApp={() => setRateAppOpen(true)}
      />

      <AppearanceStudioSheet
        open={studioOpen}
        onClose={() => setStudioOpen(false)}
        isAr={isAr}
        activeAccent={settings.accentColor ?? 'sky'}
        onSelectAccent={(accentColor) => updateSettings({ accentColor })}
        config={appearanceConfig}
        onUpdateConfig={updateAppearanceConfig}
      />

      <FaqFeedbackSheet
        open={faqFeedbackOpen}
        onClose={() => setFaqFeedbackOpen(false)}
        isAr={isAr}
      />

      <RateAppSheet
        open={rateAppOpen}
        onClose={() => setRateAppOpen(false)}
        isAr={isAr}
      />
    </div>
  );
}
