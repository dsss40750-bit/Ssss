import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpenText,
  Calculator,
  CalendarClock,
  CheckSquare,
  FileSearch,
  FileText,
  FolderKanban,
  Layers,
  Library,
  Menu,
  Search,
  Settings,
  SlidersHorizontal,
  Sparkles,
  StickyNote,
  Timer,
  X,
} from 'lucide-react';
import { normalizeArabic } from '../contract/arabic.ts';
import type { TranslationDict } from '../contract/i18n.ts';
import { isCardDue } from '../contract/sm2.ts';
import type {
  Annotation,
  AppSettings,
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
} from '../contract/types.ts';
import { triggerHaptic } from '../core/haptics.ts';
import {
  getAllDocumentIndexes,
  searchAcrossDocuments,
  type DocumentTextIndexRecord,
} from '../core/localPdfIndex.ts';
import {
  loadHomeShortcuts,
  saveHomeShortcuts,
  type HomeShortcutId,
} from '../core/homeDashboard.ts';
import { HomeSkeleton } from '../components/home/HomeSkeleton.tsx';
import {
  ShortcutCustomizerSheet,
  type ShortcutMeta,
} from '../components/home/ShortcutCustomizerSheet.tsx';
import { CompactPlanTimeline } from '../components/home/CompactPlanTimeline.tsx';
import { useAppearanceConfig, type IconPackStyleId } from '../core/appearanceStudio.ts';
import { ErrorBoundary } from '../ui/ErrorBoundary.tsx';

export type HomeNavTarget =
  | 'library'
  | 'subjects'
  | 'tasks'
  | 'focus'
  | 'review'
  | 'ai'
  | 'calculator'
  | 'settings';

interface HomeScreenProps {
  t: TranslationDict;
  settings: AppSettings;
  subjects: Subject[];
  documents: DocumentMeta[];
  tasks: TaskItem[];
  exams: ExamItem[];
  lectures?: LectureItem[];
  studyPlans?: StudyPlanItem[];
  activeSemester?: SemesterItem | null;
  flashcards: Flashcard[];
  sessions: StudySession[];
  readingStates: ReadingState[];
  annotations: Annotation[];
  loading?: boolean;
  searchOpen: boolean;
  onCloseSearch: () => void;
  onOpenMenu?: () => void;
  onOpenDocument: (docId: string, page?: number) => void;
  onNavigate: (tab: HomeNavTarget) => void;
  uploadingPdf?: boolean;
  onTriggerUpload: () => void;
  onSaveTask: (
    partial: Omit<TaskItem, 'id' | 'createdAt' | 'updatedAt' | 'deviceId' | 'rev'> & { id?: string }
  ) => Promise<void>;
  onEditTaskInPlanner: (taskId: string) => void;
  onEditExamInPlanner: (examId: string) => void;
}

function cleanDocTitle(name: string): string {
  return name.replace(/\.pdf$/i, '').replace(/_/g, ' ');
}

