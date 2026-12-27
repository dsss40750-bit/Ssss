export type PlanTier = 'free' | 'pro';
export type AuthProvider = 'local' | 'google' | 'guest';
export type ProDurationDays = 30 | 120 | 365;

export interface AuthSession {
  id: string;
  name: string;
  identifier: string;
  provider: AuthProvider;
  createdAt: string;
}

export interface LocalAccountRecord {
  id: string;
  name: string;
  identifier: string;
  passwordHash: string;
  createdAt: string;
}

export interface SubscriptionState {
  tier: PlanTier;
  activatedAt?: string;
  expiresAt?: string;
  codeUsed?: string;
  durationDays?: number;
}

export interface EffectiveSubscriptionStatus {
  tier: PlanTier;
  isPro: boolean;
  activatedAt: string | null;
  expiresAt: string | null;
  codeUsed: string | null;
  durationDays: number | null;
  daysRemaining: number;
}

export interface DailyAiUsageState {
  date: string;
  count: number;
}

export interface DailyAiQuotaStatus {
  allowed: boolean;
  isPro: boolean;
  used: number;
  remaining: number;
  limit: number;
}

export interface OwnerGeneratedCode {
  code: string;
  durationDays: ProDurationDays;
  createdAt: string;
  redeemedAt: string | null;
  redeemedBy: string | null;
}

export const FREE_DAILY_AI_LIMIT = 3;
export const OWNER_ADMIN_PIN = '2026';

export const AUTH_SESSION_KEY = 'smax_auth_session_v1';
export const LOCAL_ACCOUNTS_KEY = 'smax_local_accounts_v1';
export const SUBSCRIPTION_KEY = 'smax_subscription_v1';
export const DAILY_AI_USAGE_KEY = 'smax_ai_daily_usage_v1';
export const OWNER_CODES_KEY = 'smax_owner_codes_v1';
export const REDEEMED_CODES_KEY = 'smax_redeemed_codes_v1';
export const SUBSCRIPTION_UPDATED_EVENT = 'smax-subscription-updated';

// Unambiguous 30-character Crockford-style alphabet (excludes 0, O, 1, I)
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const DURATION_OPTIONS: readonly ProDurationDays[] = [30, 120, 365];

function getStorage(storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null {
  if (storage) return storage;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
    if (typeof globalThis !== 'undefined' && (globalThis as { localStorage?: Storage }).localStorage) {
      return (globalThis as { localStorage: Storage }).localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function notifySubscriptionUpdated(): void {
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event(SUBSCRIPTION_UPDATED_EVENT));
    }
  } catch {
    // ignore outside browser
  }
}

