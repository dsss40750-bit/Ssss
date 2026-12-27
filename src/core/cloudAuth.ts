import { getOrCreateDeviceId } from '../contract/uuid.ts';
import { loadAuthSession } from './subscription.ts';

export const CLOUD_UPLOAD_CONSENT_KEY = 'smax_cloud_upload_consent_v1';
export const CLOUD_AUTH_UPDATED_EVENT = 'smax-cloud-auth-updated';

function getSafeStorage(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
    if (
      typeof globalThis !== 'undefined' &&
      (globalThis as { localStorage?: Storage }).localStorage
    ) {
      return (globalThis as { localStorage: Storage }).localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function getCloudDeviceId(): string {
  return getOrCreateDeviceId();
}

/**
 * Returns whether the user has an active identity usable for Cloud requests.
 * Local study features (Library, Reader, Tasks, Plans, Calculator, Flashcards)
 * do NOT check this and continue working offline without sign-in.
 */
export function isCloudSignedIn(): boolean {
  return Boolean(loadAuthSession());
}

/**
 * Builds identity headers sent with every `/api/ai/*` and `/v1/*` request.
 * Uses the anonymous device identifier fallback since Firebase Auth is not configured
 * in this environment. Returns an empty object when the user has not signed in to Cloud features.
 */
export function getCloudAuthHeaders(): Record<string, string> {
  const session = loadAuthSession();
  if (!session) {
    return {};
  }
  const deviceId = getCloudDeviceId();
  return {
    'X-Device-Id': deviceId,
  };
}

export function hasCloudUploadConsent(
  storageArg?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
): boolean {
  const st = storageArg ?? getSafeStorage();
  if (!st) return false;
  try {
    return st.getItem(CLOUD_UPLOAD_CONSENT_KEY) === 'granted';
  } catch {
    return false;
  }
}

export function setCloudUploadConsent(
  granted: boolean,
  storageArg?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
): void {
  const st = storageArg ?? getSafeStorage();
  if (!st) return;
  try {
    if (granted) {
      st.setItem(CLOUD_UPLOAD_CONSENT_KEY, 'granted');
    } else {
      st.removeItem(CLOUD_UPLOAD_CONSENT_KEY);
    }
  } catch {
    // ignore storage errors
  }
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event(CLOUD_AUTH_UPDATED_EVENT));
    }
  } catch {
    // ignore outside browser
  }
}
