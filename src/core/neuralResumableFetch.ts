/**
 * O(1) IndexedDB-backed resumable HTTP Range fetch wrapper used inside the neural translation worker.
 * - Stores metadata in `meta` and each ~1 MB chunk independently in `chunks` (keyed by [url, index]),
 *   so flushing a 500 MB file is strictly O(N) disk I/O and keeps peak RAM low on mobile phones.
 * - Automatically retries transient network drops, HTTP 5xx/429, and 25s stream stalls with exponential backoff.
 * - Deletes temporary partial chunks immediately after completing each file so storage is never doubled.
 */

import {
  DEFAULT_STALL_TIMEOUT_MS,
  MAX_FILE_RETRY_ATTEMPTS,
  PARTIAL_FLUSH_BYTES,
  buildResumeHeaders,
  computeRetryDelayMs,
  parseContentRangeTotal,
  shouldRetryStatusOrError,
  shouldUseResumableDownload,
  toArabicDownloadError,
} from './neuralDownloadResilience.ts';

const PARTIAL_DB_NAME = 'smax_neural_partial_downloads_v2';
const META_STORE = 'meta';
const CHUNKS_STORE = 'chunks';

interface PartialMetaRecord {
  url: string;
  loadedBytes: number;
  totalBytes: number;
  chunkCount: number;
  contentType: string;
  etag: string | null;
  updatedAt: number;
}

interface PartialChunkRecord {
  url: string;
  index: number;
  data: Uint8Array;
}

function openPartialDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(PARTIAL_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(META_STORE)) {
          db.createObjectStore(META_STORE, { keyPath: 'url' });
        }
        if (!db.objectStoreNames.contains(CHUNKS_STORE)) {
          const store = db.createObjectStore(CHUNKS_STORE, { keyPath: ['url', 'index'] });
          store.createIndex('by_url', 'url', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readPartialMeta(url: string): Promise<PartialMetaRecord | null> {
  const db = await openPartialDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(META_STORE, 'readonly');
      const req = tx.objectStore(META_STORE).get(url);
      req.onsuccess = () => {
        const val = req.result as PartialMetaRecord | undefined;
        db.close();
        if (val && typeof val.loadedBytes === 'number' && typeof val.chunkCount === 'number') {
          resolve(val);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

async function appendPartialChunk(
  meta: PartialMetaRecord,
  chunkBytes: Uint8Array
): Promise<boolean> {
  const db = await openPartialDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction([META_STORE, CHUNKS_STORE], 'readwrite');
      const chunkRec: PartialChunkRecord = {
        url: meta.url,
        index: meta.chunkCount,
        data: chunkBytes,
      };
      tx.objectStore(CHUNKS_STORE).put(chunkRec);
      const nextMeta: PartialMetaRecord = {
        ...meta,
        chunkCount: meta.chunkCount + 1,
        loadedBytes: meta.loadedBytes + chunkBytes.byteLength,
        updatedAt: Date.now(),
      };
      tx.objectStore(META_STORE).put(nextMeta);
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
      tx.onabort = () => {
        db.close();
        resolve(false);
      };
    } catch {
      db.close();
      resolve(false);
    }
  });
}

async function readAllPartialBlobParts(url: string, contentType: string): Promise<Blob | null> {
  const db = await openPartialDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(CHUNKS_STORE, 'readonly');
      const index = tx.objectStore(CHUNKS_STORE).index('by_url');
      const req = index.getAll(IDBKeyRange.only(url));
      req.onsuccess = () => {
        const rows = ((req.result as PartialChunkRecord[]) || []).sort((a, b) => a.index - b.index);
        db.close();
        if (rows.length === 0) {
          resolve(null);
          return;
        }
        const parts = rows.map((r) => r.data as unknown as BlobPart);
        resolve(new Blob(parts, { type: contentType || 'application/octet-stream' }));
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

async function deletePartialForUrl(url: string): Promise<void> {
  const db = await openPartialDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction([META_STORE, CHUNKS_STORE], 'readwrite');
      tx.objectStore(META_STORE).delete(url);
      const chunkStore = tx.objectStore(CHUNKS_STORE);
      const idx = chunkStore.index('by_url');
      const cursorReq = idx.openKeyCursor(IDBKeyRange.only(url));
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (cursor) {
          chunkStore.delete(cursor.primaryKey);
          cursor.continue();
        }
      };
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function getPartialBytesForModel(modelId: string): Promise<number> {
  const db = await openPartialDb();
  if (!db) return 0;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(META_STORE, 'readonly');
      const req = tx.objectStore(META_STORE).getAll();
      req.onsuccess = () => {
        const rows = (req.result as PartialMetaRecord[]) || [];
        let sum = 0;
        for (const row of rows) {
          if (row && typeof row.url === 'string' && row.url.includes(modelId)) {
            sum += Math.max(0, Number(row.loadedBytes) || 0);
          }
        }
        db.close();
        resolve(sum);
      };
      req.onerror = () => {
        db.close();
        resolve(0);
      };
    } catch {
      db.close();
      resolve(0);
    }
  });
}

export async function getTotalPartialBytes(): Promise<number> {
  const db = await openPartialDb();
  if (!db) return 0;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(META_STORE, 'readonly');
      const req = tx.objectStore(META_STORE).getAll();
      req.onsuccess = () => {
        const rows = (req.result as PartialMetaRecord[]) || [];
        let sum = 0;
        for (const row of rows) {
          if (row && typeof row.loadedBytes === 'number') {
            sum += Math.max(0, Number(row.loadedBytes) || 0);
          }
        }
        db.close();
        resolve(sum);
      };
      req.onerror = () => {
        db.close();
        resolve(0);
      };
    } catch {
      db.close();
      resolve(0);
    }
  });
}

