import JSZip from 'jszip';
import {
  exportAllLocalJson,
  importAllLocalJson,
  type ExportedTranslationLocalData,
} from './db.ts';
import {
  BERGAMOT_CACHE_NAME,
  NEURAL_PACKS_STORAGE_KEY,
  NEURAL_QUALITY_MODE_STORAGE_KEY,
  getInstalledNeuralPacks,
} from './neuralTranslator.ts';
import { TRANSLATION_MEMORY_STORAGE_KEY } from './offlineTranslator.ts';
import {
  TRANSLATE_ENGINE_PREF_KEY,
  TRANSLATE_LANG_PREF_KEY,
  TRANSLATE_PREFS_EVENT,
} from './pdfLensLayout.ts';

export const PDF_TRANSLATE_HISTORY_KEY = 'smax_pdf_translate_history_v1';

export type BackupCategoryKey =
  | 'workspace'
  | 'planner'
  | 'pdfFiles'
  | 'translationData'
  | 'translationPacks';

export type BackupSelection = Record<BackupCategoryKey, boolean>;

export interface BackupCategoryMeta {
  key: BackupCategoryKey;
  titleAr: string;
  titleEn: string;
  descAr: string;
  descEn: string;
  heavy?: boolean;
}

export const BACKUP_CATEGORIES: ReadonlyArray<BackupCategoryMeta> = [
  {
    key: 'workspace',
    titleAr: 'بيانات التطبيق والإعدادات',
    titleEn: 'App Data & Settings',
    descAr: 'المواد، بيانات المستندات، البطاقات، المحادثات، الإشارات والإعدادات',
    descEn: 'Subjects, document metadata, flashcards, AI chats, bookmarks & settings',
  },
  {
    key: 'planner',
    titleAr: 'الخطة الدراسية والمهام',
    titleEn: 'Study Plan & Tasks',
    descAr: 'الفصول، الخطط، المحاضرات، المهام، الاختبارات وجلسات المذاكرة',
    descEn: 'Semesters, study plans, lectures, tasks, exams & study sessions',
  },
  {
    key: 'pdfFiles',
    titleAr: 'ملفات PDF والملصقات والوسائط',
    titleEn: 'PDF Files, Stickers & Media',
    descAr: 'ملفات الكتب والملخصات نفسها مع الرسومات والملصقات والترجمات المثبتة عليها',
    descEn: 'Raw PDF files, drawings, stickers & pinned translations',
    heavy: true,
  },
  {
    key: 'translationData',
    titleAr: 'ذاكرة وسجل الترجمة',
    titleEn: 'Translation Memory & History',
    descAr: 'الترجمات المحفوظة، سجل الترجمة وتفضيلات اللغة والمحرك',
    descEn: 'Saved translation memory, history & language/engine preferences',
  },
  {
    key: 'translationPacks',
    titleAr: 'حزم الترجمة المنزّلة بدون نت',
    titleEn: 'Downloaded Offline Translation Packs',
    descAr: 'ملفات نماذج Bergamot المنزّلة محلياً (يُحفظ الأرشيف بصيغة ZIP بدون إعادة تنزيل)',
    descEn: 'Downloaded Bergamot offline models (packaged as a binary ZIP archive)',
    heavy: true,
  },
];

export const DEFAULT_EXPORT_SELECTION: BackupSelection = {
  workspace: true,
  planner: true,
  pdfFiles: true,
  translationData: true,
  translationPacks: false,
};

export interface BackupPackEntryManifest {
  url: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
}

export interface BackupCategorySummary {
  present: boolean;
  count: number;
  bytes: number;
}

export interface BackupArchiveManifest {
  format: 'smax-backup-v4' | 'smax-full-backup-v3' | 'legacy';
  exportedAt: string | null;
  categories: Record<BackupCategoryKey, BackupCategorySummary>;
  packEntries?: BackupPackEntryManifest[];
  neuralPackIds?: string[];
  isZip: boolean;
}

export interface InspectedBackupFile {
  file: File;
  manifest: BackupArchiveManifest;
  rawJson: string;
  zip?: JSZip;
}

export interface InstalledPacksStorageInfo {
  packCount: number;
  entryCount: number;
  totalBytes: number;
  packIds: string[];
}

export interface SelectiveRestoreResult {
  importedCount: number;
  pdfCount: number;
  mediaCount: number;
  pinsCount: number;
  plannerCount: number;
  translationDataRestored: boolean;
  packEntriesRestored: number;
}

