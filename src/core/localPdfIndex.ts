import { normalizeArabic } from '../contract/arabic.ts';
import {
  formatPdfTextItemsToLines,
  selectRelevantPdfPages,
  tokenizeSearchQuery,
  type PdfPageText,
} from './pdfRelevance.ts';
import type { DocumentMeta } from '../contract/types.ts';

export interface IndexedPdfPage {
  page: number;
  text: string;
  normText: string;
}

export interface DocumentTextIndexRecord {
  docId: string;
  docName: string;
  contentHash: string;
  pageCount: number;
  pages: IndexedPdfPage[];
  indexedAt: string;
}

export interface PdfSearchHit {
  docId: string;
  docName: string;
  page: number;
  snippet: string;
  score: number;
}

export interface PdfIndexProgress {
  active: boolean;
  docId: string;
  docName: string;
  current: number;
  total: number;
  completedDocs?: number;
  totalDocs?: number;
}

const INDEX_DB_NAME = 'smax_pdf_index_v1';
const INDEX_DB_VERSION = 1;
const INDEX_STORE = 'pages_index';

const memoryIndexStore = new Map<string, DocumentTextIndexRecord>();

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined' && indexedDB !== null;
}

function openIndexDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(INDEX_DB_NAME, INDEX_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(INDEX_STORE)) {
        db.createObjectStore(INDEX_STORE, { keyPath: 'docId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open PDF index DB'));
  });
}

export function buildNormalizedPageEntries(pages: PdfPageText[]): IndexedPdfPage[] {
  return pages
    .filter((p) => Number.isFinite(p.page) && p.page >= 1)
    .map((p) => {
      const text = typeof p.text === 'string' ? p.text : '';
      return {
        page: Math.round(p.page),
        text,
        normText: normalizeArabic(text),
      };
    })
    .sort((a, b) => a.page - b.page);
}

function buildSnippet(text: string, normQuery: string, tokens: string[], maxLen = 170): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  if (clean.length <= maxLen) return clean;

  const normClean = normalizeArabic(clean);
  let matchPos = -1;
  if (normQuery && normClean.includes(normQuery)) {
    matchPos = normClean.indexOf(normQuery);
  } else {
    for (const tok of tokens) {
      const idx = normClean.indexOf(tok);
      if (idx >= 0) {
        matchPos = idx;
        break;
      }
    }
  }

  if (matchPos < 0) {
    return `${clean.slice(0, maxLen).trim()}…`;
  }

  const ratio = normClean.length > 0 ? matchPos / normClean.length : 0;
  const approxCharPos = Math.floor(ratio * clean.length);
  const start = Math.max(0, approxCharPos - 55);
  const end = Math.min(clean.length, start + maxLen);
  const prefix = start > 0 ? '…' : '';
  const suffix = end < clean.length ? '…' : '';
  return `${prefix}${clean.slice(start, end).trim()}${suffix}`;
}

function getNormalizedTokens(query: string): { normQuery: string; tokens: string[] } {
  const normQuery = normalizeArabic(query);
  if (!normQuery) return { normQuery: '', tokens: [] };
  const fromRelevance = tokenizeSearchQuery(query)
    .map((t) => normalizeArabic(t))
    .filter((t) => t.length >= 2);
  const fallbackTokens = normQuery
    .split(/[^\p{L}\p{N}]+/u)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);
  const tokens = Array.from(new Set(fromRelevance.length > 0 ? fromRelevance : fallbackTokens));
  return { normQuery, tokens };
}

