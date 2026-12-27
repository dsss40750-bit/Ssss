import { normalizeAndMigrateSettings } from './settingsMigration.ts';
import type {
  AiConversation,
  Annotation,
  AppOwner,
  AppSettings,
  BaseEntity,
  Bookmark,
  DocumentMeta,
  ExamItem,
  Flashcard,
  LectureItem,
  ReadingState,
  SemesterItem,
  StudyPlanItem,
  StudySession,
  Subject,
  SyncQueueItem,
  TaskItem,
} from '../contract/types.ts';
import { ENTITY_OWNERSHIP } from '../contract/types.ts';
import { generateUuidV7, getOrCreateDeviceId, nowIsoUtc } from '../contract/uuid.ts';
import {
  findUnmigratedLegacyPins,
  pdfPinToAnnotationInput,
  type UnifiedPdfPinItem,
} from './annotationSync.ts';

const DB_NAME = 'smax_local_db';
const DB_VERSION = 6;
const SETTINGS_KEY = 'smax_settings_v2';
const PRE_MIGRATION_BACKUP_KEY = 'smax_pre_migration_backup';
const SEED_CLEANUP_FLAG_KEY = 'smax_seed_cleanup_v3';
const LEGACY_SEED_CLEANUP_FLAG_KEYS = ['smax_seed_cleanup_v1', 'smax_seed_cleanup_v2'] as const;
const ONBOARDING_DONE_KEY = 'smax_onboarding_done_v1';

export type EntityStoreName =
  | 'semesters'
  | 'study_plans'
  | 'lectures'
  | 'subjects'
  | 'documents'
  | 'tasks'
  | 'exams'
  | 'sessions'
  | 'flashcards'
  | 'ai_conversations'
  | 'reading_states'
  | 'annotations'
  | 'bookmarks';

const STORE_TO_ENTITY_TYPE: Record<EntityStoreName, keyof typeof ENTITY_OWNERSHIP> = {
  semesters: 'semester',
  study_plans: 'study_plan',
  lectures: 'lecture',
  subjects: 'subject',
  documents: 'document',
  tasks: 'task',
  exams: 'exam',
  sessions: 'session',
  flashcards: 'flashcard',
  ai_conversations: 'ai_conversation',
  reading_states: 'reading_state',
  annotations: 'annotation',
  bookmarks: 'bookmark',
};

export const DEFAULT_SETTINGS: AppSettings = {
  language: 'ar',
  theme: 'light',
  fontScale: 'normal',
  reduceMotion: false,
  haptics: true,
  dailyGoalMinutes: 90,
  weeklyGoalMinutes: 480,
  onboardingCompleted: false,
  studyGoalText: '',
  aiEnabled: true,
  cloudSyncEnabled: false,
  pomodoroFocusMin: 25,
  pomodoroBreakMin: 5,
  activeSemesterId: '',
  lastBackupAt: '',
  backupReminderDismissedAt: '',
  accentColor: 'sky',
  preferredStudyTime: '18:00',
  defaultWeeklyOffDays: [5],
  dailyReviewTime: '20:00',
  aiResponseLanguage: 'auto',
  allowFallbackProvider: true,
  backupReminderEnabled: true,
  highContrast: false,
  readableFont: false,
  largerButtons: false,
};

let dbPromise: Promise<IDBDatabase> | null = null;

export function openLocalDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (event) => {
      const db = req.result;
      const oldVersion = event.oldVersion;

      // Contract §1.7: Pre-migration backup snapshot if upgrading from an older schema
      if (oldVersion > 0) {
        try {
          localStorage.setItem(
            PRE_MIGRATION_BACKUP_KEY,
            JSON.stringify({ oldVersion, targetVersion: DB_VERSION, timestamp: nowIsoUtc() })
          );
        } catch {
          // ignore storage quota errors
        }
      }

      const entityStores: EntityStoreName[] = [
        'semesters',
        'study_plans',
        'lectures',
        'subjects',
        'documents',
        'tasks',
        'exams',
        'sessions',
        'flashcards',
        'ai_conversations',
        'reading_states',
        'annotations',
        'bookmarks',
      ];
      for (const name of entityStores) {
        if (!db.objectStoreNames.contains(name)) {
          const store = db.createObjectStore(name, { keyPath: 'id' });
          if (name === 'documents') {
            store.createIndex('contentHash', 'contentHash', { unique: false });
          }
          if (name === 'annotations' || name === 'bookmarks' || name === 'reading_states') {
            store.createIndex('documentId', 'documentId', { unique: false });
          }
        }
      }

      if (!db.objectStoreNames.contains('pdf_files')) {
        db.createObjectStore('pdf_files', { keyPath: 'contentHash' });
      }
      if (!db.objectStoreNames.contains('media_blobs')) {
        db.createObjectStore('media_blobs', { keyPath: 'mediaId' });
      }
      if (!db.objectStoreNames.contains('sync_queue')) {
        db.createObjectStore('sync_queue', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('kv')) {
        db.createObjectStore('kv', { keyPath: 'key' });
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => {
        try {
          db.close();
        } catch {
          // ignore
        }
        dbPromise = null;
      };
      db.onclose = () => {
        dbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => {
      dbPromise = null;
      reject(req.error);
    };
    req.onblocked = () => {
      dbPromise = null;
      reject(new Error('IndexedDB upgrade blocked by another tab'));
    };
  });
  return dbPromise;
}

function txPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function waitTx(tx: IDBTransaction): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });
}

function isClosedDbError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = 'name' in err ? String((err as { name?: unknown }).name || '') : '';
  const msg = 'message' in err ? String((err as { message?: unknown }).message || '') : '';
  return (
    name === 'InvalidStateError' ||
    name === 'TransactionInactiveError' ||
    /closing|closed|database connection is closing/i.test(msg)
  );
}

async function withLocalDbRetry<T>(op: (db: IDBDatabase) => Promise<T>): Promise<T> {
  try {
    const db = await openLocalDb();
    return await op(db);
  } catch (err) {
    if (!isClosedDbError(err)) throw err;
    dbPromise = null;
    const freshDb = await openLocalDb();
    return op(freshDb);
  }
}

export async function getKvValue<T>(key: string): Promise<T | null> {
  if (!key || typeof indexedDB === 'undefined') return null;
  try {
    return await withLocalDbRetry(async (db) => {
      const tx = db.transaction('kv', 'readonly');
      const row = (await txPromise(tx.objectStore('kv').get(key))) as
        | { key: string; value: T }
        | undefined;
      return row ? row.value : null;
    });
  } catch {
    return null;
  }
}

export async function setKvValue<T>(key: string, value: T): Promise<void> {
  if (!key || typeof indexedDB === 'undefined') return;
  await withLocalDbRetry(async (db) => {
    const tx = db.transaction('kv', 'readwrite');
    tx.objectStore('kv').put({ key, value });
    await waitTx(tx);
  });
}

export async function getAllEntities<T extends BaseEntity>(
  storeName: EntityStoreName,
  includeDeleted = false
): Promise<T[]> {
  return withLocalDbRetry(async (db) => {
    const tx = db.transaction(storeName, 'readonly');
    const items = (await txPromise(tx.objectStore(storeName).getAll())) as T[];
    return includeDeleted ? items : items.filter((item) => !item.deletedAt);
  });
}

