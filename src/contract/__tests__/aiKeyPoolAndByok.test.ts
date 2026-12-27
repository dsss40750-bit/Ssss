import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  PROJECT_ID_ERROR_AR,
  buildByokHeaders,
  clearByokConfig,
  detectProviderFromApiKey,
  diagnoseByokError,
  extractFirstErrorLine,
  extractRecommendedGeminiModel,
  filterAndRankChatModels,
  getModelCapabilities,
  getUnsupportedMediaWarning,
  isImageOrNonChatModel,
  loadByokConfig,
  loadByokKeys,
  moveByokKey,
  normalizeByokBaseUrl,
  removeByokKey,
  sanitizeApiKey,
  saveByokConfig,
  stripGeminiModelsPrefix,
  toggleByokKeyEnabled,
  upsertByokKey,
} from '../../core/byokProviders.ts';
import {
  classifyUpstreamFailure,
  extractByokConfigFromHeaders,
  extractByokConfigsFromHeaders,
  getKeyCooldown,
  loadServerKeyPool,
  recordSlotCooldown,
  resetKeyPoolCooldownsForTests,
  selectEligibleSlots,
  streamAppPoolChat,
  streamWithByokPool,
  streamWithSingleConfig,
  testByokConnection,
  validateSafeByokBaseUrl,
  type ServerKeySlot,
} from '../../../server/aiKeyPool.ts';
import { buildSmartFlashcardsPrompt, streamAssistantChatAi } from '../../../server/geminiProvider.ts';
import { createFileAiQuotaStore } from '../../../server/aiQuotaStore.ts';
import { redactSecrets } from '../../../server/security.ts';
import { stripUnverifiedActionClaims } from '../../core/aiResponseSanitizer.ts';

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
  };
}

test('detectProviderFromApiKey detects strict prefixes only and leaves generic sk- to user choice', () => {
  assert.equal(detectProviderFromApiKey('AIzaSyFakeKeyForUnitTest123456'), 'gemini');
  assert.equal(detectProviderFromApiKey('gsk_fakeGroqKey1234567890'), 'groq');
  assert.equal(detectProviderFromApiKey('sk-or-v1-fakeOpenRouterKey123456'), 'openrouter');
  assert.equal(detectProviderFromApiKey('sk-ant-api03-fakeClaudeKey123456'), 'anthropic');
  assert.equal(detectProviderFromApiKey('sk-proj-fakeOpenAiKey123456'), null);
  assert.equal(detectProviderFromApiKey('custom-opaque-token-123'), null);
});

test('getModelCapabilities & getUnsupportedMediaWarning flag text-only models honestly in Arabic', () => {
  assert.equal(getModelCapabilities('gemini', 'gemini-2.5-flash').supportsImages, true);
  assert.equal(getModelCapabilities('gemini', 'gemini-2.5-flash').supportsPdf, true);
  assert.equal(getModelCapabilities('gemini', 'gemini-2.5-flash').supportsTools, true);

  assert.equal(getModelCapabilities('deepseek', 'deepseek-chat').supportsImages, false);
  const warning = getUnsupportedMediaWarning({
    provider: 'deepseek',
    model: 'deepseek-chat',
    hasImage: true,
    hasPdfBinary: false,
    hasAudio: false,
    language: 'ar',
  });
  assert.ok(warning && warning.includes('Google Gemini'));
});

test('BYOK local storage helpers save, build headers, and clear cleanly', () => {
  const st = createMemoryStorage();
  assert.equal(loadByokConfig(st), null);

  const ok = saveByokConfig(
    {
      provider: 'groq',
      apiKey: 'gsk_testLocalKey123456789',
      baseUrl: 'https://api.groq.com/openai/v1',
      model: 'llama-3.3-70b-versatile',
    },
    st
  );
  assert.equal(ok, true);

  const loaded = loadByokConfig(st);
  assert.ok(loaded);
  assert.equal(loaded?.provider, 'groq');
  const headers = buildByokHeaders(loaded);
  assert.equal(headers['X-Byok-Provider'], 'groq');
  assert.equal(headers['X-Byok-Model'], 'llama-3.3-70b-versatile');
  assert.ok(headers['X-Byok-Key']);

  clearByokConfig(st);
  assert.equal(loadByokConfig(st), null);
});

test('validateSafeByokBaseUrl enforces https and blocks SSRF loopback/private/metadata targets', () => {
  assert.equal(validateSafeByokBaseUrl('https://api.groq.com/openai/v1/').ok, true);
  const normalized = validateSafeByokBaseUrl('https://openrouter.ai/api/v1///');
  assert.equal(normalized.ok, true);
  if (normalized.ok) {
    assert.equal(normalized.baseUrl, 'https://openrouter.ai/api/v1');
  }

  for (const bad of [
    'http://api.openai.com/v1',
    'https://localhost:3000/v1',
    'https://127.0.0.1/v1',
    'https://169.254.169.254/latest/meta-data',
    'https://10.0.0.5/v1',
    'https://192.168.1.1/v1',
    'https://user:pass@api.openai.com/v1',
    'https://api.openai.com/v1?evil=1',
  ]) {
    assert.equal(validateSafeByokBaseUrl(bad).ok, false, `Expected blocked URL: ${bad}`);
  }
});

test('loadServerKeyPool orders keys correctly and selectEligibleSlots respects media & cooldowns', () => {
  resetKeyPoolCooldownsForTests();
  const slots = loadServerKeyPool({
    GEMINI_API_KEY: 'AIzaTestKey111111111111111111',
    GEMINI_API_KEY_2: 'AIzaTestKey222222222222222222',
    GROQ_API_KEY: 'gsk_TestGroqKey1111111111111',
    DEEPSEEK_API_KEY: 'sk-TestDeepSeek1111111111111',
  } as NodeJS.ProcessEnv);

  assert.equal(slots.length, 4);
  assert.equal(slots[0].envName, 'GEMINI_API_KEY');
  assert.equal(slots[1].envName, 'GEMINI_API_KEY_2');

  const mediaEligible = selectEligibleSlots(slots, {
    hasImages: true,
    hasPdfBinary: false,
    hasAudio: false,
    requiresTools: false,
  });
  assert.deepEqual(
    mediaEligible.map((s) => s.envName),
    ['GEMINI_API_KEY', 'GEMINI_API_KEY_2']
  );
});

