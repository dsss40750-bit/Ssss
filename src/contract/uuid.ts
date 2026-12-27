/**
 * Generates an RFC 9562 UUIDv7 string (time-ordered, 48-bit Unix ms timestamp + random).
 */
export function generateUuidV7(nowMs: number = Date.now()): string {
  const bytes = new Uint8Array(16);
  const cryptoObj = globalThis.crypto;
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    cryptoObj.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }

  // 48-bit big-endian timestamp in milliseconds
  const ts = BigInt(nowMs);
  bytes[0] = Number((ts >> 40n) & 0xffn);
  bytes[1] = Number((ts >> 32n) & 0xffn);
  bytes[2] = Number((ts >> 24n) & 0xffn);
  bytes[3] = Number((ts >> 16n) & 0xffn);
  bytes[4] = Number((ts >> 8n) & 0xffn);
  bytes[5] = Number(ts & 0xffn);

  // Version 7 (0111)
  bytes[6] = (bytes[6] & 0x0f) | 0x70;
  // Variant 10xx
  bytes[8] = (bytes[8] & 0x3f) | 0x80;

  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

/**
 * Returns ISO-8601 UTC timestamp with millisecond precision.
 */
export function nowIsoUtc(date: Date = new Date()): string {
  return date.toISOString();
}

const DEVICE_ID_KEY = 'smax_device_id';

export function getOrCreateDeviceId(): string {
  if (typeof window === 'undefined' || !window.localStorage) {
    return generateUuidV7();
  }
  const existing = window.localStorage.getItem(DEVICE_ID_KEY);
  if (existing && existing.length >= 32) {
    return existing;
  }
  const created = generateUuidV7();
  window.localStorage.setItem(DEVICE_ID_KEY, created);
  return created;
}
