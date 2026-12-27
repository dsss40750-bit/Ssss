import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import type { ApiError, ApiErrorCode, CloudConfigResponse, ConsentType } from './src/contract/types.ts';
import { generateUuidV7, nowIsoUtc } from './src/contract/uuid.ts';
import {
  LANGUAGE_PACKS,
  appendConversationMessage,
  deleteConversation,
  deleteDocumentIndex,
  deleteUserCloudData,
  getConsents,
  getConversation,
  getDailyUsage,
  getDocumentChunks,
  hasConsent,
  incrementDailyUsage,
  indexDocumentPages,
  pullSyncChanges,
  pushSyncChanges,
  searchDocumentChunks,
  upsertConsent,
} from './server/cloudStore.ts';
import {
  JSON_BODY_LIMIT,
  MAX_SINGLE_ATTACHMENT_BYTES,
  MAX_TOTAL_ATTACHMENTS_BYTES,
  createRateLimiter,
  jsonBodyErrorHandler,
  redactSecrets,
  requireCloudAuth,
  sameOriginCorsMiddleware,
  securityHeadersMiddleware,
} from './server/security.ts';
import {
  PRIMARY_GEMINI_MODEL,
  askGroundedAi,
  assistOpenPageAi,
  buildSmartFlashcardsPrompt,
  generateFlashcardsAi,
  generateFlashcardsFromTextAi,
  generateQuizAi,
  generateStudyPlanAi,
  isGeminiServerKeyConfigured,
  mapGeminiErrorToArabic,
  normalizeGeminiMimeType,
  parseGeneratedFlashcardsJson,
  parseScheduleImageAi,
  safeParseVisionPageBlocksJson,
  safeParseVisionRegionJson,
  streamAssistantChatAi,
  summarizeChunksAi,
  translatePageImageBlocksAi,
  translateParagraphAi,
  translateRegionImageAi,
  type FlashcardGenerationStyle,
  type MultimodalAttachmentInput,
  type OpenPageAiMode,
  type StudentWorkspaceContext,
} from './server/geminiProvider.ts';
import {
  getAiQuotaStatus,
  isServerProUser,
  refundAiQuota,
  reserveAiQuota,
  switchAiQuotaBucket,
  type QuotaBucketKind,
} from './server/aiQuotaStore.ts';
import {
  byokSlotFingerprint,
  classifyUpstreamFailure,
  extractByokConfigFromHeaders,
  extractByokConfigsFromHeaders,
  getKeyCooldown,
  getPoolSummary,
  loadServerKeyPool,
  recordSlotCooldown,
  streamAppPoolChat,
  streamWithByokPool,
  streamWithSingleConfig,
  testByokConnection,
} from './server/aiKeyPool.ts';
import {
  BYOK_PROVIDER_PRESETS,
  diagnoseByokError,
  extractFirstErrorLine,
  getUnsupportedMediaWarning,
} from './src/core/byokProviders.ts';
import { extractJsonSubstring } from './src/core/aiResponseSanitizer.ts';

const PORT = Number(process.env.PORT) || 3000;
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(securityHeadersMiddleware);
app.use(express.json({ limit: JSON_BODY_LIMIT }));
app.use(jsonBodyErrorHandler);

const cloudRateLimiter = createRateLimiter();

// Idempotency cache (in-memory short TTL)
const idempotencyCache = new Map<string, { status: number; body: unknown; ts: number }>();

app.use((req: Request, res: Response, next: NextFunction) => {
  const reqId = (req.header('X-Request-Id') || generateUuidV7()).slice(0, 64);
  res.locals.requestId = reqId;
  res.setHeader('X-Request-Id', reqId);
  next();
});

app.use('/api', sameOriginCorsMiddleware);
app.use('/v1', sameOriginCorsMiddleware);

function sendApiError(
  res: Response,
  status: number,
  code: ApiErrorCode,
  message: string,
  retryAfterSec?: number
) {
  const payload: ApiError = {
    error: {
      code,
      message: redactSecrets(message),
      requestId: String(res.locals.requestId || generateUuidV7()),
      ...(retryAfterSec !== undefined ? { retryAfterSec } : {}),
    },
  };
  return res.status(status).json(payload);
}

// --- SMAX Cloud /v1 Endpoints ---
const v1 = express.Router();

v1.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'smax-cloud', version: '1.0.0', timestamp: nowIsoUtc() });
});

v1.use(requireCloudAuth);
v1.use(cloudRateLimiter);

v1.get('/config', (_req, res) => {
  const config: CloudConfigResponse = {
    features: {
      aiAssistant: true,
      cloudSync: true,
      centralLibrary: false, // P2 behind feature flag
      community: false, // P3 behind feature flag
    },
    quotas: {
      dailyAiRequests: 100,
      maxDocumentBytes: 50 * 1024 * 1024,
    },
    minAppVersion: '1.0.0',
    links: {
      privacy: '#privacy',
      terms: '#terms',
    },
  };
  res.json(config);
});

v1.get('/consents', (_req, res) => {
  const userId = String(res.locals.userId);
  res.json({ items: getConsents(userId) });
});

v1.post('/consents', (req, res) => {
  const userId = String(res.locals.userId);
  const { type, subjectId, granted } = req.body as {
    type?: ConsentType;
    subjectId?: string;
    granted?: boolean;
  };
  const validTypes = new Set<ConsentType>([
    'ai_document',
    'ai_chat_history',
    'audio_transcription',
    'community',
    'analytics',
  ]);
  if (!type || !validTypes.has(type) || typeof granted !== 'boolean') {
    return sendApiError(res, 400, 'validation_failed', 'بيانات الموافقة غير صالحة.');
  }
  const cleanSubjectId =
    typeof subjectId === 'string' && subjectId.trim() ? subjectId.trim().slice(0, 128) : undefined;
  const updated = upsertConsent(userId, type, granted, cleanSubjectId);
  res.json({ consent: updated });
});

v1.delete('/me/data', (_req, res) => {
  const userId = String(res.locals.userId);
  const result = deleteUserCloudData(userId);
  res.json({ deleted: true, hadData: result.deleted });
});

v1.post('/documents/:id/index', (req, res) => {
  const userId = String(res.locals.userId);
  const docId = String(req.params.id || '').trim().slice(0, 128);
  if (!hasConsent(userId, 'ai_document', docId)) {
    return sendApiError(
      res,
      403,
      'ai_consent_required',
      'يجب منح موافقة المساعد الذكي لهذا المستند أولًا قبل فهرسة محتواه.'
    );
  }
  const { pages } = req.body as { pages?: Array<{ page: number; text: string }> };
  if (!Array.isArray(pages)) {
    return sendApiError(res, 400, 'validation_failed', 'صيغة صفحات المستند غير صالحة.');
  }
  const chunks = indexDocumentPages(userId, docId, pages);
  res.json({ documentId: docId, chunkCount: chunks.length });
});

v1.delete('/documents/:id', (req, res) => {
  const userId = String(res.locals.userId);
  const docId = String(req.params.id || '').trim().slice(0, 128);
  deleteDocumentIndex(userId, docId);
  res.json({ deleted: true, documentId: docId });
});

v1.get('/documents/:id/search', (req, res) => {
  const userId = String(res.locals.userId);
  const docId = String(req.params.id || '').trim().slice(0, 128);
  if (!hasConsent(userId, 'ai_document', docId)) {
    return sendApiError(res, 403, 'ai_consent_required', 'البحث الدلالي السحابي يتطلب موافقة المستند.');
  }
  const q = String(req.query.q || '').trim();
  const items = searchDocumentChunks(userId, docId, q, 8);
  res.json({ items });
});

v1.get('/ai/usage', (_req, res) => {
  const userId = String(res.locals.userId);
  res.json(getDailyUsage(userId));
});

v1.get('/ai/conversations/:id', (req, res) => {
  const userId = String(res.locals.userId);
  res.json({ items: getConversation(userId, String(req.params.id || '').trim().slice(0, 128)) });
});

v1.delete('/ai/conversations/:id', (req, res) => {
  const userId = String(res.locals.userId);
  deleteConversation(userId, String(req.params.id || '').trim().slice(0, 128));
  res.json({ deleted: true });
});

