export type ByokProviderId =
  | 'gemini'
  | 'groq'
  | 'openrouter'
  | 'openai'
  | 'anthropic'
  | 'deepseek'
  | 'custom';

export interface ByokProviderPreset {
  id: ByokProviderId;
  labelAr: string;
  labelEn: string;
  shortLabel: string;
  protocol: 'gemini' | 'anthropic' | 'openai';
  defaultBaseUrl: string;
  defaultModel: string;
  keyPlaceholder: string;
  keyGuideUrl?: string;
  keyGuideLabelAr?: string;
  keyGuideLabelEn?: string;
  suggestedModels: string[];
  allowCustomBaseUrl: boolean;
  supportsBrowserDirect: boolean;
}

export interface ByokConfig {
  provider: ByokProviderId;
  apiKey: string;
  baseUrl: string;
  model: string;
  availableModels?: string[];
  updatedAt: string;
}

export interface ByokKeyItem extends ByokConfig {
  id: string;
  label?: string;
  enabled: boolean;
}

export interface ModelCapabilities {
  supportsText: boolean;
  supportsImages: boolean;
  supportsPdf: boolean;
  supportsAudio: boolean;
  supportsTools: boolean;
}

export interface AiQuotaBucketStatus {
  used: number;
  limit: number;
  remaining: number;
}

export interface AiQuotaStatus {
  tier: 'free' | 'pro';
  isPro: boolean;
  byokActive: boolean;
  date: string;
  text: AiQuotaBucketStatus;
  media: AiQuotaBucketStatus;
  serverPool?: {
    totalKeys: number;
    activeKeys: number;
    mediaCapableKeys: number;
  };
}

export interface AiErrorDiagnostics {
  keySource: 'byok' | 'project_secret';
  model: string;
  httpStatus?: number;
  rawErrorFirstLine?: string;
}

export type ByokErrorKind =
  | 'project_id'
  | 'missing_key'
  | 'proxy_missing'
  | 'provider_404'
  | 'auth'
  | 'quota'
  | 'network_cors'
  | 'bad_request'
  | 'server_error';

export type ByokTestResult =
  | {
      ok: true;
      provider: ByokProviderId;
      baseUrl: string;
      model: string;
      availableModels: string[];
      capabilities: ModelCapabilities;
      connectionMode: 'proxy' | 'direct';
      savedDespiteOverload?: boolean;
      message: string;
    }
  | {
      ok: false;
      status?: number;
      errorKind: ByokErrorKind;
      testedUrl?: string;
      testedModel?: string;
      details?: string;
      connectionMode?: 'proxy' | 'direct';
      message: string;
    };

export const BYOK_STORAGE_KEY = 'smax_byok_config_v1';
export const BYOK_UPDATED_EVENT = 'smax-byok-updated';

export const PROJECT_ID_ERROR_AR =
  'هذا معرّف مشروع Google Cloud وليس مفتاح API؛ انسخ المفتاح من أيقونة النسخ بجانب اسم المفتاح';
export const PROJECT_ID_ERROR_EN =
  'This is a Google Cloud project ID, not an API key. Copy the key using the copy icon next to the key name.';

export const BYOK_PROVIDER_PRESETS: Record<ByokProviderId, ByokProviderPreset> = {
  gemini: {
    id: 'gemini',
    labelAr: 'Google Gemini',
    labelEn: 'Google Gemini',
    shortLabel: 'Gemini',
    protocol: 'gemini',
    defaultBaseUrl: 'https://generativelanguage.googleapis.com',
    defaultModel: 'gemini-3.8-flash',
    keyPlaceholder: 'AIzaSy...',
    keyGuideUrl: 'https://aistudio.google.com/app/apikey',
    keyGuideLabelAr: 'استخراج مفتاح AI Studio',
    keyGuideLabelEn: 'Get AI Studio key',
    suggestedModels: ['gemini-3.8-flash', 'gemini-2.5-flash', 'gemini-2.5-pro'],
    allowCustomBaseUrl: false,
    supportsBrowserDirect: true,
  },
  groq: {
    id: 'groq',
    labelAr: 'Groq (سريع ومجاني)',
    labelEn: 'Groq (Fast Free Tier)',
    shortLabel: 'Groq',
    protocol: 'openai',
    defaultBaseUrl: 'https://api.groq.com/openai/v1',
    defaultModel: 'llama-3.3-70b-versatile',
    keyPlaceholder: 'gsk_...',
    keyGuideUrl: 'https://console.groq.com/keys',
    keyGuideLabelAr: 'استخراج مفتاح Groq',
    keyGuideLabelEn: 'Get Groq key',
    suggestedModels: [
      'llama-3.3-70b-versatile',
      'llama-3.1-8b-instant',
      'meta-llama/llama-4-scout-17b-16e-instruct',
    ],
    allowCustomBaseUrl: false,
    supportsBrowserDirect: true,
  },
  openrouter: {
    id: 'openrouter',
    labelAr: 'OpenRouter (نماذج متعددة)',
    labelEn: 'OpenRouter (Multi-Model)',
    shortLabel: 'OpenRouter',
    protocol: 'openai',
    defaultBaseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'meta-llama/llama-3.3-70b-instruct:free',
    keyPlaceholder: 'sk-or-v1-...',
    keyGuideUrl: 'https://openrouter.ai/keys',
    keyGuideLabelAr: 'استخراج مفتاح OpenRouter',
    keyGuideLabelEn: 'Get OpenRouter key',
    suggestedModels: [
      'meta-llama/llama-3.3-70b-instruct:free',
      'google/gemini-2.5-flash',
      'qwen/qwen-2.5-72b-instruct:free',
    ],
    allowCustomBaseUrl: false,
    supportsBrowserDirect: true,
  },
  openai: {
    id: 'openai',
    labelAr: 'OpenAI (GPT)',
    labelEn: 'OpenAI (GPT)',
    shortLabel: 'OpenAI',
    protocol: 'openai',
    defaultBaseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    keyPlaceholder: 'sk-proj-...',
    keyGuideUrl: 'https://platform.openai.com/api-keys',
    keyGuideLabelAr: 'استخراج مفتاح OpenAI',
    keyGuideLabelEn: 'Get OpenAI key',
    suggestedModels: ['gpt-4o-mini', 'gpt-4.1-mini', 'gpt-4o'],
    allowCustomBaseUrl: false,
    supportsBrowserDirect: true,
  },
  anthropic: {
    id: 'anthropic',
    labelAr: 'Anthropic Claude',
    labelEn: 'Anthropic Claude',
    shortLabel: 'Claude',
    protocol: 'anthropic',
    defaultBaseUrl: 'https://api.anthropic.com/v1',
    defaultModel: 'claude-sonnet-4-20250514',
    keyPlaceholder: 'sk-ant-...',
    keyGuideUrl: 'https://console.anthropic.com/settings/keys',
    keyGuideLabelAr: 'استخراج مفتاح Anthropic',
    keyGuideLabelEn: 'Get Anthropic key',
    suggestedModels: ['claude-sonnet-4-20250514', 'claude-3-5-haiku-20241022'],
    allowCustomBaseUrl: false,
    supportsBrowserDirect: false,
  },
  deepseek: {
    id: 'deepseek',
    labelAr: 'DeepSeek',
    labelEn: 'DeepSeek',
    shortLabel: 'DeepSeek',
    protocol: 'openai',
    defaultBaseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-chat',
    keyPlaceholder: 'sk-...',
    keyGuideUrl: 'https://platform.deepseek.com/api_keys',
    keyGuideLabelAr: 'استخراج مفتاح DeepSeek',
    keyGuideLabelEn: 'Get DeepSeek key',
    suggestedModels: ['deepseek-chat', 'deepseek-reasoner'],
    allowCustomBaseUrl: true,
    supportsBrowserDirect: false,
  },
  custom: {
    id: 'custom',
    labelAr: 'مزوّد مخصّص (OpenAI Compatible)',
    labelEn: 'Custom (OpenAI Compatible)',
    shortLabel: 'Custom',
    protocol: 'openai',
    defaultBaseUrl: '',
    defaultModel: '',
    keyPlaceholder: 'أدخل مفتاح المزوّد',
    suggestedModels: [],
    allowCustomBaseUrl: true,
    supportsBrowserDirect: false,
  },
};