export async function getEntityById<T extends BaseEntity>(
  storeName: EntityStoreName,
  id: string
): Promise<T | undefined> {
  return withLocalDbRetry(async (db) => {
    const tx = db.transaction(storeName, 'readonly');
    return txPromise(tx.objectStore(storeName).get(id)) as Promise<T | undefined>;
  });
}

/**
 * Unified save() function (SH-09 / SMAX_01 §4):
 * - Guarantees UUIDv7 id, deviceId, ISO-8601 updatedAt, monotonic rev increment
 * - Merges with existing record so unpassed fields are never wiped
 * - Enqueues change into sync_queue automatically
 */
export async function saveEntity<T extends BaseEntity>(
  storeName: EntityStoreName,
  partial: Omit<T, keyof BaseEntity> & Partial<BaseEntity>
): Promise<T> {
  const now = nowIsoUtc();
  const deviceId = getOrCreateDeviceId();

  const existing = partial.id ? await getEntityById<T>(storeName, partial.id) : undefined;
  const entity: T = {
    ...(existing ?? {}),
    ...partial,
    id: existing?.id ?? partial.id ?? generateUuidV7(),
    createdAt: existing?.createdAt ?? partial.createdAt ?? now,
    updatedAt: now,
    deletedAt: partial.deletedAt !== undefined ? partial.deletedAt : (existing?.deletedAt ?? null),
    deviceId,
    rev: (existing?.rev ?? partial.rev ?? 0) + 1,
  } as T;

  const entityType = STORE_TO_ENTITY_TYPE[storeName];
  const owner: AppOwner = ENTITY_OWNERSHIP[entityType];
  const queueItem: SyncQueueItem = {
    id: generateUuidV7(),
    entityType,
    entityId: entity.id,
    owner,
    op: entity.deletedAt ? 'delete' : 'upsert',
    createdAt: now,
  };

  await withLocalDbRetry(async (db) => {
    const tx = db.transaction([storeName, 'sync_queue'], 'readwrite');
    tx.objectStore(storeName).put(entity);
    tx.objectStore('sync_queue').put(queueItem);
    await waitTx(tx);
  });

  return entity;
}

export async function softDeleteEntity<T extends BaseEntity>(
  storeName: EntityStoreName,
  id: string
): Promise<T | null> {
  const existing = await getEntityById<T>(storeName, id);
  if (!existing) return null;
  return saveEntity<T>(storeName, { ...existing, deletedAt: nowIsoUtc() });
}

export async function restoreEntity<T extends BaseEntity>(
  storeName: EntityStoreName,
  id: string
): Promise<T | null> {
  const existing = await getEntityById<T>(storeName, id);
  if (!existing) return null;
  return saveEntity<T>(storeName, { ...existing, deletedAt: null });
}

export async function hardDeleteEntity(storeName: EntityStoreName, id: string): Promise<void> {
  await withLocalDbRetry(async (db) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(id);
    await waitTx(tx);
  });
}

export async function savePdfBytes(contentHash: string, bytes: ArrayBuffer): Promise<void> {
  const safeCopy = bytes.slice(0);
  await withLocalDbRetry(async (db) => {
    const tx = db.transaction('pdf_files', 'readwrite');
    tx.objectStore('pdf_files').put({ contentHash, bytes: safeCopy, savedAt: nowIsoUtc() });
    await waitTx(tx);
  });
}

export async function getPdfBytes(contentHash: string): Promise<ArrayBuffer | null> {
  return withLocalDbRetry(async (db) => {
    const tx = db.transaction('pdf_files', 'readonly');
    const record = (await txPromise(tx.objectStore('pdf_files').get(contentHash))) as
      | { contentHash: string; bytes: ArrayBuffer | Uint8Array }
      | undefined;
    if (!record?.bytes) return null;
    if (record.bytes instanceof Uint8Array) {
      return record.bytes.buffer.slice(
        record.bytes.byteOffset,
        record.bytes.byteOffset + record.bytes.byteLength
      ) as ArrayBuffer;
    }
    return record.bytes.slice(0);
  });
}

export interface StoredMediaBlob {
  mediaId: string;
  mimeType: string;
  blob: Blob;
  sizeBytes?: number;
  durationSec?: number;
  width?: number;
  height?: number;
}

export async function saveMediaBlob(
  mediaId: string,
  mimeType: string,
  data: Blob | ArrayBuffer,
  meta?: { durationSec?: number; width?: number; height?: number }
): Promise<void> {
  const safeMime = mimeType || (data instanceof Blob ? data.type : '') || 'application/octet-stream';
  const binaryBlob =
    data instanceof Blob
      ? data.type === safeMime
        ? data
        : new Blob([data], { type: safeMime })
      : new Blob([data.slice(0)], { type: safeMime });

  await withLocalDbRetry(async (db) => {
    const tx = db.transaction('media_blobs', 'readwrite');
    tx.objectStore('media_blobs').put({
      mediaId,
      mimeType: safeMime,
      blob: binaryBlob,
      sizeBytes: binaryBlob.size,
      durationSec: meta?.durationSec,
      width: meta?.width,
      height: meta?.height,
      savedAt: nowIsoUtc(),
    });
    await waitTx(tx);
  });
}

export async function getMediaBlob(mediaId: string): Promise<StoredMediaBlob | null> {
  const record = await withLocalDbRetry(async (db) => {
    const tx = db.transaction('media_blobs', 'readonly');
    return (await txPromise(tx.objectStore('media_blobs').get(mediaId))) as
      | {
          mediaId: string;
          mimeType?: string;
          blob?: Blob;
          bytes?: ArrayBuffer | Uint8Array;
          sizeBytes?: number;
          durationSec?: number;
          width?: number;
          height?: number;
        }
      | undefined;
  });
  if (!record) return null;

  const mime = record.mimeType || record.blob?.type || 'application/octet-stream';
  let resolvedBlob: Blob | null = null;

  if (record.blob instanceof Blob) {
    resolvedBlob = record.blob;
  } else if (record.bytes instanceof Uint8Array) {
    const slice = record.bytes.buffer.slice(
      record.bytes.byteOffset,
      record.bytes.byteOffset + record.bytes.byteLength
    ) as ArrayBuffer;
    resolvedBlob = new Blob([slice], { type: mime });
  } else if (record.bytes) {
    resolvedBlob = new Blob([record.bytes.slice(0)], { type: mime });
  }

  if (!resolvedBlob) return null;

  return {
    mediaId: record.mediaId,
    mimeType: mime,
    blob: resolvedBlob,
    sizeBytes: record.sizeBytes ?? resolvedBlob.size,
    durationSec: record.durationSec,
    width: record.width,
    height: record.height,
  };
}

export async function deleteMediaBlob(mediaId: string): Promise<void> {
  await withLocalDbRetry(async (db) => {
    const tx = db.transaction('media_blobs', 'readwrite');
    tx.objectStore('media_blobs').delete(mediaId);
    await waitTx(tx);
  });
}

export async function getSyncQueue(): Promise<SyncQueueItem[]> {
  return withLocalDbRetry(async (db) => {
    const tx = db.transaction('sync_queue', 'readonly');
    return txPromise(tx.objectStore('sync_queue').getAll()) as Promise<SyncQueueItem[]>;
  });
}

export async function clearSyncQueueIds(ids: string[]): Promise<void> {
  await withLocalDbRetry(async (db) => {
    const tx = db.transaction('sync_queue', 'readwrite');
    const store = tx.objectStore('sync_queue');
    for (const id of ids) store.delete(id);
    await waitTx(tx);
  });
}

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return normalizeAndMigrateSettings(null, DEFAULT_SETTINGS);
    return normalizeAndMigrateSettings(JSON.parse(raw), DEFAULT_SETTINGS);
  } catch {
    return normalizeAndMigrateSettings(null, DEFAULT_SETTINGS);
  }
}

