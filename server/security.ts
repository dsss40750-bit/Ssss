import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { generateUuidV7 } from '../src/contract/uuid.ts';

export type CloudAuthMethod = 'firebase_jwt' | 'device_id' | 'bearer_token';

export interface RequestIdentity {
  userId: string;
  authMethod: CloudAuthMethod;
}

export const JSON_BODY_LIMIT = process.env.SMAX_JSON_BODY_LIMIT?.trim() || '12mb';
export const MAX_SINGLE_ATTACHMENT_BYTES = 8 * 1024 * 1024; // 8 MB decoded
export const MAX_TOTAL_ATTACHMENTS_BYTES = 9 * 1024 * 1024; // 9 MB decoded (fits comfortably in 12 MB JSON)

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SAFE_DEVICE_ID_RE = /^(?:dev[_-]|acc[_-]|google[_-])?[a-zA-Z0-9_-]{16,96}$/;
const SAFE_UID_RE = /^[a-zA-Z0-9._:@-]{6,128}$/;

/**
 * Normalizes and validates an anonymous device ID header value.
 * Rejects short, malformed, or path-traversal-like identifiers.
 */
export function isValidDeviceId(raw: string | undefined | null): raw is string {
  if (!raw || typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (trimmed.length < 16 || trimmed.length > 96) return false;
  if (trimmed.includes('..') || trimmed.includes('/') || trimmed.includes('\\')) return false;
  return UUID_RE.test(trimmed) || SAFE_DEVICE_ID_RE.test(trimmed);
}

const EPHEMERAL_SESSION_SECRET = crypto.randomBytes(32).toString('hex');

function getSessionSecret(): string {
  return process.env.SESSION_SECRET?.trim() || EPHEMERAL_SESSION_SECRET;
}

export function signSessionToken(userId: string, ttlSeconds = 86_400): string {
  const payload = Buffer.from(
    JSON.stringify({ sub: userId, exp: Math.floor(Date.now() / 1000) + ttlSeconds }),
    'utf-8'
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payload)
    .digest('base64url');
  return `smax_${payload}.${sig}`;
}

export function verifySessionToken(token: string): string | null {
  if (!token.startsWith('smax_')) return null;
  const body = token.slice(5);
  const dotIdx = body.indexOf('.');
  if (dotIdx <= 0) return null;
  const payload = body.slice(0, dotIdx);
  const sig = body.slice(dotIdx + 1);
  if (!payload || !sig) return null;

  const expected = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payload)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8')) as {
      sub?: unknown;
      exp?: unknown;
    };
    if (typeof parsed.sub !== 'string' || !SAFE_UID_RE.test(parsed.sub)) return null;
    if (typeof parsed.exp !== 'number' || parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed.sub;
  } catch {
    return null;
  }
}

export function resolveRequestIdentity(
  req: { header: (name: string) => string | string[] | undefined },
  options?: {
    allowAnonymousDeviceId?: boolean;
  }
): RequestIdentity | null {
  const allowAnon =
    options?.allowAnonymousDeviceId ?? process.env.SMAX_REQUIRE_FIREBASE_AUTH !== 'true';
  const getHeader = (name: string): string => {
    const val = req.header(name);
    if (Array.isArray(val)) return String(val[0] || '').trim();
    return String(val || '').trim();
  };

  const authHeader = getHeader('authorization');
  if (authHeader.toLowerCase().startsWith('bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) {
      const verifiedSub = verifySessionToken(token);
      if (verifiedSub) {
        return { userId: verifiedSub, authMethod: 'bearer_token' };
      }
      // NOTE: Firebase ID token verification requires firebase-admin + project config.
      // Never trust an unverified JWT payload.
      return null;
    }
  }

  if (allowAnon) {
    const deviceId = getHeader('x-device-id');
    if (isValidDeviceId(deviceId)) {
      const hash = crypto
        .createHash('sha256')
        .update(deviceId.trim())
        .digest('hex')
        .slice(0, 32);
      return { userId: `device:${hash}`, authMethod: 'device_id' };
    }
  }

  return null;
}

export function isFirebaseAuthConfigured(): boolean {
  return Boolean(process.env.FIREBASE_PROJECT_ID?.trim());
}