export function getLocalDateKey(nowMs = Date.now()): string {
  const d = new Date(nowMs);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function hashStringDeterministic(input: string): number {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= (c + i * 17) & 0xff;
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return ((h1 ^ (h2 >>> 13)) >>> 0);
}

function encodeChecksum3(payload5: string): string {
  const hA = hashStringDeterministic(`SMAX-PRO-A|${payload5}|2026`);
  const hB = hashStringDeterministic(`SMAX-PRO-B|${payload5}|OFFLINE`);
  const len = CODE_ALPHABET.length;
  const c1 = CODE_ALPHABET[hA % len];
  const c2 = CODE_ALPHABET[Math.floor(hA / len) % len];
  const c3 = CODE_ALPHABET[hB % len];
  return `${c1}${c2}${c3}`;
}

export function normalizeActivationCode(raw: string): string {
  const cleaned = raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .replace(/^SMAX/, '');
  const body = cleaned.slice(0, 8);
  if (body.length <= 4) {
    return body ? `SMAX-${body}` : '';
  }
  return `SMAX-${body.slice(0, 4)}-${body.slice(4, 8)}`;
}

export function generateOfflineActivationCode(
  durationDays: ProDurationDays,
  randomFn: () => number = Math.random
): string {
  const durIdx = DURATION_OPTIONS.indexOf(durationDays);
  const safeDurIdx = durIdx >= 0 ? durIdx : 0;
  const len = CODE_ALPHABET.length;

  const saltIdx = Math.floor(randomFn() * len) % len;
  // Encode duration across 3 groups (durIdx + saltIdx * 3) + offset so it's non-obvious yet 100% reversible offline
  const encodedDurChar = CODE_ALPHABET[(safeDurIdx + saltIdx * 7 + 5) % len];
  const saltChar = CODE_ALPHABET[saltIdx];

  let rand3 = '';
  for (let i = 0; i < 3; i++) {
    rand3 += CODE_ALPHABET[Math.floor(randomFn() * len) % len];
  }

  const payload5 = `${encodedDurChar}${saltChar}${rand3}`;
  const checksum3 = encodeChecksum3(payload5);
  const full8 = `${payload5}${checksum3}`;
  return `SMAX-${full8.slice(0, 4)}-${full8.slice(4, 8)}`;
}

export function validateOfflineActivationCode(
  rawCode: string
): { valid: true; normalizedCode: string; durationDays: ProDurationDays } | { valid: false; reason: 'format' | 'checksum' } {
  const cleaned = rawCode.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const body = cleaned.startsWith('SMAX') ? cleaned.slice(4) : cleaned;
  if (body.length !== 8) {
    return { valid: false, reason: 'format' };
  }
  for (const ch of body) {
    if (!CODE_ALPHABET.includes(ch)) {
      return { valid: false, reason: 'format' };
    }
  }

  const payload5 = body.slice(0, 5);
  const checksum3 = body.slice(5, 8);
  if (encodeChecksum3(payload5) !== checksum3) {
    return { valid: false, reason: 'checksum' };
  }

  const len = CODE_ALPHABET.length;
  const durCharIdx = CODE_ALPHABET.indexOf(payload5[0]);
  const saltIdx = CODE_ALPHABET.indexOf(payload5[1]);
  const decodedIdx = (((durCharIdx - (saltIdx * 7 + 5)) % len) + len) % len;
  const durationDays = DURATION_OPTIONS[decodedIdx] ?? 30;
  if (!DURATION_OPTIONS.includes(decodedIdx === 0 ? 30 : decodedIdx === 1 ? 120 : decodedIdx === 2 ? 365 : 0 as ProDurationDays)) {
    return { valid: false, reason: 'checksum' };
  }

  return {
    valid: true,
    normalizedCode: `SMAX-${body.slice(0, 4)}-${body.slice(4, 8)}`,
    durationDays,
  };
}

function hashPassword(password: string, identifier: string): string {
  const normId = identifier.trim().toLowerCase();
  const h1 = hashStringDeterministic(`PW1|${normId}|${password}`);
  const h2 = hashStringDeterministic(`PW2|${password}|${normId}`);
  return `${h1.toString(36)}_${h2.toString(36)}`;
}

export function loadAuthSession(storageArg?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>): AuthSession | null {
  const st = getStorage(storageArg);
  if (!st) return null;
  try {
    const raw = st.getItem(AUTH_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthSession;
    if (!parsed || !parsed.id || !parsed.name) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveAuthSession(
  session: AuthSession,
  storageArg?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
): void {
  const st = getStorage(storageArg);
  if (!st) return;
  try {
    st.setItem(AUTH_SESSION_KEY, JSON.stringify(session));
  } catch {
    // ignore storage errors
  }
  notifySubscriptionUpdated();
}

export function clearAuthSession(storageArg?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>): void {
  const st = getStorage(storageArg);
  if (!st) return;
  try {
    st.removeItem(AUTH_SESSION_KEY);
  } catch {
    // ignore
  }
  notifySubscriptionUpdated();
}

function loadLocalAccounts(st: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>): LocalAccountRecord[] {
  try {
    const raw = st.getItem(LOCAL_ACCOUNTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as LocalAccountRecord[]) : [];
  } catch {
    return [];
  }
}

export function registerLocalAccount(
  params: { name: string; identifier: string; password: string },
  storageArg?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
): { ok: true; session: AuthSession } | { ok: false; error: string } {
  const name = params.name.trim();
  const identifier = params.identifier.trim();
  const password = params.password;

  if (name.length < 2) {
    return { ok: false, error: 'يرجى كتابة الاسم الكامل (حرفين على الأقل).' };
  }
  if (identifier.length < 4) {
    return { ok: false, error: 'يرجى إدخال بريد إلكتروني أو رقم هاتف صحيح.' };
  }
  if (password.length < 4) {
    return { ok: false, error: 'كلمة المرور يجب أن تكون 4 أحرف على الأقل.' };
  }

  const st = getStorage(storageArg);
  if (!st) {
    return { ok: false, error: 'التخزين المحلي غير متاح حالياً.' };
  }

  const accounts = loadLocalAccounts(st);
  const normId = identifier.toLowerCase();
  const existing = accounts.find((a) => a.identifier.trim().toLowerCase() === normId);
  if (existing) {
    return { ok: false, error: 'هذا البريد الإلكتروني أو رقم الهاتف مسجل مسبقاً. اختر تسجيل الدخول.' };
  }

  const now = new Date().toISOString();
  const account: LocalAccountRecord = {
    id: `acc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name,
    identifier,
    passwordHash: hashPassword(password, identifier),
    createdAt: now,
  };

  try {
    st.setItem(LOCAL_ACCOUNTS_KEY, JSON.stringify([...accounts, account]));
  } catch {
    return { ok: false, error: 'تعذر حفظ بيانات الحساب محلياً.' };
  }

  const session: AuthSession = {
    id: account.id,
    name: account.name,
    identifier: account.identifier,
    provider: 'local',
    createdAt: now,
  };
  saveAuthSession(session, st);
  return { ok: true, session };
}

export function loginLocalAccount(
  params: { identifier: string; password: string },
  storageArg?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
): { ok: true; session: AuthSession } | { ok: false; error: string } {
  const identifier = params.identifier.trim();
  const password = params.password;
  if (!identifier || !password) {
    return { ok: false, error: 'يرجى إدخال البريد الإلكتروني أو رقم الهاتف وكلمة المرور.' };
  }
  const st = getStorage(storageArg);
  if (!st) {
    return { ok: false, error: 'التخزين المحلي غير متاح حالياً.' };
  }

  const accounts = loadLocalAccounts(st);
  const normId = identifier.toLowerCase();
  const matched = accounts.find((a) => a.identifier.trim().toLowerCase() === normId);
  if (!matched || matched.passwordHash !== hashPassword(password, matched.identifier)) {
    return { ok: false, error: 'بيانات الدخول غير صحيحة أو الحساب غير مسجل على هذا الجهاز.' };
  }

  const session: AuthSession = {
    id: matched.id,
    name: matched.name,
    identifier: matched.identifier,
    provider: 'local',
    createdAt: new Date().toISOString(),
  };
  saveAuthSession(session, st);
  return { ok: true, session };
}

export function loginWithGoogleProfile(
  params: { name?: string; email?: string } = {},
  storageArg?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
): AuthSession {
  const cleanName = params.name?.trim() || 'حساب Google';
  const cleanEmail = params.email?.trim() || 'student.google@gmail.com';
  const session: AuthSession = {
    id: `google-${hashStringDeterministic(cleanEmail).toString(36)}`,
    name: cleanName,
    identifier: cleanEmail,
    provider: 'google',
    createdAt: new Date().toISOString(),
  };
  saveAuthSession(session, storageArg);
  return session;
}

export function continueAsGuest(
  storageArg?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
): AuthSession {
  const session: AuthSession = {
    id: 'guest-offline',
    name: 'طالب زائر (ضيف)',
    identifier: 'وضع أوفلاين بدون إنترنت',
    provider: 'guest',
    createdAt: new Date().toISOString(),
  };
  saveAuthSession(session, storageArg);
  return session;
}

export function getEffectiveSubscription(
  _nowMs = Date.now(),
  _storageArg?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
): EffectiveSubscriptionStatus {
  return {
    tier: 'pro',
    isPro: true,
    activatedAt: null,
    expiresAt: null,
    codeUsed: null,
    durationDays: null,
    daysRemaining: 0,
  };
}

function getRedeemedCodes(st: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>): string[] {
  try {
    const raw = st.getItem(REDEEMED_CODES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as string[]) : [];
  } catch {
    return [];
  }
}

export function activateSubscriptionCode(
  rawCode: string,
  nowMs = Date.now(),
  storageArg?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
): { ok: true; subscription: EffectiveSubscriptionStatus; durationDays: ProDurationDays } | { ok: false; error: string } {
  const check = validateOfflineActivationCode(rawCode);
  if (!check.valid) {
    return {
      ok: false,
      error:
        check.reason === 'format'
          ? 'صيغة كود التفعيل غير مكتملة. يجب أن يكون بصيغة SMAX-XXXX-XXXX.'
          : 'كود التفعيل غير صالح. تأكد من كتابة الحروف والأرقام بشكل صحيح.',
    };
  }

  const st = getStorage(storageArg);
  if (!st) {
    return { ok: false, error: 'التخزين المحلي غير متاح حالياً.' };
  }

  const redeemed = getRedeemedCodes(st);
  if (redeemed.includes(check.normalizedCode)) {
    return {
      ok: false,
      error: 'تم استخدام كود التفعيل هذا مسبقاً على هذا الجهاز.',
    };
  }

  const current = getEffectiveSubscription(nowMs, st);
  const currentExpMs = current.isPro && current.expiresAt ? new Date(current.expiresAt).getTime() : 0;
  const baseMs = Math.max(nowMs, Number.isFinite(currentExpMs) ? currentExpMs : 0);
  const nextExpMs = baseMs + check.durationDays * 86_400_000;

  const state: SubscriptionState = {
    tier: 'pro',
    activatedAt: new Date(nowMs).toISOString(),
    expiresAt: new Date(nextExpMs).toISOString(),
    codeUsed: check.normalizedCode,
    durationDays: check.durationDays,
  };

  try {
    st.setItem(SUBSCRIPTION_KEY, JSON.stringify(state));
    st.setItem(REDEEMED_CODES_KEY, JSON.stringify([...redeemed, check.normalizedCode]));

    // Update local owner code log if this code was generated on this device
    const ownerCodes = getOwnerGeneratedCodes(st);
    const session = loadAuthSession(st);
    const updatedOwnerCodes = ownerCodes.map((entry) =>
      entry.code === check.normalizedCode
        ? {
            ...entry,
            redeemedAt: new Date(nowMs).toISOString(),
            redeemedBy: session?.name || 'مستخدم التطبيق',
          }
        : entry
    );
    st.setItem(OWNER_CODES_KEY, JSON.stringify(updatedOwnerCodes));
  } catch {
    return { ok: false, error: 'تعذر حفظ حالة الاشتراك محلياً.' };
  }

  notifySubscriptionUpdated();
  return {
    ok: true,
    subscription: getEffectiveSubscription(nowMs, st),
    durationDays: check.durationDays,
  };
}

export function getDailyAiUsage(
  nowMs = Date.now(),
  storageArg?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
): DailyAiUsageState {
  const today = getLocalDateKey(nowMs);
  const st = getStorage(storageArg);
  if (!st) return { date: today, count: 0 };
  try {
    const raw = st.getItem(DAILY_AI_USAGE_KEY);
    if (!raw) return { date: today, count: 0 };
    const parsed = JSON.parse(raw) as DailyAiUsageState;
    if (parsed.date === today && typeof parsed.count === 'number' && parsed.count >= 0) {
      return { date: today, count: parsed.count };
    }
  } catch {
    // reset for today
  }
  return { date: today, count: 0 };
}

export function canUseAiOrTranslate(
  nowMs = Date.now(),
  storageArg?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
): DailyAiQuotaStatus {
  const usage = getDailyAiUsage(nowMs, storageArg);
  return {
    allowed: true,
    isPro: true,
    used: usage.count,
    remaining: Number.POSITIVE_INFINITY,
    limit: Number.POSITIVE_INFINITY,
  };
}

export function consumeDailyAiUse(
  nowMs = Date.now(),
  storageArg?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
): DailyAiQuotaStatus {
  const st = getStorage(storageArg);
  return canUseAiOrTranslate(nowMs, st ?? undefined);
}

export function verifyOwnerPin(pin: string): boolean {
  return pin.trim() === OWNER_ADMIN_PIN;
}

export function getOwnerGeneratedCodes(
  storageArg?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
): OwnerGeneratedCode[] {
  const st = getStorage(storageArg);
  if (!st) return [];
  try {
    const raw = st.getItem(OWNER_CODES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as OwnerGeneratedCode[]) : [];
  } catch {
    return [];
  }
}

export function generateOwnerActivationCode(
  durationDays: ProDurationDays,
  storageArg?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>,
  randomFn: () => number = Math.random
): OwnerGeneratedCode {
  const code = generateOfflineActivationCode(durationDays, randomFn);
  const record: OwnerGeneratedCode = {
    code,
    durationDays,
    createdAt: new Date().toISOString(),
    redeemedAt: null,
    redeemedBy: null,
  };
  const st = getStorage(storageArg);
  if (st) {
    try {
      const existing = getOwnerGeneratedCodes(st);
      st.setItem(OWNER_CODES_KEY, JSON.stringify([record, ...existing].slice(0, 100)));
    } catch {
      // ignore
    }
  }
  return record;
}

export function deleteOwnerGeneratedCode(
  code: string,
  storageArg?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
): OwnerGeneratedCode[] {
  const st = getStorage(storageArg);
  if (!st) return [];
  const next = getOwnerGeneratedCodes(st).filter((c) => c.code !== code);
  try {
    st.setItem(OWNER_CODES_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}
