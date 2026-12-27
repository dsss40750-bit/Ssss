import type {
  ActivePdfContext,
  AiExecutedAction,
  DocumentMeta,
  ExamItem,
  Flashcard,
  LectureItem,
  SemesterItem,
  StudyPlanItem,
  Subject,
  TaskItem,
} from '../contract/types.ts';
import { buildGlossaryPromptInstruction } from './scientificGlossary.ts';
import {
  buildExecutionSummaryReport,
  executeWorkspaceActionCalls,
  executeWorkspaceActionCallsDetailed,
  extractPendingDeletions,
  extractPendingLectureConflicts,
  formatHijriDateForPrompt,
  loadTasksTabPlannerState,
  undoLastWorkspaceAction,
  type AiExecutionReport,
  type PendingDeletionItem,
  type PendingLectureConflict,
  type PlannerPersistedState,
  type UnifiedAiToolCall,
  type UnifiedAiToolName,
  type UnifiedWorkspaceHandlers,
} from './aiWorkspaceExecutor.ts';
import { formatWorkspaceSummaryForSystemPrompt } from './aiChatMemory.ts';
import { getCloudAuthHeaders } from './cloudAuth.ts';
import { resolveApiUrl } from './apiConfig.ts';
import { saveTranslationMemory, translateOfflineLocal } from './offlineTranslator.ts';
import {
  BYOK_PROVIDER_PRESETS,
  buildByokHeaders,
  buildByokPoolHeaders,
  detectProviderFromApiKey,
  diagnoseByokError,
  discoverAndTestByokDirectBrowser,
  extractFirstErrorLine,
  getModelCapabilities,
  getUnsupportedMediaWarning,
  isImageOrNonChatModel,
  loadByokConfig,
  loadByokKeys,
  normalizeByokBaseUrl,
  sanitizeApiKey,
  stripGeminiModelsPrefix,
  type AiErrorDiagnostics,
  type AiQuotaStatus,
  type ByokConfig,
  type ByokProviderId,
  type ByokTestResult,
} from './byokProviders.ts';

export type {
  AiExecutionReport,
  PendingDeletionItem,
  PendingLectureConflict,
  PlannerPersistedState,
  UnifiedAiToolCall,
  UnifiedAiToolName,
  UnifiedWorkspaceHandlers,
};

export {
  buildExecutionSummaryReport,
  executeWorkspaceActionCallsDetailed,
  extractPendingDeletions,
  extractPendingLectureConflicts,
  loadTasksTabPlannerState,
  undoLastWorkspaceAction,
};

export type OpenPageAiMode = 'ask' | 'summarize' | 'explain' | 'flashcards';

export interface OpenPageAiResponse {
  answer: string;
  pageNumber: number;
  cards?: Array<{ front: string; back: string; page: number }>;
  disclaimers?: string[];
  modelUsed?: string;
}

export type AiErrorKind = 'quota' | 'offline' | 'invalid_key' | 'busy' | 'timeout' | 'other';

export type AiClientResult<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      message: string;
      offline?: boolean;
      status?: number;
      errorCode?: AiErrorKind;
      quotaExceeded?: boolean;
      quota?: AiQuotaStatus;
      unsupportedMedia?: boolean;
      diagnostics?: AiErrorDiagnostics;
    };

export interface ExtractedSchedulePayload {
  summary: string;
  semesters: Array<{
    name: string;
    startDate: string;
    endDate: string;
    breakStartDate?: string | null;
    breakEndDate?: string | null;
    breakLabel?: string;
  }>;
  subjects: Array<{
    name: string;
    instructor?: string;
  }>;
  exams: Array<{
    subjectName: string;
    examDate: string;
    examTime: string;
    difficulty: 'easy' | 'medium' | 'hard';
    notes?: string;
  }>;
  sessions: Array<{
    title: string;
    subjectName: string;
    dueDate: string;
    scheduledTime: string;
    durationMinutes: number;
    priority: 'high' | 'medium' | 'low';
  }>;
}

export interface StudentWorkspaceSnapshot {
  todayDate: string;
  tomorrowDate: string;
  todayHijri: string;
  tomorrowHijri: string;
  todayWeekdayAr: string;
  todayWeekdayEn: string;
  tomorrowWeekdayAr: string;
  tomorrowWeekdayEn: string;
  activeSemester?: {
    name: string;
    startDate: string;
    endDate: string;
    breakStartDate?: string | null;
    breakEndDate?: string | null;
    breakLabel?: string;
  } | null;
  activeStudyPlan?: {
    id?: string;
    name: string;
    startDate: string;
    endDate: string;
    weeklyOffDays: number[];
  } | null;
  studyPlans?: Array<{
    id: string;
    title: string;
    startDate: string;
    endDate: string;
    weeklyOffDays: number[];
    active: boolean;
    lectureCount?: number;
    subjectNames?: string[];
  }>;
  subjects: Array<{
    id?: string;
    name: string;
    instructor?: string;
    progress?: number;
  }>;
  lectures: Array<{
    id?: string;
    subjectName: string;
    dayOfWeek: number;
    dayNameAr: string;
    specificDate?: string | null;
    startTime: string;
    endTime: string;
    room?: string;
    instructor?: string;
    group?: string;
  }>;
  calendarEvents?: Array<{
    id: string;
    type: 'exam' | 'assignment' | 'occasion' | 'activity';
    title: string;
    subjectName?: string;
    startDate: string;
    endDate?: string;
    completed?: boolean;
    bgStyle?: string;
  }>;
  exams: Array<{
    id?: string;
    subjectName: string;
    title?: string;
    kind?: string;
    examDate: string;
    examTime: string;
    difficulty: string;
    daysRemaining: number;
    notes?: string;
  }>;
  tasks: Array<{
    id?: string;
    title: string;
    subjectName?: string;
    dueDate: string;
    scheduledTime?: string;
    estimatedMinutes: number;
    priority: string;
    completed: boolean;
  }>;
  documents: Array<{
    id: string;
    name: string;
    pageCount: number;
    subjectName?: string;
  }>;
}

const CUSTOM_KEY_STORAGE = 'smax_custom_gemini_key_v1';

const DAY_NAMES_AR = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const DAY_NAMES_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function getLocalIso(offsetDays = 0): { iso: string; dow: number } {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return { iso: `${y}-${m}-${day}`, dow: d.getDay() };
}

function diffDaysIso(fromIso: string, toIso: string): number {
  const [fy, fm, fd] = fromIso.split('-').map(Number);
  const [ty, tm, td] = toIso.split('-').map(Number);
  if (!fy || !fm || !fd || !ty || !tm || !td) return 0;
  const fromMs = Date.UTC(fy, fm - 1, fd);
  const toMs = Date.UTC(ty, tm - 1, td);
  return Math.round((toMs - fromMs) / 86_400_000);
}

function normalizeTime24(raw: unknown, fallback = '09:00'): string {
  if (typeof raw !== 'string') return fallback;
  const m = raw.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return fallback;
  const h = Math.max(0, Math.min(23, Number(m[1])));
  const min = Math.max(0, Math.min(59, Number(m[2])));
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

function normalizeIsoDate(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : fallback;
}

export function loadCustomGeminiKey(): string {
  return '';
}

export function saveCustomGeminiKey(_key: string): void {
  try {
    localStorage.removeItem(CUSTOM_KEY_STORAGE);
  } catch {
    // ignore storage errors
  }
}

function isBrowserOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

function offlineMessage(language: 'ar' | 'en'): string {
  return language === 'en'
    ? 'Offline mode: AI features require an internet connection, while your PDFs and study workspace continue working offline.'
    : 'وضع عدم الاتصال: المساعد الذكي يحتاج إلى اتصال بالإنترنت، بينما تظل ملفاتك ومذاكرتك متاحة دون إنترنت.';
}

function classifyErrorStatus(status: number, rawMessage?: string): AiErrorKind {
  const lower = (rawMessage ?? '').toLowerCase();
  if (status === 429 || lower.includes('quota') || lower.includes('resource_exhausted') || lower.includes('حصة') || lower.includes('حد الاستخدام')) {
    return 'quota';
  }
  if (
    status === 401 ||
    status === 403 ||
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('permission_denied') ||
    lower.includes('مفتاح') ||
    lower.includes('غير صالح')
  ) {
    return 'invalid_key';
  }
  if (status === 503 || lower.includes('overloaded') || lower.includes('high demand') || lower.includes('مشغول')) {
    return 'busy';
  }
  if (status === 504 || lower.includes('timeout') || lower.includes('مهلة') || lower.includes('استغرق')) {
    return 'timeout';
  }
  if (lower.includes('offline') || lower.includes('لا إنترنت') || lower.includes('الاتصال بالإنترنت')) {
    return 'offline';
  }
  return 'other';
}

function extractApiErrorMessage(body: unknown, status: number): string {
  if (body && typeof body === 'object') {
    const rec = body as Record<string, unknown>;
    if (typeof rec.error === 'string' && rec.error.trim()) return rec.error.trim();
    if (rec.error && typeof rec.error === 'object') {
      const nested = rec.error as Record<string, unknown>;
      if (typeof nested.message === 'string' && nested.message.trim()) {
        return nested.message.trim();
      }
    }
    if (typeof rec.message === 'string' && rec.message.trim()) return rec.message.trim();
  }
  return mapStatusToArabic(status);
}

function mapStatusToArabic(status: number, rawMessage?: string): string {
  const lower = (rawMessage ?? '').toLowerCase();
  if (status === 400 || lower.includes('api_key_invalid') || lower.includes('api key not valid')) {
    return 'مفتاح Gemini غير صالح حالياً.';
  }
  if (lower.includes('free tier is not available') || lower.includes('billing')) {
    return 'الحصة المجانية غير مفعّلة لهذا المشروع في Google AI Studio على المفتاح المدمج في البيئة.';
  }
  if (status === 401) {
    return rawMessage || 'يرجى تسجيل الدخول أو تفعيل معرّف الجهاز المؤقت للوصول إلى المساعد الذكي السحابي.';
  }
  if (status === 403 || lower.includes('permission_denied')) {
    return 'مفتاح Gemini غير صالح أو لا يملك صلاحية الوصول إلى النموذج المطلوب.';
  }
  if (status === 429 || lower.includes('quota') || lower.includes('resource_exhausted')) {
    return 'حصة منتهية (429): تم تجاوز حد الاستخدام المسموح حالياً لواجهة Gemini API. حاول لاحقاً.';
  }
  if (status === 503 || lower.includes('overloaded') || lower.includes('high demand')) {
    return 'الخدمة مشغولة حالياً (503). انتظر لحظات ثم اضغط «إعادة المحاولة».';
  }
  if (status === 504 || lower.includes('timeout')) {
    return 'انتهت مهلة الانتظار (504) من الخدمة. اضغط «إعادة المحاولة».';
  }
  if (status === 404) {
    return 'النموذج المطلوب غير متاح حالياً في واجهة Gemini API.';
  }
  return rawMessage || 'حدث خطأ أثناء الاتصال بواجهة Google Gemini. يرجى إعادة المحاولة.';
}

function isProxyUnavailableResponse(res: Response, bodyText: string): boolean {
  const ct = (res.headers.get('content-type') ?? '').toLowerCase();
  const trimmed = bodyText.trim();
  if (ct.includes('text/html') || /^<!doctype\s+html|^<html/i.test(trimmed)) {
    return true;
  }
  if (res.status === 404) {
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>;
      if (parsed && parsed.errorKind === 'provider_404') return false;
      if (parsed && parsed.ok === false && typeof parsed.testedUrl === 'string') return false;
    } catch {
      return true;
    }
    return true;
  }
  return false;
}