export function saveSettings(next: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
}

const PRESERVED_LOCAL_STORAGE_KEYS = new Set<string>([
  'smax_auth_session_v1',
  'smax_local_accounts_v1',
  'smax_subscription_v1',
  'smax_ai_daily_usage_v1',
  'smax_owner_codes_v1',
  'smax_redeemed_codes_v1',
  ONBOARDING_DONE_KEY,
  'smax_device_id',
  SEED_CLEANUP_FLAG_KEY,
]);

export async function clearAllLocalData(): Promise<void> {
  // 1. Clear all primary entity & binary stores in smax_local_db
  const db = await openLocalDb();
  const stores: string[] = [
    'semesters',
    'study_plans',
    'lectures',
    'subjects',
    'documents',
    'tasks',
    'exams',
    'sessions',
    'flashcards',
    'ai_conversations',
    'reading_states',
    'annotations',
    'bookmarks',
    'pdf_files',
    'media_blobs',
    'sync_queue',
    'kv',
  ];
  const tx = db.transaction(stores, 'readwrite');
  for (const s of stores) tx.objectStore(s).clear();
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });

  // 2. Clear TasksTab planner store (study plans, start/end dates, lectures, holidays, occasions, events)
  try {
    const plannerDb = await openPlannerDbSafe();
    if (plannerDb.objectStoreNames.contains(PLANNER_STORE_NAME)) {
      const pTx = plannerDb.transaction(PLANNER_STORE_NAME, 'readwrite');
      pTx.objectStore(PLANNER_STORE_NAME).clear();
      await new Promise<void>((resolve, reject) => {
        pTx.oncomplete = () => resolve();
        pTx.onerror = () => reject(pTx.error);
      });
    }
    plannerDb.close();
  } catch {
    // ignore if planner DB has not been created yet
  }

  // 3. Clear PdfReader annotations & pin media store (keep offline Service Worker Cache Storage untouched)
  try {
    const pdfAnnDb = await openPdfAnnotationsDbSafe();
    const annStores = [PDF_ANNOTATIONS_STORE, PDF_PIN_MEDIA_STORE].filter((name) =>
      pdfAnnDb.objectStoreNames.contains(name)
    );
    if (annStores.length > 0) {
      const aTx = pdfAnnDb.transaction(annStores, 'readwrite');
      for (const name of annStores) aTx.objectStore(name).clear();
      await new Promise<void>((resolve, reject) => {
        aTx.oncomplete = () => resolve();
        aTx.onerror = () => reject(aTx.error);
      });
    }
    pdfAnnDb.close();
  } catch {
    // ignore if annotations DB has not been created yet
  }

  // 4. Clear all user workspace/planner/calendar localStorage keys while keeping auth, subscription & offline cache
  try {
    const keysToDelete: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || PRESERVED_LOCAL_STORAGE_KEYS.has(key)) continue;
      if (
        key === SETTINGS_KEY ||
        key === PLANNER_STATE_KEY ||
        key.startsWith('smax_') ||
        key.startsWith('tasks_tab') ||
        /(plan|holiday|event|lecture|calendar|semester)/i.test(key)
      ) {
        keysToDelete.push(key);
      }
    }
    for (const key of keysToDelete) {
      localStorage.removeItem(key);
    }
  } catch {
    localStorage.removeItem(SETTINGS_KEY);
    localStorage.removeItem(PLANNER_STATE_KEY);
  }

  // 5. Notify mounted workspace & TasksTab views immediately
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('smax-data-updated'));
    }
  } catch {
    // ignore outside browser
  }
}

export function isOnboardingDone(): boolean {
  try {
    if (localStorage.getItem(ONBOARDING_DONE_KEY) === 'true') return true;
  } catch {
    // ignore
  }
  return Boolean(loadSettings().onboardingCompleted);
}

export function markOnboardingDone(): void {
  try {
    localStorage.setItem(ONBOARDING_DONE_KEY, 'true');
  } catch {
    // ignore
  }
  const current = loadSettings();
  if (!current.onboardingCompleted) {
    saveSettings({ ...current, onboardingCompleted: true });
  }
}

/**
 * Startup cleanup that removes any previous legacy demo/seed records from IndexedDB
 * and localStorage (e.g. demo PDFs containing "Thermodynamics", default sample tasks,
 * or auto-created dummy semesters), while strictly preserving all user-uploaded files
 * and user-created data.
 */
