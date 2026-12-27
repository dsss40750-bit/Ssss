import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Eye,
  FileText,
  Folder,
  FolderOpen,
  Layers,
  Pencil,
  Play,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { TranslationDict } from '../contract/i18n.ts';
import { calculateSm2, isCardDue, type ReviewGrade } from '../contract/sm2.ts';
import type { DocumentMeta, Flashcard, FlashcardType, Subject } from '../contract/types.ts';
import { triggerHaptic } from '../core/haptics.ts';
import {
  buildFlashcardFolderTree,
  searchFlashcards,
  type FlashcardDocumentFolder,
  type FlashcardSubjectFolder,
  type FlashcardTopicFolder,
} from '../core/flashcardFolders.ts';
import {
  buildComprehensiveQuiz,
  buildDailySuggestedSession,
  computeWeakTopics,
  getCardType,
  loadQuizHistory,
  saveQuizResult,
  type QuizQuestion,
  type QuizResultRecord,
} from '../core/smartReview.ts';
import { BottomSheet } from '../ui/BottomSheet.tsx';
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx';

interface ReviewScreenProps {
  t: TranslationDict;
  language: 'ar' | 'en';
  hapticsEnabled?: boolean;
  flashcards: Flashcard[];
  subjects: Subject[];
  documents: DocumentMeta[];
  onSaveCard: (
    partial: Omit<Flashcard, 'id' | 'createdAt' | 'updatedAt' | 'deviceId' | 'rev'> & { id?: string }
  ) => Promise<void>;
  onDeleteCard: (id: string) => Promise<void>;
  onOpenDocument: (docId: string, page?: number) => void;
}

interface ActiveStudySession {
  title: string;
  cardIds: string[];
  index: number;
}

const CARD_TYPE_LABELS_AR: Record<FlashcardType, string> = {
  qa: 'سؤال وجواب',
  mcq: 'اختيار من متعدد',
  true_false: 'صح أو خطأ',
  cloze: 'إكمال الفراغ',
};

const CARD_TYPE_LABELS_EN: Record<FlashcardType, string> = {
  qa: 'Q & A',
  mcq: 'Multiple Choice',
  true_false: 'True / False',
  cloze: 'Fill in Blank',
};