export function searchIndexedPages(
  pages: IndexedPdfPage[],
  query: string,
  options: { docId?: string; docName?: string; limit?: number } = {}
): PdfSearchHit[] {
  const { normQuery, tokens } = getNormalizedTokens(query);
  if (!normQuery) return [];
  const limit = Math.max(1, options.limit ?? 50);
  const docId = options.docId ?? '';
  const docName = options.docName ?? '';

  const hits: PdfSearchHit[] = [];
  for (const page of pages) {
    if (!page.normText) continue;
    let score = 0;

    if (page.normText.includes(normQuery)) {
      score += 20;
    }

    let matchedTokenCount = 0;
    for (const tok of tokens) {
      if (page.normText.includes(tok)) {
        matchedTokenCount += 1;
        // Count limited frequency bonus per token
        let occ = 0;
        let idx = page.normText.indexOf(tok);
        while (idx !== -1 && occ < 5) {
          occ += 1;
          idx = page.normText.indexOf(tok, idx + tok.length);
        }
        score += 4 + Math.min(4, occ);
      }
    }

    if (tokens.length > 0 && matchedTokenCount === tokens.length) {
      score += 10;
    }

    if (score > 0) {
      hits.push({
        docId,
        docName,
        page: page.page,
        snippet: buildSnippet(page.text, normQuery, tokens),
        score,
      });
    }
  }

  return hits.sort((a, b) => b.score - a.score || a.page - b.page).slice(0, limit);
}

export function searchAcrossDocuments(
  records: DocumentTextIndexRecord[],
  query: string,
  limit = 40
): PdfSearchHit[] {
  const allHits: PdfSearchHit[] = [];
  for (const rec of records) {
    const docHits = searchIndexedPages(rec.pages, query, {
      docId: rec.docId,
      docName: rec.docName,
      limit: 12,
    });
    allHits.push(...docHits);
  }
  return allHits
    .sort((a, b) => b.score - a.score || a.page - b.page)
    .slice(0, Math.max(1, limit));
}

export function selectRelevantPagesFromRecord(
  record: DocumentTextIndexRecord,
  query: string,
  options: { maxPages?: number; maxChars?: number; focusPage?: number | null } = {}
): ReturnType<typeof selectRelevantPdfPages> {
  const rawPages: PdfPageText[] = record.pages.map((p) => ({
    page: p.page,
    text: p.text,
  }));
  return selectRelevantPdfPages(rawPages, query, {
    maxPages: options.maxPages ?? 8,
    maxChars: options.maxChars ?? 22000,
    focusPage: options.focusPage ?? undefined,
  });
}

export async function saveDocumentIndex(record: DocumentTextIndexRecord): Promise<void> {
  memoryIndexStore.set(record.docId, record);
  if (!hasIndexedDb()) return;
  try {
    const db = await openIndexDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(INDEX_STORE, 'readwrite');
      tx.objectStore(INDEX_STORE).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed saving PDF index'));
    });
    db.close();
  } catch {
    // Keep memory copy even if IDB quota fails
  }
}

export async function getDocumentIndex(docId: string): Promise<DocumentTextIndexRecord | null> {
  if (!docId) return null;
  if (!hasIndexedDb()) {
    return memoryIndexStore.get(docId) ?? null;
  }
  try {
    const db = await openIndexDb();
    const record = await new Promise<DocumentTextIndexRecord | null>((resolve) => {
      const tx = db.transaction(INDEX_STORE, 'readonly');
      const req = tx.objectStore(INDEX_STORE).get(docId);
      req.onsuccess = () => resolve((req.result as DocumentTextIndexRecord) ?? null);
      req.onerror = () => resolve(null);
    });
    db.close();
    if (record) memoryIndexStore.set(docId, record);
    return record ?? memoryIndexStore.get(docId) ?? null;
  } catch {
    return memoryIndexStore.get(docId) ?? null;
  }
}

export async function getAllDocumentIndexes(): Promise<DocumentTextIndexRecord[]> {
  if (!hasIndexedDb()) {
    return Array.from(memoryIndexStore.values());
  }
  try {
    const db = await openIndexDb();
    const rows = await new Promise<DocumentTextIndexRecord[]>((resolve) => {
      const tx = db.transaction(INDEX_STORE, 'readonly');
      const req = tx.objectStore(INDEX_STORE).getAll();
      req.onsuccess = () =>
        resolve(Array.isArray(req.result) ? (req.result as DocumentTextIndexRecord[]) : []);
      req.onerror = () => resolve([]);
    });
    db.close();
    for (const r of rows) {
      memoryIndexStore.set(r.docId, r);
    }
    return rows;
  } catch {
    return Array.from(memoryIndexStore.values());
  }
}