export async function clearPartialDownloadsForModel(modelKey: string): Promise<void> {
  const db = await openPartialDb();
  if (!db) return;
  const urlsToDelete = await new Promise<string[]>((resolve) => {
    try {
      const tx = db.transaction(META_STORE, 'readonly');
      const req = tx.objectStore(META_STORE).getAllKeys();
      req.onsuccess = () => {
        const keys = (req.result as string[]) || [];
        db.close();
        resolve(keys.filter((k) => typeof k === 'string' && k.includes(modelKey)));
      };
      req.onerror = () => {
        db.close();
        resolve([]);
      };
    } catch {
      db.close();
      resolve([]);
    }
  });

  if (urlsToDelete.length === 0) return;
  await Promise.all(urlsToDelete.map((url) => deletePartialForUrl(url)));
}

/**
 * Instantly wipes all partial download metadata and chunks in a single IndexedDB transaction.
 */
export async function clearAllPartialDownloads(): Promise<void> {
  const db = await openPartialDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction([META_STORE, CHUNKS_STORE], 'readwrite');
      tx.objectStore(META_STORE).clear();
      tx.objectStore(CHUNKS_STORE).clear();
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
      tx.onabort = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

/**
 * Deletes the legacy v2 partial downloads DB entry cleanly if unused.
 */
export async function getLegacyPartialBytesForPatterns(patterns: ReadonlyArray<string>): Promise<number> {
  const db = await openPartialDb();
  if (!db) return 0;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(META_STORE, 'readonly');
      const req = tx.objectStore(META_STORE).getAll();
      req.onsuccess = () => {
        const rows = (req.result as PartialMetaRecord[]) || [];
        let sum = 0;
        for (const row of rows) {
          if (
            row &&
            typeof row.url === 'string' &&
            patterns.some((p) => row.url.includes(p))
          ) {
            sum += Math.max(0, Number(row.loadedBytes) || 0);
          }
        }
        db.close();
        resolve(sum);
      };
      req.onerror = () => {
        db.close();
        resolve(0);
      };
    } catch {
      db.close();
      resolve(0);
    }
  });
}

