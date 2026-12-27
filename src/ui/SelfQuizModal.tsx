import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
  WifiOff,
  X,
  XCircle,
} from 'lucide-react';
import type { Flashcard } from '../contract/types.ts';
import { hasCloudUploadConsent, setCloudUploadConsent } from '../core/cloudAuth.ts';
import { cloudClient } from '../core/cloudClient.ts';
import { unifiedAiService } from '../core/unifiedAiService.ts';
import {
  MIN_QUIZ_SOURCE_CHARS,
  buildOfflineQuizFromFlashcards,
  computeSubjectQuizTrend,
  computeWeakTopicsFromQuiz,
  gradeSelfQuizAnswer,
  loadSelfQuizHistory,
  saveSelfQuizAttempt,
  validateAndNormalizeQuizQuestions,
  type SelfQuizAnswerResult,
  type SelfQuizAttemptRecord,
  type SelfQuizQuestion,
} from '../core/selfQuiz.ts';

export interface SelfQuizModalProps {
  open: boolean;
  onClose: () => void;
  language: 'ar' | 'en';
  subjectId: string | null;
  subjectName: string;
  docId?: string | null;
  sourcePages: Array<{ page: number; text: string }>;
  flashcards: Flashcard[];
  onSaveFlashcards?: (
    cards: Array<{
      front: string;
      back: string;
      cardType?: Flashcard['cardType'];
      documentId?: string | null;
      page?: number | null;
      subjectId?: string | null;
      topic?: string | null;
    }>
  ) => Promise<void> | void;
  onAddRevisionTask?: (params: {
    subjectId: string | null;
    subjectName: string;
    weakTopics: string[];
  }) => Promise<void> | void;
}

type Stage = 'setup' | 'consent' | 'loading' | 'quiz' | 'summary' | 'empty';