export function requireCloudAuth(req: Request, res: Response, next: NextFunction) {
  const identity = resolveRequestIdentity(req);
  if (!identity) {
    const reqId = String(res.locals.requestId || generateUuidV7());
    const message =
      'يتطلب الوصول إلى الخدمات السحابية هوية صالحة. يرجى تسجيل الدخول أو تفعيل معرّف الجهاز المؤقت ثم إعادة المحاولة.';
    return res.status(401).json({
      error: {
        code: 'unauthenticated',
        message,
        requestId: reqId,
      },
      message,
    });
  }
  res.locals.userId = identity.userId;
  res.locals.authMethod = identity.authMethod;
  next();
}

/**
 * Strips any API key, fragment of server keys, or bearer token from strings before logging or returning.
 */
export function redactSecrets(input: string, extraSecrets: string[] = []): string {
  let out = String(input ?? '');
  const candidates = [
    process.env.GEMINI_API_KEY,
    process.env.GEMINI_API_KEY_2,
    process.env.GEMINI_API_KEY_3,
    process.env.API_KEY,
    process.env.GROQ_API_KEY,
    process.env.GROQ_API_KEY_2,
    process.env.OPENROUTER_API_KEY,
    process.env.OPENROUTER_API_KEY_2,
    process.env.OPENAI_API_KEY,
    process.env.OPENAI_API_KEY_2,
    process.env.ANTHROPIC_API_KEY,
    process.env.ANTHROPIC_API_KEY_2,
    process.env.DEEPSEEK_API_KEY,
    process.env.DEEPSEEK_API_KEY_2,
    process.env.SESSION_SECRET,
    ...extraSecrets,
  ];
  for (const raw of candidates) {
    const secret = (raw || '').trim();
    if (!secret || secret.length < 8 || secret === 'MY_GEMINI_API_KEY') continue;
    out = out.split(secret).join('[REDACTED]');
    // Also redact recognizable prefixes/suffixes of length >= 10
    if (secret.length >= 16) {
      const prefix = secret.slice(0, 10);
      const suffix = secret.slice(-8);
      out = out.split(prefix).join('[REDACTED]');
      out = out.split(suffix).join('[REDACTED]');
    }
  }
  out = out.replace(/AIza[0-9A-Za-z\-_]{16,}/g, '[REDACTED_KEY]');
  out = out.replace(/gsk_[0-9A-Za-z\-_]{16,}/g, '[REDACTED_KEY]');
  out = out.replace(/sk-or-[0-9A-Za-z\-_]{16,}/g, '[REDACTED_KEY]');
  out = out.replace(/sk-ant-[0-9A-Za-z\-_]{16,}/g, '[REDACTED_KEY]');
  out = out.replace(/sk-[0-9A-Za-z\-_]{16,}/g, '[REDACTED_KEY]');
  out = out.replace(/Bearer\s+[A-Za-z0-9\-_.~+/]+=*/gi, 'Bearer [REDACTED]');
  return out;
}

export function formatArabicWaitDuration(seconds: number): string {
  const s = Math.max(1, Math.ceil(seconds));
  if (s < 60) return `${s} ثانية`;
  if (s < 3600) {
    const m = Math.ceil(s / 60);
    return m === 1 ? 'دقيقة واحدة' : `${m} دقائق`;
  }
  const h = Math.ceil(s / 3600);
  return h === 1 ? 'ساعة واحدة' : `${h} ساعات`;
}

export interface RateLimitConfig {
  userPerMin: number;
  userPerHour: number;
  userPerDay: number;
  ipPerMin: number;
  ipPerHour: number;
  ipPerDay: number;
}

function parsePositiveIntEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export function getDefaultRateLimitConfig(): RateLimitConfig {
  return {
    userPerMin: parsePositiveIntEnv('SMAX_RATE_LIMIT_PER_MIN', 20),
    userPerHour: parsePositiveIntEnv('SMAX_RATE_LIMIT_PER_HOUR', 120),
    userPerDay: parsePositiveIntEnv('SMAX_RATE_LIMIT_PER_DAY', 400),
    ipPerMin: parsePositiveIntEnv('SMAX_IP_RATE_LIMIT_PER_MIN', 40),
    ipPerHour: parsePositiveIntEnv('SMAX_IP_RATE_LIMIT_PER_HOUR', 240),
    ipPerDay: parsePositiveIntEnv('SMAX_IP_RATE_LIMIT_PER_DAY', 800),
  };
}