v1.post('/ai/ask', async (req, res) => {
  const userId = String(res.locals.userId);
  const idemKey = req.header('Idempotency-Key');
  if (idemKey) {
    const cached = idempotencyCache.get(`ask:${userId}:${idemKey}`);
    if (cached && Date.now() - cached.ts < 60_000) {
      return res.status(cached.status).json(cached.body);
    }
  }

  const { documentId, question, language } = req.body as {
    documentId?: string;
    question?: string;
    language?: 'ar' | 'en';
  };
  if (!documentId || !question?.trim()) {
    return sendApiError(res, 400, 'validation_failed', 'يرجى تحديد المستند وكتابة السؤال.');
  }
  if (!hasConsent(userId, 'ai_document', documentId)) {
    return sendApiError(
      res,
      403,
      'ai_consent_required',
      'لا يمكن سؤال المساعد عن هذا المستند دون موافقة صريحة له.'
    );
  }
  const usage = incrementDailyUsage(userId);
  if (usage.exceeded) {
    return sendApiError(res, 429, 'ai_quota_exceeded', 'تم بلوغ الحد اليومي لطلبات المساعد الذكي.', 3600);
  }

  const allChunks = getDocumentChunks(userId, documentId);
  if (!allChunks.length) {
    return sendApiError(res, 400, 'validation_failed', 'المستند غير مفهرس بعد. يرجى فهرسة المستند أولًا.');
  }

  const matchedChunks = searchDocumentChunks(userId, documentId, question, 6);
  const isOverview = /(لخص|ملخص|موضوع|فكره|عن ماذا|overview|summary|about)/i.test(question);
  const retrieved = matchedChunks.length > 0 ? matchedChunks : isOverview ? allChunks.slice(0, 4) : [];

  try {
    const result = await askGroundedAi({ question: question.trim(), chunks: retrieved, language });
    appendConversationMessage(userId, documentId, {
      id: generateUuidV7(),
      role: 'user',
      content: question.trim(),
      createdAt: nowIsoUtc(),
    });
    appendConversationMessage(userId, documentId, {
      id: generateUuidV7(),
      role: 'assistant',
      content: result.answer,
      citations: result.citations,
      disclaimers: result.disclaimers,
      noSource: result.noSource,
      createdAt: nowIsoUtc(),
    });

    if (idemKey) {
      idempotencyCache.set(`ask:${userId}:${idemKey}`, { status: 200, body: result, ts: Date.now() });
    }
    return res.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'GEMINI_API_KEY_MISSING') {
      return sendApiError(
        res,
        503,
        'provider_unavailable',
        'خدمة الذكاء الاصطناعي غير مهيأة بمفتاح GEMINI_API_KEY على الخادم.'
      );
    }
    return sendApiError(res, 502, 'provider_unavailable', 'تعذر الاتصال بمزود الذكاء الاصطناعي حاليًا.');
  }
});

v1.post('/ai/summarize', async (req, res) => {
  const userId = String(res.locals.userId);
  const { documentId, language } = req.body as { documentId?: string; language?: 'ar' | 'en' };
  if (!documentId) {
    return sendApiError(res, 400, 'validation_failed', 'معرّف المستند مطلوب.');
  }
  if (!hasConsent(userId, 'ai_document', documentId)) {
    return sendApiError(res, 403, 'ai_consent_required', 'مطلوب موافقة المستند قبل التلخيص.');
  }
  const usage = incrementDailyUsage(userId);
  if (usage.exceeded) {
    return sendApiError(res, 429, 'ai_quota_exceeded', 'تم بلوغ الحد اليومي لطلبات المساعد الذكي.', 3600);
  }
  const chunks = getDocumentChunks(userId, documentId);
  try {
    const result = await summarizeChunksAi({ chunks, language });
    return res.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'GEMINI_API_KEY_MISSING') {
      return sendApiError(res, 503, 'provider_unavailable', 'مفتاح GEMINI_API_KEY غير مضبوط على الخادم.');
    }
    return sendApiError(res, 502, 'provider_unavailable', 'تعذر تلخيص المستند حاليًا.');
  }
});

v1.post('/ai/flashcards', async (req, res) => {
  const userId = String(res.locals.userId);
  const { documentId, count, language } = req.body as {
    documentId?: string;
    count?: number;
    language?: 'ar' | 'en';
  };
  if (!documentId) {
    return sendApiError(res, 400, 'validation_failed', 'معرّف المستند مطلوب.');
  }
  if (!hasConsent(userId, 'ai_document', documentId)) {
    return sendApiError(res, 403, 'ai_consent_required', 'مطلوب موافقة المستند قبل توليد البطاقات.');
  }
  const usage = incrementDailyUsage(userId);
  if (usage.exceeded) {
    return sendApiError(res, 429, 'ai_quota_exceeded', 'تم بلوغ الحد اليومي لطلبات المساعد الذكي.', 3600);
  }
  const chunks = getDocumentChunks(userId, documentId);
  try {
    const cards = await generateFlashcardsAi({ chunks, count, language });
    return res.json({ cards });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'GEMINI_API_KEY_MISSING') {
      return sendApiError(res, 503, 'provider_unavailable', 'مفتاح GEMINI_API_KEY غير مضبوط على الخادم.');
    }
    return sendApiError(res, 502, 'provider_unavailable', 'تعذر توليد البطاقات حاليًا.');
  }
});

v1.post('/translations', async (req, res) => {
  const { text, from, to } = req.body as { text?: string; from?: string; to?: string };
  if (!text?.trim()) {
    return sendApiError(res, 400, 'validation_failed', 'النص المراد ترجمته فارغ.');
  }
  try {
    const result = await translateParagraphAi({ text, from, to });
    return res.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'GEMINI_API_KEY_MISSING') {
      return sendApiError(res, 503, 'provider_unavailable', 'مفتاح GEMINI_API_KEY غير مضبوط على الخادم.');
    }
    return sendApiError(res, 502, 'provider_unavailable', 'تعذر إتمام الترجمة حاليًا.');
  }
});

v1.get('/language-packs', (_req, res) => {
  res.json({ items: LANGUAGE_PACKS });
});

v1.get('/sync/changes', (req, res) => {
  const userId = String(res.locals.userId);
  const cursor = Number.parseInt(String(req.query.cursor || '0'), 10) || 0;
  const limit = Math.min(200, Number.parseInt(String(req.query.limit || '200'), 10) || 200);
  res.json(pullSyncChanges(userId, cursor, limit));
});

v1.post('/sync/changes', (req, res) => {
  const userId = String(res.locals.userId);
  const { app: senderApp, changes } = req.body as {
    app?: 'shell' | 'reader';
    changes?: Array<{
      entityType: string;
      entityId: string;
      rev: number;
      updatedAt: string;
      deletedAt?: string | null;
      payload: Record<string, unknown>;
    }>;
  };
  if ((senderApp !== 'shell' && senderApp !== 'reader') || !Array.isArray(changes)) {
    return sendApiError(res, 400, 'validation_failed', 'بيانات المزامنة غير صالحة.');
  }
  if (changes.length > 200) {
    return sendApiError(res, 413, 'payload_too_large', 'الحد الأقصى للدفعة 200 عنصر.');
  }
  const result = pushSyncChanges(userId, senderApp, changes);
  res.json(result);
});

app.use('/v1', v1);

// Protect all /api/ai/* routes with identity verification and rate limiting
app.use('/api/ai', requireCloudAuth);
app.use('/api/ai', cloudRateLimiter);

// Direct Gemini AI endpoints (require verified identity)
app.get('/api/ai/status', (req, res) => {
  const pool = getPoolSummary();
  const byokHeader = Boolean((req.header('X-Byok-Key') || '').trim());
  res.json({
    ok: true,
    configured: true,
    geminiConfigured: isGeminiServerKeyConfigured() || pool.totalKeys > 0,
    fallbackProvider: null,
    model: PRIMARY_GEMINI_MODEL,
    byokActive: byokHeader,
    serverPool: pool,
    timestamp: nowIsoUtc(),
  });
});

app.get('/api/ai/quota', (req, res) => {
  const userId = String(res.locals.userId);
  const byokActive = Boolean((req.header('X-Byok-Key') || '').trim());
  const isPro = isServerProUser(userId);
  const status = getAiQuotaStatus(userId, { isPro, byokActive });
  res.json({
    ...status,
    serverPool: getPoolSummary(),
  });
});

app.post('/api/ai/byok/test', async (req, res) => {
  const langHeader = req.body && (req.body as { language?: unknown }).language === 'en' ? 'en' : 'ar';
  const extracted = extractByokConfigFromHeaders(req);
  if (!extracted) {
    return res.status(400).json({
      ok: false,
      errorKind: 'missing_key',
      error: langHeader === 'en' ? 'Please enter an API key first.' : 'يرجى إدخال مفتاح API أولاً.',
    });
  }
  if (!extracted.ok) {
    return res.status(400).json({
      ok: false,
      errorKind: extracted.error.includes('Google Cloud') ? 'project_id' : 'bad_request',
      error: extracted.error,
    });
  }
  const result = await testByokConnection(extracted.config, langHeader);
  if (!result.ok) {
    return res.status(result.status ?? 502).json({
      ok: false,
      status: result.status ?? 502,
      errorKind: result.errorKind,
      testedUrl: result.testedUrl,
      testedModel: result.testedModel,
      details: result.details ? redactSecrets(result.details, [extracted.config.apiKey]) : undefined,
      connectionMode: 'proxy',
      error: redactSecrets(result.message, [extracted.config.apiKey]),
    });
  }
  return res.json({
    ok: true,
    provider: result.provider,
    baseUrl: result.baseUrl,
    model: result.model,
    availableModels: result.availableModels,
    capabilities: result.capabilities,
    connectionMode: 'proxy',
    ...(result.savedDespiteOverload ? { savedDespiteOverload: true } : {}),
    message: result.message,
  });
});