export async function cleanupLegacySeedDataOnce(): Promise<void> {
  try {
    if (localStorage.getItem(SEED_CLEANUP_FLAG_KEY) === 'true') return;
  } catch {
    // proceed with check if localStorage read fails
  }

  const deletedDocIds = new Set<string>();
  const deletedSubjectIds = new Set<string>();
  const deletedSemesterIds = new Set<string>();

  try {
    const db = await openLocalDb();
    const [sems, docs, subs, exms, tsks, cards, sess, anns, rStates, bms, convs] = await Promise.all([
      getAllEntities<SemesterItem>('semesters', true),
      getAllEntities<DocumentMeta>('documents', true),
      getAllEntities<Subject>('subjects', true),
      getAllEntities<ExamItem>('exams', true),
      getAllEntities<TaskItem>('tasks', true),
      getAllEntities<Flashcard>('flashcards', true),
      getAllEntities<StudySession>('sessions', true),
      getAllEntities<Annotation>('annotations', true),
      getAllEntities<ReadingState>('reading_states', true),
      getAllEntities<Bookmark>('bookmarks', true),
      getAllEntities<AiConversation>('ai_conversations', true),
    ]);

    const seedContentHashes = new Set<string>();
    for (const d of docs) {
      if (/thermodynamics/i.test(d.name)) {
        deletedDocIds.add(d.id);
        if (d.contentHash) seedContentHashes.add(d.contentHash);
      }
    }

    for (const s of subs) {
      const isSeedPhysics =
        s.name === 'الفيزياء الحرارية والميكانيكا' &&
        (s.instructor === 'د. طارق المنصور' || s.university === 'كلية العلوم');
      const isSeedCs =
        s.name === 'مهارات الاستذكار والخوارزميات' &&
        (s.instructor === 'د. سارة العلي' || s.university === 'كلية الحاسبات');
      if (isSeedPhysics || isSeedCs || /thermodynamics/i.test(s.name)) {
        deletedSubjectIds.add(s.id);
      }
    }

    for (const sem of sems) {
      const isFakeSem1 =
        sem.name === 'الفصل الدراسي الأول' &&
        sem.startDate === '2026-06-20' &&
        sem.endDate === '2026-10-08';
      const isFakeSem2 =
        sem.name === 'الفصل الدراسي الثاني' &&
        sem.startDate === '2026-10-17' &&
        sem.endDate === '2027-02-04';
      if (isFakeSem1 || isFakeSem2) {
        deletedSemesterIds.add(sem.id);
      }
    }

    const seedExamIds = new Set(
      exms
        .filter(
          (ex) =>
            (ex.subjectName === 'الفيزياء الحرارية والميكانيكا' &&
              ex.notes === 'يشمل القانون الأول وقانون الغاز المثالي') ||
            /thermodynamics/i.test(ex.subjectName) ||
            (ex.subjectId ? deletedSubjectIds.has(ex.subjectId) : false)
        )
        .map((ex) => ex.id)
    );

    const seedTaskIds = new Set(
      tsks
        .filter(
          (tk) =>
            tk.title === 'مراجعة الفصل الأول: القانون الأول للديناميكا الحرارية' ||
            tk.title === 'تطبيق خوارزمية المراجعة المتباعدة على الملاحظات' ||
            /حل\s*5\s*مسائل/.test(tk.title) ||
            /thermodynamics/i.test(tk.title) ||
            (tk.documentId ? deletedDocIds.has(tk.documentId) : false)
        )
        .map((tk) => tk.id)
    );

    const seedCardIds = new Set(
      cards
        .filter(
          (fc) =>
            fc.front === 'ما نص القانون الأول للديناميكا الحرارية ومعادلته الأساسية؟' ||
            fc.front === 'ما القيمة الأولية لمعامل السهولة (Ease Factor) في خوارزمية SM-2؟' ||
            /thermodynamics/i.test(fc.front) ||
            (fc.documentId ? deletedDocIds.has(fc.documentId) : false)
        )
        .map((fc) => fc.id)
    );

    const seedSessionIds = new Set(
      sess
        .filter(
          (ss) =>
            ss.notes === 'قراءة الصفحة الأولى وتثبيت قانون الغاز المثالي' ||
            (ss.documentId ? deletedDocIds.has(ss.documentId) : false)
        )
        .map((ss) => ss.id)
    );

    const seedAnnotationIds = new Set(
      anns.filter((a) => deletedDocIds.has(a.documentId)).map((a) => a.id)
    );

    const seedReadingStateIds = new Set(
      rStates.filter((rs) => deletedDocIds.has(rs.documentId)).map((rs) => rs.id)
    );

    const seedBookmarkIds = new Set(
      bms.filter((bm) => deletedDocIds.has(bm.documentId)).map((bm) => bm.id)
    );

    const seedConvIds = new Set(
      convs
        .filter((cv) => {
          const title = typeof cv.title === 'string' ? cv.title : '';
          const msgText = Array.isArray(cv.messages)
            ? cv.messages.map((m) => (typeof m?.content === 'string' ? m.content : '')).join(' ')
            : '';
          const combined = `${title} ${msgText}`;
          const linkedSeedSem = Boolean(cv.semesterId && deletedSemesterIds.has(cv.semesterId));
          const mentionsSeedPhysics =
            /thermodynamics/i.test(combined) &&
            /الفيزياء الحرارية والميكانيكا|القانون الأول للديناميكا الحرارية|قانون الغاز المثالي|د\.\s*طارق المنصور/.test(
              combined
            );
          return mentionsSeedPhysics || (linkedSeedSem && /thermodynamics/i.test(combined));
        })
        .map((cv) => cv.id)
    );

    const remainingConvIds = new Set(
      convs.filter((cv) => !seedConvIds.has(cv.id) && !cv.deletedAt).map((cv) => cv.id)
    );

    // Only remove pdf_files bytes if no non-seed user document references the same hash
    const remainingDocHashes = new Set(
      docs.filter((d) => !deletedDocIds.has(d.id)).map((d) => d.contentHash)
    );
    const hashesToDelete = Array.from(seedContentHashes).filter((h) => !remainingDocHashes.has(h));

    // Preserve all user-uploaded documents & user records linked to deleted auto-seeded semesters
    if (deletedSemesterIds.size > 0) {
      const detachSemester = async <T extends BaseEntity & { semesterId?: string | null }>(
        storeName: EntityStoreName,
        rows: T[],
        excludedIds: Set<string>
      ) => {
        for (const row of rows) {
          if (excludedIds.has(row.id)) continue;
          if (row.semesterId && deletedSemesterIds.has(row.semesterId)) {
            await saveEntity<T>(storeName, { ...row, semesterId: null });
          }
        }
      };

      await Promise.all([
        detachSemester('documents', docs, deletedDocIds),
        detachSemester('subjects', subs, deletedSubjectIds),
        detachSemester('tasks', tsks, seedTaskIds),
        detachSemester('exams', exms, seedExamIds),
        detachSemester('sessions', sess, seedSessionIds),
        detachSemester('flashcards', cards, seedCardIds),
        detachSemester('ai_conversations', convs, seedConvIds),
      ]);
    }

    const deletions: Array<[EntityStoreName, Set<string>]> = [
      ['semesters', deletedSemesterIds],
      ['documents', deletedDocIds],
      ['subjects', deletedSubjectIds],
      ['exams', seedExamIds],
      ['tasks', seedTaskIds],
      ['flashcards', seedCardIds],
      ['sessions', seedSessionIds],
      ['annotations', seedAnnotationIds],
      ['reading_states', seedReadingStateIds],
      ['bookmarks', seedBookmarkIds],
      ['ai_conversations', seedConvIds],
    ];

    const storesToWrite = deletions.filter(([, ids]) => ids.size > 0).map(([name]) => name);
    const allStores: string[] = [...storesToWrite];
    if (hashesToDelete.length > 0) allStores.push('pdf_files');

    if (allStores.length > 0) {
      const tx = db.transaction(allStores, 'readwrite');
      for (const [storeName, ids] of deletions) {
        if (ids.size === 0) continue;
        const store = tx.objectStore(storeName);
        for (const id of ids) store.delete(id);
      }
      if (hashesToDelete.length > 0) {
        const pdfStore = tx.objectStore('pdf_files');
        for (const hash of hashesToDelete) pdfStore.delete(hash);
      }
      await new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    }

    try {
      const activeConvId = localStorage.getItem('smax_active_ai_conv_id_v1');
      if (
        activeConvId &&
        activeConvId !== '__none__' &&
        (seedConvIds.has(activeConvId) || !remainingConvIds.has(activeConvId))
      ) {
        localStorage.removeItem('smax_active_ai_conv_id_v1');
      }
    } catch {
      // ignore localStorage cleanup error
    }
  } catch {
    // keep going safely even if cleanup encounters a transient issue
  }

  // Clean legacy seed/demo artifacts in localStorage while preserving user settings & files
  try {
    for (const legacyKey of LEGACY_SEED_CLEANUP_FLAG_KEYS) {
      localStorage.removeItem(legacyKey);
    }
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || k === SEED_CLEANUP_FLAG_KEY) continue;
      if (/(^smax_.*(demo|seed|sample|mock)|thermodynamics)/i.test(k)) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      localStorage.removeItem(k);
    }

    const rawTimer = localStorage.getItem('smax_pomodoro_wallclock_v1');
    if (rawTimer) {
      try {
        const parsedTimer = JSON.parse(rawTimer) as { documentId?: string; subjectId?: string };
        let changed = false;
        if (parsedTimer.documentId && deletedDocIds.has(parsedTimer.documentId)) {
          parsedTimer.documentId = '';
          changed = true;
        }
        if (parsedTimer.subjectId && deletedSubjectIds.has(parsedTimer.subjectId)) {
          parsedTimer.subjectId = '';
          changed = true;
        }
        if (changed) {
          localStorage.setItem('smax_pomodoro_wallclock_v1', JSON.stringify(parsedTimer));
        }
      } catch {
        // ignore invalid timer JSON
      }
    }

    const currentSettings = loadSettings();
    if (
      currentSettings.activeSemesterId &&
      deletedSemesterIds.has(currentSettings.activeSemesterId)
    ) {
      saveSettings({ ...currentSettings, activeSemesterId: '' });
    }
  } catch {
    // ignore localStorage errors
  }

  try {
    localStorage.setItem(SEED_CLEANUP_FLAG_KEY, 'true');
  } catch {
    // ignore
  }
}

