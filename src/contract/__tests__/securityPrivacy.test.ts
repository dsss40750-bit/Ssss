import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { createCloudStoreInstance } from '../../../server/cloudStore.ts';
import {
  createRateLimiter,
  isAllowedOrigin,
  isValidDeviceId,
  jsonBodyErrorHandler,
  redactSecrets,
  requireCloudAuth,
  resolveRequestIdentity,
  sameOriginCorsMiddleware,
  securityHeadersMiddleware,
  signSessionToken,
  verifySessionToken,
} from '../../../server/security.ts';
import {
  CLOUD_UPLOAD_CONSENT_KEY,
  hasCloudUploadConsent,
  setCloudUploadConsent,
} from '../../core/cloudAuth.ts';

function makeTempDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'smax-sec-test-'));
}

async function withServer(
  setup: (app: express.Express) => void,
  fn: (baseUrl: string) => Promise<void>
) {
  const app = express();
  app.use(express.json({ limit: '12mb' }));
  setup(app);
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  try {
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

test('Security: requireCloudAuth rejects missing or malformed identity with 401 and Arabic message', async () => {
  await withServer(
    (app) => {
      app.use('/api/ai', requireCloudAuth);
      app.get('/api/ai/status', (_req, res) => res.json({ ok: true }));
      app.use('/v1', requireCloudAuth);
      app.get('/v1/consents', (_req, res) => res.json({ items: [] }));
    },
    async (baseUrl) => {
      // Missing identity on /api/ai/*
      const r1 = await fetch(`${baseUrl}/api/ai/status`);
      assert.equal(r1.status, 401);
      const b1 = (await r1.json()) as { error?: { code?: string; message?: string } };
      assert.equal(b1.error?.code, 'unauthenticated');
      assert.match(b1.error?.message || '', /[\u0600-\u06FF]/);

      // Missing identity on /v1/*
      const r2 = await fetch(`${baseUrl}/v1/consents`);
      assert.equal(r2.status, 401);

      // Short / malformed device ID
      const r3 = await fetch(`${baseUrl}/api/ai/status`, {
        headers: { 'X-Device-Id': '../short' },
      });
      assert.equal(r3.status, 401);

      // Unverified fake JWT bearer token must be rejected
      const r4 = await fetch(`${baseUrl}/v1/consents`, {
        headers: { Authorization: 'Bearer fake.jwt.token' },
      });
      assert.equal(r4.status, 401);

      // Valid UUID device ID succeeds
      const r5 = await fetch(`${baseUrl}/api/ai/status`, {
        headers: { 'X-Device-Id': '01950000-0000-7000-8000-000000000001' },
      });
      assert.equal(r5.status, 200);
    }
  );
});

test('Security: device ID validator and signed session tokens work strictly', () => {
  assert.equal(isValidDeviceId('01950000-0000-7000-8000-000000000001'), true);
  assert.equal(isValidDeviceId('dev_abcdef0123456789'), true);
  assert.equal(isValidDeviceId('abc'), false);
  assert.equal(isValidDeviceId('../../etc/passwd'), false);

  const token = signSessionToken('user:alice_123', 60);
  assert.equal(verifySessionToken(token), 'user:alice_123');
  assert.equal(verifySessionToken(`${token}x`), null);

  const expired = signSessionToken('user:alice_123', -10);
  assert.equal(verifySessionToken(expired), null);

  const id = resolveRequestIdentity({
    header: (name: string) => (name.toLowerCase() === 'authorization' ? `Bearer ${token}` : undefined),
  });
  assert.equal(id?.userId, 'user:alice_123');
  assert.equal(id?.authMethod, 'bearer_token');
});

test('Isolation: User A cannot read, search, or delete User B documents, conversations, or consents', () => {
  const tmpDir = makeTempDir();
  try {
    const cs = createCloudStoreInstance(tmpDir);
    const userA = 'device:aaaaaaaaaaaaaaaaaaaaaaaa';
    const userB = 'device:bbbbbbbbbbbbbbbbbbbbbbbb';

    // User A grants consents and indexes a document + saves a conversation
    cs.upsertConsent(userA, 'ai_document', true, 'doc-shared-id');
    cs.upsertConsent(userA, 'ai_chat_history', true);
    cs.indexDocumentPages(userA, 'doc-shared-id', [
      { page: 1, text: 'سر خاص بالمستخدم الأول في مادة الفيزياء' },
    ]);
    cs.appendConversationMessage(userA, 'doc-shared-id', {
      id: 'msg-1',
      role: 'user',
      content: 'محادثة خاصة بالمستخدم الأول',
      createdAt: new Date().toISOString(),
    });
    cs.incrementDailyUsage(userA, 50);

    // User B checks consents, chunks, search, conversation, usage -> sees NOTHING from A
    assert.equal(cs.hasConsent(userB, 'ai_document', 'doc-shared-id'), false);
    assert.equal(cs.hasConsent(userB, 'ai_chat_history'), false);
    assert.equal(cs.getDocumentChunks(userB, 'doc-shared-id').length, 0);
    assert.equal(cs.searchDocumentChunks(userB, 'doc-shared-id', 'سر خاص').length, 0);
    assert.equal(cs.getConversation(userB, 'doc-shared-id').length, 0);
    assert.equal(cs.getDailyUsage(userB, 50).used, 0);

    // User B attempts to delete User A's document and conversation -> returns false, A's data intact
    assert.equal(cs.deleteDocumentIndex(userB, 'doc-shared-id'), false);
    assert.equal(cs.deleteConversation(userB, 'doc-shared-id'), false);
    assert.equal(cs.getDocumentChunks(userA, 'doc-shared-id').length, 1);
    assert.equal(cs.getConversation(userA, 'doc-shared-id').length, 1);
    assert.equal(cs.getDailyUsage(userA, 50).used, 1);

    // User B revoking consent does NOT affect User A
    cs.upsertConsent(userB, 'ai_document', false, 'doc-shared-id');
    cs.upsertConsent(userB, 'ai_chat_history', false);
    assert.equal(cs.hasConsent(userA, 'ai_document', 'doc-shared-id'), true);
    assert.equal(cs.getDocumentChunks(userA, 'doc-shared-id').length, 1);
    assert.equal(cs.getConversation(userA, 'doc-shared-id').length, 1);

    // User B deleting all their cloud data does NOT touch User A
    assert.equal(cs.deleteUserCloudData(userB).deleted, true);
    assert.equal(cs.getDocumentChunks(userA, 'doc-shared-id').length, 1);
    assert.equal(cs.getConversation(userA, 'doc-shared-id').length, 1);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Security: rate limiter returns 429 with Arabic wait message per user and per IP', async () => {
  await withServer(
    (app) => {
      app.use('/api/ai', requireCloudAuth);
      app.use(
        '/api/ai',
        createRateLimiter({
          userPerMin: 2,
          userPerHour: 10,
          userPerDay: 20,
          ipPerMin: 3,
          ipPerHour: 10,
          ipPerDay: 20,
        })
      );
      app.get('/api/ai/status', (_req, res) => res.json({ ok: true }));
    },
    async (baseUrl) => {
      const userAHeaders = { 'X-Device-Id': '01950000-0000-7000-8000-0000000000aa' };
      const userBHeaders = { 'X-Device-Id': '01950000-0000-7000-8000-0000000000bb' };

      assert.equal((await fetch(`${baseUrl}/api/ai/status`, { headers: userAHeaders })).status, 200);
      assert.equal((await fetch(`${baseUrl}/api/ai/status`, { headers: userAHeaders })).status, 200);

      // 3rd request for User A hits per-user limit
      const blockedUser = await fetch(`${baseUrl}/api/ai/status`, { headers: userAHeaders });
      assert.equal(blockedUser.status, 429);
      const retryAfter = Number(blockedUser.headers.get('retry-after'));
      assert.ok(retryAfter >= 1);
      const body = (await blockedUser.json()) as { error?: { code?: string; message?: string } };
      assert.equal(body.error?.code, 'rate_limited');
      assert.match(body.error?.message || '', /يرجى الانتظار/);

      // User B gets 1 allowed request (3rd total for IP)
      assert.equal((await fetch(`${baseUrl}/api/ai/status`, { headers: userBHeaders })).status, 200);
      // User B's 2nd request hits per-IP limit (4th total for IP)
      const blockedIp = await fetch(`${baseUrl}/api/ai/status`, { headers: userBHeaders });
      assert.equal(blockedIp.status, 429);
    }
  );
});

test('Security: oversized JSON payload (> 12mb) is rejected with 413 and Arabic error', async () => {
  await withServer(
    (app) => {
      app.use(jsonBodyErrorHandler);
      app.post('/api/ai/echo', (_req, res) => res.json({ ok: true }));
    },
    async (baseUrl) => {
      // Build a > 12MB JSON body
      const huge = 'a'.repeat(12 * 1024 * 1024 + 512);
      const res = await fetch(`${baseUrl}/api/ai/echo`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: huge }),
      });
      assert.equal(res.status, 413);
      const body = (await res.json()) as { error?: { code?: string; message?: string } };
      assert.equal(body.error?.code, 'payload_too_large');
      assert.match(body.error?.message || '', /[\u0600-\u06FF]/);
    }
  );
});

