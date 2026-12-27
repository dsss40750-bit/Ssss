import type { AngleUnit, NumberFormatMode } from '../../contract/calculator.ts';

export type CalcThemeId =
  | 'app_sync'
  | 'classic_dark'
  | 'light_matte'
  | 'deep_slate'
  | 'emerald_lab'
  | 'amber_studio';
export type KeypadMode = 'full' | 'pocket';
export type OutputFormatMode = 'MATH' | 'DEC';
export type FractionDisplayMode = 'improper' | 'mixed';

export interface CalcTheme {
  id: CalcThemeId;
  nameAr: string;
  nameEn: string;
  bodyBg: string;
  bodyBorder: string;
  lcdBg: string;
  lcdText: string;
  lcdSubText: string;
  lcdBorder: string;
  statusBarBg: string;
  statusActive: string;
  statusMuted: string;
  keyNumBg: string;
  keyNumText: string;
  keyNumBorder: string;
  keyFnBg: string;
  keyFnText: string;
  keyFnBorder: string;
  keyOpBg: string;
  keyOpText: string;
  keyClearBg: string;
  keyClearText: string;
  keyEqBg: string;
  keyEqText: string;
  shiftColor: string;
  shiftActiveBg: string;
  alphaColor: string;
  alphaActiveBg: string;
  dpadBg: string;
  dpadArrow: string;
  dpadCenter: string;
  toolbarBtnBg: string;
  toolbarBtnText: string;
  accentPillBg: string;
  accentPillText: string;
  drawerBg: string;
  drawerCardBg: string;
  drawerText: string;
  drawerMuted: string;
  previewSwatches: [string, string, string];
}

