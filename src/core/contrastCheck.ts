import {
  ACCENT_TOKEN_SETS,
  DARK_PALETTE,
  LIGHT_PALETTE,
  type AccentTokenSet,
} from './designTokens.ts';

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export interface ContrastAuditResult {
  name: string;
  mode: 'light' | 'dark';
  fg: string;
  bg: string;
  ratio: number;
  minRequired: number;
  pass: boolean;
}

export function hexToRgb(hex: string): RgbColor {
  const clean = hex.trim().replace(/^#/, '');
  const expanded =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(expanded)) {
    throw new Error(`Invalid hex color: ${hex}`);
  }
  return {
    r: parseInt(expanded.slice(0, 2), 16),
    g: parseInt(expanded.slice(2, 4), 16),
    b: parseInt(expanded.slice(4, 6), 16),
  };
}

function srgbChannelToLinear(c: number): number {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

export function relativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const R = srgbChannelToLinear(r);
  const G = srgbChannelToLinear(g);
  const B = srgbChannelToLinear(b);
  return 0.2126 * R + 0.7152 * G + 0.0722 * B;
}

export function contrastRatio(fgHex: string, bgHex: string): number {
  const l1 = relativeLuminance(fgHex);
  const l2 = relativeLuminance(bgHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}

function check(
  name: string,
  mode: 'light' | 'dark',
  fg: string,
  bg: string,
  minRequired: number
): ContrastAuditResult {
  const ratio = contrastRatio(fg, bg);
  return {
    name,
    mode,
    fg,
    bg,
    ratio,
    minRequired,
    pass: ratio >= minRequired,
  };
}

export function auditDesignPalette(): ContrastAuditResult[] {
  const results: ContrastAuditResult[] = [
    // Light mode text pairs (>= 4.5:1)
    check('text / bg', 'light', LIGHT_PALETTE.text, LIGHT_PALETTE.bg, 4.5),
    check('text / surface', 'light', LIGHT_PALETTE.text, LIGHT_PALETTE.surface, 4.5),
    check('textSecondary / surface', 'light', LIGHT_PALETTE.textSecondary, LIGHT_PALETTE.surface, 4.5),
    check('textMuted / surface', 'light', LIGHT_PALETTE.textMuted, LIGHT_PALETTE.surface, 4.5),
    check('textMuted / bg', 'light', LIGHT_PALETTE.textMuted, LIGHT_PALETTE.bg, 4.5),
    check('textMuted / surfaceSubtle', 'light', LIGHT_PALETTE.textMuted, LIGHT_PALETTE.surfaceSubtle, 4.5),
    check('danger / dangerSoft', 'light', LIGHT_PALETTE.danger, LIGHT_PALETTE.dangerSoft, 4.5),
    check('success / successSoft', 'light', LIGHT_PALETTE.success, LIGHT_PALETTE.successSoft, 4.5),
    check('warning / warningSoft', 'light', LIGHT_PALETTE.warning, LIGHT_PALETTE.warningSoft, 4.5),
    // Light mode UI borders (>= 3.0:1)
    check('borderStrong / surface', 'light', LIGHT_PALETTE.borderStrong, LIGHT_PALETTE.surface, 3.0),

    // Dark mode text pairs (>= 4.5:1)
    check('text / bg', 'dark', DARK_PALETTE.text, DARK_PALETTE.bg, 4.5),
    check('text / surface', 'dark', DARK_PALETTE.text, DARK_PALETTE.surface, 4.5),
    check('textSecondary / surface', 'dark', DARK_PALETTE.textSecondary, DARK_PALETTE.surface, 4.5),
    check('textMuted / surface', 'dark', DARK_PALETTE.textMuted, DARK_PALETTE.surface, 4.5),
    check('textMuted / bg', 'dark', DARK_PALETTE.textMuted, DARK_PALETTE.bg, 4.5),
    check('textMuted / surfaceSubtle', 'dark', DARK_PALETTE.textMuted, DARK_PALETTE.surfaceSubtle, 4.5),
    check('danger / dangerSoft', 'dark', DARK_PALETTE.danger, DARK_PALETTE.dangerSoft, 4.5),
    check('success / successSoft', 'dark', DARK_PALETTE.success, DARK_PALETTE.successSoft, 4.5),
    check('warning / warningSoft', 'dark', DARK_PALETTE.warning, DARK_PALETTE.warningSoft, 4.5),
    // Dark mode UI borders (>= 3.0:1)
    check('borderStrong / surface', 'dark', DARK_PALETTE.borderStrong, DARK_PALETTE.surface, 3.0),
  ];

  // All 5 selectable accents in both light and dark modes
  (Object.values(ACCENT_TOKEN_SETS) as AccentTokenSet[]).forEach((accent) => {
    results.push(
      check(`accent:${accent.id} fg / solid`, 'light', accent.lightTextOnAccent, accent.light, 4.5),
      check(`accent:${accent.id} solid / surface`, 'light', accent.light, LIGHT_PALETTE.surface, 4.5),
      check(`accent:${accent.id} solid / soft`, 'light', accent.light, accent.lightSoft, 4.5),
      check(`accent:${accent.id} fg / solid`, 'dark', accent.darkTextOnAccent, accent.dark, 4.5),
      check(`accent:${accent.id} solid / surface`, 'dark', accent.dark, DARK_PALETTE.surface, 4.5),
      check(`accent:${accent.id} solid / soft`, 'dark', accent.dark, accent.darkSoft, 4.5)
    );
  });

  return results;
}
