import { createHash } from 'node:crypto';
import { GoogleGenAI } from '@google/genai';
import {
  BYOK_PROVIDER_PRESETS,
  detectProviderFromApiKey,
  diagnoseByokError,
  extractRecommendedGeminiModel,
  filterAndRankChatModels,
  getModelCapabilities,
  isImageOrNonChatModel,
  isValidByokProviderId,
  normalizeByokBaseUrl,
  sanitizeApiKey,
  stripGeminiModelsPrefix,
  type ByokProviderId,
  type ByokTestResult,
  type RawModelDescriptor,
} from '../src/core/byokProviders.ts';
import {
  MAX_CHAT_HISTORY_TURNS,
  formatWorkspaceSummaryForSystemPrompt,
} from '../src/core/aiChatMemory.ts';
import {
  streamAssistantChatAi,
  type MultimodalAttachmentInput,
  type StreamAssistantEvent,
  type StudentWorkspaceContext,
} from './geminiProvider.ts';
import { redactSecrets } from './security.ts';

export interface ServerKeySlot {
  slotId: string;
  envName: string;
  provider: Exclude<ByokProviderId, 'custom'>;
  apiKey: string;
  baseUrl: string;
  model: string;
}

export interface KeyCooldownEntry {
  untilMs: number;
  reason: 'minute_limit' | 'daily_limit' | 'auth_error' | 'server_error';
}

export interface RequestMediaRequirements {
  hasImages: boolean;
  hasPdfBinary: boolean;
  hasAudio: boolean;
  requiresTools: boolean;
}

export interface ByokHeaderConfig {
  provider: ByokProviderId;
  apiKey: string;
  baseUrl: string;
  model: string;
  availableModels?: string[];
}

const keyCooldowns = new Map<string, KeyCooldownEntry>();

export function resetKeyPoolCooldownsForTests(): void {
  keyCooldowns.clear();
}

export function getKeyCooldown(slotId: string, nowMs = Date.now()): KeyCooldownEntry | null {
  const entry = keyCooldowns.get(slotId);
  if (!entry) return null;
  if (nowMs >= entry.untilMs) {
    keyCooldowns.delete(slotId);
    return null;
  }
  return entry;
}

export function nextUtcMidnightMs(nowMs = Date.now()): number {
  const d = new Date(nowMs);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1, 0, 0, 5);
}

export function classifyUpstreamFailure(err: unknown): {
  status: number;
  message: string;
  isDailyLimit: boolean;
  isMinuteLimit: boolean;
  isAuthError: boolean;
  isRetryableOnNextKey: boolean;
} {
  const obj = err && typeof err === 'object' ? (err as Record<string, unknown>) : null;
  const rawMsg = err instanceof Error ? err.message : String(err ?? '');
  const lower = rawMsg.toLowerCase();

  let status = 502;
  if (obj && typeof obj.status === 'number') status = obj.status;
  else if (obj && typeof obj.httpStatus === 'number') status = obj.httpStatus;
  else if (obj && typeof obj.statusCode === 'number') status = obj.statusCode;
  else {
    const m = rawMsg.match(/(?:HTTP_|"code"\s*:\s*|^)(\d{3})\b/i);
    if (m) status = Number(m[1]);
  }

  const isPerMinuteMetric =
    lower.includes('per_minute') ||
    lower.includes('per minute') ||
    lower.includes('perminute') ||
    lower.includes('rpm') ||
    lower.includes('tpm');

  const isDailyLimit =
    !isPerMinuteMetric &&
    (lower.includes('free tier is not available') ||
      lower.includes('insufficient_quota') ||
      lower.includes('billing') ||
      lower.includes('per day') ||
      lower.includes('perday') ||
      lower.includes('daily') ||
      lower.includes('rpd') ||
      (lower.includes('generate_content_free_tier_requests') &&
        (lower.includes('day') || lower.includes('limit: 0'))));

  const isMinuteLimit =
    !isDailyLimit &&
    (status === 429 ||
      lower.includes('rate limit') ||
      lower.includes('rate_limit') ||
      lower.includes('resource_exhausted') ||
      lower.includes('too many requests') ||
      lower.includes('tokens per minute'));

  const isAuthError =
    status === 401 ||
    status === 403 ||
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('invalid api key') ||
    lower.includes('invalid_api_key') ||
    lower.includes('unauthorized') ||
    lower.includes('permission_denied') ||
    lower.includes('authentication_error');

  const isRetryableOnNextKey =
    isDailyLimit || isMinuteLimit || isAuthError || status === 502 || status === 503 || status === 504 || status === 500 || status === 404;

  return {
    status,
    message: rawMsg,
    isDailyLimit,
    isMinuteLimit,
    isAuthError,
    isRetryableOnNextKey,
  };
}

export function recordSlotCooldown(
  slotId: string,
  err: unknown,
  nowMs = Date.now(),
  options?: { hasFallbackSlots?: boolean }
): void {
  const info = classifyUpstreamFailure(err);
  if (info.isDailyLimit) {
    const untilMs = options?.hasFallbackSlots ? nextUtcMidnightMs(nowMs) : nowMs + 5 * 60_000;
    keyCooldowns.set(slotId, { untilMs, reason: 'daily_limit' });
    return;
  }
  if (info.isMinuteLimit) {
    keyCooldowns.set(slotId, { untilMs: nowMs + 60_000, reason: 'minute_limit' });
    return;
  }
  if (info.isAuthError) {
    keyCooldowns.set(slotId, { untilMs: nowMs + 6 * 3_600_000, reason: 'auth_error' });
    return;
  }
  if (info.status >= 500 || info.status === 404) {
    keyCooldowns.set(slotId, { untilMs: nowMs + 45_000, reason: 'server_error' });
  }
}

function cleanEnvSecret(name: string, env: NodeJS.ProcessEnv = process.env): string {
  const raw = (env[name] || '').trim();
  if (!raw || raw === 'MY_GEMINI_API_KEY' || raw.startsWith('MY_')) return '';
  return raw;
}

/**
 * Loads ordered server API key slots strictly from environment Secrets.
 * Never logs or exposes actual key values.
 */
export function loadServerKeyPool(env: NodeJS.ProcessEnv = process.env): ServerKeySlot[] {
  const slots: ServerKeySlot[] = [];
  const seenKeys = new Set<string>();

  const pushIfPresent = (
    envName: string,
    provider: Exclude<ByokProviderId, 'custom'>,
    modelOverride?: string
  ) => {
    const apiKey = cleanEnvSecret(envName, env);
    if (!apiKey || seenKeys.has(`${provider}:${apiKey}`)) return;
    seenKeys.add(`${provider}:${apiKey}`);
    const preset = BYOK_PROVIDER_PRESETS[provider];
    slots.push({
      slotId: `${provider}:${envName}`,
      envName,
      provider,
      apiKey,
      baseUrl: preset.defaultBaseUrl,
      model: modelOverride?.trim() || preset.defaultModel,
    });
  };

  // Ordered priority: Gemini keys first (full multimodal + PDF + audio + tools)
  const geminiModel = env.GEMINI_MODEL?.trim() || 'gemini-helium';
  pushIfPresent('GEMINI_API_KEY', 'gemini', geminiModel);
  pushIfPresent('GEMINI_API_KEY_2', 'gemini', geminiModel);
  pushIfPresent('GEMINI_API_KEY_3', 'gemini', geminiModel);
  pushIfPresent('API_KEY', 'gemini', geminiModel);

  // Additional multimodal-capable providers
  pushIfPresent('OPENAI_API_KEY', 'openai', env.OPENAI_MODEL?.trim());
  pushIfPresent('OPENAI_API_KEY_2', 'openai', env.OPENAI_MODEL?.trim());
  pushIfPresent('ANTHROPIC_API_KEY', 'anthropic', env.ANTHROPIC_MODEL?.trim());
  pushIfPresent('ANTHROPIC_API_KEY_2', 'anthropic', env.ANTHROPIC_MODEL?.trim());

  // OpenRouter (configurable model)
  pushIfPresent('OPENROUTER_API_KEY', 'openrouter', env.OPENROUTER_MODEL?.trim());
  pushIfPresent('OPENROUTER_API_KEY_2', 'openrouter', env.OPENROUTER_MODEL?.trim());

  // Fast text-only fallback providers
  pushIfPresent('GROQ_API_KEY', 'groq', env.GROQ_MODEL?.trim());
  pushIfPresent('GROQ_API_KEY_2', 'groq', env.GROQ_MODEL?.trim());
  pushIfPresent('DEEPSEEK_API_KEY', 'deepseek', env.DEEPSEEK_MODEL?.trim());
  pushIfPresent('DEEPSEEK_API_KEY_2', 'deepseek', env.DEEPSEEK_MODEL?.trim());

  return slots;
}