export async function deleteDocumentIndexLocal(docId: string): Promise<void> {
  memoryIndexStore.delete(docId);
  if (!hasIndexedDb()) return;
  try {
    const db = await openIndexDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(INDEX_STORE, 'readwrite');
      tx.objectStore(INDEX_STORE).delete(docId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    db.close();
  } catch {
    // ignore
  }
}

export async function clearAllDocumentIndexes(): Promise<void> {
  memoryIndexStore.clear();
  if (!hasIndexedDb()) return;
  try {
    const db = await openIndexDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(INDEX_STORE, 'readwrite');
      tx.objectStore(INDEX_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    db.close();
  } catch {
    // ignore
  }
}

function yieldToMainThread(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

export async function indexDocumentInBackground(params: {
  doc: Pick<DocumentMeta, 'id' | 'name' | 'contentHash' | 'pageCount'>;
  buffer: ArrayBuffer;
  onProgress?: (progress: PdfIndexProgress) => void;
  force?: boolean;
}): Promise<DocumentTextIndexRecord | null> {
  const { doc, buffer, onProgress, force = false } = params;
  if (!force) {
    const existing = await getDocumentIndex(doc.id);
    if (existing && existing.contentHash === doc.contentHash && existing.pages.length > 0) {
      return existing;
    }
  }

  type MinimalLoadingTask = {
    promise: Promise<{
      numPages: number;
      getPage: (n: number) => Promise<{ getTextContent: () => Promise<{ items: unknown[] }> }>;
    }>;
    destroy: () => Promise<void>;
  };
  let loadingTask: MinimalLoadingTask | null = null;
  try {
    const { createPdfLoadingTask } = await import('./pdfEngine.ts');
    loadingTask = createPdfLoadingTask(buffer.slice(0)) as unknown as MinimalLoadingTask;
    const pdf = await loadingTask.promise;
    const total = Math.max(1, pdf.numPages || doc.pageCount || 1);
    const extracted: PdfPageText[] = [];

    for (let pageNum = 1; pageNum <= total; pageNum += 1) {
      onProgress?.({
        active: true,
        docId: doc.id,
        docName: doc.name,
        current: pageNum,
        total,
      });
      try {
        const page = await pdf.getPage(pageNum);
        const content = await page.getTextContent();
        const text = formatPdfTextItemsToLines(
          content.items as Array<{
            str?: string;
            transform?: number[];
            hasEOL?: boolean;
          }>
        );
        extracted.push({ page: pageNum, text });
      } catch {
        extracted.push({ page: pageNum, text: '' });
      }
      // Keep UI responsive during background indexing
      await yieldToMainThread();
    }

    const record: DocumentTextIndexRecord = {
      docId: doc.id,
      docName: doc.name,
      contentHash: doc.contentHash,
      pageCount: total,
      pages: buildNormalizedPageEntries(extracted),
      indexedAt: new Date().toISOString(),
    };
    await saveDocumentIndex(record);
    onProgress?.({
      active: false,
      docId: doc.id,
      docName: doc.name,
      current: total,
      total,
    });
    return record;
  } catch {
    onProgress?.({
      active: false,
      docId: doc.id,
      docName: doc.name,
      current: 0,
      total: doc.pageCount || 1,
    });
    return null;
  } finally {
    if (loadingTask) {
      await loadingTask.destroy().catch(() => {});
    }
  }
}

export async function rebuildAllDocumentIndexes(params: {
  docs: DocumentMeta[];
  getBytes: (contentHash: string) => Promise<ArrayBuffer | null>;
  onProgress?: (progress: PdfIndexProgress) => void;
}): Promise<number> {
  const { docs, getBytes, onProgress } = params;
  await clearAllDocumentIndexes();
  let indexedCount = 0;
  for (let i = 0; i < docs.length; i += 1) {
    const doc = docs[i];
    const bytes = await getBytes(doc.contentHash).catch(() => null);
    if (!bytes) continue;
    const saved = await indexDocumentInBackground({
      doc,
      buffer: bytes,
      force: true,
      onProgress: (p) =>
        onProgress?.({
          ...p,
          completedDocs: i,
          totalDocs: docs.length,
        }),
    });
    if (saved) indexedCount += 1;
  }
  onProgress?.({
    active: false,
    docId: '',
    docName: '',
    current: 0,
    total: 0,
    completedDocs: docs.length,
    totalDocs: docs.length,
  });
  return indexedCount;
}