async function runByokPoolCompletion(params: {
  configs: NonNullable<Extract<ReturnType<typeof extractByokConfigsFromHeaders>, { ok: true }>['configs']>;
  prompt: string;
  attachments?: MultimodalAttachmentInput[];
  language: 'ar' | 'en';
  requireVision?: boolean;
}): Promise<{ text: string; providerLabel: string; model: string }> {
  const { configs, prompt, attachments = [], language, requireVision = false } = params;
  const compatible = requireVision
    ? configs.filter(
        (cfg) =>
          !getUnsupportedMediaWarning({
            provider: cfg.provider,
            model: cfg.model,
            hasImage: true,
            hasPdfBinary: false,
            hasAudio: false,
            language,
          })
      )
    : configs;

  if (compatible.length === 0) {
    throw new Error(
      language === 'en'
        ? 'None of your enabled API keys support image input. Add a vision-capable key such as Google Gemini.'
        : 'لا يوجد من بين مفاتيحك المفعّلة مفتاح يدعم قراءة الصور. أضف مفتاحًا يدعم الرؤية مثل Google Gemini.'
    );
  }

  const nowMs = Date.now();
  const ready = compatible.filter((c) => !getKeyCooldown(byokSlotFingerprint(c), nowMs));
  const ordered = ready.length > 0 ? ready : compatible;
  let lastErr: unknown = null;

  for (let i = 0; i < ordered.length; i++) {
    const cfg = ordered[i];
    try {
      let fullText = '';
      for await (const ev of streamWithSingleConfig({
        config: cfg,
        prompt,
        history: [],
        attachments,
        language,
      })) {
        if (ev.type === 'reset') fullText = '';
        else if (ev.type === 'delta' && ev.text) fullText += ev.text;
      }
      const clean = fullText.trim();
      if (clean) {
        return {
          text: clean,
          providerLabel: BYOK_PROVIDER_PRESETS[cfg.provider].shortLabel,
          model: cfg.model || BYOK_PROVIDER_PRESETS[cfg.provider].defaultModel,
        };
      }
      throw new Error('GEMINI_EMPTY_RESPONSE');
    } catch (err) {
      lastErr = err;
      const info = classifyUpstreamFailure(err);
      if (info.isRetryableOnNextKey) {
        recordSlotCooldown(byokSlotFingerprint(cfg), err, Date.now(), {
          hasFallbackSlots: ordered.length > 1,
        });
      }
      if (info.isRetryableOnNextKey && i + 1 < ordered.length) continue;
      throw err;
    }
  }
  throw lastErr ?? new Error('ALL_BYOK_KEYS_FAILED');
}

app.post('/api/ai/page', async (req, res) => {
  const { mode, question, pageNumber, pageText, docName, history, language } = req.body as {
    mode?: OpenPageAiMode;
    question?: string;
    pageNumber?: number;
    pageText?: string;
    docName?: string;
    history?: Array<{ role: 'user' | 'assistant'; content: string }>;
    language?: 'ar' | 'en';
  };

  const validModes = new Set<OpenPageAiMode>(['ask', 'summarize', 'explain', 'flashcards']);
  if (!mode || !validModes.has(mode)) {
    return res.status(400).json({ error: 'نوع الطلب غير صالح.' });
  }
  if (mode === 'ask' && !question?.trim()) {
    return res.status(400).json({ error: 'يرجى كتابة سؤالك أولاً.' });
  }

  const extractedByok = extractByokConfigsFromHeaders(req);
  if (extractedByok && !extractedByok.ok) {
    return res.status(400).json({ error: extractedByok.error });
  }
  const byokConfigs = extractedByok && extractedByok.ok ? extractedByok.configs : [];
  const resolvedLang: 'ar' | 'en' = language === 'en' ? 'en' : 'ar';
  const safePageNum = Number(pageNumber) || 1;
  const safePageText = typeof pageText === 'string' ? pageText : '';
  const safeDocName = typeof docName === 'string' && docName.trim() ? docName.trim() : 'PDF';
  const safeHistory = Array.isArray(history) ? history : [];

  try {
    if (byokConfigs.length > 0) {
      const geminiByok = byokConfigs.find((c) => c.provider === 'gemini');
      if (geminiByok) {
        const result = await assistOpenPageAi({
          mode,
          question,
          pageNumber: safePageNum,
          pageText: safePageText,
          docName: safeDocName,
          history: safeHistory,
          language: resolvedLang,
          customApiKey: geminiByok.apiKey,
        });
        return res.json(result);
      }

      const taskDesc =
        mode === 'summarize'
          ? 'Summarize this page clearly into structured study bullet points.'
          : mode === 'explain'
            ? 'Explain this page step-by-step in clear student-friendly language.'
            : mode === 'flashcards'
              ? 'Return ONLY a JSON array of 4 flashcards: [{"front":"...","back":"..."}]'
              : (question || '').trim();
      const replyLang = resolvedLang === 'en' ? 'English' : 'Modern Standard Arabic';
      const byokRes = await runByokPoolCompletion({
        configs: byokConfigs,
        language: resolvedLang,
        prompt: `Document: ${safeDocName}, Page: ${safePageNum}\n<PAGE_TEXT>\n${safePageText.slice(0, 14000)}\n</PAGE_TEXT>\nTask: ${taskDesc}\nRespond in ${replyLang}.`,
      });
      if (mode === 'flashcards') {
        const parsed = JSON.parse(extractJsonSubstring(byokRes.text || '[]')) as Array<{ front?: string; back?: string }>;
        const cards = (Array.isArray(parsed) ? parsed : [])
          .filter((c) => c.front?.trim() && c.back?.trim())
          .slice(0, 6)
          .map((c) => ({ front: c.front!.trim().slice(0, 1000), back: c.back!.trim().slice(0, 1000), page: safePageNum }));
        return res.json({
          pageNumber: safePageNum,
          answer: resolvedLang === 'ar' ? `تم توليد ${cards.length} بطاقات مراجعة من الصفحة ${safePageNum}.` : `Generated ${cards.length} flashcards from page ${safePageNum}.`,
          cards,
          modelUsed: byokRes.model,
        });
      }
      return res.json({ pageNumber: safePageNum, answer: byokRes.text, modelUsed: byokRes.model });
    }

    const result = await assistOpenPageAi({
      mode,
      question,
      pageNumber: safePageNum,
      pageText: safePageText,
      docName: safeDocName,
      history: safeHistory,
      language: resolvedLang,
    });
    return res.json(result);
  } catch (err) {
    const mapped = mapGeminiErrorToArabic(err);
    return res.status(mapped.status).json({ error: redactSecrets(mapped.message) });
  }
});

app.post('/api/ai/translate', async (req, res) => {
  const { text, to } = req.body as { text?: string; to?: string };
  if (!text?.trim()) {
    return res.status(400).json({ error: 'النص المراد ترجمته فارغ.' });
  }
  const targetLang: 'ar' | 'en' = to === 'en' ? 'en' : 'ar';
  const extractedByok = extractByokConfigsFromHeaders(req);
  if (extractedByok && !extractedByok.ok) {
    return res.status(400).json({ error: extractedByok.error });
  }
  const byokConfigs = extractedByok && extractedByok.ok ? extractedByok.configs : [];

  try {
    if (byokConfigs.length > 0) {
      const nowMs = Date.now();
      const ready = byokConfigs.filter((c) => !getKeyCooldown(byokSlotFingerprint(c), nowMs));
      const ordered = ready.length > 0 ? ready : byokConfigs;
      let lastErr: unknown = null;
      const safeText = text.trim().slice(0, 8000);
      const hasBatchMarkers = /\[\[\s*\d+\s*\]\]/.test(safeText);
      const translatePrompt =
        targetLang === 'en'
          ? `Translate the following text accurately into clear English. Return ONLY the translated text without commentary.${hasBatchMarkers ? ' CRITICAL: Preserve EVERY [[N]] marker verbatim in the exact same order with ASCII digits, one per line.' : ''}\n\n${safeText}`
          : `ترجم النص التالي بدقة إلى عربية فصحى واضحة. أرجع الترجمة فقط بدون أي مقدمة أو شرح إضافي.${hasBatchMarkers ? ' مهم جداً: حافظ على كل علامة [[N]] كما هي بالأرقام الإنجليزية وفي نفس الترتيب وبداية سطر مستقل دون حذف أو دمج.' : ''}\n\n${safeText}`;

      for (let i = 0; i < ordered.length; i++) {
        const cfg = ordered[i];
        try {
          let fullText = '';
          for await (const ev of streamWithSingleConfig({
            config: cfg,
            prompt: translatePrompt,
            history: [],
            attachments: [],
            language: targetLang,
          })) {
            if (ev.type === 'reset') fullText = '';
            else if (ev.type === 'delta' && ev.text) fullText += ev.text;
          }
          const clean = fullText.trim();
          if (clean) {
            return res.json({
              translatedText: clean,
              provider: BYOK_PROVIDER_PRESETS[cfg.provider].shortLabel,
            });
          }
        } catch (err) {
          lastErr = err;
          const info = classifyUpstreamFailure(err);
          if (info.isRetryableOnNextKey) {
            recordSlotCooldown(byokSlotFingerprint(cfg), err, Date.now(), {
              hasFallbackSlots: ordered.length > 1,
            });
          }
          if (info.isRetryableOnNextKey && i + 1 < ordered.length) continue;
          throw err;
        }
      }
      throw lastErr ?? new Error('ALL_BYOK_KEYS_FAILED');
    }

    const result = await translateParagraphAi({ text, to: targetLang });
    return res.json(result);
  } catch (err) {
    const mapped = mapGeminiErrorToArabic(err);
    return res.status(mapped.status).json({ error: redactSecrets(mapped.message) });
  }
});

