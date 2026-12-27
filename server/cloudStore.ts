import fs from 'node:fs';
import path from 'node:path';
import { normalizeArabic } from '../src/contract/arabic.ts';
import type { AiChatMessage, ConsentRecord, ConsentType, LanguagePack } from '../src/contract/types.ts';
import { generateUuidV7, nowIsoUtc } from '../src/contract/uuid.ts';

export interface DocumentChunk {
  chunkId: string;
  documentId: string;
  page: number;
  text: string;
  normalizedText: string;
}

export interface SyncRecord {
  entityType: string;
  entityId: string;
  owner: 'shell' | 'reader';
  rev: number;
  updatedAt: string;
  deletedAt?: string | null;
  payload: Record<string, unknown>;
  seq: number;
}

export interface UserCloudBucket {
  consents: ConsentRecord[];
  chunksByDoc: Record<string, DocumentChunk[]>;
  conversationsByDoc: Record<string, AiChatMessage[]>;
  syncSeq: number;
  syncRecords: SyncRecord[];
  dailyUsage: Record<string, number>;
}

interface CloudStoreData {
  version: 2;
  users: Record<string, UserCloudBucket>;
}

export const LANGUAGE_PACKS: LanguagePack[] = [
  {
    id: 'pack-en-ar-v1',
    from: 'en',
    to: 'ar',
    name: 'المعجم الدراسي الإنجليزي ↔ العربي (مختصر محلي)',
    version: '1.2.0',
    sizeBytes: 4_820_000,
    sha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    coverage: 'مصطلحات علمية وأكاديمية أساسية (قاموس محلي — ليس ترجمة كاملة)',
  },
  {
    id: 'pack-fr-ar-v1',
    from: 'fr',
    to: 'ar',
    name: 'المعجم الدراسي الفرنسي ↔ العربي (مختصر محلي)',
    version: '1.0.4',
    sizeBytes: 3_650_000,
    sha256: '8f434346648f6b96df89dda901c5176b10a6d83961dd3c1ac88b59b2dc327aa4',
    coverage: 'مصطلحات جامعية وقانونية (قاموس محلي — ليس ترجمة كاملة)',
  },
];

function defaultConsents(): ConsentRecord[] {
  const ts = nowIsoUtc();
  return [
    { type: 'ai_chat_history', granted: false, updatedAt: ts },
    { type: 'audio_transcription', granted: false, updatedAt: ts },
    { type: 'community', granted: false, updatedAt: ts },
    { type: 'analytics', granted: false, updatedAt: ts },
  ];
}

function createEmptyBucket(): UserCloudBucket {
  return {
    consents: defaultConsents(),
    chunksByDoc: {},
    conversationsByDoc: {},
    syncSeq: 0,
    syncRecords: [],
    dailyUsage: {},
  };
}

function assertValidUserId(userId: string): string {
  const clean = (userId || '').trim();
  if (!clean || clean.length < 6 || clean.length > 160) {
    throw new Error('INVALID_USER_ID');
  }
  return clean;
}

