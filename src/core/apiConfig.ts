export const API_BASE_URL_STORAGE_KEY = 'smax_api_base_url_v1';

/**
 * Normalize and validate an API base URL.
 * Accepts only http:// or https:// origins/prefixes and strips trailing slashes.
 * Returns '' for empty or invalid values.
 */
export function normalizeApiBaseUrl(raw: string | null | undefined): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    return `${parsed.origin}${cleanPath}`;
  } catch {
    return '';
  }
}

export function isValidApiBaseUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  return normalizeApiBaseUrl(trimmed) !== '';
}

function readEnvApiBaseUrl(): string {
  try {
    const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
    return normalizeApiBaseUrl(env?.VITE_API_BASE_URL);
  } catch {
    return '';
  }
}

export function getApiBaseUrl(): string {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const saved = window.localStorage.getItem(API_BASE_URL_STORAGE_KEY);
      const normalized = normalizeApiBaseUrl(saved);
      if (normalized) return normalized;
    }
  } catch {
    // ignore storage access errors
  }
  return readEnvApiBaseUrl();
}

export function setApiBaseUrl(raw: string): string {
  const normalized = normalizeApiBaseUrl(raw);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      if (normalized) {
        window.localStorage.setItem(API_BASE_URL_STORAGE_KEY, normalized);
      } else {
        window.localStorage.removeItem(API_BASE_URL_STORAGE_KEY);
      }
    }
  } catch {
    // ignore storage access errors
  }
  return normalized;
}

export function resolveApiUrl(path: string): string {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const base = getApiBaseUrl();
  return base ? `${base}${cleanPath}` : cleanPath;
}

export function isNativeCapacitor(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (
    window as unknown as {
      Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string };
    }
  ).Capacitor;
  if (!cap) return false;
  if (typeof cap.isNativePlatform === 'function') {
    return Boolean(cap.isNativePlatform());
  }
  if (typeof cap.getPlatform === 'function') {
    const p = cap.getPlatform();
    return p === 'android' || p === 'ios';
  }
  return false;
}