export function slotSupportsRequirements(
  slot: Pick<ServerKeySlot, 'provider' | 'model'>,
  req: RequestMediaRequirements
): boolean {
  const caps = getModelCapabilities(slot.provider, slot.model);
  if (req.hasAudio && !caps.supportsAudio) return false;
  if (req.hasPdfBinary && !caps.supportsPdf) return false;
  if (req.hasImages && !caps.supportsImages) return false;
  if (req.requiresTools && !caps.supportsTools) return false;
  return true;
}

export function getPoolSummary(env: NodeJS.ProcessEnv = process.env): {
  totalKeys: number;
  activeKeys: number;
  mediaCapableKeys: number;
} {
  const slots = loadServerKeyPool(env);
  const nowMs = Date.now();
  const active = slots.filter((s) => !getKeyCooldown(s.slotId, nowMs));
  const mediaCapable = active.filter((s) => {
    const caps = getModelCapabilities(s.provider, s.model);
    return caps.supportsImages && caps.supportsPdf;
  });
  return {
    totalKeys: slots.length,
    activeKeys: active.length,
    mediaCapableKeys: mediaCapable.length,
  };
}

/**
 * Selects ordered eligible slots skipping cooled-down keys and keys that cannot handle
 * the requested media/tool capabilities.
 */
export function selectEligibleSlots(
  slots: ServerKeySlot[],
  req: RequestMediaRequirements,
  nowMs = Date.now()
): ServerKeySlot[] {
  return slots.filter(
    (slot) => slotSupportsRequirements(slot, req) && !getKeyCooldown(slot.slotId, nowMs)
  );
}

/**
 * Checks whether an IPv4/IPv6 literal or hostname targets loopback, private, or metadata ranges.
 */
function isBlockedHost(hostname: string): boolean {
  const h = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!h) return true;
  if (
    h === 'localhost' ||
    h === 'metadata.google.internal' ||
    h === 'metadata' ||
    h.endsWith('.local') ||
    h.endsWith('.internal') ||
    h.endsWith('.localhost') ||
    h === '::1' ||
    h === '0:0:0:0:0:0:0:1' ||
    h === '::' ||
    h.startsWith('fe80:') ||
    h.startsWith('fc') ||
    h.startsWith('fd')
  ) {
    return true;
  }

  // Block IPv4-mapped IPv6 literals (e.g. ::ffff:127.0.0.1)
  const v4Mapped = h.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  const target = v4Mapped ? v4Mapped[1] : h;

  const ipv4 = target.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }

  // Block bare decimal/hex IP literals (e.g. http://2130706433 or 0x7f000001)
  if (/^\d+$/.test(h) || /^0x[0-9a-f]+$/i.test(h)) {
    return true;
  }

  // Require at least one dot for public DNS hostnames
  if (!h.includes('.')) return true;

  return false;
}

/**
 * Validates and normalizes a user-provided BYOK Base URL to prevent SSRF.
 * Strictly requires https:// and blocks loopback/private/link-local/metadata hosts.
 */
export function validateSafeByokBaseUrl(rawUrl: string): { ok: true; baseUrl: string } | { ok: false; error: string } {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) {
    return { ok: false, error: 'يرجى إدخال رابط أساس (Base URL) صالح يبدأ بـ https://' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'صيغة رابط الأساس (Base URL) غير صحيحة.' };
  }
  if (parsed.protocol !== 'https:') {
    return { ok: false, error: 'يُسمح بروابط https:// فقط لحماية مفتاحك واتصالك.' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: 'لا يُسمح بتضمين بيانات دخول داخل رابط الأساس.' };
  }
  if (isBlockedHost(parsed.hostname)) {
    return { ok: false, error: 'رابط الأساس يشير إلى عنوان داخلي أو غير مسموح به.' };
  }
  if (parsed.search || parsed.hash) {
    return { ok: false, error: 'يرجى إدخال رابط الأساس بدون معاملات إضافية (? أو #).' };
  }

  const cleanPath = parsed.pathname.replace(/\/+$/, '');
  return { ok: true, baseUrl: `${parsed.origin}${cleanPath}` };
}

function parseAvailableModelsHeader(
  rawHeader: string | undefined,
  provider: ByokProviderId
): string[] | undefined {
  if (!rawHeader || !rawHeader.trim()) return undefined;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of rawHeader.split(',')) {
    const trimmed = part.trim();
    const cleaned = provider === 'gemini' ? stripGeminiModelsPrefix(trimmed) : trimmed;
    if (!cleaned || cleaned.length > 120 || isImageOrNonChatModel(cleaned) || seen.has(cleaned)) {
      continue;
    }
    seen.add(cleaned);
    out.push(cleaned);
    if (out.length >= 8) break;
  }
  return out.length > 0 ? out : undefined;
}

export function byokSlotFingerprint(config: ByokHeaderConfig): string {
  const hash = createHash('sha256')
    .update(`${config.provider}:${config.apiKey}`)
    .digest('hex')
    .slice(0, 16);
  return `byok:${config.provider}:${hash}`;
}

function buildValidatedByokConfig(raw: {
  provider?: string;
  apiKey?: string;
  baseUrl?: string;
  model?: string;
  availableModels?: string[];
}): { ok: true; config: ByokHeaderConfig } | { ok: false; error: string } {
  const cleanKeyRes = sanitizeApiKey(raw.apiKey || '', 'ar');
  if (!cleanKeyRes.ok) {
    return { ok: false, error: cleanKeyRes.message };
  }
  const apiKey = cleanKeyRes.key;
  const rawProvider = (raw.provider || '').trim().toLowerCase();
  const detected = detectProviderFromApiKey(apiKey);
  const provider: ByokProviderId = detected
    ? detected
    : isValidByokProviderId(rawProvider)
      ? rawProvider
      : 'openai';

  const preset = BYOK_PROVIDER_PRESETS[provider];
  const rawBaseUrl = (raw.baseUrl || '').trim();
  const baseUrlCandidate =
    preset.allowCustomBaseUrl && rawBaseUrl
      ? rawBaseUrl
      : rawBaseUrl && provider === 'gemini' && /\/openai(?:\/v1)?$/i.test(rawBaseUrl)
        ? rawBaseUrl
        : preset.defaultBaseUrl || rawBaseUrl;

  const normalized = normalizeByokBaseUrl(provider, baseUrlCandidate);
  const availableModels = Array.isArray(raw.availableModels)
    ? raw.availableModels
        .filter((m): m is string => typeof m === 'string' && m.trim().length > 0 && !isImageOrNonChatModel(m))
        .slice(0, 8)
    : undefined;

  if (provider !== 'gemini') {
    const validated = validateSafeByokBaseUrl(normalized);
    if (!validated.ok) {
      return { ok: false, error: validated.error };
    }
    return {
      ok: true,
      config: {
        provider,
        apiKey,
        baseUrl: normalizeByokBaseUrl(provider, validated.baseUrl),
        model: (raw.model || '').trim().slice(0, 120),
        ...(availableModels && availableModels.length > 0 ? { availableModels } : {}),
      },
    };
  }

  const rawModel = (raw.model || '').trim();
  return {
    ok: true,
    config: {
      provider: 'gemini',
      apiKey,
      baseUrl: normalizeByokBaseUrl('gemini', normalized),
      model: (rawModel ? stripGeminiModelsPrefix(rawModel) : '').slice(0, 120),
      ...(availableModels && availableModels.length > 0 ? { availableModels } : {}),
    },
  };
}

export function extractByokConfigsFromHeaders(req: {
  header: (name: string) => string | undefined;
}): { ok: true; configs: ByokHeaderConfig[] } | { ok: false; error: string } | null {
  const encodedList = req.header('X-Byok-Keys');
  const configs: ByokHeaderConfig[] = [];
  const seen = new Set<string>();
  let firstError: string | null = null;

  if (encodedList && encodedList.trim()) {
    try {
      const b64 = encodedList.trim().replace(/-/g, '+').replace(/_/g, '/');
      const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
      const decoded = Buffer.from(padded, 'base64').toString('utf8');
      const arr = JSON.parse(decoded);
      if (Array.isArray(arr)) {
        for (const entry of arr.slice(0, 10)) {
          if (!entry || typeof entry !== 'object') continue;
          const rec = entry as { p?: string; k?: string; u?: string; m?: string; a?: string[] };
          if (typeof rec.k !== 'string' || !rec.k.trim()) continue;
          const built = buildValidatedByokConfig({
            provider: rec.p,
            apiKey: rec.k,
            baseUrl: rec.u,
            model: rec.m,
            availableModels: rec.a,
          });
          if (!built.ok) {
            if (!firstError) firstError = built.error;
            continue;
          }
          const dedupe = `${built.config.provider}:${built.config.apiKey}`;
          if (seen.has(dedupe)) continue;
          seen.add(dedupe);
          configs.push(built.config);
        }
      }
    } catch {
      // fall through to single header
    }
  }

  const rawKeyHeader = req.header('X-Byok-Key');
  if (configs.length === 0 && rawKeyHeader && rawKeyHeader.trim()) {
    const built = buildValidatedByokConfig({
      provider: req.header('X-Byok-Provider'),
      apiKey: rawKeyHeader,
      baseUrl: req.header('X-Byok-Base-Url'),
      model: req.header('X-Byok-Model'),
      availableModels: parseAvailableModelsHeader(
        req.header('X-Byok-Available-Models'),
        isValidByokProviderId((req.header('X-Byok-Provider') || '').trim().toLowerCase())
          ? ((req.header('X-Byok-Provider') || '').trim().toLowerCase() as ByokProviderId)
          : 'openai'
      ),
    });
    if (!built.ok) {
      return { ok: false, error: built.error };
    }
    configs.push(built.config);
  }

  if (configs.length === 0) {
    if (firstError) return { ok: false, error: firstError };
    return null;
  }
  return { ok: true, configs };
}

