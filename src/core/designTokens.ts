import type { AccentColorOption } from '../contract/types.ts';

export type NumeralStyle = 'western' | 'arabic_indic';

export interface DesignPalette {
  bg: string;
  surface: string;
  surfaceElevated: string;
  surfaceSubtle: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  border: string;
  borderStrong: string;
  danger: string;
  dangerSoft: string;
  success: string;
  successSoft: string;
  warning: string;
  warningSoft: string;
}

export const LIGHT_PALETTE: DesignPalette = {
  bg: '#F1F5FA',
  surface: '#FFFFFF',
  surfaceElevated: '#F8FAFD',
  surfaceSubtle: '#E8EEF6',
  text: '#0B1220',
  textSecondary: '#334155',
  textMuted: '#475569',
  border: '#D2DCE9',
  borderStrong: '#64748B',
  danger: '#B91C1C',
  dangerSoft: '#FEF2F2',
  success: '#047857',
  successSoft: '#ECFDF5',
  warning: '#92400E',
  warningSoft: '#FFFBEB',
};

// 80% Elevated Matte — Obsidian & Charcoal Slate
export const DARK_PALETTE: DesignPalette = {
  bg: '#0B0F17',
  surface: '#121926',
  surfaceElevated: '#1A2333',
  surfaceSubtle: '#151E2E',
  text: '#F1F5F9',
  textSecondary: '#CBD5E1',
  textMuted: '#94A3B8',
  border: '#253044',
  borderStrong: '#64748B',
  danger: '#FCA5A5',
  dangerSoft: '#3B1820',
  success: '#6EE7B7',
  successSoft: '#0E2F26',
  warning: '#FCD34D',
  warningSoft: '#36270B',
};

export interface AccentTokenSet {
  id: AccentColorOption;
  labelAr: string;
  labelEn: string;
  light: string;
  lightHover: string;
  lightTextOnAccent: string;
  lightSoft: string;
  dark: string;
  darkHover: string;
  darkTextOnAccent: string;
  darkSoft: string;
}

export const ACCENT_TOKEN_SETS: Record<AccentColorOption, AccentTokenSet> = {
  sky: {
    id: 'sky',
    labelAr: 'أزرق سماوي',
    labelEn: 'Sky Blue',
    light: '#0369A1',
    lightHover: '#075985',
    lightTextOnAccent: '#FFFFFF',
    lightSoft: '#E0F2FE',
    dark: '#38BDF8',
    darkHover: '#7DD3FC',
    darkTextOnAccent: '#082F49',
    darkSoft: '#082F49',
  },
  emerald: {
    id: 'emerald',
    labelAr: 'زمردي',
    labelEn: 'Emerald',
    light: '#047857',
    lightHover: '#065F46',
    lightTextOnAccent: '#FFFFFF',
    lightSoft: '#D1FAE5',
    dark: '#34D399',
    darkHover: '#6EE7B7',
    darkTextOnAccent: '#022C22',
    darkSoft: '#064E3B',
  },
  violet: {
    id: 'violet',
    labelAr: 'بنفسجي',
    labelEn: 'Violet',
    light: '#6D28D9',
    lightHover: '#5B21B6',
    lightTextOnAccent: '#FFFFFF',
    lightSoft: '#EDE9FE',
    dark: '#C4B5FD',
    darkHover: '#DDD6FE',
    darkTextOnAccent: '#2E1065',
    darkSoft: '#3B0764',
  },
  amber: {
    id: 'amber',
    labelAr: 'كهرماني',
    labelEn: 'Amber',
    light: '#B45309',
    lightHover: '#92400E',
    lightTextOnAccent: '#FFFFFF',
    lightSoft: '#FEF3C7',
    dark: '#FBBF24',
    darkHover: '#FCD34D',
    darkTextOnAccent: '#451A03',
    darkSoft: '#451A03',
  },
  rose: {
    id: 'rose',
    labelAr: 'وردي داكن',
    labelEn: 'Rose',
    light: '#BE123C',
    lightHover: '#9F1239',
    lightTextOnAccent: '#FFFFFF',
    lightSoft: '#FFE4E6',
    dark: '#FDA4AF',
    darkHover: '#FECDD3',
    darkTextOnAccent: '#4C0519',
    darkSoft: '#4C0519',
  },
};

/**
 * Fixed colorblind-safe subject palette (Okabe-Ito inspired)
 * Ensures distinct hues for deuteranopia/protanopia/tritanopia.
 */
export const SUBJECT_COLOR_PALETTE = [
  '#0072B2', // Blue
  '#D55E00', // Vermilion
  '#009E73', // Bluish Green
  '#CC79A7', // Reddish Purple
  '#E69F00', // Orange
  '#56B4E9', // Sky Blue
  '#332288', // Indigo
  '#882255', // Wine
] as const;

export function getAccessibleSubjectColor(key: string): string {
  const input = (key || '').trim();
  if (!input) return SUBJECT_COLOR_PALETTE[0];
  let hash = 0;
  for (let i = 0; i < input.length; i += 1) {
    hash = (hash * 31 + input.charCodeAt(i)) >>> 0;
  }
  return SUBJECT_COLOR_PALETTE[hash % SUBJECT_COLOR_PALETTE.length];
}

export const SPACING_SCALE = {
  1: '0.25rem', // 4px
  2: '0.5rem',  // 8px
  3: '0.75rem', // 12px
  4: '1rem',    // 16px
  5: '1.25rem', // 20px
  6: '1.5rem',  // 24px
  8: '2rem',    // 32px
  10: '2.5rem', // 40px
  12: '3rem',   // 48px
} as const;

export const MOTION_DURATION_MS = {
  fast: 150,
  base: 200,
  slow: 300,
} as const;

const ARABIC_INDIC_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];

export function toArabicIndicDigits(value: string | number): string {
  return String(value).replace(/[0-9]/g, (d) => ARABIC_INDIC_DIGITS[Number(d)] ?? d);
}

export function formatLocaleNumber(
  value: number | string,
  language: 'ar' | 'en',
  numeralStyle: NumeralStyle = 'western'
): string {
  const str = String(value);
  if (language === 'ar' && numeralStyle === 'arabic_indic') {
    return toArabicIndicDigits(str);
  }
  return str;
}