export function createCloudStoreInstance(dataDir: string) {
  const resolvedDir = path.resolve(dataDir);
  const storePath = path.join(resolvedDir, 'store.json');

  function loadStore(): CloudStoreData {
    try {
      if (!fs.existsSync(resolvedDir)) {
        fs.mkdirSync(resolvedDir, { recursive: true });
      }
      if (fs.existsSync(storePath)) {
        const raw = fs.readFileSync(storePath, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<CloudStoreData>;
        // Strictly ignore any legacy unscoped root fields so they can never leak across users.
        if (parsed && parsed.version === 2 && parsed.users && typeof parsed.users === 'object') {
          return {
            version: 2,
            users: parsed.users,
          };
        }
      }
    } catch {
      // fallback to clean isolated store
    }
    return { version: 2, users: {} };
  }

  let store: CloudStoreData = loadStore();

  function saveStore(): void {
    try {
      if (!fs.existsSync(resolvedDir)) {
        fs.mkdirSync(resolvedDir, { recursive: true });
      }
      const tmp = `${storePath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(store, null, 2), 'utf-8');
      fs.renameSync(tmp, storePath);
    } catch {
      // ignore disk errors in read-only environments
    }
  }

  function getOrCreateBucket(userId: string): UserCloudBucket {
    const uid = assertValidUserId(userId);
    if (!Object.prototype.hasOwnProperty.call(store.users, uid)) {
      store.users[uid] = createEmptyBucket();
    }
    return store.users[uid];
  }

  function getBucketIfExists(userId: string): UserCloudBucket | null {
    const uid = assertValidUserId(userId);
    return Object.prototype.hasOwnProperty.call(store.users, uid) ? store.users[uid] : null;
  }

  function getConsents(userId: string): ConsentRecord[] {
    const bucket = getBucketIfExists(userId);
    return bucket ? bucket.consents : defaultConsents();
  }

  function hasConsent(userId: string, type: ConsentType, subjectId?: string): boolean {
    const bucket = getBucketIfExists(userId);
    if (!bucket) return false;
    const match = bucket.consents.find(
      (c) => c.type === type && (subjectId ? c.subjectId === subjectId : !c.subjectId)
    );
    return Boolean(match?.granted);
  }

  function upsertConsent(
    userId: string,
    type: ConsentType,
    granted: boolean,
    subjectId?: string
  ): ConsentRecord {
    const bucket = getOrCreateBucket(userId);
    const updatedAt = nowIsoUtc();
    const idx = bucket.consents.findIndex(
      (c) => c.type === type && (subjectId ? c.subjectId === subjectId : !c.subjectId)
    );
    const record: ConsentRecord = { type, ...(subjectId ? { subjectId } : {}), granted, updatedAt };
    if (idx >= 0) {
      bucket.consents[idx] = record;
    } else {
      bucket.consents.push(record);
    }

    // Revoking ai_document deletes ONLY this user's cloud index immediately
    if (type === 'ai_document' && !granted) {
      if (subjectId) {
        delete bucket.chunksByDoc[subjectId];
        delete bucket.conversationsByDoc[subjectId];
      } else {
        bucket.chunksByDoc = {};
      }
    }
    if (type === 'ai_chat_history' && !granted) {
      bucket.conversationsByDoc = {};
    }

    saveStore();
    return record;
  }

  function indexDocumentPages(
    userId: string,
    documentId: string,
    pages: Array<{ page: number; text: string }>
  ): DocumentChunk[] {
    const bucket = getOrCreateBucket(userId);
    const chunks: DocumentChunk[] = [];
    const TARGET_WORDS = 240;
    const OVERLAP_WORDS = 36;

    for (const p of pages) {
      const cleanText = (p.text || '').replace(/\s+/g, ' ').trim();
      if (!cleanText) continue;
      const words = cleanText.split(' ');
      if (words.length <= TARGET_WORDS) {
        chunks.push({
          chunkId: generateUuidV7(),
          documentId,
          page: Math.max(1, p.page),
          text: cleanText,
          normalizedText: normalizeArabic(cleanText),
        });
      } else {
        let start = 0;
        while (start < words.length) {
          const end = Math.min(words.length, start + TARGET_WORDS);
          const slice = words.slice(start, end).join(' ');
          chunks.push({
            chunkId: generateUuidV7(),
            documentId,
            page: Math.max(1, p.page),
            text: slice,
            normalizedText: normalizeArabic(slice),
          });
          if (end >= words.length) break;
          start = Math.max(start + 1, end - OVERLAP_WORDS);
        }
      }
    }

    bucket.chunksByDoc[documentId] = chunks;
    saveStore();
    return chunks;
  }

  function deleteDocumentIndex(userId: string, documentId: string): boolean {
    const bucket = getBucketIfExists(userId);
    if (!bucket) return false;
    const existed =
      Object.prototype.hasOwnProperty.call(bucket.chunksByDoc, documentId) ||
      Object.prototype.hasOwnProperty.call(bucket.conversationsByDoc, documentId);
    delete bucket.chunksByDoc[documentId];
    delete bucket.conversationsByDoc[documentId];
    if (existed) saveStore();
    return existed;
  }

  function getDocumentChunks(userId: string, documentId: string): DocumentChunk[] {
    const bucket = getBucketIfExists(userId);
    if (!bucket) return [];
    return Object.prototype.hasOwnProperty.call(bucket.chunksByDoc, documentId)
      ? bucket.chunksByDoc[documentId]
      : [];
  }

  function searchDocumentChunks(
    userId: string,
    documentId: string,
    query: string,
    limit = 6
  ): DocumentChunk[] {
    const chunks = getDocumentChunks(userId, documentId);
    if (!chunks.length) return [];

    const normQuery = normalizeArabic(query);
    if (!normQuery) return chunks.slice(0, limit);

    const queryTerms = normQuery.split(' ').filter((w) => w.length >= 2);

    const scored = chunks.map((chunk) => {
      let score = 0;
      if (chunk.normalizedText.includes(normQuery)) {
        score += 10;
      }
      for (const term of queryTerms) {
        if (chunk.normalizedText.includes(term)) {
          score += 2;
        }
      }
      return { chunk, score };
    });

    return scored
      .filter((s) => s.score > 0)
      .sort((a, b) => b.score - a.score || a.chunk.page - b.chunk.page)
      .slice(0, limit)
      .map((s) => s.chunk);
  }

  function appendConversationMessage(
    userId: string,
    documentId: string,
    message: AiChatMessage
  ): void {
    if (!hasConsent(userId, 'ai_chat_history')) return;
    const bucket = getOrCreateBucket(userId);
    const list = Object.prototype.hasOwnProperty.call(bucket.conversationsByDoc, documentId)
      ? bucket.conversationsByDoc[documentId]
      : [];
    list.push(message);
    bucket.conversationsByDoc[documentId] = list.slice(-50);
    saveStore();
  }

  function getConversation(userId: string, documentId: string): AiChatMessage[] {
    const bucket = getBucketIfExists(userId);
    if (!bucket) return [];
    return Object.prototype.hasOwnProperty.call(bucket.conversationsByDoc, documentId)
      ? bucket.conversationsByDoc[documentId]
      : [];
  }

  function deleteConversation(userId: string, documentId: string): boolean {
    const bucket = getBucketIfExists(userId);
    if (!bucket) return false;
    const existed = Object.prototype.hasOwnProperty.call(bucket.conversationsByDoc, documentId);
    delete bucket.conversationsByDoc[documentId];
    if (existed) saveStore();
    return existed;
  }

  function incrementDailyUsage(
    userId: string,
    limit = Math.max(1, Number(process.env.SMAX_RATE_LIMIT_PER_DAY) || 100)
  ): { count: number; limit: number; exceeded: boolean } {
    const bucket = getOrCreateBucket(userId);
    const today = new Date().toISOString().slice(0, 10);
    const current = bucket.dailyUsage[today] ?? 0;
    if (current >= limit) {
      return { count: current, limit, exceeded: true };
    }
    bucket.dailyUsage[today] = current + 1;
    saveStore();
    return { count: current + 1, limit, exceeded: false };
  }

  function getDailyUsage(
    userId: string,
    limit = Math.max(1, Number(process.env.SMAX_RATE_LIMIT_PER_DAY) || 100)
  ): { date: string; used: number; limit: number } {
    const bucket = getBucketIfExists(userId);
    const today = new Date().toISOString().slice(0, 10);
    return { date: today, used: bucket?.dailyUsage[today] ?? 0, limit };
  }

  function pushSyncChanges(
    userId: string,
    app: 'shell' | 'reader',
    changes: Array<{
      entityType: string;
      entityId: string;
      rev: number;
      updatedAt: string;
      deletedAt?: string | null;
      payload: Record<string, unknown>;
    }>
  ): { accepted: number; rejected: Array<{ entityId: string; reason: string }>; syncSeq: number } {
    const bucket = getOrCreateBucket(userId);
    const shellTypes = new Set(['subject', 'document', 'task', 'session', 'flashcard', 'setting']);
    const readerTypes = new Set(['reading_state', 'annotation', 'bookmark']);

    let accepted = 0;
    const rejected: Array<{ entityId: string; reason: string }> = [];

    for (const ch of changes.slice(0, 200)) {
      const allowed = app === 'shell' ? shellTypes.has(ch.entityType) : readerTypes.has(ch.entityType);
      if (!allowed) {
        rejected.push({ entityId: ch.entityId, reason: 'ownership_violation' });
        continue;
      }
      const existingIdx = bucket.syncRecords.findIndex(
        (r) => r.entityType === ch.entityType && r.entityId === ch.entityId
      );
      const existing = existingIdx >= 0 ? bucket.syncRecords[existingIdx] : null;
      const wins =
        !existing ||
        ch.rev > existing.rev ||
        (ch.rev === existing.rev && ch.updatedAt > existing.updatedAt);

      if (wins) {
        bucket.syncSeq += 1;
        const next: SyncRecord = {
          ...ch,
          owner: app,
          seq: bucket.syncSeq,
        };
        if (existingIdx >= 0) {
          bucket.syncRecords[existingIdx] = next;
        } else {
          bucket.syncRecords.push(next);
        }
        accepted++;
      } else {
        rejected.push({ entityId: ch.entityId, reason: 'stale_rev' });
      }
    }

    saveStore();
    return { accepted, rejected, syncSeq: bucket.syncSeq };
  }

  function pullSyncChanges(
    userId: string,
    sinceCursor = 0,
    limit = 200
  ): { items: SyncRecord[]; nextCursor: number } {
    const bucket = getBucketIfExists(userId);
    if (!bucket) return { items: [], nextCursor: sinceCursor };
    const filtered = bucket.syncRecords
      .filter((r) => r.seq > sinceCursor)
      .sort((a, b) => a.seq - b.seq)
      .slice(0, limit);
    const nextCursor = filtered.length > 0 ? filtered[filtered.length - 1].seq : sinceCursor;
    return { items: filtered, nextCursor };
  }

  function deleteUserCloudData(userId: string): { deleted: boolean } {
    const uid = assertValidUserId(userId);
    const existed = Object.prototype.hasOwnProperty.call(store.users, uid);
    if (existed) {
      delete store.users[uid];
      saveStore();
    }
    return { deleted: existed };
  }

  return {
    getConsents,
    hasConsent,
    upsertConsent,
    indexDocumentPages,
    deleteDocumentIndex,
    getDocumentChunks,
    searchDocumentChunks,
    appendConversationMessage,
    getConversation,
    deleteConversation,
    incrementDailyUsage,
    getDailyUsage,
    pushSyncChanges,
    pullSyncChanges,
    deleteUserCloudData,
  };
}

const DEFAULT_DATA_DIR = path.resolve(
  process.cwd(),
  process.env.SMAX_CLOUD_DATA_DIR || '.smax-cloud-data'
);
const defaultStore = createCloudStoreInstance(DEFAULT_DATA_DIR);

export const getConsents = defaultStore.getConsents;
export const hasConsent = defaultStore.hasConsent;
export const upsertConsent = defaultStore.upsertConsent;
export const indexDocumentPages = defaultStore.indexDocumentPages;
export const deleteDocumentIndex = defaultStore.deleteDocumentIndex;
export const getDocumentChunks = defaultStore.getDocumentChunks;
export const searchDocumentChunks = defaultStore.searchDocumentChunks;
export const appendConversationMessage = defaultStore.appendConversationMessage;
export const getConversation = defaultStore.getConversation;
export const deleteConversation = defaultStore.deleteConversation;
export const incrementDailyUsage = defaultStore.incrementDailyUsage;
export const getDailyUsage = defaultStore.getDailyUsage;
export const pushSyncChanges = defaultStore.pushSyncChanges;
export const pullSyncChanges = defaultStore.pullSyncChanges;
export const deleteUserCloudData = defaultStore.deleteUserCloudData;