export function extractByokConfigFromHeaders(req: {
  header: (name: string) => string | undefined;
}): { ok: true; config: ByokHeaderConfig } | { ok: false; error: string } | null {
  const res = extractByokConfigsFromHeaders(req);
  if (!res) return null;
  if (!res.ok) return res;
  return { ok: true, config: res.configs[0] };
}

function formatOpenAiChatCompletionsUrl(baseUrl: string): string {
  const clean = baseUrl.replace(/\/+$/, '');
  if (clean.endsWith('/chat/completions')) return clean;
  return `${clean}/chat/completions`;
}

function buildSystemPromptForGenericProvider(
  workspaceContext: StudentWorkspaceContext | null | undefined,
  language: 'ar' | 'en'
): string {
  const base =
    language === 'en'
      ? 'You are a helpful academic study assistant inside smax. Answer clearly, accurately, and concisely in English.'
      : 'أنت مساعد دراسي ذكي داخل تطبيق smax. أجب بالعربية الواضحة والمنظمة والدقيقة باختصار مفيد.';
  const wsSummary = formatWorkspaceSummaryForSystemPrompt(workspaceContext ?? null, language);
  return wsSummary ? `${base}\n\n${wsSummary.slice(0, 4000)}` : base;
}

function mapProviderTestErrorToArabic(
  status: number,
  rawMsg: string,
  language: 'ar' | 'en'
): string {
  const lower = rawMsg.toLowerCase();
  if (status === 401 || status === 403 || lower.includes('api_key_invalid') || lower.includes('invalid_api_key')) {
    return language === 'en'
      ? 'Invalid API key (401/403). Verify the key and provider.'
      : 'مفتاح غير صالح أو لا يملك صلاحية (401/403). تأكد من المفتاح واختيار المزوّد الصحيح.';
  }
  if (status === 429 || lower.includes('quota') || lower.includes('rate_limit')) {
    return language === 'en'
      ? 'Provider quota or rate limit exceeded (429). Try again shortly or check your account.'
      : 'تجاوز حصة المزوّد أو الحد المؤقت (429). راجع رصيد حسابك أو انتظر قليلاً.';
  }
  if (status === 404 || lower.includes('model_not_found') || lower.includes('does not exist')) {
    return language === 'en'
      ? 'Invalid URL or model name (404). Check Base URL and Model ID.'
      : 'خطأ في الرابط أو اسم النموذج (404). تحقق من رابط الأساس (Base URL) واسم النموذج (Model ID).';
  }
  if (status === 400) {
    return language === 'en'
      ? 'The provider rejected this request (400). Check the model name and settings.'
      : 'رفض المزوّد الطلب (400). تحقق من اسم النموذج وإعدادات الرابط.';
  }
  if (status >= 500) {
    return language === 'en'
      ? `Provider is temporarily unavailable (${status}).`
      : `خدمة المزوّد غير متاحة مؤقتاً (${status}). أعد المحاولة بعد لحظات.`;
  }
  return language === 'en'
    ? 'Could not connect to the provider. Check the Base URL and your connection.'
    : 'تعذر الاتصال بالمزوّد. تحقق من الرابط والإنترنت ثم أعد المحاولة.';
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: ac.signal });
  } finally {
    clearTimeout(timer);
  }
}

function isTransientProbeStatus(status: number): boolean {
  return status === 503 || status === 502 || status === 504 || status === 429 || status === 500;
}

/**
 * Fast live model discovery (8s) + parallel top-4 generation probe (6s per request).
 * If GET /models verifies the key (200 OK) and all probes hit transient overload/timeouts,
 * saves the key gracefully with the #1 ranked active model so chat can auto-failover across models.
 * Stateless: never logs or persists user keys.
 */