export const CALC_THEMES: Record<CalcThemeId, CalcTheme> = {
  app_sync: {
    id: 'app_sync',
    nameAr: 'متوافق مع سمة التطبيق (تلقائي)',
    nameEn: 'App Theme (Auto)',
    bodyBg: 'smax-calc-body',
    bodyBorder: 'smax-calc-body-border',
    lcdBg: 'smax-calc-lcd',
    lcdText: 'smax-calc-lcd-text',
    lcdSubText: 'smax-calc-lcd-sub',
    lcdBorder: 'smax-calc-lcd-border',
    statusBarBg: 'smax-calc-statusbar',
    statusActive: 'smax-calc-status-active',
    statusMuted: 'smax-calc-status-muted',
    keyNumBg: 'smax-calc-key-num',
    keyNumText: 'smax-calc-key-num-text',
    keyNumBorder: 'smax-calc-key-border',
    keyFnBg: 'smax-calc-key-fn',
    keyFnText: 'smax-calc-key-fn-text',
    keyFnBorder: 'smax-calc-key-fn-border',
    keyOpBg: 'smax-calc-key-op',
    keyOpText: 'smax-calc-key-op-text',
    keyClearBg: 'smax-calc-key-clear',
    keyClearText: 'smax-calc-key-clear-text',
    keyEqBg: 'smax-calc-key-eq',
    keyEqText: 'smax-calc-key-eq-text',
    shiftColor: 'smax-calc-shift',
    shiftActiveBg: 'bg-amber-400 text-slate-950 border-amber-500',
    alphaColor: 'smax-calc-alpha',
    alphaActiveBg: 'bg-violet-500 text-white border-violet-600',
    dpadBg: 'smax-calc-dpad',
    dpadArrow: 'smax-calc-dpad-arrow',
    dpadCenter: 'smax-calc-dpad-center',
    toolbarBtnBg: 'smax-calc-toolbar-btn',
    toolbarBtnText: 'smax-calc-toolbar-text',
    accentPillBg: 'smax-calc-accent-pill',
    accentPillText: 'smax-calc-accent-pill-text',
    drawerBg: 'smax-calc-drawer',
    drawerCardBg: 'smax-calc-drawer-card',
    drawerText: 'smax-calc-drawer-text',
    drawerMuted: 'smax-calc-drawer-muted',
    previewSwatches: ['var(--smax-surface)', 'var(--smax-accent)', 'var(--smax-text)'],
  },
  classic_dark: {
    id: 'classic_dark',
    nameAr: 'كلاسيك داكن (Casio)',
    nameEn: 'Classic Dark',
    bodyBg: 'bg-[#0b0c10]',
    bodyBorder: 'border-zinc-800',
    lcdBg: 'bg-[#cfd8dc]',
    lcdText: 'text-[#0e1518]',
    lcdSubText: 'text-[#37474f]',
    lcdBorder: 'border-[#90a4ae]',
    statusBarBg: 'bg-[#0b0c10]',
    statusActive: 'text-slate-100',
    statusMuted: 'text-zinc-600',
    keyNumBg: 'bg-[#2a2d34] hover:bg-[#353942] active:bg-[#1f2127]',
    keyNumText: 'text-white',
    keyNumBorder: 'border-[#40444f]',
    keyFnBg: 'bg-[#565961] hover:bg-[#646872] active:bg-[#464950]',
    keyFnText: 'text-white',
    keyFnBorder: 'border-[#6d717c]',
    keyOpBg: 'bg-[#363942] hover:bg-[#434752] active:bg-[#282a31]',
    keyOpText: 'text-white',
    keyClearBg: 'bg-[#e69a5c] hover:bg-[#efab72] active:bg-[#d88948]',
    keyClearText: 'text-[#1b120b]',
    keyEqBg: 'bg-[#3b3f4a] hover:bg-[#4a4f5d] active:bg-[#2d3039]',
    keyEqText: 'text-white',
    shiftColor: 'text-[#facc15]',
    shiftActiveBg: 'bg-[#facc15] text-black border-[#eab308]',
    alphaColor: 'text-[#a78bfa]',
    alphaActiveBg: 'bg-[#a78bfa] text-black border-[#8b5cf6]',
    dpadBg: 'bg-[#5c5f68]',
    dpadArrow: 'text-[#cbd5e1]',
    dpadCenter: 'bg-[#0b0c10]',
    toolbarBtnBg: 'bg-[#1f2229] hover:bg-[#2c303a] border-[#383c47]',
    toolbarBtnText: 'text-slate-100',
    accentPillBg: 'bg-[#b388eb] hover:bg-[#c39ef3]',
    accentPillText: 'text-[#170e24]',
    drawerBg: 'bg-[#101216]',
    drawerCardBg: 'bg-[#1c2026]',
    drawerText: 'text-slate-100',
    drawerMuted: 'text-slate-400',
    previewSwatches: ['#0b0c10', '#cfd8dc', '#e69a5c'],
  },
  light_matte: {
    id: 'light_matte',
    nameAr: 'فاتح مطفي',
    nameEn: 'Light Matte',
    bodyBg: 'bg-[#e8edf2]',
    bodyBorder: 'border-slate-300',
    lcdBg: 'bg-[#f8fafc]',
    lcdText: 'text-slate-900',
    lcdSubText: 'text-slate-500',
    lcdBorder: 'border-slate-300',
    statusBarBg: 'bg-[#dfe6ee]',
    statusActive: 'text-slate-900',
    statusMuted: 'text-slate-400',
    keyNumBg: 'bg-white hover:bg-slate-50 active:bg-slate-100',
    keyNumText: 'text-slate-900',
    keyNumBorder: 'border-slate-300',
    keyFnBg: 'bg-[#cbd5e1] hover:bg-[#bcc8d6] active:bg-[#aebccb]',
    keyFnText: 'text-slate-900',
    keyFnBorder: 'border-slate-400/60',
    keyOpBg: 'bg-[#dbeafe] hover:bg-[#bfdbfe] active:bg-[#93c5fd]',
    keyOpText: 'text-sky-950',
    keyClearBg: 'bg-[#f59e0b] hover:bg-[#fbbf24] active:bg-[#d97706]',
    keyClearText: 'text-slate-950',
    keyEqBg: 'bg-[#0369a1] hover:bg-[#0284c7] active:bg-[#075985]',
    keyEqText: 'text-white',
    shiftColor: 'text-amber-700',
    shiftActiveBg: 'bg-amber-500 text-white border-amber-600',
    alphaColor: 'text-violet-700',
    alphaActiveBg: 'bg-violet-600 text-white border-violet-700',
    dpadBg: 'bg-slate-300',
    dpadArrow: 'text-slate-700',
    dpadCenter: 'bg-white',
    toolbarBtnBg: 'bg-white hover:bg-slate-100 border-slate-300',
    toolbarBtnText: 'text-slate-800',
    accentPillBg: 'bg-violet-600 hover:bg-violet-700',
    accentPillText: 'text-white',
    drawerBg: 'bg-slate-100',
    drawerCardBg: 'bg-white',
    drawerText: 'text-slate-900',
    drawerMuted: 'text-slate-500',
    previewSwatches: ['#e8edf2', '#f8fafc', '#0369a1'],
  },
  deep_slate: {
    id: 'deep_slate',
    nameAr: 'أزرق ليلي',
    nameEn: 'Deep Slate',
    bodyBg: 'bg-[#0f172a]',
    bodyBorder: 'border-slate-700',
    lcdBg: 'bg-[#dbeafe]',
    lcdText: 'text-[#0c1a2e]',
    lcdSubText: 'text-[#335070]',
    lcdBorder: 'border-[#93c5fd]',
    statusBarBg: 'bg-[#0b1222]',
    statusActive: 'text-sky-100',
    statusMuted: 'text-slate-600',
    keyNumBg: 'bg-[#1e293b] hover:bg-[#27354b] active:bg-[#172030]',
    keyNumText: 'text-slate-50',
    keyNumBorder: 'border-slate-700',
    keyFnBg: 'bg-[#334155] hover:bg-[#3f5068] active:bg-[#273344]',
    keyFnText: 'text-slate-100',
    keyFnBorder: 'border-slate-600',
    keyOpBg: 'bg-[#1d4ed8]/30 hover:bg-[#1d4ed8]/45 active:bg-[#1d4ed8]/20',
    keyOpText: 'text-sky-100',
    keyClearBg: 'bg-[#f97316] hover:bg-[#fb923c] active:bg-[#ea580c]',
    keyClearText: 'text-slate-950',
    keyEqBg: 'bg-[#0284c7] hover:bg-[#0ea5e9] active:bg-[#0369a1]',
    keyEqText: 'text-white',
    shiftColor: 'text-amber-300',
    shiftActiveBg: 'bg-amber-400 text-slate-950 border-amber-500',
    alphaColor: 'text-indigo-300',
    alphaActiveBg: 'bg-indigo-400 text-slate-950 border-indigo-500',
    dpadBg: 'bg-[#334155]',
    dpadArrow: 'text-sky-200',
    dpadCenter: 'bg-[#0f172a]',
    toolbarBtnBg: 'bg-[#1e293b] hover:bg-[#2b3b52] border-slate-700',
    toolbarBtnText: 'text-sky-100',
    accentPillBg: 'bg-sky-400 hover:bg-sky-300',
    accentPillText: 'text-slate-950',
    drawerBg: 'bg-[#0b1222]',
    drawerCardBg: 'bg-[#152036]',
    drawerText: 'text-slate-100',
    drawerMuted: 'text-slate-400',
    previewSwatches: ['#0f172a', '#dbeafe', '#0284c7'],
  },
  emerald_lab: {
    id: 'emerald_lab',
    nameAr: 'مختبر زمردي',
    nameEn: 'Emerald Lab',
    bodyBg: 'bg-[#0a1412]',
    bodyBorder: 'border-emerald-950',
    lcdBg: 'bg-[#d1e7dd]',
    lcdText: 'text-[#0a231b]',
    lcdSubText: 'text-[#2e5a4a]',
    lcdBorder: 'border-[#75b798]',
    statusBarBg: 'bg-[#070f0d]',
    statusActive: 'text-emerald-100',
    statusMuted: 'text-emerald-900',
    keyNumBg: 'bg-[#162723] hover:bg-[#1e3530] active:bg-[#101c19]',
    keyNumText: 'text-emerald-50',
    keyNumBorder: 'border-emerald-900/70',
    keyFnBg: 'bg-[#26423b] hover:bg-[#31554c] active:bg-[#1c322c]',
    keyFnText: 'text-emerald-50',
    keyFnBorder: 'border-emerald-800/70',
    keyOpBg: 'bg-[#0f766e]/40 hover:bg-[#0f766e]/55 active:bg-[#0f766e]/25',
    keyOpText: 'text-emerald-100',
    keyClearBg: 'bg-[#e9a059] hover:bg-[#f2b372] active:bg-[#d88d42]',
    keyClearText: 'text-[#1c1108]',
    keyEqBg: 'bg-[#059669] hover:bg-[#10b981] active:bg-[#047857]',
    keyEqText: 'text-white',
    shiftColor: 'text-amber-300',
    shiftActiveBg: 'bg-amber-400 text-black border-amber-500',
    alphaColor: 'text-teal-300',
    alphaActiveBg: 'bg-teal-400 text-black border-teal-500',
    dpadBg: 'bg-[#2d4c45]',
    dpadArrow: 'text-emerald-100',
    dpadCenter: 'bg-[#0a1412]',
    toolbarBtnBg: 'bg-[#162723] hover:bg-[#223c36] border-emerald-900',
    toolbarBtnText: 'text-emerald-100',
    accentPillBg: 'bg-emerald-400 hover:bg-emerald-300',
    accentPillText: 'text-[#051a14]',
    drawerBg: 'bg-[#070f0d]',
    drawerCardBg: 'bg-[#12201d]',
    drawerText: 'text-emerald-50',
    drawerMuted: 'text-emerald-400/70',
    previewSwatches: ['#0a1412', '#d1e7dd', '#059669'],
  },
  amber_studio: {
    id: 'amber_studio',
    nameAr: 'كهرمان دافئ',
    nameEn: 'Amber Studio',
    bodyBg: 'bg-[#16120f]',
    bodyBorder: 'border-stone-800',
    lcdBg: 'bg-[#f1e9d8]',
    lcdText: 'text-[#1f170f]',
    lcdSubText: 'text-[#6a5743]',
    lcdBorder: 'border-[#c8b798]',
    statusBarBg: 'bg-[#110d0b]',
    statusActive: 'text-amber-100',
    statusMuted: 'text-stone-600',
    keyNumBg: 'bg-[#29221d] hover:bg-[#352c25] active:bg-[#1f1a16]',
    keyNumText: 'text-amber-50',
    keyNumBorder: 'border-stone-700',
    keyFnBg: 'bg-[#463a31] hover:bg-[#55473c] active:bg-[#382f27]',
    keyFnText: 'text-amber-50',
    keyFnBorder: 'border-stone-600',
    keyOpBg: 'bg-[#78350f]/50 hover:bg-[#78350f]/70 active:bg-[#78350f]/35',
    keyOpText: 'text-amber-100',
    keyClearBg: 'bg-[#ea8c55] hover:bg-[#f2a273] active:bg-[#d67841]',
    keyClearText: 'text-[#1f1008]',
    keyEqBg: 'bg-[#d97706] hover:bg-[#f59e0b] active:bg-[#b45309]',
    keyEqText: 'text-white',
    shiftColor: 'text-amber-300',
    shiftActiveBg: 'bg-amber-400 text-black border-amber-500',
    alphaColor: 'text-rose-300',
    alphaActiveBg: 'bg-rose-400 text-black border-rose-500',
    dpadBg: 'bg-[#4c4036]',
    dpadArrow: 'text-amber-100',
    dpadCenter: 'bg-[#16120f]',
    toolbarBtnBg: 'bg-[#29221d] hover:bg-[#382f28] border-stone-700',
    toolbarBtnText: 'text-amber-100',
    accentPillBg: 'bg-amber-400 hover:bg-amber-300',
    accentPillText: 'text-[#1f1205]',
    drawerBg: 'bg-[#110d0b]',
    drawerCardBg: 'bg-[#1f1915]',
    drawerText: 'text-amber-50',
    drawerMuted: 'text-stone-400',
    previewSwatches: ['#16120f', '#f1e9d8', '#d97706'],
  },
};

