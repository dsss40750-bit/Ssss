import React, { useMemo, useState, useEffect } from 'react';
import {
  X,
  Languages,
  ArrowLeftRight,
  Copy,
  Check,
  Volume2,
  Square,
  Pin,
  Sparkles,
  WifiOff,
  Loader2,
  RefreshCw,
  BookOpen,
  History,
  Maximize2,
  Minimize2,
  ChevronRight,
  ChevronLeft,
  Layers,
  Minus,
  Plus,
  Trash2,
  Columns2,
  AlignRight,
  Search,
  CheckSquare,
  Square as SquareIcon,
  Crop,
  Download,
  HardDrive,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import {
  extractMatchedGlossaryTerms,
  searchScientificGlossary,
  GLOSSARY_DOMAIN_LABELS,
  type GlossaryDomain,
} from '../core/scientificGlossary.ts';
import {
  NEURAL_PACKS,
  selectBestInstalledPack,
  splitParagraphIntoSentences,
  unwrapSoftPdfLineBreaks,
  type NeuralDownloadProgress,
  type NeuralPackId,
} from '../core/neuralTranslator.ts';

export interface TranslateHistoryItem {
  id: string;
  ts: number;
  page: number;
  targetLang: 'ar' | 'en';
  source: string;
  translated: string;
  provider: string;
}

export interface PdfTranslateStudioProps {
  open: boolean;
  onClose: () => void;
  currentPage: number;
  numPages: number;
  onJumpToPage: (page: number) => void;
  loadPageText: (page: number) => Promise<string>;
  // Translation state & handlers kept in PdfReader for security/privacy invariants
  sourceText: string;
  onSourceTextChange: (text: string) => void;
  targetLang: 'ar' | 'en';
  onTargetLangChange: (lang: 'ar' | 'en') => void;
  engine: 'ai' | 'offline';
  onEngineChange: (engine: 'ai' | 'offline') => void;
  translatedText: string;
  translateProvider: string;
  translateError: string | null;
  translating: boolean;
  offlineMatchRatio: number | null;
  externalTranslateConfirmOpen: boolean;
  onSetExternalTranslateConfirmOpen: (open: boolean) => void;
  onRunTranslation: (text: string, targetLang: 'ar' | 'en', engine?: 'ai' | 'offline') => void;
  onRunExternalTranslation: (text: string, targetLang: 'ar' | 'en') => void;
  onPinTranslation: (content: string, label: string) => void;
  onOpenAskAi: () => void;
  onSaveFlashcard?: (front: string, back: string, sourcePage: number) => Promise<void> | void;
  history: TranslateHistoryItem[];
  onSelectHistory: (item: TranslateHistoryItem) => void;
  onClearHistory: () => void;
  // Region selection & multimodal vision translation
  onStartRegionSelect: () => void;
  selectedRegionPreviewUrl?: string | null;
  selectedRegionPage?: number | null;
  onClearRegionPreview?: () => void;
  onRetranslateRegion?: () => void;
  regionCropBusy?: boolean;
  // Real downloadable neural offline translation packs (Firefox Bergamot WASM)
  installedNeuralPacks?: Set<NeuralPackId>;
  partialPackBytes?: Partial<Record<NeuralPackId, number>>;
  activePackDownload?: NeuralDownloadProgress | null;
  deletingPackId?: NeuralPackId | null;
  legacyCacheBytes?: number;
  cleaningLegacyCache?: boolean;
  neuralPackError?: string | null;
  neuralTranslateProgress?: { done: number; total: number } | null;
  onDownloadNeuralPack?: (packId: NeuralPackId) => void;
  onCancelNeuralPackDownload?: () => void;
  onDeleteNeuralPack?: (packId: NeuralPackId) => void;
  onDiscardPartialPack?: (packId: NeuralPackId) => void;
  onCleanupLegacyCache?: () => void;
  requestedTab?: 'translate' | 'packs' | 'glossary' | 'history';
  requestedTabNonce?: number;
}

function splitIntoParagraphs(raw: string): string[] {
  const unwrapped = unwrapSoftPdfLineBreaks(raw).trim();
  if (!unwrapped) return [];

  let parts = unwrapped
    .split(/\n{2,}/)
    .map((p) => p.replace(/[ \t]+/g, ' ').trim())
    .filter((p) => p.length > 0);

  if (parts.length <= 1 && unwrapped.length > 380) {
    const sentences = splitParagraphIntoSentences(parts[0]);
    const grouped: string[] = [];
    let buf = '';
    for (const s of sentences) {
      const trimmed = s.trim();
      if (!trimmed) continue;
      if (buf && buf.length + trimmed.length > 360) {
        grouped.push(buf.trim());
        buf = trimmed;
      } else {
        buf = buf ? `${buf} ${trimmed}` : trimmed;
      }
    }
    if (buf.trim()) grouped.push(buf.trim());
    parts = grouped;
  }
  return parts;
}

export const PdfTranslateStudio: React.FC<PdfTranslateStudioProps> = ({
  open,
  onClose,
  currentPage,
  numPages,
  onJumpToPage,
  loadPageText,
  sourceText,
  onSourceTextChange,
  targetLang,
  onTargetLangChange,
  engine,
  onEngineChange,
  translatedText,
  translateProvider,
  translateError,
  translating,
  offlineMatchRatio,
  externalTranslateConfirmOpen,
  onSetExternalTranslateConfirmOpen,
  onRunTranslation,
  onRunExternalTranslation,
  onPinTranslation,
  onOpenAskAi,
  onSaveFlashcard,
  history,
  onSelectHistory,
  onClearHistory,
  onStartRegionSelect,
  selectedRegionPreviewUrl,
  selectedRegionPage,
  onClearRegionPreview,
  onRetranslateRegion,
  regionCropBusy = false,
  installedNeuralPacks,
  partialPackBytes,
  activePackDownload = null,
  deletingPackId = null,
  legacyCacheBytes = 0,
  cleaningLegacyCache = false,
  neuralPackError = null,
  neuralTranslateProgress = null,
  onDownloadNeuralPack,
  onCancelNeuralPackDownload,
  onDeleteNeuralPack,
  onDiscardPartialPack,
  onCleanupLegacyCache,
  requestedTab,
  requestedTabNonce = 0,
}) => {
  const [studioTab, setStudioTab] = useState<'translate' | 'packs' | 'glossary' | 'history'>('translate');

  useEffect(() => {
    if (open && requestedTab) {
      setStudioTab(requestedTab);
    }
  }, [open, requestedTab, requestedTabNonce]);
  const [expanded, setExpanded] = useState(false);
  const [viewMode, setViewMode] = useState<'result' | 'bilingual'>('result');
  const [fontSize, setFontSize] = useState(14);
  const [sourceScope, setSourceScope] = useState<'custom' | 'paragraphs'>('custom');
  const [pageParagraphs, setPageParagraphs] = useState<string[]>([]);
  const [selectedIndices, setSelectedIndices] = useState<number[]>([]);
  const [loadingParagraphs, setLoadingParagraphs] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [speakingKey, setSpeakingKey] = useState<string | null>(null);
  const [savedCardMsg, setSavedCardMsg] = useState<string | null>(null);

  // Glossary tab
  const [glossaryQuery, setGlossaryQuery] = useState('');
  const [glossaryDomain, setGlossaryDomain] = useState<GlossaryDomain | 'all'>('all');

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
        } catch {}
      }
    };
  }, []);

  useEffect(() => {
    if (!open) {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
        } catch {}
      }
      setSpeakingKey(null);
    }
  }, [open]);

  const glossaryResults = useMemo(
    () => searchScientificGlossary(glossaryQuery, glossaryDomain, 80),
    [glossaryQuery, glossaryDomain]
  );

  const matchedTerms = useMemo(
    () => extractMatchedGlossaryTerms(sourceText, targetLang, 14),
    [sourceText, targetLang]
  );

  const installedSet = installedNeuralPacks ?? new Set<NeuralPackId>();
  const activeNeuralPackForLang = selectBestInstalledPack(installedSet, targetLang);
  const hasAnyReadyPack = Boolean(activeNeuralPackForLang);

  if (!open) return null;

  const copyText = (text: string, key: string) => {
    if (!text.trim()) return;
    void navigator.clipboard?.writeText(text).then(() => {
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((c) => (c === key ? null : c)), 1600);
    });
  };

  const toggleSpeak = (text: string, lang: 'ar' | 'en', key: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    if (speakingKey === key) {
      window.speechSynthesis.cancel();
      setSpeakingKey(null);
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text.slice(0, 1800));
      utter.lang = lang === 'ar' ? 'ar-SA' : 'en-US';
      utter.rate = 0.95;
      utter.onend = () => setSpeakingKey(null);
      utter.onerror = () => setSpeakingKey(null);
      setSpeakingKey(key);
      window.speechSynthesis.speak(utter);
    } catch {
      setSpeakingKey(null);
    }
  };

  const handleLoadParagraphs = async (page = currentPage) => {
    setSourceScope('paragraphs');
    setLoadingParagraphs(true);
    setSelectedIndices([]);
    try {
      const txt = await loadPageText(page);
      const parts = splitIntoParagraphs(txt);
      setPageParagraphs(parts);
      if (parts.length > 0) {
        setSelectedIndices([0]);
        onSourceTextChange(parts[0]);
      }
    } catch {
      setPageParagraphs([]);
    } finally {
      setLoadingParagraphs(false);
    }
  };

  const handleToggleParagraph = (idx: number) => {
    setSelectedIndices((prev) => {
      const next = prev.includes(idx)
        ? prev.filter((i) => i !== idx)
        : [...prev, idx].sort((a, b) => a - b);
      const joined = next.map((i) => pageParagraphs[i]).filter(Boolean).join('\n\n');
      onSourceTextChange(joined);
      return next;
    });
  };

  const handleLoadFullPage = async (autoTranslate = false, page = currentPage) => {
    setSourceScope('custom');
    const txt = await loadPageText(page);
    onSourceTextChange(txt);
    if (autoTranslate && txt.trim()) {
      onRunTranslation(txt, targetLang, engine);
    }
  };

  const handleSwapDirection = () => {
    const nextLang: 'ar' | 'en' = targetLang === 'ar' ? 'en' : 'ar';
    onTargetLangChange(nextLang);
    onClearRegionPreview?.();
    if (translatedText.trim()) {
      onSourceTextChange(translatedText);
      onRunTranslation(translatedText, nextLang, engine);
    }
  };

  const handleSaveCard = async (front: string, back: string) => {
    if (!onSaveFlashcard) return;
    await onSaveFlashcard(front.slice(0, 260), back.slice(0, 500), currentPage);
    setSavedCardMsg('تم الحفظ كبطاقة مراجعة!');
    setTimeout(() => setSavedCardMsg(null), 2000);
  };

  const handlePageStep = async (delta: number) => {
    const next = Math.max(1, Math.min(numPages || 1, currentPage + delta));
    if (next === currentPage) return;
    onJumpToPage(next);
    if (sourceScope === 'paragraphs') {
      await handleLoadParagraphs(next);
    } else {
      await handleLoadFullPage(false, next);
    }
  };

  const sourceIsRtl = /[\u0600-\u06FF]/.test(sourceText);
  const resultIsRtl = targetLang === 'ar';

  return (
    <div
      dir="rtl"
      data-floating-card="true"
      className={`fixed left-2 right-2 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 z-[52] rounded-2xl bg-white/98 dark:bg-[#161920]/98 backdrop-blur-xl border border-slate-200 dark:border-slate-700/80 shadow-2xl flex flex-col overflow-hidden transition-all duration-200 ${
        expanded
          ? 'top-[calc(3.4rem+env(safe-area-inset-top,0px))] bottom-[calc(4rem+env(safe-area-inset-bottom,0px))] sm:w-[min(96vw,680px)]'
          : 'bottom-[calc(4.1rem+env(safe-area-inset-bottom,0px))] max-h-[calc(100dvh-8.5rem)] sm:w-[min(95vw,520px)]'
      }`}
    >
      {/* 1. الشريط العلوي للاستوديو */}
      <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0 bg-slate-50/80 dark:bg-slate-900/70">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-7 h-7 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0">
            <Languages className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
              استوديو الترجمة العلمي
            </div>
            <div className="flex items-center gap-1 text-[10px] text-slate-500 dark:text-slate-400">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => void handlePageStep(-1)}
                className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-35 cursor-pointer"
                aria-label="الصفحة السابقة"
              >
                <ChevronRight className="w-3 h-3" />
              </button>
              <span className="tabular-nums font-semibold">
                ص {currentPage} / {numPages || 1}
              </span>
              <button
                type="button"
                disabled={currentPage >= numPages}
                onClick={() => void handlePageStep(1)}
                className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-35 cursor-pointer"
                aria-label="الصفحة التالية"
              >
                <ChevronLeft className="w-3 h-3" />
              </button>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {/* تبديل الاتجاه */}
          <button
            type="button"
            onClick={handleSwapDirection}
            title="تبديل لغة الترجمة"
            className="h-8 px-2 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 text-[11px] font-bold text-indigo-700 dark:text-indigo-300 inline-flex items-center gap-1 cursor-pointer"
          >
            <span>{targetLang === 'ar' ? 'EN' : 'عربي'}</span>
            <ArrowLeftRight className="w-3 h-3" />
            <span>{targetLang === 'ar' ? 'عربي' : 'EN'}</span>
          </button>

          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            aria-label={expanded ? 'تصغير النافذة' : 'توسيع النافذة'}
            className="w-8 h-8 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 cursor-pointer"
          >
            {expanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق الترجمة"
            className="w-8 h-8 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* 2. تبويبات الاستوديو (ترجمة / حزمة الأوفلاين / قاموس علمي / سجل) */}
      <div className="px-3 pt-2 pb-1.5 flex items-center gap-1 border-b border-slate-100 dark:border-slate-800/80 shrink-0 overflow-x-auto">
        {(
          [
            { id: 'translate', label: 'ترجمة', icon: Languages },
            { id: 'packs', label: 'حزمة الأوفلاين', icon: HardDrive },
            { id: 'glossary', label: 'القاموس', icon: BookOpen },
            { id: 'history', label: `السجل (${history.length})`, icon: History },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = studioTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStudioTab(tab.id)}
              className={`relative flex-1 min-w-fit px-2 h-8 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 transition cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{tab.label}</span>
              {tab.id === 'packs' && hasAnyReadyPack && (
                <span
                  aria-label="حزمة عصبية مثبّتة"
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    active ? 'bg-emerald-300' : 'bg-emerald-500'
                  }`}
                />
              )}
              {tab.id === 'packs' && activePackDownload && !hasAnyReadyPack && (
                <Loader2 className="w-3 h-3 animate-spin shrink-0" />
              )}
            </button>
          );
        })}
      </div>

      {/* 3. محتوى التبويب النشط */}
      <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2.5 overscroll-contain">
        {savedCardMsg && (
          <div className="px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 text-center">
            {savedCardMsg}
          </div>
        )}

        {/* ===== تبويب: الترجمة ===== */}
        {studioTab === 'translate' && (
          <>
            {/* أزرار التحكم بنطاق النص + المحرك */}
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <div className="flex items-center gap-1 flex-wrap">
                <button
                  type="button"
                  onClick={onStartRegionSelect}
                  className="h-8 px-2.5 rounded-lg text-[11px] font-bold border border-indigo-500 bg-indigo-600 text-white hover:bg-indigo-700 inline-flex items-center gap-1 shadow-xs transition active:scale-95 cursor-pointer"
                >
                  <Crop className="w-3.5 h-3.5 shrink-0" />
                  <span>تحديد جزء</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleLoadParagraphs(currentPage)}
                  className={`h-8 px-2.5 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                    sourceScope === 'paragraphs'
                      ? 'bg-sky-600 text-white border-sky-600'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  فقرات الصفحة
                </button>
                <button
                  type="button"
                  onClick={() => void handleLoadFullPage(false, currentPage)}
                  className="h-8 px-2.5 rounded-lg text-[11px] font-bold border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  كل الصفحة
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const sel = window.getSelection()?.toString().trim() || '';
                    if (sel) {
                      setSourceScope('custom');
                      onSourceTextChange(sel);
                    }
                  }}
                  className="h-8 px-2.5 rounded-lg text-[11px] font-bold border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  النص المحدد
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSourceScope('custom');
                    onSourceTextChange('');
                    onClearRegionPreview?.();
                  }}
                  className="h-8 px-2 rounded-lg text-[11px] font-semibold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  مسح
                </button>
              </div>

              {/* تبديل المحرك: ذكي AI / بدون نت */}
              <div className="flex items-center rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 text-[10px] font-bold shrink-0">
                <button
                  type="button"
                  onClick={() => onEngineChange('ai')}
                  className={`px-2 py-1 rounded-md inline-flex items-center gap-1 cursor-pointer transition ${
                    engine === 'ai'
                      ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-300 shadow-xs'
                      : 'text-slate-500'
                  }`}
                >
                  <Sparkles className="w-3 h-3" />
                  <span>ذكي</span>
                </button>
                <button
                  type="button"
                  onClick={() => onEngineChange('offline')}
                  className={`px-2 py-1 rounded-md inline-flex items-center gap-1 cursor-pointer transition ${
                    engine === 'offline'
                      ? 'bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-300 shadow-xs'
                      : 'text-slate-500'
                  }`}
                >
                  <WifiOff className="w-3 h-3" />
                  <span>بدون نت</span>
                </button>
              </div>
            </div>

            {/* حالة محرك بدون نت بصدق وشفافية */}
            {engine === 'offline' && (
              activeNeuralPackForLang ? (
                <div className="px-2.5 py-2 rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/75 dark:bg-emerald-950/30 flex items-center justify-between gap-2 text-[11px]">
                  <div className="flex items-center gap-1.5 min-w-0 text-emerald-900 dark:text-emerald-200">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span className="font-bold truncate">
                      جاهزة بدون نت: {activeNeuralPackForLang.labelAr}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setStudioTab('packs')}
                    className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 underline shrink-0 cursor-pointer"
                  >
                    إدارة الحزم
                  </button>
                </div>
              ) : (
                <div className="p-2.5 rounded-xl border border-amber-300 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/35 text-[11px] text-amber-950 dark:text-amber-100 space-y-2">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    <div className="leading-relaxed">
                      <span className="font-bold block">نزّل حزمة الترجمة الخفيفة (~26 ميغابايت فقط!)</span>
                      <span className="text-[10px] text-amber-900/90 dark:text-amber-200/90">
                        بدون الحزمة، يعمل التطبيق بقاموس مصطلحات محدود لا يترجم الجمل الكاملة. نزّل حزمة{' '}
                        <span className="inline-block font-semibold">
                          {targetLang === 'ar' ? 'إنجليزي ← عربي (~26 ميغابايت)' : 'عربي ← إنجليزي (~27 ميغابايت)'}
                        </span>{' '}
                        أو{' '}
                        <span className="inline-block font-semibold">
                          الحزمة الشاملة للاتجاهين (~52 ميغابايت — أصغر من حزمة جوجل!)
                        </span>{' '}
                        مرة واحدة لتعمل ترجمة الجمل كاملة بدون نت للأبد.
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setStudioTab('packs')}
                    className="w-full h-8 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>تنزيل حزمة الترجمة الخفيفة</span>
                  </button>
                </div>
              )
            )}

            {/* اختيار الفقرات التفاعلي */}
            {sourceScope === 'paragraphs' && (
              <div className="rounded-xl border border-sky-200 dark:border-sky-800/70 bg-sky-50/50 dark:bg-sky-950/20 p-2 space-y-1.5">
                <div className="flex items-center justify-between text-[10px] font-bold text-sky-800 dark:text-sky-300">
                  <span>اختر فقرة أو أكثر لترجمتها ({selectedIndices.length}/{pageParagraphs.length})</span>
                  {pageParagraphs.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        if (selectedIndices.length === pageParagraphs.length) {
                          setSelectedIndices([]);
                          onSourceTextChange('');
                        } else {
                          setSelectedIndices(pageParagraphs.map((_, i) => i));
                          onSourceTextChange(pageParagraphs.join('\n\n'));
                        }
                      }}
                      className="underline cursor-pointer"
                    >
                      {selectedIndices.length === pageParagraphs.length ? 'إلغاء الكل' : 'تحديد الكل'}
                    </button>
                  )}
                </div>

                {loadingParagraphs ? (
                  <div className="py-3 flex items-center justify-center gap-2 text-[11px] text-slate-500">
                    <Loader2 className="w-4 h-4 animate-spin text-sky-600" />
                    <span>جاري تقسيم الصفحة إلى فقرات...</span>
                  </div>
                ) : pageParagraphs.length === 0 ? (
                  <p className="text-[11px] text-slate-500 py-1">
                    لا توجد فقرات نصية قابلة للاستخراج في هذه الصفحة.
                  </p>
                ) : (
                  <div className="max-h-36 overflow-y-auto space-y-1 pr-0.5">
                    {pageParagraphs.map((para, idx) => {
                      const active = selectedIndices.includes(idx);
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => handleToggleParagraph(idx)}
                          className={`w-full text-start p-2 rounded-lg border text-[11px] leading-snug flex items-start gap-2 transition cursor-pointer ${
                            active
                              ? 'bg-white dark:bg-slate-900 border-sky-500 text-slate-900 dark:text-slate-100 shadow-xs'
                              : 'bg-white/60 dark:bg-slate-900/40 border-slate-200/80 dark:border-slate-700/60 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {active ? (
                            <CheckSquare className="w-3.5 h-3.5 text-sky-600 shrink-0 mt-0.5" />
                          ) : (
                            <SquareIcon className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                          )}
                          <span className="line-clamp-2" dir={/[\u0600-\u06FF]/.test(para) ? 'rtl' : 'ltr'}>
                            {para}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* معاينة الجزء المحدد بصرياً من الصفحة (OCR + ترجمة ذكية) */}
            {selectedRegionPreviewUrl && (
              <div className="rounded-xl border border-indigo-200 dark:border-indigo-800/70 bg-indigo-50/50 dark:bg-indigo-950/25 p-2 space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-[10px]">
                  <span className="font-bold text-indigo-800 dark:text-indigo-200 inline-flex items-center gap-1">
                    <Crop className="w-3.5 h-3.5" />
                    <span>جزء محدد من ص {selectedRegionPage ?? currentPage}</span>
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={onStartRegionSelect}
                      className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300 font-bold cursor-pointer"
                    >
                      تحديد جزء آخر
                    </button>
                    {onClearRegionPreview && (
                      <button
                        type="button"
                        onClick={onClearRegionPreview}
                        aria-label="إزالة صورة الجزء المحدد"
                        className="p-0.5 rounded-md text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                <div className="rounded-lg overflow-hidden border border-indigo-200/70 dark:border-indigo-800/60 bg-white dark:bg-slate-900 flex items-center justify-center p-1">
                  <img
                    src={selectedRegionPreviewUrl}
                    alt="الجزء المحدد للترجمة"
                    className="max-h-32 w-auto object-contain rounded"
                  />
                </div>
                {(regionCropBusy || (translating && selectedRegionPreviewUrl)) && (
                  <div className="flex items-center justify-center gap-1.5 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 py-0.5">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>جاري قراءة وترجمة الجزء المحدد بدقة عالية...</span>
                  </div>
                )}
              </div>
            )}

            {/* مربع النص المصدر مع عداد الحروف + استماع */}
            <div className="space-y-1">
              <textarea
                rows={expanded ? 4 : 3}
                dir={sourceIsRtl ? 'rtl' : 'ltr'}
                value={sourceText}
                onChange={(e) => onSourceTextChange(e.target.value)}
                placeholder="اضغط «تحديد جزء» لتحديد أي فقرة أو معادلة أو جدول من الصفحة مباشرة، أو اكتب/الصق نصاً..."
                className="w-full p-2.5 text-xs leading-relaxed rounded-xl bg-slate-50 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700 outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
              />
              <div className="flex items-center justify-between text-[10px] text-slate-500 px-1">
                <span className="tabular-nums">{sourceText.length} حرف</span>
                <div className="flex items-center gap-2">
                  {sourceText.trim() && (
                    <button
                      type="button"
                      onClick={() => toggleSpeak(sourceText, sourceIsRtl ? 'ar' : 'en', 'src')}
                      className="inline-flex items-center gap-1 hover:text-indigo-600 cursor-pointer"
                    >
                      {speakingKey === 'src' ? (
                        <Square className="w-3 h-3 text-rose-500" />
                      ) : (
                        <Volume2 className="w-3 h-3" />
                      )}
                      <span>{speakingKey === 'src' ? 'إيقاف' : 'استماع'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.readText().then((clip) => {
                        if (clip.trim()) onSourceTextChange(clip.trim());
                      }).catch(() => {});
                    }}
                    className="hover:text-indigo-600 cursor-pointer"
                  >
                    لصق
                  </button>
                </div>
              </div>
            </div>

            {/* زر الترجمة الرئيسي */}
            <button
              type="button"
              disabled={translating || (!sourceText.trim() && !selectedRegionPreviewUrl)}
              onClick={() => {
                if (selectedRegionPreviewUrl && onRetranslateRegion && engine === 'ai') {
                  onRetranslateRegion();
                } else {
                  onRunTranslation(sourceText, targetLang, engine);
                }
              }}
              className={`w-full h-10 rounded-xl disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition ${
                engine === 'offline'
                  ? 'bg-emerald-600 hover:bg-emerald-700'
                  : 'bg-indigo-600 hover:bg-indigo-700'
              }`}
            >
              {translating ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : engine === 'offline' ? (
                <WifiOff className="w-4 h-4" />
              ) : (
                <RefreshCw className="w-4 h-4" />
              )}
              <span>
                {translating
                  ? neuralTranslateProgress && neuralTranslateProgress.total > 0
                    ? `جاري ترجمة الجملة ${neuralTranslateProgress.done} من ${neuralTranslateProgress.total}...`
                    : 'جاري الترجمة...'
                  : engine === 'offline'
                    ? activeNeuralPackForLang
                      ? 'ترجمة عصبية كاملة بدون نت'
                      : 'ترجمة بالقاموس المحدود (بدون حزمة كاملة)'
                    : selectedRegionPreviewUrl && onRetranslateRegion
                      ? `ترجمة الجزء المحدد إلى ${targetLang === 'ar' ? 'العربية' : 'الإنجليزية'}`
                      : `ترجمة النص إلى ${targetLang === 'ar' ? 'العربية' : 'الإنجليزية'}`}
              </span>
            </button>

            {/* رسائل الخطأ وخيار الترجمة الخارجية الصريح */}
            {translateError && (
              <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-[11px] text-amber-900 dark:text-amber-200 space-y-2">
                <p>{translateError}</p>
                <div className="flex flex-wrap items-center gap-2">
                  {(sourceText.trim() || (selectedRegionPreviewUrl && onRetranslateRegion)) && (
                    <button
                      type="button"
                      disabled={translating}
                      onClick={() => {
                        if (selectedRegionPreviewUrl && onRetranslateRegion) {
                          onRetranslateRegion();
                        } else {
                          onRunTranslation(sourceText, targetLang, 'ai');
                        }
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-indigo-600 text-white font-bold cursor-pointer disabled:opacity-50"
                    >
                      إعادة المحاولة
                    </button>
                  )}
                  {sourceText.trim() && (
                    <button
                      type="button"
                      onClick={() => {
                        onEngineChange('offline');
                        onRunTranslation(sourceText, targetLang, 'offline');
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white font-bold cursor-pointer"
                    >
                      ترجمة بالقاموس بدون نت
                    </button>
                  )}
                  {sourceText.trim() && !externalTranslateConfirmOpen && (
                    <button
                      type="button"
                      onClick={() => onSetExternalTranslateConfirmOpen(true)}
                      className="px-2.5 py-1.5 rounded-lg border border-amber-400 dark:border-amber-700 bg-white dark:bg-slate-900 text-amber-900 dark:text-amber-200 font-semibold cursor-pointer"
                    >
                      ترجمة خارجية بديلة
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onOpenAskAi}
                    className="text-indigo-700 dark:text-indigo-300 font-bold underline cursor-pointer"
                  >
                    فتح أداة "اسأل AI"
                  </button>
                </div>
                {externalTranslateConfirmOpen && (
                  <div
                    role="alertdialog"
                    className="mt-1.5 p-2.5 rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 text-rose-900 dark:text-rose-100 space-y-2"
                  >
                    <p className="font-semibold leading-relaxed">
                      تنبيه خصوصية: سيُرسل النص المحدد إلى خدمة ترجمة خارجية غير Gemini
                      (api.mymemory.translated.net) لهذه المرة فقط، ولن يتكرر ذلك تلقائياً. هل توافق؟
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={translating}
                        onClick={() => onRunExternalTranslation(sourceText, targetLang)}
                        className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-white font-bold cursor-pointer disabled:opacity-50"
                      >
                        أوافق وأرسل النص
                      </button>
                      <button
                        type="button"
                        onClick={() => onSetExternalTranslateConfirmOpen(false)}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 font-medium cursor-pointer"
                      >
                        إلغاء
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* نتيجة الترجمة + أدوات التحكم المتقدمة */}
            {translatedText && !translating && (
              <div className="space-y-2">
                {/* شريط التحكم في العرض وحجم الخط */}
                <div className="flex items-center justify-between gap-2 text-[10px]">
                  <div className="flex items-center gap-1">
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-semibold">
                      {translateProvider || 'Gemini'}
                    </span>
                    {offlineMatchRatio !== null && (
                      <span className="px-1.5 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-bold tabular-nums">
                        تطابق {Math.round(offlineMatchRatio * 100)}%
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setViewMode((v) => (v === 'result' ? 'bilingual' : 'result'))}
                      className={`h-7 px-2 rounded-lg border font-bold inline-flex items-center gap-1 cursor-pointer ${
                        viewMode === 'bilingual'
                          ? 'bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border-indigo-300 dark:border-indigo-700'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                      title="عرض مقارنة ثنائية اللغة"
                    >
                      {viewMode === 'bilingual' ? (
                        <Columns2 className="w-3 h-3" />
                      ) : (
                        <AlignRight className="w-3 h-3" />
                      )}
                      <span>{viewMode === 'bilingual' ? 'مقارنة' : 'عادي'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setFontSize((s) => Math.max(12, s - 2))}
                      aria-label="تصغير خط الترجمة"
                      className="w-7 h-7 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center cursor-pointer"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setFontSize((s) => Math.min(24, s + 2))}
                      aria-label="تكبير خط الترجمة"
                      className="w-7 h-7 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                {/* صندوق عرض الترجمة */}
                {viewMode === 'bilingual' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div
                      dir={sourceIsRtl ? 'rtl' : 'ltr'}
                      style={{ fontSize: `${Math.max(11, fontSize - 1)}px`, lineHeight: 1.65 }}
                      className="max-h-52 overflow-y-auto p-2.5 rounded-xl bg-slate-100/80 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700 whitespace-pre-wrap text-slate-700 dark:text-slate-200 select-text"
                    >
                      <div className="text-[10px] font-bold text-slate-500 mb-1">الأصل</div>
                      {sourceText}
                    </div>
                    <div
                      dir={resultIsRtl ? 'rtl' : 'ltr'}
                      style={{ fontSize: `${fontSize}px`, lineHeight: 1.75 }}
                      className="max-h-52 overflow-y-auto p-2.5 rounded-xl bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 whitespace-pre-wrap text-slate-900 dark:text-slate-100 select-text"
                    >
                      <div className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 mb-1">
                        الترجمة
                      </div>
                      {translatedText}
                    </div>
                  </div>
                ) : (
                  <div
                    dir={resultIsRtl ? 'rtl' : 'ltr'}
                    style={{ fontSize: `${fontSize}px`, lineHeight: 1.75 }}
                    className="max-h-52 overflow-y-auto text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-slate-800/60 p-3 rounded-xl whitespace-pre-wrap border border-slate-200/80 dark:border-slate-700 select-text"
                  >
                    {translatedText}
                  </div>
                )}

                {/* المصطلحات العلمية المعتمدة */}
                {matchedTerms.length > 0 && (
                  <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/30 p-2 space-y-1">
                    <div className="text-[10px] font-bold text-emerald-800 dark:text-emerald-300">
                      مصطلحات علمية معتمدة ({matchedTerms.length}) — اضغط للنسخ:
                    </div>
                    <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto">
                      {matchedTerms.map((term) => (
                        <button
                          key={term.en}
                          type="button"
                          onClick={() => copyText(`${term.en} — ${term.ar}`, term.en)}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-emerald-200/80 dark:border-emerald-800 text-[10px] hover:border-emerald-500 cursor-pointer"
                        >
                          <span dir="ltr" className="font-mono font-semibold text-slate-600 dark:text-slate-300">
                            {term.en}
                          </span>
                          <span className="text-emerald-600 dark:text-emerald-400">←</span>
                          <span className="font-bold text-slate-900 dark:text-slate-100">{term.ar}</span>
                          {copiedKey === term.en && <Check className="w-2.5 h-2.5 text-emerald-600" />}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* شريط الإجراءات: استماع / نسخ / بطاقة / تثبيت كملصق */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  <button
                    type="button"
                    onClick={() => toggleSpeak(translatedText, targetLang, 'res')}
                    className="h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                  >
                    {speakingKey === 'res' ? (
                      <Square className="w-3.5 h-3.5 text-rose-500" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5 text-sky-600" />
                    )}
                    <span>{speakingKey === 'res' ? 'إيقاف' : 'استماع'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      copyText(
                        viewMode === 'bilingual'
                          ? `${sourceText}\n---\n${translatedText}`
                          : translatedText,
                        'result'
                      )
                    }
                    className="h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                  >
                    {copiedKey === 'result' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300" />
                    )}
                    <span>{copiedKey === 'result' ? 'تم النسخ' : 'نسخ'}</span>
                  </button>

                  {onSaveFlashcard && (
                    <button
                      type="button"
                      onClick={() => void handleSaveCard(sourceText, translatedText)}
                      className="h-9 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200 text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Layers className="w-3.5 h-3.5" />
                      <span>كبطاقة</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      onPinTranslation(
                        viewMode === 'bilingual'
                          ? `${sourceText}\n---\n${translatedText}`
                          : translatedText,
                        `ترجمة ص ${currentPage}`
                      )
                    }
                    className="h-9 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Pin className="w-3.5 h-3.5" />
                    <span>تثبيت</span>
                  </button>
                </div>
              </div>
            )}
          </>
        )}

        {/* ===== تبويب: حزم الترجمة العصبية بدون نت ===== */}
        {studioTab === 'packs' && (
          <div className="space-y-2.5">
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 text-[11px] leading-relaxed text-slate-700 dark:text-slate-200 space-y-1">
              <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <HardDrive className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <span>حزم ترجمة عصبية خفيفة بدون نت (تقنية Firefox العالمية)</span>
              </div>
              <p className="text-[10px] text-slate-600 dark:text-slate-400">
                تم استبدال الحزم القديمة الضخمة (235 و870 ميغابايت) بنماذج <strong className="text-slate-800 dark:text-slate-200">Firefox Translations / Bergamot</strong> المضغوطة: <strong className="text-emerald-700 dark:text-emerald-300">~26 ميغابايت</strong> لكل اتجاه أو <strong className="text-emerald-700 dark:text-emerald-300">~52 ميغابايت</strong> للاتجاهين معاً (أصغر من حزمة جوجل!). تترجم الجمل والفقرات بدقة عالية وبسرعة فائقة، ومجانية 100%.
              </p>
            </div>

            {legacyCacheBytes > 1024 * 1024 && onCleanupLegacyCache && (
              <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/35 border border-amber-300 dark:border-amber-800/80 text-[11px] text-amber-950 dark:text-amber-100 flex items-center justify-between gap-2">
                <div className="min-w-0 leading-snug">
                  <div className="font-bold">تم العثور على ملفات قديمة ضخمة ({(legacyCacheBytes / (1024 * 1024)).toFixed(0)} MB)</div>
                  <div className="text-[10px] opacity-85">بقايا الحزمة القديمة أو تنزيلات غير مكتملة تستهلك مساحة جهازك.</div>
                </div>
                <button
                  type="button"
                  disabled={cleaningLegacyCache}
                  onClick={onCleanupLegacyCache}
                  className="h-8 px-2.5 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-[10px] font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  {cleaningLegacyCache ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                  <span>حذف فوري</span>
                </button>
              </div>
            )}

            {neuralPackError && (
              <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-[11px] text-rose-800 dark:text-rose-200 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                <span className="leading-relaxed">{neuralPackError}</span>
              </div>
            )}

            <div className="space-y-2">
              {NEURAL_PACKS.map((pack) => {
                const isInstalled = installedSet.has(pack.id);
                const isDownloading = activePackDownload?.packId === pack.id;
                const anyDownloading = Boolean(activePackDownload);
                const loadedMb =
                  isDownloading && activePackDownload
                    ? (activePackDownload.loadedBytes / (1024 * 1024)).toFixed(1)
                    : null;
                const totalMb =
                  isDownloading && activePackDownload && activePackDownload.totalBytes > 0
                    ? (activePackDownload.totalBytes / (1024 * 1024)).toFixed(1)
                    : null;
                const pct = isDownloading && activePackDownload
                  ? Math.max(0, Math.min(100, Math.round(activePackDownload.percent)))
                  : 0;

                const savedPartialBytes = !isInstalled ? (partialPackBytes?.[pack.id] ?? 0) : 0;
                const hasPartial = savedPartialBytes >= 1024 * 1024;
                const savedPartialMb = hasPartial
                  ? (savedPartialBytes / (1024 * 1024)).toFixed(1)
                  : null;
                const isRetrying = isDownloading && activePackDownload?.status === 'retrying';

                return (
                  <div
                    key={pack.id}
                    className={`p-3 rounded-xl border space-y-2 transition ${
                      isInstalled
                        ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/25'
                        : isDownloading
                          ? 'border-indigo-400 dark:border-indigo-700 bg-indigo-50/40 dark:bg-indigo-950/25'
                          : 'border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900/50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-bold text-slate-900 dark:text-white">
                            {pack.labelAr}
                          </span>
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300">
                            مجانية • بدون اشتراك
                          </span>
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 tabular-nums">
                            الحجم: {pack.approxSizeLabel}
                          </span>
                        </div>
                        <p className="text-[10px] text-slate-600 dark:text-slate-400 leading-snug">
                          {pack.subtitleAr}
                        </p>
                        <div className="text-[10px] font-semibold text-indigo-700 dark:text-indigo-300">
                          {pack.qualityLabel}
                        </div>
                        {hasPartial && !isDownloading && (
                          <div className="text-[10px] font-semibold text-amber-700 dark:text-amber-300 tabular-nums">
                            تم حفظ {savedPartialMb} ميغابايت على جهازك — سيكمل التنزيل من نفس النقطة
                          </div>
                        )}
                      </div>

                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold shrink-0 ${
                          isInstalled
                            ? 'bg-emerald-600 text-white'
                            : isRetrying
                              ? 'bg-amber-600 text-white'
                              : isDownloading
                                ? 'bg-indigo-600 text-white'
                                : hasPartial
                                  ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-200'
                                  : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {isInstalled
                          ? 'مثبّتة وتعمل بدون نت'
                          : isRetrying
                            ? 'إعادة اتصال...'
                            : isDownloading
                              ? 'جاري التنزيل'
                              : hasPartial
                                ? 'محفوظة جزئياً'
                                : 'غير محمّلة'}
                      </span>
                    </div>

                    {isDownloading && activePackDownload && (
                      <div className="space-y-1">
                        <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                          <div
                            className={`h-full transition-all duration-200 ${isRetrying ? 'bg-amber-500' : 'bg-indigo-600'}`}
                            style={{ width: `${Math.max(4, pct)}%` }}
                          />
                        </div>
                        <div className="flex items-center justify-between text-[10px] text-slate-600 dark:text-slate-300 tabular-nums gap-2">
                          <span className="truncate max-w-[65%]">
                            {isRetrying
                              ? `انقطع الاتصال مؤقتاً — إعادة المحاولة (${activePackDownload.attempt ?? 1}/${activePackDownload.maxAttempts ?? 5}) من نفس النقطة...`
                              : activePackDownload.file || 'جاري تحميل الملفات...'}
                          </span>
                          <span className="font-bold shrink-0">
                            {pct}%{loadedMb && totalMb ? ` (${loadedMb} / ${totalMb} MB)` : ''}
                          </span>
                        </div>
                      </div>
                    )}

                    <div className="flex items-center gap-1.5">
                      {!isInstalled ? (
                        <>
                          <button
                            type="button"
                            disabled={anyDownloading || !onDownloadNeuralPack}
                            onClick={() => onDownloadNeuralPack?.(pack.id)}
                            className={`flex-1 h-9 rounded-lg ${hasPartial ? 'bg-amber-600 hover:bg-amber-700' : pack.isBundle ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-indigo-600 hover:bg-indigo-700'} disabled:opacity-50 text-white text-[11px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition`}
                          >
                            {isDownloading ? (
                              <>
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                <span>
                                  {isRetrying ? 'جاري استئناف التنزيل...' : `جاري تنزيل الحزمة (${pct}%)...`}
                                </span>
                              </>
                            ) : (
                              <>
                                <Download className="w-3.5 h-3.5" />
                                <span>
                                  {hasPartial
                                    ? `متابعة التنزيل (محفوظ ${savedPartialMb} MB)`
                                    : `تنزيل الحزمة (${pack.approxSizeLabel})`}
                                </span>
                              </>
                            )}
                          </button>
                          {isDownloading && onCancelNeuralPackDownload && (
                            <button
                              type="button"
                              onClick={onCancelNeuralPackDownload}
                              className="h-9 px-3 rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-[11px] font-bold inline-flex items-center justify-center gap-1 hover:bg-rose-100 dark:hover:bg-rose-900/50 cursor-pointer shrink-0"
                            >
                              <X className="w-3.5 h-3.5" />
                              <span>إلغاء</span>
                            </button>
                          )}
                          {hasPartial && !isDownloading && onDiscardPartialPack && (
                            <button
                              type="button"
                              disabled={anyDownloading}
                              onClick={() => onDiscardPartialPack(pack.id)}
                              className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 text-[11px] font-bold inline-flex items-center justify-center gap-1 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                              title="حذف الملفات الجزئية والبدء من جديد"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              onEngineChange('offline');
                              setStudioTab('translate');
                            }}
                            className="flex-1 h-9 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>استخدامها الآن في الترجمة</span>
                          </button>
                          <button
                            type="button"
                            disabled={anyDownloading || deletingPackId === pack.id || !onDeleteNeuralPack}
                            onClick={() => onDeleteNeuralPack?.(pack.id)}
                            className="h-9 px-3 rounded-lg border border-rose-200 dark:border-rose-800/80 bg-white dark:bg-slate-900 text-rose-600 dark:text-rose-400 text-[11px] font-bold inline-flex items-center justify-center gap-1 hover:bg-rose-50 dark:hover:bg-rose-950/30 disabled:opacity-50 cursor-pointer"
                            title="حذف الحزمة فوراً لتحرير مساحة التخزين"
                          >
                            {deletingPackId === pack.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Trash2 className="w-3.5 h-3.5" />
                            )}
                            <span>{deletingPackId === pack.id ? 'جاري الحذف...' : 'حذف'}</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ===== تبويب: القاموس العلمي التفاعلي ===== */}
        {studioTab === 'glossary' && (
          <div className="space-y-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={glossaryQuery}
                onChange={(e) => setGlossaryQuery(e.target.value)}
                placeholder="ابحث بالعربي أو الإنجليزي (مثال: torque أو زخم)..."
                className="w-full h-9 pr-9 pl-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="flex items-center gap-1 overflow-x-auto pb-1 no-scrollbar">
              <button
                type="button"
                onClick={() => setGlossaryDomain('all')}
                className={`px-2.5 h-7 rounded-full text-[10px] font-bold whitespace-nowrap cursor-pointer ${
                  glossaryDomain === 'all'
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                الكل
              </button>
              {(Object.keys(GLOSSARY_DOMAIN_LABELS) as GlossaryDomain[]).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setGlossaryDomain(d)}
                  className={`px-2.5 h-7 rounded-full text-[10px] font-bold whitespace-nowrap cursor-pointer ${
                    glossaryDomain === d
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {GLOSSARY_DOMAIN_LABELS[d].ar}
                </button>
              ))}
            </div>

            <div className="space-y-1.5 max-h-64 overflow-y-auto">
              {glossaryResults.length === 0 ? (
                <p className="text-center text-xs text-slate-500 py-6">لا توجد نتائج مطابقة.</p>
              ) : (
                glossaryResults.map((entry) => (
                  <div
                    key={`${entry.domain}-${entry.en}`}
                    className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/40 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-bold text-slate-900 dark:text-white">
                          {entry.ar}
                        </span>
                        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300">
                          {GLOSSARY_DOMAIN_LABELS[entry.domain].ar}
                        </span>
                      </div>
                      <div dir="ltr" className="text-[11px] font-mono text-slate-600 dark:text-slate-300 truncate">
                        {entry.en}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => toggleSpeak(entry.en, 'en', `g-${entry.en}`)}
                        className="w-7 h-7 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-center cursor-pointer"
                        aria-label="نطق المصطلح"
                      >
                        <Volume2 className="w-3.5 h-3.5 text-sky-600" />
                      </button>
                      <button
                        type="button"
                        onClick={() => copyText(`${entry.en} — ${entry.ar}`, `g-${entry.en}`)}
                        className="w-7 h-7 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-center cursor-pointer"
                        aria-label="نسخ المصطلح"
                      >
                        {copiedKey === `g-${entry.en}` ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5 text-slate-500" />
                        )}
                      </button>
                      {onSaveFlashcard && (
                        <button
                          type="button"
                          onClick={() => void handleSaveCard(entry.en, entry.ar)}
                          className="w-7 h-7 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center cursor-pointer"
                          aria-label="حفظ كبطاقة"
                          title="حفظ كبطاقة مراجعة"
                        >
                          <Layers className="w-3.5 h-3.5 text-emerald-600" />
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* ===== تبويب: سجل الترجمات ===== */}
        {studioTab === 'history' && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                آخر الترجمات المحفوظة محلياً
              </span>
              {history.length > 0 && (
                <button
                  type="button"
                  onClick={onClearHistory}
                  className="text-[10px] font-bold text-rose-600 inline-flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>مسح السجل</span>
                </button>
              )}
            </div>

            {history.length === 0 ? (
              <p className="text-center text-xs text-slate-500 py-6">
                لا توجد ترجمات محفوظة في السجل بعد.
              </p>
            ) : (
              <div className="space-y-1.5 max-h-72 overflow-y-auto">
                {history.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelectHistory(item);
                      setStudioTab('translate');
                    }}
                    className="w-full text-start p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 hover:border-indigo-400 space-y-1 transition cursor-pointer"
                  >
                    <div className="flex items-center justify-between text-[10px] text-slate-500">
                      <span className="font-bold text-indigo-600 dark:text-indigo-400 tabular-nums">
                        ص {item.page} · {item.targetLang === 'ar' ? 'إلى عربي' : 'إلى EN'} · {item.provider}
                      </span>
                      <span className="tabular-nums">
                        {new Date(item.ts).toLocaleTimeString('ar', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-1">
                      {item.source}
                    </div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-white line-clamp-2">
                      {item.translated}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default PdfTranslateStudio;