export const ReviewScreen: React.FC<ReviewScreenProps> = ({
  t,
  language,
  hapticsEnabled = true,
  flashcards,
  subjects,
  documents,
  onSaveCard,
  onDeleteCard,
  onOpenDocument,
}) => {
  const isAr = language === 'ar';
  const typeLabels = isAr ? CARD_TYPE_LABELS_AR : CARD_TYPE_LABELS_EN;
  const CrumbSep = isAr ? ChevronLeft : ChevronRight;
  const BackIcon = isAr ? ArrowRight : ArrowLeft;

  // 3-level folder explorer navigation state
  const [selectedSubjectKey, setSelectedSubjectKey] = useState<string | null>(null);
  const [selectedDocKey, setSelectedDocKey] = useState<string | null>(null);
  const [selectedTopicKey, setSelectedTopicKey] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  // Focused study session state (keeps the main explorer uncluttered)
  const [studySession, setStudySession] = useState<ActiveStudySession | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [selectedChoiceIdx, setSelectedChoiceIdx] = useState<number | null>(null);
  const [sessionDone, setSessionDone] = useState(false);

  // Add / edit sheet state
  const [showAdd, setShowAdd] = useState(false);
  const [editingCard, setEditingCard] = useState<Flashcard | null>(null);
  const [front, setFront] = useState('');
  const [back, setBack] = useState('');
  const [cardType, setCardType] = useState<FlashcardType>('qa');
  const [optionsText, setOptionsText] = useState('');
  const [correctOptionIdx, setCorrectOptionIdx] = useState(0);
  const [topic, setTopic] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [documentId, setDocumentId] = useState('');
  const [pageInput, setPageInput] = useState('');
  const [pendingDeleteCard, setPendingDeleteCard] = useState<Flashcard | null>(null);

  // Comprehensive Quiz state
  const [quizOpen, setQuizOpen] = useState(false);
  const [quizSubjects, setQuizSubjects] = useState<string[]>([]);
  const [quizQuestions, setQuizQuestions] = useState<QuizQuestion[]>([]);
  const [quizStep, setQuizStep] = useState(0);
  const [quizAnswers, setQuizAnswers] = useState<Record<number, boolean>>({});
  const [quizFinished, setQuizFinished] = useState(false);
  const [quizHistory, setQuizHistory] = useState<QuizResultRecord[]>(() => loadQuizHistory());

  const activeCards = useMemo(() => flashcards.filter((c) => !c.deletedAt), [flashcards]);
  const dueCards = useMemo(() => activeCards.filter((c) => isCardDue(c)), [activeCards]);
  const weakTopics = useMemo(
    () => computeWeakTopics({ flashcards: activeCards, subjects, limit: 5 }),
    [activeCards, subjects]
  );
  const dailySuggested = useMemo(
    () => buildDailySuggestedSession({ flashcards: activeCards, subjects, maxCards: 10 }),
    [activeCards, subjects]
  );

  const folderTree = useMemo(
    () =>
      buildFlashcardFolderTree({
        flashcards: activeCards,
        subjects,
        documents,
        language,
      }),
    [activeCards, subjects, documents, language]
  );

  const currentSubjectFolder: FlashcardSubjectFolder | null = useMemo(
    () => (selectedSubjectKey ? folderTree.find((f) => f.key === selectedSubjectKey) ?? null : null),
    [folderTree, selectedSubjectKey]
  );

  const currentDocFolder: FlashcardDocumentFolder | null = useMemo(
    () =>
      currentSubjectFolder && selectedDocKey
        ? currentSubjectFolder.documents.find((d) => d.key === selectedDocKey) ?? null
        : null,
    [currentSubjectFolder, selectedDocKey]
  );

  const currentTopicFolder: FlashcardTopicFolder | null = useMemo(
    () =>
      currentDocFolder && selectedTopicKey
        ? currentDocFolder.topics.find((tp) => tp.key === selectedTopicKey) ?? null
        : null,
    [currentDocFolder, selectedTopicKey]
  );

  const searchResults = useMemo(
    () => (searchQuery.trim() ? searchFlashcards(activeCards, searchQuery) : []),
    [activeCards, searchQuery]
  );

  const activeCardMap = useMemo(
    () => new Map(activeCards.map((c) => [c.id, c])),
    [activeCards]
  );

  const currentStudyCard: Flashcard | null = useMemo(() => {
    if (!studySession || sessionDone) return null;
    const id = studySession.cardIds[studySession.index];
    return id ? activeCardMap.get(id) ?? null : null;
  }, [studySession, sessionDone, activeCardMap]);

  const currentStudyCardType = currentStudyCard ? getCardType(currentStudyCard) : 'qa';

  function startStudyDeck(title: string, cards: Flashcard[], preferDueOnly = false) {
    const dueOnly = preferDueOnly ? cards.filter((c) => isCardDue(c)) : [];
    const pool = dueOnly.length > 0 ? dueOnly : cards;
    if (pool.length === 0) return;
    const ordered = [...pool].sort((a, b) => {
      const aDue = isCardDue(a) ? 0 : 1;
      const bDue = isCardDue(b) ? 0 : 1;
      return aDue - bDue || (b.reviewLapses ?? 0) - (a.reviewLapses ?? 0);
    });
    setStudySession({
      title,
      cardIds: ordered.map((c) => c.id),
      index: 0,
    });
    setSessionDone(false);
    setFlipped(false);
    setSelectedChoiceIdx(null);
  }

  function closeStudySession() {
    setStudySession(null);
    setSessionDone(false);
    setFlipped(false);
    setSelectedChoiceIdx(null);
  }

  function openNewCardSheet() {
    setEditingCard(null);
    setFront('');
    setBack('');
    setCardType('qa');
    setOptionsText('');
    setCorrectOptionIdx(0);
    setTopic(currentTopicFolder && !currentTopicFolder.isGeneral ? currentTopicFolder.label : '');
    setSubjectId(currentSubjectFolder?.subjectId ?? '');
    setDocumentId(currentDocFolder?.documentId ?? '');
    setPageInput('');
    setShowAdd(true);
  }

  function openEditCardSheet(card: Flashcard) {
    setEditingCard(card);
    setFront(card.front);
    setBack(card.back);
    setCardType(getCardType(card));
    setOptionsText(Array.isArray(card.options) ? card.options.join('\n') : '');
    setCorrectOptionIdx(card.correctOptionIndex ?? 0);
    setTopic(card.topic ?? '');
    setSubjectId(card.subjectId ?? '');
    setDocumentId(card.documentId ?? '');
    setPageInput(card.page ? String(card.page) : '');
    setShowAdd(true);
  }

  async function handleSaveForm(e: React.FormEvent) {
    e.preventDefault();
    if (!front.trim()) return;
    const parsedPage = pageInput.trim() ? Math.max(1, Math.round(Number(pageInput) || 0)) : null;
    const parsedOptions =
      cardType === 'mcq'
        ? optionsText
            .split('\n')
            .map((line) => line.trim())
            .filter(Boolean)
            .slice(0, 6)
        : undefined;
    const safeCorrectIdx =
      parsedOptions && parsedOptions.length > 0
        ? Math.max(0, Math.min(parsedOptions.length - 1, correctOptionIdx))
        : undefined;
    const resolvedBack =
      cardType === 'mcq' && parsedOptions && safeCorrectIdx !== undefined
        ? parsedOptions[safeCorrectIdx]
        : back.trim();
    if (!resolvedBack) return;

    const payload = {
      front: front.trim().slice(0, 1000),
      back: resolvedBack.slice(0, 1000),
      cardType,
      options: parsedOptions,
      correctOptionIndex: safeCorrectIdx,
      topic: topic.trim() ? topic.trim().slice(0, 80) : null,
      subjectId: subjectId || null,
      documentId: documentId || null,
      page: documentId && parsedPage ? parsedPage : null,
    };

    if (editingCard) {
      await onSaveCard({ ...editingCard, ...payload, id: editingCard.id });
    } else {
      await onSaveCard({
        ...payload,
        reviewAttempts: 0,
        reviewLapses: 0,
        ease: 2.5,
        interval: 0,
        reps: 0,
        due: new Date().toISOString(),
      });
    }
    setEditingCard(null);
    setShowAdd(false);
  }

  async function handleGrade(grade: ReviewGrade) {
    if (!currentStudyCard || !studySession) return;
    triggerHaptic(grade >= 4 ? 'success' : 'medium', hapticsEnabled);
    const next = calculateSm2(currentStudyCard, grade);
    const nextAttempts = (currentStudyCard.reviewAttempts ?? 0) + 1;
    const nextLapses = (currentStudyCard.reviewLapses ?? 0) + (grade < 3 ? 1 : 0);
    await onSaveCard({
      ...currentStudyCard,
      ...next,
      reviewAttempts: nextAttempts,
      reviewLapses: nextLapses,
      lastReviewedAt: new Date().toISOString(),
    });
    setFlipped(false);
    setSelectedChoiceIdx(null);
    if (studySession.index + 1 < studySession.cardIds.length) {
      setStudySession((prev) => (prev ? { ...prev, index: prev.index + 1 } : null));
    } else {
      setSessionDone(true);
    }
  }

  function startQuiz() {
    const questions = buildComprehensiveQuiz({
      flashcards: activeCards,
      selectedSubjectIds: quizSubjects,
      maxQuestions: 10,
    });
    setQuizQuestions(questions);
    setQuizStep(0);
    setQuizAnswers({});
    setQuizFinished(false);
  }

  function answerQuizQuestion(correct: boolean) {
    const updated = { ...quizAnswers, [quizStep]: correct };
    setQuizAnswers(updated);
    if (quizStep + 1 < quizQuestions.length) {
      setQuizStep((s) => s + 1);
    } else {
      const score = Object.values(updated).filter(Boolean).length;
      const saved = saveQuizResult({
        subjectIds: quizSubjects,
        score,
        total: quizQuestions.length,
      });
      setQuizHistory((prev) => [saved, ...prev].slice(0, 10));
      setQuizFinished(true);
    }
  }

  function goBackOneLevel() {
    if (selectedTopicKey) {
      setSelectedTopicKey(null);
    } else if (selectedDocKey) {
      setSelectedDocKey(null);
    } else if (selectedSubjectKey) {
      setSelectedSubjectKey(null);
    }
  }

  const activeQuizQ = quizQuestions[quizStep];
  const quizScore = Object.values(quizAnswers).filter(Boolean).length;

  const isAtRoot = !currentSubjectFolder;
  const explorerLevel: 'subjects' | 'documents' | 'topics' | 'cards' = currentTopicFolder
    ? 'cards'
    : currentDocFolder
      ? 'topics'
      : currentSubjectFolder
        ? 'documents'
        : 'subjects';

  // --- Focused SM-2 Study View ---
  if (studySession) {
    return (
      <div className="space-y-4 min-w-0">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={closeStudySession}
            className="min-h-10 inline-flex items-center gap-1.5 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
          >
            <BackIcon className="w-4 h-4" />
            <span>{isAr ? 'العودة للمجلدات' : 'Back to Folders'}</span>
          </button>
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 truncate max-w-[55%]">
            {studySession.title}
          </span>
        </div>

        <section className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 shadow-xs min-w-0">
          {sessionDone || !currentStudyCard ? (
            <div className="text-center py-8 space-y-4">
              <CheckCircle2 className="w-12 h-12 text-emerald-500 mx-auto" />
              <div className="space-y-1">
                <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
                  {isAr ? 'أحسنت! أتممت جلسة المراجعة' : 'Great job! Session complete'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isAr
                    ? `${studySession.cardIds.length} بطاقة`
                    : `${studySession.cardIds.length} cards`}
                </p>
              </div>
              <button
                type="button"
                onClick={closeStudySession}
                className="min-h-11 px-5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold cursor-pointer"
              >
                {isAr ? 'العودة إلى المجلدات' : 'Return to Folders'}
              </button>
            </div>
          ) : (
            <div className="max-w-2xl mx-auto space-y-4">
              {/* Progress Bar */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  <span>
                    {typeLabels[currentStudyCardType]}
                    {currentStudyCard.topic ? ` · ${currentStudyCard.topic}` : ''}
                  </span>
                  <div className="flex items-center gap-2">
                    {currentStudyCard.documentId && currentStudyCard.page && (
                      <button
                        type="button"
                        onClick={() => onOpenDocument(currentStudyCard.documentId!, currentStudyCard.page!)}
                        className="inline-flex items-center gap-1 text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                      >
                        <BookOpen className="w-3.5 h-3.5" />
                        <span>{isAr ? `ص ${currentStudyCard.page}` : `p.${currentStudyCard.page}`}</span>
                      </button>
                    )}
                    <span className="font-bold text-slate-700 dark:text-slate-200">
                      {studySession.index + 1} / {studySession.cardIds.length}
                    </span>
                  </div>
                </div>
                <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-sky-600 transition-all duration-300"
                    style={{
                      width: `${Math.round(((studySession.index + 1) / Math.max(1, studySession.cardIds.length)) * 100)}%`,
                    }}
                  />
                </div>
              </div>

              <div className="py-3 space-y-3 min-w-0">
                <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100 leading-relaxed break-words">
                  {currentStudyCard.front}
                </h2>

                {!flipped &&
                  currentStudyCardType === 'mcq' &&
                  Array.isArray(currentStudyCard.options) &&
                  currentStudyCard.options.length > 0 && (
                    <div className="grid gap-2 pt-1">
                      {currentStudyCard.options.map((opt, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => {
                            setSelectedChoiceIdx(idx);
                            setFlipped(true);
                          }}
                          className="min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:border-sky-500 text-start text-sm cursor-pointer"
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  )}

                {!flipped && currentStudyCardType === 'true_false' && (
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    {['صح', 'خطأ'].map((label, idx) => (
                      <button
                        key={label}
                        type="button"
                        onClick={() => {
                          setSelectedChoiceIdx(idx);
                          setFlipped(true);
                        }}
                        className="min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:border-sky-500 text-center text-sm font-semibold cursor-pointer"
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                )}

                {flipped && (
                  <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-1.5 text-sm sm:text-base text-slate-700 dark:text-slate-200 leading-relaxed break-words">
                    {selectedChoiceIdx !== null && (
                      <p className="text-xs font-semibold text-sky-700 dark:text-sky-400">
                        {isAr ? 'الإجابة الصحيحة:' : 'Correct answer:'}
                      </p>
                    )}
                    <p>{currentStudyCard.back}</p>
                  </div>
                )}
              </div>

              {!flipped ? (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light', hapticsEnabled);
                    setFlipped(true);
                  }}
                  className="w-full min-h-11 inline-flex items-center justify-center gap-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold cursor-pointer"
                >
                  <Eye className="w-4 h-4" />
                  <span>{isAr ? 'إظهار الإجابة' : 'Show Answer'}</span>
                </button>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(
                    [
                      { grade: 1, label: isAr ? 'مجدداً' : 'Again', style: 'border-rose-300 text-rose-700 dark:text-rose-300' },
                      { grade: 3, label: isAr ? 'صعب' : 'Hard', style: 'border-amber-300 text-amber-700 dark:text-amber-300' },
                      { grade: 4, label: isAr ? 'جيد' : 'Good', style: 'border-sky-300 text-sky-700 dark:text-sky-300' },
                      { grade: 5, label: isAr ? 'سهل' : 'Easy', style: 'border-emerald-300 text-emerald-700 dark:text-emerald-300' },
                    ] as const
                  ).map((btn) => {
                    const preview = calculateSm2(currentStudyCard, btn.grade);
                    return (
                      <button
                        key={btn.grade}
                        type="button"
                        onClick={() => void handleGrade(btn.grade)}
                        className={`min-h-11 px-3 py-1.5 rounded-xl border bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 text-center transition-colors cursor-pointer ${btn.style}`}
                      >
                        <div className="text-xs sm:text-sm font-semibold">{btn.label}</div>
                        <div className="text-[11px] text-slate-500 tabular-nums">
                          {preview.interval} {isAr ? 'يوم' : 'd'}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-3.5 min-w-0">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-baseline gap-2 min-w-0">
          <h1 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100 truncate">
            {t.navReview}
          </h1>
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
            {isAr
              ? `(${dueCards.length} مستحقة من ${activeCards.length})`
              : `(${dueCards.length}/${activeCards.length})`}
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={activeCards.length === 0}
            onClick={() => {
              setQuizQuestions([]);
              setQuizFinished(false);
              setQuizOpen(true);
            }}
            className="min-h-10 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-medium disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            <ClipboardList className="w-4 h-4 text-sky-600" />
            <span>{isAr ? 'اختبار شامل' : 'Quiz'}</span>
          </button>
          <button
            type="button"
            onClick={openNewCardSheet}
            className="min-h-10 inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{isAr ? 'بطاقة جديدة' : 'New Card'}</span>
          </button>
        </div>
      </div>

      {/* Compact Daily Review Banner (at root only) */}
      {isAtRoot && activeCards.length > 0 && (
        <div className="rounded-2xl border border-sky-200/80 dark:border-sky-800/70 bg-gradient-to-l from-sky-50 via-white to-sky-50/70 dark:from-sky-950/45 dark:via-slate-900 dark:to-sky-950/30 px-4 py-3 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-sky-600 text-white flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                {dueCards.length > 0
                  ? isAr
                    ? `لديك ${dueCards.length} بطاقة مستحقة للمراجعة اليوم`
                    : `${dueCards.length} cards due for review today`
                  : isAr
                    ? 'أنت متابع! لا توجد بطاقات متأخرة'
                    : 'All caught up! No overdue cards'}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {isAr
                  ? `${folderTree.length} ${folderTree.length === 1 ? 'مادة' : 'مواد'}`
                  : `${folderTree.length} subjects`}
              </p>
            </div>
          </div>
          {dailySuggested.length > 0 && (
            <button
              type="button"
              onClick={() =>
                startStudyDeck(
                  isAr ? 'مراجعة اليوم الذكية' : 'Daily Smart Review',
                  dailySuggested
                )
              }
              className="min-h-10 px-4 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <Play className="w-3.5 h-3.5" />
              <span>{isAr ? `ابدأ مراجعة اليوم (${dailySuggested.length})` : `Study (${dailySuggested.length})`}</span>
            </button>
          )}
        </div>
      )}

      {/* Search Bar */}
      {activeCards.length > 0 && (
        <div className="relative">
          <Search
            className={`w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 ${
              isAr ? 'right-3.5' : 'left-3.5'
            }`}
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              isAr
                ? 'ابحث في البطاقات أو المواضيع...'
                : 'Search cards or topics...'
            }
            className={`w-full min-h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/35 ${
              isAr ? 'pr-10 pl-9' : 'pl-10 pr-9'
            }`}
          />
          {searchQuery && (
            <button
              type="button"
              aria-label={isAr ? 'مسح البحث' : 'Clear search'}
              onClick={() => setSearchQuery('')}
              className={`absolute top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer ${
                isAr ? 'left-2' : 'right-2'
              }`}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Search Results Mode */}
      {searchQuery.trim() ? (
        <section className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
          {searchResults.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              {isAr ? 'لا توجد بطاقات مطابقة للبحث.' : 'No matching flashcards found.'}
            </div>
          ) : (
            searchResults.map((card) => {
              const sub = subjects.find((s) => s.id === card.subjectId);
              const doc = documents.find((d) => d.id === card.documentId);
              return (
                <div key={card.id} className="p-3.5 flex items-center justify-between gap-2.5 min-w-0">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {card.front}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {typeLabels[getCardType(card)]}
                      {sub ? ` · ${sub.name}` : ''}
                      {doc ? ` · ${doc.name.replace(/\.pdf$/i, '').replace(/_/g, ' ')}` : ''}
                      {card.topic ? ` · ${card.topic}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditCardSheet(card)}
                      className="min-h-9 min-w-9 inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingDeleteCard(card)}
                      className="min-h-9 min-w-9 inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </section>
      ) : (
        /* Clean 3-Level Folder Explorer */
        <section className="space-y-3 min-w-0">
          {/* Breadcrumb Bar (shown when drilled into a folder) */}
          {!isAtRoot && (
            <div className="flex flex-wrap items-center gap-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 px-3 py-2 text-xs">
              <button
                type="button"
                onClick={goBackOneLevel}
                className="w-7 h-7 rounded-lg inline-flex items-center justify-center bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-sky-100 dark:hover:bg-sky-950/60 cursor-pointer shrink-0"
                aria-label={isAr ? 'رجوع' : 'Back'}
              >
                <BackIcon className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedSubjectKey(null);
                  setSelectedDocKey(null);
                  setSelectedTopicKey(null);
                }}
                className="font-semibold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
              >
                {isAr ? 'المجلدات' : 'Folders'}
              </button>
              {currentSubjectFolder && (
                <>
                  <CrumbSep className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedDocKey(null);
                      setSelectedTopicKey(null);
                    }}
                    className={`truncate max-w-[140px] cursor-pointer ${
                      !currentDocFolder
                        ? 'font-bold text-slate-900 dark:text-slate-100'
                        : 'font-semibold text-sky-600 dark:text-sky-400 hover:underline'
                    }`}
                  >
                    {currentSubjectFolder.label}
                  </button>
                </>
              )}
              {currentDocFolder && (
                <>
                  <CrumbSep className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <button
                    type="button"
                    onClick={() => setSelectedTopicKey(null)}
                    className={`truncate max-w-[160px] cursor-pointer ${
                      !currentTopicFolder
                        ? 'font-bold text-slate-900 dark:text-slate-100'
                        : 'font-semibold text-sky-600 dark:text-sky-400 hover:underline'
                    }`}
                  >
                    {currentDocFolder.label}
                  </button>
                </>
              )}
              {currentTopicFolder && (
                <>
                  <CrumbSep className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="font-bold text-slate-900 dark:text-slate-100 truncate max-w-[160px]">
                    {currentTopicFolder.label}
                  </span>
                </>
              )}
            </div>
          )}

          {/* Empty State */}
          {folderTree.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-8 text-center space-y-2.5">
              <div className="w-12 h-12 rounded-2xl bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400 flex items-center justify-center mx-auto">
                <Layers className="w-6 h-6" />
              </div>
              <h2 className="text-sm sm:text-base font-bold text-slate-800 dark:text-slate-100">
                {isAr ? 'لا توجد بطاقات بعد' : 'No flashcards yet'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                {isAr
                  ? 'المادة › الملف › الموضوع'
                  : 'Subject › File › Topic'}
              </p>
            </div>
          ) : explorerLevel === 'subjects' ? (
            /* LEVEL 1: Subject Folders Grid */
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {folderTree.map((sub) => (
                <div
                  key={sub.key}
                  className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-sky-300 dark:hover:border-sky-700 transition-all p-4 flex flex-col gap-3 shadow-xs"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedSubjectKey(sub.key);
                      setSelectedDocKey(null);
                      setSelectedTopicKey(null);
                    }}
                    className="flex items-start gap-3 text-start cursor-pointer min-w-0"
                  >
                    <span
                      className="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 text-white shadow-xs"
                      style={{ backgroundColor: sub.color }}
                    >
                      <Folder className="w-5 h-5" />
                    </span>
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                        {sub.label}
                      </h2>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        {isAr
                          ? `${sub.documentCount} ${sub.documentCount === 1 ? 'ملف' : 'ملفات'} · ${sub.cardCount} ${sub.cardCount === 1 ? 'بطاقة' : 'بطاقات'}`
                          : `${sub.documentCount} file(s) · ${sub.cardCount} card(s)`}
                      </p>
                    </div>
                    <CrumbSep className="w-4 h-4 text-slate-400 shrink-0 mt-1" />
                  </button>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <span
                      className={`text-[11px] font-semibold tabular-nums ${
                        sub.dueCount > 0
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {sub.dueCount > 0
                        ? isAr
                          ? `${sub.dueCount} مستحقة الآن`
                          : `${sub.dueCount} due`
                        : isAr
                          ? 'مُراجعة مكتملة'
                          : 'Caught up'}
                    </span>
                    <button
                      type="button"
                      onClick={() => startStudyDeck(sub.label, sub.cards, sub.dueCount > 0)}
                      className="min-h-8 px-3 rounded-lg bg-sky-50 dark:bg-sky-950/50 hover:bg-sky-100 dark:hover:bg-sky-900/60 text-sky-700 dark:text-sky-300 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Play className="w-3 h-3" />
                      <span>{isAr ? 'مراجعة' : 'Study'}</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : explorerLevel === 'documents' && currentSubjectFolder ? (
            /* LEVEL 2: PDF Document Folders inside Subject */
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                  <span
                    className="w-3 h-3 rounded-full shrink-0"
                    style={{ backgroundColor: currentSubjectFolder.color }}
                  />
                  <span>
                    {isAr
                      ? `ملفات مادة: ${currentSubjectFolder.label}`
                      : `Files in ${currentSubjectFolder.label}`}
                  </span>
                </h2>
                <button
                  type="button"
                  onClick={() =>
                    startStudyDeck(
                      currentSubjectFolder.label,
                      currentSubjectFolder.cards,
                      currentSubjectFolder.dueCount > 0
                    )
                  }
                  className="min-h-9 px-3.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>
                    {isAr ? `مراجعة كل المادة (${currentSubjectFolder.cardCount})` : `Study Subject`}
                  </span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {currentSubjectFolder.documents.map((docFolder) => (
                  <div
                    key={docFolder.key}
                    className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-sky-300 dark:hover:border-sky-700 transition-all p-4 flex flex-col gap-3 shadow-xs"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedDocKey(docFolder.key);
                        setSelectedTopicKey(null);
                      }}
                      className="flex items-start gap-3 text-start cursor-pointer min-w-0"
                    >
                      <span className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                        <FileText className="w-5 h-5" />
                      </span>
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                          {docFolder.label}
                        </h3>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          {isAr
                            ? `${docFolder.topicCount} ${docFolder.topicCount === 1 ? 'موضوع' : 'مواضيع'} · ${docFolder.cardCount} ${docFolder.cardCount === 1 ? 'بطاقة' : 'بطاقات'}`
                            : `${docFolder.topicCount} topic(s) · ${docFolder.cardCount} card(s)`}
                        </p>
                      </div>
                      <CrumbSep className="w-4 h-4 text-slate-400 shrink-0 mt-1" />
                    </button>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                      {docFolder.documentId ? (
                        <button
                          type="button"
                          onClick={() => onOpenDocument(docFolder.documentId!, 1)}
                          className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:text-sky-600 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <BookOpen className="w-3.5 h-3.5" />
                          <span>{isAr ? 'فتح الملف' : 'Open PDF'}</span>
                        </button>
                      ) : (
                        <span className="text-[11px] text-slate-400">
                          {isAr ? `${docFolder.dueCount} مستحقة` : `${docFolder.dueCount} due`}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          startStudyDeck(docFolder.label, docFolder.cards, docFolder.dueCount > 0)
                        }
                        className="min-h-8 px-3 rounded-lg bg-sky-50 dark:bg-sky-950/50 hover:bg-sky-100 dark:hover:bg-sky-900/60 text-sky-700 dark:text-sky-300 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Play className="w-3 h-3" />
                        <span>{isAr ? 'مراجعة' : 'Study'}</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : explorerLevel === 'topics' && currentDocFolder ? (
            /* LEVEL 3: Topic / Lesson Folders inside PDF */
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-slate-800 dark:text-slate-100 truncate">
                  {isAr
                    ? `مواضيع ملف: ${currentDocFolder.label}`
                    : `Topics in ${currentDocFolder.label}`}
                </h2>
                <div className="flex items-center gap-2">
                  {currentDocFolder.documentId && (
                    <button
                      type="button"
                      onClick={() => onOpenDocument(currentDocFolder.documentId!, 1)}
                      className="min-h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <BookOpen className="w-3.5 h-3.5 text-sky-600" />
                      <span>{isAr ? 'فتح PDF' : 'Open PDF'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      startStudyDeck(
                        currentDocFolder.label,
                        currentDocFolder.cards,
                        currentDocFolder.dueCount > 0
                      )
                    }
                    className="min-h-9 px-3.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>{isAr ? `مراجعة الملف (${currentDocFolder.cardCount})` : 'Study File'}</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {currentDocFolder.topics.map((topicFolder) => (
                  <div
                    key={topicFolder.key}
                    className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-sky-300 dark:hover:border-sky-700 transition-all p-4 flex flex-col gap-3 shadow-xs"
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedTopicKey(topicFolder.key)}
                      className="flex items-start gap-3 text-start cursor-pointer min-w-0"
                    >
                      <span className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                        <FolderOpen className="w-5 h-5" />
                      </span>
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                          {topicFolder.label}
                        </h3>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          {isAr
                            ? `${topicFolder.cardCount} ${topicFolder.cardCount === 1 ? 'بطاقة' : 'بطاقات'}`
                            : `${topicFolder.cardCount} card(s)`}
                          {topicFolder.dueCount > 0
                            ? isAr
                              ? ` · ${topicFolder.dueCount} مستحقة`
                              : ` · ${topicFolder.dueCount} due`
                            : ''}
                        </p>
                      </div>
                      <CrumbSep className="w-4 h-4 text-slate-400 shrink-0 mt-1" />
                    </button>

                    <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() =>
                          startStudyDeck(topicFolder.label, topicFolder.cards)
                        }
                        className="min-h-8 px-3 rounded-lg bg-sky-50 dark:bg-sky-950/50 hover:bg-sky-100 dark:hover:bg-sky-900/60 text-sky-700 dark:text-sky-300 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Play className="w-3 h-3" />
                        <span>{isAr ? 'مراجعة الموضوع' : 'Study Topic'}</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : explorerLevel === 'cards' && currentTopicFolder ? (
            /* LEVEL 4: Cards inside selected Topic Folder */
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                    {currentTopicFolder.label}
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    {isAr
                      ? `${currentTopicFolder.cardCount} بطاقة · ${currentTopicFolder.dueCount} مستحقة للمراجعة`
                      : `${currentTopicFolder.cardCount} cards · ${currentTopicFolder.dueCount} due`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => startStudyDeck(currentTopicFolder.label, currentTopicFolder.cards)}
                  className="min-h-10 px-4 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>{isAr ? 'ابدأ مراجعة هذا الموضوع' : 'Study Topic'}</span>
                </button>
              </div>

              <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden shadow-xs">
                {currentTopicFolder.cards.map((card) => {
                  const cType = getCardType(card);
                  const due = isCardDue(card);
                  return (
                    <div
                      key={card.id}
                      className="p-3.5 flex items-start justify-between gap-3 min-w-0"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 leading-relaxed break-words">
                          {card.front}
                        </p>
                        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed break-words">
                          {card.back}
                        </p>
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums pt-0.5">
                          <span>{typeLabels[cType]}</span>
                          <span className={due ? 'text-amber-700 dark:text-amber-400 font-semibold' : 'text-emerald-600 dark:text-emerald-400'}>
                            {due
                              ? isAr
                                ? 'مستحقة للمراجعة'
                                : 'Due now'
                              : isAr
                                ? `الموعد: ${card.due.slice(0, 10)}`
                                : `Due: ${card.due.slice(0, 10)}`}
                          </span>
                          {card.documentId && card.page && (
                            <button
                              type="button"
                              onClick={() => onOpenDocument(card.documentId!, card.page!)}
                              className="inline-flex items-center gap-1 text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                            >
                              <BookOpen className="w-3 h-3" />
                              <span>{isAr ? `ص ${card.page}` : `p.${card.page}`}</span>
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          aria-label={isAr ? 'تعديل البطاقة' : 'Edit card'}
                          onClick={() => openEditCardSheet(card)}
                          className="min-h-9 min-w-9 inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={isAr ? 'حذف البطاقة' : 'Delete card'}
                          onClick={() => setPendingDeleteCard(card)}
                          className="min-h-9 min-w-9 inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}
        </section>
      )}

      {/* Compact Weak Topics Alert (root only) */}
      {isAtRoot && !searchQuery.trim() && weakTopics.length > 0 && (
        <section className="rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/25 p-3.5 space-y-2">
          <h2 className="text-xs font-bold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400" />
            <span>{isAr ? 'مواضيع تحتاج مراجعة أكثر' : 'Topics Needing More Review'}</span>
          </h2>
          <div className="divide-y divide-amber-200/60 dark:divide-amber-800/40">
            {weakTopics.map((wt) => (
              <div key={wt.key} className="py-1.5 flex items-center justify-between gap-2 text-xs">
                <span className="font-medium text-slate-800 dark:text-slate-100 truncate">
                  {wt.label}
                </span>
                <span className="text-amber-800 dark:text-amber-300 tabular-nums shrink-0">
                  {isAr
                    ? `${wt.lapses} تعثر · سهولة ${wt.avgEase}`
                    : `${wt.lapses} misses · ease ${wt.avgEase}`}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Add / Edit Flashcard Sheet */}
      <BottomSheet
        open={showAdd}
        onClose={() => {
          setShowAdd(false);
          setEditingCard(null);
        }}
        title={
          editingCard
            ? isAr
              ? 'تعديل البطاقة'
              : 'Edit Flashcard'
            : isAr
              ? 'إضافة بطاقة مراجعة جديدة'
              : 'New Flashcard'
        }
        maxWidthClass="sm:max-w-lg"
      >
        <form onSubmit={handleSaveForm} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <label className="space-y-1 text-xs block">
              <span className="font-medium text-slate-600 dark:text-slate-300 block">
                {isAr ? 'نوع البطاقة' : 'Card Type'}
              </span>
              <select
                value={cardType}
                onChange={(e) => setCardType(e.target.value as FlashcardType)}
                className="w-full min-h-11 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
              >
                <option value="qa">{typeLabels.qa}</option>
                <option value="mcq">{typeLabels.mcq}</option>
                <option value="true_false">{typeLabels.true_false}</option>
                <option value="cloze">{typeLabels.cloze}</option>
              </select>
            </label>
            <label className="space-y-1 text-xs block">
              <span className="font-medium text-slate-600 dark:text-slate-300 block">
                {isAr ? 'الموضوع' : 'Topic'}
              </span>
              <input
                type="text"
                maxLength={80}
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder={isAr ? 'اسم الموضوع...' : 'Topic...'}
                className="w-full min-h-11 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
              />
            </label>
          </div>

          <label className="space-y-1.5 text-sm block">
            <span className="font-medium block">
              {cardType === 'cloze'
                ? isAr
                  ? 'الجملة (______)'
                  : 'Sentence (______)'
                : isAr
                  ? 'السؤال'
                  : 'Question'}
            </span>
            <textarea
              required
              rows={2}
              maxLength={1000}
              value={front}
              onChange={(e) => setFront(e.target.value)}
              className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
            />
          </label>

          {cardType === 'mcq' ? (
            <div className="space-y-2">
              <label className="space-y-1 text-xs block">
                <span className="font-medium block">
                  {isAr ? 'الخيارات (خيار واحد في كل سطر)' : 'Options (one per line)'}
                </span>
                <textarea
                  required
                  rows={4}
                  value={optionsText}
                  onChange={(e) => setOptionsText(e.target.value)}
                  className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                />
              </label>
              <label className="space-y-1 text-xs block">
                <span className="font-medium block">
                  {isAr ? 'رقم الخيار الصحيح (يبدأ من 1)' : 'Correct option number (1-based)'}
                </span>
                <input
                  type="number"
                  min={1}
                  max={6}
                  value={correctOptionIdx + 1}
                  onChange={(e) => setCorrectOptionIdx(Math.max(0, (Number(e.target.value) || 1) - 1))}
                  className="w-24 min-h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm tabular-nums"
                />
              </label>
            </div>
          ) : cardType === 'true_false' ? (
            <div className="flex gap-2">
              {['صح', 'خطأ'].map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setBack(val)}
                  className={`flex-1 min-h-11 rounded-xl border text-sm font-semibold cursor-pointer ${
                    back === val
                      ? 'bg-sky-600 text-white border-sky-600'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950'
                  }`}
                >
                  {val}
                </button>
              ))}
            </div>
          ) : (
            <label className="space-y-1.5 text-sm block">
              <span className="font-medium block">
                {isAr ? 'الإجابة (الوجه الخلفي)' : 'Back (Answer)'}
              </span>
              <textarea
                required
                rows={2}
                maxLength={1000}
                value={back}
                onChange={(e) => setBack(e.target.value)}
                className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
              />
            </label>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <label className="space-y-1 text-xs block">
              <span className="font-medium text-slate-600 dark:text-slate-300 block">
                {isAr ? 'المادة' : 'Subject'}
              </span>
              <select
                value={subjectId}
                onChange={(e) => setSubjectId(e.target.value)}
                className="w-full min-h-11 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
              >
                <option value="">{isAr ? 'بدون مادة' : 'No Subject'}</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1 text-xs block">
              <span className="font-medium text-slate-600 dark:text-slate-300 block">
                {isAr ? 'المستند' : 'Document'}
              </span>
              <select
                value={documentId}
                onChange={(e) => {
                  setDocumentId(e.target.value);
                  if (!e.target.value) setPageInput('');
                }}
                className="w-full min-h-11 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
              >
                <option value="">{isAr ? 'بدون مستند' : 'No Document'}</option>
                {documents.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name.replace(/\.pdf$/i, '').replace(/_/g, ' ')}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1 text-xs block">
              <span className="font-medium text-slate-600 dark:text-slate-300 block">
                {isAr ? 'رقم الصفحة' : 'Page'}
              </span>
              <input
                type="number"
                min={1}
                disabled={!documentId}
                placeholder={isAr ? 'مثلاً 5' : 'e.g. 5'}
                value={pageInput}
                onChange={(e) => setPageInput(e.target.value)}
                className="w-full min-h-11 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm tabular-nums disabled:opacity-50"
              />
            </label>
          </div>
          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setShowAdd(false);
                setEditingCard(null);
              }}
              className="min-h-11 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm cursor-pointer"
            >
              {isAr ? 'إلغاء' : 'Cancel'}
            </button>
            <button
              type="submit"
              className="min-h-11 px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium cursor-pointer"
            >
              {editingCard
                ? isAr
                  ? 'حفظ التعديلات'
                  : 'Save Changes'
                : isAr
                  ? 'حفظ البطاقة'
                  : 'Save Card'}
            </button>
          </div>
        </form>
      </BottomSheet>

      {/* Comprehensive Quiz Sheet */}
      <BottomSheet
        open={quizOpen}
        onClose={() => setQuizOpen(false)}
        title={isAr ? 'اختبار شامل' : 'Comprehensive Quiz'}
        maxWidthClass="sm:max-w-lg"
      >
        {quizQuestions.length === 0 ? (
          <div className="space-y-4">
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {isAr
                ? 'اختر المواد لإنشاء اختبار قصير من بطاقاتك (اتركها فارغة لاختيار الكل):'
                : 'Pick subjects for a short quiz (leave empty for all cards):'}
            </p>
            <div className="flex flex-wrap gap-2">
              {subjects.map((sub) => {
                const selected = quizSubjects.includes(sub.id);
                return (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() =>
                      setQuizSubjects((prev) =>
                        selected ? prev.filter((id) => id !== sub.id) : [...prev, sub.id]
                      )
                    }
                    className={`min-h-10 px-3 rounded-xl border text-xs font-medium cursor-pointer ${
                      selected
                        ? 'bg-sky-600 text-white border-sky-600'
                        : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950'
                    }`}
                  >
                    {sub.name}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={startQuiz}
              className="w-full min-h-11 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold cursor-pointer"
            >
              {isAr ? 'ابدأ الاختبار الآن' : 'Start Quiz'}
            </button>
            {quizHistory.length > 0 && (
              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
                <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  {isAr ? 'آخر النتائج المحفوظة' : 'Recent Saved Scores'}
                </p>
                {quizHistory.slice(0, 4).map((h) => (
                  <div key={h.id} className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                    <span>{h.createdAt.slice(0, 10)}</span>
                    <span className="font-semibold">
                      {h.score}/{h.total} ({h.percent}%)
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : quizFinished ? (
          <div className="space-y-4 text-center py-2">
            <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto" />
            <div className="space-y-1">
              <p className="text-lg font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                {quizScore} / {quizQuestions.length} ({Math.round((quizScore / Math.max(1, quizQuestions.length)) * 100)}%)
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isAr ? 'تم حفظ النتيجة في جهازك.' : 'Score saved locally on this device.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setQuizOpen(false)}
              className="w-full min-h-11 rounded-xl bg-sky-600 text-white text-sm font-semibold cursor-pointer"
            >
              {isAr ? 'إغلاق' : 'Done'}
            </button>
          </div>
        ) : activeQuizQ ? (
          <div className="space-y-4">
            <div className="text-xs text-slate-500 tabular-nums">
              {isAr ? `سؤال ${quizStep + 1} من ${quizQuestions.length}` : `Question ${quizStep + 1} of ${quizQuestions.length}`}
            </div>
            <p className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 leading-relaxed">
              {activeQuizQ.prompt}
            </p>
            {Array.isArray(activeQuizQ.options) && activeQuizQ.options.length > 0 ? (
              <div className="grid gap-2">
                {activeQuizQ.options.map((opt, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => answerQuizQuestion(idx === activeQuizQ.correctOptionIndex)}
                    className="min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:border-sky-500 text-start text-sm cursor-pointer"
                  >
                    {opt}
                  </button>
                ))}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm">
                  {activeQuizQ.expectedAnswer}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => answerQuizQuestion(false)}
                    className="min-h-11 rounded-xl border border-rose-300 text-rose-700 dark:text-rose-300 text-sm font-semibold cursor-pointer"
                  >
                    {isAr ? 'أخطأت' : 'Incorrect'}
                  </button>
                  <button
                    type="button"
                    onClick={() => answerQuizQuestion(true)}
                    className="min-h-11 rounded-xl border border-emerald-300 text-emerald-700 dark:text-emerald-300 text-sm font-semibold cursor-pointer"
                  >
                    {isAr ? 'أجبت صح' : 'Correct'}
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : null}
      </BottomSheet>

      <ConfirmDialog
        open={Boolean(pendingDeleteCard)}
        title={isAr ? 'تأكيد حذف البطاقة' : 'Confirm Card Deletion'}
        message={
          pendingDeleteCard
            ? isAr
              ? `هل أنت متأكد من حذف البطاقة «${pendingDeleteCard.front.slice(0, 80)}»؟`
              : `Are you sure you want to delete "${pendingDeleteCard.front.slice(0, 80)}"?`
            : ''
        }
        confirmLabel={isAr ? 'تأكيد الحذف' : 'Delete'}
        cancelLabel={isAr ? 'إلغاء' : 'Cancel'}
        onCancel={() => setPendingDeleteCard(null)}
        onConfirm={() => {
          const target = pendingDeleteCard;
          setPendingDeleteCard(null);
          if (target) void onDeleteCard(target.id);
        }}
      />
    </div>
  );
};