export const BYOK_PROVIDER_LIST: ByokProviderPreset[] = [
  BYOK_PROVIDER_PRESETS.openai,
  BYOK_PROVIDER_PRESETS.gemini,
  BYOK_PROVIDER_PRESETS.groq,
  BYOK_PROVIDER_PRESETS.openrouter,
  BYOK_PROVIDER_PRESETS.anthropic,
  BYOK_PROVIDER_PRESETS.deepseek,
  BYOK_PROVIDER_PRESETS.custom,
];

/**
 * Strips whitespace, newlines, and invisible control chars, and catches Google Cloud Project IDs early.
 */
export function sanitizeApiKey(
  rawKey: string,
  language: 'ar' | 'en' = 'ar'
): { ok: true; key: string } | { ok: false; errorKind: ByokErrorKind; message: string } {
  const cleaned = String(rawKey || '').replace(/[\s\u200B-\u200D\uFEFF]+/g, '');
  if (!cleaned) {
    return {
      ok: false,
      errorKind: 'missing_key',
      message: language === 'en' ? 'Please paste your API key first.' : 'يرجى لصق مفتاح API أولاً.',
    };
  }
  if (/^gen-lang-client-/i.test(cleaned)) {
    return {
      ok: false,
      errorKind: 'project_id',
      message: language === 'en' ? PROJECT_ID_ERROR_EN : PROJECT_ID_ERROR_AR,
    };
  }
  return { ok: true, key: cleaned };
}

/**
 * Strict prefix auto-detection:
 * - AIza -> gemini
 * - gsk_ -> groq
 * - sk-or- -> openrouter
 * - sk-ant- -> anthropic
 * - Generic sk- or unknown -> null (preserve user's dropdown choice, defaulting to openai)
 */
export function detectProviderFromApiKey(rawKey: string): ByokProviderId | null {
  const key = String(rawKey || '').replace(/[\s\u200B-\u200D\uFEFF]+/g, '');
  if (!key) return null;
  if (key.startsWith('AIza')) return 'gemini';
  if (key.startsWith('gsk_')) return 'groq';
  if (key.startsWith('sk-or-')) return 'openrouter';
  if (key.startsWith('sk-ant-')) return 'anthropic';
  return null;
}

/**
 * Safely strips any leading "models/" prefix (even repeated) so Gemini URLs never become models/models/.
 */
export function stripGeminiModelsPrefix(modelId: string): string {
  return String(modelId || '')
    .trim()
    .replace(/^(?:models\/)+/i, '')
    .replace(/^\/+|\/+$/g, '');
}

/**
 * Normalizes any provider Base URL to prevent trailing slashes or duplicate path segments
 * (/v1, /v1beta, /openai, /chat/completions, /models).
 */
export function normalizeByokBaseUrl(provider: ByokProviderId, rawBaseUrl?: string): string {
  const preset = BYOK_PROVIDER_PRESETS[provider];
  const candidate = (rawBaseUrl || '').trim() || preset.defaultBaseUrl;
  if (!candidate) return '';

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return candidate.replace(/\/+$/, '');
  }

  let pathname = parsed.pathname.replace(/\/+/g, '/').replace(/\/+$/, '');

  // Strip terminal endpoint suffixes users sometimes paste by mistake
  pathname = pathname.replace(/\/(?:chat\/completions|models|messages)$/i, '');
  pathname = pathname.replace(/\/+$/, '');

  if (provider === 'gemini') {
    // Allow explicit OpenAI-compatible Gemini endpoint ONLY if user wrote /openai explicitly
    if (/\/openai(?:\/v1)?$/i.test(pathname)) {
      return `${parsed.origin}/v1beta/openai`;
    }
    return parsed.origin;
  }

  if (provider === 'anthropic') {
    return `${parsed.origin}/v1`;
  }

  // Collapse duplicated /v1 or /v1beta or /openai segments
  pathname = pathname.replace(/(\/v1(?:beta)?)(?:\1)+/gi, '$1');
  pathname = pathname.replace(/(\/openai)(?:\1)+/gi, '$1');

  if (provider === 'groq') {
    if (!pathname || pathname === '/') return `${parsed.origin}/openai/v1`;
    if (pathname === '/openai') return `${parsed.origin}/openai/v1`;
    if (pathname === '/v1') return `${parsed.origin}/openai/v1`;
    return `${parsed.origin}${pathname}`;
  }

  if (provider === 'openrouter') {
    if (!pathname || pathname === '/' || pathname === '/v1') return `${parsed.origin}/api/v1`;
    return `${parsed.origin}${pathname}`;
  }

  if (provider === 'openai' || provider === 'deepseek') {
    if (!pathname || pathname === '/') return `${parsed.origin}/v1`;
    return `${parsed.origin}${pathname}`;
  }

  // Custom OpenAI-compatible URL
  return pathname ? `${parsed.origin}${pathname}` : parsed.origin;
}

/**
 * Redacts the active API key and any recognizable API key patterns from error details shown to users.
 */
export function redactKeyFromText(raw: string, keyToHide?: string): string {
  let out = String(raw || '').slice(0, 600);
  if (keyToHide && keyToHide.trim().length >= 6) {
    out = out.split(keyToHide.trim()).join('[KEY]');
  }
  out = out
    .replace(/AIza[0-9A-Za-z_\-]{12,}/g, 'AIza***')
    .replace(/gsk_[0-9A-Za-z_\-]{12,}/g, 'gsk_***')
    .replace(/sk-or-[0-9A-Za-z_\-]{12,}/g, 'sk-or-***')
    .replace(/sk-ant-[0-9A-Za-z_\-]{12,}/g, 'sk-ant-***')
    .replace(/sk-[0-9A-Za-z_\-]{12,}/g, 'sk-***')
    .replace(/Bearer\s+[A-Za-z0-9._\-]{12,}/gi, 'Bearer ***');
  return out.replace(/\s+/g, ' ').trim().slice(0, 260);
}