app.post('/api/ai/translate-region', async (req, res) => {
  const { imageBase64, mimeType, extractedHint, to } = req.body as {
    imageBase64?: string;
    mimeType?: string;
    extractedHint?: string;
    to?: string;
  };
  const cleanBase64 =
    typeof imageBase64 === 'string'
      ? imageBase64.replace(/^data:[^;]+;base64,/, '').trim()
      : '';
  if (!cleanBase64) {
    return res.status(400).json({ error: 'صورة الجزء المحدد فارغة.' });
  }
  const approxDecodedBytes = Math.floor((cleanBase64.length * 3) / 4);
  if (approxDecodedBytes > MAX_SINGLE_ATTACHMENT_BYTES) {
    return res.status(413).json({ error: 'حجم صورة الجزء المحدد كبير جداً.' });
  }
  const safeMime = normalizeGeminiMimeType('image', typeof mimeType === 'string' ? mimeType : 'image/jpeg');
  const safeHint = typeof extractedHint === 'string' ? extractedHint.trim().slice(0, 4000) : '';
  const targetLang: 'ar' | 'en' = to === 'en' ? 'en' : 'ar';

  const extractedByok = extractByokConfigsFromHeaders(req);
  if (extractedByok && !extractedByok.ok) {
    return res.status(400).json({ error: extractedByok.error });
  }
  const byokConfigs = extractedByok && extractedByok.ok ? extractedByok.configs : [];

  try {
    if (byokConfigs.length > 0) {
      const nowMs = Date.now();
      const ready = byokConfigs.filter((c) => !getKeyCooldown(byokSlotFingerprint(c), nowMs));
      const ordered = ready.length > 0 ? ready : byokConfigs;
      let lastErr: unknown = null;
      const visionPrompt = [
        targetLang === 'en'
          ? 'Read all text, equations, symbols, units, and tables in this cropped PDF region accurately, then translate into clear publication-grade English.'
          : 'اقرأ كل نص ومعادلة ورمز ووحدة وجدول في هذا الجزء المقصوص من الـ PDF بدقة عالية، ثم ترجمه ترجمة علمية دقيقة إلى العربية الفصحى السليمة.',
        safeHint ? `Reference extracted text: ${safeHint}` : '',
        'Return ONLY valid JSON: {"extractedText":"...","translatedText":"..."}.',
      ]
        .filter(Boolean)
        .join('\n');

      for (let i = 0; i < ordered.length; i++) {
        const cfg = ordered[i];
        try {
          let fullText = '';
          for await (const ev of streamWithSingleConfig({
            config: cfg,
            prompt: visionPrompt,
            history: [],
            attachments: [
              {
                kind: 'image',
                name: 'region.jpg',
                mimeType: safeMime,
                dataBase64: cleanBase64,
              },
            ],
            language: targetLang,
          })) {
            if (ev.type === 'reset') fullText = '';
            else if (ev.type === 'delta' && ev.text) fullText += ev.text;
          }
          const trimmed = fullText.trim();
          if (trimmed) {
            const parsed = safeParseVisionRegionJson(trimmed, safeHint);
            if (!parsed.translatedText) {
              throw new Error('GEMINI_EMPTY_RESPONSE');
            }
            return res.json({
              extractedText: parsed.extractedText,
              translatedText: parsed.translatedText,
              provider: `${BYOK_PROVIDER_PRESETS[cfg.provider].shortLabel} Vision`,
            });
          }
        } catch (err) {
          lastErr = err;
          const info = classifyUpstreamFailure(err);
          if (info.isRetryableOnNextKey) {
            recordSlotCooldown(byokSlotFingerprint(cfg), err, Date.now(), {
              hasFallbackSlots: ordered.length > 1,
            });
          }
          if (info.isRetryableOnNextKey && i + 1 < ordered.length) continue;
          throw err;
        }
      }
      throw lastErr ?? new Error('ALL_BYOK_KEYS_FAILED');
    }

    const result = await translateRegionImageAi({
      imageBase64: cleanBase64,
      mimeType: safeMime,
      extractedHint: safeHint,
      to: targetLang,
    });
    return res.json(result);
  } catch (err) {
    const mapped = mapGeminiErrorToArabic(err);
    return res.status(mapped.status).json({ error: redactSecrets(mapped.message) });
  }
});

app.post('/api/ai/translate-page-image', async (req, res) => {
  const { imageBase64, mimeType, to } = req.body as {
    imageBase64?: string;
    mimeType?: string;
    to?: string;
  };
  const cleanBase64 =
    typeof imageBase64 === 'string'
      ? imageBase64.replace(/^data:[^;]+;base64,/, '').trim()
      : '';
  if (!cleanBase64) {
    return res.status(400).json({ error: 'صورة الصفحة فارغة.' });
  }
  const approxDecodedBytes = Math.floor((cleanBase64.length * 3) / 4);
  if (approxDecodedBytes > MAX_SINGLE_ATTACHMENT_BYTES) {
    return res.status(413).json({ error: 'حجم صورة الصفحة كبير جداً.' });
  }
  const safeMime = normalizeGeminiMimeType('image', typeof mimeType === 'string' ? mimeType : 'image/jpeg');
  const targetLang: 'ar' | 'en' = to === 'en' ? 'en' : 'ar';

  const extractedByok = extractByokConfigsFromHeaders(req);
  if (extractedByok && !extractedByok.ok) {
    return res.status(400).json({ error: extractedByok.error });
  }
  const byokConfigs = extractedByok && extractedByok.ok ? extractedByok.configs : [];

  try {
    if (byokConfigs.length > 0) {
      const nowMs = Date.now();
      const ready = byokConfigs.filter((c) => !getKeyCooldown(byokSlotFingerprint(c), nowMs));
      const ordered = ready.length > 0 ? ready : byokConfigs;
      let lastErr: unknown = null;
      const visionPrompt =
        targetLang === 'en'
          ? 'Detect every visible text block on this scanned PDF page in reading order. Translate each into publication-grade English preserving equations, symbols, units, chemical formulas, and numbers verbatim. Return ONLY valid JSON: {"blocks":[{"box_2d":[ymin,xmin,ymax,xmax],"original":"...","translated":"..."}]} (0-1000 coords).'
          : 'اكتشف كل كتلة نصية ظاهرة في صفحة الـ PDF المصوّرة بترتيب القراءة الطبيعي وترجمها ترجمة علمية دقيقة إلى العربية الفصحى مع الحفاظ على المعادلات والرموز والوحدات والصيغ الكيميائية والأرقام كما هي. أرجع JSON فقط: {"blocks":[{"box_2d":[ymin,xmin,ymax,xmax],"original":"...","translated":"..."}]} بإحداثيات 0-1000.';

      for (let i = 0; i < ordered.length; i++) {
        const cfg = ordered[i];
        try {
          let fullText = '';
          for await (const ev of streamWithSingleConfig({
            config: cfg,
            prompt: visionPrompt,
            history: [],
            attachments: [
              {
                kind: 'image',
                name: 'page.jpg',
                mimeType: safeMime,
                dataBase64: cleanBase64,
              },
            ],
            language: targetLang,
          })) {
            if (ev.type === 'reset') fullText = '';
            else if (ev.type === 'delta' && ev.text) fullText += ev.text;
          }
          const blocks = safeParseVisionPageBlocksJson(fullText.trim());
          return res.json({
            blocks,
            provider: `${BYOK_PROVIDER_PRESETS[cfg.provider].shortLabel} Vision`,
          });
        } catch (err) {
          lastErr = err;
          const info = classifyUpstreamFailure(err);
          if (info.isRetryableOnNextKey) {
            recordSlotCooldown(byokSlotFingerprint(cfg), err, Date.now(), {
              hasFallbackSlots: ordered.length > 1,
            });
          }
          if (info.isRetryableOnNextKey && i + 1 < ordered.length) continue;
          throw err;
        }
      }
      throw lastErr ?? new Error('ALL_BYOK_KEYS_FAILED');
    }

    const result = await translatePageImageBlocksAi({
      imageBase64: cleanBase64,
      mimeType: safeMime,
      to: targetLang,
    });
    return res.json(result);
  } catch (err) {
    const mapped = mapGeminiErrorToArabic(err);
    return res.status(mapped.status).json({ error: redactSecrets(mapped.message) });
  }
});

