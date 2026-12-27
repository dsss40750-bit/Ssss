export interface StoragePersistenceSummary {
  supported: boolean;
  persisted: boolean;
  usageBytes: number;
  quotaBytes: number | null;
  usagePct: number | null;
}

let persistAttempted = false;
let persistedCached = false;

export async function requestPersistentStorage(): Promise<{
  supported: boolean;
  persisted: boolean;
}> {
  if (typeof navigator === 'undefined' || !navigator.storage) {
    return { supported: false, persisted: false };
  }

  try {
    if (typeof navigator.storage.persisted === 'function') {
      const already = await navigator.storage.persisted();
      if (already) {
        persistedCached = true;
        persistAttempted = true;
        return { supported: true, persisted: true };
      }
    }

    if (!persistAttempted && typeof navigator.storage.persist === 'function') {
      persistAttempted = true;
      const granted = await navigator.storage.persist();
      persistedCached = Boolean(granted);
      return { supported: true, persisted: persistedCached };
    }
  } catch {
    // ignore storage permission denials silently
  }

  return {
    supported: typeof navigator.storage.persist === 'function',
    persisted: persistedCached,
  };
}

export async function getStorageEstimateSummary(): Promise<StoragePersistenceSummary> {
  if (typeof navigator === 'undefined' || !navigator.storage?.estimate) {
    return {
      supported: false,
      persisted: persistedCached,
      usageBytes: 0,
      quotaBytes: null,
      usagePct: null,
    };
  }

  let persisted = persistedCached;
  try {
    if (typeof navigator.storage.persisted === 'function') {
      persisted = await navigator.storage.persisted();
      persistedCached = persisted;
    }
  } catch {
    // ignore
  }

  try {
    const est = await navigator.storage.estimate();
    const usageBytes = typeof est.usage === 'number' && est.usage >= 0 ? est.usage : 0;
    const quotaBytes = typeof est.quota === 'number' && est.quota > 0 ? est.quota : null;
    const usagePct =
      quotaBytes && quotaBytes > 0
        ? Math.min(100, Math.round((usageBytes / quotaBytes) * 1000) / 10)
        : null;

    return {
      supported: true,
      persisted,
      usageBytes,
      quotaBytes,
      usagePct,
    };
  } catch {
    return {
      supported: true,
      persisted,
      usageBytes: 0,
      quotaBytes: null,
      usagePct: null,
    };
  }
}

export function formatStorageEstimateBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