const EXCLUDED_MODEL_PATTERNS =
  /(embedding|embed|whisper|tts|text-to-speech|moderation|image-generation|flash-image|pro-image|-image\b|\bimage\b|imagen|nano-?banana|veo|aqa|audio-only|realtime|transcribe|dall-e|rerank|bge-|guard|bark|playai|sora|lyria|robotics|computer-use|learnlm-1\.5-pro-experimental)/i;

/**
 * Returns true for image-generation, embedding, audio-only, or other non-chat models
 * that must NEVER be used for chat or workspace tool execution.
 */
export function isImageOrNonChatModel(modelId?: string): boolean {
  const m = String(modelId || '').trim();
  if (!m) return false;
  return EXCLUDED_MODEL_PATTERNS.test(m);
}

/**
 * Extracts a single clean, secret-redacted first line from any provider/Google API error.
 */
export function extractFirstErrorLine(err: unknown, secretsToHide: string[] = []): string {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  let candidate = raw.trim();
  if (!candidate) return '';

  // Unwrap embedded/nested JSON error payloads (up to 3 levels — @google/genai often double-wraps JSON inside error.message)
  for (let depth = 0; depth < 3; depth++) {
    let nextMessage = '';
    const jsonStart = candidate.indexOf('{');
    const jsonEnd = candidate.lastIndexOf('}');
    if (jsonStart !== -1 && jsonEnd > jsonStart) {
      try {
        const parsed = JSON.parse(candidate.slice(jsonStart, jsonEnd + 1)) as Record<string, unknown>;
        if (parsed.error && typeof parsed.error === 'object') {
          const inner = parsed.error as Record<string, unknown>;
          if (typeof inner.message === 'string' && inner.message.trim()) {
            nextMessage = inner.message.trim();
          }
        } else if (typeof parsed.error === 'string' && parsed.error.trim()) {
          nextMessage = parsed.error.trim();
        } else if (typeof parsed.message === 'string' && parsed.message.trim()) {
          nextMessage = parsed.message.trim();
        }
      } catch {
        // Fallback to regex extraction below when JSON is truncated or wrapped
      }
    }

    if (!nextMessage) {
      const msgMatch = candidate.match(/"message"\s*:\s*"((?:\\.|[^"\\])*)"/);
      if (msgMatch?.[1]) {
        try {
          nextMessage = JSON.parse(`"${msgMatch[1]}"`) as string;
        } catch {
          nextMessage = msgMatch[1].replace(/\\n/g, '\n').replace(/\\"/g, '"').trim();
        }
      }
    }

    if (!nextMessage || nextMessage === candidate) break;
    candidate = nextMessage.trim();
  }

  let out = candidate.replace(/<[^>]+>/g, ' ');
  for (const s of secretsToHide) {
    if (s && s.trim().length >= 6) {
      out = out.split(s.trim()).join('[KEY]');
    }
  }
  const firstLine =
    out
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => l.length > 0 && !/^[{\[\]},:\s]+$/.test(l) && !/^"error"\s*:\s*\{?$/.test(l)) ?? '';
  return redactKeyFromText(firstLine).slice(0, 180);
}

/**
 * Extracts a replacement model name when Google API explicitly says
 * "Please update your code to use models/gemini-x.y-flash".
 */
export function extractRecommendedGeminiModel(rawBody: string): string | null {
  const m = String(rawBody || '').match(/use\s+(?:models\/)?(gemini-[0-9]+(?:\.[0-9]+)?-[a-z0-9.\-]+)/i);
  if (!m?.[1]) return null;
  const candidate = stripGeminiModelsPrefix(m[1]).replace(/[.,;:]+$/, '');
  if (!candidate || isImageOrNonChatModel(candidate)) return null;
  return candidate;
}

function scoreModelCandidate(provider: ByokProviderId, id: string): number {
  const m = id.toLowerCase();
  if (provider === 'gemini') {
    const verMatch = m.match(/gemini-(\d+)(?:\.(\d+))?/);
    const version = verMatch
      ? Number(verMatch[1]) + (verMatch[2] ? Number(verMatch[2]) / 10 : 0)
      : 0;
    const versionBoost = Math.round(version * 100);
    if (/flash/.test(m) && !/lite|preview|exp|8b|thinking/.test(m)) return 1000 + versionBoost;
    if (/flash-lite/.test(m) && !/preview|exp/.test(m)) return 900 + versionBoost;
    if (/flash/.test(m)) return 820 + versionBoost;
    if (/pro/.test(m) && !/preview|exp|vision/.test(m)) return 700 + versionBoost;
    if (/pro/.test(m)) return 620 + versionBoost;
    if (/gemini/.test(m)) return 500 + versionBoost;
    return 100;
  }

  if (provider === 'openrouter') {
    if (m.endsWith(':free')) {
      if (m.includes('gemini') || m.includes('llama-3.3-70b') || m.includes('qwen')) return 950;
      return 900;
    }
    if (m.includes('gemini-2.5-flash') || m.includes('gemini-2.0-flash')) return 800;
    if (m.includes('gpt-4o-mini') || m.includes('llama-3.3-70b')) return 750;
    return 400;
  }

  if (provider === 'groq') {
    if (m.includes('llama-3.3-70b-versatile')) return 950;
    if (m.includes('llama-4-scout')) return 920;
    if (m.includes('llama-3.1-8b-instant')) return 880;
    if (m.includes('llama') || m.includes('qwen') || m.includes('gemma')) return 700;
    return 300;
  }

  if (provider === 'openai') {
    if (m === 'gpt-4o-mini') return 950;
    if (m === 'gpt-4.1-mini') return 930;
    if (m === 'gpt-4o') return 900;
    if (m === 'gpt-4.1') return 880;
    if (m.startsWith('gpt-4') || m.startsWith('gpt-5')) return 800;
    if (m.startsWith('o4-mini') || m.startsWith('o3-mini')) return 760;
    if (m.startsWith('gpt-3.5')) return 500;
    return 200;
  }

  if (provider === 'anthropic') {
    if (m.includes('claude-sonnet-4')) return 950;
    if (m.includes('claude-3-7-sonnet') || m.includes('claude-3-5-sonnet')) return 920;
    if (m.includes('claude-3-5-haiku') || m.includes('claude-3-haiku')) return 860;
    return 500;
  }

  if (provider === 'deepseek') {
    if (m === 'deepseek-chat') return 950;
    if (m === 'deepseek-reasoner') return 850;
    return 500;
  }

  return 500;
}

export interface RawModelDescriptor {
  id?: string;
  name?: string;
  supportedGenerationMethods?: string[];
}

/**
 * Filters live provider model lists to active chat models only and ranks them intelligently.
 */