app.post('/api/ai/flashcards-from-text', async (req, res) => {
  const {
    sourceText,
    pages,
    images,
    topic,
    instructions,
    count,
    cardStyle,
    subjectName,
    documentName,
    language,
  } = req.body as {
    sourceText?: string;
    pages?: Array<{ page?: number; text?: string }>;
    images?: Array<{ page?: number; dataBase64?: string; mimeType?: string }>;
    topic?: string;
    instructions?: string;
    count?: number;
    cardStyle?: FlashcardGenerationStyle;
    subjectName?: string;
    documentName?: string;
    language?: 'ar' | 'en';
  };

  const normalizedPages = Array.isArray(pages)
    ? pages
        .filter((p) => p && typeof p.text === 'string' && p.text.trim().length > 0)
        .slice(0, 20)
        .map((p) => ({
          page: typeof p.page === 'number' && Number.isFinite(p.page) && p.page >= 1 ? Math.round(p.page) : 1,
          text: String(p.text).trim().slice(0, 6000),
        }))
    : undefined;

  let rawImages: unknown = images;
  if (typeof rawImages === 'string') {
    try {
      rawImages = JSON.parse(rawImages);
    } catch {
      rawImages = [];
    }
  }
  const rawImagesArray = Array.isArray(rawImages) ? rawImages : [];
  const normalizedImages = rawImagesArray
    .slice(0, 6)
    .map((img) => {
      if (!img || typeof img !== 'object') return null;
      const rec = img as Record<string, unknown>;
      const rawData =
        typeof rec.dataBase64 === 'string'
          ? rec.dataBase64
          : typeof rec.dataUrl === 'string'
            ? rec.dataUrl
            : typeof rec.data === 'string'
              ? rec.data
              : '';
      const stripped = rawData.replace(/^data:[^;]+;base64,/, '').trim();
      if (stripped.length <= 40) return null;
      const rawPage = rec.page;
      const mimeMatch = rawData.match(/^data:([^;]+);base64,/);
      const mimeHint =
        typeof rec.mimeType === 'string' && rec.mimeType.trim()
          ? rec.mimeType
          : mimeMatch?.[1] || 'image/jpeg';
      return {
        page: typeof rawPage === 'number' && Number.isFinite(rawPage) && rawPage >= 1 ? Math.round(rawPage) : 1,
        dataBase64: stripped,
        mimeType: normalizeGeminiMimeType('image', mimeHint),
      };
    })
    .filter((item): item is { page: number; dataBase64: string; mimeType: string } => item !== null);

  const cleanText = typeof sourceText === 'string' ? sourceText.trim() : '';
  if (!cleanText && (!normalizedPages || normalizedPages.length === 0) && normalizedImages.length === 0) {
    const details = {
      textLen: cleanText.length,
      pagesCount: normalizedPages?.length ?? 0,
      imagesCount: normalizedImages.length,
      rawImagesCount: rawImagesArray.length,
      bodyKeys: req.body && typeof req.body === 'object' ? Object.keys(req.body as Record<string, unknown>) : [],
    };
    console.warn('[flashcards-from-text] empty payload received', details);
    return res.status(400).json({
      error: 'لا يوجد نص أو صور صفحات لتحويلها إلى بطاقات مراجعة.',
      details,
    });
  }

  const resolvedLang: 'ar' | 'en' = language === 'en' ? 'en' : 'ar';
  const validStyles = new Set<FlashcardGenerationStyle>(['mixed', 'qa', 'mcq', 'true_false', 'cloze']);
  const resolvedStyle: FlashcardGenerationStyle =
    cardStyle && validStyles.has(cardStyle) ? cardStyle : 'mixed';
  const resolvedCount =
    typeof count === 'number' && Number.isFinite(count) ? Math.max(3, Math.min(20, Math.round(count))) : 6;

  const extractedByok = extractByokConfigsFromHeaders(req);
  if (extractedByok && !extractedByok.ok) {
    return res.status(400).json({ error: extractedByok.error });
  }
  const byokConfigs = extractedByok && extractedByok.ok ? extractedByok.configs : [];

  try {
    if (byokConfigs.length > 0) {
      const built = buildSmartFlashcardsPrompt({
        sourceText: cleanText,
        pages: normalizedPages,
        topic,
        instructions,
        count: resolvedCount,
        cardStyle: resolvedStyle,
        subjectName,
        documentName,
        language: resolvedLang,
        hasImages: normalizedImages.length > 0,
      });

      const visionAttachments: MultimodalAttachmentInput[] = normalizedImages.map((img, idx) => ({
        kind: 'image' as const,
        name: `page-${img.page || idx + 1}.jpg`,
        mimeType: img.mimeType,
        dataBase64: img.dataBase64,
      }));

      const nowMs = Date.now();
      const compatibleConfigs =
        visionAttachments.length > 0
          ? byokConfigs.filter((cfg) => {
              const warning = getUnsupportedMediaWarning({
                provider: cfg.provider,
                model: cfg.model,
                hasImage: true,
                hasPdfBinary: false,
                hasAudio: false,
                language: resolvedLang,
              });
              return !warning;
            })
          : byokConfigs;

      if (compatibleConfigs.length === 0) {
        return res.status(400).json({
          error:
            resolvedLang === 'en'
              ? 'None of your enabled API keys support reading images/scanned PDFs. Add a vision-capable key such as Google Gemini.'
              : 'لا يوجد من بين مفاتيحك المفعّلة مفتاح يدعم قراءة الصور أو الصفحات الممسوحة ضوئياً. أضف مفتاحاً يدعم الرؤية مثل Google Gemini.',
        });
      }

      const ready = compatibleConfigs.filter((c) => !getKeyCooldown(byokSlotFingerprint(c), nowMs));
      const ordered = ready.length > 0 ? ready : compatibleConfigs;
      let lastErr: unknown = null;

      for (let i = 0; i < ordered.length; i++) {
        const cfg = ordered[i];
        try {
          let cards: ReturnType<typeof parseGeneratedFlashcardsJson> = [];
          if (cfg.provider === 'gemini') {
            cards = await generateFlashcardsFromTextAi({
              sourceText: cleanText,
              pages: normalizedPages,
              images: normalizedImages,
              topic,
              instructions,
              count: resolvedCount,
              cardStyle: resolvedStyle,
              subjectName,
              documentName,
              language: resolvedLang,
              customApiKey: cfg.apiKey,
            });
          } else {
            let fullText = '';
            for await (const ev of streamWithSingleConfig({
              config: cfg,
              prompt: `${built.systemInstruction}\n\n${built.userPrompt}`,
              history: [],
              attachments: visionAttachments,
              language: resolvedLang,
            })) {
              if (ev.type === 'reset') fullText = '';
              else if (ev.type === 'delta' && ev.text) fullText += ev.text;
            }
            cards = parseGeneratedFlashcardsJson(fullText, {
              forcedTopic: topic,
              maxCards: resolvedCount,
              defaultPage: normalizedPages?.[0]?.page ?? normalizedImages[0]?.page ?? null,
            });
          }
          return res.json({ cards });
        } catch (err) {
          lastErr = err;
          const info = classifyUpstreamFailure(err);
          if (info.isRetryableOnNextKey) {
            recordSlotCooldown(byokSlotFingerprint(cfg), err, Date.now(), {
              hasFallbackSlots: ordered.length > 1,
            });
          }
          if (info.isRetryableOnNextKey && i + 1 < ordered.length) {
            continue;
          }
          throw err;
        }
      }
      throw lastErr ?? new Error('ALL_BYOK_KEYS_FAILED');
    }

    const cards = await generateFlashcardsFromTextAi({
      sourceText: cleanText,
      pages: normalizedPages,
      images: normalizedImages,
      topic,
      instructions,
      count: resolvedCount,
      cardStyle: resolvedStyle,
      subjectName,
      documentName,
      language: resolvedLang,
    });
    return res.json({ cards });
  } catch (err) {
    const mapped = mapGeminiErrorToArabic(err);
    return res.status(mapped.status).json({ error: redactSecrets(mapped.message) });
  }
});