test('streamAppPoolChat auto-fails over on 429, records cooldown, and skips cooled-down key next turn', async () => {
  resetKeyPoolCooldownsForTests();
  const slots: ServerKeySlot[] = [
    {
      slotId: 'gemini:GEMINI_API_KEY',
      envName: 'GEMINI_API_KEY',
      provider: 'gemini',
      apiKey: 'AIzaFake111111111111111111',
      baseUrl: 'https://generativelanguage.googleapis.com',
      model: 'gemini-helium',
    },
    {
      slotId: 'gemini:GEMINI_API_KEY_2',
      envName: 'GEMINI_API_KEY_2',
      provider: 'gemini',
      apiKey: 'AIzaFake222222222222222222',
      baseUrl: 'https://generativelanguage.googleapis.com',
      model: 'gemini-helium',
    },
  ];

  const attempted: string[] = [];
  const deltas: string[] = [];

  const iter1 = streamAppPoolChat({
    prompt: 'مرحبا',
    history: [],
    attachments: [],
    language: 'ar',
    slotsOverride: slots,
    streamRunnerOverride: async function* (slot) {
      attempted.push(slot.envName);
      if (slot.envName === 'GEMINI_API_KEY') {
        throw Object.assign(new Error('429 rate limit exceeded'), { status: 429 });
      }
      yield { type: 'meta', model: 'gemini-helium', switchedModel: false };
      yield { type: 'delta', text: 'تم التبديل بنجاح' };
    },
  });

  for await (const evt of iter1) {
    if (evt.type === 'delta') deltas.push(evt.text);
  }

  assert.deepEqual(attempted, ['GEMINI_API_KEY', 'GEMINI_API_KEY_2']);
  assert.deepEqual(deltas, ['تم التبديل بنجاح']);
  assert.equal(getKeyCooldown('gemini:GEMINI_API_KEY')?.reason, 'minute_limit');

  // Next call skips GEMINI_API_KEY while in cooldown
  attempted.length = 0;
  const iter2 = streamAppPoolChat({
    prompt: 'سؤال ثان',
    history: [],
    attachments: [],
    language: 'ar',
    slotsOverride: slots,
    streamRunnerOverride: async function* (slot) {
      attempted.push(slot.envName);
      yield { type: 'delta', text: 'من المفتاح الثاني مباشرة' };
    },
  });
  for await (const _evt of iter2) {
    // drain
  }
  assert.deepEqual(attempted, ['GEMINI_API_KEY_2']);

  const daily = classifyUpstreamFailure(
    Object.assign(new Error('The Gemini API free tier is not available for this project'), {
      status: 403,
    })
  );
  assert.equal(daily.isDailyLimit, true);
  resetKeyPoolCooldownsForTests();
});