interface BucketWindow {
  timestamps: number[];
}

export function createRateLimiter(configOverride?: Partial<RateLimitConfig>) {
  const cfg: RateLimitConfig = { ...getDefaultRateLimitConfig(), ...configOverride };
  const buckets = new Map<string, BucketWindow>();

  const windows: Array<{ key: 'min' | 'hour' | 'day'; ms: number; userMax: number; ipMax: number }> = [
    { key: 'min', ms: 60_000, userMax: cfg.userPerMin, ipMax: cfg.ipPerMin },
    { key: 'hour', ms: 3_600_000, userMax: cfg.userPerHour, ipMax: cfg.ipPerHour },
    { key: 'day', ms: 86_400_000, userMax: cfg.userPerDay, ipMax: cfg.ipPerDay },
  ];

  function checkAndRecord(
    bucketKey: string,
    max: number,
    windowMs: number,
    nowMs: number
  ): { allowed: true } | { allowed: false; retryAfterSec: number } {
    let entry = buckets.get(bucketKey);
    if (!entry) {
      entry = { timestamps: [] };
      buckets.set(bucketKey, entry);
    }
    const cutoff = nowMs - windowMs;
    entry.timestamps = entry.timestamps.filter((t) => t > cutoff);
    if (entry.timestamps.length >= max) {
      const oldest = entry.timestamps[0];
      const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - nowMs) / 1000));
      return { allowed: false, retryAfterSec };
    }
    entry.timestamps.push(nowMs);
    return { allowed: true };
  }

  function middleware(req: Request, res: Response, next: NextFunction) {
    const nowMs = Date.now();
    const userId = String(res.locals.userId || '').trim();
    const rawIp =
      (req.ip || req.socket?.remoteAddress || 'unknown').toString().trim() || 'unknown';

    // Periodically prevent unbounded memory growth
    if (buckets.size > 5000) {
      const dayCutoff = nowMs - 86_400_000;
      for (const [k, v] of buckets.entries()) {
        if (v.timestamps.every((t) => t <= dayCutoff)) {
          buckets.delete(k);
        }
      }
    }

    for (const w of windows) {
      if (userId) {
        const resUser = checkAndRecord(`u:${userId}:${w.key}`, w.userMax, w.ms, nowMs);
        if (!resUser.allowed) {
          const waitText = formatArabicWaitDuration(resUser.retryAfterSec);
          const msg = `تم تجاوز حد الطلبات المسموح به لحسابك. يرجى الانتظار ${waitText} ثم إعادة المحاولة.`;
          res.setHeader('Retry-After', String(resUser.retryAfterSec));
          return res.status(429).json({
            error: {
              code: 'rate_limited',
              message: msg,
              requestId: String(res.locals.requestId || generateUuidV7()),
              retryAfterSec: resUser.retryAfterSec,
            },
            message: msg,
            retryAfterSec: resUser.retryAfterSec,
          });
        }
      }

      const resIp = checkAndRecord(`ip:${rawIp}:${w.key}`, w.ipMax, w.ms, nowMs);
      if (!resIp.allowed) {
        const waitText = formatArabicWaitDuration(resIp.retryAfterSec);
        const msg = `تم تجاوز حد الطلبات المسموح به لهذا العنوان. يرجى الانتظار ${waitText} ثم إعادة المحاولة.`;
        res.setHeader('Retry-After', String(resIp.retryAfterSec));
        return res.status(429).json({
          error: {
            code: 'rate_limited',
            message: msg,
            requestId: String(res.locals.requestId || generateUuidV7()),
            retryAfterSec: resIp.retryAfterSec,
          },
          message: msg,
          retryAfterSec: resIp.retryAfterSec,
        });
      }
    }

    next();
  }

  return middleware;
}

/**
 * Basic security response headers equivalent to Helmet, keeping AI Studio iframe embedding functional.
 */
export function securityHeadersMiddleware(_req: Request, res: Response, next: NextFunction) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  res.setHeader('Permissions-Policy', 'microphone=*, camera=*, geolocation=()');
  res.setHeader(
    'Strict-Transport-Security',
    'max-age=31536000; includeSubDomains'
  );
  next();
}

function normalizeHost(raw: string | undefined | null): string {
  if (!raw) return '';
  return raw.split(',')[0].trim().toLowerCase();
}