export const SelfQuizModal: React.FC<SelfQuizModalProps> = ({
  open,
  onClose,
  language,
  subjectId,
  subjectName,
  docId = null,
  sourcePages,
  flashcards,
  onSaveFlashcards,
  onAddRevisionTask,
}) => {
  const isAr = language === 'ar';
  const [stage, setStage] = useState<Stage>('setup');
  const [questionCount, setQuestionCount] = useState(8);
  const [questions, setQuestions] = useState<SelfQuizQuestion[]>([]);
  const [rejectedCount, setRejectedCount] = useState(0);
  const [quizSource, setQuizSource] = useState<'ai' | 'offline_cards'>('ai');
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [textAnswer, setTextAnswer] = useState('');
  const [answered, setAnswered] = useState<SelfQuizAnswerResult | null>(null);
  const [results, setResults] = useState<SelfQuizAnswerResult[]>([]);

  const [savedCardsDone, setSavedCardsDone] = useState(false);
  const [addedPlanDone, setAddedPlanDone] = useState(false);
  const [history, setHistory] = useState<SelfQuizAttemptRecord[]>([]);

  const sourceCharCount = useMemo(
    () => sourcePages.reduce((sum, p) => sum + (p.text?.trim().length || 0), 0),
    [sourcePages]
  );

  const usableFlashcards = useMemo(
    () => flashcards.filter((c) => !c.deletedAt && c.front?.trim() && c.back?.trim()),
    [flashcards]
  );

  const trend = useMemo(
    () => computeSubjectQuizTrend(history, subjectId),
    [history, subjectId]
  );

  useEffect(() => {
    if (!open) return;
    setStage('setup');
    setQuestions([]);
    setRejectedCount(0);
    setNotice(null);
    setErrorMsg(null);
    setCurrentIndex(0);
    setSelectedOption(null);
    setTextAnswer('');
    setAnswered(null);
    setResults([]);
    setSavedCardsDone(false);
    setAddedPlanDone(false);
    setHistory(loadSelfQuizHistory());
  }, [open, subjectId, docId]);

  const wrongQuestions = useMemo(() => {
    const map = new Map(results.map((r) => [r.questionId, r]));
    return questions.filter((q) => {
      const r = map.get(q.id);
      return r && !r.correct;
    });
  }, [questions, results]);

  const weakTopics = useMemo(
    () => computeWeakTopicsFromQuiz(questions, results),
    [questions, results]
  );

  const scoreCount = useMemo(() => results.filter((r) => r.correct).length, [results]);
  const scorePercent =
    questions.length > 0 ? Math.round((scoreCount / questions.length) * 100) : 0;

  if (!open) return null;

  const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;

  const startOfflineFallback = (reason?: string) => {
    const built = buildOfflineQuizFromFlashcards(usableFlashcards, questionCount);
    if (built.length === 0) {
      setErrorMsg(
        reason ||
          (isAr
            ? 'لا توجد نصوص كافية أو بطاقات مراجعة محفوظة لإنشاء اختبار حالياً.'
            : 'Not enough extracted text or saved flashcards to build a quiz yet.')
      );
      setStage('empty');
      return;
    }
    setQuizSource('offline_cards');
    setRejectedCount(0);
    setQuestions(built);
    setNotice(
      reason ||
        (isAr
          ? 'تم إنشاء اختبار محلي من بطاقات المراجعة المحفوظة على جهازك (بدون إنترنت).'
          : 'Built a local quiz from your saved flashcards (offline).')
    );
    setCurrentIndex(0);
    setSelectedOption(null);
    setTextAnswer('');
    setAnswered(null);
    setResults([]);
    setStage('quiz');
  };

  const runAiQuiz = async () => {
    setErrorMsg(null);
    setNotice(null);
    setStage('loading');
    const res = await unifiedAiService.generateSelfQuiz({
      pages: sourcePages,
      subjectName,
      questionCount,
      language,
    });
    if (!res.ok) {
      if (usableFlashcards.length > 0) {
        startOfflineFallback(
          isAr
            ? `${res.message} — تم التحويل لاختبار محلي من بطاقاتك.`
            : `${res.message} — Switched to a local quiz from your flashcards.`
        );
        return;
      }
      setErrorMsg(res.message);
      setStage('empty');
      return;
    }

    const allowedPages = new Set(sourcePages.map((p) => p.page));
    const { valid, rejectedCount: rejected } = validateAndNormalizeQuizQuestions(
      res.data.questions,
      { allowedPages, maxQuestions: questionCount }
    );
    setRejectedCount(rejected);

    if (valid.length === 0) {
      if (usableFlashcards.length > 0) {
        startOfflineFallback(
          isAr
            ? 'تعذّر التحقق من الأسئلة المولّدة — تم التحويل لاختبار محلي من بطاقاتك.'
            : 'Generated questions failed validation — switched to your flashcards.'
        );
        return;
      }
      setErrorMsg(
        isAr
          ? 'لم يرجع النموذج أسئلة صالحة بإجابات واضحة. حاول مرة أخرى أو حدد صفحات أغنى بالنص.'
          : 'No valid questions with clear answers were returned. Try again or pick pages with more text.'
      );
      setStage('empty');
      return;
    }

    setQuizSource('ai');
    setQuestions(valid);
    setCurrentIndex(0);
    setSelectedOption(null);
    setTextAnswer('');
    setAnswered(null);
    setResults([]);
    setStage('quiz');
  };

  const handleStart = () => {
    setErrorMsg(null);
    setNotice(null);

    if (isOffline) {
      startOfflineFallback(
        isAr
          ? 'أنت غير متصل بالإنترنت — تم إنشاء اختبار محلي من بطاقات المراجعة.'
          : 'You are offline — generated a local quiz from your flashcards.'
      );
      return;
    }

    if (sourceCharCount < MIN_QUIZ_SOURCE_CHARS) {
      if (usableFlashcards.length > 0) {
        startOfflineFallback(
          isAr
            ? 'النص المستخرج من الصفحات قصير جداً — تم إنشاء اختبار محلي من بطاقات المراجعة.'
            : 'Source text is too short — generated a local quiz from your flashcards.'
        );
        return;
      }
      setErrorMsg(
        isAr
          ? 'النص المستخرج قصير جداً أو غير متاح (قد يكون الملف مصوّراً أو بلا نص مفهرس). اختر نطاق صفحات آخر أو أضف بطاقات مراجعة أولاً.'
          : 'Extracted text is too short or unavailable (scanned or unindexed PDF). Choose another page range or add flashcards first.'
      );
      setStage('empty');
      return;
    }

    if (!hasCloudUploadConsent()) {
      setStage('consent');
      return;
    }

    void runAiQuiz();
  };

  const currentQuestion = questions[currentIndex] || null;

  const handleCheckAnswer = () => {
    if (!currentQuestion || answered) return;
    let userVal: string | number = '';
    if (currentQuestion.type === 'mcq' || currentQuestion.type === 'true_false') {
      if (selectedOption === null) return;
      userVal = selectedOption;
    } else {
      if (!textAnswer.trim()) return;
      userVal = textAnswer.trim();
    }

    const correct = gradeSelfQuizAnswer(currentQuestion, userVal);
    const displayAnswer =
      typeof userVal === 'number'
        ? currentQuestion.options?.[userVal] ?? String(userVal)
        : String(userVal);

    const result: SelfQuizAnswerResult = {
      questionId: currentQuestion.id,
      userAnswer: displayAnswer,
      correct,
    };
    setAnswered(result);
    setResults((prev) => [...prev, result]);
  };

  const handleNext = () => {
    if (!answered) return;
    if (currentIndex + 1 < questions.length) {
      setCurrentIndex((i) => i + 1);
      setSelectedOption(null);
      setTextAnswer('');
      setAnswered(null);
      return;
    }

    const finalResults = results;
    const score = finalResults.filter((r) => r.correct).length;
    const total = questions.length;
    const percent = total > 0 ? Math.round((score / total) * 100) : 0;
    const weakTopics = computeWeakTopicsFromQuiz(questions, finalResults);

    const updatedHistory = saveSelfQuizAttempt({
      id: `quiz_${Date.now()}`,
      subjectId,
      subjectName,
      docId,
      score,
      total,
      percent,
      weakTopics,
      source: quizSource,
      createdAt: new Date().toISOString(),
    });
    setHistory(updatedHistory);
    setStage('summary');
  };

  const modal = (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      role="dialog"
      aria-modal="true"
      aria-label={isAr ? 'اختبر نفسك' : 'Self Quiz'}
      className="fixed inset-0 z-[105] bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4"
    >
      <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-4 sm:p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
              <ClipboardCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                {isAr ? 'اختبر نفسك' : 'Self Quiz'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {subjectName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isAr ? 'إغلاق' : 'Close'}
            className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {stage === 'setup' && (
          <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3 text-xs text-slate-600 dark:text-slate-300 space-y-1.5">
              <div className="flex items-center justify-between gap-2 tabular-nums">
                <span>{isAr ? 'الصفحات الجاهزة بالنص:' : 'Indexed pages with text:'}</span>
                <span className="font-bold text-slate-900 dark:text-slate-100">
                  {sourcePages.length} ({sourceCharCount} {isAr ? 'حرف' : 'chars'})
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 tabular-nums">
                <span>{isAr ? 'البطاقات المحلية البديلة:' : 'Local fallback flashcards:'}</span>
                <span className="font-bold text-slate-900 dark:text-slate-100">
                  {usableFlashcards.length}
                </span>
              </div>
              {trend.attempts > 0 && (
                <div className="flex items-center justify-between gap-2 tabular-nums pt-1 border-t border-slate-200/70 dark:border-slate-800">
                  <span>{isAr ? 'آخر نتيجة سابقة:' : 'Last saved score:'}</span>
                  <span className="font-bold text-sky-600 dark:text-sky-400">
                    {trend.latestPercent}% ({trend.attempts}{' '}
                    {isAr ? 'محاولات' : 'attempts'})
                  </span>
                </div>
              )}
            </div>

            {isOffline && (
              <div className="rounded-xl border border-amber-300/70 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-3 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2">
                <WifiOff className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  {isAr
                    ? 'لا يوجد اتصال بالإنترنت حالياً. سيُنشأ الاختبار محلياً من بطاقات المراجعة المحفوظة.'
                    : 'You are offline. The quiz will be built locally from saved flashcards.'}
                </span>
              </div>
            )}

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200">
                <span>{isAr ? 'عدد الأسئلة' : 'Number of questions'}</span>
                <span className="tabular-nums text-sky-600 dark:text-sky-400">{questionCount}</span>
              </div>
              <input
                type="range"
                min={5}
                max={15}
                value={questionCount}
                onChange={(e) => setQuestionCount(Number(e.target.value))}
                className="w-full accent-sky-600"
              />
              <div className="flex justify-between text-[11px] text-slate-400 tabular-nums">
                <span>5</span>
                <span>10</span>
                <span>15</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              {usableFlashcards.length > 0 && !isOffline && (
                <button
                  type="button"
                  onClick={() => startOfflineFallback()}
                  className="min-h-10 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {isAr ? 'اختبار محلي من البطاقات' : 'Offline Flashcard Quiz'}
                </button>
              )}
              <button
                type="button"
                onClick={handleStart}
                className="min-h-10 px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold cursor-pointer"
              >
                {isAr ? 'ابدأ الاختبار' : 'Start Quiz'}
              </button>
            </div>
          </div>
        )}

        {stage === 'consent' && (
          <div className="space-y-4">
            <div className="rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50/70 dark:bg-sky-950/40 p-3.5 space-y-2 text-xs sm:text-sm text-slate-700 dark:text-slate-200">
              <div className="flex items-center gap-2 font-bold text-sky-700 dark:text-sky-300">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>
                  {isAr ? 'موافقة قبل إرسال النص للسحابة' : 'Consent Before Cloud Upload'}
                </span>
              </div>
              <p className="leading-relaxed">
                {isAr
                  ? 'لتوليد أسئلة ذكية مرتبطة بأرقام الصفحات، سيُرسل نص الصفحات المحددة فقط إلى خادم التطبيق ونموذج Gemini لتوليد الاختبار.'
                  : 'To generate page-cited questions, only the selected page text will be sent to the app server and Gemini.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2">
              {usableFlashcards.length > 0 && (
                <button
                  type="button"
                  onClick={() => startOfflineFallback()}
                  className="min-h-10 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {isAr ? 'استخدام البطاقات محلياً بدون رفع' : 'Use Local Flashcards'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setStage('setup')}
                className="min-h-10 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                {isAr ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setCloudUploadConsent(true);
                  void cloudClient.setConsent('ai_document', true);
                  void runAiQuiz();
                }}
                className="min-h-10 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold cursor-pointer"
              >
                {isAr ? 'أوافق وأولّد الأسئلة' : 'Agree & Generate'}
              </button>
            </div>
          </div>
        )}

        {stage === 'loading' && (
          <div className="py-10 flex flex-col items-center justify-center gap-3 text-slate-600 dark:text-slate-300">
            <Loader2 className="w-7 h-7 animate-spin text-sky-600" />
            <p className="text-sm font-medium">
              {isAr ? 'جارٍ إعداد الأسئلة والتحقق من جودتها…' : 'Generating and validating questions…'}
            </p>
          </div>
        )}

        {stage === 'empty' && (
          <div className="space-y-4">
            <div className="rounded-xl border border-amber-300/70 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-3.5 text-xs sm:text-sm text-amber-900 dark:text-amber-100 flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-amber-600" />
              <p className="leading-relaxed">{errorMsg}</p>
            </div>
            <div className="flex items-center justify-end gap-2">
              {usableFlashcards.length > 0 && (
                <button
                  type="button"
                  onClick={() => startOfflineFallback()}
                  className="min-h-10 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
                >
                  {isAr ? 'اختبار من البطاقات' : 'Quiz from Flashcards'}
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="min-h-10 px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-bold cursor-pointer"
              >
                {isAr ? 'حسناً' : 'OK'}
              </button>
            </div>
          </div>
        )}

        {stage === 'quiz' && currentQuestion && (
          <div className="space-y-4">
            {(notice || rejectedCount > 0) && (
              <div className="space-y-1.5">
                {notice && (
                  <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-200">
                    {notice}
                  </div>
                )}
                {rejectedCount > 0 && (
                  <div className="rounded-xl bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
                    {isAr
                      ? `تم استبعاد ${rejectedCount} سؤالاً غير مكتمل أو بلا إجابة واضحة.`
                      : `Filtered out ${rejectedCount} malformed or answerless question(s).`}
                  </div>
                )}
              </div>
            )}

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                <span>
                  {isAr
                    ? `السؤال ${currentIndex + 1} من ${questions.length}`
                    : `Question ${currentIndex + 1} of ${questions.length}`}
                </span>
                <span className="font-semibold text-sky-600 dark:text-sky-400">
                  {currentQuestion.topic}
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-sky-600 transition-all duration-300"
                  style={{ width: `${((currentIndex + 1) / questions.length) * 100}%` }}
                />
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60 p-3.5 sm:p-4 space-y-2">
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {currentQuestion.type === 'mcq'
                  ? isAr
                    ? 'اختيار من متعدد'
                    : 'Multiple Choice'
                  : currentQuestion.type === 'true_false'
                    ? isAr
                      ? 'صح أم خطأ'
                      : 'True / False'
                    : currentQuestion.type === 'fill_blank'
                      ? isAr
                        ? 'أكمل الفراغ'
                        : 'Fill in the Blank'
                      : isAr
                        ? 'إجابة قصيرة'
                        : 'Short Answer'}
                {currentQuestion.sourcePage
                  ? isAr
                    ? ` · ص ${currentQuestion.sourcePage}`
                    : ` · p. ${currentQuestion.sourcePage}`
                  : ''}
              </div>
              <p className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 leading-relaxed">
                {currentQuestion.question}
              </p>
            </div>

            {(currentQuestion.type === 'mcq' || currentQuestion.type === 'true_false') &&
            currentQuestion.options ? (
              <div className="space-y-2">
                {currentQuestion.options.map((opt, idx) => {
                  const isPicked = selectedOption === idx;
                  const isRight = answered && idx === currentQuestion.correctOptionIndex;
                  const isWrongPick = answered && isPicked && !answered.correct;
                  let style =
                    'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800';
                  if (isRight) {
                    style =
                      'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-100';
                  } else if (isWrongPick) {
                    style =
                      'border-rose-500 bg-rose-50 dark:bg-rose-950/50 text-rose-900 dark:text-rose-100';
                  } else if (isPicked) {
                    style =
                      'border-sky-600 bg-sky-50 dark:bg-sky-950/50 text-sky-900 dark:text-sky-100';
                  }
                  return (
                    <button
                      key={`${currentQuestion.id}_${idx}`}
                      type="button"
                      disabled={Boolean(answered)}
                      onClick={() => setSelectedOption(idx)}
                      className={`w-full min-h-11 px-3.5 py-2.5 rounded-xl border text-start text-sm font-medium transition-colors cursor-pointer disabled:cursor-default ${style}`}
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>
            ) : (
              <input
                type="text"
                disabled={Boolean(answered)}
                value={textAnswer}
                onChange={(e) => setTextAnswer(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !answered && textAnswer.trim()) {
                    handleCheckAnswer();
                  }
                }}
                placeholder={isAr ? 'اكتب إجابتك هنا…' : 'Type your answer…'}
                className="w-full min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
              />
            )}

            {answered && (
              <div
                className={`rounded-xl border p-3.5 space-y-1.5 text-xs sm:text-sm ${
                  answered.correct
                    ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/80 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-100'
                    : 'border-rose-300 dark:border-rose-800 bg-rose-50/80 dark:bg-rose-950/40 text-rose-900 dark:text-rose-100'
                }`}
              >
                <div className="flex items-center gap-2 font-bold">
                  {answered.correct ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                  ) : (
                    <XCircle className="w-4 h-4 shrink-0 text-rose-600" />
                  )}
                  <span>
                    {answered.correct
                      ? isAr
                        ? 'إجابة صحيحة!'
                        : 'Correct!'
                      : isAr
                        ? `إجابة غير دقيقة — الصحيح: ${currentQuestion.correctAnswer}`
                        : `Not quite — Correct: ${currentQuestion.correctAnswer}`}
                  </span>
                </div>
                {currentQuestion.explanation && (
                  <p className="leading-relaxed opacity-90">{currentQuestion.explanation}</p>
                )}
                {(currentQuestion.sourcePage || currentQuestion.sourceQuote) && (
                  <p className="text-[11px] opacity-80 italic">
                    {currentQuestion.sourcePage
                      ? isAr
                        ? `المصدر: ص ${currentQuestion.sourcePage}`
                        : `Source: p. ${currentQuestion.sourcePage}`
                      : ''}
                    {currentQuestion.sourceQuote ? ` — "${currentQuestion.sourceQuote}"` : ''}
                  </p>
                )}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              {!answered ? (
                <button
                  type="button"
                  disabled={
                    currentQuestion.type === 'mcq' || currentQuestion.type === 'true_false'
                      ? selectedOption === null
                      : !textAnswer.trim()
                  }
                  onClick={handleCheckAnswer}
                  className="min-h-10 px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                >
                  {isAr ? 'تحقق من الإجابة' : 'Check Answer'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleNext}
                  className="min-h-10 px-5 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-bold cursor-pointer"
                >
                  {currentIndex + 1 < questions.length
                    ? isAr
                      ? 'السؤال التالي'
                      : 'Next Question'
                    : isAr
                      ? 'عرض النتيجة'
                      : 'View Summary'}
                </button>
              )}
            </div>
          </div>
        )}

        {stage === 'summary' && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 text-center space-y-2">
              <div className="text-3xl font-extrabold text-sky-600 dark:text-sky-400 tabular-nums">
                {scorePercent}%
              </div>
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-100 tabular-nums">
                {isAr
                  ? `أجبت إجابة صحيحة على ${scoreCount} من ${questions.length} سؤال`
                  : `You got ${scoreCount} out of ${questions.length} right`}
              </p>
              {trend.previousPercent !== null && (
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold tabular-nums text-slate-600 dark:text-slate-300">
                  {trend.direction === 'up' && (
                    <TrendingUp className="w-4 h-4 text-emerald-600" />
                  )}
                  {trend.direction === 'down' && (
                    <TrendingDown className="w-4 h-4 text-rose-600" />
                  )}
                  <span>
                    {isAr
                      ? `المحاولة السابقة: ${trend.previousPercent}%`
                      : `Previous attempt: ${trend.previousPercent}%`}
                  </span>
                </div>
              )}
            </div>

            {weakTopics.length > 0 ? (
              <div className="space-y-2">
                <h3 className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  {isAr ? 'المواضيع التي تحتاج مراجعة:' : 'Weak topics to review:'}
                </h3>
                <div className="flex flex-wrap gap-1.5">
                  {weakTopics.map((topic) => (
                    <span
                      key={topic}
                      className="px-2.5 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs font-medium text-rose-700 dark:text-rose-200"
                    >
                      {topic}
                    </span>
                  ))}
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 p-3 text-xs font-semibold text-emerald-800 dark:text-emerald-200 text-center">
                {isAr
                  ? 'أداء ممتاز! لم تظهر أي مواضيع ضعيفة في هذه المحاولة.'
                  : 'Great job! No weak topics detected in this attempt.'}
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2">
              {wrongQuestions.length > 0 && onSaveFlashcards && (
                <button
                  type="button"
                  disabled={savedCardsDone}
                  onClick={() => {
                    const cards = wrongQuestions.map((q) => ({
                      front: q.question,
                      back: `${q.correctAnswer}${q.explanation && q.explanation !== q.correctAnswer ? `\n${q.explanation}` : ''}`,
                      cardType: 'qa' as const,
                      documentId: docId,
                      page: q.sourcePage ?? null,
                      subjectId,
                      topic: q.topic,
                    }));
                    void Promise.resolve(onSaveFlashcards(cards)).then(() =>
                      setSavedCardsDone(true)
                    );
                  }}
                  className="flex-1 min-h-10 px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Layers className="w-4 h-4" />
                  <span>
                    {savedCardsDone
                      ? isAr
                        ? 'تم حفظ البطاقات'
                        : 'Cards Saved'
                      : isAr
                        ? `حوّل الأخطاء إلى بطاقات (${wrongQuestions.length})`
                        : `Turn Mistakes into Cards (${wrongQuestions.length})`}
                  </span>
                </button>
              )}

              {weakTopics.length > 0 && onAddRevisionTask && (
                <button
                  type="button"
                  disabled={addedPlanDone}
                  onClick={() => {
                    void Promise.resolve(
                      onAddRevisionTask({
                        subjectId,
                        subjectName,
                        weakTopics,
                      })
                    ).then(() => setAddedPlanDone(true));
                  }}
                  className="flex-1 min-h-10 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 disabled:opacity-60 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>
                    {addedPlanDone
                      ? isAr
                        ? 'أُضيفت للخطة'
                        : 'Added to Plan'
                      : isAr
                        ? 'أضف مراجعة لهذه المواضيع في خطتي'
                        : 'Add Review to My Plan'}
                  </span>
                </button>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-1 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setStage('setup')}
                className="min-h-10 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{isAr ? 'محاولة جديدة' : 'Try Again'}</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="min-h-10 px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-bold cursor-pointer"
              >
                {isAr ? 'تم' : 'Done'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modal, document.body) : modal;
};