async function runByokDirectBrowserChat(params: {
  config: ByokConfig;
  prompt: string;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  attachments?: Array<{
    kind: 'image' | 'audio' | 'pdf';
    name: string;
    mimeType: string;
    dataBase64?: string;
    extractedText?: string;
    pageNumber?: number | null;
    pageCount?: number | null;
  }>;
  language: 'ar' | 'en';
  signal: AbortSignal;
  onDelta: (deltaText: string) => void;
  onMeta?: (meta: { model: string; switchedModel: boolean; switchReason?: string; byokActive?: boolean }) => void;
}): Promise<
  AiClientResult<{
    fullText: string;
    toolCalls: UnifiedAiToolCall[];
    modelUsed?: string;
    switchedModel?: boolean;
    switchReason?: string;
    byokActive?: boolean;
  }>
> {
  const { config, language } = params;
  const preset = BYOK_PROVIDER_PRESETS[config.provider];
  const normalizedBase = normalizeByokBaseUrl(config.provider, config.baseUrl);
  const primaryModel =
    config.provider === 'gemini'
      ? stripGeminiModelsPrefix(config.model || preset.defaultModel)
      : (config.model || preset.defaultModel).trim();
  const candidates = Array.from(
    new Set(
      [primaryModel, ...(config.availableModels ?? [])]
        .map((m) => (config.provider === 'gemini' ? stripGeminiModelsPrefix(m) : m.trim()))
        .filter((m) => m && !isImageOrNonChatModel(m))
    )
  ).slice(0, 3);
  if (candidates.length === 0) candidates.push(primaryModel);

  const systemText =
    language === 'en'
      ? 'You are a helpful academic study assistant inside smax. Never claim you saved or edited tasks in the app unless an automated tool actually executed.'
      : 'أنت مساعد دراسي ذكي داخل تطبيق smax. أجب بوضوح واختصار باللغة العربية. لا تدّعِ أبداً أنك حفظت أو أضفت مهام أو خططاً داخل التطبيق ما لم يتم التنفيذ برمجياً.';

  const attachmentNotes = (params.attachments ?? [])
    .filter((a) => a.extractedText && a.extractedText.trim())
    .map((a) => `[${a.name}]\n${a.extractedText!.slice(0, 12000)}`)
    .join('\n\n');
  const combinedPrompt = attachmentNotes
    ? `${attachmentNotes}\n\n${params.prompt}`
    : params.prompt;

  const isFailoverStatus = (status: number) =>
    status === 404 || status === 429 || status === 502 || status === 503 || status === 504;

  const fetchWithAttemptTimeout = async (url: string, init: RequestInit, timeoutMs = 15_000) => {
    const attemptAbort = new AbortController();
    const onParentAbort = () => attemptAbort.abort();
    if (params.signal.aborted) {
      attemptAbort.abort();
    } else {
      params.signal.addEventListener('abort', onParentAbort, { once: true });
    }
    const timer = setTimeout(() => attemptAbort.abort(), timeoutMs);
    try {
      return await fetch(url, { ...init, signal: attemptAbort.signal });
    } finally {
      clearTimeout(timer);
      params.signal.removeEventListener('abort', onParentAbort);
    }
  };

  try {
    if (config.provider === 'gemini' && !/\/openai$/i.test(normalizedBase)) {
      const contents: Array<{ role: 'user' | 'model'; parts: Array<Record<string, unknown>> }> = [];
      for (const h of (params.history ?? []).slice(-12)) {
        if (!h.content?.trim()) continue;
        contents.push({
          role: h.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: h.content }],
        });
      }
      const userParts: Array<Record<string, unknown>> = [];
      for (const att of params.attachments ?? []) {
        if (att.dataBase64 && (att.kind === 'image' || att.kind === 'pdf' || att.kind === 'audio')) {
          userParts.push({
            inlineData: {
              mimeType: att.mimeType || 'image/jpeg',
              data: att.dataBase64,
            },
          });
        }
      }
      userParts.push({ text: combinedPrompt || ' ' });
      contents.push({ role: 'user', parts: userParts });

      let lastErrResult: AiClientResult<never> | null = null;
      for (let i = 0; i < candidates.length; i++) {
        const model = candidates[i];
        const url = `${normalizedBase}/v1beta/models/${encodeURIComponent(model)}:generateContent`;
        let res: Response;
        try {
          res = await fetchWithAttemptTimeout(url, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': config.apiKey,
            },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: systemText }] },
              contents,
            }),
          });
        } catch (fetchErr) {
          if (params.signal.aborted) throw fetchErr;
          lastErrResult = {
            ok: false,
            status: 504,
            errorCode: 'timeout',
            message:
              language === 'en'
                ? `Model ${model} timed out. Please retry.`
                : `انتهت مهلة انتظار النموذج (${model}). أعد المحاولة بعد لحظات.`,
            diagnostics: {
              keySource: 'byok',
              model,
              httpStatus: 504,
              rawErrorFirstLine: 'Request timed out (15s)',
            },
          };
          if (i + 1 < candidates.length) continue;
          return lastErrResult;
        }
        const bodyText = await res.text();
        if (!res.ok) {
          const diag = diagnoseByokError({
            status: res.status,
            rawBody: bodyText,
            apiKey: config.apiKey,
            testedUrl: url,
            testedModel: model,
            language,
          });
          lastErrResult = {
            ok: false,
            status: res.status,
            errorCode: diag.errorKind === 'quota' ? 'quota' : diag.errorKind === 'auth' ? 'invalid_key' : 'other',
            message: diag.message,
            diagnostics: {
              keySource: 'byok',
              model,
              httpStatus: res.status,
              rawErrorFirstLine: extractFirstErrorLine(bodyText, [config.apiKey]) || diag.details,
            },
          };
          if (isFailoverStatus(res.status) && i + 1 < candidates.length) {
            continue;
          }
          return lastErrResult;
        }
        const json = JSON.parse(bodyText) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const text = (json.candidates?.[0]?.content?.parts ?? [])
          .map((p) => (typeof p.text === 'string' ? p.text : ''))
          .join('')
          .trim();
        if (!text) {
          return {
            ok: false,
            status: 502,
            errorCode: 'other',
            message: language === 'en' ? 'Empty response from Gemini.' : 'لم يرجع Gemini نصاً في الرد.',
          };
        }
        const switchedModel = i > 0;
        const switchReason = switchedModel ? 'model_failover' : undefined;
        params.onMeta?.({ model, switchedModel, switchReason, byokActive: true });
        params.onDelta(text);
        return {
          ok: true,
          data: { fullText: text, toolCalls: [], modelUsed: model, switchedModel, switchReason, byokActive: true },
        };
      }
      return lastErrResult ?? { ok: false, status: 503, errorCode: 'busy', message: mapStatusToArabic(503) };
    }

    // OpenAI-compatible direct browser call (Groq, OpenRouter, OpenAI)
    const chatUrl = `${normalizedBase}/chat/completions`;
    const messages: Array<{ role: string; content: unknown }> = [
      { role: 'system', content: systemText },
    ];
    for (const h of (params.history ?? []).slice(-12)) {
      if (!h.content?.trim()) continue;
      messages.push({ role: h.role === 'assistant' ? 'assistant' : 'user', content: h.content });
    }
    const imageAtts = (params.attachments ?? []).filter((a) => a.kind === 'image' && a.dataBase64);
    if (imageAtts.length > 0) {
      const parts: Array<Record<string, unknown>> = [{ type: 'text', text: combinedPrompt || ' ' }];
      for (const img of imageAtts) {
        parts.push({
          type: 'image_url',
          image_url: { url: `data:${img.mimeType || 'image/jpeg'};base64,${img.dataBase64}` },
        });
      }
      messages.push({ role: 'user', content: parts });
    } else {
      messages.push({ role: 'user', content: combinedPrompt || ' ' });
    }

    const reqHeaders: Record<string, string> = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.apiKey}`,
    };
    if (config.provider === 'openrouter') reqHeaders['X-Title'] = 'smax';

    let lastErrResult: AiClientResult<never> | null = null;
    for (let i = 0; i < candidates.length; i++) {
      const model = candidates[i];
      let res: Response;
      try {
        res = await fetchWithAttemptTimeout(chatUrl, {
          method: 'POST',
          headers: reqHeaders,
          body: JSON.stringify({ model, messages }),
        });
      } catch (fetchErr) {
        if (params.signal.aborted) throw fetchErr;
        lastErrResult = {
          ok: false,
          status: 504,
          errorCode: 'timeout',
          message:
            language === 'en'
              ? `Model ${model} timed out. Please retry.`
              : `انتهت مهلة انتظار النموذج (${model}). أعد المحاولة بعد لحظات.`,
          diagnostics: {
            keySource: 'byok',
            model,
            httpStatus: 504,
            rawErrorFirstLine: 'Request timed out (15s)',
          },
        };
        if (i + 1 < candidates.length) continue;
        return lastErrResult;
      }
      const bodyText = await res.text();
      if (!res.ok) {
        const diag = diagnoseByokError({
          status: res.status,
          rawBody: bodyText,
          apiKey: config.apiKey,
          testedUrl: chatUrl,
          testedModel: model,
          language,
        });
        lastErrResult = {
          ok: false,
          status: res.status,
          errorCode: diag.errorKind === 'quota' ? 'quota' : diag.errorKind === 'auth' ? 'invalid_key' : 'other',
          message: diag.message,
          diagnostics: {
            keySource: 'byok',
            model,
            httpStatus: res.status,
            rawErrorFirstLine: extractFirstErrorLine(bodyText, [config.apiKey]) || diag.details,
          },
        };
        if (isFailoverStatus(res.status) && i + 1 < candidates.length) {
          continue;
        }
        return lastErrResult;
      }
      const json = JSON.parse(bodyText) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const text = (json.choices?.[0]?.message?.content ?? '').trim();
      if (!text) {
        return {
          ok: false,
          status: 502,
          errorCode: 'other',
          message: language === 'en' ? 'Empty response from provider.' : 'لم يرجع المزوّد نصاً في الرد.',
        };
      }
      const switchedModel = i > 0;
      const switchReason = switchedModel ? 'model_failover' : undefined;
      params.onMeta?.({ model, switchedModel, switchReason, byokActive: true });
      params.onDelta(text);
      return {
        ok: true,
        data: { fullText: text, toolCalls: [], modelUsed: model, switchedModel, switchReason, byokActive: true },
      };
    }
    return lastErrResult ?? { ok: false, status: 503, errorCode: 'busy', message: mapStatusToArabic(503) };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    const diag = diagnoseByokError({ isNetworkCors: true, language });
    return { ok: false, errorCode: 'offline', message: diag.message };
  }
}

function getEnabledBrowserDirectByokConfigs(requireImageSupport = false): ByokConfig[] {
  const enabled = loadByokKeys().filter((k) => k.enabled && k.apiKey.trim());
  const configs: ByokConfig[] = enabled
    .filter((k) => BYOK_PROVIDER_PRESETS[k.provider].supportsBrowserDirect)
    .map((k) => ({
      provider: k.provider,
      apiKey: k.apiKey,
      baseUrl: k.baseUrl,
      model: k.model,
      availableModels: k.availableModels,
      updatedAt: k.updatedAt,
    }));
  if (!requireImageSupport) return configs;
  return configs.filter(
    (cfg) =>
      !getUnsupportedMediaWarning({
        provider: cfg.provider,
        model: cfg.model,
        hasImage: true,
        hasPdfBinary: false,
        hasAudio: false,
        language: 'ar',
      })
  );
}

async function runByokDirectChatPool(params: {
  configs: ByokConfig[];
  prompt: string;
  systemText?: string;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  attachments?: Array<{
    kind: 'image' | 'audio' | 'pdf';
    name: string;
    mimeType: string;
    dataBase64?: string;
    extractedText?: string;
    pageNumber?: number | null;
    pageCount?: number | null;
  }>;
  language: 'ar' | 'en';
  signal?: AbortSignal;
  onDelta?: (deltaText: string) => void;
  onMeta?: (meta: { model: string; switchedModel: boolean; switchReason?: string; byokActive?: boolean }) => void;
}): Promise<
  AiClientResult<{
    fullText: string;
    toolCalls: UnifiedAiToolCall[];
    modelUsed?: string;
    switchedModel?: boolean;
    switchReason?: string;
    byokActive?: boolean;
    providerLabel?: string;
  }>
> {
  if (params.configs.length === 0) {
    return {
      ok: false,
      errorCode: 'invalid_key',
      message: params.language === 'en' ? 'No compatible API key configured.' : 'لا يوجد مفتاح API متوافق مفعّل.',
    };
  }
  let lastResult: AiClientResult<never> | null = null;
  for (let i = 0; i < params.configs.length; i++) {
    const cfg = params.configs[i];
    const localAbort = new AbortController();
    const onExt = () => localAbort.abort();
    params.signal?.addEventListener('abort', onExt, { once: true });
    if (params.signal?.aborted) localAbort.abort();
    try {
      const res = await runByokDirectBrowserChat({
        config: cfg,
        prompt: params.systemText ? `${params.systemText}\n\n${params.prompt}` : params.prompt,
        history: params.history,
        attachments: params.attachments,
        language: params.language,
        signal: localAbort.signal,
        onDelta: (d) => params.onDelta?.(d),
        onMeta: params.onMeta,
      });
      if (res.ok) {
        return {
          ok: true,
          data: {
            ...res.data,
            providerLabel: BYOK_PROVIDER_PRESETS[cfg.provider].shortLabel,
          },
        };
      }
      lastResult = res;
      const retryable =
        res.errorCode === 'quota' ||
        res.errorCode === 'busy' ||
        res.errorCode === 'timeout' ||
        res.status === 429 ||
        res.status === 401 ||
        res.status === 403 ||
        res.status === 404 ||
        res.status === 502 ||
        res.status === 503 ||
        res.status === 504;
      if (!retryable || i + 1 >= params.configs.length) {
        return res;
      }
    } finally {
      params.signal?.removeEventListener('abort', onExt);
    }
  }
  return lastResult ?? { ok: false, status: 503, errorCode: 'busy', message: mapStatusToArabic(503) };
}

function parseClientFlashcardsJson(
  rawText: string,
  options: { forcedTopic?: string; maxCards: number; defaultPage: number | null }
): Array<{
  front: string;
  back: string;
  cardType?: Flashcard['cardType'];
  options?: string[];
  correctOptionIndex?: number;
  topic?: string;
  page?: number | null;
}> {
  const cleaned = rawText
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const startBracket = cleaned.indexOf('[');
  const startBrace = cleaned.indexOf('{');
  let slice = cleaned;
  if (startBrace !== -1 && (startBracket === -1 || startBrace < startBracket)) {
    const endBrace = cleaned.lastIndexOf('}');
    if (endBrace > startBrace) slice = cleaned.slice(startBrace, endBrace + 1);
  } else if (startBracket !== -1) {
    const endBracket = cleaned.lastIndexOf(']');
    if (endBracket > startBracket) slice = cleaned.slice(startBracket, endBracket + 1);
  }
  const parsed = JSON.parse(slice) as unknown;
  const arr = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object' && Array.isArray((parsed as { cards?: unknown }).cards)
      ? ((parsed as { cards: unknown[] }).cards)
      : [];
  const validTypes = new Set<Flashcard['cardType']>(['qa', 'mcq', 'true_false', 'cloze']);
  const out: Array<{
    front: string;
    back: string;
    cardType?: Flashcard['cardType'];
    options?: string[];
    correctOptionIndex?: number;
    topic?: string;
    page?: number | null;
  }> = [];
  for (const item of arr) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const front = typeof rec.front === 'string' ? rec.front.trim() : '';
    const back = typeof rec.back === 'string' ? rec.back.trim() : '';
    if (!front || !back) continue;
    const rawType = typeof rec.cardType === 'string' ? (rec.cardType as Flashcard['cardType']) : 'qa';
    const cardType = validTypes.has(rawType) ? rawType : 'qa';
    const opts = Array.isArray(rec.options)
      ? rec.options.map((x) => String(x ?? '').trim()).filter(Boolean).slice(0, 6)
      : undefined;
    const correctOptionIndex =
      typeof rec.correctOptionIndex === 'number' && Number.isFinite(rec.correctOptionIndex)
        ? Math.max(0, Math.round(rec.correctOptionIndex))
        : undefined;
    const topicVal = options.forcedTopic?.trim()
      ? options.forcedTopic.trim().slice(0, 80)
      : typeof rec.topic === 'string' && rec.topic.trim()
        ? rec.topic.trim().slice(0, 80)
        : undefined;
    const pageVal =
      typeof rec.page === 'number' && Number.isFinite(rec.page) && rec.page >= 1
        ? Math.round(rec.page)
        : options.defaultPage;
    out.push({
      front: front.slice(0, 1000),
      back: back.slice(0, 1000),
      cardType,
      ...(opts && opts.length >= 2 ? { options: opts } : {}),
      ...(correctOptionIndex !== undefined ? { correctOptionIndex } : {}),
      ...(topicVal ? { topic: topicVal } : {}),
      page: pageVal,
    });
    if (out.length >= options.maxCards) break;
  }
  return out;
}

export function buildStudentWorkspaceSnapshot(params: {
  activeSemester: SemesterItem | null;
  studyPlans: StudyPlanItem[];
  subjects: Subject[];
  lectures: LectureItem[];
  exams: ExamItem[];
  tasks: TaskItem[];
  documents: DocumentMeta[];
  plannerState?: PlannerPersistedState | null;
}): StudentWorkspaceSnapshot {
  const today = getLocalIso(0);
  const tomorrow = getLocalIso(1);
  const tomorrowDateObj = new Date();
  tomorrowDateObj.setDate(tomorrowDateObj.getDate() + 1);
  const todayHijri = formatHijriDateForPrompt(new Date());
  const tomorrowHijri = formatHijriDateForPrompt(tomorrowDateObj);

  const planner = params.plannerState ?? null;
  const activePlannerPlan = planner
    ? planner.plans.find((p) => p.id === planner.activePlanId) ?? planner.plans[0] ?? null
    : null;
  const activeLocalPlan = params.studyPlans.find((p) => !p.isArchived) ?? null;

  const subjectById = new Map(params.subjects.map((s) => [s.id, s]));

  // Merge planner lectures (authoritative in TasksTab) with smax_local_db lectures
  const mergedLectures: StudentWorkspaceSnapshot['lectures'] = activePlannerPlan
    ? activePlannerPlan.lectures.slice(0, 60).map((l) => {
        const dow = Math.max(0, DAY_NAMES_AR.indexOf(l.day));
        return {
          id: l.id,
          subjectName: l.subjectName,
          dayOfWeek: dow,
          dayNameAr: l.day,
          specificDate: null,
          startTime: l.startTime,
          endTime: l.endTime,
          room: l.room || undefined,
          instructor: l.instructor || undefined,
          group: l.group || undefined,
        };
      })
    : params.lectures.slice(0, 60).map((l) => ({
        id: l.id,
        subjectName: l.subjectName,
        dayOfWeek: l.dayOfWeek,
        dayNameAr: DAY_NAMES_AR[l.dayOfWeek] ?? '',
        specificDate: l.specificDate ?? null,
        startTime: l.startTime,
        endTime: l.endTime,
        room: l.room || undefined,
        instructor: l.instructor || undefined,
        group: l.group || undefined,
      }));

  return {
    todayDate: today.iso,
    tomorrowDate: tomorrow.iso,
    todayHijri,
    tomorrowHijri,
    todayWeekdayAr: DAY_NAMES_AR[today.dow] ?? '',
    todayWeekdayEn: DAY_NAMES_EN[today.dow] ?? '',
    tomorrowWeekdayAr: DAY_NAMES_AR[tomorrow.dow] ?? '',
    tomorrowWeekdayEn: DAY_NAMES_EN[tomorrow.dow] ?? '',
    activeSemester: params.activeSemester
      ? {
          name: params.activeSemester.name,
          startDate: params.activeSemester.startDate,
          endDate: params.activeSemester.endDate,
          breakStartDate: params.activeSemester.breakStartDate ?? null,
          breakEndDate: params.activeSemester.breakEndDate ?? null,
          breakLabel: params.activeSemester.breakLabel,
        }
      : null,
    activeStudyPlan: activePlannerPlan
      ? {
          id: activePlannerPlan.id,
          name: activePlannerPlan.title,
          startDate: activePlannerPlan.startDate,
          endDate: activePlannerPlan.endDate,
          weeklyOffDays: activePlannerPlan.weeklyOffDays,
        }
      : activeLocalPlan
        ? {
            id: activeLocalPlan.id,
            name: activeLocalPlan.name,
            startDate: activeLocalPlan.startDate,
            endDate: activeLocalPlan.endDate,
            weeklyOffDays: activeLocalPlan.weeklyOffDays,
          }
        : null,
    studyPlans: planner
      ? planner.plans.slice(0, 12).map((p) => ({
          id: p.id,
          title: p.title,
          startDate: p.startDate,
          endDate: p.endDate,
          weeklyOffDays: p.weeklyOffDays,
          active: p.id === planner.activePlanId,
          lectureCount: p.lectures.length,
          subjectNames: Array.from(new Set(p.lectures.map((l) => l.subjectName))).slice(0, 12),
        }))
      : undefined,
    subjects: params.subjects.slice(0, 40).map((s) => ({
      id: s.id,
      name: s.name,
      instructor: s.instructor || undefined,
      progress: s.progress,
    })),
    lectures: mergedLectures,
    calendarEvents: planner
      ? planner.events.slice(0, 80).map((ev) => ({
          id: ev.id,
          type: ev.type,
          title: ev.title,
          subjectName: ev.subjectName,
          startDate: ev.startDate,
          endDate: ev.endDate,
          completed: ev.completed,
          bgStyle: ev.bgStyle,
        }))
      : undefined,
    exams: params.exams
      .slice()
      .sort((a, b) => a.examDate.localeCompare(b.examDate))
      .slice(0, 40)
      .map((ex) => ({
        id: ex.id,
        subjectName: ex.subjectName,
        title: ex.title && ex.title !== ex.subjectName ? ex.title : undefined,
        kind: ex.kind,
        examDate: ex.examDate,
        examTime: ex.examTime || '09:00',
        difficulty: ex.difficulty,
        daysRemaining: diffDaysIso(today.iso, ex.examDate),
        notes: ex.notes || undefined,
      })),
    tasks: params.tasks
      .filter((t) => !t.completed || t.dueDate >= today.iso)
      .slice(0, 50)
      .map((t) => ({
        id: t.id,
        title: t.title,
        subjectName: t.subjectId ? subjectById.get(t.subjectId)?.name : undefined,
        dueDate: t.dueDate,
        scheduledTime: t.scheduledTime,
        estimatedMinutes: t.estimatedMinutes,
        priority: t.priority,
        completed: t.completed,
      })),
    documents: params.documents.slice(0, 40).map((d) => ({
      id: d.id,
      name: d.name.replace(/_/g, ' '),
      pageCount: d.pageCount,
      subjectName: d.subjectId ? subjectById.get(d.subjectId)?.name : undefined,
    })),
  };
}

export async function buildStudentWorkspaceSnapshotAsync(params: {
  activeSemester: SemesterItem | null;
  studyPlans: StudyPlanItem[];
  subjects: Subject[];
  lectures: LectureItem[];
  exams: ExamItem[];
  tasks: TaskItem[];
  documents: DocumentMeta[];
}): Promise<StudentWorkspaceSnapshot> {
  const plannerState = await loadTasksTabPlannerState(getLocalIso(0).iso);
  return buildStudentWorkspaceSnapshot({ ...params, plannerState });
}

export async function executeUnifiedToolCalls(
  calls: UnifiedAiToolCall[],
  handlers: UnifiedWorkspaceHandlers,
  options: {
    language: 'ar' | 'en';
    activePdfContext?: ActivePdfContext | null;
  }
): Promise<AiExecutedAction[]> {
  return executeWorkspaceActionCalls(calls, handlers, options);
}

export const unifiedAiService = {
  loadCustomGeminiKey,
  saveCustomGeminiKey,
  buildStudentWorkspaceSnapshot,
  buildStudentWorkspaceSnapshotAsync,
  executeUnifiedToolCalls,

  async assistOpenPage(params: {
    mode: OpenPageAiMode;
    question?: string;
    pageNumber: number;
    pageText: string;
    docName: string;
    history?: Array<{ role: 'user' | 'assistant'; content: string }>;
    language: 'ar' | 'en';
    customApiKey?: string;
  }): Promise<AiClientResult<OpenPageAiResponse>> {
    if (isBrowserOffline()) {
      return {
        ok: false,
        offline: true,
        errorCode: 'offline',
        message: offlineMessage(params.language),
      };
    }
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...getCloudAuthHeaders(),
      ...buildByokPoolHeaders(),
    };

    try {
      const res = await fetch(resolveApiUrl('/api/ai/page'), {
        method: 'POST',
        headers,
        body: JSON.stringify({
          mode: params.mode,
          question: params.question,
          pageNumber: params.pageNumber,
          pageText: params.pageText,
          docName: params.docName,
          history: params.history,
          language: params.language,
        }),
      });

      const body = (await res.json().catch(() => null)) as
        | (OpenPageAiResponse & { error?: string })
        | null;

      if (!res.ok || !body) {
        const msg = extractApiErrorMessage(body, res.status);
        return {
          ok: false,
          status: res.status,
          errorCode: classifyErrorStatus(res.status, msg),
          message: msg,
        };
      }

      return { ok: true, data: body };
    } catch {
      return {
        ok: false,
        errorCode: 'offline',
        message: 'لا يوجد اتصال أو تعذر الوصول إلى خادم المساعد الذكي. تحقق من الإنترنت ثم أعد المحاولة.',
      };
    }
  },

  async generateFlashcardsFromText(params: {
    sourceText: string;
    pages?: Array<{ page: number; text: string }>;
    images?: Array<{ page?: number; dataBase64: string; mimeType: string }>;
    topic?: string;
    instructions?: string;
    count?: number;
    cardStyle?: 'mixed' | 'qa' | 'mcq' | 'true_false' | 'cloze';
    subjectName?: string;
    documentName?: string;
    language: 'ar' | 'en';
    customApiKey?: string;
  }): Promise<
    AiClientResult<{
      cards: Array<{
        front: string;
        back: string;
        cardType?: Flashcard['cardType'];
        options?: string[];
        correctOptionIndex?: number;
        topic?: string;
        page?: number | null;
      }>;
    }>
  > {
    if (isBrowserOffline()) {
      return {
        ok: false,
        offline: true,
        errorCode: 'offline',
        message: offlineMessage(params.language),
      };
    }
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...getCloudAuthHeaders(),
      ...buildByokPoolHeaders(),
    };

    const cleanImages = Array.isArray(params.images)
      ? params.images
          .map((img) => {
            const raw = typeof img?.dataBase64 === 'string' ? img.dataBase64 : '';
            const stripped = raw.replace(/^data:[^;]+;base64,/, '').trim();
            if (stripped.length <= 40) return null;
            return {
              page: typeof img?.page === 'number' && Number.isFinite(img.page) && img.page >= 1 ? Math.round(img.page) : 1,
              dataBase64: stripped,
              mimeType: typeof img?.mimeType === 'string' && img.mimeType.trim() ? img.mimeType.trim() : 'image/jpeg',
            };
          })
          .filter((item): item is { page: number; dataBase64: string; mimeType: string } => item !== null)
          .slice(0, 6)
      : [];

    const cleanPages = Array.isArray(params.pages)
      ? params.pages.filter((p) => p && typeof p.text === 'string' && p.text.trim().length > 0)
      : [];

    const tryDirectFlashcards = async (): Promise<
      AiClientResult<{
        cards: Array<{
          front: string;
          back: string;
          cardType?: Flashcard['cardType'];
          options?: string[];
          correctOptionIndex?: number;
          topic?: string;
          page?: number | null;
        }>;
      }> | null
    > => {
      const directConfigs = getEnabledBrowserDirectByokConfigs(cleanImages.length > 0);
      if (directConfigs.length === 0) return null;
      const targetCount = Math.max(3, Math.min(20, Math.round(params.count ?? 6)));
      const styleLabel = params.cardStyle || 'mixed';
      const promptLines = [
        `أنشئ ${targetCount} بطاقة مراجعة عالية الجودة (${styleLabel}) ${params.language === 'en' ? 'in English' : 'باللغة العربية (مع الحفاظ على المصطلحات العلمية والرموز كما وردت)'}.`,
        params.topic ? `الموضوع: ${params.topic}` : '',
        params.documentName ? `المصدر: ${params.documentName}` : '',
        params.instructions ? `توجيه المستخدم: ${params.instructions}` : '',
        cleanImages.length > 0 ? 'اقرأ النصوص والرسومات والمعادلات داخل صور الصفحات المرفقة بدقة.' : '',
        'أرجع JSON فقط بالشكل: {"cards":[{"front":"...","back":"...","cardType":"qa|mcq|true_false|cloze","options":["..."],"correctOptionIndex":0,"page":1}]}',
        params.sourceText ? `\nالنص:\n${params.sourceText.slice(0, 14000)}` : '',
      ].filter(Boolean);
      const attachments = cleanImages.map((img, idx) => ({
        kind: 'image' as const,
        name: `page-${img.page || idx + 1}.jpg`,
        mimeType: img.mimeType,
        dataBase64: img.dataBase64,
      }));
      const directRes = await runByokDirectChatPool({
        configs: directConfigs,
        prompt: promptLines.join('\n'),
        attachments,
        language: params.language,
      });
      if (!directRes.ok) return directRes;
      try {
        const cards = parseClientFlashcardsJson(directRes.data.fullText, {
          forcedTopic: params.topic,
          maxCards: targetCount,
          defaultPage: cleanPages[0]?.page ?? cleanImages[0]?.page ?? null,
        });
        return { ok: true, data: { cards } };
      } catch {
        return {
          ok: false,
          errorCode: 'other',
          message: params.language === 'en' ? 'Could not parse AI cards.' : 'تعذر قراءة صيغة البطاقات من المزوّد.',
        };
      }
    };

    try {
      const res = await fetch(resolveApiUrl('/api/ai/flashcards-from-text'), {
        method: 'POST',
        headers,
        body: JSON.stringify({
          sourceText: params.sourceText,
          pages: cleanPages,
          images: cleanImages,
          topic: params.topic,
          instructions: params.instructions,
          count: params.count,
          cardStyle: params.cardStyle,
          subjectName: params.subjectName,
          documentName: params.documentName,
          language: params.language,
        }),
      });

      const rawText = await res.text().catch(() => '');
      if (isProxyUnavailableResponse(res, rawText)) {
        const directRes = await tryDirectFlashcards();
        if (directRes) return directRes;
      }

      const body = (rawText
        ? (() => {
            try {
              return JSON.parse(rawText);
            } catch {
              return null;
            }
          })()
        : null) as {
        cards?: Array<{
          front: string;
          back: string;
          cardType?: Flashcard['cardType'];
          options?: string[];
          correctOptionIndex?: number;
          topic?: string;
          page?: number | null;
        }>;
        error?: string;
        details?: { textLen?: number; pagesCount?: number; imagesCount?: number; rawImagesCount?: number };
      } | null;

      if (!res.ok) {
        if (res.status !== 400) {
          const directRes = await tryDirectFlashcards();
          if (directRes) return directRes;
        }
        let msg = extractApiErrorMessage(body, res.status);
        if (res.status === 400 && msg.includes('لا يوجد نص') && (cleanImages.length > 0 || cleanPages.length > 0)) {
          const srvImgs = body?.details?.imagesCount ?? 0;
          const srvPages = body?.details?.pagesCount ?? 0;
          msg = `${msg} (أُرسلت ${cleanImages.length} صورة و${cleanPages.length} نص، ووصل للخادم ${srvImgs} صورة و${srvPages} نص)`;
        }
        return {
          ok: false,
          status: res.status,
          errorCode: classifyErrorStatus(res.status, msg),
          message: msg,
        };
      }

      return { ok: true, data: { cards: body?.cards ?? [] } };
    } catch {
      const directRes = await tryDirectFlashcards();
      if (directRes) return directRes;
      return {
        ok: false,
        errorCode: 'offline',
        message:
          params.language === 'en'
            ? 'Failed to generate flashcards. Check your connection.'
            : 'تعذر توليد البطاقات حالياً. تحقق من الاتصال أو المفتاح.',
      };
    }
  },

  async generateSelfQuiz(params: {
    pages: Array<{ page: number; text: string }>;
    subjectName?: string;
    questionCount?: number;
    language: 'ar' | 'en';
  }): Promise<AiClientResult<{ questions: unknown[] }>> {
    if (isBrowserOffline()) {
      return {
        ok: false,
        offline: true,
        errorCode: 'offline',
        message: offlineMessage(params.language),
      };
    }
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...getCloudAuthHeaders(),
      ...buildByokPoolHeaders(),
    };
    try {
      const res = await fetch(resolveApiUrl('/api/ai/quiz'), {
        method: 'POST',
        headers,
        body: JSON.stringify({
          pages: params.pages,
          subjectName: params.subjectName,
          questionCount: params.questionCount ?? 8,
          language: params.language,
        }),
      });
      const body = (await res.json().catch(() => null)) as {
        questions?: unknown[];
        error?: string;
      } | null;
      if (!res.ok) {
        const msg = extractApiErrorMessage(body, res.status);
        return {
          ok: false,
          status: res.status,
          errorCode: classifyErrorStatus(res.status, msg),
          message: msg,
        };
      }
      return { ok: true, data: { questions: Array.isArray(body?.questions) ? body!.questions : [] } };
    } catch {
      return {
        ok: false,
        offline: true,
        errorCode: 'offline',
        message: offlineMessage(params.language),
      };
    }
  },

  async translateExcerpt(
    text: string,
    to: 'ar' | 'en',
    _customApiKey?: string
  ): Promise<AiClientResult<{ translatedText: string; provider: string }>> {
    const cleanText = text.trim();
    if (!cleanText) {
      return {
        ok: false,
        errorCode: 'other',
        message: to === 'en' ? 'Nothing to translate.' : 'لا يوجد نص للترجمة.',
      };
    }
    const isBatchLensPrompt = /\[\[\s*\d+\s*\]\]/.test(cleanText);

    const fallbackOffline = (): AiClientResult<{ translatedText: string; provider: string }> => {
      if (isBatchLensPrompt) {
        return {
          ok: false,
          offline: true,
          errorCode: 'offline',
          message: offlineMessage(to),
        };
      }
      const offline = translateOfflineLocal(cleanText, to);
      if (offline.translatedText) {
        return {
          ok: true,
          data: {
            translatedText: offline.translatedText,
            provider: offline.provider,
          },
        };
      }
      return {
        ok: false,
        offline: true,
        errorCode: 'offline',
        message: offlineMessage(to),
      };
    };

    if (isBrowserOffline()) {
      return fallbackOffline();
    }

    const tryDirectTranslate = async (): Promise<
      AiClientResult<{ translatedText: string; provider: string }> | null
    > => {
      const directConfigs = getEnabledBrowserDirectByokConfigs(false);
      if (directConfigs.length === 0) return null;
      const glossaryRules = buildGlossaryPromptInstruction(cleanText, to);
      const markerRuleEn = isBatchLensPrompt
        ? ' CRITICAL: Preserve EVERY [[N]] marker verbatim in the exact same order with ASCII digits, one per line.'
        : '';
      const markerRuleAr = isBatchLensPrompt
        ? ' مهم جداً: حافظ على كل علامة [[N]] كما هي بالأرقام الإنجليزية وفي نفس الترتيب وبداية سطر مستقل دون حذف أو دمج.'
        : '';
      const translatePrompt =
        to === 'en'
          ? `Translate the following scientific/academic text accurately into publication-grade English. Preserve all equations, symbols, units, and numbers verbatim. Return ONLY the translation.${markerRuleEn}${glossaryRules}\n\n${cleanText.slice(0, 8000)}`
          : `ترجم النص العلمي/الأكاديمي التالي ترجمة احترافية دقيقة إلى العربية الفصحى العلمية الواضحة دون ترجمة حرفية ركيكة. حافظ على جميع المعادلات والرموز والوحدات والأرقام كما هي تماماً. أرجع الترجمة فقط.${markerRuleAr}${glossaryRules}\n\n${cleanText.slice(0, 8000)}`;
      const directRes = await runByokDirectChatPool({
        configs: directConfigs,
        prompt: translatePrompt,
        language: to,
      });
      if (!directRes.ok) return null;
      const translated = directRes.data.fullText.trim();
      if (!translated) return null;
      if (!isBatchLensPrompt) {
        saveTranslationMemory(cleanText, to, translated);
      }
      return {
        ok: true,
        data: {
          translatedText: translated,
          provider: directRes.data.providerLabel || 'BYOK',
        },
      };
    };

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...getCloudAuthHeaders(),
      ...buildByokPoolHeaders(),
    };

    try {
      const res = await fetch(resolveApiUrl('/api/ai/translate'), {
        method: 'POST',
        headers,
        body: JSON.stringify({ text: cleanText, to }),
      });

      const rawText = await res.text().catch(() => '');
      if (isProxyUnavailableResponse(res, rawText)) {
        const directRes = await tryDirectTranslate();
        if (directRes) return directRes;
        return fallbackOffline();
      }

      const body = (rawText
        ? (() => {
            try {
              return JSON.parse(rawText);
            } catch {
              return null;
            }
          })()
        : null) as {
        translatedText?: string;
        provider?: string;
        error?: string;
      } | null;

      if (!res.ok) {
        const directRes = await tryDirectTranslate();
        if (directRes) return directRes;
        if (!isBatchLensPrompt) {
          const offline = translateOfflineLocal(cleanText, to);
          if (offline.source === 'memory' || offline.matchedRatio >= 0.35) {
            return {
              ok: true,
              data: { translatedText: offline.translatedText, provider: offline.provider },
            };
          }
        }
        const msg = extractApiErrorMessage(body, res.status);
        return {
          ok: false,
          status: res.status,
          errorCode: classifyErrorStatus(res.status, msg),
          message: msg,
        };
      }

      const translatedText = body?.translatedText?.trim() ?? '';
      if (!translatedText) {
        return {
          ok: false,
          status: 502,
          errorCode: 'other',
          message: to === 'en' ? 'Empty translation response.' : 'وصلت استجابة ترجمة فارغة. أعد المحاولة.',
        };
      }
      if (!isBatchLensPrompt) {
        saveTranslationMemory(cleanText, to, translatedText);
      }
      return {
        ok: true,
        data: {
          translatedText,
          provider: body?.provider ?? 'Google Gemini',
        },
      };
    } catch {
      const directRes = await tryDirectTranslate();
      if (directRes) return directRes;
      return fallbackOffline();
    }
  },

  async translateRegionImage(params: {
    imageBase64: string;
    mimeType?: string;
    extractedHint?: string;
    to: 'ar' | 'en';
  }): Promise<AiClientResult<{ extractedText: string; translatedText: string; provider: string }>> {
    const cleanBase64 = (params.imageBase64 || '').replace(/^data:[^;]+;base64,/, '').trim();
    const hint = (params.extractedHint || '').trim();
    const mimeType = params.mimeType || 'image/jpeg';
    if (!cleanBase64) {
      return {
        ok: false,
        errorCode: 'other',
        message: params.to === 'en' ? 'Selected region image is empty.' : 'صورة الجزء المحدد فارغة.',
      };
    }

    const fallbackOfflineHint = (): AiClientResult<{
      extractedText: string;
      translatedText: string;
      provider: string;
    }> => {
      if (hint) {
        const offline = translateOfflineLocal(hint, params.to);
        if (offline.translatedText) {
          return {
            ok: true,
            data: {
              extractedText: hint,
              translatedText: offline.translatedText,
              provider: offline.provider,
            },
          };
        }
      }
      return {
        ok: false,
        offline: true,
        errorCode: 'offline',
        message: offlineMessage(params.to),
      };
    };

    if (isBrowserOffline()) {
      return fallbackOfflineHint();
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...getCloudAuthHeaders(),
      ...buildByokPoolHeaders(),
    };

    try {
      const res = await fetch(resolveApiUrl('/api/ai/translate-region'), {
        method: 'POST',
        headers,
        body: JSON.stringify({
          imageBase64: cleanBase64,
          mimeType,
          extractedHint: hint,
          to: params.to,
        }),
      });

      const rawText = await res.text().catch(() => '');
      if (isProxyUnavailableResponse(res, rawText)) {
        return fallbackOfflineHint();
      }

      const body = (rawText
        ? (() => {
            try {
              return JSON.parse(rawText);
            } catch {
              return null;
            }
          })()
        : null) as {
        extractedText?: string;
        translatedText?: string;
        provider?: string;
        error?: string;
      } | null;

      if (!res.ok) {
        if (hint) {
          const offline = translateOfflineLocal(hint, params.to);
          if (offline.source === 'memory' || offline.matchedRatio >= 0.4) {
            return {
              ok: true,
              data: {
                extractedText: hint,
                translatedText: offline.translatedText,
                provider: offline.provider,
              },
            };
          }
        }
        const msg = extractApiErrorMessage(body, res.status);
        return {
          ok: false,
          status: res.status,
          errorCode: classifyErrorStatus(res.status, msg),
          message: msg,
        };
      }

      const extractedText = (body?.extractedText ?? hint).trim();
      const translatedText = (body?.translatedText ?? '').trim();
      if (extractedText && translatedText) {
        saveTranslationMemory(extractedText, params.to, translatedText);
      }
      return {
        ok: true,
        data: {
          extractedText,
          translatedText,
          provider: body?.provider ?? 'Google Gemini Vision',
        },
      };
    } catch {
      return fallbackOfflineHint();
    }
  },

  async translatePageImageBlocks(params: {
    imageBase64: string;
    mimeType?: string;
    to: 'ar' | 'en';
  }): Promise<
    AiClientResult<{
      blocks: Array<{ box_2d: [number, number, number, number]; original: string; translated: string }>;
      provider: string;
    }>
  > {
    const cleanBase64 = (params.imageBase64 || '').replace(/^data:[^;]+;base64,/, '').trim();
    const mimeType = params.mimeType || 'image/jpeg';
    if (!cleanBase64) {
      return {
        ok: false,
        errorCode: 'other',
        message: params.to === 'en' ? 'Page image is empty.' : 'صورة الصفحة فارغة.',
      };
    }
    if (isBrowserOffline()) {
      return {
        ok: false,
        offline: true,
        errorCode: 'offline',
        message: offlineMessage(params.to),
      };
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...getCloudAuthHeaders(),
      ...buildByokPoolHeaders(),
    };

    try {
      const res = await fetch(resolveApiUrl('/api/ai/translate-page-image'), {
        method: 'POST',
        headers,
        body: JSON.stringify({
          imageBase64: cleanBase64,
          mimeType,
          to: params.to,
        }),
      });
      const rawText = await res.text().catch(() => '');
      if (isProxyUnavailableResponse(res, rawText)) {
        return {
          ok: false,
          offline: true,
          errorCode: 'offline',
          message: offlineMessage(params.to),
        };
      }
      const body = (rawText
        ? (() => {
            try {
              return JSON.parse(rawText);
            } catch {
              return null;
            }
          })()
        : null) as {
        blocks?: Array<{
          box_2d: [number, number, number, number];
          original: string;
          translated: string;
        }>;
        provider?: string;
        error?: string;
      } | null;

      if (!res.ok) {
        const msg = extractApiErrorMessage(body, res.status);
        return {
          ok: false,
          status: res.status,
          errorCode: classifyErrorStatus(res.status, msg),
          message: msg,
        };
      }

      const blocks = Array.isArray(body?.blocks) ? body.blocks : [];
      return {
        ok: true,
        data: {
          blocks,
          provider: body?.provider ?? 'Google Gemini Vision',
        },
      };
    } catch {
      return {
        ok: false,
        offline: true,
        errorCode: 'offline',
        message: offlineMessage(params.to),
      };
    }
  },

  async generateStudyPlan(params: {
    subjects: Array<{ name: string }>;
    exams: Array<{
      subjectName: string;
      examDate: string;
      examTime: string;
      difficulty: 'easy' | 'medium' | 'hard';
    }>;
    documents: Array<{ id: string; name: string; pageCount: number; subjectName?: string }>;
    dailyHours: number;
    startDate: string;
    preferredStartTime?: string;
    language: 'ar' | 'en';
    customApiKey?: string;
  }): Promise<
    AiClientResult<{
      sessions: Array<{
        title: string;
        subjectName: string;
        dueDate: string;
        scheduledTime: string;
        durationMinutes: number;
        priority: 'high' | 'medium' | 'low';
        documentId?: string | null;
        pageStart?: number | null;
        pageEnd?: number | null;
      }>;
    }>
  > {
    if (isBrowserOffline()) {
      return {
        ok: false,
        offline: true,
        errorCode: 'offline',
        message: offlineMessage(params.language),
      };
    }
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...getCloudAuthHeaders(),
      ...buildByokPoolHeaders(),
    };

    try {
      const res = await fetch(resolveApiUrl('/api/ai/study-plan'), {
        method: 'POST',
        headers,
        body: JSON.stringify({
          subjects: params.subjects,
          exams: params.exams,
          documents: params.documents,
          dailyHours: params.dailyHours,
          startDate: params.startDate,
          preferredStartTime: params.preferredStartTime,
          language: params.language,
        }),
      });

      const body = (await res.json().catch(() => null)) as {
        sessions?: Array<{
          title: string;
          subjectName: string;
          dueDate: string;
          scheduledTime: string;
          durationMinutes: number;
          priority: 'high' | 'medium' | 'low';
          documentId?: string | null;
          pageStart?: number | null;
          pageEnd?: number | null;
        }>;
        error?: string;
      } | null;

      if (!res.ok) {
        const msg = extractApiErrorMessage(body, res.status);
        return {
          ok: false,
          status: res.status,
          errorCode: classifyErrorStatus(res.status, msg),
          message: msg,
        };
      }

      return { ok: true, data: { sessions: body?.sessions ?? [] } };
    } catch {
      return {
        ok: false,
        errorCode: 'offline',
        message: 'تعذر الاتصال بالمساعد الذكي لتوليد الخطة. تحقق من الاتصال بالإنترنت وأعد المحاولة.',
      };
    }
  },

  async parseScheduleImage(params: {
    imageBase64: string;
    mimeType: string;
    hint?: string;
    todayDate: string;
    language: 'ar' | 'en';
    customApiKey?: string;
  }): Promise<AiClientResult<ExtractedSchedulePayload>> {
    if (isBrowserOffline()) {
      return {
        ok: false,
        offline: true,
        errorCode: 'offline',
        message: offlineMessage(params.language),
      };
    }
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...getCloudAuthHeaders(),
      ...buildByokPoolHeaders(),
    };

    try {
      const res = await fetch(resolveApiUrl('/api/ai/parse-schedule-image'), {
        method: 'POST',
        headers,
        body: JSON.stringify({
          imageBase64: params.imageBase64,
          mimeType: params.mimeType,
          hint: params.hint,
          todayDate: params.todayDate,
          language: params.language,
        }),
      });

      const body = (await res.json().catch(() => null)) as
        | (ExtractedSchedulePayload & { error?: string })
        | null;

      if (!res.ok) {
        const msg = extractApiErrorMessage(body, res.status);
        return {
          ok: false,
          status: res.status,
          errorCode: classifyErrorStatus(res.status, msg),
          message: msg,
        };
      }
      if (!body) {
        return { ok: false, errorCode: 'other', message: 'تعذر قراءة البيانات المستخرجة من الصورة.' };
      }
      return { ok: true, data: body };
    } catch {
      return {
        ok: false,
        errorCode: 'offline',
        message: 'تعذر تحليل الصورة عبر المساعد الذكي. تحقق من الاتصال بالإنترنت وأعد المحاولة.',
      };
    }
  },

  async streamUnifiedChat(params: {
    prompt: string;
    history?: Array<{ role: 'user' | 'assistant'; content: string }>;
    attachments?: Array<{
      kind: 'image' | 'audio' | 'pdf';
      name: string;
      mimeType: string;
      dataBase64?: string;
      extractedText?: string;
      pageNumber?: number | null;
      pageCount?: number | null;
    }>;
    activePageContext?: { docId?: string; docName: string; pageNumber: number; pageText: string } | null;
    workspaceContext?: StudentWorkspaceSnapshot | null;
    language: 'ar' | 'en';
    customApiKey?: string;
    signal?: AbortSignal;
    onDelta: (deltaText: string) => void;
    onMeta?: (meta: { model: string; switchedModel: boolean; switchReason?: string; byokActive?: boolean }) => void;
    onReset?: () => void;
    onToolCalls?: (calls: UnifiedAiToolCall[]) => Promise<void> | void;
    onQuotaUpdate?: (quota: AiQuotaStatus) => void;
  }): Promise<
    AiClientResult<{
      fullText: string;
      toolCalls: UnifiedAiToolCall[];
      modelUsed?: string;
      switchedModel?: boolean;
      switchReason?: string;
      byokActive?: boolean;
      quota?: AiQuotaStatus;
    }>
  > {
    if (isBrowserOffline()) {
      return {
        ok: false,
        offline: true,
        errorCode: 'offline',
        message: offlineMessage(params.language),
      };
    }

    const enabledByokKeys = loadByokKeys().filter((k) => k.enabled);
    const byokConfig = enabledByokKeys[0] ?? null;
    if (enabledByokKeys.length > 0) {
      const allImageModels = enabledByokKeys.every((k) => isImageOrNonChatModel(k.model));
      if (allImageModels && byokConfig) {
        return {
          ok: false,
          status: 400,
          errorCode: 'other',
          message:
            params.language === 'en'
              ? `Image model (${byokConfig.model}) cannot be used for chat or app commands. Re-run Auto-Test & Save to pick a chat model like gemini-2.5-flash.`
              : `لا يمكن استخدام نموذج الصور (${byokConfig.model}) في المحادثات أو الأوامر. افتح «المفاتيح والباقة» وأعد الضغط على «اختبار تلقائي وحفظ» لاختيار نموذج محادثة مثل gemini-2.5-flash.`,
          diagnostics: {
            keySource: 'byok',
            model: byokConfig.model,
            httpStatus: 400,
            rawErrorFirstLine: 'Image generation model rejected for chat',
          },
        };
      }
      const hasImage = (params.attachments ?? []).some((a) => a.kind === 'image' && Boolean(a.dataBase64));
      const hasPdfBinary = (params.attachments ?? []).some((a) => a.kind === 'pdf' && Boolean(a.dataBase64));
      const hasAudio = (params.attachments ?? []).some((a) => a.kind === 'audio' && Boolean(a.dataBase64));
      if (hasImage || hasPdfBinary || hasAudio) {
        const anySupports = enabledByokKeys.some(
          (k) =>
            !getUnsupportedMediaWarning({
              provider: k.provider,
              model: k.model,
              hasImage,
              hasPdfBinary,
              hasAudio,
              language: params.language,
            })
        );
        if (!anySupports && byokConfig) {
          const capWarning = getUnsupportedMediaWarning({
            provider: byokConfig.provider,
            model: byokConfig.model,
            hasImage,
            hasPdfBinary,
            hasAudio,
            language: params.language,
          });
          if (capWarning) {
            return {
              ok: false,
              status: 400,
              errorCode: 'other',
              unsupportedMedia: true,
              message: capWarning,
            };
          }
        }
      }
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...getCloudAuthHeaders(),
      ...buildByokHeaders(byokConfig, enabledByokKeys),
    };

    let fullText = '';
    let modelUsed: string | undefined;
    let switchedModel = false;
    let switchReason: string | undefined;
    let latestQuota: AiQuotaStatus | undefined;
    const allToolCalls: UnifiedAiToolCall[] = [];
    const internalAbort = new AbortController();
    let timedOut = false;
    let inactivityTimer: ReturnType<typeof setTimeout> | null = null;

    const initialWaitMs = 75_000;
    const streamIdleMs = 30_000;

    const resetInactivityTimer = (ms = initialWaitMs) => {
      if (inactivityTimer) clearTimeout(inactivityTimer);
      inactivityTimer = setTimeout(() => {
        timedOut = true;
        internalAbort.abort();
      }, ms);
    };

    const forwardExternalAbort = () => {
      internalAbort.abort();
    };
    if (params.signal) {
      if (params.signal.aborted) {
        internalAbort.abort();
      } else {
        params.signal.addEventListener('abort', forwardExternalAbort, { once: true });
      }
    }

    resetInactivityTimer(initialWaitMs);

    try {
      const res = await fetch(resolveApiUrl('/api/ai/assistant/stream'), {
        method: 'POST',
        headers,
        signal: internalAbort.signal,
        body: JSON.stringify({
          prompt: params.prompt,
          history: params.history,
          attachments: params.attachments,
          activePageContext: params.activePageContext,
          workspaceContext: params.workspaceContext,
          language: params.language,
        }),
      });

      resetInactivityTimer(initialWaitMs);

      const contentType = res.headers.get('content-type') ?? '';
      if (!res.ok) {
        const rawErrText = await res.text().catch(() => '');
        const proxyUnavailable = isProxyUnavailableResponse(res, rawErrText);
        if (proxyUnavailable) {
          const directConfigs = getEnabledBrowserDirectByokConfigs(
            Boolean(params.attachments?.some((a) => a.kind === 'image' && a.dataBase64))
          );
          if (directConfigs.length > 0) {
            return await runByokDirectChatPool({
              configs: directConfigs,
              prompt: params.prompt,
              history: params.history,
              attachments: params.attachments,
              language: params.language,
              signal: internalAbort.signal,
              onDelta: params.onDelta,
              onMeta: params.onMeta,
            });
          }
        }
        let errBody: {
          error?: string;
          status?: number;
          quotaExceeded?: boolean;
          quota?: AiQuotaStatus;
          code?: string;
          diagnostics?: AiErrorDiagnostics;
        } | null = null;
        if (contentType.includes('application/json') && rawErrText.trim()) {
          try {
            const parsedJson: unknown = JSON.parse(rawErrText);
            if (parsedJson && typeof parsedJson === 'object') {
              errBody = parsedJson as NonNullable<typeof errBody>;
            }
          } catch {
            errBody = null;
          }
        }
        const parsedErr = errBody as {
          error?: string;
          status?: number;
          quotaExceeded?: boolean;
          quota?: AiQuotaStatus;
          code?: string;
          diagnostics?: AiErrorDiagnostics;
        } | null;
        const effectiveStatus = parsedErr?.status ?? res.status;
        const message = proxyUnavailable
          ? diagnoseByokError({ isInternalProxy: true, status: res.status, language: params.language }).message
          : extractApiErrorMessage(parsedErr, effectiveStatus);
        if (parsedErr?.quota) {
          params.onQuotaUpdate?.(parsedErr.quota);
        }
        return {
          ok: false,
          status: effectiveStatus,
          errorCode: parsedErr?.quotaExceeded ? 'quota' : classifyErrorStatus(effectiveStatus, message),
          quotaExceeded: Boolean(parsedErr?.quotaExceeded),
          quota: parsedErr?.quota,
          unsupportedMedia: parsedErr?.code === 'unsupported_media_capability',
          message,
          diagnostics: parsedErr?.diagnostics ?? {
            keySource: byokConfig ? 'byok' : 'project_secret',
            model: byokConfig?.model || 'gemini',
            httpStatus: effectiveStatus,
            rawErrorFirstLine: extractFirstErrorLine(rawErrText, byokConfig ? [byokConfig.apiKey] : []) || undefined,
          },
        };
      }

      if (!res.body) {
        return {
          ok: false,
          status: 502,
          errorCode: 'busy',
          message:
            params.language === 'en'
              ? 'Streaming response body unavailable.'
              : 'تعذر فتح قناة البث المباشر للرد. اضغط «إعادة المحاولة».',
        };
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let streamError: string | null = null;
      let streamErrorStatus: number | undefined;
      let streamErrorDiagnostics: AiErrorDiagnostics | undefined;

      const processSseFrame = async (frame: string) => {
        const dataLines = frame
          .split('\n')
          .filter((l) => l.startsWith('data:'))
          .map((l) => l.slice(5).trimStart());
        if (dataLines.length === 0) return;
        const payloadRaw = dataLines.join('\n').trim();
        if (!payloadRaw) return;
        try {
          const evt = JSON.parse(payloadRaw) as {
            meta?: { model?: string; switchedModel?: boolean; switchReason?: string; byokActive?: boolean };
            delta?: string;
            reset?: boolean;
            toolCalls?: UnifiedAiToolCall[];
            done?: boolean;
            quota?: AiQuotaStatus;
            error?: string;
            status?: number;
            diagnostics?: AiErrorDiagnostics;
          };
          if (evt.quota) {
            latestQuota = evt.quota;
            params.onQuotaUpdate?.(evt.quota);
          }
          // Only real SSE data events reset the timer — keepalive ': ping' comments must NOT prevent timeout!
          resetInactivityTimer(evt.delta || evt.toolCalls ? streamIdleMs : initialWaitMs);
          if (evt.meta?.model) {
            modelUsed = evt.meta.model;
            switchedModel = Boolean(evt.meta.switchedModel);
            switchReason = evt.meta.switchReason;
            params.onMeta?.({
              model: modelUsed,
              switchedModel,
              switchReason,
              byokActive: evt.meta.byokActive,
            });
            return;
          }
          if (evt.error) {
            streamError = evt.error;
            streamErrorStatus = evt.status;
            streamErrorDiagnostics = evt.diagnostics;
            return;
          }
          if (evt.reset) {
            fullText = '';
            params.onReset?.();
            return;
          }
          if (Array.isArray(evt.toolCalls) && evt.toolCalls.length > 0) {
            allToolCalls.push(...evt.toolCalls);
            if (params.onToolCalls) {
              await params.onToolCalls(evt.toolCalls);
            }
          }
          if (evt.delta) {
            fullText += evt.delta;
            params.onDelta(evt.delta);
          }
        } catch {
          // ignore malformed keep-alive or partial SSE comment frames
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          buffer += decoder.decode();
          break;
        }
        buffer += decoder.decode(value, { stream: true });
        buffer = buffer.replace(/\r\n/g, '\n');

        const events = buffer.split('\n\n');
        buffer = events.pop() ?? '';

        for (const frame of events) {
          await processSseFrame(frame);
          if (streamError) {
            return {
              ok: false,
              status: streamErrorStatus,
              errorCode: classifyErrorStatus(streamErrorStatus ?? 502, streamError),
              message: streamError,
              diagnostics: streamErrorDiagnostics ?? {
                keySource: byokConfig ? 'byok' : 'project_secret',
                model: modelUsed || byokConfig?.model || 'gemini',
                httpStatus: streamErrorStatus,
              },
            };
          }
        }
      }

      if (buffer.trim()) {
        for (const frame of buffer.replace(/\r\n/g, '\n').split('\n\n')) {
          await processSseFrame(frame);
          if (streamError) {
            return {
              ok: false,
              status: streamErrorStatus,
              errorCode: classifyErrorStatus(streamErrorStatus ?? 502, streamError),
              message: streamError,
              diagnostics: streamErrorDiagnostics ?? {
                keySource: byokConfig ? 'byok' : 'project_secret',
                model: modelUsed || byokConfig?.model || 'gemini',
                httpStatus: streamErrorStatus,
              },
            };
          }
        }
      }

      if (!fullText.trim() && allToolCalls.length === 0) {
        return {
          ok: false,
          status: 502,
          errorCode: 'other',
          message:
            params.language === 'en'
              ? 'No response received from AI Assistant. Please try again.'
              : 'لم يتم استلام رد من المساعد الذكي. يرجى الضغط على «إعادة المحاولة».',
        };
      }

      return {
        ok: true,
        data: {
          fullText,
          toolCalls: allToolCalls,
          modelUsed,
          switchedModel,
          switchReason,
          byokActive: Boolean(byokConfig),
          quota: latestQuota,
        },
      };
    } catch (err) {
      if (timedOut) {
        return {
          ok: false,
          status: 504,
          errorCode: 'timeout',
          message:
            params.language === 'en'
              ? 'The AI response took too long to arrive. Please tap Retry.'
              : 'انتهت مهلة الانتظار (504): استغرق الرد وقتاً أطول من المعتاد. اضغط «إعادة المحاولة».',
        };
      }
      if ((err instanceof DOMException && err.name === 'AbortError') || params.signal?.aborted) {
        return {
          ok: true,
          data: {
            fullText,
            toolCalls: allToolCalls,
            modelUsed,
            switchedModel,
            switchReason,
            byokActive: Boolean(byokConfig),
            quota: latestQuota,
          },
        };
      }
      if (isBrowserOffline()) {
        return {
          ok: false,
          offline: true,
          errorCode: 'offline',
          message: offlineMessage(params.language),
        };
      }
      if (!isBrowserOffline()) {
        const directConfigs = getEnabledBrowserDirectByokConfigs(
          Boolean(params.attachments?.some((a) => a.kind === 'image' && a.dataBase64))
        );
        if (directConfigs.length > 0) {
          return await runByokDirectChatPool({
            configs: directConfigs,
            prompt: params.prompt,
            history: params.history,
            attachments: params.attachments,
            language: params.language,
            signal: params.signal,
            onDelta: params.onDelta,
            onMeta: params.onMeta,
          });
        }
      }
      return {
        ok: false,
        errorCode: 'offline',
        message:
          params.language === 'en'
            ? 'Network error while reaching AI Assistant. Check your connection and retry.'
            : 'ضعف أو تعذر في الاتصال بالإنترنت أو بخدمة المساعد الذكي. تحقق من الإنترنت واضغط «إعادة المحاولة».',
      };
    } finally {
      if (inactivityTimer) clearTimeout(inactivityTimer);
      params.signal?.removeEventListener('abort', forwardExternalAbort);
    }
  },

  async fetchQuotaStatus(): Promise<AiQuotaStatus | null> {
    if (isBrowserOffline()) return null;
    try {
      const res = await fetch(resolveApiUrl('/api/ai/quota'), {
        method: 'GET',
        headers: {
          ...getCloudAuthHeaders(),
          ...buildByokPoolHeaders(),
        },
      });
      if (!res.ok) return null;
      return (await res.json()) as AiQuotaStatus;
    } catch {
      return null;
    }
  },

  async testByokConnectionClient(
    config: {
      provider?: ByokProviderId;
      apiKey: string;
      baseUrl?: string;
      model?: string;
    },
    language: 'ar' | 'en'
  ): Promise<ByokTestResult> {
    const keyCheck = sanitizeApiKey(config.apiKey, language);
    if (!keyCheck.ok) {
      return {
        ok: false,
        errorKind: keyCheck.errorKind,
        message: keyCheck.message,
      };
    }

    const detected = detectProviderFromApiKey(keyCheck.key);
    const resolvedProvider: ByokProviderId = detected ?? config.provider ?? 'openai';
    const preset = BYOK_PROVIDER_PRESETS[resolvedProvider];
    const normalizedBaseUrl = normalizeByokBaseUrl(
      resolvedProvider,
      config.baseUrl?.trim() ? config.baseUrl : preset.defaultBaseUrl
    );
    const cleanedModel =
      resolvedProvider === 'gemini'
        ? stripGeminiModelsPrefix(config.model ?? '')
        : (config.model ?? '').trim();

    if (isBrowserOffline()) {
      return {
        ok: false,
        errorKind: 'network_cors',
        message:
          language === 'en'
            ? 'You are offline. Connect to the internet to test the key.'
            : 'أنت بدون إنترنت. اتصل بالإنترنت لاختبار المفتاح.',
      };
    }

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        ...getCloudAuthHeaders(),
        'X-Byok-Key': keyCheck.key,
        'X-Byok-Provider': resolvedProvider,
      };
      if (normalizedBaseUrl) headers['X-Byok-Base-Url'] = normalizedBaseUrl;
      if (cleanedModel) headers['X-Byok-Model'] = cleanedModel;

      const res = await fetch(resolveApiUrl('/api/ai/byok/test'), {
        method: 'POST',
        headers,
        body: JSON.stringify({ language }),
      });

      const rawText = await res.text();
      if (isProxyUnavailableResponse(res, rawText)) {
        if (preset.supportsBrowserDirect) {
          return await discoverAndTestByokDirectBrowser({
            provider: resolvedProvider,
            apiKey: keyCheck.key,
            baseUrl: normalizedBaseUrl,
            preferredModel: cleanedModel || undefined,
            language,
          });
        }
        const diag = diagnoseByokError({
          isInternalProxy: true,
          status: res.status,
          rawBody: rawText,
          apiKey: keyCheck.key,
          language,
        });
        return { ok: false, status: res.status, connectionMode: 'proxy', ...diag };
      }

      const json = (rawText
        ? (() => {
            try {
              return JSON.parse(rawText) as Record<string, unknown>;
            } catch {
              return null;
            }
          })()
        : null) as {
        ok?: boolean;
        provider?: ByokProviderId;
        baseUrl?: string;
        model?: string;
        availableModels?: string[];
        capabilities?: ReturnType<typeof getModelCapabilities>;
        connectionMode?: 'proxy' | 'direct';
        savedDespiteOverload?: boolean;
        message?: string;
        error?: string;
        errorKind?: ByokTestResult extends { ok: false; errorKind: infer K } ? K : never;
        status?: number;
        testedUrl?: string;
        testedModel?: string;
        details?: string;
      } | null;

      if (!res.ok || !json?.ok) {
        const fallbackDiag = diagnoseByokError({
          status: json?.status ?? res.status,
          rawBody: json?.details || json?.error || rawText,
          apiKey: keyCheck.key,
          testedUrl: json?.testedUrl,
          testedModel: json?.testedModel || cleanedModel || undefined,
          language,
        });
        return {
          ok: false,
          status: json?.status ?? res.status,
          errorKind: json?.errorKind ?? fallbackDiag.errorKind,
          testedUrl: json?.testedUrl,
          testedModel: json?.testedModel,
          details: json?.details || fallbackDiag.details,
          connectionMode: json?.connectionMode ?? 'proxy',
          message: json?.error || json?.message || fallbackDiag.message,
        };
      }

      const finalProvider = json.provider ?? resolvedProvider;
      const finalModel = json.model || cleanedModel || preset.defaultModel;
      return {
        ok: true,
        provider: finalProvider,
        baseUrl: json.baseUrl || normalizedBaseUrl,
        model: finalModel,
        availableModels: Array.isArray(json.availableModels) ? json.availableModels : [finalModel],
        capabilities: json.capabilities ?? getModelCapabilities(finalProvider, finalModel),
        connectionMode: json.connectionMode ?? 'proxy',
        ...(json.savedDespiteOverload ? { savedDespiteOverload: true } : {}),
        message:
          json.message ||
          (language === 'en' ? `Connected successfully (${finalModel}).` : `نجح الاتصال — النموذج المختار: ${finalModel}`),
      };
    } catch {
      if (preset.supportsBrowserDirect) {
        return await discoverAndTestByokDirectBrowser({
          provider: resolvedProvider,
          apiKey: keyCheck.key,
          baseUrl: normalizedBaseUrl,
          preferredModel: cleanedModel || undefined,
          language,
        });
      }
      const diag = diagnoseByokError({ isNetworkCors: true, language });
      return { ok: false, connectionMode: 'proxy', ...diag };
    }
  },
};
