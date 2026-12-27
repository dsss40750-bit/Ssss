export type HapticKind = 'light' | 'medium' | 'success';

const PATTERNS: Record<HapticKind, number | number[]> = {
  light: 12,
  medium: 22,
  success: [14, 38, 18],
};

/**
 * Triggers subtle mobile haptic vibration via Web Vibration API when supported
 * and allowed by the user's haptics preference. Safe no-op on unsupported devices.
 */
export function triggerHaptic(kind: HapticKind = 'light', enabled = true): void {
  if (!enabled) return;
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  try {
    navigator.vibrate(PATTERNS[kind]);
  } catch {
    // ignore unsupported environments
  }
}
