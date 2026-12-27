import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Crown,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Image as ImageIcon,
  KeyRound,
  Loader2,
  Plus,
  Power,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wrench,
  X,
  AlertTriangle,
} from 'lucide-react';
import {
  BYOK_PROVIDER_LIST,
  BYOK_PROVIDER_PRESETS,
  MAX_BYOK_KEYS,
  clearByokConfig,
  detectProviderFromApiKey,
  getModelCapabilities,
  loadByokConfig,
  loadByokKeys,
  moveByokKey,
  normalizeByokBaseUrl,
  removeByokKey,
  sanitizeApiKey,
  stripGeminiModelsPrefix,
  toggleByokKeyEnabled,
  upsertByokKey,
  type AiQuotaStatus,
  type ByokConfig,
  type ByokKeyItem,
  type ByokProviderId,
} from '../core/byokProviders.ts';
import { unifiedAiService } from '../core/unifiedAiService.ts';

interface ByokKeyManagerPanelProps {
  language: 'ar' | 'en';
  onSaved?: (config: ByokConfig) => void;
  onCleared?: () => void;
  onNotify?: (msg: string) => void;
}

export const ByokKeyManagerPanel: React.FC<ByokKeyManagerPanelProps> = ({
  language,
  onSaved,
  onCleared,
  onNotify,
}) => {
  const isAr = language === 'ar';
  const initialKeys = useMemo(() => loadByokKeys(), []);
  const existing = useMemo(() => initialKeys.find((k) => k.enabled) ?? null, [initialKeys]);

  const [savedKeys, setSavedKeys] = useState<ByokKeyItem[]>(initialKeys);
  const [provider, setProvider] = useState<ByokProviderId>('gemini');
  const [apiKey, setApiKey] = useState<string>('');
  const [keyLabel, setKeyLabel] = useState<string>('');
  const [baseUrl, setBaseUrl] = useState<string>('');
  const [model, setModel] = useState<string>('');
  const [discoveredModels, setDiscoveredModels] = useState<string[]>([]);
  const [showKey, setShowKey] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [autoDetectedNote, setAutoDetectedNote] = useState<string | null>(null);
  const [inlineKeyError, setInlineKeyError] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [lastConnectionMode, setLastConnectionMode] = useState<'proxy' | 'direct' | null>(null);
  const [feedback, setFeedback] = useState<{
    kind: 'ok' | 'err';
    warn?: boolean;
    text: string;
    details?: string;
    testedModel?: string;
    testedUrl?: string;
  } | null>(null);
  const [savedConfig, setSavedConfig] = useState<ByokConfig | null>(existing);

  const preset = BYOK_PROVIDER_PRESETS[provider];
  const enabledKeysCount = savedKeys.filter((k) => k.enabled).length;
  const displayModel =
    savedConfig && savedConfig.provider === provider && savedConfig.model
      ? savedConfig.model
      : model || preset.defaultModel;
  const activeCaps = getModelCapabilities(
    savedConfig?.provider ?? provider,
    savedConfig?.model ?? displayModel
  );

  function applyProviderSelection(nextId: ByokProviderId, clearCustomOverrides = true) {
    const nextPreset = BYOK_PROVIDER_PRESETS[nextId];
    setProvider(nextId);
    if (clearCustomOverrides) {
      setBaseUrl(nextPreset.defaultBaseUrl);
      setModel('');
      setDiscoveredModels([]);
    }
    setFeedback(null);
  }

  function handleKeyChange(rawNext: string) {
    setApiKey(rawNext);
    setFeedback(null);
    const trimmedCheck = rawNext.replace(/[\s\u200B-\u200D\uFEFF]+/g, '');
    if (!trimmedCheck) {
      setInlineKeyError(null);
      setAutoDetectedNote(null);
      return;
    }
    if (/^gen-lang-client-/i.test(trimmedCheck)) {
      const check = sanitizeApiKey(trimmedCheck, language);
      setInlineKeyError(check.ok ? null : check.message);
      setAutoDetectedNote(null);
      return;
    }
    setInlineKeyError(null);
    const detected = detectProviderFromApiKey(trimmedCheck);
    if (detected) {
      if (detected !== provider) {
        applyProviderSelection(detected, true);
      }
      setAutoDetectedNote(
        isAr
          ? `تم اكتشاف المزوّد تلقائياً: ${BYOK_PROVIDER_PRESETS[detected].labelAr}`
          : `Auto-detected provider: ${BYOK_PROVIDER_PRESETS[detected].labelEn}`
      );
    } else {
      setAutoDetectedNote(
        trimmedCheck.startsWith('sk-')
          ? isAr
            ? `مفتاح يبدأ بـ sk- — المزوّد المحدد حالياً: ${BYOK_PROVIDER_PRESETS[provider].shortLabel} (يمكن تغييره من الإعدادات المتقدمة)`
            : `sk- key detected — using ${BYOK_PROVIDER_PRESETS[provider].shortLabel} (change in Advanced settings)`
          : null
      );
    }
  }

  async function handleTestAndSave() {
    const keyCheck = sanitizeApiKey(apiKey, language);
    if (!keyCheck.ok) {
      setInlineKeyError(keyCheck.errorKind === 'project_id' ? keyCheck.message : null);
      setFeedback({ kind: 'err', text: keyCheck.message });
      return;
    }
    setInlineKeyError(null);

    const detected = detectProviderFromApiKey(keyCheck.key);
    const resolvedProvider: ByokProviderId = detected ?? provider;
    const resolvedPreset = BYOK_PROVIDER_PRESETS[resolvedProvider];

    // Normalize Base URL & model only if user supplied custom values in Advanced settings
    const normalizedBase =
      baseUrl.trim() && resolvedProvider === provider
        ? normalizeByokBaseUrl(resolvedProvider, baseUrl)
        : resolvedPreset.defaultBaseUrl;
    const cleanedModel =
      model.trim() && resolvedProvider === provider
        ? resolvedProvider === 'gemini'
          ? stripGeminiModelsPrefix(model)
          : model.trim()
        : '';

    setTesting(true);
    setFeedback(null);
    try {
      const result = await unifiedAiService.testByokConnectionClient(
        {
          provider: resolvedProvider,
          apiKey: keyCheck.key,
          baseUrl: normalizedBase || undefined,
          model: cleanedModel || undefined,
        },
        language
      );

      if (!result.ok) {
        setFeedback({
          kind: 'err',
          text: result.message,
          details: result.details,
          testedModel: result.testedModel,
          testedUrl: result.testedUrl,
        });
        return;
      }

      const savedRes = upsertByokKey({
        provider: result.provider,
        apiKey: keyCheck.key,
        label: keyLabel.trim() || undefined,
        baseUrl: result.baseUrl,
        model: result.model,
        availableModels: result.availableModels,
      });

      if (!savedRes.ok) {
        setFeedback({
          kind: 'err',
          text: isAr
            ? 'نجح الاتصال لكن تعذر حفظ المفتاح محلياً على المتصفح.'
            : 'Connected, but failed to save key in local storage.',
        });
        return;
      }

      const loaded = loadByokConfig();
      setSavedKeys(savedRes.items);
      setApiKey('');
      setKeyLabel('');
      setBaseUrl('');
      setModel('');
      setDiscoveredModels(result.availableModels);
      setSavedConfig(loaded);
      setLastConnectionMode(result.connectionMode);
      setAutoDetectedNote(null);
      setFeedback({
        kind: 'ok',
        warn: Boolean(result.savedDespiteOverload),
        text: isAr
          ? `تم الحفظ (${savedRes.items.length}/${MAX_BYOK_KEYS})`
          : `Saved (${savedRes.items.length}/${MAX_BYOK_KEYS})`,
      });

      const finalPreset = BYOK_PROVIDER_PRESETS[result.provider];
      onNotify?.(
        isAr
          ? `تمت إضافة مفتاح (${finalPreset.shortLabel}: ${result.model})`
          : `Key added (${finalPreset.shortLabel}: ${result.model})`
      );
      if (loaded) onSaved?.(loaded);
    } finally {
      setTesting(false);
    }
  }

  function handleMoveKey(id: string, dir: 'up' | 'down') {
    const next = moveByokKey(id, dir);
    setSavedKeys(next);
    const active = loadByokConfig();
    setSavedConfig(active);
    if (active) onSaved?.(active);
  }

  function handleToggleKey(id: string, enabled: boolean) {
    const next = toggleByokKeyEnabled(id, enabled);
    setSavedKeys(next);
    const active = loadByokConfig();
    setSavedConfig(active);
    if (active) onSaved?.(active);
    else onCleared?.();
  }

  function handleDeleteSingleKey(id: string) {
    const next = removeByokKey(id);
    setSavedKeys(next);
    const active = loadByokConfig();
    setSavedConfig(active);
    if (active) onSaved?.(active);
    else onCleared?.();
    onNotify?.(isAr ? 'تم حذف المفتاح من القائمة' : 'Key removed');
  }

  function handleClear() {
    clearByokConfig();
    setSavedKeys([]);
    setSavedConfig(null);
    setApiKey('');
    setKeyLabel('');
    setBaseUrl('');
    setModel('');
    setDiscoveredModels([]);
    setProvider('gemini');
    setAutoDetectedNote(null);
    setInlineKeyError(null);
    setLastConnectionMode(null);
    setFeedback({
      kind: 'ok',
      text: isAr
        ? 'تم حذف جميع مفاتيحك الخاصة والعودة إلى وضع التطبيق.'
        : 'All keys removed. Switched back to app mode.',
    });
    onNotify?.(isAr ? 'تم حذف المفاتيح والعودة لوضع التطبيق' : 'Returned to app mode');
    onCleared?.();
  }

  const chipModels = discoveredModels.length > 0 ? discoveredModels.slice(0, 12) : preset.suggestedModels;

  return (
    <div className="space-y-3.5 text-xs">
      {/* Privacy note */}
      <div className="rounded-xl border border-emerald-200/80 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/30 px-3 py-2 flex items-center gap-2 text-[11px] font-medium text-emerald-900 dark:text-emerald-100">
        <ShieldCheck className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
        <span>
          {isAr
            ? `حتى ${MAX_BYOK_KEYS} مفاتيح · تبديل تلقائي · حفظ محلي فقط`
            : `Up to ${MAX_BYOK_KEYS} keys · Auto-failover · Local only`}
        </span>
      </div>

      {/* Saved Multi-Key List */}
      {savedKeys.length > 0 && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-slate-800 dark:text-slate-100">
              {isAr
                ? `المفاتيح (${enabledKeysCount}/${savedKeys.length})`
                : `Keys (${enabledKeysCount}/${savedKeys.length})`}
            </span>
            <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
              {isAr ? 'تبديل تلقائي' : 'Auto-failover'}
            </span>
          </div>
          <div className="space-y-1.5">
            {savedKeys.map((item, idx) => {
              const pInfo = BYOK_PROVIDER_PRESETS[item.provider];
              const masked =
                item.apiKey.length > 8
                  ? `••••${item.apiKey.slice(-4)}`
                  : '••••';
              return (
                <div
                  key={item.id}
                  className={`flex items-center gap-2 p-2 rounded-lg border transition-colors ${
                    item.enabled
                      ? 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700/80'
                      : 'bg-slate-100/70 dark:bg-slate-900/40 border-slate-200/60 dark:border-slate-800 opacity-65'
                  }`}
                >
                  <span className="w-6 h-6 rounded-md bg-sky-100 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 text-[10px] font-bold flex items-center justify-center shrink-0 tabular-nums">
                    {idx + 1}
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="text-[11px] font-bold text-slate-900 dark:text-slate-100 truncate">
                      {item.label || pInfo.shortLabel}{' '}
                      <span className="font-mono font-normal text-slate-500" dir="ltr">
                        ({masked})
                      </span>
                    </div>
                    <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 truncate" dir="ltr">
                      {pInfo.shortLabel} · {item.model}
                    </div>
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => handleMoveKey(item.id, 'up')}
                      title={isAr ? 'تقديم الأولوية' : 'Move up'}
                      className="w-7 h-7 rounded-md inline-flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === savedKeys.length - 1}
                      onClick={() => handleMoveKey(item.id, 'down')}
                      title={isAr ? 'تأخير الأولوية' : 'Move down'}
                      className="w-7 h-7 rounded-md inline-flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleKey(item.id, !item.enabled)}
                      title={item.enabled ? (isAr ? 'إيقاف مؤقت' : 'Disable') : isAr ? 'تفعيل' : 'Enable'}
                      className={`w-7 h-7 rounded-md inline-flex items-center justify-center cursor-pointer ${
                        item.enabled
                          ? 'text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                          : 'text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Power className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteSingleKey(item.id)}
                      title={isAr ? 'حذف هذا المفتاح' : 'Delete key'}
                      className="w-7 h-7 rounded-md inline-flex items-center justify-center text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Quick key guide links */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
          {isAr ? 'احصل على مفتاح:' : 'Get a key:'}
        </span>
        {(['gemini', 'groq', 'openrouter'] as const).map((id) => {
          const p = BYOK_PROVIDER_PRESETS[id];
          if (!p.keyGuideUrl) return null;
          return (
            <a
              key={id}
              href={p.keyGuideUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-9 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sky-700 dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/40 font-semibold text-[11px]"
            >
              <span>{p.shortLabel}</span>
              <ExternalLink className="w-3 h-3 shrink-0" />
            </a>
          );
        })}
      </div>

      {/* Primary API Key Input (only required field) */}
      <div className="space-y-2">
        <label htmlFor="smax-byok-key-input" className="font-bold text-slate-800 dark:text-slate-200 block text-xs">
          {savedKeys.length > 0
            ? isAr
              ? 'إضافة مفتاح إضافي (احتياطي)'
              : 'Add another API Key (backup)'
            : isAr
              ? 'مفتاح API الخاص بك'
              : 'Your API Key'}
        </label>
        <input
          type="text"
          maxLength={40}
          value={keyLabel}
          onChange={(e) => setKeyLabel(e.target.value)}
          placeholder={isAr ? 'اسم اختياري (مثال: مفتاحي الثاني / حساب الجامعة)' : 'Optional label (e.g. Backup key)'}
          className="w-full min-h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
        />
        <div className="relative flex items-center">
          <input
            id="smax-byok-key-input"
            type={showKey ? 'text' : 'password'}
            dir="ltr"
            autoComplete="off"
            spellCheck={false}
            value={apiKey}
            onChange={(e) => handleKeyChange(e.target.value)}
            placeholder={isAr ? 'AIza... أو gsk_... أو sk-...' : 'AIza..., gsk_..., or sk-...'}
            className={`w-full min-h-12 ps-3.5 pe-12 rounded-xl border bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 font-mono transition-colors ${
              inlineKeyError
                ? 'border-rose-500 dark:border-rose-500'
                : 'border-slate-300 dark:border-slate-700 focus:border-sky-500'
            }`}
          />
          <button
            type="button"
            onClick={() => setShowKey((v) => !v)}
            aria-label={showKey ? (isAr ? 'إخفاء المفتاح' : 'Hide key') : isAr ? 'إظهار المفتاح' : 'Show key'}
            className="min-h-11 min-w-11 absolute end-0.5 inline-flex items-center justify-center text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
          >
            {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>
        {inlineKeyError && (
          <p className="text-[11px] font-semibold text-rose-700 dark:text-rose-400 leading-relaxed">
            {inlineKeyError}
          </p>
        )}
        {!inlineKeyError && autoDetectedNote && (
          <p className="text-[11px] font-semibold text-sky-700 dark:text-sky-400 leading-relaxed">
            {autoDetectedNote}
          </p>
        )}
      </div>

      {/* Primary Action Button */}
      <div className="flex flex-col gap-2">
        <button
          type="button"
          disabled={testing}
          onClick={() => void handleTestAndSave()}
          className="w-full min-h-12 px-4 py-3 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
        >
          {testing ? (
            <Loader2 className="w-4 h-4 animate-spin shrink-0" />
          ) : savedKeys.length > 0 ? (
            <Plus className="w-4 h-4 shrink-0" />
          ) : (
            <KeyRound className="w-4 h-4 shrink-0" />
          )}
          <span>
            {testing
              ? isAr
                ? 'جارٍ الاكتشاف والاختبار التلقائي...'
                : 'Auto-detecting & testing...'
              : savedKeys.length > 0
                ? isAr
                  ? 'اختبار وإضافة المفتاح للقائمة'
                  : 'Test & Add Key to Pool'
                : isAr
                  ? 'اختبار تلقائي وحفظ'
                  : 'Auto-Test & Save'}
          </span>
        </button>

        {savedKeys.length > 0 && (
          <button
            type="button"
            disabled={testing}
            onClick={handleClear}
            className="w-full min-h-10 px-4 py-2 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 hover:bg-rose-100 dark:hover:bg-rose-950/50 text-rose-700 dark:text-rose-300 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Trash2 className="w-4 h-4 shrink-0" />
            <span>
              {isAr ? 'حذف جميع المفاتيح والعودة لوضع التطبيق' : 'Remove All Keys & Return to App Mode'}
            </span>
          </button>
        )}
      </div>

      {/* Feedback Banner (Success / Verified Overload Warning / Detailed Diagnosis) */}
      {feedback && (
        <div
          role="status"
          className={`rounded-xl p-3 space-y-1.5 text-xs leading-relaxed border overflow-hidden ${
            feedback.kind === 'ok'
              ? feedback.warn
                ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-950 dark:text-amber-100'
                : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-100'
              : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-100'
          }`}
        >
          <div className="flex items-start gap-2 min-w-0">
            {feedback.kind === 'ok' ? (
              feedback.warn ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
              ) : (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
              )
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
            )}
            <span className="font-semibold min-w-0 flex-1 break-words [overflow-wrap:anywhere]">
              {feedback.text}
            </span>
          </div>
          {feedback.kind === 'err' && (feedback.testedModel || feedback.testedUrl) && (
            <div
              dir="ltr"
              className="text-[11px] font-mono bg-white/70 dark:bg-slate-900/60 border border-rose-200/70 dark:border-rose-800/60 rounded-lg px-2.5 py-1.5 break-all text-rose-800 dark:text-rose-200"
            >
              {feedback.testedModel ? `Model: ${feedback.testedModel}` : ''}
              {feedback.testedModel && feedback.testedUrl ? ' | ' : ''}
              {feedback.testedUrl ? `URL: ${feedback.testedUrl}` : ''}
            </div>
          )}
          {feedback.kind === 'err' &&
            feedback.details &&
            feedback.details.trim() !== feedback.text.trim() && (
              <div className="space-y-0.5 min-w-0">
                <span className="text-[10px] font-bold text-rose-700 dark:text-rose-300">
                  {isAr ? 'تفاصيل رد المزوّد:' : 'Provider response:'}
                </span>
                <p
                  dir="ltr"
                  className="text-[11px] font-mono bg-white/70 dark:bg-slate-900/60 border border-rose-200/70 dark:border-rose-800/60 rounded-lg px-2.5 py-1.5 break-words [overflow-wrap:anywhere] text-slate-700 dark:text-slate-300"
                >
                  {feedback.details}
                </p>
              </div>
            )}
        </div>
      )}

      {/* Saved / Active Model Summary Card */}
      {savedConfig && (
        <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/90 dark:border-slate-800 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {isAr ? 'المفتاح المفعّل حالياً:' : 'Active key:'}
              </div>
              <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate" dir="ltr">
                {BYOK_PROVIDER_PRESETS[savedConfig.provider].shortLabel} — {savedConfig.model}
              </div>
            </div>
            {lastConnectionMode && (
              <span className="text-[10px] font-semibold px-2 py-1 rounded-lg bg-sky-100/80 dark:bg-sky-950/60 text-sky-800 dark:text-sky-200 shrink-0">
                {lastConnectionMode === 'direct'
                  ? isAr
                    ? 'اتصال مباشر'
                    : 'Direct'
                  : isAr
                    ? 'عبر الخادم الوسيط'
                    : 'Via proxy'}
              </span>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-100/80 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 text-[11px] font-semibold">
              <Sparkles className="w-3 h-3" />
              {isAr ? 'نصوص' : 'Text'}
            </span>
            <span
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold ${
                activeCaps.supportsImages
                  ? 'bg-emerald-100/80 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200'
                  : 'bg-slate-200/70 dark:bg-slate-800 text-slate-500 dark:text-slate-400 line-through'
              }`}
            >
              <ImageIcon className="w-3 h-3" />
              {isAr ? 'صور' : 'Images'}
            </span>
            <span
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold ${
                activeCaps.supportsPdf
                  ? 'bg-emerald-100/80 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200'
                  : 'bg-slate-200/70 dark:bg-slate-800 text-slate-500 dark:text-slate-400 line-through'
              }`}
            >
              <FileText className="w-3 h-3" />
              PDF
            </span>
            <span
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold ${
                activeCaps.supportsTools
                  ? 'bg-emerald-100/80 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200'
                  : 'bg-slate-200/70 dark:bg-slate-800 text-slate-500 dark:text-slate-400 line-through'
              }`}
            >
              <Wrench className="w-3 h-3" />
              {isAr ? 'أوامر' : 'Tools'}
            </span>
          </div>
        </div>
      )}

      {/* Collapsed-by-default Advanced Settings */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        <button
          type="button"
          onClick={() => setAdvancedOpen((v) => !v)}
          aria-expanded={advancedOpen}
          className="w-full min-h-11 px-3.5 py-2.5 bg-slate-50 dark:bg-slate-900/70 hover:bg-slate-100 dark:hover:bg-slate-800/80 flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
        >
          <span>{isAr ? 'إعدادات متقدمة (اختيارية)' : 'Advanced settings (optional)'}</span>
          {advancedOpen ? (
            <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
          )}
        </button>

        {advancedOpen && (
          <div className="p-3.5 space-y-3 bg-white dark:bg-slate-950/60 border-t border-slate-200 dark:border-slate-800">
            <label className="block space-y-1.5">
              <span className="font-bold text-slate-700 dark:text-slate-300">
                {isAr ? 'المزوّد' : 'Provider'}
              </span>
              <select
                value={provider}
                onChange={(e) => {
                  setAutoDetectedNote(null);
                  applyProviderSelection(e.target.value as ByokProviderId, true);
                }}
                className="w-full min-h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
              >
                {BYOK_PROVIDER_LIST.map((p) => (
                  <option key={p.id} value={p.id}>
                    {isAr ? p.labelAr : p.labelEn}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1.5">
              <span className="font-bold text-slate-700 dark:text-slate-300">
                {isAr ? 'رابط الأساس (Base URL)' : 'Base URL'}
              </span>
              <input
                type="url"
                dir="ltr"
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                placeholder={preset.defaultBaseUrl || 'https://api.example.com/v1'}
                className="w-full min-h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono text-slate-900 dark:text-slate-100"
              />
            </label>

            <div className="space-y-1.5">
              <label htmlFor="smax-byok-model-input" className="font-bold text-slate-700 dark:text-slate-300 block">
                {isAr ? 'اسم النموذج (اختياري — يُكتشف تلقائياً)' : 'Model ID (optional — auto-detected)'}
              </label>
              <input
                id="smax-byok-model-input"
                type="text"
                dir="ltr"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder={preset.defaultModel || 'auto'}
                className="w-full min-h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono text-slate-900 dark:text-slate-100"
              />
              {chipModels.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {chipModels.map((m) => (
                    <button
                      key={m}
                      type="button"
                      dir="ltr"
                      onClick={() => setModel(m)}
                      className={`min-h-8 px-2.5 py-1 rounded-lg border text-[11px] font-mono cursor-pointer transition-colors ${
                        model === m
                          ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 font-semibold'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

interface AiQuotaAndKeySheetProps {
  open: boolean;
  initialView?: 'overview' | 'byok';
  language: 'ar' | 'en';
  quota: AiQuotaStatus | null;
  quotaExceededReason?: string | null;
  onClose: () => void;
  onByokChanged?: (config: ByokConfig | null) => void;
  onNotify?: (msg: string) => void;
}

export const AiQuotaAndKeySheet: React.FC<AiQuotaAndKeySheetProps> = ({
  open,
  initialView = 'overview',
  language,
  quota,
  quotaExceededReason,
  onClose,
  onByokChanged,
  onNotify,
}) => {
  const isAr = language === 'ar';
  const [view, setView] = useState<'overview' | 'byok'>(initialView);
  const [upgradeNotice, setUpgradeNotice] = useState<string | null>(null);
  const [activeByok, setActiveByok] = useState<ByokConfig | null>(() => loadByokConfig());

  useEffect(() => {
    if (open) {
      setView(initialView);
      setUpgradeNotice(null);
      setActiveByok(loadByokConfig());
    }
  }, [open, initialView]);

  if (!open) return null;

  const sheet = (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={isAr ? 'إدارة الحصة ومفاتيح الذكاء الاصطناعي' : 'AI Quota & Keys'}
    >
      <div
        dir={isAr ? 'rtl' : 'ltr'}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg max-h-[88dvh] overflow-y-auto rounded-t-3xl bg-white dark:bg-slate-900 border-t border-x border-slate-200 dark:border-slate-800 shadow-2xl px-4 pt-2.5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] space-y-4"
      >
        {/* Drag handle */}
        <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto" />

        {/* Header */}
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {view === 'byok'
                ? isAr
                  ? 'مفتاحك الخاص (BYOK)'
                  : 'Your API Key (BYOK)'
                : isAr
                  ? 'الباقات ومفاتيح الذكاء الاصطناعي'
                  : 'AI Plans & Keys'}
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {view === 'byok'
                ? isAr
                  ? 'يعمل مباشرة دون حدود التطبيق اليومية'
                  : 'Direct access with no daily app limits'
                : isAr
                  ? 'اختر الطريقة الأنسب للمتابعة — رسالتك محفوظة في مربع الإدخال'
                  : 'Choose how to continue — your draft stays intact'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isAr ? 'إغلاق' : 'Close'}
            className="min-w-11 min-h-11 inline-flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Switch Tabs */}
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-slate-100 dark:bg-slate-950">
          <button
            type="button"
            onClick={() => setView('overview')}
            className={`min-h-11 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
              view === 'overview'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            {isAr ? 'الوضع المجاني / Pro' : 'Free / Pro'}
          </button>
          <button
            type="button"
            onClick={() => setView('byok')}
            className={`min-h-11 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
              view === 'byok'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            {isAr ? 'مفتاحك الخاص (BYOK)' : 'Your Key (BYOK)'}
          </button>
        </div>

        {view === 'overview' ? (
          <div className="space-y-3">
            {/* Optional Quota Exceeded Callout */}
            {quotaExceededReason && (
              <div className="rounded-2xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-3 flex items-start gap-2.5 text-xs text-amber-950 dark:text-amber-100 leading-relaxed">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                <span>{quotaExceededReason}</span>
              </div>
            )}

            {/* Current Daily Status */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5 space-y-2">
              <div className="flex items-center justify-between text-xs font-bold text-slate-800 dark:text-slate-100">
                <span>
                  {activeByok
                    ? isAr
                      ? 'الوضع الحالي: مفتاحك الخاص'
                      : 'Active Mode: Your Own Key'
                    : quota?.isPro
                      ? isAr
                        ? 'الوضع الحالي: الباقة المدفوعة (Pro)'
                        : 'Active Mode: Pro Plan'
                      : isAr
                        ? 'الحصة اليومية المجانية'
                        : 'Daily Free Quota'}
                </span>
                {activeByok && (
                  <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                    {BYOK_PROVIDER_PRESETS[activeByok.provider].shortLabel}
                  </span>
                )}
              </div>
              {!activeByok && quota && (
                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-2.5 space-y-1">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                      {isAr ? 'الرسائل النصية' : 'Text messages'}
                    </span>
                    <span className="font-bold text-sm text-slate-900 dark:text-slate-100 tabular-nums">
                      {quota.text.remaining} / {quota.text.limit}
                    </span>
                  </div>
                  <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-2.5 space-y-1">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                      {isAr ? 'الوسائط والأوامر' : 'Media & Actions'}
                    </span>
                    <span className="font-bold text-sm text-slate-900 dark:text-slate-100 tabular-nums">
                      {quota.media.remaining} / {quota.media.limit}
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Option A: Pro Plan Card */}
            <div className="rounded-2xl border-2 border-sky-500/70 dark:border-sky-500/60 bg-gradient-to-b from-sky-50/80 to-white dark:from-sky-950/35 dark:to-slate-900 p-4 space-y-3">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-sky-600 text-white flex items-center justify-center shrink-0">
                  <Crown className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {isAr ? 'الترقية للباقة المدفوعة (Pro)' : 'Upgrade to Pro'}
                  </h3>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400">
                    {isAr ? 'بدون أي إعداد مفاتيح أو حدود يومية ضيقة' : 'Zero key setup with expanded daily limits'}
                  </p>
                </div>
              </div>
              <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-200">
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                  <span>{isAr ? 'استخدام يومي موسّع للمحادثات النصية' : 'Expanded daily chat allowance'}</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                  <span>{isAr ? 'دعم كامل للصور وملفات PDF والصوت والأوامر' : 'Full images, PDFs, audio & app tools'}</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                  <span>{isAr ? 'تبديل تلقائي بين مفاتيح التطبيق دون انقطاع' : 'Seamless auto-failover across app keys'}</span>
                </li>
              </ul>
              <button
                type="button"
                onClick={() =>
                  setUpgradeNotice(
                    isAr
                      ? 'زر الترقية جاهز للربط ببوابة الدفع أو فوترة المتجر فور تفعيلها من إدارة التطبيق.'
                      : 'Upgrade flow is ready to connect to your payment gateway or store billing.'
                  )
                }
                className="w-full min-h-11 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Crown className="w-4 h-4" />
                <span>{isAr ? 'ترقية إلى Pro' : 'Upgrade to Pro'}</span>
              </button>
              {upgradeNotice && (
                <p className="text-[11px] font-medium text-sky-800 dark:text-sky-300 bg-sky-100/70 dark:bg-sky-950/60 rounded-xl px-3 py-2 leading-relaxed">
                  {upgradeNotice}
                </p>
              )}
            </div>

            {/* Option B: BYOK Card */}
            <button
              type="button"
              onClick={() => setView('byok')}
              className="w-full min-h-14 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/80 p-3.5 flex items-center justify-between gap-3 text-start cursor-pointer transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <KeyRound className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {isAr ? 'إضافة مفتاحك الخاص (BYOK)' : 'Add Your Own Key (BYOK)'}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {isAr
                      ? 'Gemini • Groq • OpenRouter • OpenAI • Claude • مخصّص'
                      : 'Gemini • Groq • OpenRouter • OpenAI • Claude • Custom'}
                  </div>
                </div>
              </div>
              <Sparkles className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            </button>
          </div>
        ) : (
          <ByokKeyManagerPanel
            language={language}
            onNotify={onNotify}
            onSaved={(cfg) => {
              setActiveByok(cfg);
              onByokChanged?.(cfg);
            }}
            onCleared={() => {
              setActiveByok(null);
              onByokChanged?.(null);
            }}
          />
        )}
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(sheet, document.body) : sheet;
};