export async function testByokConnection(
  config: ByokHeaderConfig,
  language: 'ar' | 'en' = 'ar'
): Promise<ByokTestResult> {
  const isAr = language === 'ar';
  const keyCheck = sanitizeApiKey(config.apiKey, language);
  if (!keyCheck.ok) {
    return {
      ok: false,
      status: 400,
      errorKind: keyCheck.errorKind,
      connectionMode: 'proxy',
      message: keyCheck.message,
    };
  }
  const cleanKey = keyCheck.key;
  const preset = BYOK_PROVIDER_PRESETS[config.provider];
  const normalizedBase = normalizeByokBaseUrl(config.provider, config.baseUrl);
  const rawExplicitModel =
    config.provider === 'gemini'
      ? stripGeminiModelsPrefix(config.model || '')
      : (config.model || '').trim();
  const explicitModel = isImageOrNonChatModel(rawExplicitModel) ? '' : rawExplicitModel;

  try {
    // --- 1. Google Gemini Native Protocol (unless user explicitly wrote /openai) ---
    if (config.provider === 'gemini' && !/\/openai$/i.test(normalizedBase)) {
      const origin = normalizedBase;
      const listUrls = [`${origin}/v1beta/models`, `${origin}/v1/models`];
      let discoveredModels: string[] = [];
      let listOk = false;
      let lastListStatus = 0;
      let lastListBody = '';
      let lastListUrl = listUrls[0];

      for (const candidateUrl of listUrls) {
        lastListUrl = candidateUrl;
        const r = await fetchWithTimeout(
          candidateUrl,
          {
            method: 'GET',
            headers: { 'x-goog-api-key': cleanKey },
            redirect: 'manual',
          },
          8_000
        );
        const body = await r.text();
        if (r.ok) {
          try {
            const parsed = JSON.parse(body) as { models?: RawModelDescriptor[] };
            discoveredModels = filterAndRankChatModels('gemini', parsed.models ?? []);
            listOk = true;
            break;
          } catch {
            // Fall through with parse failure
          }
        }
        lastListStatus = r.status;
        lastListBody = body;
        if (r.status !== 404) break;
      }

      if (!listOk) {
        const diag = diagnoseByokError({
          status: lastListStatus,
          rawBody: lastListBody,
          apiKey: cleanKey,
          testedUrl: lastListUrl,
          language,
        });
        return {
          ok: false,
          status: lastListStatus || 502,
          testedUrl: lastListUrl,
          connectionMode: 'proxy',
          ...diag,
        };
      }

      const ranked = [
        ...(explicitModel ? [explicitModel] : []),
        ...discoveredModels.filter((m) => m !== explicitModel),
        ...preset.suggestedModels.filter((m) => m !== explicitModel && !discoveredModels.includes(m)),
      ].filter((m) => m && !isImageOrNonChatModel(m));
      const topCandidates = ranked.slice(0, 4);

      const probeResults = await Promise.allSettled(
        topCandidates.map(async (modelCandidate) => {
          const testUrl = `${origin}/v1beta/models/${encodeURIComponent(modelCandidate)}:generateContent`;
          const res = await fetchWithTimeout(
            testUrl,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'x-goog-api-key': cleanKey,
              },
              body: JSON.stringify({
                contents: [{ parts: [{ text: 'hi' }] }],
                generationConfig: { maxOutputTokens: 8 },
              }),
              redirect: 'manual',
            },
            6_000
          );
          const text = await res.text();
          return { modelCandidate, testUrl, status: res.status, ok: res.ok, body: text };
        })
      );

      let winner: string | null = null;
      let authErr: { status: number; rawBody: string; testedUrl: string; testedModel: string } | null = null;
      let lastNonAuthErr: { status: number; rawBody: string; testedUrl: string; testedModel: string } | null = null;
      let recommendedHint: string | null = null;
      let sawTransient = false;

      for (const item of probeResults) {
        if (item.status === 'fulfilled') {
          const val = item.value;
          if (val.ok) {
            if (!winner) winner = val.modelCandidate;
          } else if (val.status === 401 || val.status === 403) {
            if (!authErr) {
              authErr = {
                status: val.status,
                rawBody: val.body,
                testedUrl: val.testUrl,
                testedModel: val.modelCandidate,
              };
            }
          } else {
            if (isTransientProbeStatus(val.status)) sawTransient = true;
            lastNonAuthErr = {
              status: val.status,
              rawBody: val.body,
              testedUrl: val.testUrl,
              testedModel: val.modelCandidate,
            };
            const hint = extractRecommendedGeminiModel(val.body);
            if (hint && !topCandidates.includes(hint) && !recommendedHint) {
              recommendedHint = hint;
            }
          }
        } else {
          sawTransient = true;
        }
      }

      // If Google explicitly recommended a newer replacement model we didn't probe yet, give it one fast 6s probe.
      if (!winner && recommendedHint) {
        const hintUrl = `${origin}/v1beta/models/${encodeURIComponent(recommendedHint)}:generateContent`;
        try {
          const hintRes = await fetchWithTimeout(
            hintUrl,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'x-goog-api-key': cleanKey,
              },
              body: JSON.stringify({
                contents: [{ parts: [{ text: 'hi' }] }],
                generationConfig: { maxOutputTokens: 8 },
              }),
              redirect: 'manual',
            },
            6_000
          );
          const hintBody = await hintRes.text();
          if (hintRes.ok) {
            winner = recommendedHint;
          } else if (isTransientProbeStatus(hintRes.status)) {
            sawTransient = true;
          } else {
            lastNonAuthErr = {
              status: hintRes.status,
              rawBody: hintBody,
              testedUrl: hintUrl,
              testedModel: recommendedHint,
            };
          }
        } catch {
          sawTransient = true;
        }
      }

      if (winner) {
        const availableList = Array.from(
          new Set([winner, ...discoveredModels.filter((m) => m !== winner)])
        ).slice(0, 60);
        const noteSuffix = sawTransient
          ? isAr
            ? ' (تم تجاوز نموذج مزدحم تلقائياً)'
            : ' (auto-skipped overloaded model)'
          : '';
        return {
          ok: true,
          provider: 'gemini',
          baseUrl: origin,
          model: winner,
          availableModels: availableList,
          capabilities: getModelCapabilities('gemini', winner),
          connectionMode: 'proxy',
          message: isAr
            ? `نجح الاتصال بـ Google Gemini — النموذج المختار تلقائياً: ${winner}${noteSuffix}`
            : `Connected to Google Gemini — auto-selected model: ${winner}${noteSuffix}`,
        };
      }

      if (authErr && !sawTransient) {
        const diag = diagnoseByokError({
          status: authErr.status,
          rawBody: authErr.rawBody,
          apiKey: cleanKey,
          testedUrl: authErr.testedUrl,
          testedModel: authErr.testedModel,
          language,
        });
        return {
          ok: false,
          status: authErr.status,
          testedUrl: authErr.testedUrl,
          testedModel: authErr.testedModel,
          connectionMode: 'proxy',
          ...diag,
        };
      }

      // Key IS verified via GET /models (200 OK): save gracefully on transient overload or available model list!
      if (listOk && (sawTransient || recommendedHint || discoveredModels.length > 0)) {
        const fallbackBest =
          recommendedHint || discoveredModels[0] || topCandidates[0] || preset.defaultModel;
        const availableList = Array.from(
          new Set([fallbackBest, ...discoveredModels.filter((m) => m !== fallbackBest)])
        ).slice(0, 60);
        return {
          ok: true,
          provider: 'gemini',
          baseUrl: origin,
          model: fallbackBest,
          availableModels: availableList,
          capabilities: getModelCapabilities('gemini', fallbackBest),
          connectionMode: 'proxy',
          savedDespiteOverload: true,
          message: isAr
            ? `تم التحقق من صحة مفتاحك وحفظه بنجاح (${fallbackBest}). خوادم Google مزدحمة مؤقتاً الآن؛ سيبدّل التطبيق تلقائياً بين نماذج مفتاحك المتاحة عند إرسال رسالتك.`
            : `Your API key is verified and saved (${fallbackBest}). Google servers are temporarily busy; the app will auto-try your available models when you chat.`,
        };
      }

      const finalErr = lastNonAuthErr ?? {
        status: 503,
        rawBody: '',
        testedUrl: `${origin}/v1beta/models`,
        testedModel: explicitModel || 'none',
      };
      const diag = diagnoseByokError({
        status: finalErr.status,
        rawBody: finalErr.rawBody,
        apiKey: cleanKey,
        testedUrl: finalErr.testedUrl,
        testedModel: finalErr.testedModel,
        language,
      });
      return {
        ok: false,
        status: finalErr.status,
        testedUrl: finalErr.testedUrl,
        testedModel: finalErr.testedModel,
        connectionMode: 'proxy',
        ...diag,
      };
    }

    // --- 2. Anthropic Claude Protocol ---
    if (config.provider === 'anthropic') {
      const validated = validateSafeByokBaseUrl(normalizedBase);
      if (!validated.ok) {
        return { ok: false, status: 400, errorKind: 'bad_request', connectionMode: 'proxy', message: validated.error };
      }
      const cleanBase = normalizeByokBaseUrl('anthropic', validated.baseUrl);
      const listUrl = `${cleanBase}/models`;
      let discoveredModels: string[] = [];
      let listOk = false;

      const listRes = await fetchWithTimeout(
        listUrl,
        {
          method: 'GET',
          headers: {
            'x-api-key': cleanKey,
            'anthropic-version': '2023-06-01',
          },
          redirect: 'manual',
        },
        8_000
      );
      const listBody = await listRes.text();
      if (listRes.ok) {
        listOk = true;
        try {
          const parsed = JSON.parse(listBody) as { data?: RawModelDescriptor[] };
          discoveredModels = filterAndRankChatModels('anthropic', parsed.data ?? []);
        } catch {
          // continue with suggested fallback
        }
      } else if (listRes.status === 401 || listRes.status === 403 || listRes.status === 429) {
        const diag = diagnoseByokError({
          status: listRes.status,
          rawBody: listBody,
          apiKey: cleanKey,
          testedUrl: listUrl,
          language,
        });
        return { ok: false, status: listRes.status, testedUrl: listUrl, connectionMode: 'proxy', ...diag };
      }

      const candidates = [
        ...(explicitModel ? [explicitModel] : []),
        ...discoveredModels.filter((m) => m !== explicitModel),
        ...preset.suggestedModels.filter((m) => m !== explicitModel && !discoveredModels.includes(m)),
      ]
        .filter((m) => m && !isImageOrNonChatModel(m))
        .slice(0, 4);

      const chatUrl = `${cleanBase}/messages`;
      const probeResults = await Promise.allSettled(
        candidates.map(async (modelCandidate) => {
          const res = await fetchWithTimeout(
            chatUrl,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'x-api-key': cleanKey,
                'anthropic-version': '2023-06-01',
              },
              body: JSON.stringify({
                model: modelCandidate,
                max_tokens: 8,
                messages: [{ role: 'user', content: 'hi' }],
              }),
              redirect: 'manual',
            },
            6_000
          );
          const text = await res.text();
          return { modelCandidate, status: res.status, ok: res.ok, body: text };
        })
      );

      let winner: string | null = null;
      let authErr: { status: number; rawBody: string; testedModel: string } | null = null;
      let lastNonAuthErr: { status: number; rawBody: string; testedModel: string } | null = null;
      let sawTransient = false;

      for (const item of probeResults) {
        if (item.status === 'fulfilled') {
          const val = item.value;
          if (val.ok) {
            if (!winner) winner = val.modelCandidate;
          } else if (val.status === 401 || val.status === 403) {
            if (!authErr) authErr = { status: val.status, rawBody: val.body, testedModel: val.modelCandidate };
          } else {
            if (isTransientProbeStatus(val.status)) sawTransient = true;
            lastNonAuthErr = { status: val.status, rawBody: val.body, testedModel: val.modelCandidate };
          }
        } else {
          sawTransient = true;
        }
      }

      if (winner) {
        return {
          ok: true,
          provider: 'anthropic',
          baseUrl: cleanBase,
          model: winner,
          availableModels: discoveredModels.length ? discoveredModels : [winner],
          capabilities: getModelCapabilities('anthropic', winner),
          connectionMode: 'proxy',
          message: isAr
            ? `نجح الاتصال بـ Anthropic Claude — النموذج المختار تلقائياً: ${winner}`
            : `Connected to Anthropic Claude — auto-selected model: ${winner}`,
        };
      }

      if (authErr && !sawTransient) {
        const diag = diagnoseByokError({
          status: authErr.status,
          rawBody: authErr.rawBody,
          apiKey: cleanKey,
          testedUrl: chatUrl,
          testedModel: authErr.testedModel,
          language,
        });
        return {
          ok: false,
          status: authErr.status,
          testedUrl: chatUrl,
          testedModel: authErr.testedModel,
          connectionMode: 'proxy',
          ...diag,
        };
      }

      if (listOk && sawTransient && candidates.length > 0) {
        const best = discoveredModels[0] || candidates[0];
        return {
          ok: true,
          provider: 'anthropic',
          baseUrl: cleanBase,
          model: best,
          availableModels: discoveredModels.length ? discoveredModels : [best],
          capabilities: getModelCapabilities('anthropic', best),
          connectionMode: 'proxy',
          savedDespiteOverload: true,
          message: isAr
            ? `تم التحقق من صحة مفتاحك وحفظه (Claude: ${best}). خوادم المزوّد مزدحمة مؤقتاً الآن؛ سيبدّل التطبيق تلقائياً بين نماذجك المتاحة عند الدردشة.`
            : `Key verified and saved (Claude: ${best}). Provider servers are temporarily busy.`,
        };
      }

      const finalErr = lastNonAuthErr ?? { status: 503, rawBody: '', testedModel: candidates[0] || 'none' };
      const diag = diagnoseByokError({
        status: finalErr.status,
        rawBody: finalErr.rawBody,
        apiKey: cleanKey,
        testedUrl: chatUrl,
        testedModel: finalErr.testedModel,
        language,
      });
      return {
        ok: false,
        status: finalErr.status,
        testedUrl: chatUrl,
        testedModel: finalErr.testedModel,
        connectionMode: 'proxy',
        ...diag,
      };
    }

    // --- 3. OpenAI-Compatible Providers (OpenAI, Groq, OpenRouter, DeepSeek, Custom) ---
    const validated = validateSafeByokBaseUrl(normalizedBase);
    if (!validated.ok) {
      return { ok: false, status: 400, errorKind: 'bad_request', connectionMode: 'proxy', message: validated.error };
    }
    const cleanBase = normalizeByokBaseUrl(config.provider, validated.baseUrl);
    const listUrl = `${cleanBase}/models`;
    const authHeaders: Record<string, string> = {
      Authorization: `Bearer ${cleanKey}`,
    };
    if (config.provider === 'openrouter') authHeaders['X-Title'] = 'smax';

    let discoveredModels: string[] = [];
    let listOk = false;
    const listRes = await fetchWithTimeout(
      listUrl,
      {
        method: 'GET',
        headers: authHeaders,
        redirect: 'manual',
      },
      8_000
    );
    const listBody = await listRes.text();
    if (listRes.ok) {
      listOk = true;
      try {
        const parsed = JSON.parse(listBody) as { data?: RawModelDescriptor[] };
        discoveredModels = filterAndRankChatModels(config.provider, parsed.data ?? []);
      } catch {
        // fallback below
      }
    } else if (listRes.status === 401 || listRes.status === 403 || listRes.status === 429) {
      const diag = diagnoseByokError({
        status: listRes.status,
        rawBody: listBody,
        apiKey: cleanKey,
        testedUrl: listUrl,
        language,
      });
      return { ok: false, status: listRes.status, testedUrl: listUrl, connectionMode: 'proxy', ...diag };
    } else if (listRes.status === 404 && !explicitModel && preset.suggestedModels.length === 0) {
      const diag = diagnoseByokError({
        status: 404,
        rawBody: listBody,
        apiKey: cleanKey,
        testedUrl: listUrl,
        language,
      });
      return { ok: false, status: 404, testedUrl: listUrl, connectionMode: 'proxy', ...diag };
    }

    const candidates = [
      ...(explicitModel ? [explicitModel] : []),
      ...discoveredModels.filter((m) => m !== explicitModel),
      ...preset.suggestedModels.filter((m) => m !== explicitModel && !discoveredModels.includes(m)),
    ]
      .filter((m) => m && !isImageOrNonChatModel(m))
      .slice(0, 4);

    if (candidates.length === 0) {
      return {
        ok: false,
        status: 400,
        errorKind: 'provider_404',
        testedUrl: listUrl,
        connectionMode: 'proxy',
        message: isAr
          ? 'لم تُعثر على نماذج محادثة نشطة لهذا المفتاح. أدخل اسم النموذج في «إعدادات متقدمة».'
          : 'No active chat models found for this key. Specify a Model ID in Advanced Settings.',
      };
    }

    const chatUrl = formatOpenAiChatCompletionsUrl(cleanBase);
    const probeResults = await Promise.allSettled(
      candidates.map(async (modelCandidate) => {
        const res = await fetchWithTimeout(
          chatUrl,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...authHeaders,
            },
            body: JSON.stringify({
              model: modelCandidate,
              messages: [{ role: 'user', content: 'hi' }],
              max_tokens: 8,
            }),
            redirect: 'manual',
          },
          6_000
        );
        const text = await res.text();
        return { modelCandidate, status: res.status, ok: res.ok, body: text };
      })
    );

    let winner: string | null = null;
    let authErr: { status: number; rawBody: string; testedModel: string } | null = null;
    let lastNonAuthErr: { status: number; rawBody: string; testedModel: string } | null = null;
    let sawTransient = false;

    for (const item of probeResults) {
      if (item.status === 'fulfilled') {
        const val = item.value;
        if (val.ok) {
          if (!winner) winner = val.modelCandidate;
        } else if (val.status === 401 || val.status === 403) {
          if (!authErr) authErr = { status: val.status, rawBody: val.body, testedModel: val.modelCandidate };
        } else {
          if (isTransientProbeStatus(val.status)) sawTransient = true;
          lastNonAuthErr = { status: val.status, rawBody: val.body, testedModel: val.modelCandidate };
        }
      } else {
        sawTransient = true;
      }
    }

    if (winner) {
      return {
        ok: true,
        provider: config.provider,
        baseUrl: cleanBase,
        model: winner,
        availableModels: discoveredModels.length ? discoveredModels : [winner],
        capabilities: getModelCapabilities(config.provider, winner),
        connectionMode: 'proxy',
        message: isAr
          ? `نجح الاتصال بالمزوّد (${preset.shortLabel}) — النموذج المختار تلقائياً: ${winner}`
          : `Connected (${preset.shortLabel}) — auto-selected model: ${winner}`,
      };
    }

    if (authErr && !sawTransient) {
      const diag = diagnoseByokError({
        status: authErr.status,
        rawBody: authErr.rawBody,
        apiKey: cleanKey,
        testedUrl: chatUrl,
        testedModel: authErr.testedModel,
        language,
      });
      return {
        ok: false,
        status: authErr.status,
        testedUrl: chatUrl,
        testedModel: authErr.testedModel,
        connectionMode: 'proxy',
        ...diag,
      };
    }

    if (listOk && sawTransient && candidates.length > 0) {
      const best = discoveredModels[0] || candidates[0];
      return {
        ok: true,
        provider: config.provider,
        baseUrl: cleanBase,
        model: best,
        availableModels: discoveredModels.length ? discoveredModels : [best],
        capabilities: getModelCapabilities(config.provider, best),
        connectionMode: 'proxy',
        savedDespiteOverload: true,
        message: isAr
          ? `تم التحقق من صحة مفتاحك وحفظه (${preset.shortLabel}: ${best}). خوادم المزوّد مزدحمة مؤقتاً الآن؛ سيبدّل التطبيق تلقائياً بين نماذجك المتاحة عند الدردشة.`
          : `Key verified and saved (${preset.shortLabel}: ${best}). Provider servers are temporarily busy.`,
      };
    }

    const finalErr = lastNonAuthErr ?? { status: 503, rawBody: '', testedModel: candidates[0] };
    const diag = diagnoseByokError({
      status: finalErr.status,
      rawBody: finalErr.rawBody,
      apiKey: cleanKey,
      testedUrl: chatUrl,
      testedModel: finalErr.testedModel,
      language,
    });
    return {
      ok: false,
      status: finalErr.status,
      testedUrl: chatUrl,
      testedModel: finalErr.testedModel,
      connectionMode: 'proxy',
      ...diag,
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false,
      status: isAbort ? 504 : 502,
      errorKind: isAbort ? 'server_error' : 'network_cors',
      connectionMode: 'proxy',
      message: isAbort
        ? isAr
          ? 'انتهت مهلة اختبار الاتصال. تحقق من الإنترنت وحاول مجدداً.'
          : 'Connection test timed out. Check your internet and try again.'
        : isAr
          ? 'تعذر الوصول إلى رابط المزوّد من الخادم الوسيط. تأكد من الرابط واتصال الإنترنت.'
          : 'Could not reach the provider URL from the backend proxy.',
    };
  }
}

