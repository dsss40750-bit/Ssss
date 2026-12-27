import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  Copy,
  Download,
  Globe,
  HardDrive,
  Languages,
  Loader2,
  Search,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import {
  NEURAL_PACKS,
  cancelNeuralPackDownload,
  cleanupLegacyNeuralCaches,
  createEmptyPartialPackBytes,
  deleteNeuralPack,
  downloadNeuralPack,
  getInstalledNeuralPacks,
  getLegacyCacheBytes,
  getPartialNeuralPackBytes,
  isDownloadCancelledError,
  readNeuralQualityMode,
  writeNeuralQualityMode,
  type NeuralDownloadProgress,
  type NeuralPackId,
  type NeuralQualityMode,
} from '../core/neuralTranslator.ts';
import {
  readTranslateEnginePref,
  readTranslateTargetLangPref,
  writeTranslateEnginePref,
  writeTranslateTargetLangPref,
  type TranslateEnginePref,
} from '../core/pdfLensLayout.ts';
import { searchScientificGlossary } from '../core/scientificGlossary.ts';
import { copyTextSafely } from '../core/copyText.ts';

interface TranslationSettingsScreenProps {
  language: 'ar' | 'en';
  onNotify?: (msg: string) => void;
}

interface StoredHistoryItem {
  id: string;
  page?: number;
  targetLang: 'ar' | 'en';
  source: string;
  translated: string;
  provider?: string;
  ts?: number;
}

const HISTORY_STORAGE_KEY = 'smax_pdf_translate_history_v1';

function formatMb(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  return `${(bytes / (1024 * 1024)).toFixed(bytes >= 10 * 1024 * 1024 ? 0 : 1)} MB`;
}

function readHistory(): StoredHistoryItem[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 30) : [];
  } catch {
    return [];
  }
}