app.post('/api/ai/quiz', async (req, res) => {
  const { pages, sourceText, subjectName, questionCount, language } = req.body as {
    pages?: Array<{ page?: number; text?: string }>;
    sourceText?: string;
    subjectName?: string;
    questionCount?: number;
    language?: 'ar' | 'en';
  };

  const normalizedPages = Array.isArray(pages) && pages.length > 0
    ? pages
        .filter((p) => p && typeof p.text === 'string' && p.text.trim().length > 0)
        .slice(0, 20)
        .map((p) => ({
          page: typeof p.page === 'number' && Number.isFinite(p.page) && p.page >= 1 ? Math.round(p.page) : 1,
          text: String(p.text).trim().slice(0, 4000),
        }))
    : typeof sourceText === 'string' && sourceText.trim().length > 0
      ? [{ page: 1, text: sourceText.trim().slice(0, 24000) }]
      : [];

  const totalLen = normalizedPages.reduce((sum, p) => sum + p.text.length, 0);
  if (totalLen < 80) {
    return res.status(400).json({
      error:
        language === 'en'
          ? 'The selected text is too short to build reliable quiz questions.'
          : 'النص المحدد قصير جداً أو فارغ؛ اختر صفحات تحتوي على نص كافٍ لبناء اختبار دقيق.',
    });
  }

  const resolvedLang: 'ar' | 'en' = language === 'en' ? 'en' : 'ar';
  const resolvedCount = typeof questionCount === 'number' ? Math.max(5, Math.min(15, Math.round(questionCount))) : 8;
  const safeSubject = typeof subjectName === 'string' ? subjectName.trim().slice(0, 120) : undefined;
  const extractedByok = extractByokConfigsFromHeaders(req);
  if (extractedByok && !extractedByok.ok) {
    return res.status(400).json({ error: extractedByok.error });
  }
  const byokConfigs = extractedByok && extractedByok.ok ? extractedByok.configs : [];

  try {
    if (byokConfigs.length > 0) {
      const geminiByok = byokConfigs.find((c) => c.provider === 'gemini');
      if (geminiByok) {
        const questions = await generateQuizAi({
          sourcePages: normalizedPages,
          subjectName: safeSubject,
          questionCount: resolvedCount,
          language: resolvedLang,
          customApiKey: geminiByok.apiKey,
        });
        return res.json({ questions });
      }
      const combined = normalizedPages.map((p) => `[Page ${p.page}]\n${p.text}`).join('\n\n').slice(0, 20000);
      const byokRes = await runByokPoolCompletion({
        configs: byokConfigs,
        language: resolvedLang,
        prompt: `Subject: ${safeSubject || 'General'}\n<STUDY_SOURCE>\n${combined}\n</STUDY_SOURCE>\nReturn ONLY a JSON array of ${resolvedCount} quiz questions using types: mcq, true_false, fill_blank, short_answer. Each item must have: type, question, options (for mcq), correctOptionIndex (0-3 for mcq), correctAnswer, explanation, topic, sourcePage, sourceQuote. Respond in ${resolvedLang === 'en' ? 'English' : 'Arabic'}.`,
      });
      const parsed = JSON.parse(extractJsonSubstring(byokRes.text || '[]'));
      return res.json({ questions: Array.isArray(parsed) ? parsed : [] });
    }

    const questions = await generateQuizAi({
      sourcePages: normalizedPages,
      subjectName: safeSubject,
      questionCount: resolvedCount,
      language: resolvedLang,
    });
    return res.json({ questions });
  } catch (err) {
    if (err instanceof Error && err.message === 'QUIZ_SOURCE_TOO_SHORT') {
      return res.status(400).json({
        error: 'النص المحدد قصير جداً لبناء أسئلة اختبار موثوقة.',
      });
    }
    const mapped = mapGeminiErrorToArabic(err);
    return res.status(mapped.status).json({ error: redactSecrets(mapped.message) });
  }
});

app.post('/api/ai/study-plan', async (req, res) => {
  const body = req.body as {
    subjects?: Array<{ name: string }>;
    exams?: Array<{
      subjectName: string;
      examDate: string;
      examTime: string;
      difficulty: 'easy' | 'medium' | 'hard';
    }>;
    documents?: Array<{ id: string; name: string; pageCount: number; subjectName?: string }>;
    dailyHours?: number;
    startDate?: string;
    preferredStartTime?: string;
    language?: 'ar' | 'en';
  };

  if (!Array.isArray(body.subjects) && !Array.isArray(body.exams)) {
    return res.status(400).json({ error: 'يرجى إدخال المواد أو الاختبارات أولاً.' });
  }

  const resolvedLang: 'ar' | 'en' = body.language === 'en' ? 'en' : 'ar';
  const safeStartDate =
    typeof body.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.startDate)
      ? body.startDate
      : new Date().toISOString().slice(0, 10);
  const safeStartTime = typeof body.preferredStartTime === 'string' ? body.preferredStartTime : '16:00';
  const extractedByok = extractByokConfigsFromHeaders(req);
  if (extractedByok && !extractedByok.ok) {
    return res.status(400).json({ error: extractedByok.error });
  }
  const byokConfigs = extractedByok && extractedByok.ok ? extractedByok.configs : [];

  try {
    if (byokConfigs.length > 0) {
      const geminiByok = byokConfigs.find((c) => c.provider === 'gemini');
      if (geminiByok) {
        const result = await generateStudyPlanAi({
          subjects: Array.isArray(body.subjects) ? body.subjects : [],
          exams: Array.isArray(body.exams) ? body.exams : [],
          documents: Array.isArray(body.documents) ? body.documents : [],
          dailyHours: Number(body.dailyHours) || 3,
          startDate: safeStartDate,
          preferredStartTime: safeStartTime,
          language: resolvedLang,
          customApiKey: geminiByok.apiKey,
        });
        return res.json(result);
      }
      const byokRes = await runByokPoolCompletion({
        configs: byokConfigs,
        language: resolvedLang,
        prompt: `Create a study plan starting ${safeStartDate} at ${safeStartTime}, dailyHours=${Number(body.dailyHours) || 3}. Data: ${JSON.stringify({ subjects: body.subjects ?? [], exams: body.exams ?? [], documents: (body.documents ?? []).slice(0, 20) })}. Return ONLY a JSON array of objects with: title, subjectName, dueDate (YYYY-MM-DD), scheduledTime (HH:MM), durationMinutes, priority (high|medium|low), documentId, pageStart, pageEnd. Language: ${resolvedLang === 'en' ? 'English' : 'Arabic'}.`,
      });
      const parsed = JSON.parse(extractJsonSubstring(byokRes.text || '[]'));
      return res.json({ sessions: Array.isArray(parsed) ? parsed : [] });
    }

    const result = await generateStudyPlanAi({
      subjects: Array.isArray(body.subjects) ? body.subjects : [],
      exams: Array.isArray(body.exams) ? body.exams : [],
      documents: Array.isArray(body.documents) ? body.documents : [],
      dailyHours: Number(body.dailyHours) || 3,
      startDate: safeStartDate,
      preferredStartTime: safeStartTime,
      language: resolvedLang,
    });
    return res.json(result);
  } catch (err) {
    const mapped = mapGeminiErrorToArabic(err);
    return res.status(mapped.status).json({ error: redactSecrets(mapped.message) });
  }
});

app.post('/api/ai/parse-schedule-image', async (req, res) => {
  const body = req.body as {
    imageBase64?: string;
    mimeType?: string;
    hint?: string;
    todayDate?: string;
    language?: 'ar' | 'en';
  };

  if (!body.imageBase64 || typeof body.imageBase64 !== 'string') {
    return res.status(400).json({ error: 'يرجى اختيار صورة صالحة للجدول أولاً.' });
  }
  const cleanScheduleMime =
    typeof body.mimeType === 'string' && body.mimeType
      ? body.mimeType.split(';')[0].trim().toLowerCase()
      : 'image/jpeg';
  if (!ALLOWED_IMAGE_MIMES.has(cleanScheduleMime)) {
    return res.status(400).json({ error: `صيغة الصورة غير مدعومة (${cleanScheduleMime || 'غير معروفة'}).` });
  }
  const cleanScheduleB64 = body.imageBase64.replace(/^data:[^;]+;base64,/, '').trim();
  if (Buffer.byteLength(cleanScheduleB64, 'base64') > MAX_SINGLE_ATTACHMENT_BYTES) {
    return res.status(413).json({
      error: 'حجم صورة الجدول يتجاوز الحد المسموح به (8 ميجابايت).',
    });
  }

  const resolvedLang: 'ar' | 'en' = body.language === 'en' ? 'en' : 'ar';
  const safeTodayDate =
    typeof body.todayDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.todayDate)
      ? body.todayDate
      : new Date().toISOString().slice(0, 10);
  const extractedByok = extractByokConfigsFromHeaders(req);
  if (extractedByok && !extractedByok.ok) {
    return res.status(400).json({ error: extractedByok.error });
  }
  const byokConfigs = extractedByok && extractedByok.ok ? extractedByok.configs : [];

  try {
    if (byokConfigs.length > 0) {
      const geminiByok = byokConfigs.find((c) => c.provider === 'gemini');
      if (geminiByok) {
        const result = await parseScheduleImageAi({
          imageBase64: cleanScheduleB64,
          mimeType: cleanScheduleMime,
          hint: typeof body.hint === 'string' ? body.hint : '',
          todayDate: safeTodayDate,
          language: resolvedLang,
          customApiKey: geminiByok.apiKey,
        });
        return res.json(result);
      }
      const byokRes = await runByokPoolCompletion({
        configs: byokConfigs,
        language: resolvedLang,
        requireVision: true,
        attachments: [
          {
            kind: 'image',
            name: 'schedule.jpg',
            mimeType: cleanScheduleMime,
            dataBase64: cleanScheduleB64,
          },
        ],
        prompt: `Today: ${safeTodayDate}. ${typeof body.hint === 'string' ? body.hint : ''}\nRead this schedule image and return ONLY a JSON object: {"summary":"...","semesters":[],"subjects":[],"exams":[],"sessions":[]}. Language: ${resolvedLang === 'en' ? 'English' : 'Arabic'}.`,
      });
      const parsed = JSON.parse(extractJsonSubstring(byokRes.text || '{}')) as Record<string, unknown>;
      return res.json({
        summary: typeof parsed.summary === 'string' ? parsed.summary : '',
        semesters: Array.isArray(parsed.semesters) ? parsed.semesters : [],
        subjects: Array.isArray(parsed.subjects) ? parsed.subjects : [],
        exams: Array.isArray(parsed.exams) ? parsed.exams : [],
        sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
      });
    }

    const result = await parseScheduleImageAi({
      imageBase64: cleanScheduleB64,
      mimeType: cleanScheduleMime,
      hint: typeof body.hint === 'string' ? body.hint : '',
      todayDate: safeTodayDate,
      language: resolvedLang,
    });
    return res.json(result);
  } catch (err) {
    const mapped = mapGeminiErrorToArabic(err);
    return res.status(mapped.status).json({ error: redactSecrets(mapped.message) });
  }
});