export function filterAndRankChatModels(
  provider: ByokProviderId,
  rawModels: RawModelDescriptor[]
): string[] {
  const seen = new Set<string>();
  const kept: string[] = [];

  for (const item of rawModels) {
    const rawId = typeof item.id === 'string' ? item.id : typeof item.name === 'string' ? item.name : '';
    const cleaned = provider === 'gemini' ? stripGeminiModelsPrefix(rawId) : rawId.trim();
    if (!cleaned || seen.has(cleaned)) continue;

    if (provider === 'gemini') {
      if (Array.isArray(item.supportedGenerationMethods) && item.supportedGenerationMethods.length > 0) {
        if (!item.supportedGenerationMethods.includes('generateContent')) continue;
      }
      if (!cleaned.toLowerCase().startsWith('gemini')) continue;
    }

    if (EXCLUDED_MODEL_PATTERNS.test(cleaned)) continue;

    seen.add(cleaned);
    kept.push(cleaned);
  }

  kept.sort((a, b) => scoreModelCandidate(provider, b) - scoreModelCandidate(provider, a));
  return kept;
}

export function extractRawProviderErrorMessage(bodyText: string, apiKey?: string): string {
  const raw = (bodyText || '').trim();
  if (!raw) return '';
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (parsed.error && typeof parsed.error === 'object') {
      const errObj = parsed.error as Record<string, unknown>;
      const msg = typeof errObj.message === 'string' ? errObj.message : JSON.stringify(errObj);
      return redactKeyFromText(msg, apiKey);
    }
    if (typeof parsed.error === 'string') return redactKeyFromText(parsed.error, apiKey);
    if (typeof parsed.message === 'string') return redactKeyFromText(parsed.message, apiKey);
  } catch {
    // Plain text / HTML
  }
  return redactKeyFromText(raw.replace(/<[^>]+>/g, ' '), apiKey);
}

/**
 * Produces crystal-clear Arabic/English error diagnoses distinguishing internal proxy 404,
 * provider 404, 401/403 auth/geo block, 429 quota, and network/CORS failures.
 */
export function diagnoseByokError(params: {
  status?: number;
  rawBody?: string;
  apiKey?: string;
  testedUrl?: string;
  testedModel?: string;
  isInternalProxy?: boolean;
  isNetworkCors?: boolean;
  language: 'ar' | 'en';
}): { errorKind: ByokErrorKind; message: string; details?: string } {
  const isAr = params.language === 'ar';
  const status = params.status ?? 0;
  const details = params.rawBody
    ? extractRawProviderErrorMessage(params.rawBody, params.apiKey)
    : undefined;
  const lower = (details || '').toLowerCase();

  if (params.isInternalProxy) {
    return {
      errorKind: 'proxy_missing',
      message: isAr
        ? 'المسار الوسيط داخل خادم التطبيق غير متوفر (404 داخلي).'
        : 'Internal app proxy route is unavailable (internal 404).',
      details,
    };
  }

  if (params.isNetworkCors) {
    return {
      errorKind: 'network_cors',
      message: isAr
        ? 'تعذر الاتصال المباشر بالمزوّد بسبب الشبكة أو سياسة CORS في المتصفح.'
        : 'Could not reach the provider due to network or browser CORS policy.',
      details,
    };
  }

  if (
    status === 401 ||
    status === 403 ||
    lower.includes('api_key_invalid') ||
    lower.includes('invalid_api_key') ||
    lower.includes('permission_denied')
  ) {
    const isGeo =
      lower.includes('location is not supported') ||
      lower.includes('country') ||
      lower.includes('region');
    return {
      errorKind: 'auth',
      message: isGeo
        ? isAr
          ? 'رفض المزوّد الاتصال بسبب قيود جغرافية على المنطقة (403).'
          : 'Provider blocked this request due to regional restrictions (403).'
        : isAr
          ? 'المفتاح غير صالح أو لا يملك صلاحية الوصول إلى هذا المزوّد (401/403).'
          : 'Invalid API key or permission denied by the provider (401/403).',
      details,
    };
  }

  if (status === 429 || lower.includes('quota') || lower.includes('rate_limit') || lower.includes('resource_exhausted')) {
    return {
      errorKind: 'quota',
      message: isAr
        ? 'انتهت حصة المفتاح مؤقتاً (429). انتظر قليلاً أو راجع رصيد حسابك لدى المزوّد.'
        : 'API key quota or rate limit exceeded temporarily (429).',
      details,
    };
  }

  if (status === 404 || lower.includes('not found') || lower.includes('does not exist')) {
    const targetInfo = [params.testedModel, params.testedUrl].filter(Boolean).join(' — ');
    return {
      errorKind: 'provider_404',
      message: isAr
        ? `المزوّد أعاد 404 (النموذج أو الرابط غير متاح)${targetInfo ? `: ${targetInfo}` : ''}.`
        : `Provider returned 404 (model or endpoint not found)${targetInfo ? `: ${targetInfo}` : ''}.`,
      details,
    };
  }

  if (status === 400) {
    return {
      errorKind: 'bad_request',
      message: isAr
        ? 'رفض المزوّد الطلب (400). راجع التفاصيل أدناه.'
        : 'Provider rejected the request (400). See details below.',
      details,
    };
  }

  if (
    status === 504 ||
    lower.includes('timeout') ||
    lower.includes('deadline_exceeded') ||
    lower.includes('etimedout')
  ) {
    return {
      errorKind: 'server_error',
      message: isAr
        ? `استغرق النموذج${params.testedModel ? ` (${params.testedModel})` : ''} وقتاً طويلاً للرد (504). جرّب «إعادة المحاولة» أو اختر نموذجاً أسرع مثل gemini-2.5-flash من «المفاتيح والباقة».`
        : `Model${params.testedModel ? ` (${params.testedModel})` : ''} timed out waiting for a response (504). Try again or pick a faster model like gemini-2.5-flash in Keys & Plan.`,
      details,
    };
  }

  return {
    errorKind: 'server_error',
    message: isAr
      ? `حدث خطأ من المزوّد${status ? ` (${status})` : ''}. أعد المحاولة بعد لحظات.`
      : `Provider error${status ? ` (${status})` : ''}. Please retry shortly.`,
    details,
  };
}

/**
 * Inspects provider + model ID to determine real multimodal & tool capabilities.
 */