export async function getPartialBytesForUrls(urls: ReadonlyArray<string>): Promise<number> {
  if (urls.length === 0) return 0;
  const urlSet = new Set(urls);
  const db = await openPartialDb();
  if (!db) return 0;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(META_STORE, 'readonly');
      const req = tx.objectStore(META_STORE).getAll();
      req.onsuccess = () => {
        const rows = (req.result as PartialMetaRecord[]) || [];
        let sum = 0;
        for (const row of rows) {
          if (row && typeof row.url === 'string' && urlSet.has(row.url)) {
            sum += Math.max(0, Number(row.loadedBytes) || 0);
          }
        }
        db.close();
        resolve(sum);
      };
      req.onerror = () => {
        db.close();
        resolve(0);
      };
    } catch {
      db.close();
      resolve(0);
    }
  });
}

export async function clearPartialDownloadsForUrls(urls: ReadonlyArray<string>): Promise<void> {
  if (urls.length === 0) return;
  await Promise.all(urls.map((url) => deletePartialForUrl(url)));
}

function concatUint8Arrays(chunks: Uint8Array[]): Uint8Array {
  if (chunks.length === 1) return chunks[0];
  let total = 0;
  for (const c of chunks) total += c.byteLength;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
}

function headersToObject(headers?: HeadersInit): Record<string, string> {
  const out: Record<string, string> = {};
  if (!headers) return out;
  if (headers instanceof Headers) {
    headers.forEach((v, k) => {
      out[k] = v;
    });
  } else if (Array.isArray(headers)) {
    for (const [k, v] of headers) {
      out[k] = v;
    }
  } else {
    Object.assign(out, headers);
  }
  return out;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function extractFilenameFromUrl(url: string): string {
  try {
    const u = new URL(url);
    const parts = u.pathname.split('/').filter(Boolean);
    return decodeURIComponent(parts[parts.length - 1] || '');
  } catch {
    return '';
  }
}

export interface ResilientFetchEvent {
  url: string;
  file: string;
  loadedBytes: number;
  totalBytes: number;
  status: 'progress' | 'retrying';
  attempt?: number;
  maxAttempts?: number;
  retryDelayMs?: number;
}

export function createResilientFetch(
  baseFetch: typeof fetch,
  onEvent?: (ev: ResilientFetchEvent) => void
): typeof fetch {
  return async function resilientFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    const url =
      typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const method = init?.method || (typeof input !== 'string' && !(input instanceof URL) ? input.method : 'GET');
    const baseHeadersObj = headersToObject(
      init?.headers || (typeof input !== 'string' && !(input instanceof URL) ? input.headers : undefined)
    );
    const existingRange = baseHeadersObj.Range || baseHeadersObj.range || null;
    const file = extractFilenameFromUrl(url);

    const externalSignal = init?.signal ?? null;

    // Simple retry wrapper for metadata probes (Range: bytes=0-0) & non-GET requests
    if (!shouldUseResumableDownload(url, method, existingRange)) {
      let lastErr: unknown = null;
      for (let attempt = 1; attempt <= 3; attempt += 1) {
        if (externalSignal?.aborted) {
          throw new DOMException('Aborted', 'AbortError');
        }
        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const onExtAbort = () => controller?.abort(externalSignal?.reason);
        if (externalSignal && controller) {
          externalSignal.addEventListener('abort', onExtAbort, { once: true });
        }
        const timer = controller ? setTimeout(() => controller.abort(), 18_000) : null;
        try {
          const res = await baseFetch(input, {
            ...init,
            signal: controller ? controller.signal : init?.signal,
          });
          if (timer) clearTimeout(timer);
          if (externalSignal) externalSignal.removeEventListener('abort', onExtAbort);
          if (
            res.ok ||
            res.status === 206 ||
            res.status === 404 ||
            res.status === 416 ||
            !shouldRetryStatusOrError({ status: res.status })
          ) {
            return res;
          }
          lastErr = new Error(`HTTP ${res.status}`);
        } catch (err) {
          if (timer) clearTimeout(timer);
          if (externalSignal) externalSignal.removeEventListener('abort', onExtAbort);
          if (externalSignal?.aborted) {
            throw new DOMException('Aborted', 'AbortError');
          }
          lastErr = err;
          if (
            !shouldRetryStatusOrError({
              errorMessage: err instanceof Error ? err.message : String(err),
              isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
            })
          ) {
            break;
          }
        }
        if (attempt < 3) {
          await delay(computeRetryDelayMs(attempt, 1000, 5000));
        }
      }
      throw new Error(toArabicDownloadError(lastErr));
    }

    // Full O(N) chunked resumable download for model files
    let meta = await readPartialMeta(url);
    let lastError: unknown = null;

    for (let attempt = 1; attempt <= MAX_FILE_RETRY_ATTEMPTS; attempt += 1) {
      if (externalSignal?.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }
      const resumeFrom = meta ? meta.loadedBytes : 0;
      const headers = buildResumeHeaders(baseHeadersObj, resumeFrom);
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const onExtAbort = () => controller?.abort(externalSignal?.reason);
      if (externalSignal && controller) {
        externalSignal.addEventListener('abort', onExtAbort, { once: true });
      }
      let stallTimer: ReturnType<typeof setTimeout> | null = null;
      let pendingChunks: Uint8Array[] = [];
      let pendingBytes = 0;

      const resetStallTimer = () => {
        if (stallTimer) clearTimeout(stallTimer);
        if (controller) {
          stallTimer = setTimeout(() => {
            controller.abort(new Error('stall timeout'));
          }, DEFAULT_STALL_TIMEOUT_MS);
        }
      };

      const flushPending = async () => {
        if (!meta || pendingBytes <= 0) return;
        const merged = concatUint8Arrays(pendingChunks);
        const saved = await appendPartialChunk(meta, merged);
        if (saved) {
          meta = {
            ...meta,
            chunkCount: meta.chunkCount + 1,
            loadedBytes: meta.loadedBytes + merged.byteLength,
            updatedAt: Date.now(),
          };
          pendingChunks = [];
          pendingBytes = 0;
        }
      };

      try {
        resetStallTimer();
        const res = await baseFetch(url, {
          ...init,
          method: 'GET',
          headers,
          signal: controller ? controller.signal : init?.signal,
        });

        // Complete file already stored in IndexedDB chunks
        if (res.status === 416 && meta && meta.chunkCount > 0 && meta.loadedBytes > 0) {
          if (stallTimer) clearTimeout(stallTimer);
          const blob = await readAllPartialBlobParts(url, meta.contentType);
          if (blob && blob.size > 0) {
            await deletePartialForUrl(url);
            return new Response(blob, {
              status: 200,
              headers: {
                'Content-Type': meta.contentType || 'application/octet-stream',
                'Content-Length': String(blob.size),
              },
            });
          }
          await deletePartialForUrl(url);
          meta = null;
          throw new Error('Incomplete body stream');
        }

        if (!res.ok && res.status !== 206) {
          if (stallTimer) clearTimeout(stallTimer);
          throw new Error(`HTTP ${res.status}`);
        }

        const respEtag = res.headers.get('etag');
        const contentType = res.headers.get('content-type') || meta?.contentType || 'application/octet-stream';
        const contentRange = parseContentRangeTotal(res.headers.get('content-range'));
        const contentLength = Number(res.headers.get('content-length') || 0);

        const canAppend =
          res.status === 206 &&
          meta !== null &&
          contentRange.start === meta.loadedBytes &&
          (!meta.etag || !respEtag || meta.etag === respEtag);

        if (!canAppend) {
          if (meta) {
            await deletePartialForUrl(url);
          }
          meta = {
            url,
            loadedBytes: 0,
            totalBytes:
              contentRange.total ?? (Number.isFinite(contentLength) && contentLength > 0 ? contentLength : 0),
            chunkCount: 0,
            contentType,
            etag: respEtag,
            updatedAt: Date.now(),
          };
        } else if (meta && contentRange.total) {
          meta.totalBytes = contentRange.total;
        }

        const reader = res.body?.getReader();
        if (!reader) {
          const buf = new Uint8Array(await res.arrayBuffer());
          if (stallTimer) clearTimeout(stallTimer);
          await deletePartialForUrl(url);
          return new Response(buf, {
            status: 200,
            headers: {
              'Content-Type': contentType,
              'Content-Length': String(buf.byteLength),
            },
          });
        }

        while (true) {
          resetStallTimer();
          const { done, value } = await reader.read();
          if (done) break;
          if (!value || value.byteLength === 0) continue;

          pendingChunks.push(value);
          pendingBytes += value.byteLength;

          const liveLoaded = (meta?.loadedBytes ?? 0) + pendingBytes;
          onEvent?.({
            url,
            file,
            loadedBytes: liveLoaded,
            totalBytes: meta?.totalBytes ?? 0,
            status: 'progress',
          });

          if (pendingBytes >= PARTIAL_FLUSH_BYTES) {
            await flushPending();
          }
        }

        if (stallTimer) clearTimeout(stallTimer);
        await flushPending();

        if (!meta) {
          throw new Error('Incomplete body stream');
        }
        const totalInMemOrDb = meta.loadedBytes + pendingBytes;
        if (meta.totalBytes > 0 && totalInMemOrDb < meta.totalBytes) {
          throw new Error('Incomplete body stream');
        }

        let blob: Blob | null = null;
        if (meta.chunkCount > 0) {
          const savedBlob = await readAllPartialBlobParts(url, contentType);
          if (savedBlob && pendingBytes > 0) {
            blob = new Blob([savedBlob, ...(pendingChunks as unknown as BlobPart[])], { type: contentType });
          } else {
            blob = savedBlob;
          }
        } else if (pendingChunks.length > 0) {
          blob = new Blob(pendingChunks as unknown as BlobPart[], { type: contentType });
        }

        if (!blob || (meta.totalBytes > 0 && blob.size < meta.totalBytes)) {
          throw new Error('Incomplete body stream');
        }

        await deletePartialForUrl(url);
        if (externalSignal) externalSignal.removeEventListener('abort', onExtAbort);
        return new Response(blob, {
          status: 200,
          headers: {
            'Content-Type': contentType,
            'Content-Length': String(blob.size),
          },
        });
      } catch (err) {
        if (stallTimer) clearTimeout(stallTimer);
        if (externalSignal) externalSignal.removeEventListener('abort', onExtAbort);
        lastError = err;

        await flushPending();

        if (externalSignal?.aborted) {
          throw new DOMException('Aborted', 'AbortError');
        }

        const errMsg = err instanceof Error ? err.message : String(err || '');
        const statusMatch = errMsg.match(/^HTTP (\d{3})$/);
        const status = statusMatch ? Number(statusMatch[1]) : null;
        const canRetry =
          attempt < MAX_FILE_RETRY_ATTEMPTS &&
          shouldRetryStatusOrError({
            status,
            errorMessage: errMsg,
            isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
          });

        if (!canRetry) {
          break;
        }

        const waitMs = computeRetryDelayMs(attempt);
        onEvent?.({
          url,
          file,
          loadedBytes: meta?.loadedBytes ?? 0,
          totalBytes: meta?.totalBytes ?? 0,
          status: 'retrying',
          attempt: attempt + 1,
          maxAttempts: MAX_FILE_RETRY_ATTEMPTS,
          retryDelayMs: waitMs,
        });
        await delay(waitMs);
      }
    }

    throw new Error(toArabicDownloadError(lastError));
  };
}