function buildOpenAiMessages(params: {
  prompt: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  attachments: MultimodalAttachmentInput[];
  activePageContext?: { docName: string; pageNumber: number; pageText: string } | null;
  workspaceContext?: StudentWorkspaceContext | null;
  language: 'ar' | 'en';
  allowImages: boolean;
}) {
  const sys = buildSystemPromptForGenericProvider(params.workspaceContext, params.language);
  const messages: Array<{ role: 'system' | 'user' | 'assistant'; content: unknown }> = [
    { role: 'system', content: sys },
  ];

  for (const h of params.history.slice(-MAX_CHAT_HISTORY_TURNS)) {
    messages.push({ role: h.role, content: String(h.content || '').slice(0, 6000) });
  }

  const textParts: string[] = [];
  if (params.activePageContext?.pageText?.trim()) {
    textParts.push(
      `<ACTIVE_READER_CONTEXT document="${params.activePageContext.docName}" page="${params.activePageContext.pageNumber}">\n${params.activePageContext.pageText.trim().slice(0, 12000)}\n</ACTIVE_READER_CONTEXT>`
    );
  }
  const imageParts: Array<{ type: 'image_url'; image_url: { url: string } }> = [];
  for (const att of params.attachments) {
    if (att.extractedText?.trim()) {
      textParts.push(
        `<ATTACHED_DOCUMENT name="${att.name}">\n${att.extractedText.trim().slice(0, 24000)}\n</ATTACHED_DOCUMENT>`
      );
    } else if (att.kind === 'image' && att.dataBase64 && params.allowImages) {
      const mime = att.mimeType || 'image/jpeg';
      imageParts.push({
        type: 'image_url',
        image_url: { url: `data:${mime};base64,${att.dataBase64}` },
      });
    }
  }
  textParts.push(params.prompt.trim() || 'ساعدني في هذا المرفق.');

  if (imageParts.length > 0) {
    messages.push({
      role: 'user',
      content: [{ type: 'text', text: textParts.join('\n\n') }, ...imageParts],
    });
  } else {
    messages.push({ role: 'user', content: textParts.join('\n\n') });
  }

  return messages;
}