const HomeScreenImpl: React.FC<HomeScreenProps> = ({
  t,
  settings,
  subjects,
  documents,
  tasks,
  exams,
  studyPlans = [],
  activeSemester = null,
  flashcards,
  readingStates,
  annotations,
  loading = false,
  searchOpen,
  onCloseSearch,
  onOpenMenu,
  onOpenDocument,
  onNavigate,
  onEditTaskInPlanner,
  onEditExamInPlanner,
}) => {
  const isAr = settings.language === 'ar';
  const [globalQuery, setGlobalQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [pdfIndexes, setPdfIndexes] = useState<DocumentTextIndexRecord[]>([]);
  const [indexesLoaded, setIndexesLoaded] = useState(false);
  const [shortcutIds, setShortcutIds] = useState<HomeShortcutId[]>(() => loadHomeShortcuts());
  const [customizerOpen, setCustomizerOpen] = useState(false);
  const [appearance] = useAppearanceConfig();

  // Sync external search toggle (e.g., from desktop header button)
  useEffect(() => {
    if (searchOpen) {
      window.setTimeout(() => searchInputRef.current?.focus(), 40);
    }
  }, [searchOpen]);

  // Invalidate PDF text index cache when local data changes
  useEffect(() => {
    const handleDataUpdate = () => setIndexesLoaded(false);
    window.addEventListener('smax-data-updated', handleDataUpdate);
    return () => window.removeEventListener('smax-data-updated', handleDataUpdate);
  }, []);

  // Load local PDF text index lazily when user interacts with search
  useEffect(() => {
    if ((!searchFocused && !globalQuery.trim()) || indexesLoaded) return;
    let cancelled = false;
    void getAllDocumentIndexes()
      .then((records) => {
        if (!cancelled) {
          setPdfIndexes(records);
          setIndexesLoaded(true);
        }
      })
      .catch(() => {
        if (!cancelled) setIndexesLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [searchFocused, globalQuery, indexesLoaded]);

  const subjectById = useMemo(() => {
    const map = new Map<string, Subject>();
    for (const s of subjects) map.set(s.id, s);
    return map;
  }, [subjects]);

  const dueCardsCount = useMemo(
    () => flashcards.filter((c) => isCardDue(c)).length,
    [flashcards]
  );

  const activePlan = useMemo(
    () => studyPlans.find((p) => !p.isArchived && p.status !== 'archived') ?? null,
    [studyPlans]
  );

  const mostRecentDoc = useMemo(() => {
    if (documents.length === 0) return null;
    return [...documents].sort((a, b) => {
      const ta = a.lastOpenedAt ? new Date(a.lastOpenedAt).getTime() : 0;
      const tb = b.lastOpenedAt ? new Date(b.lastOpenedAt).getTime() : 0;
      return tb - ta;
    })[0];
  }, [documents]);

  const searchResults = useMemo(() => {
    const raw = globalQuery.trim();
    const q = normalizeArabic(raw);
    if (!q) return null;

    const matchedDocs = documents.filter((d) => normalizeArabic(d.name).includes(q)).slice(0, 4);
    const matchedSubjects = subjects
      .filter((s) => normalizeArabic(s.name).includes(q) || normalizeArabic(s.instructor).includes(q))
      .slice(0, 4);
    const matchedTasks = tasks.filter((tk) => normalizeArabic(tk.title).includes(q)).slice(0, 4);
    const matchedExams = exams
      .filter(
        (ex) =>
          normalizeArabic(ex.subjectName).includes(q) ||
          normalizeArabic(ex.title ?? '').includes(q) ||
          normalizeArabic(ex.notes ?? '').includes(q)
      )
      .slice(0, 3);
    const matchedNotes = annotations
      .filter(
        (a) =>
          normalizeArabic(a.title).includes(q) ||
          normalizeArabic(a.body).includes(q) ||
          normalizeArabic(a.selectedText ?? '').includes(q)
      )
      .slice(0, 4);
    const matchedCards = flashcards
      .filter((fc) => normalizeArabic(fc.front).includes(q) || normalizeArabic(fc.back).includes(q))
      .slice(0, 4);

    const activeDocIds = new Set(documents.map((d) => d.id));
    const scopedIndexes = pdfIndexes.filter((idx) => activeDocIds.has(idx.docId));
    const matchedPdfText =
      q.length >= 2 && scopedIndexes.length > 0 ? searchAcrossDocuments(scopedIndexes, raw, 5) : [];

    const total =
      matchedDocs.length +
      matchedSubjects.length +
      matchedTasks.length +
      matchedExams.length +
      matchedNotes.length +
      matchedCards.length +
      matchedPdfText.length;

    return {
      total,
      matchedDocs,
      matchedPdfText,
      matchedSubjects,
      matchedTasks,
      matchedExams,
      matchedNotes,
      matchedCards,
    };
  }, [globalQuery, documents, subjects, tasks, exams, annotations, flashcards, pdfIndexes]);

  const shortcutCatalog = useMemo<Record<HomeShortcutId, ShortcutMeta>>(
    () => ({
      ai: {
        id: 'ai',
        title: isAr ? 'الذكاء' : 'AI',
        subtitle: isAr ? 'مساعد ذكي' : 'Smart tutor',
        icon: Sparkles,
        tintClass:
          'bg-gradient-to-br from-sky-500 via-indigo-500 to-cyan-500 text-white shadow-[0_6px_16px_-6px_rgba(99,102,241,0.65)]',
      },
      review: {
        id: 'review',
        title: isAr ? 'المراجعة' : 'Review',
        subtitle: isAr ? 'بطاقات' : 'Flashcards',
        icon: Layers,
        tintClass:
          'bg-gradient-to-br from-rose-500 to-orange-500 text-white shadow-[0_6px_16px_-6px_rgba(244,63,94,0.55)]',
      },
      reader: {
        id: 'reader',
        title: isAr ? 'القارئ' : 'Reader',
        subtitle: isAr ? 'قراءة PDF' : 'PDF reader',
        icon: BookOpenText,
        tintClass:
          'bg-gradient-to-br from-blue-600 to-sky-500 text-white shadow-[0_6px_16px_-6px_rgba(37,99,235,0.55)]',
      },
      calculator: {
        id: 'calculator',
        title: isAr ? 'الحاسبة' : 'Calc',
        subtitle: isAr ? 'علمية' : 'Scientific',
        icon: Calculator,
        tintClass:
          'bg-gradient-to-br from-emerald-500 to-teal-500 text-white shadow-[0_6px_16px_-6px_rgba(16,185,129,0.55)]',
      },
      library: {
        id: 'library',
        title: isAr ? 'المكتبة' : 'Library',
        subtitle: isAr ? 'ملفات PDF' : 'PDF files',
        icon: Library,
        tintClass:
          'bg-gradient-to-br from-cyan-500 to-blue-500 text-white shadow-[0_6px_16px_-6px_rgba(6,182,212,0.55)]',
      },
      focus: {
        id: 'focus',
        title: isAr ? 'التركيز' : 'Focus',
        subtitle: isAr ? 'مؤقت' : 'Timer',
        icon: Timer,
        tintClass:
          'bg-gradient-to-br from-amber-500 to-orange-500 text-white shadow-[0_6px_16px_-6px_rgba(245,158,11,0.55)]',
      },
      subjects: {
        id: 'subjects',
        title: isAr ? 'المواد' : 'Subjects',
        subtitle: isAr ? 'المقررات' : 'Courses',
        icon: FolderKanban,
        tintClass:
          'bg-gradient-to-br from-sky-500 to-blue-600 text-white shadow-[0_6px_16px_-6px_rgba(14,165,233,0.55)]',
      },
      tasks: {
        id: 'tasks',
        title: isAr ? 'المهام' : 'Tasks',
        subtitle: isAr ? 'الخطة' : 'Planner',
        icon: CheckSquare,
        tintClass:
          'bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-[0_6px_16px_-6px_rgba(99,102,241,0.55)]',
      },
      settings: {
        id: 'settings',
        title: isAr ? 'الإعدادات' : 'Settings',
        subtitle: isAr ? 'تخصيص' : 'Preferences',
        icon: Settings,
        tintClass:
          'bg-gradient-to-br from-slate-600 to-slate-800 text-white shadow-[0_6px_16px_-6px_rgba(71,85,105,0.55)]',
      },
    }),
    [isAr]
  );

  const handleShortcutChange = useCallback((nextIds: HomeShortcutId[]) => {
    setShortcutIds(saveHomeShortcuts(nextIds));
  }, []);

  const handleShortcutClick = useCallback(
    (id: HomeShortcutId) => {
      triggerHaptic('light', settings.haptics);
      if (id === 'reader') {
        if (mostRecentDoc) {
          const rs = readingStates.find((r) => r.documentId === mostRecentDoc.id);
          onOpenDocument(mostRecentDoc.id, rs?.page ?? 1);
        } else {
          onNavigate('library');
        }
        return;
      }
      onNavigate(id);
    },
    [settings.haptics, mostRecentDoc, readingStates, onOpenDocument, onNavigate]
  );

  const closeAndClearSearch = useCallback(() => {
    setGlobalQuery('');
    setSearchFocused(false);
    onCloseSearch();
  }, [onCloseSearch]);

  if (loading) {
    return <HomeSkeleton />;
  }

  const getIconGlassVars = (id: HomeShortcutId): React.CSSProperties | undefined => {
    if (appearance.iconStyle !== 'glass_3d') return undefined;
    const map: Record<HomeShortcutId, [string, string, string]> = {
      ai: ['#38bdf8', '#6366f1', 'rgba(99, 102, 241, 0.62)'],
      review: ['#fb7185', '#ea580c', 'rgba(244, 63, 94, 0.58)'],
      reader: ['#3b82f6', '#0284c7', 'rgba(14, 165, 233, 0.58)'],
      calculator: ['#34d399', '#0d9488', 'rgba(16, 185, 129, 0.56)'],
      library: ['#22d3ee', '#2563eb', 'rgba(6, 182, 212, 0.56)'],
      focus: ['#fbbf24', '#ea580c', 'rgba(245, 158, 11, 0.58)'],
      subjects: ['#38bdf8', '#1d4ed8', 'rgba(14, 165, 233, 0.56)'],
      tasks: ['#818cf8', '#7c3aed', 'rgba(124, 58, 237, 0.58)'],
      settings: ['#64748b', '#334155', 'rgba(100, 116, 139, 0.52)'],
    };
    const [c1, c2, glow] = map[id] ?? ['#0ea5e9', '#4f46e5', 'rgba(56, 189, 248, 0.55)'];
    return {
      '--icon-c1': c1,
      '--icon-c2': c2,
      '--icon-glow': glow,
    } as React.CSSProperties;
  };

  const getIconTileClass = (tintClass: string, iconStyle: IconPackStyleId): string => {
    if (appearance.uiTheme === 'clear_glass') {
      return `${tintClass} smax-icon-clear-3d`;
    }
    if (iconStyle === 'glass_3d') {
      return 'smax-icon-glass-3d';
    }
    if (iconStyle === 'soft') {
      return 'bg-[var(--smax-accent-soft)]/85 text-[var(--smax-accent)] dark:bg-white/[0.08] dark:text-sky-300 border border-[var(--smax-accent)]/20';
    }
    if (iconStyle === 'outlined') {
      return 'bg-[var(--smax-surface)]/80 text-[var(--smax-accent)] border-[1.5px] border-[var(--smax-accent)]/55 shadow-xs';
    }
    return tintClass;
  };

  return (
    <ErrorBoundary language={settings.language} resetKey="home-screen">
      <div className="relative z-10 min-h-[calc(100dvh-7rem)] flex flex-col gap-3.5 sm:gap-4 pt-2 sm:pt-3 min-w-0 max-w-2xl mx-auto">
        {/* 1. Integrated Micro-Glass Search Bar (Menu button on visual LEFT inside the same bar) */}
        <section
          aria-label={isAr ? 'البحث والقائمة' : 'Search and menu'}
          className="relative z-20 min-w-0"
        >
          <div
            dir="ltr"
            className={`smax-glass rounded-[22px] h-[52px] px-1.5 flex items-center gap-1 transition-all duration-200 ${
              searchFocused ? 'ring-2 ring-[var(--smax-accent)]/45' : ''
            }`}
          >
            {/* Physical LEFT Main Menu Trigger */}
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light', settings.haptics);
                onOpenMenu?.();
              }}
              aria-label={isAr ? 'القائمة الرئيسية' : 'Main menu'}
              className="w-11 h-11 rounded-[16px] inline-flex items-center justify-center text-[var(--smax-text-secondary)] hover:text-[var(--smax-text)] hover:bg-black/5 dark:hover:bg-white/10 active:scale-[0.94] transition-all shrink-0 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>

            <input
              ref={searchInputRef}
              type="search"
              dir={isAr ? 'rtl' : 'ltr'}
              value={globalQuery}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => window.setTimeout(() => setSearchFocused(false), 180)}
              onChange={(e) => setGlobalQuery(e.target.value)}
              aria-label={isAr ? 'ابحث في كل بياناتك' : 'Search all your study data'}
              placeholder={isAr ? 'ابحث...' : 'Search...'}
              className="flex-1 min-w-0 bg-transparent h-full px-1.5 text-sm text-[var(--smax-text)] placeholder:text-[var(--smax-text-muted)] focus:outline-none"
            />

            {globalQuery ? (
              <button
                type="button"
                onClick={() => {
                  setGlobalQuery('');
                  searchInputRef.current?.focus();
                }}
                aria-label={isAr ? 'مسح البحث' : 'Clear search'}
                className="w-11 h-11 rounded-[16px] inline-flex items-center justify-center text-[var(--smax-text-muted)] hover:text-[var(--smax-text)] hover:bg-black/5 dark:hover:bg-white/10 active:scale-[0.94] transition-all shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => searchInputRef.current?.focus()}
                aria-label={isAr ? 'بحث' : 'Search'}
                className="w-11 h-11 rounded-[16px] inline-flex items-center justify-center text-[var(--smax-text-muted)] hover:text-[var(--smax-accent)] transition-colors shrink-0 cursor-pointer"
              >
                <Search className="w-[18px] h-[18px]" />
              </button>
            )}
          </div>

          {/* Floating Micro-Glass Search Results */}
          {searchResults && (
            <div className="mt-2 smax-glass rounded-2xl p-3 space-y-3 max-h-80 overflow-y-auto absolute inset-x-0 top-full z-30">
              {searchResults.total === 0 ? (
                <p className="text-xs text-[var(--smax-text-muted)] text-center py-4">
                  {isAr ? 'لا توجد نتائج مطابقة.' : 'No matching items.'}
                </p>
              ) : (
                <>
                  {searchResults.matchedDocs.length > 0 && (
                    <div className="space-y-1">
                      <div className="px-2 text-[11px] font-bold text-[var(--smax-text-muted)]">
                        {isAr ? 'الملفات' : 'Files'} ({searchResults.matchedDocs.length})
                      </div>
                      {searchResults.matchedDocs.map((doc) => {
                        const sub = doc.subjectId ? subjectById.get(doc.subjectId) : null;
                        const rs = readingStates.find((r) => r.documentId === doc.id);
                        return (
                          <button
                            key={`doc-${doc.id}`}
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => {
                              closeAndClearSearch();
                              onOpenDocument(doc.id, rs?.page ?? 1);
                            }}
                            className="w-full text-start min-h-11 px-2.5 py-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 flex items-center gap-2.5 cursor-pointer"
                          >
                            <FileText className="w-4 h-4 text-[var(--smax-accent)] shrink-0" />
                            <span className="min-w-0">
                              <span dir="auto" className="block text-xs font-semibold text-[var(--smax-text)] truncate">
                                {cleanDocTitle(doc.name)}
                              </span>
                              {sub && (
                                <span className="block text-[11px] text-[var(--smax-text-muted)] truncate">
                                  {sub.name}
                                </span>
                              )}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {searchResults.matchedPdfText.length > 0 && (
                    <div className="space-y-1">
                      <div className="px-2 text-[11px] font-bold text-[var(--smax-text-muted)]">
                        {isAr ? 'داخل الملفات' : 'PDF Text'} ({searchResults.matchedPdfText.length})
                      </div>
                      {searchResults.matchedPdfText.map((hit, idx) => (
                        <button
                          key={`idx-${hit.docId}-${hit.page}-${idx}`}
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            closeAndClearSearch();
                            onOpenDocument(hit.docId, hit.page);
                          }}
                          className="w-full text-start min-h-11 px-2.5 py-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 flex items-start gap-2.5 cursor-pointer"
                        >
                          <FileSearch className="w-4 h-4 text-indigo-500 shrink-0 mt-0.5" />
                          <span className="min-w-0">
                            <span dir="auto" className="block text-xs font-semibold text-[var(--smax-text)] truncate">
                              {cleanDocTitle(hit.docName)} · {isAr ? `ص ${hit.page}` : `p.${hit.page}`}
                            </span>
                            <span dir="auto" className="block text-[11px] text-[var(--smax-text-muted)] line-clamp-2">
                              {hit.snippet}
                            </span>
                          </span>
                        </button>
                      ))}
                    </div>
                  )}

                  {searchResults.matchedSubjects.length > 0 && (
                    <div className="space-y-1">
                      <div className="px-2 text-[11px] font-bold text-[var(--smax-text-muted)]">
                        {isAr ? 'المواد' : 'Subjects'} ({searchResults.matchedSubjects.length})
                      </div>
                      {searchResults.matchedSubjects.map((sub) => (
                        <button
                          key={`sub-${sub.id}`}
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            closeAndClearSearch();
                            onNavigate('subjects');
                          }}
                          className="w-full text-start min-h-11 px-2.5 py-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 flex items-center gap-2.5 cursor-pointer"
                        >
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: sub.color }}
                          />
                          <span className="block text-xs font-semibold text-[var(--smax-text)] truncate">
                            {sub.name}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}

                  {searchResults.matchedTasks.length > 0 && (
                    <div className="space-y-1">
                      <div className="px-2 text-[11px] font-bold text-[var(--smax-text-muted)]">
                        {isAr ? 'المهام' : 'Tasks'} ({searchResults.matchedTasks.length})
                      </div>
                      {searchResults.matchedTasks.map((tk) => (
                        <button
                          key={`tsk-${tk.id}`}
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            closeAndClearSearch();
                            onEditTaskInPlanner(tk.id);
                          }}
                          className="w-full text-start min-h-11 px-2.5 py-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 flex items-center gap-2.5 cursor-pointer"
                        >
                          <CheckSquare className="w-4 h-4 text-emerald-500 shrink-0" />
                          <span className="min-w-0">
                            <span className="block text-xs font-semibold text-[var(--smax-text)] truncate">
                              {tk.title}
                            </span>
                            <span className="block text-[11px] text-[var(--smax-text-muted)] tabular-nums">
                              {tk.dueDate}
                            </span>
                          </span>
                        </button>
                      ))}
                    </div>
                  )}

                  {searchResults.matchedExams.length > 0 && (
                    <div className="space-y-1">
                      <div className="px-2 text-[11px] font-bold text-[var(--smax-text-muted)]">
                        {isAr ? 'الاختبارات' : 'Exams'} ({searchResults.matchedExams.length})
                      </div>
                      {searchResults.matchedExams.map((ex) => (
                        <button
                          key={`ex-${ex.id}`}
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            closeAndClearSearch();
                            onEditExamInPlanner(ex.id);
                          }}
                          className="w-full text-start min-h-11 px-2.5 py-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 flex items-center gap-2.5 cursor-pointer"
                        >
                          <CalendarClock className="w-4 h-4 text-rose-500 shrink-0" />
                          <span className="min-w-0">
                            <span className="block text-xs font-semibold text-[var(--smax-text)] truncate">
                              {ex.title || ex.subjectName}
                            </span>
                            <span className="block text-[11px] text-[var(--smax-text-muted)] tabular-nums">
                              {ex.examDate}
                            </span>
                          </span>
                        </button>
                      ))}
                    </div>
                  )}

                  {searchResults.matchedCards.length > 0 && (
                    <div className="space-y-1">
                      <div className="px-2 text-[11px] font-bold text-[var(--smax-text-muted)]">
                        {isAr ? 'البطاقات' : 'Cards'} ({searchResults.matchedCards.length})
                      </div>
                      {searchResults.matchedCards.map((fc) => (
                        <button
                          key={`fc-${fc.id}`}
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            closeAndClearSearch();
                            onNavigate('review');
                          }}
                          className="w-full text-start min-h-11 px-2.5 py-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 flex items-start gap-2.5 cursor-pointer"
                        >
                          <Layers className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                          <span dir="auto" className="block text-xs font-semibold text-[var(--smax-text)] truncate">
                            {fc.front}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}

                  {searchResults.matchedNotes.length > 0 && (
                    <div className="space-y-1">
                      <div className="px-2 text-[11px] font-bold text-[var(--smax-text-muted)]">
                        {isAr ? 'الملاحظات' : 'Notes'} ({searchResults.matchedNotes.length})
                      </div>
                      {searchResults.matchedNotes.map((note) => {
                        const doc = documents.find((d) => d.id === note.documentId);
                        if (!doc) return null;
                        return (
                          <button
                            key={`ann-${note.id}`}
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => {
                              closeAndClearSearch();
                              onOpenDocument(doc.id, note.page);
                            }}
                            className="w-full text-start min-h-11 px-2.5 py-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 flex items-center gap-2.5 cursor-pointer"
                          >
                            <StickyNote className="w-4 h-4 text-amber-500 shrink-0" />
                            <span className="min-w-0">
                              <span className="block text-xs font-semibold text-[var(--smax-text)] truncate">
                                {note.title || note.selectedText || note.body}
                              </span>
                              <span className="block text-[11px] text-[var(--smax-text-muted)] truncate tabular-nums">
                                {cleanDocTitle(doc.name)} · {isAr ? `ص ${note.page}` : `p.${note.page}`}
                              </span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </section>

        {/* 3. Compact Draggable Plan Progress Timeline (Hijri/Gregorian + Fixed Left Gauge + Dots) */}
        <CompactPlanTimeline
          language={settings.language}
          numeralStyle={settings.numeralStyle ?? 'western'}
          tasks={tasks}
          exams={exams}
          subjects={subjects}
          activePlan={activePlan}
          activeSemester={activeSemester}
          hapticsEnabled={settings.haptics}
          onEditTask={onEditTaskInPlanner}
          onEditExam={onEditExamInPlanner}
        />

        {/* 4. Compact Quick App Icons Strip (all icons + Customize fit cleanly on 390px phones) */}
        <section
          aria-label={isAr ? 'التطبيقات السريعة' : 'Quick Apps'}
          className="smax-matte-card rounded-[24px] px-2 sm:px-3 py-2.5 min-w-0"
        >
          <div
            className={
              shortcutIds.length <= 6
                ? 'grid items-center gap-0.5 sm:gap-2'
                : 'flex items-center justify-between sm:justify-center gap-1.5 sm:gap-3 overflow-x-auto no-scrollbar px-0.5 py-0.5'
            }
            style={
              shortcutIds.length <= 6
                ? { gridTemplateColumns: `repeat(${shortcutIds.length + 1}, minmax(0, 1fr))` }
                : undefined
            }
          >
            {shortcutIds.map((id) => {
              const tool = shortcutCatalog[id];
              if (!tool) return null;
              const Icon = tool.icon;
              return (
                <button
                  key={tool.id}
                  type="button"
                  onClick={() => handleShortcutClick(tool.id)}
                  className="smax-air-press flex flex-col items-center justify-center gap-1 min-w-0 py-1 min-h-[58px] rounded-2xl transition-transform duration-300 cursor-pointer group"
                >
                  <span
                    style={getIconGlassVars(tool.id)}
                    className={`smax-quick-icon-tile relative w-10 h-10 sm:w-12 sm:h-12 rounded-[14px] sm:rounded-[16px] inline-flex items-center justify-center transition-transform duration-200 ${getIconTileClass(tool.tintClass, appearance.iconStyle)}`}
                  >
                    <Icon className={`w-[19px] h-[19px] sm:w-[22px] sm:h-[22px] ${appearance.iconStyle === 'glass_3d' ? 'smax-engraved-glyph' : ''}`} />
                    {tool.id === 'review' && dueCardsCount > 0 && (
                      <span
                        aria-label={isAr ? `${dueCardsCount} بطاقة مستحقة` : `${dueCardsCount} due`}
                        className="absolute -top-1.5 -end-1.5 min-w-[16px] h-[16px] px-1 rounded-full text-[9px] font-bold bg-rose-600 text-white inline-flex items-center justify-center tabular-nums shadow-sm ring-2 ring-[var(--smax-surface)]"
                      >
                        {dueCardsCount > 99 ? '99+' : dueCardsCount}
                      </span>
                    )}
                  </span>
                  <span className="smax-icon-label text-[10px] sm:text-[11px] font-semibold text-[var(--smax-text-secondary)] leading-tight whitespace-nowrap truncate max-w-full px-0.5">
                    {tool.title}
                  </span>
                </button>
              );
            })}

            {/* Customize trigger inline inside the strip */}
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light', settings.haptics);
                setCustomizerOpen(true);
              }}
              aria-label={isAr ? 'تخصيص التطبيقات' : 'Customize apps'}
              className="smax-air-press flex flex-col items-center justify-center gap-1 min-w-0 py-1 min-h-[58px] rounded-2xl transition-transform duration-300 cursor-pointer group"
            >
              <span className="smax-quick-icon-tile w-10 h-10 sm:w-12 sm:h-12 rounded-[14px] sm:rounded-[16px] border border-dashed border-[var(--smax-border-strong)]/60 bg-[var(--smax-surface-subtle)] text-[var(--smax-text-secondary)] inline-flex items-center justify-center group-hover:border-[var(--smax-accent)] group-hover:text-[var(--smax-accent)] transition-colors">
                <SlidersHorizontal className="w-[18px] h-[18px] sm:w-5 sm:h-5" />
              </span>
              <span className="text-[10px] sm:text-[11px] font-semibold text-[var(--smax-text-muted)] leading-tight whitespace-nowrap truncate max-w-full px-0.5">
                {isAr ? 'تخصيص' : 'Edit'}
              </span>
            </button>
          </div>
        </section>

        {/* Rest of the Home Screen intentionally remains open, calm matte space */}
        <div className="flex-1" aria-hidden="true" />

        <ShortcutCustomizerSheet
          open={customizerOpen}
          onClose={() => setCustomizerOpen(false)}
          isAr={isAr}
          selectedIds={shortcutIds}
          catalog={shortcutCatalog}
          onChange={handleShortcutChange}
        />
      </div>
    </ErrorBoundary>
  );
};

export const HomeScreen = memo(HomeScreenImpl);
export default HomeScreen;