export function isAllowedOrigin(
  originHeader: string | undefined,
  hostHeader: string | undefined,
  forwardedHostHeader?: string | undefined,
  appUrlEnv?: string | undefined,
  extraAllowedOriginsEnv: string | undefined = process.env.ALLOWED_ORIGINS
): boolean {
  if (!originHeader) return true; // Same-origin GET or server-to-server call without Origin
  let originUrl: URL;
  try {
    originUrl = new URL(originHeader);
  } catch {
    return false;
  }
  const normalizedOrigin = `${originUrl.protocol}//${originUrl.host}`.toLowerCase();
  // Capacitor WebView origins for native Android/iOS builds
  if (
    normalizedOrigin === 'https://localhost' ||
    normalizedOrigin === 'http://localhost' ||
    normalizedOrigin === 'capacitor://localhost'
  ) {
    return true;
  }
  if (originUrl.protocol !== 'http:' && originUrl.protocol !== 'https:') {
    return false;
  }
  const originHost = originUrl.host.toLowerCase();
  const candidates = new Set<string>();
  const h1 = normalizeHost(hostHeader);
  const h2 = normalizeHost(forwardedHostHeader);
  if (h1) candidates.add(h1);
  if (h2) candidates.add(h2);

  if (appUrlEnv && appUrlEnv.trim() && appUrlEnv.trim() !== 'MY_APP_URL') {
    try {
      candidates.add(new URL(appUrlEnv.trim()).host.toLowerCase());
    } catch {
      // ignore invalid APP_URL
    }
  }

  if (extraAllowedOriginsEnv && extraAllowedOriginsEnv.trim()) {
    for (const raw of extraAllowedOriginsEnv.split(',')) {
      const entry = raw.trim();
      if (!entry) continue;
      try {
        const parsed = new URL(entry);
        if (parsed.protocol === 'https:' || parsed.protocol === 'http:' || parsed.protocol === 'capacitor:') {
          candidates.add(parsed.host.toLowerCase());
        }
      } catch {
        // ignore invalid origin entry
      }
    }
  }

  return candidates.has(originHost);
}

/**
 * Restricts CORS strictly to the application's own origin (never wildcard `*` on authenticated endpoints).
 */
export function sameOriginCorsMiddleware(req: Request, res: Response, next: NextFunction) {
  const origin = req.header('origin');
  if (!origin) {
    return next();
  }
  const allowed = isAllowedOrigin(
    origin,
    req.header('host'),
    req.header('x-forwarded-host'),
    process.env.APP_URL
  );
  if (!allowed) {
    return res.status(403).json({
      error: {
        code: 'forbidden',
        message: 'تم رفض الطلب لأن مصدره غير مصرح به (سياسة CORS مقيدة بنطاق التطبيق نفسه).',
        requestId: String(res.locals.requestId || generateUuidV7()),
      },
    });
  }
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,DELETE,OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, X-Device-Id, X-Request-Id, Idempotency-Key, X-Byok-Key, X-Byok-Keys, X-Byok-Provider, X-Byok-Base-Url, X-Byok-Model, X-Byok-Available-Models'
  );
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  next();
}

/**
 * Handles JSON parser errors cleanly (especially HTTP 413 oversized payload) with Arabic messages.
 */
export function jsonBodyErrorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  next: NextFunction
) {
  if (!err || typeof err !== 'object') return next();
  const obj = err as { status?: number; type?: string; statusCode?: number };
  const status = obj.status || obj.statusCode;
  if (status === 413 || obj.type === 'entity.too.large') {
    const msg = `حجم الطلب يتجاوز الحد الأقصى المسموح به (${JSON_BODY_LIMIT}). يرجى إرسال ملف أصغر أو تحديد صفحات معينة فقط.`;
    return res.status(413).json({
      error: {
        code: 'payload_too_large',
        message: msg,
        requestId: String(res.locals.requestId || generateUuidV7()),
      },
      message: msg,
    });
  }
  if (status === 400 || obj.type === 'entity.parse.failed') {
    const msg = 'صيغة بيانات الطلب (JSON) غير صالحة.';
    return res.status(400).json({
      error: {
        code: 'validation_failed',
        message: msg,
        requestId: String(res.locals.requestId || generateUuidV7()),
      },
      message: msg,
    });
  }
  next(err);
}