export function getModelCapabilities(
  provider: ByokProviderId,
  modelId?: string
): ModelCapabilities {
  const m = (modelId || '').toLowerCase().trim();

  if (provider === 'gemini') {
    return {
      supportsText: true,
      supportsImages: true,
      supportsPdf: true,
      supportsAudio: true,
      supportsTools: true,
    };
  }

  if (provider === 'anthropic') {
    return {
      supportsText: true,
      supportsImages: true,
      supportsPdf: true,
      supportsAudio: false,
      supportsTools: false,
    };
  }

  if (provider === 'openai') {
    const isVision =
      !m ||
      m.includes('gpt-4o') ||
      m.includes('gpt-4.1') ||
      m.includes('gpt-5') ||
      m.includes('vision') ||
      m.includes('o4-mini') ||
      m.includes('o3');
    return {
      supportsText: true,
      supportsImages: isVision,
      supportsPdf: false,
      supportsAudio: false,
      supportsTools: false,
    };
  }

  if (provider === 'groq') {
    const isVision = m.includes('llama-4') || m.includes('vision');
    return {
      supportsText: true,
      supportsImages: isVision,
      supportsPdf: false,
      supportsAudio: false,
      supportsTools: false,
    };
  }

  if (provider === 'openrouter') {
    const isVision =
      m.includes('gemini') ||
      m.includes('claude') ||
      m.includes('gpt-4o') ||
      m.includes('gpt-4.1') ||
      m.includes('vision') ||
      m.includes('llama-4') ||
      m.includes('qwen2.5-vl') ||
      m.includes('pixtral');
    const isPdf = m.includes('gemini') || m.includes('claude');
    return {
      supportsText: true,
      supportsImages: isVision,
      supportsPdf: isPdf,
      supportsAudio: false,
      supportsTools: false,
    };
  }

  if (provider === 'deepseek') {
    return {
      supportsText: true,
      supportsImages: false,
      supportsPdf: false,
      supportsAudio: false,
      supportsTools: false,
    };
  }

  const customVision =
    m.includes('vision') ||
    m.includes('gpt-4o') ||
    m.includes('gemini') ||
    m.includes('claude') ||
    m.includes('vl');
  return {
    supportsText: true,
    supportsImages: customVision,
    supportsPdf: false,
    supportsAudio: false,
    supportsTools: false,
  };
}

export function getUnsupportedMediaWarning(params: {
  provider: ByokProviderId;
  model: string;
  hasImage: boolean;
  hasPdfBinary: boolean;
  hasAudio: boolean;
  language: 'ar' | 'en';
}): string | null {
  const caps = getModelCapabilities(params.provider, params.model);
  const preset = BYOK_PROVIDER_PRESETS[params.provider];
  if (params.hasAudio && !caps.supportsAudio) {
    return params.language === 'en'
      ? `Your selected model (${preset.shortLabel}: ${params.model}) does not support audio files. Choose a multimodal model such as Google Gemini to analyze audio.`
      : `النموذج المختار (${preset.shortLabel}: ${params.model}) لا يدعم تحليل التسجيلات الصوتية. يرجى اختيار نموذج يدعم الوسائط مثل Google Gemini.`;
  }
  if (params.hasImage && !caps.supportsImages) {
    return params.language === 'en'
      ? `Your selected model (${preset.shortLabel}: ${params.model}) supports text only and cannot read images. Choose a vision-capable model such as Google Gemini.`
      : `النموذج المختار (${preset.shortLabel}: ${params.model}) يدعم النص فقط ولا يقرأ الصور. يرجى اختيار نموذج يدعم الوسائط مثل Google Gemini.`;
  }
  if (params.hasPdfBinary && !caps.supportsPdf) {
    return params.language === 'en'
      ? `Your selected model (${preset.shortLabel}: ${params.model}) does not support direct PDF visual analysis. Choose Google Gemini or send text-extracted PDF pages.`
      : `النموذج المختار (${preset.shortLabel}: ${params.model}) لا يدعم تحليل ملفات PDF المرئية مباشرة. يرجى اختيار Google Gemini أو إرسال صفحات نصية مستخرجة.`;
  }
  return null;
}

export function isValidByokProviderId(value: unknown): value is ByokProviderId {
  return (
    value === 'gemini' ||
    value === 'groq' ||
    value === 'openrouter' ||
    value === 'openai' ||
    value === 'anthropic' ||
    value === 'deepseek' ||
    value === 'custom'
  );
}

/**
 * Direct-from-browser auto-discovery and test strictly for the user's OWN key (never developer key).
 * Only called as a fallback when the app's own backend proxy returns 404 or HTML.
 */