async function* streamOpenAiCompatible(params: {
  config: ByokHeaderConfig;
  prompt: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  attachments: MultimodalAttachmentInput[];
  activePageContext?: { docName: string; pageNumber: number; pageText: string } | null;
  workspaceContext?: StudentWorkspaceContext | null;
  language: 'ar' | 'en';
  abortSignal?: AbortSignal;
}): AsyncGenerator<StreamAssistantEvent> {
  const validated = validateSafeByokBaseUrl(params.config.baseUrl);
  if (!validated.ok) {
    throw Object.assign(new Error(validated.error), { status: 400 });
  }
  const caps = getModelCapabilities(params.config.provider, params.config.model);
  const endpoint = formatOpenAiChatCompletionsUrl(validated.baseUrl);

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${params.config.apiKey}`,
  };
  if (params.config.provider === 'openrouter') {
    headers['X-Title'] = 'smax';
  }

  const messages = buildOpenAiMessages({
    prompt: params.prompt,
    history: params.history,
    attachments: params.attachments,
    activePageContext: params.activePageContext,
    workspaceContext: params.workspaceContext,
    language: params.language,
    allowImages: caps.supportsImages,
  });

  const controller = new AbortController();
  const forwardAbort = () => controller.abort();
  if (params.abortSignal) {
    if (params.abortSignal.aborted) return;
    params.abortSignal.addEventListener('abort', forwardAbort, { once: true });
  }
  let timer: ReturnType<typeof setTimeout> | null = null;
  const resetAttemptTimer = (ms: number) => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => controller.abort(), ms);
  };
  resetAttemptTimer(15_000);

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: params.config.model,
        messages,
        stream: true,
      }),
      redirect: 'manual',
      signal: controller.signal,
    });
    resetAttemptTimer(20_000);

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      const clean = redactSecrets(errText.slice(0, 300), [params.config.apiKey]);
      throw Object.assign(new Error(`HTTP_${res.status}: ${clean}`), { status: res.status });
    }

    yield {
      type: 'meta',
      model: `${BYOK_PROVIDER_PRESETS[params.config.provider].shortLabel}/${params.config.model}`,
      switchedModel: false,
    };

    const ct = res.headers.get('content-type') || '';
    if (!res.body || ct.includes('application/json')) {
      const json = (await res.json().catch(() => null)) as {
        choices?: Array<{ message?: { content?: string } }>;
      } | null;
      const content = json?.choices?.[0]?.message?.content;
      if (typeof content === 'string' && content.trim()) {
        yield { type: 'delta', text: content };
        return;
      }
      throw Object.assign(new Error('EMPTY_UPSTREAM_RESPONSE'), { status: 502 });
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let yieldedAny = false;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      resetAttemptTimer(20_000);
      buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');
      const frames = buffer.split('\n\n');
      buffer = frames.pop() ?? '';

      for (const frame of frames) {
        for (const line of frame.split('\n')) {
          if (!line.startsWith('data:')) continue;
          const payload = line.slice(5).trim();
          if (!payload || payload === '[DONE]') continue;
          try {
            const parsed = JSON.parse(payload) as {
              choices?: Array<{ delta?: { content?: string } }>;
            };
            const delta = parsed.choices?.[0]?.delta?.content;
            if (typeof delta === 'string' && delta.length > 0) {
              yieldedAny = true;
              yield { type: 'delta', text: delta };
            }
          } catch {
            // ignore keepalive/partial SSE
          }
        }
      }
    }

    if (!yieldedAny) {
      throw Object.assign(new Error('EMPTY_UPSTREAM_RESPONSE'), { status: 502 });
    }
  } finally {
    if (timer) clearTimeout(timer);
    params.abortSignal?.removeEventListener('abort', forwardAbort);
  }
}

async function* streamAnthropicMessages(params: {
  config: ByokHeaderConfig;
  prompt: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  attachments: MultimodalAttachmentInput[];
  activePageContext?: { docName: string; pageNumber: number; pageText: string } | null;
  workspaceContext?: StudentWorkspaceContext | null;
  language: 'ar' | 'en';
  abortSignal?: AbortSignal;
}): AsyncGenerator<StreamAssistantEvent> {
  const validated = validateSafeByokBaseUrl(params.config.baseUrl);
  if (!validated.ok) {
    throw Object.assign(new Error(validated.error), { status: 400 });
  }

  const systemPrompt = buildSystemPromptForGenericProvider(params.workspaceContext, params.language);
  const messages: Array<{ role: 'user' | 'assistant'; content: unknown }> = [];
  for (const h of params.history.slice(-MAX_CHAT_HISTORY_TURNS)) {
    messages.push({ role: h.role, content: String(h.content || '').slice(0, 6000) });
  }

  const contentBlocks: Array<Record<string, unknown>> = [];
  if (params.activePageContext?.pageText?.trim()) {
    contentBlocks.push({
      type: 'text',
      text: `<ACTIVE_READER_CONTEXT document="${params.activePageContext.docName}" page="${params.activePageContext.pageNumber}">\n${params.activePageContext.pageText.trim().slice(0, 12000)}\n</ACTIVE_READER_CONTEXT>`,
    });
  }
  for (const att of params.attachments) {
    if (att.extractedText?.trim()) {
      contentBlocks.push({
        type: 'text',
        text: `<ATTACHED_DOCUMENT name="${att.name}">\n${att.extractedText.trim().slice(0, 24000)}\n</ATTACHED_DOCUMENT>`,
      });
    } else if (att.kind === 'image' && att.dataBase64) {
      contentBlocks.push({
        type: 'image',
        source: {
          type: 'base64',
          media_type: att.mimeType || 'image/jpeg',
          data: att.dataBase64,
        },
      });
    } else if (att.kind === 'pdf' && att.dataBase64) {
      contentBlocks.push({
        type: 'document',
        source: {
          type: 'base64',
          media_type: 'application/pdf',
          data: att.dataBase64,
        },
      });
    }
  }
  contentBlocks.push({ type: 'text', text: params.prompt.trim() || 'ساعدني في هذا المرفق.' });
  messages.push({ role: 'user', content: contentBlocks });

  const controller = new AbortController();
  const forwardAbort = () => controller.abort();
  if (params.abortSignal) {
    if (params.abortSignal.aborted) return;
    params.abortSignal.addEventListener('abort', forwardAbort, { once: true });
  }
  const timer = setTimeout(() => controller.abort(), 20_000);

  try {
    const res = await fetch(`${validated.baseUrl}/v1/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': params.config.apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: params.config.model,
        max_tokens: 2048,
        system: systemPrompt,
        messages,
      }),
      redirect: 'manual',
      signal: controller.signal,
    });

    const raw = await res.text();
    if (!res.ok) {
      throw Object.assign(new Error(`HTTP_${res.status}: ${redactSecrets(raw.slice(0, 300), [params.config.apiKey])}`), {
        status: res.status,
      });
    }
    const parsed = JSON.parse(raw) as {
      content?: Array<{ type?: string; text?: string }>;
    };
    const text = (parsed.content || [])
      .filter((c) => c.type === 'text' && typeof c.text === 'string')
      .map((c) => c.text)
      .join('\n')
      .trim();

    if (!text) {
      throw Object.assign(new Error('EMPTY_UPSTREAM_RESPONSE'), { status: 502 });
    }

    yield {
      type: 'meta',
      model: `Claude/${params.config.model}`,
      switchedModel: false,
    };
    yield { type: 'delta', text };
  } finally {
    clearTimeout(timer);
    params.abortSignal?.removeEventListener('abort', forwardAbort);
  }
}