test('Security: redactSecrets strips API keys, partial fragments, and bearer tokens', () => {
  const fakeKey = 'AIzaSyFakeSecretValueForTesting123456789';
  const input = `Error using ${fakeKey}, prefix=${fakeKey.slice(0, 10)}, auth=Bearer eyJhbGciOiJIUzI1NiJ9.abc`;
  const clean = redactSecrets(input, [fakeKey]);
  assert.ok(!clean.includes(fakeKey));
  assert.ok(!clean.includes(fakeKey.slice(0, 10)));
  assert.ok(!clean.includes('eyJhbGciOiJIUzI1NiJ9'));
  assert.ok(clean.includes('[REDACTED]'));
});

test('Security: security headers and same-origin CORS reject disallowed external origins', async () => {
  assert.equal(isAllowedOrigin('https://app.example.com', 'app.example.com'), true);
  assert.equal(isAllowedOrigin('https://localhost', 'api.example.com'), true);
  assert.equal(isAllowedOrigin('capacitor://localhost', 'api.example.com'), true);
  assert.equal(isAllowedOrigin('https://mobile.smax.app', 'api.example.com', undefined, undefined, 'https://mobile.smax.app'), true);
  assert.equal(isAllowedOrigin('https://evil.example.net', 'app.example.com'), false);

  await withServer(
    (app) => {
      app.disable('x-powered-by');
      app.use(securityHeadersMiddleware);
      app.use('/api', sameOriginCorsMiddleware);
      app.get('/api/ping', (_req, res) => res.json({ ok: true }));
    },
    async (baseUrl) => {
      const okRes = await fetch(`${baseUrl}/api/ping`);
      assert.equal(okRes.status, 200);
      assert.equal(okRes.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(okRes.headers.get('x-powered-by'), null);
      assert.equal(okRes.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
      assert.equal(okRes.headers.get('access-control-allow-origin'), null);

      const evilRes = await fetch(`${baseUrl}/api/ping`, {
        headers: { Origin: 'https://evil.example.net' },
      });
      assert.equal(evilRes.status, 403);
    }
  );
});

test('Privacy: PdfReader never silently falls back to translate.googleapis.com', () => {
  const readerPath = path.resolve(process.cwd(), 'src/components/PdfReader.tsx');
  const source = fs.readFileSync(readerPath, 'utf-8');

  const runStart = source.indexOf('const runTranslation = async');
  const explicitStart = source.indexOf('const runExplicitExternalTranslation = async');
  assert.ok(runStart > 0 && explicitStart > runStart, 'Expected runTranslation and runExplicitExternalTranslation');

  const runTranslationBody = source.slice(runStart, explicitStart);
  assert.equal(
    runTranslationBody.includes('translate.googleapis.com'),
    false,
    'runTranslation must never automatically call translate.googleapis.com'
  );
  assert.ok(
    source.includes('إعادة المحاولة'),
    'Translation error panel must include a retry button'
  );
  assert.ok(
    source.includes('externalTranslateConfirmOpen'),
    'External translation must require explicit user confirmation dialog'
  );
});

test('Consent & Deletion: /v1/documents/:id/index requires consent and DELETE /v1/me/data wipes only caller data', async () => {
  const tmpDir = makeTempDir();
  try {
    const cs = createCloudStoreInstance(tmpDir);
    await withServer(
      (app) => {
        const v1 = express.Router();
        v1.use(requireCloudAuth);
        v1.post('/consents', (req, res) => {
          const userId = String(res.locals.userId);
          const { type, subjectId, granted } = req.body as {
            type: 'ai_document' | 'ai_chat_history';
            subjectId?: string;
            granted: boolean;
          };
          const updated = cs.upsertConsent(userId, type, granted, subjectId);
          res.json({ consent: updated });
        });
        v1.post('/documents/:id/index', (req, res) => {
          const userId = String(res.locals.userId);
          const docId = String(req.params.id || '').trim();
          if (!cs.hasConsent(userId, 'ai_document', docId)) {
            return res.status(403).json({
              error: {
                code: 'ai_consent_required',
                message: 'يجب منح موافقة المساعد الذكي لهذا المستند أولًا قبل فهرسة محتواه.',
              },
            });
          }
          const { pages } = req.body as { pages?: Array<{ page: number; text: string }> };
          if (!Array.isArray(pages)) {
            return res.status(400).json({ error: { code: 'validation_failed', message: 'invalid' } });
          }
          const chunks = cs.indexDocumentPages(userId, docId, pages);
          res.json({ documentId: docId, chunkCount: chunks.length });
        });
        v1.delete('/me/data', (_req, res) => {
          const userId = String(res.locals.userId);
          const result = cs.deleteUserCloudData(userId);
          res.json({ deleted: true, hadData: result.deleted });
        });
        v1.get('/consents', (_req, res) => {
          res.json({ items: cs.getConsents(String(res.locals.userId)) });
        });
        app.use('/v1', v1);
      },
      async (baseUrl) => {
        const userA = {
          'Content-Type': 'application/json',
          'X-Device-Id': '01950000-0000-7000-8000-0000000000c1',
        };
        const userB = {
          'Content-Type': 'application/json',
          'X-Device-Id': '01950000-0000-7000-8000-0000000000c2',
        };

        // Without consent -> 403 ai_consent_required
        const deniedRes = await fetch(`${baseUrl}/v1/documents/doc-42/index`, {
          method: 'POST',
          headers: userA,
          body: JSON.stringify({ pages: [{ page: 1, text: 'محتوى الصفحة' }] }),
        });
        assert.equal(deniedRes.status, 403);
        const deniedBody = (await deniedRes.json()) as { error?: { code?: string; message?: string } };
        assert.equal(deniedBody.error?.code, 'ai_consent_required');

        // User A grants consent -> 200
        assert.equal(
          (
            await fetch(`${baseUrl}/v1/consents`, {
              method: 'POST',
              headers: userA,
              body: JSON.stringify({ type: 'ai_document', subjectId: 'doc-42', granted: true }),
            })
          ).status,
          200
        );
        const allowedRes = await fetch(`${baseUrl}/v1/documents/doc-42/index`, {
          method: 'POST',
          headers: userA,
          body: JSON.stringify({ pages: [{ page: 1, text: 'محتوى الصفحة الأولى' }] }),
        });
        assert.equal(allowedRes.status, 200);

        // User B still lacks consent -> 403
        const userBDenied = await fetch(`${baseUrl}/v1/documents/doc-42/index`, {
          method: 'POST',
          headers: userB,
          body: JSON.stringify({ pages: [{ page: 1, text: 'محتوى' }] }),
        });
        assert.equal(userBDenied.status, 403);

        // User B grants consent & indexes same docId
        await fetch(`${baseUrl}/v1/consents`, {
          method: 'POST',
          headers: userB,
          body: JSON.stringify({ type: 'ai_document', subjectId: 'doc-42', granted: true }),
        });
        assert.equal(
          (
            await fetch(`${baseUrl}/v1/documents/doc-42/index`, {
              method: 'POST',
              headers: userB,
              body: JSON.stringify({ pages: [{ page: 1, text: 'بيانات المستخدم الثاني' }] }),
            })
          ).status,
          200
        );

        // User A deletes their own cloud data -> User B's consent & data remain intact
        const delRes = await fetch(`${baseUrl}/v1/me/data`, {
          method: 'DELETE',
          headers: userA,
        });
        assert.equal(delRes.status, 200);
        const delBody = (await delRes.json()) as { deleted?: boolean; hadData?: boolean };
        assert.equal(delBody.deleted, true);
        assert.equal(delBody.hadData, true);

        const aConsents = (await (
          await fetch(`${baseUrl}/v1/consents`, { headers: userA })
        ).json()) as { items: Array<{ type: string; subjectId?: string; granted: boolean }> };
        const bConsents = (await (
          await fetch(`${baseUrl}/v1/consents`, { headers: userB })
        ).json()) as { items: Array<{ type: string; subjectId?: string; granted: boolean }> };
        assert.equal(aConsents.items.some((c) => c.granted), false);
        assert.equal(aConsents.items.some((c) => c.subjectId === 'doc-42'), false);
        assert.equal(
          bConsents.items.some((c) => c.type === 'ai_document' && c.subjectId === 'doc-42' && c.granted),
          true
        );
      }
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Privacy: client upload consent helper stores and revokes cleanly', () => {
  const map = new Map<string, string>();
  const mockStorage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> = {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };

  assert.equal(hasCloudUploadConsent(mockStorage), false);
  setCloudUploadConsent(true, mockStorage);
  assert.equal(map.get(CLOUD_UPLOAD_CONSENT_KEY), 'granted');
  assert.equal(hasCloudUploadConsent(mockStorage), true);

  setCloudUploadConsent(false, mockStorage);
  assert.equal(hasCloudUploadConsent(mockStorage), false);
});

test('Privacy: server files never log API keys and Settings exposes revoke & cloud delete controls', () => {
  const serverSource = fs.readFileSync(path.resolve(process.cwd(), 'server.ts'), 'utf-8');
  const consoleLines = serverSource
    .split('\n')
    .filter((line) => /console\.(log|warn|error|info|debug)/.test(line));
  for (const line of consoleLines) {
    assert.equal(/API_KEY|apiKey|GEMINI_API_KEY|SECRET/i.test(line), false, `Unsafe log line: ${line}`);
  }

  const settingsSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/screens/SettingsScreen.tsx'),
    'utf-8'
  );
  assert.ok(settingsSource.includes('سحب الموافقة'), 'Settings must provide revoke consent button');
  assert.ok(
    settingsSource.includes('حذف بياناتي السحابية'),
    'Settings must provide delete cloud data button'
  );
  assert.ok(
    settingsSource.includes('deleteMyCloudData'),
    'Settings delete action must call cloudClient.deleteMyCloudData'
  );
});