export async function discoverAndTestByokDirectBrowser(params: {
  provider: ByokProviderId;
  apiKey: string;
  baseUrl?: string;
  preferredModel?: string;
  language: 'ar' | 'en';
}): Promise<ByokTestResult> {
  const isAr = params.language === 'ar';
  const preset = BYOK_PROVIDER_PRESETS[params.provider];
  if (!preset.supportsBrowserDirect) {
    return {
      ok: false,
      errorKind: 'proxy_missing',
      connectionMode: 'direct',
      message: isAr
        ? 'المسار الوسيط غير متوفر في هذه الاستضافة، وهذا المزوّد لا يسمح بالاتصال المباشر من المتصفح بسبب سياسة CORS.'
        : 'Backend proxy is unavailable here, and this provider blocks direct browser CORS requests.',
    };
  }

  const normalizedBase = normalizeByokBaseUrl(params.provider, params.baseUrl);

  const fetchWithTimeout = async (url: string, init: RequestInit, timeoutMs: number): Promise<Response> => {
    const ac = new AbortController();
    const t = setTimeout(() => ac.abort(), timeoutMs);
    try {
      return await fetch(url, { ...init, signal: ac.signal });
    } finally {
      clearTimeout(t);
    }
  };

  try {
    let discoveredModels: string[] = [];
    let listUrl = '';
    let keyVerifiedByModelList = false;

    if (params.provider === 'gemini' && !/\/openai$/i.test(normalizedBase)) {
      const origin = normalizedBase;
      const listCandidates = [`${origin}/v1beta/models`, `${origin}/v1/models`];
      let lastListRes: Response | null = null;
      let lastListBody = '';

      for (const candidateUrl of listCandidates) {
        listUrl = candidateUrl;
        const r = await fetchWithTimeout(
          candidateUrl,
          { method: 'GET', headers: { 'x-goog-api-key': params.apiKey } },
          8_000
        );
        const body = await r.text();
        if (r.ok) {
          const parsed = JSON.parse(body) as { models?: RawModelDescriptor[] };
          discoveredModels = filterAndRankChatModels('gemini', parsed.models ?? []);
          lastListRes = r;
          keyVerifiedByModelList = true;
          break;
        }
        lastListRes = r;
        lastListBody = body;
        if (r.status !== 404) break;
      }

      if (!lastListRes?.ok) {
        const diag = diagnoseByokError({
          status: lastListRes?.status,
          rawBody: lastListBody,
          apiKey: params.apiKey,
          testedUrl: listUrl,
          language: params.language,
        });
        return { ok: false, status: lastListRes?.status, testedUrl: listUrl, connectionMode: 'direct', ...diag };
      }

      const explicitModel =
        params.preferredModel && !isImageOrNonChatModel(params.preferredModel)
          ? stripGeminiModelsPrefix(params.preferredModel)
          : '';
      const ranked = [
        ...(explicitModel ? [explicitModel] : []),
        ...discoveredModels.filter((m) => m !== explicitModel),
        ...preset.suggestedModels.filter((m) => m !== explicitModel && !discoveredModels.includes(m)),
      ].filter((m) => m && !isImageOrNonChatModel(m));
      const topCandidates = ranked.slice(0, 4);

      const probeResults = await Promise.allSettled(
        topCandidates.map(async (modelCandidate) => {
          const testUrl = `${origin}/v1beta/models/${encodeURIComponent(modelCandidate)}:generateContent`;
          const r = await fetchWithTimeout(
            testUrl,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'x-goog-api-key': params.apiKey,
              },
              body: JSON.stringify({
                contents: [{ parts: [{ text: 'hi' }] }],
                generationConfig: { maxOutputTokens: 8 },
              }),
            },
            6_000
          );
          const body = await r.text();
          return { modelCandidate, testUrl, status: r.status, ok: r.ok, body };
        })
      );

      let winner: string | null = null;
      let authErr: { status: number; body: string; testUrl: string; modelCandidate: string } | null = null;
      let recommendedHint: string | null = null;
      let sawTransient = false;

      for (const item of probeResults) {
        if (item.status === 'fulfilled') {
          const val = item.value;
          if (val.ok && !winner) {
            winner = val.modelCandidate;
          } else if (val.status === 401 || val.status === 403) {
            authErr = { status: val.status, body: val.body, testUrl: val.testUrl, modelCandidate: val.modelCandidate };
          } else {
            if (val.status === 503 || val.status === 502 || val.status === 504 || val.status === 429) {
              sawTransient = true;
            }
            const hint = extractRecommendedGeminiModel(val.body);
            if (hint && !topCandidates.includes(hint)) recommendedHint = hint;
          }
        } else {
          sawTransient = true;
        }
      }

      if (!winner && authErr && !sawTransient) {
        const diag = diagnoseByokError({
          status: authErr.status,
          rawBody: authErr.body,
          apiKey: params.apiKey,
          testedUrl: authErr.testUrl,
          testedModel: authErr.modelCandidate,
          language: params.language,
        });
        return {
          ok: false,
          status: authErr.status,
          testedUrl: authErr.testUrl,
          testedModel: authErr.modelCandidate,
          connectionMode: 'direct',
          ...diag,
        };
      }

      if (!winner && keyVerifiedByModelList && (sawTransient || recommendedHint || discoveredModels.length > 0)) {
        const fallbackBest =
          recommendedHint || discoveredModels[0] || ranked[0] || preset.defaultModel;
        const availableList = Array.from(
          new Set([fallbackBest, ...discoveredModels])
        ).slice(0, 60);
        return {
          ok: true,
          provider: 'gemini',
          baseUrl: origin,
          model: fallbackBest,
          availableModels: availableList,
          capabilities: getModelCapabilities('gemini', fallbackBest),
          connectionMode: 'direct',
          savedDespiteOverload: true,
          message: isAr
            ? `تم التحقق من صحة مفتاحك وحفظه بنجاح (${fallbackBest}). خوادم Google مزدحمة مؤقتاً الآن؛ سيبدّل التطبيق تلقائياً بين نماذج مفتاحك المتاحة عند إرسال رسالتك.`
            : `Your API key is verified and saved (${fallbackBest}). Google servers are temporarily busy; the app will auto-try your available models when you chat.`,
        };
      }

      if (winner) {
        return {
          ok: true,
          provider: 'gemini',
          baseUrl: origin,
          model: winner,
          availableModels: discoveredModels.length ? discoveredModels : [winner],
          capabilities: getModelCapabilities('gemini', winner),
          connectionMode: 'direct',
          message: isAr
            ? `نجح الاتصال المباشر بـ Google Gemini — النموذج المختار: ${winner}`
            : `Connected directly to Google Gemini — selected model: ${winner}`,
        };
      }

      return {
        ok: false,
        status: 503,
        connectionMode: 'direct',
        errorKind: 'server_error',
        message: isAr
          ? 'تعذر الوصول إلى نموذج مستجيب الآن. تحقق من الاتصال وأعد المحاولة.'
          : 'Could not reach a responsive model right now. Check your connection and retry.',
      };
    }

    // OpenAI-compatible direct browser discovery (Groq, OpenRouter, OpenAI)
    listUrl = `${normalizedBase}/models`;
    const authHeaders: Record<string, string> = {
      Authorization: `Bearer ${params.apiKey}`,
    };
    if (params.provider === 'openrouter') authHeaders['X-Title'] = 'smax';

    const listRes = await fetchWithTimeout(listUrl, { method: 'GET', headers: authHeaders }, 8_000);
    const listBody = await listRes.text();
    if (!listRes.ok) {
      const diag = diagnoseByokError({
        status: listRes.status,
        rawBody: listBody,
        apiKey: params.apiKey,
        testedUrl: listUrl,
        language: params.language,
      });
      return { ok: false, status: listRes.status, testedUrl: listUrl, connectionMode: 'direct', ...diag };
    }
    keyVerifiedByModelList = true;
    const parsedList = JSON.parse(listBody) as { data?: RawModelDescriptor[] };
    discoveredModels = filterAndRankChatModels(params.provider, parsedList.data ?? []);

    const explicitModel =
      params.preferredModel && !isImageOrNonChatModel(params.preferredModel)
        ? params.preferredModel.trim()
        : '';
    const ranked = [
      ...(explicitModel ? [explicitModel] : []),
      ...discoveredModels.filter((m) => m !== explicitModel),
      ...preset.suggestedModels.filter((m) => m !== explicitModel && !discoveredModels.includes(m)),
    ].filter((m) => m && !isImageOrNonChatModel(m));
    const topCandidates = ranked.slice(0, 4);
    const chatUrl = `${normalizedBase}/chat/completions`;

    const probeResults = await Promise.allSettled(
      topCandidates.map(async (modelCandidate) => {
        const r = await fetchWithTimeout(
          chatUrl,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...authHeaders },
            body: JSON.stringify({
              model: modelCandidate,
              messages: [{ role: 'user', content: 'hi' }],
              max_tokens: 8,
            }),
          },
          6_000
        );
        const body = await r.text();
        return { modelCandidate, status: r.status, ok: r.ok, body };
      })
    );

    let winner: string | null = null;
    let authErr: { status: number; body: string; modelCandidate: string } | null = null;
    let sawTransient = false;

    for (const item of probeResults) {
      if (item.status === 'fulfilled') {
        const val = item.value;
        if (val.ok && !winner) {
          winner = val.modelCandidate;
        } else if (val.status === 401 || val.status === 403) {
          authErr = { status: val.status, body: val.body, modelCandidate: val.modelCandidate };
        } else if (val.status === 503 || val.status === 502 || val.status === 504 || val.status === 429) {
          sawTransient = true;
        }
      } else {
        sawTransient = true;
      }
    }

    if (winner) {
      return {
        ok: true,
        provider: params.provider,
        baseUrl: normalizedBase,
        model: winner,
        availableModels: discoveredModels.length ? discoveredModels : [winner],
        capabilities: getModelCapabilities(params.provider, winner),
        connectionMode: 'direct',
        message: isAr
          ? `نجح الاتصال المباشر (${preset.shortLabel}) — النموذج المختار: ${winner}`
          : `Connected directly (${preset.shortLabel}) — selected model: ${winner}`,
      };
    }

    if (!winner && authErr && !sawTransient) {
      const diag = diagnoseByokError({
        status: authErr.status,
        rawBody: authErr.body,
        apiKey: params.apiKey,
        testedUrl: chatUrl,
        testedModel: authErr.modelCandidate,
        language: params.language,
      });
      return {
        ok: false,
        status: authErr.status,
        testedUrl: chatUrl,
        testedModel: authErr.modelCandidate,
        connectionMode: 'direct',
        ...diag,
      };
    }

    if (keyVerifiedByModelList && ranked.length > 0) {
      const best = discoveredModels[0] || ranked[0];
      return {
        ok: true,
        provider: params.provider,
        baseUrl: normalizedBase,
        model: best,
        availableModels: discoveredModels.length ? discoveredModels : [best],
        capabilities: getModelCapabilities(params.provider, best),
        connectionMode: 'direct',
        savedDespiteOverload: true,
        message: isAr
          ? `تم التحقق من صحة مفتاحك وحفظه (${preset.shortLabel}: ${best}). خوادم المزوّد مزدحمة مؤقتاً الآن.`
          : `Key verified and saved (${preset.shortLabel}: ${best}). Provider servers are temporarily busy.`,
      };
    }

    return {
      ok: false,
      status: 503,
      testedUrl: chatUrl,
      connectionMode: 'direct',
      errorKind: 'server_error',
      message: isAr
        ? 'تعذر الوصول إلى نموذج مستجيب الآن. تحقق من الاتصال وأعد المحاولة.'
        : 'Could not reach a responsive model right now. Check your connection and retry.',
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    const diag = diagnoseByokError({
      isNetworkCors: !isAbort,
      status: isAbort ? 504 : 0,
      language: params.language,
    });
    return {
      ok: false,
      status: isAbort ? 504 : undefined,
      connectionMode: 'direct',
      ...diag,
      message: isAbort
        ? isAr
          ? 'انتهت مهلة الاتصال المباشر بالمزوّد. تحقق من الإنترنت وأعد المحاولة.'
          : 'Direct browser connection timed out. Check your internet and retry.'
        : diag.message,
    };
  }
}