function getGeminiGenerationBucket(modelId: string): string | null {
  const m = modelId.toLowerCase().match(/gemini-(\d+)(?:\.\d+)?/);
  return m ? m[1] : null;
}

function buildByokModelFailoverList(config: ByokHeaderConfig): string[] {
  const preset = BYOK_PROVIDER_PRESETS[config.provider];
  const primaryRaw = config.model?.trim() || preset.defaultModel;
  const primary = config.provider === 'gemini' ? stripGeminiModelsPrefix(primaryRaw) : primaryRaw;
  const extras = (config.availableModels ?? []).map((m) =>
    config.provider === 'gemini' ? stripGeminiModelsPrefix(m) : m.trim()
  );
  const suggested = (preset.suggestedModels ?? []).map((m) =>
    config.provider === 'gemini' ? stripGeminiModelsPrefix(m) : m.trim()
  );

  const uniqueExtras: string[] = [];
  const seen = new Set<string>();
  if (primary && !isImageOrNonChatModel(primary)) {
    seen.add(primary);
  }
  for (const candidate of [...extras, ...suggested]) {
    if (!candidate || seen.has(candidate) || isImageOrNonChatModel(candidate)) continue;
    seen.add(candidate);
    uniqueExtras.push(candidate);
  }

  const out: string[] = [];
  if (primary && !isImageOrNonChatModel(primary)) {
    out.push(primary);
  }

  // Prefer a different Gemini major generation (e.g., 2.x backup when primary is 3.x) for Slot 2
  // so failover avoids an entire overloaded model generation at Google.
  if (config.provider === 'gemini' && out.length === 1 && uniqueExtras.length > 1) {
    const primaryGen = getGeminiGenerationBucket(out[0]);
    if (primaryGen) {
      const diffGenIdx = uniqueExtras.findIndex((m) => {
        const gen = getGeminiGenerationBucket(m);
        return gen !== null && gen !== primaryGen;
      });
      if (diffGenIdx > 0) {
        const [diffGenModel] = uniqueExtras.splice(diffGenIdx, 1);
        uniqueExtras.unshift(diffGenModel);
      }
    }
  }

  for (const candidate of uniqueExtras) {
    out.push(candidate);
    if (out.length >= 3) break;
  }
  return out;
}

function isModelFailoverEligibleError(err: unknown): boolean {
  const info = classifyUpstreamFailure(err);
  if (info.isAuthError) return false;
  return (
    info.status === 404 ||
    info.status === 429 ||
    info.status === 502 ||
    info.status === 503 ||
    info.status === 504
  );
}

export async function* streamWithSingleConfig(params: {
  config: ByokHeaderConfig;
  prompt: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  attachments: MultimodalAttachmentInput[];
  activePageContext?: { docId?: string; docName: string; pageNumber: number; pageText: string } | null;
  workspaceContext?: StudentWorkspaceContext | null;
  language: 'ar' | 'en';
  abortSignal?: AbortSignal;
  modelStreamRunnerOverride?: (model: string, config: ByokHeaderConfig) => AsyncGenerator<StreamAssistantEvent>;
}): AsyncGenerator<StreamAssistantEvent> {
  const rawPrimary =
    params.config.provider === 'gemini'
      ? stripGeminiModelsPrefix(params.config.model || '') || BYOK_PROVIDER_PRESETS.gemini.defaultModel
      : (params.config.model || '').trim();
  if (isImageOrNonChatModel(rawPrimary)) {
    throw Object.assign(
      new Error(
        params.config.provider === 'gemini'
          ? `لا يمكن استخدام نموذج الصور (${rawPrimary}) في المحادثات أو الأوامر. أعد تشغيل «اختبار تلقائي وحفظ» لاختيار نموذج مثل ${BYOK_PROVIDER_PRESETS.gemini.defaultModel}.`
          : `لا يمكن استخدام نموذج الصور (${rawPrimary}) في المحادثات أو الأوامر. أعد تشغيل «اختبار تلقائي وحفظ» لاختيار نموذج محادثة.`
      ),
      { status: 400, modelUsed: rawPrimary }
    );
  }

  const queue = buildByokModelFailoverList(params.config);
  const tried = new Set<string>();
  const hasAttachments = params.attachments.length > 0;
  const isHeavyPrompt =
    hasAttachments ||
    params.history.length > 0 ||
    params.prompt.trim().length > 80 ||
    /(?:طبق|طبّق|نفذ|نفّذ|خطة|خطه|جدول|اضف|أضف|عدل|عدّل|احذف|امسح|apply|plan|schedule|add|edit|delete)/i.test(
      params.prompt
    );
  const deadlineMs = Date.now() + (isHeavyPrompt ? 62_000 : 42_000);
  const perModelTimeoutMs = isHeavyPrompt ? 24_000 : 14_000;
  let lastErr: unknown = null;

  const geminiClient =
    params.config.provider === 'gemini' && !params.modelStreamRunnerOverride
      ? new GoogleGenAI({ apiKey: params.config.apiKey })
      : null;

  for (let i = 0; i < queue.length && tried.size < 3; i++) {
    const model = queue[i];
    if (!model || tried.has(model) || isImageOrNonChatModel(model)) continue;
    if (params.abortSignal?.aborted) return;
    tried.add(model);

    const remainingMs = Math.max(8_000, deadlineMs - Date.now());
    const firstChunkTimeoutMs = Math.min(perModelTimeoutMs, remainingMs);
    const modelConfig: ByokHeaderConfig = { ...params.config, model };
    let emittedDelta = false;
    const isFailoverAttempt = tried.size > 1;

    try {
      const iter = params.modelStreamRunnerOverride
        ? params.modelStreamRunnerOverride(model, modelConfig)
        : params.config.provider === 'gemini'
          ? streamAssistantChatAi({
              prompt: params.prompt,
              history: params.history,
              attachments: params.attachments,
              activePageContext: params.activePageContext,
              workspaceContext: params.workspaceContext,
              language: params.language,
              abortSignal: params.abortSignal,
              clientOverride: geminiClient!,
              modelOverride: model,
              firstChunkTimeoutMs,
            })
          : params.config.provider === 'anthropic'
            ? streamAnthropicMessages({ ...params, config: modelConfig })
            : streamOpenAiCompatible({ ...params, config: modelConfig });

      for await (const evt of iter) {
        if (evt.type === 'delta') emittedDelta = true;
        if (evt.type === 'meta' && isFailoverAttempt) {
          yield {
            ...evt,
            switchedModel: true,
            switchReason: 'model_failover',
          };
        } else {
          yield evt;
        }
      }
      return;
    } catch (err) {
      if (params.abortSignal?.aborted) return;
      lastErr = err;
      if (err && typeof err === 'object' && !(err as { modelUsed?: string }).modelUsed) {
        try {
          (err as { modelUsed?: string }).modelUsed = model;
        } catch {
          // ignore frozen error
        }
      }

      if (params.config.provider === 'gemini') {
        const hint = extractRecommendedGeminiModel(err instanceof Error ? err.message : String(err ?? ''));
        if (hint && !tried.has(hint) && !queue.includes(hint)) {
          queue.splice(i + 1, 0, hint);
        }
      }

      const canRetryNextModel =
        !emittedDelta &&
        isModelFailoverEligibleError(err) &&
        i + 1 < queue.length &&
        tried.size < 3 &&
        deadlineMs - Date.now() >= 8_000;

      if (canRetryNextModel) {
        yield { type: 'reset' };
        continue;
      }
      throw err;
    }
  }

  throw lastErr ?? Object.assign(new Error('ALL_BYOK_MODELS_FAILED'), { status: 503 });
}

/**
 * Silent multi-key failover across the user's own BYOK keys.
 * - Filters to media-capable keys when images/PDF/audio are attached.
 * - Skips cooled-down keys (tracked only by hashed fingerprint, never raw key).
 * - Switches automatically to the next key without emitting a scary failover message.
 * - Never falls back to server Secrets.
 */
