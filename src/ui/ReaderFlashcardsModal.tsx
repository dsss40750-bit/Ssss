import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Check,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  FolderOpen,
  ImagePlus,
  Layers,
  Loader2,
  Pencil,
  Plus,
  ScanEye,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import type { Flashcard, FlashcardType } from '../contract/types.ts';
import {
  getTopicsForDocument,
} from '../core/flashcardFolders.ts';
import {
  generateDraftCardsFromPages,
  type DraftFlashcard,
} from '../core/smartReview.ts';
import { resolveApiUrl } from '../core/apiConfig.ts';
import { buildByokPoolHeaders } from '../core/byokProviders.ts';
import { getCloudAuthHeaders } from '../core/cloudAuth.ts';
import { unifiedAiService } from '../core/unifiedAiService.ts';

type CardStyleOption = 'mixed' | 'qa' | 'mcq' | 'true_false' | 'cloze';

const CARD_TYPE_LABELS: Record<FlashcardType, string> = {
  qa: 'سؤال وجواب',
  mcq: 'اختيار من متعدد',
  true_false: 'صح أو خطأ',
  cloze: 'إكمال فراغ',
};

const QUICK_AI_FOCUS_CHIPS = [
  'تعريفات',
  'قوانين',
  'مقارنات',
  'أسئلة اختبار',
];

export interface ReaderFlashcardsModalProps {
  open: boolean;
  onClose: () => void;
  documentId: string;
  documentName: string;
  subjectId: string | null;
  subjectName: string;
  currentPage: number;
  numPages: number;
  existingFlashcards: Flashcard[];
  loadPagesText: (start: number, end: number) => Promise<Array<{ page: number; text: string }>>;
  renderPageImages?: (
    pageNumbers: number[]
  ) => Promise<Array<{ page: number; dataBase64: string; mimeType: string }>>;
  renderPageThumbnail?: (pageNumber: number) => Promise<string>;
  onSaveFlashcards: (drafts: DraftFlashcard[]) => Promise<void>;
  onOpenSelfQuiz: (pages: Array<{ page: number; text: string }>) => void;
}

