import type {
  AiResponse,
  ApiError,
  CloudConfigResponse,
  ConsentRecord,
  ConsentType,
  LanguagePack,
} from '../contract/types.ts';
import { generateUuidV7 } from '../contract/uuid.ts';
import { getCloudAuthHeaders } from './cloudAuth.ts';
import { resolveApiUrl } from './apiConfig.ts';

export type CloudResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: string; message: string; status?: number; offline?: boolean };

async function requestJson<T>(
  path: string,
  options: RequestInit & { idempotencyKey?: string } = {}
): Promise<CloudResult<T>> {
  const headers = new Headers(options.headers);
  headers.set('Content-Type', 'application/json');
  headers.set('X-Request-Id', generateUuidV7());
  for (const [k, v] of Object.entries(getCloudAuthHeaders())) {
    if (v) headers.set(k, v);
  }
  if (options.idempotencyKey) {
    headers.set('Idempotency-Key', options.idempotencyKey);
  }

  try {
    const res = await fetch(resolveApiUrl(`/v1${path}`), { ...options, headers });
    const body = await res.json().catch(() => null);
    if (!res.ok) {
      const apiErr = body as ApiError | null;
      return {
        ok: false,
        code: apiErr?.error?.code ?? 'provider_unavailable',
        message: apiErr?.error?.message ?? `خطأ من الخادم (${res.status})`,
      };
    }
    return { ok: true, data: body as T };
  } catch {
    return {
      ok: false,
      code: 'offline',
      offline: true,
      message: 'تعذر الوصول إلى خادم smax Cloud. الميزات المحلية تعمل بالكامل دون اتصال.',
    };
  }
}

export const cloudClient = {
  getConfig() {
    return requestJson<CloudConfigResponse>('/config');
  },
  getConsents() {
    return requestJson<{ items: ConsentRecord[] }>('/consents');
  },
  setConsent(type: ConsentType, granted: boolean, subjectId?: string) {
    return requestJson<{ consent: ConsentRecord }>('/consents', {
      method: 'POST',
      body: JSON.stringify({ type, granted, subjectId }),
    });
  },
  indexDocument(documentId: string, pages: Array<{ page: number; text: string }>) {
    return requestJson<{ documentId: string; chunkCount: number }>(`/documents/${documentId}/index`, {
      method: 'POST',
      idempotencyKey: generateUuidV7(),
      body: JSON.stringify({ pages }),
    });
  },
  deleteDocumentIndex(documentId: string) {
    return requestJson<{ deleted: boolean }>(`/documents/${documentId}`, { method: 'DELETE' });
  },
  askAi(documentId: string, question: string, language: 'ar' | 'en') {
    return requestJson<AiResponse>('/ai/ask', {
      method: 'POST',
      idempotencyKey: generateUuidV7(),
      body: JSON.stringify({ documentId, question, language }),
    });
  },
  summarizeDocument(documentId: string, language: 'ar' | 'en') {
    return requestJson<AiResponse>('/ai/summarize', {
      method: 'POST',
      idempotencyKey: generateUuidV7(),
      body: JSON.stringify({ documentId, language }),
    });
  },
  generateFlashcards(documentId: string, count: number, language: 'ar' | 'en') {
    return requestJson<{
      cards: Array<{ front: string; back: string; page: number; chunkId: string }>;
    }>('/ai/flashcards', {
      method: 'POST',
      idempotencyKey: generateUuidV7(),
      body: JSON.stringify({ documentId, count, language }),
    });
  },
  deleteConversation(documentId: string) {
    return requestJson<{ deleted: boolean }>(`/ai/conversations/${documentId}`, {
      method: 'DELETE',
    });
  },
  translateText(text: string, to: 'ar' | 'en') {
    return requestJson<{ translatedText: string; provider: string }>('/translations', {
      method: 'POST',
      body: JSON.stringify({ text, to }),
    });
  },
  deleteMyCloudData() {
    return requestJson<{ deleted: boolean; hadData?: boolean }>('/me/data', {
      method: 'DELETE',
    });
  },
  getLanguagePacks() {
    return requestJson<{ items: LanguagePack[] }>('/language-packs');
  },
  pushSync(
    app: 'shell' | 'reader',
    changes: Array<{
      entityType: string;
      entityId: string;
      rev: number;
      updatedAt: string;
      deletedAt?: string | null;
      payload: Record<string, unknown>;
    }>
  ) {
    return requestJson<{ accepted: number; rejected: unknown[]; syncSeq: number }>('/sync/changes', {
      method: 'POST',
      idempotencyKey: generateUuidV7(),
      body: JSON.stringify({ app, changes }),
    });
  },
};
