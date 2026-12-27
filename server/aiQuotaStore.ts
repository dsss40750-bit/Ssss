import fs from 'node:fs';
import path from 'node:path';
import type { AiQuotaStatus } from '../src/core/byokProviders.ts';

export type QuotaBucketKind = 'text' | 'media';

interface DailyBucketCounts {
  text: number;
  media: number;
}

interface QuotaStoreFile {
  version: 1;
  users: Record<string, Record<string, DailyBucketCounts>>;
}

export interface QuotaReservationResult {
  allowed: boolean;
  bucket: QuotaBucketKind;
  date: string;
  status: AiQuotaStatus;
}

export interface AiQuotaRepository {
  getLimits: () => { textLimit: number; mediaLimit: number };
  getQuotaStatus: (
    userId: string,
    opts?: { isPro?: boolean; byokActive?: boolean; nowMs?: number }
  ) => AiQuotaStatus;
  reserveQuota: (
    userId: string,
    bucket: QuotaBucketKind,
    opts?: { isPro?: boolean; nowMs?: number }
  ) => QuotaReservationResult;
  refundQuota: (userId: string, bucket: QuotaBucketKind, dateKey: string) => void;
  switchQuotaBucket: (
    userId: string,
    fromBucket: QuotaBucketKind,
    toBucket: QuotaBucketKind,
    dateKey: string
  ) => boolean;
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  const n = Number.parseInt(String(raw ?? ''), 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export function getFreeDailyLimits(): { textLimit: number; mediaLimit: number } {
  return {
    textLimit: parsePositiveInt(process.env.SMAX_FREE_DAILY_TEXT_LIMIT, 15),
    mediaLimit: parsePositiveInt(process.env.SMAX_FREE_DAILY_MEDIA_LIMIT, 5),
  };
}

export function getUtcDateKey(nowMs = Date.now()): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

/**
 * Checks if a server-authenticated user ID is listed as Pro via environment config.
 * Ready to be swapped for a database/billing lookup later without changing routes.
 */
export function isServerProUser(userId: string): boolean {
  const rawList = process.env.SMAX_PRO_USER_IDS?.trim();
  if (!rawList) return false;
  const set = new Set(
    rawList
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
  );
  return set.has(userId);
}

/**
 * File-backed daily quota repository (stored in <SMAX_CLOUD_DATA_DIR>/ai-quota.json).
 * Cleanly isolated behind AiQuotaRepository so migrating to PostgreSQL/Firestore later
 * only requires replacing this implementation.
 */
export function createFileAiQuotaStore(
  dataDir: string,
  limitsOverride?: { textLimit: number; mediaLimit: number }
): AiQuotaRepository {
  const resolvedDir = path.resolve(dataDir);
  const filePath = path.join(resolvedDir, 'ai-quota.json');

  function load(): QuotaStoreFile {
    try {
      if (fs.existsSync(filePath)) {
        const raw = fs.readFileSync(filePath, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<QuotaStoreFile>;
        if (parsed && parsed.version === 1 && parsed.users && typeof parsed.users === 'object') {
          return { version: 1, users: parsed.users };
        }
      }
    } catch {
      // fall back to fresh store
    }
    return { version: 1, users: {} };
  }

  let data: QuotaStoreFile = load();

  function pruneOldDates(today: string): void {
    const cutoffMs = new Date(`${today}T00:00:00.000Z`).getTime() - 7 * 86_400_000;
    for (const [uid, dates] of Object.entries(data.users)) {
      for (const dateKey of Object.keys(dates)) {
        const ts = new Date(`${dateKey}T00:00:00.000Z`).getTime();
        if (Number.isFinite(ts) && ts < cutoffMs) {
          delete dates[dateKey];
        }
      }
      if (Object.keys(dates).length === 0) {
        delete data.users[uid];
      }
    }
  }

  function save(today: string): void {
    try {
      pruneOldDates(today);
      if (!fs.existsSync(resolvedDir)) {
        fs.mkdirSync(resolvedDir, { recursive: true });
      }
      const tmp = `${filePath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf-8');
      fs.renameSync(tmp, filePath);
    } catch {
      // ignore disk write errors in read-only runtimes; in-memory counts remain enforced
    }
  }

  function getLimits() {
    return limitsOverride ?? getFreeDailyLimits();
  }

  function getCounts(userId: string, dateKey: string): DailyBucketCounts {
    const userDates = Object.prototype.hasOwnProperty.call(data.users, userId)
      ? data.users[userId]
      : undefined;
    const entry =
      userDates && Object.prototype.hasOwnProperty.call(userDates, dateKey)
        ? userDates[dateKey]
        : undefined;
    return {
      text: Math.max(0, Number(entry?.text) || 0),
      media: Math.max(0, Number(entry?.media) || 0),
    };
  }

  function getQuotaStatus(
    userId: string,
    opts?: { isPro?: boolean; byokActive?: boolean; nowMs?: number }
  ): AiQuotaStatus {
    const dateKey = getUtcDateKey(opts?.nowMs);
    const { textLimit, mediaLimit } = getLimits();
    const isPro = Boolean(opts?.isPro ?? isServerProUser(userId));
    const byokActive = Boolean(opts?.byokActive);
    const counts = getCounts(userId, dateKey);

    const effectiveTextLimit = isPro ? Math.max(textLimit, 500) : textLimit;
    const effectiveMediaLimit = isPro ? Math.max(mediaLimit, 200) : mediaLimit;

    return {
      tier: isPro ? 'pro' : 'free',
      isPro,
      byokActive,
      date: dateKey,
      text: {
        used: counts.text,
        limit: effectiveTextLimit,
        remaining: Math.max(0, effectiveTextLimit - counts.text),
      },
      media: {
        used: counts.media,
        limit: effectiveMediaLimit,
        remaining: Math.max(0, effectiveMediaLimit - counts.media),
      },
    };
  }

  function reserveQuota(
    userId: string,
    bucket: QuotaBucketKind,
    opts?: { isPro?: boolean; nowMs?: number }
  ): QuotaReservationResult {
    const dateKey = getUtcDateKey(opts?.nowMs);
    const currentStatus = getQuotaStatus(userId, { isPro: opts?.isPro, nowMs: opts?.nowMs });
    const target = bucket === 'media' ? currentStatus.media : currentStatus.text;

    if (target.used >= target.limit) {
      return {
        allowed: false,
        bucket,
        date: dateKey,
        status: currentStatus,
      };
    }

    if (!Object.prototype.hasOwnProperty.call(data.users, userId)) {
      data.users[userId] = {};
    }
    if (!Object.prototype.hasOwnProperty.call(data.users[userId], dateKey)) {
      data.users[userId][dateKey] = { text: 0, media: 0 };
    }
    data.users[userId][dateKey][bucket] += 1;
    save(dateKey);

    return {
      allowed: true,
      bucket,
      date: dateKey,
      status: getQuotaStatus(userId, { isPro: opts?.isPro, nowMs: opts?.nowMs }),
    };
  }

  function refundQuota(userId: string, bucket: QuotaBucketKind, dateKey: string): void {
    const userDates = Object.prototype.hasOwnProperty.call(data.users, userId)
      ? data.users[userId]
      : undefined;
    if (!userDates || !Object.prototype.hasOwnProperty.call(userDates, dateKey)) {
      return;
    }
    const current = Math.max(0, Number(userDates[dateKey][bucket]) || 0);
    if (current > 0) {
      userDates[dateKey][bucket] = current - 1;
      save(dateKey);
    }
  }

  function switchQuotaBucket(
    userId: string,
    fromBucket: QuotaBucketKind,
    toBucket: QuotaBucketKind,
    dateKey: string
  ): boolean {
    if (fromBucket === toBucket) return true;
    const userDates = Object.prototype.hasOwnProperty.call(data.users, userId)
      ? data.users[userId]
      : undefined;
    if (!userDates || !Object.prototype.hasOwnProperty.call(userDates, dateKey)) {
      return false;
    }
    const { textLimit, mediaLimit } = getLimits();
    const isPro = isServerProUser(userId);
    const targetLimit =
      toBucket === 'media'
        ? isPro
          ? Math.max(mediaLimit, 200)
          : mediaLimit
        : isPro
          ? Math.max(textLimit, 500)
          : textLimit;

    const fromCount = Math.max(0, Number(userDates[dateKey][fromBucket]) || 0);
    const toCount = Math.max(0, Number(userDates[dateKey][toBucket]) || 0);
    if (fromCount <= 0 || toCount >= targetLimit) {
      return false;
    }

    userDates[dateKey][fromBucket] = fromCount - 1;
    userDates[dateKey][toBucket] = toCount + 1;
    save(dateKey);
    return true;
  }

  return {
    getLimits,
    getQuotaStatus,
    reserveQuota,
    refundQuota,
    switchQuotaBucket,
  };
}

const DEFAULT_DATA_DIR = path.resolve(
  process.cwd(),
  process.env.SMAX_CLOUD_DATA_DIR || '.smax-cloud-data'
);
const defaultAiQuotaStore = createFileAiQuotaStore(DEFAULT_DATA_DIR);

export const getAiQuotaStatus = defaultAiQuotaStore.getQuotaStatus;
export const reserveAiQuota = defaultAiQuotaStore.reserveQuota;
export const refundAiQuota = defaultAiQuotaStore.refundQuota;
export const switchAiQuotaBucket = defaultAiQuotaStore.switchQuotaBucket;