export async function* streamWithByokPool(params: {
  configs: ByokHeaderConfig[];
  prompt: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  attachments: MultimodalAttachmentInput[];
  activePageContext?: { docId?: string; docName: string; pageNumber: number; pageText: string } | null;
  workspaceContext?: StudentWorkspaceContext | null;
  language: 'ar' | 'en';
  abortSignal?: AbortSignal;
  runnerOverride?: (config: ByokHeaderConfig) => AsyncGenerator<StreamAssistantEvent>;
}): AsyncGenerator<StreamAssistantEvent> {
  if (!params.configs || params.configs.length === 0) {
    throw Object.assign(new Error('BYOK_KEYS_EMPTY'), { status: 400 });
  }

  const hasImages = params.attachments.some((a) => a.kind === 'image' && Boolean(a.dataBase64));
  const hasPdfBinary = params.attachments.some((a) => a.kind === 'pdf' && Boolean(a.dataBase64));
  const hasAudio = params.attachments.some((a) => a.kind === 'audio' && Boolean(a.dataBase64));

  const mediaCompatible = params.configs.filter((cfg) => {
    if (!hasImages && !hasPdfBinary && !hasAudio) return true;
    const caps = getModelCapabilities(cfg.provider, cfg.model);
    if (hasImages && !caps.supportsImages) return false;
    if (hasPdfBinary && !caps.supportsPdf) return false;
    if (hasAudio && !caps.supportsAudio) return false;
    return true;
  });

  if (mediaCompatible.length === 0) {
    const msg =
      params.language === 'en'
        ? 'None of your enabled API keys support this media type (image/PDF/audio). Add a multimodal key like Google Gemini.'
        : 'لا يوجد من بين مفاتيحك المفعّلة مفتاح يدعم هذا النوع من المرفقات (صورة/PDF/صوت). أضف مفتاحاً متعدد الوسائط مثل Google Gemini.';
    throw Object.assign(new Error(msg), { status: 400, code: 'unsupported_media_capability' });
  }

  const nowMs = Date.now();
  const ready = mediaCompatible.filter((cfg) => !getKeyCooldown(byokSlotFingerprint(cfg), nowMs));
  // If every user key is currently cooled down, still try them in order (user may have just replenished quota).
  const ordered = ready.length > 0 ? ready : mediaCompatible;

  let lastErr: unknown = null;
  for (let i = 0; i < ordered.length; i++) {
    const cfg = ordered[i];
    if (params.abortSignal?.aborted) return;
    let emittedDelta = false;
    try {
      const iter = params.runnerOverride
        ? params.runnerOverride(cfg)
        : streamWithSingleConfig({
            config: cfg,
            prompt: params.prompt,
            history: params.history,
            attachments: params.attachments,
            activePageContext: params.activePageContext,
            workspaceContext: params.workspaceContext,
            language: params.language,
            abortSignal: params.abortSignal,
          });

      for await (const evt of iter) {
        if (evt.type === 'delta') emittedDelta = true;
        // Keep key switching silent for the user: suppress switchedModel notice when failing over between their own keys.
        if (evt.type === 'meta') {
          yield {
            ...evt,
            switchedModel: false,
            switchReason: undefined,
          };
        } else {
          yield evt;
        }
      }
      return;
    } catch (err) {
      if (params.abortSignal?.aborted) return;
      lastErr = err;
      const info = classifyUpstreamFailure(err);
      if (info.isRetryableOnNextKey) {
        recordSlotCooldown(byokSlotFingerprint(cfg), err, Date.now(), {
          hasFallbackSlots: ordered.length > 1,
        });
      }
      if (!emittedDelta && info.isRetryableOnNextKey && i + 1 < ordered.length) {
        yield { type: 'reset' };
        continue;
      }
      throw err;
    }
  }

  throw lastErr ?? Object.assign(new Error('ALL_BYOK_KEYS_FAILED'), { status: 429 });
}

/**
 * Automatic multi-key failover across ordered server Secrets.
 * - Skips cooled-down keys automatically (minute/daily/auth cooldowns).
 * - Filters strictly to media-capable providers when request contains images/PDF/audio/tools.
 */
export async function* streamAppPoolChat(params: {
  prompt: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  attachments: MultimodalAttachmentInput[];
  activePageContext?: { docId?: string; docName: string; pageNumber: number; pageText: string } | null;
  workspaceContext?: StudentWorkspaceContext | null;
  language: 'ar' | 'en';
  abortSignal?: AbortSignal;
  slotsOverride?: ServerKeySlot[];
  streamRunnerOverride?: (slot: ServerKeySlot) => AsyncGenerator<StreamAssistantEvent>;
}): AsyncGenerator<StreamAssistantEvent> {
  const allSlots = params.slotsOverride ?? loadServerKeyPool();
  if (allSlots.length === 0) {
    throw Object.assign(new Error('GEMINI_API_KEY_MISSING'), { status: 503 });
  }

  const req: RequestMediaRequirements = {
    hasImages: params.attachments.some((a) => a.kind === 'image' && Boolean(a.dataBase64)),
    hasPdfBinary: params.attachments.some((a) => a.kind === 'pdf' && Boolean(a.dataBase64)),
    hasAudio: params.attachments.some((a) => a.kind === 'audio' && Boolean(a.dataBase64)),
    requiresTools: false,
  };

  const compatibleAll = allSlots.filter((s) => slotSupportsRequirements(s, req));
  if (compatibleAll.length === 0) {
    const errMsg =
      params.language === 'en'
        ? 'No server provider currently supports this media type (image/PDF/audio). Please add a multimodal BYOK key such as Google Gemini.'
        : 'لا يوجد مزوّد مفعّل على الخادم يدعم هذا النوع من المرفقات حالياً. يمكنك إضافة مفتاحك الخاص (مثل Google Gemini) للمتابعة فوراً.';
    throw Object.assign(new Error(errMsg), { status: 400 });
  }

  const eligible = selectEligibleSlots(allSlots, req);
  if (eligible.length === 0) {
    const soonest = Math.min(
      ...compatibleAll.map((s) => getKeyCooldown(s.slotId)?.untilMs ?? Date.now() + 60_000)
    );
    const waitSec = Math.max(5, Math.ceil((soonest - Date.now()) / 1000));
    const waitLabelAr =
      waitSec >= 3600
        ? `نحو ${Math.ceil(waitSec / 3600)} ساعة`
        : waitSec >= 90
          ? `نحو ${Math.ceil(waitSec / 60)} دقيقة`
          : `نحو ${waitSec} ثانية`;
    const msg =
      params.language === 'en'
        ? `All available app keys are temporarily cooling down. Please retry in ~${waitSec}s or use your own API key (BYOK).`
        : `انتهت حصة مفتاح التطبيق مؤقتاً. أعد المحاولة بعد ${waitLabelAr} أو أضف مفتاحك الخاص من «المفاتيح والباقة».`;
    throw Object.assign(new Error(msg), { status: 429, retryAfterSec: waitSec });
  }

  let lastErr: unknown = null;
  let switchedCount = 0;

  for (let i = 0; i < eligible.length; i++) {
    const slot = eligible[i];
    if (params.abortSignal?.aborted) return;

    let emittedDelta = false;
    try {
      const iter = params.streamRunnerOverride
        ? params.streamRunnerOverride(slot)
        : streamWithSingleConfig({
            config: {
              provider: slot.provider,
              apiKey: slot.apiKey,
              baseUrl: slot.baseUrl,
              model: slot.model,
            },
            prompt: params.prompt,
            history: params.history,
            attachments: params.attachments,
            activePageContext: params.activePageContext,
            workspaceContext: params.workspaceContext,
            language: params.language,
            abortSignal: params.abortSignal,
          });

      for await (const evt of iter) {
        if (evt.type === 'delta') emittedDelta = true;
        if (evt.type === 'meta' && switchedCount > 0) {
          yield {
            ...evt,
            switchedModel: true,
            switchReason: 'key_failover',
          };
        } else {
          yield evt;
        }
      }
      return;
    } catch (err) {
      if (params.abortSignal?.aborted) return;
      lastErr = err;
      const info = classifyUpstreamFailure(err);
      if (info.isRetryableOnNextKey) {
        recordSlotCooldown(slot.slotId, err, Date.now(), {
          hasFallbackSlots: compatibleAll.length > 1,
        });
      }
      if (!emittedDelta && info.isRetryableOnNextKey && i + 1 < eligible.length) {
        switchedCount += 1;
        yield { type: 'reset' };
        continue;
      }
      if (err && typeof err === 'object' && !(err as { modelUsed?: string }).modelUsed) {
        try {
          (err as { modelUsed?: string }).modelUsed = slot.model;
        } catch {
          // ignore frozen error
        }
      }
      throw err;
    }
  }

  throw lastErr ?? Object.assign(new Error('ALL_APP_KEYS_FAILED'), { status: 503 });
}