const ALLOWED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/heic',
  'image/heif',
]);

const ALLOWED_AUDIO_MIMES = new Set([
  'audio/mpeg',
  'audio/mp3',
  'audio/mp4',
  'audio/m4a',
  'audio/x-m4a',
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'audio/webm',
  'audio/ogg',
  'audio/aac',
  'audio/flac',
  'audio/opus',
]);

app.post('/api/ai/assistant/stream', async (req, res) => {
  const body = req.body as {
    prompt?: unknown;
    history?: unknown;
    attachments?: unknown;
    activePageContext?: unknown;
    workspaceContext?: unknown;
    language?: unknown;
  };

  const prompt = typeof body.prompt === 'string' ? body.prompt.trim().slice(0, 12000) : '';
  const rawAttachments = Array.isArray(body.attachments) ? body.attachments : [];

  if (rawAttachments.length > 5) {
    return res.status(400).json({ error: 'الحد الأقصى 5 مرفقات في الرسالة الواحدة.' });
  }

  const attachments: MultimodalAttachmentInput[] = [];
  let totalDecodedBytes = 0;

  for (const item of rawAttachments) {
    if (!item || typeof item !== 'object') {
      return res.status(400).json({ error: 'صيغة المرفق غير صالحة.' });
    }
    const raw = item as Record<string, unknown>;
    const kind = raw.kind;
    if (kind !== 'image' && kind !== 'audio' && kind !== 'pdf') {
      return res.status(400).json({ error: 'نوع المرفق غير مدعوم.' });
    }
    const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 180) : 'attachment';
    const rawMime = typeof raw.mimeType === 'string' ? raw.mimeType.split(';')[0].trim().toLowerCase() : '';

    if (kind === 'image' && !ALLOWED_IMAGE_MIMES.has(rawMime)) {
      return res.status(400).json({ error: `صيغة الصورة غير مدعومة (${rawMime || 'غير معروفة'}).` });
    }
    if (kind === 'audio' && !ALLOWED_AUDIO_MIMES.has(rawMime)) {
      return res.status(400).json({ error: `صيغة الصوت غير مدعومة (${rawMime || 'غير معروفة'}).` });
    }
    if (kind === 'pdf' && rawMime && rawMime !== 'application/pdf') {
      return res.status(400).json({ error: 'صيغة المستند المسموحة هي PDF فقط.' });
    }

    const dataBase64 = typeof raw.dataBase64 === 'string' ? raw.dataBase64.replace(/^data:[^;]+;base64,/, '').trim() : undefined;
    const extractedText = typeof raw.extractedText === 'string' ? raw.extractedText.slice(0, 50000) : undefined;

    if (!dataBase64 && !extractedText?.trim()) {
      return res.status(400).json({ error: `المرفق "${name}" لا يحتوي على بيانات قابلة للتحليل.` });
    }

    if (dataBase64) {
      const approxBytes = Buffer.byteLength(dataBase64, 'base64');
      if (approxBytes > MAX_SINGLE_ATTACHMENT_BYTES) {
        return res.status(413).json({
          error: `حجم المرفق "${name}" يتجاوز الحد المسموح (8 ميجابايت).`,
        });
      }
      totalDecodedBytes += approxBytes;
      if (totalDecodedBytes > MAX_TOTAL_ATTACHMENTS_BYTES) {
        return res.status(413).json({
          error: 'إجمالي حجم المرفقات في الرسالة يتجاوز الحد المسموح (9 ميجابايت).',
        });
      }
    }

    attachments.push({
      kind,
      name,
      mimeType: normalizeGeminiMimeType(kind, rawMime),
      dataBase64,
      extractedText,
      pageNumber: typeof raw.pageNumber === 'number' && Number.isFinite(raw.pageNumber) ? raw.pageNumber : null,
      pageCount: typeof raw.pageCount === 'number' && Number.isFinite(raw.pageCount) ? raw.pageCount : null,
    });
  }

  if (!prompt && attachments.length === 0) {
    return res.status(400).json({ error: 'يرجى كتابة سؤال أو إرفاق ملف واحد على الأقل.' });
  }

  const history = Array.isArray(body.history)
    ? body.history
        .slice(-20)
        .filter(
          (h): h is { role: 'user' | 'assistant'; content: string } =>
            Boolean(h) &&
            typeof h === 'object' &&
            ((h as { role?: unknown }).role === 'user' || (h as { role?: unknown }).role === 'assistant') &&
            typeof (h as { content?: unknown }).content === 'string'
        )
        .map((h) => ({ role: h.role, content: h.content.slice(0, 6000) }))
    : [];

  let activePageContext: { docId?: string; docName: string; pageNumber: number; pageText: string } | null = null;
  if (body.activePageContext && typeof body.activePageContext === 'object') {
    const ctx = body.activePageContext as Record<string, unknown>;
    if (typeof ctx.pageText === 'string' && ctx.pageText.trim()) {
      activePageContext = {
        docId: typeof ctx.docId === 'string' ? ctx.docId.slice(0, 100) : undefined,
        docName: typeof ctx.docName === 'string' ? ctx.docName.slice(0, 140) : 'PDF',
        pageNumber: typeof ctx.pageNumber === 'number' && Number.isFinite(ctx.pageNumber) ? ctx.pageNumber : 1,
        pageText: ctx.pageText.slice(0, 16000),
      };
    }
  }

  const workspaceContext: StudentWorkspaceContext | null =
    body.workspaceContext && typeof body.workspaceContext === 'object'
      ? (body.workspaceContext as StudentWorkspaceContext)
      : null;

  const language = body.language === 'en' ? 'en' : 'ar';
  const userId = String(res.locals.userId);
  const hasImageBinary = attachments.some((a) => a.kind === 'image' && Boolean(a.dataBase64));
  const hasPdfBinary = attachments.some((a) => a.kind === 'pdf' && Boolean(a.dataBase64));
  const hasAudioBinary = attachments.some((a) => a.kind === 'audio' && Boolean(a.dataBase64));
  const quotaBucket: QuotaBucketKind =
    hasImageBinary || hasPdfBinary || hasAudioBinary ? 'media' : 'text';

  // Stateless BYOK proxy mode (ordered pool of user keys passed strictly via headers; never logged, stored, or charged against app quota)
  const extractedByok = extractByokConfigsFromHeaders(req);
  if (extractedByok && !extractedByok.ok) {
    return res.status(400).json({ error: extractedByok.error, status: 400 });
  }
  const byokConfigs = extractedByok && extractedByok.ok ? extractedByok.configs : [];
  const byokConfig = byokConfigs[0] ?? null;

  if (byokConfigs.length > 0 && (hasImageBinary || hasPdfBinary || hasAudioBinary)) {
    const anySupports = byokConfigs.some(
      (cfg) =>
        !getUnsupportedMediaWarning({
          provider: cfg.provider,
          model: cfg.model,
          hasImage: hasImageBinary,
          hasPdfBinary,
          hasAudio: hasAudioBinary,
          language,
        })
    );
    if (!anySupports) {
      const capWarning = getUnsupportedMediaWarning({
        provider: byokConfigs[0].provider,
        model: byokConfigs[0].model,
        hasImage: hasImageBinary,
        hasPdfBinary,
        hasAudio: hasAudioBinary,
        language,
      });
      if (capWarning) {
        return res.status(400).json({
          error: capWarning,
          code: 'unsupported_media_capability',
          status: 400,
        });
      }
    }
  }

  let quotaReservation: ReturnType<typeof reserveAiQuota> | null = null;
  const isPro = isServerProUser(userId);
  if (byokConfigs.length === 0) {
    quotaReservation = reserveAiQuota(userId, quotaBucket, { isPro });
    if (!quotaReservation.allowed) {
      const msg =
        language === 'en'
          ? quotaBucket === 'media'
            ? 'Your daily free media & actions quota has been reached. Upgrade to Pro or add your own API key (BYOK) to continue.'
            : 'Your daily free text quota has been reached. Upgrade to Pro or add your own API key (BYOK) to continue.'
          : quotaBucket === 'media'
            ? 'انتهت حصتك اليومية المجانية للوسائط والأوامر. يمكنك الترقية للباقة المدفوعة أو إضافة مفتاحك الخاص (BYOK) للمتابعة فوراً.'
            : 'انتهت حصتك اليومية المجانية للرسائل النصية. يمكنك الترقية للباقة المدفوعة أو إضافة مفتاحك الخاص (BYOK) للمتابعة فوراً.';
      return res.status(429).json({
        error: msg,
        code: 'ai_quota_exceeded',
        quotaExceeded: true,
        bucket: quotaBucket,
        quota: {
          ...quotaReservation.status,
          serverPool: getPoolSummary(),
        },
        status: 429,
      });
    }
  }

  const streamAbortController = new AbortController();
  let closed = false;
  res.on('close', () => {
    if (!res.writableEnded) {
      closed = true;
      streamAbortController.abort();
    }
  });

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();
  res.write(': connected\n\n');

  const heartbeat = setInterval(() => {
    if (!closed && !res.writableEnded) {
      res.write(': ping\n\n');
    }
  }, 2500);

  let currentBucket: QuotaBucketKind | null = quotaReservation?.bucket ?? null;
  let producedOutput = false;
  let refunded = false;
  const refundIfNeeded = () => {
    if (!refunded && quotaReservation && currentBucket && !producedOutput) {
      refunded = true;
      refundAiQuota(userId, currentBucket, quotaReservation.date);
    }
  };

  try {
    const iterator =
      byokConfigs.length > 0
        ? streamWithByokPool({
            configs: byokConfigs,
            prompt,
            history,
            attachments,
            activePageContext,
            workspaceContext,
            language,
            abortSignal: streamAbortController.signal,
          })
      : streamAppPoolChat({
          prompt,
          history,
          attachments,
          activePageContext,
          workspaceContext,
          language,
          abortSignal: streamAbortController.signal,
        });

    const writeEvent = (
      evt:
        | { type: 'meta'; model: string; switchedModel: boolean; switchReason?: string }
        | { type: 'delta'; text: string }
        | { type: 'reset' }
        | { type: 'tool_calls'; calls: unknown[] }
    ) => {
      if (evt.type === 'meta') {
        res.write(
          `data: ${JSON.stringify({
            meta: {
              model: evt.model,
              switchedModel: evt.switchedModel,
              ...(evt.switchReason ? { switchReason: evt.switchReason } : {}),
              ...(byokConfig ? { byokActive: true } : {}),
            },
          })}\n\n`
        );
      } else if (evt.type === 'reset') {
        producedOutput = false;
        res.write(`data: ${JSON.stringify({ reset: true })}\n\n`);
      } else if (evt.type === 'tool_calls') {
        if (Array.isArray(evt.calls) && evt.calls.length > 0) {
          producedOutput = true;
          if (quotaReservation && currentBucket === 'text') {
            const switched = switchAiQuotaBucket(
              userId,
              'text',
              'media',
              quotaReservation.date
            );
            if (switched) {
              currentBucket = 'media';
            }
          }
        }
        res.write(`data: ${JSON.stringify({ toolCalls: evt.calls })}\n\n`);
      } else {
        if (evt.text) producedOutput = true;
        res.write(`data: ${JSON.stringify({ delta: evt.text })}\n\n`);
      }
    };

    for await (const chunk of iterator) {
      if (closed) break;
      writeEvent(chunk);
    }

    if (!producedOutput) {
      refundIfNeeded();
    }

    if (!closed && !res.writableEnded) {
      const freshQuota = getAiQuotaStatus(userId, { isPro, byokActive: Boolean(byokConfig) });
      res.write(`data: ${JSON.stringify({ done: true, quota: freshQuota })}\n\n`);
      res.end();
    }
  } catch (err) {
    refundIfNeeded();
    if (closed) return;
    const poolSecrets = loadServerKeyPool().map((s) => s.apiKey);
    const extraSecrets = byokConfig ? [byokConfig.apiKey, ...poolSecrets] : poolSecrets;
    const rawErrModel =
      err && typeof err === 'object' && typeof (err as { modelUsed?: unknown }).modelUsed === 'string'
        ? (err as { modelUsed: string }).modelUsed
        : undefined;
    const actualModel = byokConfig
      ? rawErrModel || byokConfig.model || BYOK_PROVIDER_PRESETS[byokConfig.provider].defaultModel
      : rawErrModel || PRIMARY_GEMINI_MODEL;

    const mapped = byokConfig
      ? (() => {
          const status =
            err && typeof err === 'object' && typeof (err as { status?: unknown }).status === 'number'
              ? (err as { status: number }).status
              : mapGeminiErrorToArabic(err).status;
          const diag = diagnoseByokError({
            status,
            rawBody: err instanceof Error ? err.message : String(err ?? ''),
            apiKey: byokConfig.apiKey,
            testedModel: actualModel,
            language,
          });
          return {
            status: status || 502,
            message: diag.message,
          };
        })()
      : mapGeminiErrorToArabic(err);

    const safeError = redactSecrets(mapped.message, extraSecrets);
    const rawErrorFirstLine = redactSecrets(
      extractFirstErrorLine(err, extraSecrets),
      extraSecrets
    );
    const diagnostics = {
      keySource: byokConfig ? ('byok' as const) : ('project_secret' as const),
      model: actualModel,
      httpStatus: mapped.status,
      ...(rawErrorFirstLine ? { rawErrorFirstLine } : {}),
    };

    if (!res.headersSent) {
      return res.status(mapped.status).json({
        error: safeError,
        status: mapped.status,
        diagnostics,
      });
    }
    if (!res.writableEnded) {
      const freshQuota = getAiQuotaStatus(userId, { isPro, byokActive: Boolean(byokConfig) });
      res.write(
        `data: ${JSON.stringify({ error: safeError, status: mapped.status, diagnostics, quota: freshQuota })}\n\n`
      );
      res.end();
    }
  } finally {
    if (!producedOutput) {
      refundIfNeeded();
    }
    clearInterval(heartbeat);
  }
});

