export interface WakeLockSentinelLike {
  released?: boolean;
  release: () => Promise<void>;
}

export async function acquireScreenWakeLock(): Promise<WakeLockSentinelLike | null> {
  if (typeof navigator === 'undefined') return null;
  const nav = navigator as Navigator & {
    wakeLock?: {
      request?: (type: 'screen') => Promise<WakeLockSentinelLike>;
    };
  };
  if (!nav.wakeLock || typeof nav.wakeLock.request !== 'function') {
    return null;
  }
  try {
    return await nav.wakeLock.request('screen');
  } catch {
    return null;
  }
}