/**
 * Validates activeSemesterId against user-created semesters without injecting dummy semesters.
 */
export async function ensureSemestersInitialized(): Promise<string> {
  const semesters = await getAllEntities<SemesterItem>('semesters');
  const currentSettings = loadSettings();

  if (semesters.length === 0) {
    if (currentSettings.activeSemesterId) {
      saveSettings({ ...currentSettings, activeSemesterId: '' });
    }
    return '';
  }

  const valid = semesters.find((s) => s.id === currentSettings.activeSemesterId);
  const chosenId = valid?.id ?? semesters[0].id;
  if (currentSettings.activeSemesterId !== chosenId) {
    saveSettings({ ...currentSettings, activeSemesterId: chosenId });
  }
  return chosenId;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    let chunkStr = '';
    for (let j = 0; j < slice.length; j++) {
      chunkStr += String.fromCharCode(slice[j]);
    }
    binary += chunkStr;
  }
  return btoa(binary);
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

interface ExportedPdfRecord {
  contentHash: string;
  savedAt?: string;
  dataBase64: string;
}

interface ExportedMediaRecord {
  mediaId: string;
  mimeType: string;
  sizeBytes?: number;
  durationSec?: number;
  width?: number;
  height?: number;
  savedAt?: string;
  dataBase64: string;
}

interface ExportedPdfAnnotationEntry {
  docId: string;
  pins: unknown[];
  strokes: Record<string, unknown[]>;
}

interface ExportedPdfPinMediaRecord {
  id: string;
  mimeType: string;
  fileName?: string;
  sizeBytes?: number;
  durationSec?: number;
  width?: number;
  height?: number;
  createdAt?: number;
  dataBase64: string;
}

interface ExportedPlannerData {
  plans?: unknown[];
  activePlanId?: string;
  events?: unknown[];
}

const PLANNER_DB_NAME = 'smax_planner_db';
const PLANNER_STORE_NAME = 'planner_store';
const PLANNER_STATE_KEY = 'tasks_tab_v2';

const PDF_ANNOTATIONS_DB_NAME = 'smax_pdf_annotations_db';
const PDF_ANNOTATIONS_DB_VERSION = 2;
const PDF_ANNOTATIONS_STORE = 'doc_annotations';
const PDF_PIN_MEDIA_STORE = 'pin_media_blobs';

function openPlannerDbSafe(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(PLANNER_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(PLANNER_STORE_NAME)) {
        db.createObjectStore(PLANNER_STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open planner db'));
  });
}

function openPdfAnnotationsDbSafe(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(PDF_ANNOTATIONS_DB_NAME, PDF_ANNOTATIONS_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(PDF_ANNOTATIONS_STORE)) {
        db.createObjectStore(PDF_ANNOTATIONS_STORE);
      }
      if (!db.objectStoreNames.contains(PDF_PIN_MEDIA_STORE)) {
        db.createObjectStore(PDF_PIN_MEDIA_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open pdf annotations db'));
  });
}

async function readAllCursorEntries<T>(store: IDBObjectStore): Promise<Array<{ key: string; value: T }>> {
  return new Promise((resolve, reject) => {
    const entries: Array<{ key: string; value: T }> = [];
    const cursorReq = store.openCursor();
    cursorReq.onsuccess = () => {
      const cursor = cursorReq.result;
      if (cursor) {
        entries.push({ key: String(cursor.key), value: cursor.value as T });
        cursor.continue();
      } else {
        resolve(entries);
      }
    };
    cursorReq.onerror = () => reject(cursorReq.error ?? new Error('Cursor read failed'));
  });
}

