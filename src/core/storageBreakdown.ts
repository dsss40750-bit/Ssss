import type { DocumentMeta } from '../contract/types.ts';
import { getAllEntities, getLocalStorageUsageSummary, openLocalDb } from './db.ts';
import { getAllDocumentIndexes } from './localPdfIndex.ts';

export interface StorageFileEntry {
  id: string;
  name: string;
  sizeBytes: number;
}

export interface StorageBreakdown {
  pdfBytes: number;
  indexBytes: number;
  mediaBytes: number;
  dbRecordsBytes: number;
  totalBytes: number;
  quotaBytes: number | null;
  topFiles: StorageFileEntry[];
  docsCount: number;
  indexDocsCount: number;
  mediaCount: number;
  entitiesCount: number;
}

export interface SafetyBackupMeta {
  savedAt: string;
  reason: 'before_import' | 'before_clear';
  sizeBytes: number;
  truncatedToMetadata: boolean;
}

const SAFETY_BACKUP_KEY = 'smax_safety_backup_snapshot_v1';
const SAFETY_BACKUP_META_KEY = 'smax_safety_backup_meta_v1';
const MAX_LOCAL_SAFETY_BYTES = 1_200_000;

export function computeStorageBreakdown(params: {
  pdfBytes: number;
  indexBytes: number;
  mediaBytes: number;
  dbRecordsBytes: number;
  quotaBytes: number | null;
  files: StorageFileEntry[];
  docsCount?: number;
  indexDocsCount?: number;
  mediaCount?: number;
  entitiesCount?: number;
}): StorageBreakdown {
  const pdfBytes = Math.max(0, Math.round(params.pdfBytes || 0));
  const indexBytes = Math.max(0, Math.round(params.indexBytes || 0));
  const mediaBytes = Math.max(0, Math.round(params.mediaBytes || 0));
  const dbRecordsBytes = Math.max(0, Math.round(params.dbRecordsBytes || 0));
  const totalBytes = pdfBytes + indexBytes + mediaBytes + dbRecordsBytes;

  const topFiles = [...params.files]
    .filter((f) => Number.isFinite(f.sizeBytes) && f.sizeBytes > 0)
    .sort((a, b) => b.sizeBytes - a.sizeBytes)
    .slice(0, 5);

  return {
    pdfBytes,
    indexBytes,
    mediaBytes,
    dbRecordsBytes,
    totalBytes,
    quotaBytes: params.quotaBytes,
    topFiles,
    docsCount: params.docsCount ?? params.files.length,
    indexDocsCount: params.indexDocsCount ?? 0,
    mediaCount: params.mediaCount ?? 0,
    entitiesCount: params.entitiesCount ?? 0,
  };
}

export async function loadFullStorageBreakdown(): Promise<StorageBreakdown> {
  const [summary, indexes, docs] = await Promise.all([
    getLocalStorageUsageSummary(),
    getAllDocumentIndexes().catch(() => []),
    getAllEntities<DocumentMeta>('documents', false).catch(() => []),
  ]);

  let indexBytes = 0;
  for (const idx of indexes) {
    try {
      indexBytes += JSON.stringify(idx).length;
    } catch {
      // ignore
    }
  }

  // Read individual pdf_files sizes keyed by contentHash
  const sizeByHash = new Map<string, number>();
  try {
    const db = await openLocalDb();
    const tx = db.transaction('pdf_files', 'readonly');
    const rows = await new Promise<Array<{ contentHash?: string; bytes?: ArrayBuffer | Uint8Array }>>(
      (resolve) => {
        const req = tx.objectStore('pdf_files').getAll();
        req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
        req.onerror = () => resolve([]);
      }
    );
    for (const r of rows) {
      if (r.contentHash && r.bytes) {
        sizeByHash.set(r.contentHash, r.bytes.byteLength);
      }
    }
  } catch {
    // ignore
  }

  const files: StorageFileEntry[] = docs
    .filter((d) => !d.deletedAt)
    .map((d) => ({
      id: d.id,
      name: d.name,
      sizeBytes: sizeByHash.get(d.contentHash) ?? d.size ?? 0,
    }));

  const dbRecordsBytes = summary.entitiesCount * 512;

  return computeStorageBreakdown({
    pdfBytes: summary.pdfBytes,
    indexBytes,
    mediaBytes: summary.mediaBytes,
    dbRecordsBytes,
    quotaBytes: summary.quotaBytes,
    files,
    docsCount: summary.docsCount,
    indexDocsCount: indexes.length,
    mediaCount: summary.mediaCount,
    entitiesCount: summary.entitiesCount,
  });
}

export async function saveSafetyBackupSnapshot(
  reason: SafetyBackupMeta['reason'],
  exportJsonFn: () => Promise<string>
): Promise<SafetyBackupMeta | null> {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = await exportJsonFn();
    let truncatedToMetadata = false;
    let payloadToStore = raw;

    if (raw.length > MAX_LOCAL_SAFETY_BYTES) {
      // Save structured metadata/settings without massive binary base64 blobs
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      const light: Record<string, unknown> = { ...parsed };
      delete light.pdfBlobs;
      delete light.mediaBlobs;
      delete light.pinMedia;
      payloadToStore = JSON.stringify(light);
      truncatedToMetadata = true;
    }

    localStorage.setItem(SAFETY_BACKUP_KEY, payloadToStore);
    const meta: SafetyBackupMeta = {
      savedAt: new Date().toISOString(),
      reason,
      sizeBytes: payloadToStore.length,
      truncatedToMetadata,
    };
    localStorage.setItem(SAFETY_BACKUP_META_KEY, JSON.stringify(meta));
    return meta;
  } catch {
    return null;
  }
}

export function loadSafetyBackupMeta(): SafetyBackupMeta | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(SAFETY_BACKUP_META_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SafetyBackupMeta>;
    if (!parsed.savedAt || !parsed.reason) return null;
    return {
      savedAt: parsed.savedAt,
      reason: parsed.reason,
      sizeBytes: Number(parsed.sizeBytes) || 0,
      truncatedToMetadata: Boolean(parsed.truncatedToMetadata),
    };
  } catch {
    return null;
  }
}

export async function clearAppCaches(): Promise<number> {
  let clearedCount = 0;
  try {
    const { clearAllDocumentIndexes } = await import('./localPdfIndex.ts');
    await clearAllDocumentIndexes();
    clearedCount += 1;
  } catch {
    // ignore
  }
  try {
    if (typeof caches !== 'undefined') {
      const names = await caches.keys();
      for (const name of names) {
        const isProtectedOfflineCache =
          name.startsWith('smax-shell-') ||
          name.startsWith('smax-runtime-') ||
          name.startsWith('smax-fonts-') ||
          name.startsWith('smax-pdfjs-') ||
          name.startsWith('smax-bergamot-') ||
          name.startsWith('smax-neural-') ||
          name.startsWith('smax-transformers-runtime-');
        if (!isProtectedOfflineCache && /thumb|temp|legacy/i.test(name)) {
          await caches.delete(name);
          clearedCount += 1;
        }
      }
    }
  } catch {
    // ignore
  }
  return clearedCount;
}