export const ReaderFlashcardsModal: React.FC<ReaderFlashcardsModalProps> = ({
  open,
  onClose,
  documentId,
  documentName,
  subjectId,
  subjectName,
  currentPage,
  numPages,
  existingFlashcards,
  loadPagesText,
  renderPageImages,
  renderPageThumbnail,
  onSaveFlashcards,
  onOpenSelfQuiz,
}) => {
  const [mode, setMode] = useState<'ai' | 'manual'>('ai');

  // Shared topic / folder name
  const [topic, setTopic] = useState('');

  // AI mode state
  const [rangeStart, setRangeStart] = useState(1);
  const [rangeEnd, setRangeEnd] = useState(1);
  const [aiInstructions, setAiInstructions] = useState('');
  const [cardCount, setCardCount] = useState(6);
  const [cardStyle, setCardStyle] = useState<CardStyleOption>('mixed');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [usedLocalFallback, setUsedLocalFallback] = useState(false);
  const [draftCards, setDraftCards] = useState<DraftFlashcard[]>([]);
  const [savingDrafts, setSavingDrafts] = useState(false);
  const [lastPagesCache, setLastPagesCache] = useState<Array<{ page: number; text: string }>>([]);

  // Manual mode state
  const [manualType, setManualType] = useState<FlashcardType>('qa');
  const [manualFront, setManualFront] = useState('');
  const [manualBack, setManualBack] = useState('');
  const [manualOptionsText, setManualOptionsText] = useState('');
  const [manualCorrectIdx, setManualCorrectIdx] = useState(0);
  const [manualPage, setManualPage] = useState(1);
  const [manualSavedCount, setManualSavedCount] = useState(0);
  const [savingManual, setSavingManual] = useState(false);
  const [quizBusy, setQuizBusy] = useState(false);
  const [aiErrorCode, setAiErrorCode] = useState<string | null>(null);
  const [aiStatusNote, setAiStatusNote] = useState<string | null>(null);
  const [uploadedImages, setUploadedImages] = useState<
    Array<{ id: string; name: string; dataBase64: string; mimeType: string }>
  >([]);
  const [forceVisualCapture, setForceVisualCapture] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerWindowStart, setPickerWindowStart] = useState(1);
  const [selectedVisualPages, setSelectedVisualPages] = useState<number[]>([]);
  const [thumbCache, setThumbCache] = useState<Record<number, string>>({});
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const feedbackRef = useRef<HTMLDivElement | null>(null);
  const draftsRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const existingTopics = useMemo(
    () => getTopicsForDocument(existingFlashcards, documentId),
    [existingFlashcards, documentId]
  );

  useEffect(() => {
    if (open) {
      const safePage = Math.max(1, currentPage || 1);
      setRangeStart(safePage);
      setRangeEnd(Math.min(Math.max(1, numPages || safePage), safePage + 2));
      setManualPage(safePage);
      setAiError(null);
      setAiErrorCode(null);
      setAiStatusNote(null);
      setUploadedImages([]);
      setSelectedVisualPages([]);
      setPickerOpen(false);
      setPickerWindowStart(Math.max(1, safePage - (safePage - 1) % 6));
      setForceVisualCapture(false);
      setUsedLocalFallback(false);
      setManualSavedCount(0);
    }
  }, [open, documentId]);

  // Lazily load real PDF page thumbnails for the visible window when picker is open
  useEffect(() => {
    if (!open || !pickerOpen || !renderPageThumbnail || numPages <= 0) return;
    let cancelled = false;
    const end = Math.min(numPages, pickerWindowStart + 5);
    (async () => {
      for (let p = pickerWindowStart; p <= end; p++) {
        if (cancelled) return;
        if (thumbCache[p] !== undefined) continue;
        const url = await renderPageThumbnail(p).catch(() => '');
        if (cancelled) return;
        setThumbCache((prev) => (prev[p] !== undefined ? prev : { ...prev, [p]: url }));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, pickerOpen, pickerWindowStart, numPages, renderPageThumbnail, thumbCache]);

  // Clear thumbnail cache when switching documents
  useEffect(() => {
    setThumbCache({});
  }, [documentId]);

  useEffect(() => {
    if (aiError && feedbackRef.current) {
      feedbackRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [aiError]);

  useEffect(() => {
    if (draftCards.length > 0 && draftsRef.current) {
      draftsRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [draftCards.length]);

  if (!open) return null;

  const compactFolderLabel = [subjectName || 'عام', topic.trim() || 'عام'].join(' › ');

  const selectedCount = draftCards.filter((c) => c.selected).length;

  async function handleAttachImages(files: FileList | null) {
    if (!files || files.length === 0) return;
    const maxRemaining = Math.max(0, 4 - uploadedImages.length);
    const chosen = Array.from(files).slice(0, maxRemaining);
    const added: Array<{ id: string; name: string; dataBase64: string; mimeType: string }> = [];
    for (const file of chosen) {
      if (!file.type.startsWith('image/')) continue;
      if (file.size > 8 * 1024 * 1024) continue;
      const dataUrl = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
        reader.onerror = () => resolve('');
        reader.readAsDataURL(file);
      });
      const base64 = dataUrl.replace(/^data:[^;]+;base64,/, '');
      if (!base64) continue;
      added.push({
        id: `img_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: file.name,
        dataBase64: base64,
        mimeType: file.type || 'image/jpeg',
      });
    }
    if (added.length > 0) {
      setUploadedImages((prev) => [...prev, ...added].slice(0, 4));
      setAiError(null);
    }
  }

  function toggleVisualPage(pNum: number) {
    setAiError(null);
    setSelectedVisualPages((prev) => {
      if (prev.includes(pNum)) return prev.filter((x) => x !== pNum);
      if (prev.length >= 4) return prev;
      return [...prev, pNum].sort((a, b) => a - b);
    });
  }

  async function handleGenerateWithAi() {
    if (aiBusy) return;
    setAiBusy(true);
    setAiError(null);
    setAiErrorCode(null);
    setAiStatusNote(null);
    setUsedLocalFallback(false);
    try {
      const safeStart = Math.max(1, rangeStart);
      const safeEnd = Math.max(safeStart, Math.min(numPages || safeStart, rangeEnd));

      const hasPickedVisualPages = selectedVisualPages.length > 0;
      const pagesToReadText = hasPickedVisualPages ? selectedVisualPages : null;

      let pages: Array<{ page: number; text: string }> = [];
      if (pagesToReadText) {
        const collected: Array<{ page: number; text: string }> = [];
        for (const pNum of pagesToReadText) {
          const single = await loadPagesText(pNum, pNum).catch(() => []);
          collected.push(...single);
        }
        pages = collected;
      } else {
        pages = await Promise.race([
          loadPagesText(safeStart, safeEnd),
          new Promise<Array<{ page: number; text: string }>>((_, reject) =>
            setTimeout(() => reject(new Error('PAGE_EXTRACT_TIMEOUT')), 15_000)
          ),
        ]).catch(() => [] as Array<{ page: number; text: string }>);
      }

      setLastPagesCache(pages);
      const nonEmptyPages = pages.filter((p) => p.text && p.text.trim().length > 0);
      const totalChars = nonEmptyPages.reduce((sum, p) => sum + p.text.trim().length, 0);

      // Build visual images automatically for:
      // 1) Uploaded photos
      // 2) Explicitly selected PDF page thumbnails (no screenshot needed!)
      // 3) Force visual capture mode (diagrams/circuits/equations/watermarked scans)
      // 4) Automatically when extracted text is sparse (< 120 chars, covers headers/watermarks on scanned exams!)
      let imagesPayload: Array<{ page?: number; dataBase64: string; mimeType: string }> =
        uploadedImages.map((img) => ({
          page: selectedVisualPages[0] ?? safeStart,
          dataBase64: img.dataBase64,
          mimeType: img.mimeType,
        }));

      const shouldAutoCapture =
        hasPickedVisualPages || forceVisualCapture || totalChars < 120;

      if (shouldAutoCapture && renderPageImages && imagesPayload.length < 4) {
        setAiStatusNote(
          hasPickedVisualPages
            ? `تصوير (${selectedVisualPages.join('، ')})…`
            : 'تصوير الصفحات…'
        );
        const targetPageNums: number[] = [];
        if (hasPickedVisualPages) {
          for (const p of selectedVisualPages) {
            if (targetPageNums.length >= 4 - imagesPayload.length) break;
            targetPageNums.push(p);
          }
        } else {
          for (let p = safeStart; p <= safeEnd && targetPageNums.length < 4 - imagesPayload.length; p++) {
            targetPageNums.push(p);
          }
        }
        const rendered = await Promise.race([
          renderPageImages(targetPageNums),
          new Promise<Array<{ page: number; dataBase64: string; mimeType: string }>>((resolve) =>
            setTimeout(() => resolve([]), 25_000)
          ),
        ]).catch(() => []);
        imagesPayload = [...imagesPayload, ...rendered].slice(0, 4);
      }

      const sanitizedImages = imagesPayload
        .map((img) => {
          const stripped = (img.dataBase64 || '').replace(/^data:[^;]+;base64,/, '').trim();
          if (stripped.length <= 40) return null;
          return {
            page: img.page ?? safeStart,
            dataBase64: stripped,
            mimeType: img.mimeType || 'image/jpeg',
          };
        })
        .filter((item): item is { page: number; dataBase64: string; mimeType: string } => item !== null)
        .slice(0, 4);

      if (nonEmptyPages.length === 0 && sanitizedImages.length === 0) {
        setAiErrorCode('empty_text');
        setAiError(
          'تعذر تصوير هذه الصفحة أو قراءة نصها. افتح «تحديد صفحات من الملف» واختر صفحة أخرى، أو أضف البطاقات يدوياً.'
        );
        return;
      }

      if (sanitizedImages.length > 0) {
        setAiStatusNote(`جارٍ تحليل ${sanitizedImages.length} صفحة/صورة بالذكاء الاصطناعي واستخراج البطاقات…`);
      }

      const sourceText = nonEmptyPages
        .map((p) => `[صفحة ${p.page}]\n${p.text}`)
        .join('\n\n');

      const requestPayload = {
        sourceText,
        pages: nonEmptyPages,
        images: sanitizedImages,
        topic: topic.trim() || undefined,
        instructions: aiInstructions.trim() || undefined,
        count: cardCount,
        cardStyle,
        subjectName: subjectName || undefined,
        documentName,
        language: 'ar' as const,
      };

      let res = await unifiedAiService.generateFlashcardsFromText(requestPayload);

      // Guard against a stale cached unifiedAiService.ts in the browser dropping `images`
      if (
        !res.ok &&
        res.status === 400 &&
        sanitizedImages.length > 0 &&
        typeof res.message === 'string' &&
        res.message.includes('لا يوجد نص')
      ) {
        const directRes = await fetch(resolveApiUrl('/api/ai/flashcards-from-text'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...getCloudAuthHeaders(),
            ...buildByokPoolHeaders(),
          },
          body: JSON.stringify(requestPayload),
        });
        const directBody = (await directRes.json().catch(() => null)) as {
          cards?: Array<{
            front: string;
            back: string;
            cardType?: Flashcard['cardType'];
            options?: string[];
            correctOptionIndex?: number;
            topic?: string;
            page?: number | null;
          }>;
          error?: unknown;
          details?: { imagesCount?: number; pagesCount?: number };
        } | null;
        if (directRes.ok) {
          res = { ok: true, data: { cards: directBody?.cards ?? [] } };
        } else {
          const rawErr =
            typeof directBody?.error === 'string' && directBody.error.trim()
              ? directBody.error.trim()
              : directBody?.error &&
                  typeof directBody.error === 'object' &&
                  typeof (directBody.error as Record<string, unknown>).message === 'string'
                ? String((directBody.error as Record<string, unknown>).message).trim()
                : res.message;
          const diagSuffix =
            directRes.status === 400 && rawErr.includes('لا يوجد نص')
              ? ` (أُرسلت ${sanitizedImages.length} صورة و${nonEmptyPages.length} نص، ووصل للخادم ${directBody?.details?.imagesCount ?? 0} صورة و${directBody?.details?.pagesCount ?? 0} نص)`
              : '';
          res = {
            ok: false,
            status: directRes.status,
            errorCode: directRes.status === 429 ? 'quota' : directRes.status === 403 ? 'invalid_key' : res.errorCode,
            message: `${rawErr}${diagSuffix}`,
          };
        }
      }

      if (!res.ok) {
        const safeMsg =
          typeof res.message === 'string' && res.message.trim()
            ? res.message.trim()
            : 'تعذر الاتصال بالذكاء الاصطناعي لتوليد البطاقات.';
        setAiErrorCode(res.errorCode ?? null);
        setAiError(safeMsg);
        return;
      }

      const cards = res.data.cards ?? [];
      if (cards.length === 0) {
        setAiErrorCode('empty_cards');
        setAiError('لم يُرجع الذكاء الاصطناعي بطاقات لهذا النطاق. جرّب توضيح الموضوع أو توسيع نطاق الصفحات.');
        return;
      }

      const forcedTopic = topic.trim().slice(0, 80);
      const built: DraftFlashcard[] = cards.map((c, idx) => ({
        tempId: `ai_card_${Date.now()}_${idx}`,
        front: c.front,
        back: c.back,
        cardType: c.cardType ?? 'qa',
        options: c.options,
        correctOptionIndex: c.correctOptionIndex,
        documentId,
        page: c.page ?? rangeStart,
        subjectId,
        topic: forcedTopic || (c.topic ? c.topic.trim().slice(0, 80) : null),
        selected: true,
      }));
      setDraftCards(built);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'PAGE_EXTRACT_TIMEOUT') {
        setAiErrorCode('timeout');
        setAiError('استغرقت قراءة صفحات الملف وقتاً أطول من اللازم. قلّل نطاق الصفحات (مثلاً صفحة واحدة) أو أضف صورة للصفحة.');
      } else {
        setAiErrorCode('unexpected');
        setAiError('حدث خطأ أثناء تحليل الملف أو توليد البطاقات. يمكنك استخدام الاستخراج المحلي أو الإضافة اليدوية.');
      }
    } finally {
      setAiStatusNote(null);
      setAiBusy(false);
    }
  }

  async function handleLocalFallback() {
    setAiBusy(true);
    setAiError(null);
    setAiErrorCode(null);
    try {
      const pages = lastPagesCache.length > 0 ? lastPagesCache : await loadPagesText(rangeStart, rangeEnd);
      const localDrafts = generateDraftCardsFromPages({
        pages,
        docId: documentId,
        docName: documentName,
        subjectId,
        maxCards: cardCount,
      }).map((d) => ({
        ...d,
        topic: topic.trim().slice(0, 80) || d.topic || null,
      }));
      if (localDrafts.length === 0) {
        setAiErrorCode('empty_local');
        setAiError('لم يعثر الاستخراج المحلي على تعريفات واضحة في هذا النطاق. يمكنك الإضافة يدوياً بسهولة.');
        return;
      }
      setUsedLocalFallback(true);
      setDraftCards(localDrafts);
    } catch {
      setAiErrorCode('unexpected');
      setAiError('تعذر تنفيذ الاستخراج المحلي على هذه الصفحات. يمكنك الإضافة يدوياً.');
    } finally {
      setAiBusy(false);
    }
  }

  async function handleSaveSelectedDrafts() {
    const chosen = draftCards
      .filter((c) => c.selected && c.front.trim() && c.back.trim())
      .map((c) => ({
        ...c,
        topic: topic.trim().slice(0, 80) || c.topic || null,
        subjectId: subjectId ?? c.subjectId ?? null,
        documentId,
      }));
    if (chosen.length === 0) return;
    setSavingDrafts(true);
    try {
      await onSaveFlashcards(chosen);
      setDraftCards([]);
      onClose();
    } finally {
      setSavingDrafts(false);
    }
  }

  async function handleSaveManualCard(closeAfter: boolean) {
    const cleanFront = manualFront.trim();
    if (!cleanFront) return;

    let options: string[] | undefined;
    let correctOptionIndex: number | undefined;
    let cleanBack = manualBack.trim();

    if (manualType === 'mcq') {
      options = manualOptionsText
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .slice(0, 6);
      if (options.length < 2) return;
      correctOptionIndex = Math.max(0, Math.min(options.length - 1, manualCorrectIdx));
      cleanBack = options[correctOptionIndex];
    } else if (manualType === 'true_false') {
      cleanBack = cleanBack === 'خطأ' ? 'خطأ' : 'صح';
    }

    if (!cleanBack) return;

    setSavingManual(true);
    try {
      const draft: DraftFlashcard = {
        tempId: `manual_${Date.now()}`,
        front: cleanFront.slice(0, 1000),
        back: cleanBack.slice(0, 1000),
        cardType: manualType,
        options,
        correctOptionIndex,
        documentId,
        page: Math.max(1, Math.min(Math.max(1, numPages || manualPage), manualPage || currentPage)),
        subjectId,
        topic: topic.trim().slice(0, 80) || null,
        selected: true,
      };
      await onSaveFlashcards([draft]);
      setManualFront('');
      setManualBack('');
      setManualOptionsText('');
      setManualCorrectIdx(0);
      setManualSavedCount((n) => n + 1);
      if (closeAfter) {
        onClose();
      }
    } finally {
      setSavingManual(false);
    }
  }

  async function handleOpenQuizShortcut() {
    setQuizBusy(true);
    try {
      const pages = await loadPagesText(rangeStart, rangeEnd);
      onClose();
      onOpenSelfQuiz(pages);
    } finally {
      setQuizBusy(false);
    }
  }

  const modal = (
    <div
      dir="rtl"
      data-floating-card="true"
      className="fixed inset-0 z-[95] bg-slate-950/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="إنشاء بطاقات مراجعة"
        className="w-full sm:max-w-lg max-h-[88dvh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 shadow-2xl overflow-hidden pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:pb-0"
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-8 h-8 rounded-xl bg-sky-100 dark:bg-sky-950/70 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
              <Layers className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                بطاقات مراجعة
              </h2>
            </div>
          </div>
          <button
            type="button"
            aria-label="إغلاق"
            onClick={onClose}
            className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="px-4 pt-3 pb-2 shrink-0 space-y-2.5">
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80">
            <button
              type="button"
              onClick={() => setMode('ai')}
              className={`min-h-10 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                mode === 'ai'
                  ? 'bg-white dark:bg-slate-900 text-sky-700 dark:text-sky-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>بالذكاء الاصطناعي</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('manual')}
              className={`min-h-10 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                mode === 'manual'
                  ? 'bg-white dark:bg-slate-900 text-sky-700 dark:text-sky-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>إنشاء يدوي</span>
            </button>
          </div>

          {/* Compact Folder Path */}
          <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 px-0.5">
            <FolderOpen className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
            <span className="truncate font-medium">{compactFolderLabel}</span>
          </div>
        </div>

        {/* Scrollable Content */}
        <div ref={scrollContainerRef} className="flex-1 overflow-y-auto px-4 pb-5 space-y-3">
          {/* Shared Topic / Lesson Folder Field */}
          <div className="space-y-1">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              الموضوع
            </label>
            <input
              type="text"
              maxLength={80}
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="اسم الموضوع..."
              className="w-full min-h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
            />
            {existingTopics.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {existingTopics.map((tName) => (
                  <button
                    key={tName}
                    type="button"
                    onClick={() => setTopic(tName)}
                    className={`px-2 py-1 rounded-lg text-[10.5px] font-medium border transition-colors cursor-pointer ${
                      topic.trim() === tName
                        ? 'bg-sky-600 text-white border-sky-600'
                        : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {tName}
                  </button>
                ))}
              </div>
            )}
          </div>

          {mode === 'ai' ? (
            <>
              {/* Custom Instructions Prompt */}
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  توجيه الذكاء
                </label>
                <textarea
                  rows={2}
                  maxLength={500}
                  value={aiInstructions}
                  onChange={(e) => setAiInstructions(e.target.value)}
                  placeholder="تركيز الأسئلة..."
                  className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                />
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_AI_FOCUS_CHIPS.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() =>
                        setAiInstructions((prev) =>
                          prev.includes(chip) ? prev : prev.trim() ? `${prev.trim()}، ${chip}` : chip
                        )
                      }
                      className="px-2 py-1 rounded-lg text-[10.5px] bg-slate-100 dark:bg-slate-800 hover:bg-sky-100 dark:hover:bg-sky-900/50 text-slate-700 dark:text-slate-300 cursor-pointer"
                    >
                      + {chip}
                    </button>
                  ))}
                </div>
              </div>

              {/* Range + Count + Style Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <label className="space-y-1">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 block">من صفحة</span>
                  <input
                    type="number"
                    min={1}
                    max={numPages || 1}
                    value={rangeStart}
                    onChange={(e) => {
                      const val = Math.max(1, Math.min(numPages || 1, Number(e.target.value) || 1));
                      setRangeStart(val);
                      if (val > rangeEnd) setRangeEnd(val);
                    }}
                    className="w-full min-h-9 px-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-center tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 block">إلى صفحة</span>
                  <input
                    type="number"
                    min={rangeStart}
                    max={numPages || 1}
                    value={rangeEnd}
                    onChange={(e) =>
                      setRangeEnd(Math.max(rangeStart, Math.min(numPages || 1, Number(e.target.value) || rangeStart)))
                    }
                    className="w-full min-h-9 px-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-center tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 block">العدد</span>
                  <select
                    value={cardCount}
                    onChange={(e) => setCardCount(Number(e.target.value) || 6)}
                    className="w-full min-h-9 px-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                  >
                    {[3, 5, 6, 8, 10, 12, 15].map((n) => (
                      <option key={n} value={n}>
                        {n} بطاقات
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 block">النمط</span>
                  <select
                    value={cardStyle}
                    onChange={(e) => setCardStyle(e.target.value as CardStyleOption)}
                    className="w-full min-h-9 px-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                  >
                    <option value="mixed">متنوع (ذكي)</option>
                    <option value="qa">سؤال وجواب</option>
                    <option value="mcq">اختيار من متعدد</option>
                    <option value="true_false">صح / خطأ</option>
                    <option value="cloze">إكمال فراغ</option>
                  </select>
                </label>
              </div>

              {/* Visual PDF Page Picker + Auto-Capture + External Image Upload */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-950/50 p-2.5 space-y-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    void handleAttachImages(e.target.files);
                    e.target.value = '';
                  }}
                />
                <div className="flex flex-wrap items-center gap-1.5">
                  {renderPageThumbnail && numPages > 0 && (
                    <button
                      type="button"
                      onClick={() => setPickerOpen((v) => !v)}
                      className={`min-h-8 px-2.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                        pickerOpen || selectedVisualPages.length > 0
                          ? 'bg-sky-600 text-white border-sky-600'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-sky-700 dark:text-sky-300'
                      }`}
                    >
                      <ScanEye className="w-3.5 h-3.5" />
                      <span>
                        {selectedVisualPages.length > 0
                          ? `صفحات محددة (${selectedVisualPages.length}/4)`
                          : 'صفحات كصور'}
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setForceVisualCapture((v) => !v)}
                    className={`min-h-8 px-2.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                      forceVisualCapture
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <Check className={`w-3 h-3 ${forceVisualCapture ? 'opacity-100' : 'opacity-40'}`} />
                    <span>تحليل بصري</span>
                  </button>

                  <button
                    type="button"
                    disabled={uploadedImages.length >= 4}
                    onClick={() => fileInputRef.current?.click()}
                    className="min-h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0 disabled:opacity-50"
                  >
                    <ImagePlus className="w-3.5 h-3.5" />
                    <span>صورة ({uploadedImages.length}/4)</span>
                  </button>
                </div>

                {/* Live Thumbnail Page Picker Grid */}
                {pickerOpen && numPages > 0 && (
                  <div className="space-y-2 pt-1 border-t border-slate-200/80 dark:border-slate-800">
                    <div className="flex items-center justify-between text-[10.5px] text-slate-600 dark:text-slate-400">
                      <span>حتى 4 صفحات</span>
                      <div className="flex items-center gap-1 shrink-0">
                        {selectedVisualPages.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setSelectedVisualPages([])}
                            className="px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold cursor-pointer"
                          >
                            مسح
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={pickerWindowStart <= 1}
                          onClick={() => setPickerWindowStart((s) => Math.max(1, s - 6))}
                          className="w-6 h-6 rounded border border-slate-200 dark:border-slate-700 inline-flex items-center justify-center disabled:opacity-35 cursor-pointer"
                          aria-label="الصفحات السابقة"
                        >
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={pickerWindowStart + 6 > numPages}
                          onClick={() => setPickerWindowStart((s) => Math.min(numPages, s + 6))}
                          className="w-6 h-6 rounded border border-slate-200 dark:border-slate-700 inline-flex items-center justify-center disabled:opacity-35 cursor-pointer"
                          aria-label="الصفحات التالية"
                        >
                          <ChevronLeft className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      {Array.from(
                        { length: Math.min(6, Math.max(0, numPages - pickerWindowStart + 1)) },
                        (_, idx) => pickerWindowStart + idx
                      ).map((pNum) => {
                        const isPicked = selectedVisualPages.includes(pNum);
                        const thumb = thumbCache[pNum];
                        return (
                          <button
                            key={pNum}
                            type="button"
                            onClick={() => toggleVisualPage(pNum)}
                            className={`relative rounded-xl border-2 overflow-hidden bg-white dark:bg-slate-900 transition-all cursor-pointer ${
                              isPicked
                                ? 'border-sky-600 ring-2 ring-sky-500/30'
                                : 'border-slate-200 dark:border-slate-700 hover:border-sky-400'
                            }`}
                          >
                            <div className="aspect-[3/4] w-full flex items-center justify-center bg-slate-100 dark:bg-slate-800 overflow-hidden">
                              {thumb === undefined ? (
                                <Loader2 className="w-4 h-4 animate-spin text-slate-400" />
                              ) : thumb ? (
                                <img
                                  src={thumb}
                                  alt={`صفحة ${pNum}`}
                                  className="w-full h-full object-contain bg-white"
                                />
                              ) : (
                                <span className="text-[11px] font-bold text-slate-400">ص {pNum}</span>
                              )}
                            </div>
                            <div className="px-1.5 py-1 flex items-center justify-between text-[10px] font-bold bg-white/95 dark:bg-slate-900/95 border-t border-slate-100 dark:border-slate-800">
                              <span className="tabular-nums text-slate-700 dark:text-slate-200">ص {pNum}</span>
                              {isPicked && (
                                <span className="w-4 h-4 rounded-full bg-sky-600 text-white inline-flex items-center justify-center">
                                  <Check className="w-2.5 h-2.5" />
                                </span>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {selectedVisualPages.length > 0 && !pickerOpen && (
                  <div className="flex flex-wrap gap-1">
                    {selectedVisualPages.map((pNum) => (
                      <span
                        key={pNum}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-100 dark:bg-sky-950/60 text-sky-800 dark:text-sky-200 text-[10.5px] font-bold tabular-nums"
                      >
                        <span>صفحة {pNum}</span>
                        <button
                          type="button"
                          onClick={() => toggleVisualPage(pNum)}
                          className="text-sky-600 hover:text-rose-600 cursor-pointer"
                          aria-label={`إزالة صفحة ${pNum}`}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                {uploadedImages.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {uploadedImages.map((img) => (
                      <span
                        key={img.id}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800 text-[10.5px] text-sky-900 dark:text-sky-200 max-w-full"
                      >
                        <span className="truncate max-w-[140px]">{img.name}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setUploadedImages((prev) => prev.filter((x) => x.id !== img.id))
                          }
                          className="text-sky-600 hover:text-rose-600 cursor-pointer"
                          aria-label="حذف الصورة"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {aiStatusNote && (
                <div className="rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/35 px-3 py-2 text-[11px] font-medium text-sky-800 dark:text-sky-200 flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  <span>{aiStatusNote}</span>
                </div>
              )}

              {/* Error / Offline Fallback — positioned directly above the generate button so it is ALWAYS visible on mobile */}
              {aiError && (
                <div
                  ref={feedbackRef}
                  role="alert"
                  className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/35 p-3 space-y-2 text-xs text-amber-900 dark:text-amber-200"
                >
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <p className="leading-relaxed">
                      {aiError}
                      {(aiErrorCode === 'quota' || aiErrorCode === 'billing') &&
                        ' يمكنك المتابعة فوراً بالاستخراج المحلي أو الإضافة اليدوية أو إضافة مفتاحك الخاص من «المفاتيح والباقة».'}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={aiBusy}
                      onClick={() => void handleLocalFallback()}
                      className="min-h-9 px-3 rounded-lg bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-200 text-[11px] font-bold cursor-pointer"
                    >
                      استخراج محلي
                    </button>
                    <button
                      type="button"
                      onClick={() => setMode('manual')}
                      className="min-h-9 px-3 rounded-lg bg-sky-600 text-white text-[11px] font-bold cursor-pointer"
                    >
                      يدوي
                    </button>
                  </div>
                </div>
              )}

              {/* Generate Action Row */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={aiBusy}
                  onClick={() => void handleGenerateWithAi()}
                  className="flex-1 min-h-11 px-4 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  {aiBusy ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Sparkles className="w-4 h-4" />
                  )}
                  <span>{aiBusy ? 'جارٍ الإنشاء…' : 'إنشاء البطاقات'}</span>
                </button>
                <button
                  type="button"
                  disabled={quizBusy}
                  title="اختبر نفسي من هذا النطاق"
                  onClick={() => void handleOpenQuizShortcut()}
                  className="min-h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <ClipboardCheck className="w-4 h-4 text-sky-600" />
                  <span className="hidden sm:inline">اختبار</span>
                </button>
              </div>

              {/* Draft Review List */}
              {draftCards.length > 0 && (
                <div ref={draftsRef} className="space-y-2 pt-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-slate-800 dark:text-slate-100">
                      المعاينة قبل الحفظ ({selectedCount}/{draftCards.length})
                      {usedLocalFallback ? ' · استخراج محلي' : ' · بالذكاء الاصطناعي'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const allSelected = draftCards.every((c) => c.selected);
                        setDraftCards((prev) => prev.map((c) => ({ ...c, selected: !allSelected })));
                      }}
                      className="text-[11px] font-semibold text-sky-600 dark:text-sky-400 cursor-pointer"
                    >
                      {draftCards.every((c) => c.selected) ? 'إلغاء تحديد الكل' : 'تحديد الكل'}
                    </button>
                  </div>

                  <div className="space-y-2 max-h-64 overflow-y-auto pl-0.5">
                    {draftCards.map((d, idx) => (
                      <div
                        key={d.tempId}
                        className={`rounded-xl border p-2.5 space-y-1.5 transition-colors ${
                          d.selected
                            ? 'border-sky-300 dark:border-sky-700 bg-sky-50/40 dark:bg-sky-950/25'
                            : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 opacity-70'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setDraftCards((prev) =>
                                prev.map((x, i) => (i === idx ? { ...x, selected: !x.selected } : x))
                              )
                            }
                            className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                          >
                            {d.selected ? (
                              <CheckSquare className="w-4 h-4 text-sky-600" />
                            ) : (
                              <Square className="w-4 h-4 text-slate-400" />
                            )}
                            <span>{CARD_TYPE_LABELS[d.cardType]}</span>
                          </button>
                          {d.page && (
                            <span className="text-[10px] font-medium text-sky-700 dark:text-sky-400 tabular-nums">
                              ص {d.page}
                            </span>
                          )}
                        </div>
                        <textarea
                          rows={2}
                          value={d.front}
                          onChange={(e) =>
                            setDraftCards((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, front: e.target.value } : x))
                            )
                          }
                          className="w-full p-2 rounded-lg border border-slate-200/80 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-900 dark:text-slate-100"
                        />
                        <textarea
                          rows={2}
                          value={d.back}
                          onChange={(e) =>
                            setDraftCards((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, back: e.target.value } : x))
                            )
                          }
                          className="w-full p-2 rounded-lg border border-slate-200/80 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11.5px] text-slate-700 dark:text-slate-300"
                        />
                        {d.cardType === 'mcq' && Array.isArray(d.options) && d.options.length > 0 && (
                          <div className="flex flex-wrap gap-1 pt-0.5 text-[10.5px]">
                            {d.options.map((opt, optIdx) => (
                              <span
                                key={optIdx}
                                className={`px-2 py-0.5 rounded-md border ${
                                  optIdx === d.correctOptionIndex
                                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800 font-bold'
                                    : 'border-slate-200 dark:border-slate-700 text-slate-500'
                                }`}
                              >
                                {opt}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : (
            /* Manual Mode Form */
            <div className="space-y-3">
              {manualSavedCount > 0 && (
                <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200">
                  <Check className="w-4 h-4 shrink-0" />
                  <span>تم الحفظ ({manualSavedCount})</span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 text-xs">
                <label className="space-y-1">
                  <span className="font-semibold text-slate-600 dark:text-slate-300 block">النوع</span>
                  <select
                    value={manualType}
                    onChange={(e) => setManualType(e.target.value as FlashcardType)}
                    className="w-full min-h-10 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                  >
                    <option value="qa">سؤال وجواب</option>
                    <option value="mcq">اختيار من متعدد</option>
                    <option value="true_false">صح أو خطأ</option>
                    <option value="cloze">إكمال فراغ</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-slate-600 dark:text-slate-300 block">الصفحة</span>
                  <input
                    type="number"
                    min={1}
                    max={numPages || 9999}
                    value={manualPage}
                    onChange={(e) => setManualPage(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full min-h-10 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs tabular-nums"
                  />
                </label>
              </div>

              <label className="space-y-1 block text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-200 block">
                  {manualType === 'cloze' ? 'الجملة (______)' : 'السؤال'}
                </span>
                <textarea
                  rows={2}
                  maxLength={1000}
                  value={manualFront}
                  onChange={(e) => setManualFront(e.target.value)}
                  placeholder={manualType === 'cloze' ? 'النص مع ______' : 'السؤال...'}
                  className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                />
              </label>

              {manualType === 'mcq' ? (
                <div className="space-y-2">
                  <label className="space-y-1 block text-xs">
                    <span className="font-semibold text-slate-700 dark:text-slate-200 block">
                      الخيارات
                    </span>
                    <textarea
                      rows={4}
                      value={manualOptionsText}
                      onChange={(e) => setManualOptionsText(e.target.value)}
                      placeholder={'سطر لكل خيار...'}
                      className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                    />
                  </label>
                  <label className="space-y-1 block text-xs">
                    <span className="font-semibold text-slate-700 dark:text-slate-200 block">
                      رقم الإجابة الصحيحة
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={6}
                      value={manualCorrectIdx + 1}
                      onChange={(e) => setManualCorrectIdx(Math.max(0, (Number(e.target.value) || 1) - 1))}
                      className="w-24 min-h-9 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs tabular-nums"
                    />
                  </label>
                </div>
              ) : manualType === 'true_false' ? (
                <div className="flex gap-2">
                  {['صح', 'خطأ'].map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setManualBack(val)}
                      className={`flex-1 min-h-10 rounded-xl border text-xs font-bold cursor-pointer ${
                        (manualBack || 'صح') === val
                          ? 'bg-sky-600 text-white border-sky-600'
                          : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950'
                      }`}
                    >
                      {val}
                    </button>
                  ))}
                </div>
              ) : (
                <label className="space-y-1 block text-xs">
                  <span className="font-semibold text-slate-700 dark:text-slate-200 block">
                    الإجابة
                  </span>
                  <textarea
                    rows={2}
                    maxLength={1000}
                    value={manualBack}
                    onChange={(e) => setManualBack(e.target.value)}
                    placeholder="الإجابة..."
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                  />
                </label>
              )}
            </div>
          )}
        </div>

        {/* Sticky Footer Actions */}
        {mode === 'ai' && draftCards.length > 0 && (
          <div className="px-4 py-3 border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 shrink-0">
            <button
              type="button"
              disabled={selectedCount === 0 || savingDrafts}
              onClick={() => void handleSaveSelectedDrafts()}
              className="w-full min-h-11 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              {savingDrafts ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
              <span>حفظ البطاقات المحددة ({selectedCount}) في المجلد</span>
            </button>
          </div>
        )}

        {mode === 'manual' && (
          <div className="px-4 py-3 border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={savingManual || !manualFront.trim() || (manualType !== 'true_false' && manualType !== 'mcq' && !manualBack.trim())}
              onClick={() => void handleSaveManualCard(false)}
              className="flex-1 min-h-11 rounded-xl border border-sky-300 dark:border-sky-700 bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>حفظ وإضافة أخرى</span>
            </button>
            <button
              type="button"
              disabled={savingManual || !manualFront.trim() || (manualType !== 'true_false' && manualType !== 'mcq' && !manualBack.trim())}
              onClick={() => void handleSaveManualCard(true)}
              className="flex-1 min-h-11 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>حفظ وإغلاق</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modal, document.body) : modal;
};