export function isAnyCategorySelected(selection: BackupSelection): boolean {
  return BACKUP_CATEGORIES.some((cat) => Boolean(selection[cat.key]));
}

export function formatBackupBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(mb >= 100 ? 0 : 1)} MB`;
}

export function createSelectionFromManifest(manifest: BackupArchiveManifest): BackupSelection {
  return {
    workspace: manifest.categories.workspace.present,
    planner: manifest.categories.planner.present,
    pdfFiles: manifest.categories.pdfFiles.present,
    translationData: manifest.categories.translationData.present,
    translationPacks: manifest.categories.translationPacks.present,
  };
}

function arrayLen(value: unknown): number {
  return Array.isArray(value) ? value.length : 0;
}

function plannerCountOf(plannerData: unknown): number {
  if (!plannerData || typeof plannerData !== 'object') return 0;
  const obj = plannerData as { plans?: unknown[]; events?: unknown[] };
  const plans = Array.isArray(obj.plans) ? obj.plans : [];
  const events = Array.isArray(obj.events) ? obj.events : [];
  const lectures = plans.reduce<number>((sum, p) => {
    const lecs = (p as { lectures?: unknown[] })?.lectures;
    return sum + (Array.isArray(lecs) ? lecs.length : 0);
  }, 0);
  return plans.length + lectures + events.length;
}

/**
 * Pure helper: inspects a parsed backup JSON payload and summarizes each category.
 * Supports both legacy `smax-full-backup-v3` and selective `smax-backup-v4` formats.
 */
export function summarizeBackupPayload(
  parsed: Record<string, unknown>,
  options?: {
    isZip?: boolean;
    packEntries?: BackupPackEntryManifest[];
    neuralPackIds?: string[];
  }
): BackupArchiveManifest {
  const rawData =
    parsed.data && typeof parsed.data === 'object'
      ? (parsed.data as Record<string, unknown>)
      : {};
  const explicitCats =
    parsed.categories && typeof parsed.categories === 'object'
      ? (parsed.categories as Partial<Record<BackupCategoryKey, boolean>>)
      : null;

  const workspaceCount =
    arrayLen(rawData.subjects) +
    arrayLen(rawData.documents) +
    arrayLen(rawData.flashcards) +
    arrayLen(rawData.aiConversations) +
    arrayLen(rawData.readingStates) +
    arrayLen(rawData.annotations) +
    arrayLen(rawData.bookmarks);

  const plannerCount =
    arrayLen(rawData.semesters) +
    arrayLen(rawData.studyPlans) +
    arrayLen(rawData.lectures) +
    arrayLen(rawData.tasks) +
    arrayLen(rawData.exams) +
    arrayLen(rawData.sessions) +
    plannerCountOf(rawData.plannerData);

  const pdfCount =
    arrayLen(rawData.pdfFiles) +
    arrayLen(rawData.mediaBlobs) +
    arrayLen(rawData.pdfAnnotations) +
    arrayLen(rawData.pdfPinMedia);

  const td =
    rawData.translationData && typeof rawData.translationData === 'object'
      ? (rawData.translationData as ExportedTranslationLocalData)
      : null;
  let translationDataCount = 0;
  if (td) {
    if (td.memoryRaw) {
      try {
        const mem = JSON.parse(td.memoryRaw) as unknown;
        if (mem && typeof mem === 'object') {
          translationDataCount += Object.keys(mem as Record<string, unknown>).length;
        }
      } catch {
        translationDataCount += 1;
      }
    }
    if (td.historyRaw) {
      try {
        const hist = JSON.parse(td.historyRaw) as unknown;
        if (Array.isArray(hist)) translationDataCount += hist.length;
      } catch {
        translationDataCount += 1;
      }
    }
    if (td.enginePref || td.targetLangPref || td.qualityMode) {
      translationDataCount = Math.max(translationDataCount, 1);
    }
  }

  const packEntries = Array.isArray(options?.packEntries) ? options!.packEntries : [];
  const packBytes = packEntries.reduce((sum, entry) => sum + (entry.sizeBytes || 0), 0);

  const rawFormat = typeof parsed.format === 'string' ? parsed.format : '';
  const format: BackupArchiveManifest['format'] =
    rawFormat === 'smax-backup-v4'
      ? 'smax-backup-v4'
      : rawFormat === 'smax-full-backup-v3'
        ? 'smax-full-backup-v3'
        : 'legacy';

  return {
    format,
    exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : null,
    isZip: Boolean(options?.isZip),
    packEntries,
    neuralPackIds: Array.isArray(options?.neuralPackIds) ? options!.neuralPackIds : [],
    categories: {
      workspace: {
        present: Boolean(explicitCats ? explicitCats.workspace : workspaceCount > 0 || parsed.settings),
        count: workspaceCount,
        bytes: 0,
      },
      planner: {
        present: Boolean(explicitCats ? explicitCats.planner : plannerCount > 0),
        count: plannerCount,
        bytes: 0,
      },
      pdfFiles: {
        present: Boolean(explicitCats ? explicitCats.pdfFiles : pdfCount > 0),
        count: pdfCount,
        bytes: 0,
      },
      translationData: {
        present: Boolean(explicitCats ? explicitCats.translationData : translationDataCount > 0),
        count: translationDataCount,
        bytes: 0,
      },
      translationPacks: {
        present: packEntries.length > 0,
        count: Array.isArray(options?.neuralPackIds) && options!.neuralPackIds.length > 0
          ? options!.neuralPackIds.length
          : packEntries.length,
        bytes: packBytes,
      },
    },
  };
}

export function readTranslationLocalData(): ExportedTranslationLocalData | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const memoryRaw = localStorage.getItem(TRANSLATION_MEMORY_STORAGE_KEY);
    const historyRaw = localStorage.getItem(PDF_TRANSLATE_HISTORY_KEY);
    const enginePref = localStorage.getItem(TRANSLATE_ENGINE_PREF_KEY);
    const targetLangPref = localStorage.getItem(TRANSLATE_LANG_PREF_KEY);
    const qualityMode = localStorage.getItem(NEURAL_QUALITY_MODE_STORAGE_KEY);

    if (!memoryRaw && !historyRaw && !enginePref && !targetLangPref && !qualityMode) {
      return null;
    }
    return { memoryRaw, historyRaw, enginePref, targetLangPref, qualityMode };
  } catch {
    return null;
  }
}

export function writeTranslationLocalData(data: ExportedTranslationLocalData | null | undefined): boolean {
  if (!data || typeof localStorage === 'undefined') return false;
  let wrote = false;
  try {
    if (typeof data.memoryRaw === 'string' && data.memoryRaw.length > 0) {
      localStorage.setItem(TRANSLATION_MEMORY_STORAGE_KEY, data.memoryRaw);
      wrote = true;
    }
    if (typeof data.historyRaw === 'string' && data.historyRaw.length > 0) {
      localStorage.setItem(PDF_TRANSLATE_HISTORY_KEY, data.historyRaw);
      wrote = true;
    }
    if (data.enginePref === 'ai' || data.enginePref === 'offline') {
      localStorage.setItem(TRANSLATE_ENGINE_PREF_KEY, data.enginePref);
      wrote = true;
    }
    if (data.targetLangPref === 'ar' || data.targetLangPref === 'en') {
      localStorage.setItem(TRANSLATE_LANG_PREF_KEY, data.targetLangPref);
      wrote = true;
    }
    if (data.qualityMode === 'balanced' || data.qualityMode === 'high') {
      localStorage.setItem(NEURAL_QUALITY_MODE_STORAGE_KEY, data.qualityMode);
      wrote = true;
    }
    if (wrote && typeof window !== 'undefined') {
      window.dispatchEvent(new Event(TRANSLATE_PREFS_EVENT));
    }
  } catch {
    // ignore storage quota errors
  }
  return wrote;
}

export async function getInstalledTranslationPacksStorageInfo(): Promise<InstalledPacksStorageInfo> {
  const empty: InstalledPacksStorageInfo = { packCount: 0, entryCount: 0, totalBytes: 0, packIds: [] };
  if (typeof caches === 'undefined') return empty;
  try {
    const installed = await getInstalledNeuralPacks();
    const names = await caches.keys();
    if (!names.includes(BERGAMOT_CACHE_NAME)) {
      return empty;
    }
    const cache = await caches.open(BERGAMOT_CACHE_NAME);
    const keys = await cache.keys();
    let totalBytes = 0;
    for (const req of keys) {
      const res = await cache.match(req);
      if (!res) continue;
      const cl = Number(res.headers.get('content-length') || '0');
      if (Number.isFinite(cl) && cl > 0) {
        totalBytes += cl;
      } else {
        try {
          const blob = await res.clone().blob();
          totalBytes += blob.size;
        } catch {
          // ignore
        }
      }
    }
    return {
      packCount: installed.size,
      entryCount: keys.length,
      totalBytes,
      packIds: Array.from(installed),
    };
  } catch {
    return empty;
  }
}

export async function createSelectiveBackupFile(
  selection: BackupSelection,
  onProgress?: (labelAr: string, labelEn: string) => void
): Promise<{ blob: Blob; filename: string; includesPacks: boolean; packBytes: number }> {
  if (!isAnyCategorySelected(selection)) {
    throw new Error('اختر عنصراً واحداً على الأقل للنسخ الاحتياطي.');
  }

  const dateStamp = new Date().toISOString().slice(0, 10);
  const translationData = selection.translationData ? readTranslationLocalData() : null;

  onProgress?.('جاري تجهيز البيانات المختارة...', 'Preparing selected data...');
  const rawJson = await exportAllLocalJson(
    {
      workspace: selection.workspace,
      planner: selection.planner,
      pdfFiles: selection.pdfFiles,
      translationData: selection.translationData,
    },
    translationData
  );

  // If offline translation packs are NOT selected, export crisp classic JSON
  if (!selection.translationPacks) {
    return {
      blob: new Blob([rawJson], { type: 'application/json' }),
      filename: `smax_backup_${dateStamp}.json`,
      includesPacks: false,
      packBytes: 0,
    };
  }

  // Otherwise package into a binary ZIP (compression: STORE so big models stay fast & low-RAM)
  const zip = new JSZip();
  zip.file('backup.json', rawJson, { compression: 'DEFLATE', compressionOptions: { level: 3 } });

  const packEntries: BackupPackEntryManifest[] = [];
  let neuralPackIds: string[] = [];
  let totalPackBytes = 0;

  if (typeof caches !== 'undefined') {
    const names = await caches.keys();
    if (names.includes(BERGAMOT_CACHE_NAME)) {
      const installed = await getInstalledNeuralPacks();
      neuralPackIds = Array.from(installed);
      const cache = await caches.open(BERGAMOT_CACHE_NAME);
      const requests = await cache.keys();

      for (let i = 0; i < requests.length; i += 1) {
        const req = requests[i];
        const res = await cache.match(req);
        if (!res) continue;
        onProgress?.(
          `جاري ضم ملفات الترجمة بدون نت (${i + 1}/${requests.length})...`,
          `Bundling offline translation files (${i + 1}/${requests.length})...`
        );
        const buf = await res.arrayBuffer();
        const fileName = `bergamot/entry_${i}.bin`;
        const contentType = res.headers.get('content-type') || 'application/octet-stream';
        zip.file(fileName, buf, { compression: 'STORE' });
        packEntries.push({
          url: req.url,
          fileName,
          contentType,
          sizeBytes: buf.byteLength,
        });
        totalPackBytes += buf.byteLength;
      }
    }
  }

  const parsedBackup = JSON.parse(rawJson) as Record<string, unknown>;
  const manifest = summarizeBackupPayload(parsedBackup, {
    isZip: true,
    packEntries,
    neuralPackIds,
  });
  zip.file('manifest.json', JSON.stringify(manifest, null, 2));

  onProgress?.('جاري إنشاء ملف النسخة الاحتياطية...', 'Creating backup archive...');
  const blob = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
  return {
    blob,
    filename: `smax_backup_${dateStamp}.smaxbackup.zip`,
    includesPacks: packEntries.length > 0,
    packBytes: totalPackBytes,
  };
}

export async function inspectBackupFile(file: File): Promise<InspectedBackupFile> {
  const lowerName = file.name.toLowerCase();
  const looksZip =
    lowerName.endsWith('.zip') ||
    file.type === 'application/zip' ||
    file.type === 'application/x-zip-compressed';

  if (looksZip) {
    const zip = await JSZip.loadAsync(file);
    const backupEntry = zip.file('backup.json');
    if (!backupEntry) {
      throw new Error('أرشيف النسخة الاحتياطية لا يحتوي على backup.json.');
    }
    const rawJson = await backupEntry.async('string');
    const parsed = JSON.parse(rawJson) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object' || !parsed.data || typeof parsed.data !== 'object') {
      throw new Error('محتوى النسخة الاحتياطية غير صالح.');
    }

    let manifestFromZip: Partial<BackupArchiveManifest> | null = null;
    const manifestEntry = zip.file('manifest.json');
    if (manifestEntry) {
      try {
        manifestFromZip = JSON.parse(await manifestEntry.async('string')) as Partial<BackupArchiveManifest>;
      } catch {
        manifestFromZip = null;
      }
    }

    const packEntries = Array.isArray(manifestFromZip?.packEntries)
      ? manifestFromZip!.packEntries
      : [];
    const neuralPackIds = Array.isArray(manifestFromZip?.neuralPackIds)
      ? manifestFromZip!.neuralPackIds
      : [];
    const manifest = summarizeBackupPayload(parsed, {
      isZip: true,
      packEntries,
      neuralPackIds,
    });
    return { file, manifest, rawJson, zip };
  }

  const rawJson = await file.text();
  const parsed = JSON.parse(rawJson) as Record<string, unknown>;
  if (!parsed || typeof parsed !== 'object' || !parsed.data || typeof parsed.data !== 'object') {
    throw new Error('ملف النسخة الاحتياطية غير صالح.');
  }
  const manifest = summarizeBackupPayload(parsed, { isZip: false });
  return { file, manifest, rawJson };
}

export async function restoreBackupFile(
  inspected: InspectedBackupFile,
  selection: BackupSelection,
  onProgress?: (labelAr: string, labelEn: string) => void
): Promise<SelectiveRestoreResult> {
  if (!isAnyCategorySelected(selection)) {
    throw new Error('اختر عنصراً واحداً على الأقل للاستعادة.');
  }

  let importedCount = 0;
  let pdfCount = 0;
  let mediaCount = 0;
  let pinsCount = 0;
  let plannerCount = 0;

  if (selection.workspace || selection.planner || selection.pdfFiles) {
    onProgress?.('جاري استعادة البيانات المختارة...', 'Restoring selected data...');
    const res = await importAllLocalJson(inspected.rawJson, {
      workspace: selection.workspace,
      planner: selection.planner,
      pdfFiles: selection.pdfFiles,
    });
    importedCount = res.importedCount;
    pdfCount = res.pdfCount;
    mediaCount = res.mediaCount;
    pinsCount = res.pinsCount;
    plannerCount = res.plannerCount;
  }

  let translationDataRestored = false;
  if (selection.translationData) {
    try {
      const parsed = JSON.parse(inspected.rawJson) as {
        data?: { translationData?: ExportedTranslationLocalData | null };
      };
      translationDataRestored = writeTranslationLocalData(parsed?.data?.translationData);
    } catch {
      translationDataRestored = false;
    }
  }

  let packEntriesRestored = 0;
  if (
    selection.translationPacks &&
    inspected.zip &&
    Array.isArray(inspected.manifest.packEntries) &&
    inspected.manifest.packEntries.length > 0 &&
    typeof caches !== 'undefined'
  ) {
    const cache = await caches.open(BERGAMOT_CACHE_NAME);
    const entries = inspected.manifest.packEntries;
    for (let i = 0; i < entries.length; i += 1) {
      const entry = entries[i];
      const zipEntry = inspected.zip.file(entry.fileName);
      if (!zipEntry || !entry.url) continue;
      onProgress?.(
        `جاري استعادة حزمة الترجمة بدون نت (${i + 1}/${entries.length})...`,
        `Restoring offline translation pack (${i + 1}/${entries.length})...`
      );
      const buf = await zipEntry.async('arraybuffer');
      const headers = new Headers({
        'content-type': entry.contentType || 'application/octet-stream',
        'content-length': String(buf.byteLength),
      });
      await cache.put(entry.url, new Response(buf, { status: 200, headers }));
      packEntriesRestored += 1;
    }
    if (Array.isArray(inspected.manifest.neuralPackIds) && inspected.manifest.neuralPackIds.length > 0) {
      try {
        localStorage.setItem(
          NEURAL_PACKS_STORAGE_KEY,
          JSON.stringify(inspected.manifest.neuralPackIds)
        );
      } catch {
        // ignore storage errors
      }
    }
    // Re-verify against real Cache Storage
    await getInstalledNeuralPacks();
  }

  return {
    importedCount,
    pdfCount,
    mediaCount,
    pinsCount,
    plannerCount,
    translationDataRestored,
    packEntriesRestored,
  };
}