export const CALC_PREFS_STORAGE_KEY = 'smax_calc_prefs_v2';
const LEGACY_CALC_PREFS_KEY = 'smax_calc_prefs_v1';

export interface CalcPrefs {
  themeId: CalcThemeId;
  keypadMode: KeypadMode;
  angleUnit: AngleUnit;
  outputFormat: OutputFormatMode;
  fractionMode: FractionDisplayMode;
  numberFormat: NumberFormatMode;
  fixDigits: number;
  digitGrouping: boolean;
  haptics: boolean;
}

export const DEFAULT_CALC_PREFS: CalcPrefs = {
  themeId: 'app_sync',
  keypadMode: 'full',
  angleUnit: 'DEG',
  outputFormat: 'MATH',
  fractionMode: 'improper',
  numberFormat: 'NORM',
  fixDigits: 10,
  digitGrouping: true,
  haptics: true,
};

export function loadCalcPrefs(): CalcPrefs {
  try {
    if (typeof localStorage === 'undefined') return DEFAULT_CALC_PREFS;
    const raw = localStorage.getItem(CALC_PREFS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<CalcPrefs>;
      const themeId =
        parsed.themeId && parsed.themeId in CALC_THEMES ? parsed.themeId : DEFAULT_CALC_PREFS.themeId;
      return {
        ...DEFAULT_CALC_PREFS,
        ...parsed,
        themeId,
        fixDigits: Math.min(10, Math.max(0, Number(parsed.fixDigits ?? DEFAULT_CALC_PREFS.fixDigits))),
      };
    }
    // Smooth upgrade from v1: preserve user calculation settings while adopting app_sync theme by default
    const legacyRaw = localStorage.getItem(LEGACY_CALC_PREFS_KEY);
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw) as Partial<CalcPrefs>;
      return {
        ...DEFAULT_CALC_PREFS,
        ...legacy,
        themeId: 'app_sync',
        fixDigits: Math.min(10, Math.max(0, Number(legacy.fixDigits ?? DEFAULT_CALC_PREFS.fixDigits))),
      };
    }
    return DEFAULT_CALC_PREFS;
  } catch {
    return DEFAULT_CALC_PREFS;
  }
}

export function saveCalcPrefs(prefs: CalcPrefs): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(CALC_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}