test('createFileAiQuotaStore tracks text and media separately, resets daily, and refunds failed turns', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'smax-quota-test-'));
  try {
    const store = createFileAiQuotaStore(tmpDir, { textLimit: 2, mediaLimit: 1 });
    const day1 = Date.parse('2026-12-23T10:00:00.000Z');
    const day2 = Date.parse('2026-12-24T10:00:00.000Z');

    const r1 = store.reserveQuota('device:testuser123456', 'text', { nowMs: day1 });
    assert.equal(r1.allowed, true);
    assert.equal(r1.status.text.remaining, 1);
    assert.equal(r1.status.media.remaining, 1);

    // Refund on provider error restores the turn immediately
    store.refundQuota('device:testuser123456', 'text', r1.date);
    assert.equal(store.getQuotaStatus('device:testuser123456', { nowMs: day1 }).text.remaining, 2);

    assert.equal(store.reserveQuota('device:testuser123456', 'text', { nowMs: day1 }).allowed, true);
    assert.equal(store.reserveQuota('device:testuser123456', 'text', { nowMs: day1 }).allowed, true);
    assert.equal(store.reserveQuota('device:testuser123456', 'text', { nowMs: day1 }).allowed, false);

    // Media bucket stays independent
    assert.equal(store.reserveQuota('device:testuser123456', 'media', { nowMs: day1 }).allowed, true);
    assert.equal(store.reserveQuota('device:testuser123456', 'media', { nowMs: day1 }).allowed, false);

    // Next UTC day resets both buckets cleanly
    const nextDay = store.getQuotaStatus('device:testuser123456', { nowMs: day2 });
    assert.equal(nextDay.text.remaining, 2);
    assert.equal(nextDay.media.remaining, 1);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('redactSecrets scrubs all BYOK & multi-provider API key formats', () => {
  const raw =
    'err AIzaSyABCDEF1234567890abcdef gsk_1234567890abcdef1234 sk-or-1234567890abcdef1234 sk-ant-1234567890abcdef1234 sk-1234567890abcdef1234';
  const cleaned = redactSecrets(raw);
  assert.equal(cleaned.includes('AIzaSy'), false);
  assert.equal(cleaned.includes('gsk_'), false);
  assert.equal(cleaned.includes('sk-or-'), false);
  assert.equal(cleaned.includes('sk-ant-'), false);
  assert.equal(cleaned.includes('sk-1234'), false);
});

test('stripUnverifiedActionClaims removes fake save claims in Arabic and English', () => {
  const ar = stripUnverifiedActionClaims(
    'تم تطبيق الخطة بنجاح\nتمت إضافة المهام في التطبيق\nابدأ بمراجعة الفصل الأول.',
    'ar'
  );
  assert.equal(ar.strippedClaim, true);
  assert.equal(ar.sanitizedText, 'ابدأ بمراجعة الفصل الأول.');

  const en = stripUnverifiedActionClaims(
    'I have successfully added the tasks in the app.\nReview chapter 1 first.',
    'en'
  );
  assert.equal(en.strippedClaim, true);
  assert.equal(en.sanitizedText, 'Review chapter 1 first.');
});

test('createFileAiQuotaStore switchQuotaBucket atomically moves 1 slot from text to media', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'smax-quota-switch-'));
  try {
    const store = createFileAiQuotaStore(tmpDir, { textLimit: 5, mediaLimit: 1 });
    const nowMs = Date.parse('2026-12-23T12:00:00.000Z');
    const r = store.reserveQuota('device:switchtest', 'text', { nowMs });
    assert.equal(r.allowed, true);
    assert.equal(r.status.text.used, 1);
    assert.equal(r.status.media.used, 0);

    const moved = store.switchQuotaBucket('device:switchtest', 'text', 'media', r.date);
    assert.equal(moved, true);
    const after = store.getQuotaStatus('device:switchtest', { nowMs });
    assert.equal(after.text.used, 0);
    assert.equal(after.media.used, 1);

    // Fails cleanly when media limit (1) is already reached
    const r2 = store.reserveQuota('device:switchtest', 'text', { nowMs });
    assert.equal(r2.allowed, true);
    const moved2 = store.switchQuotaBucket('device:switchtest', 'text', 'media', r2.date);
    assert.equal(moved2, false);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('sanitizeApiKey trims whitespace/newlines and rejects Google Cloud project IDs immediately', () => {
  const ok = sanitizeApiKey('  AIzaSyTest123\n\t456 \u200B ', 'ar');
  assert.deepEqual(ok, { ok: true, key: 'AIzaSyTest123456' });

  const proj = sanitizeApiKey('gen-lang-client-0123456789', 'ar');
  assert.equal(proj.ok, false);
  if (!proj.ok) {
    assert.equal(proj.errorKind, 'project_id');
    assert.equal(proj.message, PROJECT_ID_ERROR_AR);
  }
});

test('stripGeminiModelsPrefix and normalizeByokBaseUrl remove duplicate segments and terminal suffixes', () => {
  assert.equal(stripGeminiModelsPrefix('models/gemini-2.5-flash'), 'gemini-2.5-flash');
  assert.equal(stripGeminiModelsPrefix('models/models/gemini-2.0-flash'), 'gemini-2.0-flash');

  assert.equal(
    normalizeByokBaseUrl('gemini', 'https://generativelanguage.googleapis.com/v1beta/models/'),
    'https://generativelanguage.googleapis.com'
  );
  assert.equal(
    normalizeByokBaseUrl('gemini', 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions'),
    'https://generativelanguage.googleapis.com/v1beta/openai'
  );
  assert.equal(
    normalizeByokBaseUrl('openai', 'https://api.openai.com/v1/v1/chat/completions///'),
    'https://api.openai.com/v1'
  );
  assert.equal(
    normalizeByokBaseUrl('groq', 'https://api.groq.com/openai/models'),
    'https://api.groq.com/openai/v1'
  );
  assert.equal(
    normalizeByokBaseUrl('openrouter', 'https://openrouter.ai/v1/'),
    'https://openrouter.ai/api/v1'
  );
});

test('filterAndRankChatModels removes non-chat models and ranks Gemini flash & OpenRouter :free first', () => {
  const geminiModels = filterAndRankChatModels('gemini', [
    { name: 'models/text-embedding-004', supportedGenerationMethods: ['embedContent'] },
    { name: 'models/imagen-3.0-generate-002', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/veo-2.0-generate-001', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/aqa', supportedGenerationMethods: ['generateAnswer'] },
    { name: 'models/gemini-2.5-pro', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] },
  ]);
  assert.deepEqual(geminiModels, ['gemini-2.5-flash', 'gemini-2.5-pro']);

  const orModels = filterAndRankChatModels('openrouter', [
    { id: 'openai/whisper-large-v3' },
    { id: 'openai/gpt-4o-mini' },
    { id: 'meta-llama/llama-3.3-70b-instruct:free' },
  ]);
  assert.deepEqual(orModels, [
    'meta-llama/llama-3.3-70b-instruct:free',
    'openai/gpt-4o-mini',
  ]);
});

test('diagnoseByokError distinguishes internal proxy 404, provider 404, auth/geo 403, 429, CORS, and redacts keys', () => {
  const proxy = diagnoseByokError({ isInternalProxy: true, status: 404, language: 'ar' });
  assert.equal(proxy.errorKind, 'proxy_missing');
  assert.ok(proxy.message.includes('404 داخلي'));

  const prov404 = diagnoseByokError({
    status: 404,
    rawBody: '{"error":{"message":"Model not found for key AIzaSySECRETKEY1234567890"}}',
    apiKey: 'AIzaSySECRETKEY1234567890',
    testedModel: 'bad-model',
    testedUrl: 'https://example.com/v1beta/models/bad-model:generateContent',
    language: 'ar',
  });
  assert.equal(prov404.errorKind, 'provider_404');
  assert.ok(prov404.message.includes('bad-model'));
  assert.equal(prov404.details?.includes('AIzaSySECRETKEY'), false);

  const geo = diagnoseByokError({
    status: 403,
    rawBody: '{"error":{"message":"User location is not supported for the API use."}}',
    language: 'ar',
  });
  assert.equal(geo.errorKind, 'auth');
  assert.ok(geo.message.includes('جغرافية'));

  const quota = diagnoseByokError({ status: 429, language: 'ar' });
  assert.equal(quota.errorKind, 'quota');

  const cors = diagnoseByokError({ isNetworkCors: true, language: 'ar' });
  assert.equal(cors.errorKind, 'network_cors');
});

test('testByokConnection discovers live Gemini models and falls back to candidate #2 when #1 returns 404', async () => {
  const originalFetch = globalThis.fetch;
  const calledUrls: string[] = [];

  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    calledUrls.push(url);
    if (url.endsWith('/v1beta/models')) {
      return new Response(
        JSON.stringify({
          models: [
            { name: 'models/embedding-001', supportedGenerationMethods: ['embedContent'] },
            { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/gemini-2.0-flash', supportedGenerationMethods: ['generateContent'] },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (url.includes('gemini-2.5-flash:generateContent')) {
      return new Response(JSON.stringify({ error: { message: 'Model not found' } }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (url.includes('gemini-2.0-flash:generateContent')) {
      return new Response(
        JSON.stringify({ candidates: [{ content: { parts: [{ text: 'hi' }] } }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response('Unexpected', { status: 500 });
  }) as typeof fetch;

  try {
    const res = await testByokConnection(
      {
        provider: 'gemini',
        apiKey: 'AIzaSyMockGeminiKey1234567890',
        baseUrl: 'https://generativelanguage.googleapis.com',
        model: '',
      },
      'ar'
    );
    assert.equal(res.ok, true);
    if (res.ok) {
      assert.equal(res.model, 'gemini-2.0-flash');
      assert.equal(res.connectionMode, 'proxy');
      assert.deepEqual(res.availableModels, ['gemini-2.0-flash', 'gemini-2.5-flash']);
    }
    assert.ok(calledUrls.some((u) => u.endsWith('/v1beta/models')));
    assert.ok(calledUrls.some((u) => u.includes('gemini-2.5-flash:generateContent')));
    assert.ok(calledUrls.some((u) => u.includes('gemini-2.0-flash:generateContent')));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('image generation models like gemini-2.5-flash-image are strictly blocked from chat discovery and legacy storage', () => {
  assert.equal(isImageOrNonChatModel('gemini-2.5-flash-image'), true);
  assert.equal(isImageOrNonChatModel('gemini-2.0-flash-exp-image-generation'), true);
  assert.equal(isImageOrNonChatModel('gemini-2.5-pro-image-preview'), true);
  assert.equal(isImageOrNonChatModel('gemini-2.5-flash'), false);
  assert.equal(isImageOrNonChatModel('gemini-2.5-pro'), false);

  const ranked = filterAndRankChatModels('gemini', [
    { name: 'models/gemini-2.5-flash-image', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-2.0-flash', supportedGenerationMethods: ['generateContent'] },
  ]);
  assert.deepEqual(ranked, ['gemini-2.5-flash', 'gemini-2.0-flash']);

  const st = createMemoryStorage();
  st.setItem(
    'smax_byok_config_v1',
    JSON.stringify({
      provider: 'gemini',
      apiKey: 'AIzaSyFakeKeyLegacy123456',
      baseUrl: 'https://generativelanguage.googleapis.com',
      model: 'gemini-2.5-flash-image',
      availableModels: ['gemini-2.5-flash-image', 'gemini-2.5-flash'],
      updatedAt: '2026-12-23T00:00:00.000Z',
    })
  );
  const loaded = loadByokConfig(st);
  assert.equal(loaded?.model, 'gemini-2.5-flash');
});

test('extractFirstErrorLine unwraps Google JSON error messages, keeps only line 1, and redacts secrets', () => {
  const err = new Error(
    'ApiError: {"error":{"code":429,"message":"You exceeded your current quota for key AIzaSySECRET9876543210.\\nSee docs for details."}}'
  );
  const line = extractFirstErrorLine(err, ['AIzaSySECRET9876543210']);
  assert.equal(line.includes('AIzaSySECRET'), false);
  assert.equal(line.includes('See docs'), false);
  assert.ok(line.startsWith('You exceeded your current quota'));
});

test('Gemini ranking prefers gemini-3.8-flash over retired 2.5 models and follows Google replacement hint', async () => {
  const ranked = filterAndRankChatModels('gemini', [
    { name: 'models/gemini-2.5-pro', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-3.8-flash', supportedGenerationMethods: ['generateContent'] },
  ]);
  assert.deepEqual(ranked, ['gemini-3.8-flash', 'gemini-2.5-flash', 'gemini-2.5-pro']);

  const screenshotErr =
    'This model models/gemini-2.5-pro is no longer available to new users. Please update your code to use models/gemini-3.8-flash for the latest features and improvements.';
  assert.equal(extractRecommendedGeminiModel(screenshotErr), 'gemini-3.8-flash');

  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (url.endsWith('/v1beta/models')) {
      return new Response(
        JSON.stringify({
          models: [{ name: 'models/gemini-2.5-pro', supportedGenerationMethods: ['generateContent'] }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (url.includes('gemini-2.5-pro:generateContent')) {
      return new Response(JSON.stringify({ error: { message: screenshotErr } }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (url.includes('gemini-3.8-flash:generateContent')) {
      return new Response(
        JSON.stringify({ candidates: [{ content: { parts: [{ text: 'hi' }] } }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response('Unexpected', { status: 500 });
  }) as typeof fetch;

  try {
    const res = await testByokConnection(
      {
        provider: 'gemini',
        apiKey: 'AIzaSyMockGeminiKey1234567890',
        baseUrl: 'https://generativelanguage.googleapis.com',
        model: 'gemini-2.5-pro',
      },
      'ar'
    );
    assert.equal(res.ok, true);
    if (res.ok) assert.equal(res.model, 'gemini-3.8-flash');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('testByokConnection probes candidates in parallel and skips 503 to pick healthy #2 model', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (url.endsWith('/v1beta/models')) {
      return new Response(
        JSON.stringify({
          models: [
            { name: 'models/gemini-3.8-flash', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (url.includes('gemini-3.8-flash:generateContent')) {
      return new Response(JSON.stringify({ error: { message: 'high demand' } }), { status: 503 });
    }
    if (url.includes('gemini-2.5-flash:generateContent')) {
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'ok' }] } }] }), {
        status: 200,
      });
    }
    return new Response('Unexpected', { status: 500 });
  }) as typeof fetch;

  try {
    const res = await testByokConnection(
      {
        provider: 'gemini',
        apiKey: 'AIzaSyMockGeminiKey1234567890',
        baseUrl: 'https://generativelanguage.googleapis.com',
        model: '',
      },
      'ar'
    );
    assert.equal(res.ok, true);
    if (res.ok) {
      assert.equal(res.model, 'gemini-2.5-flash');
      assert.equal(Boolean(res.savedDespiteOverload), false);
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('testByokConnection saves valid key gracefully when GET /models is 200 and all probes hit 503/timeout', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (url.endsWith('/v1beta/models')) {
      return new Response(
        JSON.stringify({
          models: [
            { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/gemini-3.8-flash', supportedGenerationMethods: ['generateContent'] },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (url.includes('gemini-3.8-flash:generateContent')) {
      return new Response(JSON.stringify({ error: { message: 'high demand' } }), { status: 503 });
    }
    throw Object.assign(new Error('The operation was aborted.'), { name: 'AbortError' });
  }) as typeof fetch;

  try {
    const res = await testByokConnection(
      {
        provider: 'gemini',
        apiKey: 'AIzaSyMockGeminiKey1234567890',
        baseUrl: 'https://generativelanguage.googleapis.com',
        model: '',
      },
      'ar'
    );
    assert.equal(res.ok, true);
    if (res.ok) {
      assert.equal(res.savedDespiteOverload, true);
      assert.equal(res.model, 'gemini-3.8-flash');
      assert.deepEqual(res.availableModels, ['gemini-3.8-flash', 'gemini-2.5-flash']);
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('testByokConnection fails immediately when GET /models returns 401', async () => {
  const originalFetch = globalThis.fetch;
  let probeCalls = 0;
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (url.endsWith('/v1beta/models')) {
      return new Response(JSON.stringify({ error: { message: 'API key not valid.' } }), { status: 401 });
    }
    probeCalls += 1;
    return new Response('should not happen', { status: 500 });
  }) as typeof fetch;

  try {
    const res = await testByokConnection(
      {
        provider: 'gemini',
        apiKey: 'AIzaSyBadKey1234567890',
        baseUrl: 'https://generativelanguage.googleapis.com',
        model: '',
      },
      'ar'
    );
    assert.equal(res.ok, false);
    if (!res.ok) assert.equal(res.errorKind, 'auth');
    assert.equal(probeCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('extractByokConfigFromHeaders parses X-Byok-Available-Models, filters image models, and caps at 8', () => {
  const headers: Record<string, string> = {
    'x-byok-key': 'AIzaSyValidTestKey1234567890',
    'x-byok-provider': 'gemini',
    'x-byok-model': 'models/gemini-3.8-flash',
    'x-byok-available-models': [
      'models/gemini-3.8-flash',
      'gemini-2.5-flash-image',
      'models/gemini-2.5-flash',
      'gemini-2.5-pro',
      'gemini-2.0-flash',
      'gemini-2.0-flash-lite',
      'gemini-1.5-flash',
      'gemini-1.5-pro',
      'gemini-3.0-flash',
      'gemini-3.1-flash',
      'gemini-3.2-flash',
    ].join(','),
  };
  const extracted = extractByokConfigFromHeaders({
    header: (name: string) => headers[name.toLowerCase()],
  });
  assert.ok(extracted && extracted.ok);
  if (extracted && extracted.ok) {
    assert.equal(extracted.config.model, 'gemini-3.8-flash');
    assert.ok(extracted.config.availableModels);
    assert.equal(extracted.config.availableModels!.length, 8);
    assert.equal(extracted.config.availableModels!.includes('gemini-2.5-flash-image'), false);
    assert.equal(extracted.config.availableModels![0], 'gemini-3.8-flash');
  }
});

test('streamWithSingleConfig fails over across same-key availableModels on 503 and aborts immediately on 401', async () => {
  const tried: string[] = [];
  const metas: Array<{ model: string; switchedModel: boolean; switchReason?: string }> = [];
  const deltas: string[] = [];

  for await (const evt of streamWithSingleConfig({
    config: {
      provider: 'gemini',
      apiKey: 'AIzaSyUserKey1234567890',
      baseUrl: 'https://generativelanguage.googleapis.com',
      model: 'gemini-3.8-flash',
      availableModels: ['gemini-3.8-flash', 'gemini-2.5-flash', 'gemini-2.5-pro'],
    },
    prompt: 'اهلا',
    history: [],
    attachments: [],
    language: 'ar',
    modelStreamRunnerOverride: async function* (model) {
      tried.push(model);
      if (model === 'gemini-3.8-flash') {
        throw Object.assign(new Error('503 high demand'), { status: 503 });
      }
      yield { type: 'meta', model, switchedModel: false };
      yield { type: 'delta', text: 'تم الرد من النموذج البديل' };
    },
  })) {
    if (evt.type === 'meta') metas.push(evt);
    if (evt.type === 'delta') deltas.push(evt.text);
  }

  assert.deepEqual(tried, ['gemini-3.8-flash', 'gemini-2.5-flash']);
  assert.deepEqual(deltas, ['تم الرد من النموذج البديل']);
  assert.equal(metas[0]?.switchedModel, true);
  assert.equal(metas[0]?.switchReason, 'model_failover');

  // 401 must never retry other models
  tried.length = 0;
  await assert.rejects(async () => {
    for await (const _evt of streamWithSingleConfig({
      config: {
        provider: 'gemini',
        apiKey: 'AIzaSyBadUserKey1234567890',
        baseUrl: 'https://generativelanguage.googleapis.com',
        model: 'gemini-3.8-flash',
        availableModels: ['gemini-3.8-flash', 'gemini-2.5-flash'],
      },
      prompt: 'اهلا',
      history: [],
      attachments: [],
      language: 'ar',
      modelStreamRunnerOverride: async function* (model) {
        tried.push(model);
        throw Object.assign(new Error('401 unauthorized'), { status: 401 });
      },
    })) {
      // drain
    }
  });
  assert.deepEqual(tried, ['gemini-3.8-flash']);
});

test('extractFirstErrorLine unwraps pretty-printed and truncated JSON errors and never returns bare braces', () => {
  const pretty = new Error(
    `ApiError: {\n  "error": {\n    "code": 400,\n    "message": "API key not valid. Please pass a valid API key.",\n    "status": "INVALID_ARGUMENT"\n  }\n}`
  );
  assert.equal(extractFirstErrorLine(pretty), 'API key not valid. Please pass a valid API key.');

  const truncated = new Error(
    `ApiError: {\n  "error": {\n    "code": 503,\n    "message": "This model is currently experiencing high demand."`
  );
  assert.equal(
    extractFirstErrorLine(truncated),
    'This model is currently experiencing high demand.'
  );

  const doubleNested = new Error(
    JSON.stringify({
      error: {
        message: JSON.stringify(
          {
            error: {
              code: 400,
              message: 'API key not valid. Please pass a valid API key.',
              status: 'INVALID_ARGUMENT',
            },
          },
          null,
          2
        ),
        code: 400,
        status: 'INVALID_ARGUMENT',
      },
    })
  );
  assert.equal(
    extractFirstErrorLine(doubleNested),
    'API key not valid. Please pass a valid API key.'
  );

  const bareBraces = new Error('{\n  }\nReal fallback reason');
  assert.equal(extractFirstErrorLine(bareBraces), 'Real fallback reason');
});

test('streamWithSingleConfig fails over on 429 model quota, caps attempts at 3, and stops on 400 invalid key', async () => {
  const tried: string[] = [];
  const deltas: string[] = [];

  for await (const evt of streamWithSingleConfig({
    config: {
      provider: 'gemini',
      apiKey: 'AIzaSyUserKey1234567890',
      baseUrl: 'https://generativelanguage.googleapis.com',
      model: 'gemini-2.5-pro',
      availableModels: ['gemini-2.5-pro', 'gemini-3.8-flash', 'gemini-2.5-flash', 'gemini-2.0-flash'],
    },
    prompt: 'اهلا',
    history: [],
    attachments: [],
    language: 'ar',
    modelStreamRunnerOverride: async function* (model) {
      tried.push(model);
      if (model === 'gemini-2.5-pro') {
        throw Object.assign(new Error('429 quota exceeded for this model'), { status: 429 });
      }
      if (model === 'gemini-3.8-flash') {
        throw Object.assign(new Error('503 overloaded'), { status: 503 });
      }
      yield { type: 'meta', model, switchedModel: false };
      yield { type: 'delta', text: 'تم الرد بسرعة' };
    },
  })) {
    if (evt.type === 'delta') deltas.push(evt.text);
  }

  assert.deepEqual(tried, ['gemini-2.5-pro', 'gemini-3.8-flash', 'gemini-2.5-flash']);
  assert.deepEqual(deltas, ['تم الرد بسرعة']);

  // All 4 models failing with 503 must stop after exactly 3 attempts
  tried.length = 0;
  await assert.rejects(async () => {
    for await (const _evt of streamWithSingleConfig({
      config: {
        provider: 'gemini',
        apiKey: 'AIzaSyUserKey1234567890',
        baseUrl: 'https://generativelanguage.googleapis.com',
        model: 'm1',
        availableModels: ['m1', 'm2', 'm3', 'm4', 'm5'],
      },
      prompt: 'اهلا',
      history: [],
      attachments: [],
      language: 'ar',
      modelStreamRunnerOverride: async function* (model) {
        tried.push(model);
        throw Object.assign(new Error('503 busy'), { status: 503 });
      },
    })) {
      // drain
    }
  });
  assert.deepEqual(tried, ['m1', 'm2', 'm3']);

  // 400 "API key not valid" must abort immediately without retrying other models
  tried.length = 0;
  await assert.rejects(async () => {
    for await (const _evt of streamWithSingleConfig({
      config: {
        provider: 'gemini',
        apiKey: 'AIzaSyBadUserKey1234567890',
        baseUrl: 'https://generativelanguage.googleapis.com',
        model: 'gemini-3.8-flash',
        availableModels: ['gemini-3.8-flash', 'gemini-2.5-flash'],
      },
      prompt: 'اهلا',
      history: [],
      attachments: [],
      language: 'ar',
      modelStreamRunnerOverride: async function* (model) {
        tried.push(model);
        throw Object.assign(new Error('API key not valid. Please pass a valid API key.'), {
          status: 400,
        });
      },
    })) {
      // drain
    }
  });
  assert.deepEqual(tried, ['gemini-3.8-flash']);
});

test('cross-generation Gemini failover avoids stuck 3.x family and handles sparse availableModels and 504 diagnosis', async () => {
  const tried: string[] = [];
  for await (const _evt of streamWithSingleConfig({
    config: {
      provider: 'gemini',
      apiKey: 'AIzaSyUserKey1234567890',
      baseUrl: 'https://generativelanguage.googleapis.com',
      model: 'gemini-3.6-flash',
      availableModels: ['gemini-3.6-flash', 'gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-2.5-flash'],
    },
    prompt: 'طبق كل التفاصيل بالتطبيق',
    history: [],
    attachments: [],
    language: 'ar',
    modelStreamRunnerOverride: async function* (model) {
      tried.push(model);
      if (model === 'gemini-3.6-flash') {
        throw Object.assign(new Error('GENERATE_STREAM_TIMEOUT_gemini-3.6-flash'), { status: 504 });
      }
      yield { type: 'meta', model, switchedModel: false };
      yield { type: 'delta', text: 'تم التنفيذ' };
    },
  })) {
    // drain
  }
  assert.deepEqual(tried, ['gemini-3.6-flash', 'gemini-2.5-flash']);

  // Legacy saved config with empty availableModels still fails over to suggested models
  tried.length = 0;
  for await (const _evt of streamWithSingleConfig({
    config: {
      provider: 'gemini',
      apiKey: 'AIzaSyUserKey1234567890',
      baseUrl: 'https://generativelanguage.googleapis.com',
      model: 'gemini-3.6-flash',
    },
    prompt: 'طبق كل التفاصيل بالتطبيق',
    history: [],
    attachments: [],
    language: 'ar',
    modelStreamRunnerOverride: async function* (model) {
      tried.push(model);
      if (model === 'gemini-3.6-flash') {
        throw Object.assign(new Error('GENERATE_STREAM_TIMEOUT_gemini-3.6-flash'), { status: 504 });
      }
      yield { type: 'delta', text: 'ok' };
    },
  })) {
    // drain
  }
  assert.deepEqual(tried, ['gemini-3.6-flash', 'gemini-2.5-flash']);

  const diag = diagnoseByokError({
    status: 504,
    rawBody: 'GENERATE_STREAM_TIMEOUT_gemini-3.6-flash',
    testedModel: 'gemini-3.6-flash',
    language: 'ar',
  });
  assert.ok(diag.message.includes('gemini-3.6-flash'));
  assert.ok(diag.message.includes('gemini-2.5-flash'));
});

test('BYOK generateContentStream supports multi-round tool calls with tools enabled and preserves thoughtSignature', async () => {
  const followUpConfigs: Array<Record<string, unknown>> = [];
  const followUpContents: Array<Array<Record<string, unknown>>> = [];
  let round = 0;

  const mockClient = {
    models: {
      async generateContentStream() {
        return (async function* () {
          yield {
            functionCalls: [
              { name: 'manage_study_plan', args: { op: 'switch', title: 'مستوى ثاني ميكانيك' } },
            ],
            candidates: [
              {
                content: {
                  parts: [
                    {
                      functionCall: {
                        name: 'manage_study_plan',
                        args: { op: 'switch', title: 'مستوى ثاني ميكانيك' },
                      },
                      thoughtSignature: 'sig-round-1',
                    },
                  ],
                },
                finishReason: 'STOP',
              },
            ],
          };
        })();
      },
      async generateContent(req: {
        contents: Array<Record<string, unknown>>;
        config: Record<string, unknown>;
      }) {
        followUpConfigs.push(req.config);
        followUpContents.push(req.contents);
        round += 1;
        if (round === 1) {
          return {
            functionCalls: [
              { name: 'manage_subjects', args: { operations: [{ op: 'add', name: 'ديناميكا حرارية' }] } },
            ],
          };
        }
        if (round === 2) {
          return {
            functionCalls: [
              {
                name: 'manage_lectures',
                args: {
                  operations: [{ op: 'add', subjectName: 'ديناميكا حرارية', dayOfWeek: 0, startTime: '08:00', endTime: '10:00' }],
                },
              },
            ],
          };
        }
        if (round === 3) {
          return {
            functionCalls: [
              {
                name: 'manage_calendar_events',
                args: { operations: [{ op: 'add', type: 'occasion', title: 'إجازة عيد الفطر', startDate: '2026-03-20' }] },
              },
            ],
          };
        }
        return { text: 'تم إرسال جميع أوامر الخطة والمواد والمحاضرات والإجازات.' };
      },
    },
  };

  const emittedToolNames: string[] = [];
  let emittedText = '';
  for await (const evt of streamAssistantChatAi({
    prompt: 'طبق كل التفاصيل بالتطبيق',
    history: [
      { role: 'user', content: 'حلل الخطة' },
      { role: 'assistant', content: 'المواد: ديناميكا حرارية، الإجازة: عيد الفطر 2026-03-20' },
    ],
    attachments: [],
    language: 'ar',
    modelOverride: 'gemini-3.5-flash-lite',
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    clientOverride: mockClient as any,
  })) {
    if (evt.type === 'tool_calls') {
      for (const c of evt.calls) emittedToolNames.push(c.name);
    } else if (evt.type === 'delta') {
      emittedText += evt.text;
    }
  }

  assert.deepEqual(emittedToolNames, [
    'manage_study_plan',
    'manage_subjects',
    'manage_lectures',
    'manage_calendar_events',
  ]);
  assert.ok(emittedText.includes('تم إرسال جميع أوامر الخطة'));
  assert.equal(followUpConfigs.length, 4);
  for (const cfg of followUpConfigs) {
    assert.ok(Array.isArray(cfg.tools) && cfg.tools.length > 0, 'tools must be passed on every follow-up round');
  }
  const round1Json = JSON.stringify(followUpContents[0]);
  assert.ok(round1Json.includes('sig-round-1'), 'thoughtSignature must be preserved');
  assert.ok(round1Json.includes('manage_subjects'), 'reminder must encourage emitting remaining tools');
});

test('per-minute free_tier_requests is not treated as daily limit and single-key daily cooldown is capped to 5m', () => {
  resetKeyPoolCooldownsForTests();
  const perMinErr = Object.assign(
    new Error(
      '429 Quota exceeded for metric: generativelanguage.googleapis.com/generate_content_free_tier_requests per minute'
    ),
    { status: 429 }
  );
  const perMinInfo = classifyUpstreamFailure(perMinErr);
  assert.equal(perMinInfo.isDailyLimit, false);
  assert.equal(perMinInfo.isMinuteLimit, true);

  const nowMs = Date.parse('2026-12-24T13:00:00.000Z');
  const dailyErr = Object.assign(
    new Error('The Gemini API free tier is not available for this project'),
    { status: 403 }
  );
  recordSlotCooldown('gemini:SINGLE', dailyErr, nowMs, { hasFallbackSlots: false });
  const singleEntry = getKeyCooldown('gemini:SINGLE', nowMs);
  assert.equal(singleEntry?.reason, 'daily_limit');
  assert.equal(singleEntry?.untilMs, nowMs + 5 * 60_000);

  recordSlotCooldown('gemini:MULTI', dailyErr, nowMs, { hasFallbackSlots: true });
  const multiEntry = getKeyCooldown('gemini:MULTI', nowMs);
  assert.equal(multiEntry?.reason, 'daily_limit');
  assert.ok((multiEntry?.untilMs ?? 0) > nowMs + 60 * 60_000);
  resetKeyPoolCooldownsForTests();
});

test('multi-key BYOK storage, X-Byok-Keys header parsing, and silent automatic failover work end-to-end', async () => {
  resetKeyPoolCooldownsForTests();
  const st = createMemoryStorage();

  // Add 2 keys (Gemini #1 + Groq #2)
  const r1 = upsertByokKey(
    {
      provider: 'gemini',
      apiKey: 'AIzaSyFakeKeyOne11111111111111111',
      baseUrl: 'https://generativelanguage.googleapis.com',
      model: 'gemini-2.5-flash',
      label: 'مفتاح 1',
    },
    st
  );
  assert.equal(r1.ok, true);
  assert.equal(r1.items.length, 1);

  const r2 = upsertByokKey(
    {
      provider: 'groq',
      apiKey: 'gsk_FakeKeyTwo22222222222222222222',
      baseUrl: 'https://api.groq.com/openai/v1',
      model: 'llama-3.3-70b-versatile',
      label: 'احتياطي 2',
    },
    st
  );
  assert.equal(r2.ok, true);
  assert.equal(r2.items.length, 2);

  // Move key #2 up -> becomes primary
  const reordered = moveByokKey(r2.saved!.id, 'up', st);
  assert.equal(reordered[0].provider, 'groq');
  assert.equal(loadByokConfig(st)?.provider, 'groq');

  // Toggle key #1 off -> header contains only enabled key #2
  toggleByokKeyEnabled(r1.saved!.id, false, st);
  assert.equal(loadByokKeys(st).filter((k) => k.enabled).length, 1);
  toggleByokKeyEnabled(r1.saved!.id, true, st);

  const enabled = loadByokKeys(st).filter((k) => k.enabled);
  const headers = buildByokHeaders(enabled[0], enabled);
  assert.ok(headers['X-Byok-Keys'], 'X-Byok-Keys header must be included when >1 keys are enabled');

  const extracted = extractByokConfigsFromHeaders({
    header: (name) => headers[name] ?? headers[name.toLowerCase()],
  });
  assert.equal(extracted?.ok, true);
  assert.equal(extracted && extracted.ok ? extracted.configs.length : 0, 2);

  // Silent failover test: key #1 hits 429 -> key #2 replies with switchedModel=false
  const tried: string[] = [];
  const metas: Array<{ switchedModel: boolean; switchReason?: string }> = [];
  let text = '';
  for await (const evt of streamWithByokPool({
    configs: extracted && extracted.ok ? extracted.configs : [],
    prompt: 'مرحبا',
    history: [],
    attachments: [],
    language: 'ar',
    runnerOverride: async function* (cfg) {
      tried.push(cfg.provider);
      if (cfg.provider === 'groq') {
        throw Object.assign(new Error('429 rate limit exceeded'), { status: 429 });
      }
      yield { type: 'meta', model: cfg.model, switchedModel: true, switchReason: 'key_failover' };
      yield { type: 'delta', text: 'تم الرد تلقائياً من المفتاح الثاني' };
    },
  })) {
    if (evt.type === 'meta') metas.push({ switchedModel: evt.switchedModel, switchReason: evt.switchReason });
    if (evt.type === 'delta') text += evt.text;
  }

  assert.deepEqual(tried, ['groq', 'gemini']);
  assert.equal(text, 'تم الرد تلقائياً من المفتاح الثاني');
  assert.equal(metas[0]?.switchedModel, false);
  assert.equal(metas[0]?.switchReason, undefined);

  // Next call skips cooled-down key #1 directly!
  tried.length = 0;
  for await (const _evt of streamWithByokPool({
    configs: extracted && extracted.ok ? extracted.configs : [],
    prompt: 'سؤال آخر',
    history: [],
    attachments: [],
    language: 'ar',
    runnerOverride: async function* (cfg) {
      tried.push(cfg.provider);
      yield { type: 'delta', text: 'مباشرة' };
    },
  })) {
    // drain
  }
  assert.deepEqual(tried, ['gemini']);

  // Deleting one key leaves the other intact
  const afterRemove = removeByokKey(r2.saved!.id, st);
  assert.equal(afterRemove.length, 1);
  assert.equal(afterRemove[0].provider, 'gemini');
  resetKeyPoolCooldownsForTests();
});

test('buildSmartFlashcardsPrompt handles scanned/image-only PDFs with empty text gracefully', () => {
  const built = buildSmartFlashcardsPrompt({
    sourceText: '',
    pages: [],
    hasImages: true,
    topic: 'الدوائر الإلكترونية',
    instructions: 'أسئلة اختبار نصفي',
    count: 6,
    cardStyle: 'mixed',
    language: 'ar',
  });
  assert.ok(built.userPrompt.includes('ممسوحة ضوئياً') || built.userPrompt.includes('صور'));
  assert.ok(built.userPrompt.includes('الدوائر الإلكترونية'));
});