export const TranslationSettingsScreen: React.FC<TranslationSettingsScreenProps> = ({
  language,
  onNotify,
}) => {
  const isAr = language === 'ar';
  const [engine, setEngine] = useState<TranslateEnginePref>(() => readTranslateEnginePref());
  const [targetLang, setTargetLang] = useState<'ar' | 'en'>(() => readTranslateTargetLangPref());

  const [qualityMode, setQualityMode] = useState<NeuralQualityMode>(() => readNeuralQualityMode());

  const [installedPacks, setInstalledPacks] = useState<Set<NeuralPackId>>(new Set());
  const [partialBytes, setPartialBytes] = useState<Record<NeuralPackId, number>>(() =>
    createEmptyPartialPackBytes()
  );
  const [legacyBytes, setLegacyBytes] = useState(0);
  const [cleaningLegacy, setCleaningLegacy] = useState(false);
  const [activeDownload, setActiveDownload] = useState<NeuralDownloadProgress | null>(null);
  const [deletingPackId, setDeletingPackId] = useState<NeuralPackId | null>(null);
  const [packError, setPackError] = useState<string | null>(null);

  const [glossaryQuery, setGlossaryQuery] = useState('');
  const [history, setHistory] = useState<StoredHistoryItem[]>(() => readHistory());
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [activeSection, setActiveSection] = useState<'packs' | 'glossary' | 'history'>('packs');

  const refreshPacks = useCallback(async () => {
    try {
      const [installed, partial, legacy] = await Promise.all([
        getInstalledNeuralPacks(),
        getPartialNeuralPackBytes(),
        getLegacyCacheBytes(),
      ]);
      setInstalledPacks(installed);
      setPartialBytes(partial);
      setLegacyBytes(legacy);
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    void refreshPacks();
    setHistory(readHistory());
  }, [refreshPacks]);

  const handleEngineChange = (next: TranslateEnginePref) => {
    setEngine(next);
    writeTranslateEnginePref(next);
    onNotify?.(
      next === 'offline'
        ? isAr
          ? 'تم تعيين الوضع الافتراضي: بدون نت'
          : 'Default mode: Offline'
        : isAr
          ? 'تم تعيين الوضع الافتراضي: بالإنترنت'
          : 'Default mode: Online'
    );
  };

  const handleLangChange = (next: 'ar' | 'en') => {
    setTargetLang(next);
    writeTranslateTargetLangPref(next);
  };

  const handleQualityModeChange = (next: NeuralQualityMode) => {
    setQualityMode(next);
    writeNeuralQualityMode(next);
    onNotify?.(
      next === 'high'
        ? isAr
          ? 'تم تفعيل وضع الدقة العالية للمراجع العلمية'
          : 'High-accuracy reference mode enabled'
        : isAr
          ? 'تم تعيين الوضع المتوازن السريع'
          : 'Balanced fast mode enabled'
    );
  };

  const handleDownload = async (packId: NeuralPackId) => {
    setPackError(null);
    setActiveDownload({
      packId,
      percent: 0,
      loadedBytes: 0,
      totalBytes: 0,
      file: '',
      status: isAr ? 'جاري بدء التنزيل...' : 'Starting download...',
    });
    try {
      await downloadNeuralPack(packId, (progress) => setActiveDownload(progress));
      setActiveDownload(null);
      await refreshPacks();
      onNotify?.(isAr ? 'تم تنزيل حزمة الترجمة بنجاح' : 'Translation pack downloaded');
    } catch (err) {
      setActiveDownload(null);
      if (!isDownloadCancelledError(err)) {
        setPackError(
          err instanceof Error
            ? err.message
            : isAr
              ? 'تعذر إكمال تنزيل الحزمة.'
              : 'Failed to download pack.'
        );
      }
      await refreshPacks();
    }
  };

  const handleDelete = async (packId: NeuralPackId) => {
    setPackError(null);
    setDeletingPackId(packId);
    try {
      await deleteNeuralPack(packId);
      await refreshPacks();
      onNotify?.(isAr ? 'تم حذف الحزمة' : 'Pack removed');
    } catch {
      setPackError(isAr ? 'تعذر حذف الحزمة.' : 'Could not delete pack.');
    } finally {
      setDeletingPackId(null);
    }
  };

  const handleCleanupLegacy = async () => {
    setCleaningLegacy(true);
    try {
      await cleanupLegacyNeuralCaches();
      await refreshPacks();
      onNotify?.(isAr ? 'تم تنظيف الملفات القديمة' : 'Legacy caches cleared');
    } finally {
      setCleaningLegacy(false);
    }
  };

  const handleClearHistory = () => {
    setHistory([]);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(HISTORY_STORAGE_KEY);
      }
    } catch {
      // ignore
    }
    onNotify?.(isAr ? 'تم مسح سجل الترجمة' : 'Translation history cleared');
  };

  const glossaryMatches = useMemo(
    () => searchScientificGlossary(glossaryQuery, 'all', 40),
    [glossaryQuery]
  );

  return (
    <div dir={isAr ? 'rtl' : 'ltr'} className="max-w-3xl mx-auto px-3.5 sm:px-5 pb-24 space-y-4">
      {/* Header */}
      <div className="flex items-center gap-3 pt-1">
        <div className="w-11 h-11 rounded-2xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
          <Languages className="w-6 h-6" />
        </div>
        <div className="min-w-0">
          <h1 className="text-lg font-extrabold text-[var(--smax-text)] truncate">
            {isAr ? 'الترجمة' : 'Translation'}
          </h1>
          <p className="text-xs text-[var(--smax-text-muted)] truncate">
            {isAr
              ? 'الوضع الافتراضي، حزم بدون نت، القاموس العلمي، والسجل'
              : 'Default mode, offline packs, scientific glossary & history'}
          </p>
        </div>
      </div>

      {/* Default Mode & Language Card */}
      <section className="rounded-2xl border border-[var(--smax-border)] bg-[var(--smax-surface)] p-4 space-y-3.5 shadow-sm">
        <div className="space-y-1.5">
          <div className="text-xs font-bold text-[var(--smax-text-secondary)]">
            {isAr ? 'الوضع الافتراضي داخل القارئ' : 'Default mode in reader'}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => handleEngineChange('ai')}
              aria-pressed={engine === 'ai'}
              className={`min-h-11 px-3 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-2 transition cursor-pointer ${
                engine === 'ai'
                  ? 'bg-sky-600 text-white border-sky-600 shadow-sm'
                  : 'bg-[var(--smax-surface-subtle)] text-[var(--smax-text)] border-[var(--smax-border)]'
              }`}
            >
              <Globe className="w-4 h-4 shrink-0" />
              <span>{isAr ? 'بنت (سحابي دقيق)' : 'Online (Cloud AI)'}</span>
            </button>
            <button
              type="button"
              onClick={() => handleEngineChange('offline')}
              aria-pressed={engine === 'offline'}
              className={`min-h-11 px-3 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-2 transition cursor-pointer ${
                engine === 'offline'
                  ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                  : 'bg-[var(--smax-surface-subtle)] text-[var(--smax-text)] border-[var(--smax-border)]'
              }`}
            >
              <WifiOff className="w-4 h-4 shrink-0" />
              <span>{isAr ? 'بدون نت (محلي)' : 'Offline (Local)'}</span>
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="text-xs font-bold text-[var(--smax-text-secondary)]">
            {isAr ? 'لغة الترجمة الافتراضية' : 'Default target language'}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => handleLangChange('ar')}
              aria-pressed={targetLang === 'ar'}
              className={`h-10 rounded-xl border text-xs font-bold transition cursor-pointer ${
                targetLang === 'ar'
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-[var(--smax-surface-subtle)] text-[var(--smax-text)] border-[var(--smax-border)]'
              }`}
            >
              {isAr ? 'إلى العربية (EN → AR)' : 'To Arabic (EN → AR)'}
            </button>
            <button
              type="button"
              onClick={() => handleLangChange('en')}
              aria-pressed={targetLang === 'en'}
              className={`h-10 rounded-xl border text-xs font-bold transition cursor-pointer ${
                targetLang === 'en'
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-[var(--smax-surface-subtle)] text-[var(--smax-text)] border-[var(--smax-border)]'
              }`}
            >
              {isAr ? 'إلى الإنجليزية (AR → EN)' : 'To English (AR → EN)'}
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="text-xs font-bold text-[var(--smax-text-secondary)]">
            {isAr ? 'دقة الترجمة بدون نت' : 'Offline translation accuracy'}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => handleQualityModeChange('balanced')}
              aria-pressed={qualityMode === 'balanced'}
              className={`h-10 rounded-xl border text-xs font-bold transition cursor-pointer ${
                qualityMode === 'balanced'
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-[var(--smax-surface-subtle)] text-[var(--smax-text)] border-[var(--smax-border)]'
              }`}
            >
              {isAr ? 'متوازن (سريع)' : 'Balanced (Fast)'}
            </button>
            <button
              type="button"
              onClick={() => handleQualityModeChange('high')}
              aria-pressed={qualityMode === 'high'}
              className={`h-10 rounded-xl border text-xs font-bold transition cursor-pointer ${
                qualityMode === 'high'
                  ? 'bg-amber-600 text-white border-amber-600'
                  : 'bg-[var(--smax-surface-subtle)] text-[var(--smax-text)] border-[var(--smax-border)]'
              }`}
            >
              {isAr ? 'دقة عالية للمراجع' : 'High Accuracy'}
            </button>
          </div>
        </div>
      </section>

      {/* Sub-navigation Tabs */}
      <div className="flex items-center gap-1.5 p-1 rounded-2xl bg-[var(--smax-surface-subtle)] border border-[var(--smax-border)]">
        {(
          [
            { id: 'packs', label: isAr ? 'حزم بدون نت' : 'Offline Packs', icon: Download },
            { id: 'glossary', label: isAr ? 'القاموس العلمي' : 'Glossary', icon: BookOpen },
            { id: 'history', label: isAr ? 'السجل' : 'History', icon: Languages },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeSection === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveSection(tab.id)}
              className={`flex-1 h-10 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                active
                  ? 'bg-[var(--smax-surface)] text-[var(--smax-accent)] shadow-xs'
                  : 'text-[var(--smax-text-secondary)] hover:text-[var(--smax-text)]'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Offline Packs Section */}
      {activeSection === 'packs' && (
        <div className="space-y-3">
          {packError && (
            <div className="rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-200 flex items-center justify-between gap-2">
              <span>{packError}</span>
              <button
                type="button"
                onClick={() => setPackError(null)}
                className="p-1 cursor-pointer"
                aria-label={isAr ? 'إغلاق' : 'Dismiss'}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {legacyBytes > 0 && (
            <div className="rounded-2xl border border-amber-300/80 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <HardDrive className="w-5 h-5 text-amber-600 shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-bold text-amber-900 dark:text-amber-100">
                    {isAr ? 'ملفات ترجمة قديمة يمكن حذفها' : 'Legacy cache available to clean'}
                  </div>
                  <div className="text-[11px] text-amber-700 dark:text-amber-300">
                    {formatMb(legacyBytes)}
                  </div>
                </div>
              </div>
              <button
                type="button"
                disabled={cleaningLegacy}
                onClick={() => void handleCleanupLegacy()}
                className="h-9 px-3 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shrink-0 cursor-pointer disabled:opacity-60"
              >
                {cleaningLegacy ? (isAr ? 'جاري التنظيف...' : 'Cleaning...') : isAr ? 'تنظيف' : 'Clean'}
              </button>
            </div>
          )}

          {NEURAL_PACKS.map((pack) => {
            const installed = installedPacks.has(pack.id);
            const partial = partialBytes[pack.id] || 0;
            const isDownloading = activeDownload?.packId === pack.id;
            const isDeleting = deletingPackId === pack.id;
            const disableOther = Boolean(activeDownload && activeDownload.packId !== pack.id);

            return (
              <div
                key={pack.id}
                className="rounded-2xl border border-[var(--smax-border)] bg-[var(--smax-surface)] p-4 space-y-2.5 shadow-sm"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-bold text-[var(--smax-text)]">
                        {pack.labelAr}
                      </span>
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          pack.variant === 'extended'
                            ? 'bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {pack.variant === 'extended'
                          ? isAr
                            ? 'موسّعة • أدق'
                            : 'Extended'
                          : isAr
                            ? 'خفيفة'
                            : 'Compact'}
                      </span>
                      {installed && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                          <Check className="w-3 h-3" />
                          {isAr ? 'جاهزة' : 'Ready'}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[var(--smax-text-muted)]">
                      {pack.approxSizeLabel}
                      {!installed && partial > 0
                        ? isAr
                          ? ` • محفوظ مؤقتاً: ${formatMb(partial)}`
                          : ` • Partial: ${formatMb(partial)}`
                        : ''}
                    </p>
                    <p className="text-[11px] text-[var(--smax-text-secondary)] leading-relaxed">
                      {pack.subtitleAr}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {isDownloading ? (
                      <button
                        type="button"
                        onClick={() => cancelNeuralPackDownload()}
                        className="h-9 px-3 rounded-xl bg-rose-600 text-white text-xs font-bold cursor-pointer"
                      >
                        {isAr ? 'إلغاء' : 'Cancel'}
                      </button>
                    ) : installed ? (
                      <button
                        type="button"
                        disabled={isDeleting}
                        onClick={() => void handleDelete(pack.id)}
                        className="h-9 px-3 rounded-xl border border-rose-300 dark:border-rose-800 text-rose-600 dark:text-rose-300 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                      >
                        {isDeleting ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="w-3.5 h-3.5" />
                        )}
                        <span>{isAr ? 'حذف' : 'Delete'}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={disableOther}
                        onClick={() => void handleDownload(pack.id)}
                        className="h-9 px-3.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>
                          {partial > 0
                            ? isAr
                              ? 'متابعة'
                              : 'Resume'
                            : isAr
                              ? 'تنزيل'
                              : 'Download'}
                        </span>
                      </button>
                    )}
                  </div>
                </div>

                {isDownloading && activeDownload && (
                  <div className="space-y-1">
                    <div className="h-2 rounded-full bg-[var(--smax-surface-subtle)] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-sky-500 transition-all duration-150"
                        style={{ width: `${Math.max(3, Math.min(100, activeDownload.percent))}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-[var(--smax-text-muted)] tabular-nums">
                      <span>{activeDownload.status}</span>
                      <span>{Math.round(activeDownload.percent)}%</span>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Glossary Section */}
      {activeSection === 'glossary' && (
        <div className="space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-[var(--smax-text-muted)] absolute top-1/2 -translate-y-1/2 start-3.5 pointer-events-none" />
            <input
              type="search"
              value={glossaryQuery}
              onChange={(e) => setGlossaryQuery(e.target.value)}
              placeholder={isAr ? 'ابحث عن مصطلح علمي...' : 'Search scientific term...'}
              className="w-full h-11 ps-10 pe-4 rounded-2xl border border-[var(--smax-border)] bg-[var(--smax-surface)] text-sm text-[var(--smax-text)] outline-none focus:ring-2 focus:ring-sky-500/30"
            />
          </div>

          <div className="rounded-2xl border border-[var(--smax-border)] bg-[var(--smax-surface)] divide-y divide-[var(--smax-border)]/70 overflow-hidden">
            {glossaryMatches.length === 0 ? (
              <div className="p-6 text-center text-xs text-[var(--smax-text-muted)]">
                {isAr ? 'لا توجد مصطلحات مطابقة' : 'No matching terms'}
              </div>
            ) : (
              glossaryMatches.map((entry, idx) => (
                <div key={`${entry.en}-${idx}`} className="px-4 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0 select-text">
                    <div dir="ltr" className="text-xs font-bold text-[var(--smax-text)] truncate">
                      {entry.en}
                    </div>
                    <div className="text-xs text-sky-700 dark:text-sky-300 mt-0.5">{entry.ar}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      void copyTextSafely(`${entry.en} — ${entry.ar}`).then((ok) => {
                        if (ok) onNotify?.(isAr ? 'تم نسخ المصطلح' : 'Copied term');
                      });
                    }}
                    className="w-8 h-8 rounded-lg hover:bg-[var(--smax-surface-subtle)] inline-flex items-center justify-center text-[var(--smax-text-muted)] shrink-0 cursor-pointer"
                    aria-label={isAr ? 'نسخ' : 'Copy'}
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* History Section */}
      {activeSection === 'history' && (
        <div className="space-y-3">
          {history.length > 0 && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleClearHistory}
                className="h-9 px-3 rounded-xl border border-rose-300 dark:border-rose-800 text-rose-600 dark:text-rose-300 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{isAr ? 'مسح السجل' : 'Clear history'}</span>
              </button>
            </div>
          )}

          {history.length === 0 ? (
            <div className="rounded-2xl border border-[var(--smax-border)] bg-[var(--smax-surface)] p-8 text-center text-xs text-[var(--smax-text-muted)]">
              {isAr ? 'لا توجد ترجمات محفوظة في السجل بعد.' : 'No translation history yet.'}
            </div>
          ) : (
            history.map((item) => (
              <div
                key={item.id}
                className="rounded-2xl border border-[var(--smax-border)] bg-[var(--smax-surface)] p-4 space-y-2 select-text"
              >
                <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--smax-text-muted)]">
                  <span>
                    {item.page ? (isAr ? `صفحة ${item.page}` : `Page ${item.page}`) : ''}
                    {item.provider ? ` • ${item.provider}` : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      void copyTextSafely(item.translated).then((ok) => {
                        if (!ok) return;
                        setCopiedId(item.id);
                        window.setTimeout(() => setCopiedId((prev) => (prev === item.id ? null : prev)), 1500);
                      });
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-[var(--smax-surface-subtle)] cursor-pointer"
                  >
                    {copiedId === item.id ? (
                      <Check className="w-3.5 h-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedId === item.id ? (isAr ? 'نُسخ' : 'Copied') : isAr ? 'نسخ' : 'Copy'}</span>
                  </button>
                </div>
                <p dir="auto" className="text-xs text-[var(--smax-text-muted)] line-clamp-3 select-text">
                  {item.source}
                </p>
                <p dir={item.targetLang === 'ar' ? 'rtl' : 'ltr'} className="text-sm text-[var(--smax-text)] whitespace-pre-wrap select-text">
                  {item.translated}
                </p>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};
