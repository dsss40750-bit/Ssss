/**
 * Pure resilience helpers for large offline neural translation pack downloads.
 * Zero DOM or IndexedDB dependencies so every rule is unit-tested via node:test.
 */

export const MAX_FILE_RETRY_ATTEMPTS = 5;
export const DEFAULT_RETRY_BASE_MS = 1500;
export const DEFAULT_RETRY_MAX_MS = 12_000;
export const DEFAULT_STALL_TIMEOUT_MS = 25_000;
export const PARTIAL_FLUSH_BYTES = 1024 * 1024; // Flush every 1 MB to survive tab crashes / power loss

export interface StorageBudgetResult {
  ok: boolean;
  requiredBytes: number;
  availableBytes: number | null;
  freeMb: number | null;
  shortageMb: number;
  messageAr: string | null;
}

/**
 * Checks whether the device has enough free browser storage for a neural pack
 * including a 15% safety margin (minimum +50 MB) to prevent mid-download QuotaExceededError.
 */
export function evaluateStorageBudget(params: {
  requiredMb: number;
  quotaBytes?: number | null;
  usageBytes?: number | null;
}): StorageBudgetResult {
  const safeRequiredMb = Math.max(1, Number(params.requiredMb) || 0);
  const marginMb = Math.max(50, Math.ceil(safeRequiredMb * 0.15));
  const totalNeededMb = safeRequiredMb + marginMb;
  const requiredBytes = totalNeededMb * 1024 * 1024;

  const quota = typeof params.quotaBytes === 'number' && Number.isFinite(params.quotaBytes) ? params.quotaBytes : null;
  const usage = typeof params.usageBytes === 'number' && Number.isFinite(params.usageBytes) ? Math.max(0, params.usageBytes) : 0;

  if (quota === null || quota <= 0) {
    return {
      ok: true,
      requiredBytes,
      availableBytes: null,
      freeMb: null,
      shortageMb: 0,
      messageAr: null,
    };
  }

  const availableBytes = Math.max(0, quota - usage);
  const freeMb = Math.floor(availableBytes / (1024 * 1024));
  if (availableBytes >= requiredBytes) {
    return {
      ok: true,
      requiredBytes,
      availableBytes,
      freeMb,
      shortageMb: 0,
      messageAr: null,
    };
  }

  const shortageMb = Math.max(1, Math.ceil((requiredBytes - availableBytes) / (1024 * 1024)));
  return {
    ok: false,
    requiredBytes,
    availableBytes,
    freeMb,
    shortageMb,
    messageAr: `المساحة المتاحة على جهازك (${freeMb} ميغابايت) غير كافية لتنزيل هذه الحزمة بأمان (تحتاج نحو ${totalNeededMb} ميغابايت مع هامش أمان). فرّغ نحو ${shortageMb} ميغابايت ثم أعد المحاولة.`,
  };
}

/**
 * Exponential retry delay capped so recovery feels responsive on flaky mobile connections.
 */
export function computeRetryDelayMs(
  attempt: number,
  baseMs = DEFAULT_RETRY_BASE_MS,
  maxMs = DEFAULT_RETRY_MAX_MS
): number {
  const safeAttempt = Math.max(1, Math.floor(attempt));
  const delay = baseMs * Math.pow(2, safeAttempt - 1);
  return Math.max(baseMs, Math.min(maxMs, Math.round(delay)));
}

/**
 * Classifies whether an HTTP status code or runtime error is transient and worth retrying.
 */
export function shouldRetryStatusOrError(params: {
  status?: number | null;
  errorMessage?: string | null;
  isOnline?: boolean;
}): boolean {
  if (params.isOnline === false) return true;

  const status = typeof params.status === 'number' ? params.status : null;
  if (status !== null) {
    if (status === 408 || status === 425 || status === 429) return true;
    if (status >= 500 && status <= 599) return true;
    if (status >= 400 && status < 500) return false;
  }

  const msg = String(params.errorMessage || '').toLowerCase();
  if (!msg) return true;

  // Permanent failures must never loop retries
  if (
    msg.includes('quotaexceeded') ||
    msg.includes('quota') ||
    msg.includes('not enough space') ||
    msg.includes('invalid configuration') ||
    msg.includes('unauthorized') ||
    msg.includes('forbidden') ||
    msg.includes('404')
  ) {
    return false;
  }

  return (
    msg.includes('fetch') ||
    msg.includes('network') ||
    msg.includes('timeout') ||
    msg.includes('stall') ||
    msg.includes('abort') ||
    msg.includes('disconnect') ||
    msg.includes('connection') ||
    msg.includes('reset') ||
    msg.includes('econn') ||
    msg.includes('failed') ||
    msg.includes('body stream')
  );
}