// Serve local pdf.js build, CMaps, standard fonts, and WASM decoders reliably for offline PDF rendering
const pdfjsRoot = path.resolve(process.cwd(), 'node_modules/pdfjs-dist');
if (fs.existsSync(pdfjsRoot)) {
  const pdfJsMain = path.join(pdfjsRoot, 'build', 'pdf.min.mjs');
  const pdfJsWorker = path.join(pdfjsRoot, 'build', 'pdf.worker.min.mjs');
  app.get('/pdfjs/pdf.min.js', (_req, res, next) => {
    if (!fs.existsSync(pdfJsMain)) return next();
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=604800');
    return res.sendFile(pdfJsMain);
  });
  app.get('/pdfjs/pdf.worker.min.js', (_req, res, next) => {
    if (!fs.existsSync(pdfJsWorker)) return next();
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=604800');
    return res.sendFile(pdfJsWorker);
  });
  app.use('/pdfjs/build', express.static(path.join(pdfjsRoot, 'build'), { maxAge: '7d' }));
  app.use('/pdfjs/cmaps', express.static(path.join(pdfjsRoot, 'cmaps'), { maxAge: '7d' }));
  app.use('/pdfjs/standard_fonts', express.static(path.join(pdfjsRoot, 'standard_fonts'), { maxAge: '7d' }));
  app.use('/pdfjs/wasm', express.static(path.join(pdfjsRoot, 'wasm'), { maxAge: '7d' }));
}

app.get('/sw.js', (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.setHeader('Service-Worker-Allowed', '/');
  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  const target =
    process.env.NODE_ENV === 'production'
      ? path.resolve(process.cwd(), 'dist/sw.js')
      : path.resolve(process.cwd(), 'public/sw.js');
  if (fs.existsSync(target)) {
    return res.sendFile(target);
  }
  return next();
});

app.get('/manifest.json', (_req, res, next) => {
  res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
  const target =
    process.env.NODE_ENV === 'production'
      ? path.resolve(process.cwd(), 'dist/manifest.json')
      : path.resolve(process.cwd(), 'public/manifest.json');
  if (fs.existsSync(target)) {
    return res.sendFile(target);
  }
  return next();
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, allowedHosts: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`smax full-stack server running on http://localhost:${PORT}`);
  });
}

startServer();