function getSafeLocalStorage(
  storageArg?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null {
  if (storageArg) return storageArg;
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
  } catch {
    return null;
  }
  return null;
}

export function notifyByokUpdated(): void {
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event(BYOK_UPDATED_EVENT));
    }
  } catch {
    // ignore outside browser
  }
}

export const BYOK_KEYS_STORAGE_KEY = 'smax_byok_keys_v1';
export const MAX_BYOK_KEYS = 10;

function normalizeByokKeyItem(raw: Partial<ByokKeyItem>, fallbackId?: string): ByokKeyItem | null {
  if (!raw || !isValidByokProviderId(raw.provider)) return null;
  const apiKey =
    typeof raw.apiKey === 'string' ? raw.apiKey.replace(/[\s\u200B-\u200D\uFEFF]+/g, '') : '';
  if (!apiKey) return null;
  const preset = BYOK_PROVIDER_PRESETS[raw.provider];
  const baseUrl = normalizeByokBaseUrl(
    raw.provider,
    typeof raw.baseUrl === 'string' ? raw.baseUrl : preset.defaultBaseUrl
  );
  const availableModels = Array.isArray(raw.availableModels)
    ? raw.availableModels
        .filter((m): m is string => typeof m === 'string' && m.trim().length > 0 && !isImageOrNonChatModel(m))
        .slice(0, 60)
    : undefined;
  const rawModel =
    typeof raw.model === 'string' && raw.model.trim() ? raw.model.trim() : preset.defaultModel;
  const cleanedCandidate = raw.provider === 'gemini' ? stripGeminiModelsPrefix(rawModel) : rawModel;
  const model = isImageOrNonChatModel(cleanedCandidate)
    ? availableModels?.[0] || preset.defaultModel
    : cleanedCandidate;
  const id =
    typeof raw.id === 'string' && raw.id.trim()
      ? raw.id.trim()
      : fallbackId || `byok_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const label = typeof raw.label === 'string' && raw.label.trim() ? raw.label.trim().slice(0, 48) : undefined;
  return {
    id,
    ...(label ? { label } : {}),
    provider: raw.provider,
    apiKey,
    baseUrl,
    model,
    availableModels,
    enabled: raw.enabled !== false,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
  };
}

function writeByokKeyListAndPrimary(
  items: ByokKeyItem[],
  st: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
): boolean {
  try {
    const trimmed = items.slice(0, MAX_BYOK_KEYS);
    if (trimmed.length === 0) {
      st.removeItem(BYOK_KEYS_STORAGE_KEY);
      st.removeItem(BYOK_STORAGE_KEY);
    } else {
      st.setItem(BYOK_KEYS_STORAGE_KEY, JSON.stringify(trimmed));
      const primary = trimmed.find((k) => k.enabled) ?? trimmed[0];
      const legacy: ByokConfig = {
        provider: primary.provider,
        apiKey: primary.apiKey,
        baseUrl: primary.baseUrl,
        model: primary.model,
        availableModels: primary.availableModels,
        updatedAt: primary.updatedAt,
      };
      st.setItem(BYOK_STORAGE_KEY, JSON.stringify(legacy));
    }
    notifyByokUpdated();
    return true;
  } catch {
    return false;
  }
}

export function loadByokKeys(
  storageArg?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
): ByokKeyItem[] {
  const st = getSafeLocalStorage(storageArg);
  if (!st) return [];
  try {
    const rawList = st.getItem(BYOK_KEYS_STORAGE_KEY);
    if (rawList) {
      const parsed = JSON.parse(rawList);
      if (Array.isArray(parsed)) {
        const seen = new Set<string>();
        const out: ByokKeyItem[] = [];
        for (let i = 0; i < parsed.length; i++) {
          const item = normalizeByokKeyItem(parsed[i] as Partial<ByokKeyItem>, `byok_m_${i}`);
          if (!item) continue;
          const dedupe = `${item.provider}:${item.apiKey}`;
          if (seen.has(dedupe)) continue;
          seen.add(dedupe);
          out.push(item);
          if (out.length >= MAX_BYOK_KEYS) break;
        }
        return out;
      }
    }
  } catch {
    // fall through to legacy single-key migration
  }

  // Backward-compatibility: auto-read legacy single key
  try {
    const rawSingle = st.getItem(BYOK_STORAGE_KEY);
    if (!rawSingle) return [];
    const parsedSingle = JSON.parse(rawSingle) as Partial<ByokConfig>;
    const migrated = normalizeByokKeyItem(parsedSingle, 'byok_legacy_0');
    return migrated ? [migrated] : [];
  } catch {
    return [];
  }
}

export function saveByokKeys(
  items: ByokKeyItem[],
  storageArg?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
): boolean {
  const st = getSafeLocalStorage(storageArg);
  if (!st) return false;
  const normalized: ByokKeyItem[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < items.length; i++) {
    const item = normalizeByokKeyItem(items[i], `byok_${i}`);
    if (!item) continue;
    const dedupe = `${item.provider}:${item.apiKey}`;
    if (seen.has(dedupe)) continue;
    seen.add(dedupe);
    normalized.push(item);
    if (normalized.length >= MAX_BYOK_KEYS) break;
  }
  return writeByokKeyListAndPrimary(normalized, st);
}

export function upsertByokKey(
  input: Omit<ByokKeyItem, 'id' | 'updatedAt' | 'enabled'> & {
    id?: string;
    enabled?: boolean;
    updatedAt?: string;
  },
  storageArg?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
): { ok: boolean; items: ByokKeyItem[]; saved?: ByokKeyItem } {
  const st = getSafeLocalStorage(storageArg);
  if (!st) return { ok: false, items: [] };
  const current = loadByokKeys(st);
  const candidate = normalizeByokKeyItem(
    { ...input, enabled: input.enabled !== false, updatedAt: input.updatedAt || new Date().toISOString() },
    input.id
  );
  if (!candidate) return { ok: false, items: current };

  const existingIdx = current.findIndex(
    (k) => (input.id && k.id === input.id) || (k.provider === candidate.provider && k.apiKey === candidate.apiKey)
  );
  let next: ByokKeyItem[];
  let saved: ByokKeyItem;
  if (existingIdx >= 0) {
    saved = {
      ...current[existingIdx],
      ...candidate,
      id: current[existingIdx].id,
    };
    next = current.map((k, idx) => (idx === existingIdx ? saved : k));
  } else {
    saved = candidate;
    next = [...current, saved].slice(0, MAX_BYOK_KEYS);
  }
  const ok = writeByokKeyListAndPrimary(next, st);
  return { ok, items: next, saved };
}

export function removeByokKey(
  id: string,
  storageArg?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
): ByokKeyItem[] {
  const st = getSafeLocalStorage(storageArg);
  if (!st) return [];
  const next = loadByokKeys(st).filter((k) => k.id !== id);
  writeByokKeyListAndPrimary(next, st);
  return next;
}

export function toggleByokKeyEnabled(
  id: string,
  enabled: boolean,
  storageArg?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
): ByokKeyItem[] {
  const st = getSafeLocalStorage(storageArg);
  if (!st) return [];
  const next = loadByokKeys(st).map((k) => (k.id === id ? { ...k, enabled } : k));
  writeByokKeyListAndPrimary(next, st);
  return next;
}

export function moveByokKey(
  id: string,
  direction: 'up' | 'down',
  storageArg?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
): ByokKeyItem[] {
  const st = getSafeLocalStorage(storageArg);
  if (!st) return [];
  const list = [...loadByokKeys(st)];
  const idx = list.findIndex((k) => k.id === id);
  if (idx < 0) return list;
  const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
  if (swapIdx < 0 || swapIdx >= list.length) return list;
  const tmp = list[idx];
  list[idx] = list[swapIdx];
  list[swapIdx] = tmp;
  writeByokKeyListAndPrimary(list, st);
  return list;
}

export function loadByokConfig(
  storageArg?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
): ByokConfig | null {
  const keys = loadByokKeys(storageArg);
  const firstEnabled = keys.find((k) => k.enabled);
  if (!firstEnabled) return null;
  return {
    provider: firstEnabled.provider,
    apiKey: firstEnabled.apiKey,
    baseUrl: firstEnabled.baseUrl,
    model: firstEnabled.model,
    availableModels: firstEnabled.availableModels,
    updatedAt: firstEnabled.updatedAt,
  };
}

export function saveByokConfig(
  config: Omit<ByokConfig, 'updatedAt'> & { updatedAt?: string },
  storageArg?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
): boolean {
  const res = upsertByokKey(config, storageArg);
  return res.ok;
}

export function clearByokConfig(
  storageArg?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
): void {
  const st = getSafeLocalStorage(storageArg);
  if (!st) return;
  try {
    st.removeItem(BYOK_KEYS_STORAGE_KEY);
    st.removeItem(BYOK_STORAGE_KEY);
    notifyByokUpdated();
  } catch {
    // ignore
  }
}

function encodeUtf8Base64Url(str: string): string {
  try {
    const bytes = new TextEncoder().encode(str);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    const b64 = typeof btoa === 'function' ? btoa(binary) : Buffer.from(bytes).toString('base64');
    return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  } catch {
    return '';
  }
}

export function buildByokHeaders(
  config: ByokConfig | null,
  allKeys?: ByokKeyItem[]
): Record<string, string> {
  const enabledPool = Array.isArray(allKeys)
    ? allKeys.filter((k) => k && k.enabled && k.apiKey.trim())
    : [];
  const primary = config && config.apiKey.trim() ? config : enabledPool[0] ?? null;
  if (!primary) return {};

  const headers: Record<string, string> = {
    'X-Byok-Key': primary.apiKey.replace(/[\s\u200B-\u200D\uFEFF]+/g, ''),
    'X-Byok-Provider': primary.provider,
  };
  if (primary.baseUrl.trim()) {
    headers['X-Byok-Base-Url'] = normalizeByokBaseUrl(primary.provider, primary.baseUrl);
  }
  if (primary.model.trim()) {
    headers['X-Byok-Model'] =
      primary.provider === 'gemini' ? stripGeminiModelsPrefix(primary.model) : primary.model.trim();
  }
  if (Array.isArray(primary.availableModels) && primary.availableModels.length > 0) {
    const safeList = primary.availableModels
      .filter((m) => m && !isImageOrNonChatModel(m))
      .slice(0, 8)
      .join(',');
    if (safeList) headers['X-Byok-Available-Models'] = safeList;
  }

  if (enabledPool.length > 1) {
    const compactPayload = enabledPool.slice(0, MAX_BYOK_KEYS).map((k) => ({
      p: k.provider,
      k: k.apiKey.replace(/[\s\u200B-\u200D\uFEFF]+/g, ''),
      u: k.baseUrl.trim() ? normalizeByokBaseUrl(k.provider, k.baseUrl) : '',
      m: k.provider === 'gemini' ? stripGeminiModelsPrefix(k.model) : k.model.trim(),
      a: Array.isArray(k.availableModels)
        ? k.availableModels.filter((m) => m && !isImageOrNonChatModel(m)).slice(0, 6)
        : undefined,
    }));
    const encoded = encodeUtf8Base64Url(JSON.stringify(compactPayload));
    if (encoded && encoded.length <= 12_000) {
      headers['X-Byok-Keys'] = encoded;
    }
  }

  return headers;
}

export function buildByokPoolHeaders(
  storageArg?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
): Record<string, string> {
  const keys = loadByokKeys(storageArg);
  const enabled = keys.filter((k) => k.enabled);
  if (enabled.length === 0) return {};
  return buildByokHeaders(enabled[0], enabled);
}