async function readPlannerDataForBackup(): Promise<ExportedPlannerData | null> {
  try {
    const db = await openPlannerDbSafe();
    try {
      if (db.objectStoreNames.contains(PLANNER_STORE_NAME)) {
        const tx = db.transaction(PLANNER_STORE_NAME, 'readonly');
        const fromIdb = (await txPromise(tx.objectStore(PLANNER_STORE_NAME).get(PLANNER_STATE_KEY))) as
          | ExportedPlannerData
          | undefined;
        if (fromIdb && typeof fromIdb === 'object') {
          return fromIdb;
        }
      }
    } finally {
      db.close();
    }
  } catch {
    // fallback to localStorage
  }
  try {
    const raw = localStorage.getItem(PLANNER_STATE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ExportedPlannerData;
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch {
    // ignore
  }
  return null;
}

async function writePlannerDataFromBackup(plannerData: ExportedPlannerData): Promise<number> {
  try {
    localStorage.setItem(PLANNER_STATE_KEY, JSON.stringify(plannerData));
  } catch {
    // ignore localStorage quota errors
  }

  try {
    const db = await openPlannerDbSafe();
    try {
      const tx = db.transaction(PLANNER_STORE_NAME, 'readwrite');
      tx.objectStore(PLANNER_STORE_NAME).put(plannerData, PLANNER_STATE_KEY);
      await waitTx(tx);
    } finally {
      db.close();
    }
  } catch {
    // localStorage copy still preserved
  }

  const plans = Array.isArray(plannerData.plans) ? plannerData.plans : [];
  const events = Array.isArray(plannerData.events) ? plannerData.events : [];
  const lecturesCount = plans.reduce<number>((sum, p) => {
    const lecs = (p as { lectures?: unknown[] })?.lectures;
    return sum + (Array.isArray(lecs) ? lecs.length : 0);
  }, 0);
  return plans.length + lecturesCount + events.length;
}

export interface LocalBackupCategoryFilter {
  workspace?: boolean;
  planner?: boolean;
  pdfFiles?: boolean;
  translationData?: boolean;
}

export interface ExportedTranslationLocalData {
  memoryRaw?: string | null;
  historyRaw?: string | null;
  enginePref?: string | null;
  targetLangPref?: string | null;
  qualityMode?: string | null;
}

export async function exportAllLocalJson(
  filter?: LocalBackupCategoryFilter,
  translationData?: ExportedTranslationLocalData | null
): Promise<string> {
  const includeWorkspace = filter ? Boolean(filter.workspace) : true;
  const includePlanner = filter ? Boolean(filter.planner) : true;
  const includePdfFiles = filter ? Boolean(filter.pdfFiles) : true;

  const db = await openLocalDb();
  const [
    semesters,
    studyPlans,
    lectures,
    subjects,
    documents,
    tasks,
    exams,
    sessions,
    flashcards,
    aiConversations,
    readingStates,
    annotations,
    bookmarks,
  ] = await Promise.all([
    includePlanner ? getAllEntities<SemesterItem>('semesters', true) : Promise.resolve([]),
    includePlanner ? getAllEntities<StudyPlanItem>('study_plans', true) : Promise.resolve([]),
    includePlanner ? getAllEntities<LectureItem>('lectures', true) : Promise.resolve([]),
    includeWorkspace ? getAllEntities<Subject>('subjects', true) : Promise.resolve([]),
    includeWorkspace ? getAllEntities<DocumentMeta>('documents', true) : Promise.resolve([]),
    includePlanner ? getAllEntities<TaskItem>('tasks', true) : Promise.resolve([]),
    includePlanner ? getAllEntities<ExamItem>('exams', true) : Promise.resolve([]),
    includePlanner ? getAllEntities<StudySession>('sessions', true) : Promise.resolve([]),
    includeWorkspace ? getAllEntities<Flashcard>('flashcards', true) : Promise.resolve([]),
    includeWorkspace ? getAllEntities<AiConversation>('ai_conversations', true) : Promise.resolve([]),
    includeWorkspace ? getAllEntities<ReadingState>('reading_states', true) : Promise.resolve([]),
    includeWorkspace ? getAllEntities<Annotation>('annotations', true) : Promise.resolve([]),
    includeWorkspace ? getAllEntities<Bookmark>('bookmarks', true) : Promise.resolve([]),
  ]);

  // Export raw PDF binaries from pdf_files store
  const pdfFiles: ExportedPdfRecord[] = [];
  if (includePdfFiles) {
    const pdfTx = db.transaction('pdf_files', 'readonly');
    const rawPdfs = (await txPromise(pdfTx.objectStore('pdf_files').getAll())) as Array<{
      contentHash: string;
      bytes?: ArrayBuffer | Uint8Array;
      savedAt?: string;
    }>;
    for (const rec of rawPdfs) {
      if (!rec?.contentHash || !rec.bytes) continue;
      const buf =
        rec.bytes instanceof Uint8Array
          ? (rec.bytes.buffer.slice(
              rec.bytes.byteOffset,
              rec.bytes.byteOffset + rec.bytes.byteLength
            ) as ArrayBuffer)
          : rec.bytes;
      pdfFiles.push({
        contentHash: rec.contentHash,
        savedAt: rec.savedAt,
        dataBase64: arrayBufferToBase64(buf),
      });
    }
  }

  // Export sticker media blobs from smax_local_db
  const mediaBlobs: ExportedMediaRecord[] = [];
  if (includePdfFiles) {
    const mediaTx = db.transaction('media_blobs', 'readonly');
    const rawMedia = (await txPromise(mediaTx.objectStore('media_blobs').getAll())) as Array<{
      mediaId: string;
      mimeType?: string;
      blob?: Blob;
      bytes?: ArrayBuffer | Uint8Array;
      sizeBytes?: number;
      durationSec?: number;
      width?: number;
      height?: number;
      savedAt?: string;
    }>;
    for (const rec of rawMedia) {
      if (!rec?.mediaId) continue;
      let buf: ArrayBuffer | null = null;
      if (rec.blob instanceof Blob) {
        buf = await rec.blob.arrayBuffer();
      } else if (rec.bytes instanceof Uint8Array) {
        buf = rec.bytes.buffer.slice(
          rec.bytes.byteOffset,
          rec.bytes.byteOffset + rec.bytes.byteLength
        ) as ArrayBuffer;
      } else if (rec.bytes) {
        buf = rec.bytes;
      }
      if (!buf) continue;
      mediaBlobs.push({
        mediaId: rec.mediaId,
        mimeType: rec.mimeType || rec.blob?.type || 'application/octet-stream',
        sizeBytes: rec.sizeBytes ?? buf.byteLength,
        durationSec: rec.durationSec,
        width: rec.width,
        height: rec.height,
        savedAt: rec.savedAt,
        dataBase64: arrayBufferToBase64(buf),
      });
    }
  }

  // Export TasksTab planner state (plans, lectures, events, custom backgrounds)
  const plannerData = includePlanner ? await readPlannerDataForBackup() : null;

  // Export PdfReader interactive pins, strokes, and Blob media attachments
  const pdfAnnotations: ExportedPdfAnnotationEntry[] = [];
  const pdfPinMedia: ExportedPdfPinMediaRecord[] = [];
  if (includePdfFiles) {
    try {
      const pdfAnnDb = await openPdfAnnotationsDbSafe();
      try {
        if (pdfAnnDb.objectStoreNames.contains(PDF_ANNOTATIONS_STORE)) {
          const annTx = pdfAnnDb.transaction(PDF_ANNOTATIONS_STORE, 'readonly');
          const entries = await readAllCursorEntries<{
            pins?: unknown[];
            strokes?: Record<string, unknown[]>;
          }>(annTx.objectStore(PDF_ANNOTATIONS_STORE));
          for (const entry of entries) {
            if (!entry.key) continue;
            pdfAnnotations.push({
              docId: entry.key,
              pins: Array.isArray(entry.value?.pins) ? entry.value.pins : [],
              strokes:
                entry.value?.strokes && typeof entry.value.strokes === 'object'
                  ? entry.value.strokes
                  : {},
            });
          }
        }

        if (pdfAnnDb.objectStoreNames.contains(PDF_PIN_MEDIA_STORE)) {
          const pinMediaTx = pdfAnnDb.transaction(PDF_PIN_MEDIA_STORE, 'readonly');
          const rawPinMedia = (await txPromise(
            pinMediaTx.objectStore(PDF_PIN_MEDIA_STORE).getAll()
          )) as Array<{
            id: string;
            blob?: Blob;
            mimeType?: string;
            fileName?: string;
            sizeBytes?: number;
            durationSec?: number;
            width?: number;
            height?: number;
            createdAt?: number;
          }>;
          for (const rec of rawPinMedia) {
            if (!rec?.id || !(rec.blob instanceof Blob)) continue;
            const buf = await rec.blob.arrayBuffer();
            pdfPinMedia.push({
              id: rec.id,
              mimeType: rec.mimeType || rec.blob.type || 'application/octet-stream',
              fileName: rec.fileName,
              sizeBytes: rec.sizeBytes ?? buf.byteLength,
              durationSec: rec.durationSec,
              width: rec.width,
              height: rec.height,
              createdAt: rec.createdAt,
              dataBase64: arrayBufferToBase64(buf),
            });
          }
        }
      } finally {
        pdfAnnDb.close();
      }
    } catch {
      // ignore if pdf annotations DB unavailable
    }
  }

  return JSON.stringify({
    format: filter ? 'smax-backup-v4' : 'smax-full-backup-v3',
    exportedAt: nowIsoUtc(),
    schemaVersion: DB_VERSION,
    categories: {
      workspace: includeWorkspace,
      planner: includePlanner,
      pdfFiles: includePdfFiles,
      translationData: Boolean(translationData),
    },
    ...(includeWorkspace ? { settings: loadSettings() } : {}),
    data: {
      ...(includePlanner ? { semesters, studyPlans, lectures, tasks, exams, sessions, plannerData } : {}),
      ...(includeWorkspace
        ? { subjects, documents, flashcards, aiConversations, readingStates, annotations, bookmarks }
        : {}),
      ...(includePdfFiles ? { pdfFiles, mediaBlobs, pdfAnnotations, pdfPinMedia } : {}),
      ...(translationData ? { translationData } : {}),
    },
  });
}

export async function importAllLocalJson(
  rawJson: string,
  filter?: LocalBackupCategoryFilter
): Promise<{
  importedCount: number;
  pdfCount: number;
  mediaCount: number;
  pinsCount: number;
  plannerCount: number;
}> {
  const parsed = JSON.parse(rawJson) as {
    settings?: Partial<AppSettings>;
    data?: Partial<{
      semesters: SemesterItem[];
      studyPlans: StudyPlanItem[];
      lectures: LectureItem[];
      subjects: Subject[];
      documents: DocumentMeta[];
      tasks: TaskItem[];
      exams: ExamItem[];
      sessions: StudySession[];
      flashcards: Flashcard[];
      aiConversations: AiConversation[];
      readingStates: ReadingState[];
      annotations: Annotation[];
      bookmarks: Bookmark[];
      pdfFiles: ExportedPdfRecord[];
      mediaBlobs: ExportedMediaRecord[];
      plannerData: ExportedPlannerData | null;
      pdfAnnotations: ExportedPdfAnnotationEntry[];
      pdfPinMedia: ExportedPdfPinMediaRecord[];
    }>;
  };

  if (!parsed || typeof parsed !== 'object' || !parsed.data || typeof parsed.data !== 'object') {
    throw new Error('ملف النسخة الاحتياطية غير صالح.');
  }

  const allowWorkspace = filter ? Boolean(filter.workspace) : true;
  const allowPlanner = filter ? Boolean(filter.planner) : true;
  const allowPdfFiles = filter ? Boolean(filter.pdfFiles) : true;

  const db = await openLocalDb();
  const storePairs: Array<[EntityStoreName, Array<BaseEntity> | undefined]> = [
    ...(allowPlanner
      ? ([
          ['semesters', parsed.data.semesters],
          ['study_plans', parsed.data.studyPlans],
          ['lectures', parsed.data.lectures],
          ['tasks', parsed.data.tasks],
          ['exams', parsed.data.exams],
          ['sessions', parsed.data.sessions],
        ] as Array<[EntityStoreName, Array<BaseEntity> | undefined]>)
      : []),
    ...(allowWorkspace
      ? ([
          ['subjects', parsed.data.subjects],
          ['documents', parsed.data.documents],
          ['flashcards', parsed.data.flashcards],
          ['ai_conversations', parsed.data.aiConversations],
          ['reading_states', parsed.data.readingStates],
          ['annotations', parsed.data.annotations],
          ['bookmarks', parsed.data.bookmarks],
        ] as Array<[EntityStoreName, Array<BaseEntity> | undefined]>)
      : []),
  ];

  const activeStores = storePairs.filter(([, rows]) => Array.isArray(rows)).map(([name]) => name);
  let importedCount = 0;

  if (activeStores.length > 0) {
    const tx = db.transaction(activeStores, 'readwrite');
    for (const [storeName, rows] of storePairs) {
      if (!Array.isArray(rows)) continue;
      const store = tx.objectStore(storeName);
      for (const row of rows) {
        if (row && typeof row.id === 'string') {
          store.put(row);
          importedCount++;
        }
      }
    }
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  let pdfCount = 0;
  if (allowPdfFiles && Array.isArray(parsed.data.pdfFiles) && parsed.data.pdfFiles.length > 0) {
    const tx = db.transaction('pdf_files', 'readwrite');
    const store = tx.objectStore('pdf_files');
    for (const item of parsed.data.pdfFiles) {
      if (item?.contentHash && typeof item.dataBase64 === 'string') {
        const buffer = base64ToArrayBuffer(item.dataBase64);
        store.put({
          contentHash: item.contentHash,
          bytes: buffer,
          savedAt: item.savedAt || nowIsoUtc(),
        });
        pdfCount++;
        importedCount++;
      }
    }
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  let mediaCount = 0;
  if (allowPdfFiles && Array.isArray(parsed.data.mediaBlobs) && parsed.data.mediaBlobs.length > 0) {
    const tx = db.transaction('media_blobs', 'readwrite');
    const store = tx.objectStore('media_blobs');
    for (const item of parsed.data.mediaBlobs) {
      if (item?.mediaId && typeof item.dataBase64 === 'string') {
        const buffer = base64ToArrayBuffer(item.dataBase64);
        const mime = item.mimeType || 'application/octet-stream';
        const blob = new Blob([buffer], { type: mime });
        store.put({
          mediaId: item.mediaId,
          mimeType: mime,
          blob,
          sizeBytes: item.sizeBytes ?? blob.size,
          durationSec: item.durationSec,
          width: item.width,
          height: item.height,
          savedAt: item.savedAt || nowIsoUtc(),
        });
        mediaCount++;
        importedCount++;
      }
    }
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  // Restore TasksTab planner data (smax_planner_db + localStorage)
  let plannerCount = 0;
  if (allowPlanner && parsed.data.plannerData && typeof parsed.data.plannerData === 'object') {
    plannerCount = await writePlannerDataFromBackup(parsed.data.plannerData);
    importedCount += plannerCount;
  }

  // Restore PdfReader interactive pins, strokes, and Blob media attachments
  let pinsCount = 0;
  const hasPdfAnnotations =
    allowPdfFiles &&
    Array.isArray(parsed.data.pdfAnnotations) &&
    parsed.data.pdfAnnotations.length > 0;
  const hasPdfPinMedia =
    allowPdfFiles && Array.isArray(parsed.data.pdfPinMedia) && parsed.data.pdfPinMedia.length > 0;

  if (hasPdfAnnotations || hasPdfPinMedia) {
    const pdfAnnDb = await openPdfAnnotationsDbSafe();
    try {
      if (hasPdfAnnotations) {
        const tx = pdfAnnDb.transaction(PDF_ANNOTATIONS_STORE, 'readwrite');
        const store = tx.objectStore(PDF_ANNOTATIONS_STORE);
        for (const entry of parsed.data.pdfAnnotations || []) {
          if (!entry?.docId) continue;
          const pins = Array.isArray(entry.pins) ? entry.pins : [];
          const strokes =
            entry.strokes && typeof entry.strokes === 'object' ? entry.strokes : {};
          store.put({ pins, strokes }, entry.docId);
          pinsCount += pins.length;
          importedCount += pins.length;
        }
        await waitTx(tx);
      }

      if (hasPdfPinMedia) {
        const tx = pdfAnnDb.transaction(PDF_PIN_MEDIA_STORE, 'readwrite');
        const store = tx.objectStore(PDF_PIN_MEDIA_STORE);
        for (const item of parsed.data.pdfPinMedia || []) {
          if (!item?.id || typeof item.dataBase64 !== 'string') continue;
          const buffer = base64ToArrayBuffer(item.dataBase64);
          const mime = item.mimeType || 'application/octet-stream';
          const blob = new Blob([buffer], { type: mime });
          store.put(
            {
              id: item.id,
              blob,
              mimeType: mime,
              fileName: item.fileName,
              sizeBytes: item.sizeBytes ?? blob.size,
              durationSec: item.durationSec,
              width: item.width,
              height: item.height,
              createdAt: item.createdAt ?? Date.now(),
            },
            item.id
          );
          mediaCount++;
          importedCount++;
        }
        await waitTx(tx);
      }
    } finally {
      pdfAnnDb.close();
    }
  }

  if (allowWorkspace && parsed.settings && typeof parsed.settings === 'object') {
    const current = loadSettings();
    saveSettings({ ...current, ...parsed.settings });
  }

  return { importedCount, pdfCount, mediaCount, pinsCount, plannerCount };
}

export interface LocalStorageUsageSummary {
  usedBytes: number;
  quotaBytes: number | null;
  pdfBytes: number;
  mediaBytes: number;
  docsCount: number;
  mediaCount: number;
  pinsCount: number;
  plannerCount: number;
  entitiesCount: number;
}

export async function getLocalStorageUsageSummary(): Promise<LocalStorageUsageSummary> {
  const db = await openLocalDb();

  let pdfBytes = 0;
  let docsCount = 0;
  let mediaBytes = 0;
  let mediaCount = 0;
  let pinsCount = 0;
  let plannerCount = 0;
  let entitiesCount = 0;

  try {
    const entityStores: EntityStoreName[] = [
      'semesters',
      'study_plans',
      'lectures',
      'subjects',
      'documents',
      'tasks',
      'exams',
      'sessions',
      'flashcards',
      'ai_conversations',
      'reading_states',
      'annotations',
      'bookmarks',
    ];
    const counts = await Promise.all(
      entityStores.map(async (storeName) => {
        const rows = await getAllEntities<BaseEntity>(storeName, false);
        return rows.length;
      })
    );
    entitiesCount = counts.reduce((sum, n) => sum + n, 0);

    const pdfTx = db.transaction('pdf_files', 'readonly');
    const pdfRows = (await txPromise(pdfTx.objectStore('pdf_files').getAll())) as Array<{
      bytes?: ArrayBuffer | Uint8Array;
    }>;
    docsCount = pdfRows.length;
    for (const row of pdfRows) {
      if (row.bytes) pdfBytes += row.bytes.byteLength;
    }

    const mediaTx = db.transaction('media_blobs', 'readonly');
    const mediaRows = (await txPromise(mediaTx.objectStore('media_blobs').getAll())) as Array<{
      sizeBytes?: number;
      blob?: Blob;
      bytes?: ArrayBuffer | Uint8Array;
    }>;
    mediaCount = mediaRows.length;
    for (const row of mediaRows) {
      mediaBytes += row.sizeBytes ?? row.blob?.size ?? row.bytes?.byteLength ?? 0;
    }

    // Count TasksTab planner plans/lectures/events
    const plannerData = await readPlannerDataForBackup();
    if (plannerData) {
      const plans = Array.isArray(plannerData.plans) ? plannerData.plans : [];
      const events = Array.isArray(plannerData.events) ? plannerData.events : [];
      const lecCount = plans.reduce<number>((sum, p) => {
        const lecs = (p as { lectures?: unknown[] })?.lectures;
        return sum + (Array.isArray(lecs) ? lecs.length : 0);
      }, 0);
      plannerCount = plans.length + lecCount + events.length;
      entitiesCount += plannerCount;
    }

    // Count PdfReader interactive pins & blob media
    try {
      const pdfAnnDb = await openPdfAnnotationsDbSafe();
      try {
        if (pdfAnnDb.objectStoreNames.contains(PDF_ANNOTATIONS_STORE)) {
          const annTx = pdfAnnDb.transaction(PDF_ANNOTATIONS_STORE, 'readonly');
          const rows = (await txPromise(annTx.objectStore(PDF_ANNOTATIONS_STORE).getAll())) as Array<{
            pins?: unknown[];
          }>;
          for (const r of rows) {
            if (Array.isArray(r?.pins)) pinsCount += r.pins.length;
          }
          entitiesCount += pinsCount;
        }
        if (pdfAnnDb.objectStoreNames.contains(PDF_PIN_MEDIA_STORE)) {
          const pmTx = pdfAnnDb.transaction(PDF_PIN_MEDIA_STORE, 'readonly');
          const pmRows = (await txPromise(
            pmTx.objectStore(PDF_PIN_MEDIA_STORE).getAll()
          )) as Array<{ sizeBytes?: number; blob?: Blob }>;
          mediaCount += pmRows.length;
          for (const r of pmRows) {
            mediaBytes += r.sizeBytes ?? r.blob?.size ?? 0;
          }
        }
      } finally {
        pdfAnnDb.close();
      }
    } catch {
      // ignore if annotations DB not initialized yet
    }
  } catch {
    // ignore partial failures
  }

  let estimatedUsed = pdfBytes + mediaBytes + entitiesCount * 512;
  let quotaBytes: number | null = null;

  if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
    try {
      const est = await navigator.storage.estimate();
      if (typeof est.usage === 'number' && est.usage > 0) {
        estimatedUsed = Math.max(estimatedUsed, est.usage);
      }
      if (typeof est.quota === 'number' && est.quota > 0) {
        quotaBytes = est.quota;
      }
    } catch {
      // fallback to computed indexedDB size
    }
  }

  return {
    usedBytes: estimatedUsed,
    quotaBytes,
    pdfBytes,
    mediaBytes,
    docsCount,
    mediaCount,
    pinsCount,
    plannerCount,
    entitiesCount,
  };
}

export async function getAnnotationsForDocument(
  documentId: string,
  includeDeleted = false
): Promise<Annotation[]> {
  if (!documentId) return [];
  const all = await getAllEntities<Annotation>('annotations', includeDeleted);
  return all.filter((a) => a.documentId === documentId);
}

/**
 * Safely migrates legacy PdfReader pins stored in `smax_pdf_annotations_db` (`doc_annotations`)
 * into the unified `smax_local_db` `annotations` store without deleting legacy records or strokes.
 * Checks both active and soft-deleted annotations so deleted pins are never resurrected.
 */
export async function migrateLegacyPdfPinsForDoc(docId: string): Promise<number> {
  if (!docId || typeof indexedDB === 'undefined') return 0;
  let pdfAnnDb: IDBDatabase | null = null;
  try {
    pdfAnnDb = await openPdfAnnotationsDbSafe();
    if (!pdfAnnDb.objectStoreNames.contains(PDF_ANNOTATIONS_STORE)) return 0;
    const tx = pdfAnnDb.transaction(PDF_ANNOTATIONS_STORE, 'readonly');
    const saved = (await txPromise(tx.objectStore(PDF_ANNOTATIONS_STORE).get(docId))) as
      | { pins?: UnifiedPdfPinItem[] }
      | undefined;
    const legacyPins = Array.isArray(saved?.pins) ? saved.pins : [];
    if (legacyPins.length === 0) return 0;

    const existingAll = await getAnnotationsForDocument(docId, true);
    const toMigrate = findUnmigratedLegacyPins(legacyPins, existingAll);
    if (toMigrate.length === 0) return 0;

    let migratedCount = 0;
    for (const pin of toMigrate) {
      const input = pdfPinToAnnotationInput(pin, docId, { markAsLegacyId: pin.id });
      const createdAtIso = Number.isFinite(pin.createdAt)
        ? new Date(pin.createdAt).toISOString()
        : nowIsoUtc();
      await saveEntity<Annotation>('annotations', {
        ...input,
        createdAt: createdAtIso,
      });
      migratedCount++;
    }
    return migratedCount;
  } catch {
    return 0;
  } finally {
    try {
      pdfAnnDb?.close();
    } catch {}
  }
}

export async function migrateAllLegacyPdfPinsToLocalDb(): Promise<number> {
  if (typeof indexedDB === 'undefined') return 0;
  let pdfAnnDb: IDBDatabase | null = null;
  try {
    pdfAnnDb = await openPdfAnnotationsDbSafe();
    if (!pdfAnnDb.objectStoreNames.contains(PDF_ANNOTATIONS_STORE)) return 0;
    const tx = pdfAnnDb.transaction(PDF_ANNOTATIONS_STORE, 'readonly');
    const entries = await readAllCursorEntries<{ pins?: UnifiedPdfPinItem[] }>(
      tx.objectStore(PDF_ANNOTATIONS_STORE)
    );
    let total = 0;
    for (const entry of entries) {
      if (!entry.key || !Array.isArray(entry.value?.pins) || entry.value.pins.length === 0) {
        continue;
      }
      total += await migrateLegacyPdfPinsForDoc(entry.key);
    }
    return total;
  } catch {
    return 0;
  } finally {
    try {
      pdfAnnDb?.close();
    } catch {}
  }
}