/**
 * Parses an HTTP Content-Range header such as "bytes 1024-2047/8192" or "bytes *\/8192".
 */
export function parseContentRangeTotal(
  headerValue: string | null | undefined
): { start: number | null; end: number | null; total: number | null } {
  const raw = String(headerValue || '').trim();
  if (!raw) return { start: null, end: null, total: null };

  const match = raw.match(/^bytes\s+(?:(\d+)-(\d+)|\*)\/(\d+|\*)$/i);
  if (!match) return { start: null, end: null, total: null };

  const start = match[1] !== undefined ? Number(match[1]) : null;
  const end = match[2] !== undefined ? Number(match[2]) : null;
  const total = match[3] !== '*' ? Number(match[3]) : null;

  return {
    start: start !== null && Number.isFinite(start) ? start : null,
    end: end !== null && Number.isFinite(end) ? end : null,
    total: total !== null && Number.isFinite(total) ? total : null,
  };
}

/**
 * Only applies chunked Range-resume streaming to plain GET HTTPS/HTTP file fetches
 * that do not already carry an explicit Range header (keeps metadata probes fast).
 */
export function shouldUseResumableDownload(
  url: string,
  method: string | undefined,
  existingRangeHeader: string | null | undefined
): boolean {
  const normMethod = String(method || 'GET').toUpperCase();
  if (normMethod !== 'GET') return false;
  if (existingRangeHeader && existingRangeHeader.trim()) return false;
  return /^https?:\/\//i.test(String(url || '').trim());
}

/**
 * Adds an HTTP Range header to resume cleanly from the saved byte offset.
 */
export function buildResumeHeaders(
  baseHeaders: Record<string, string>,
  resumeFromByte: number
): Record<string, string> {
  const out = { ...baseHeaders };
  if (Number.isFinite(resumeFromByte) && resumeFromByte > 0) {
    out.Range = `bytes=${Math.floor(resumeFromByte)}-`;
  }
  return out;
}

export function computeResumedPercent(loadedBytes: number, totalBytes: number): number {
  if (!Number.isFinite(totalBytes) || totalBytes <= 0) return 0;
  const clamped = Math.max(0, Math.min(totalBytes, Number(loadedBytes) || 0));
  return Math.max(0, Math.min(100, Math.round((clamped / totalBytes) * 100)));
}

/**
 * Converts low-level network/storage errors into clear Arabic guidance.
 */
export function toArabicDownloadError(rawError: unknown): string {
  const msg = rawError instanceof Error ? rawError.message : String(rawError || '');
  const lower = msg.toLowerCase();

  // Preserve messages already written in Arabic
  if (/[\u0600-\u06FF]/.test(msg)) {
    return msg;
  }

  if (lower.includes('quotaexceeded') || lower.includes('not enough space') || lower.includes('quota')) {
    return 'امتلت مساحة التخزين المتاحة للمتصفح. فرّغ مساحة على جهازك ثم اضغط «متابعة التنزيل» لإكمال ما تبقّى.';
  }
  if (lower.includes('404') || lower.includes('not found')) {
    return 'تعذّر العثور على أحد ملفات الحزمة على الخادم حالياً. أعد المحاولة بعد قليل أو جرّب الحزمة الأخرى.';
  }
  if (lower.includes('429') || lower.includes('rate limit') || lower.includes('too many')) {
    return 'الخادم مشغول مؤقتاً بكثرة الطلبات. انتظر دقيقة واحدة ثم اضغط «متابعة التنزيل» وسيكمل من حيث توقف.';
  }
  if (lower.includes('timeout') || lower.includes('stall') || lower.includes('abort')) {
    return 'توقف وصول البيانات بسبب ضعف أو بطء الشبكة. تم حفظ الأجزاء المكتملة تلقائياً، اضغط «متابعة التنزيل» للإكمال.';
  }
  if (
    lower.includes('fetch') ||
    lower.includes('network') ||
    lower.includes('disconnect') ||
    lower.includes('offline') ||
    lower.includes('connection')
  ) {
    return 'انقطع الاتصال بالإنترنت أثناء التنزيل. تم حفظ ما تم تنزيله على جهازك، وعند عودة الشبكة اضغط «متابعة التنزيل» ليكمل من نفس النقطة.';
  }

  return 'حدث عائق مؤقت أثناء التنزيل. تم حفظ الأجزاء التي اكتملت تلقائياً، يمكنك الضغط على «متابعة التنزيل» لإكمال الحزمة.';
}
