/**
 * Pure geometry math for the interactive movable/resizable PDF translation selection box.
 * Coordinates are percentages (0..100) relative to the page surface.
 */

export interface CropRectPct {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export type CropHandle = 'move' | 'n' | 's' | 'e' | 'w' | 'nw' | 'ne' | 'sw' | 'se';

export const MIN_CROP_WIDTH = 6;
export const MIN_CROP_HEIGHT = 4;
const MIN_EDGE = 1;
const MAX_EDGE = 99;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function normalizeCropRect(rect: CropRectPct): CropRectPct {
  const x1 = clamp(Math.min(rect.x1, rect.x2), MIN_EDGE, MAX_EDGE);
  const y1 = clamp(Math.min(rect.y1, rect.y2), MIN_EDGE, MAX_EDGE);
  const x2 = clamp(Math.max(rect.x1, rect.x2), MIN_EDGE, MAX_EDGE);
  const y2 = clamp(Math.max(rect.y1, rect.y2), MIN_EDGE, MAX_EDGE);
  return { x1, y1, x2, y2 };
}

export function createDefaultCropRect(): CropRectPct {
  return { x1: 12, y1: 28, x2: 88, y2: 56 };
}

/**
 * Computes a comfortable default crop box centered inside the currently visible vertical slice
 * of a page (in 0..100 page percentage coordinates).
 */
export function computeVisibleDefaultCropRect(
  visibleTopPct: number,
  visibleBottomPct: number
): CropRectPct {
  const safeTop = clamp(visibleTopPct, MIN_EDGE, MAX_EDGE - MIN_CROP_HEIGHT);
  const safeBottom = clamp(visibleBottomPct, safeTop + MIN_CROP_HEIGHT, MAX_EDGE);
  const visibleHeight = safeBottom - safeTop;
  const targetHeight = clamp(visibleHeight * 0.36, 12, 34);
  const center = (safeTop + safeBottom) / 2;
  const y1 = clamp(center - targetHeight / 2, MIN_EDGE + 1, MAX_EDGE - targetHeight - 1);
  return {
    x1: 10,
    y1,
    x2: 90,
    y2: y1 + targetHeight,
  };
}

/**
 * Ensures a newly drawn drag rect has a sensible minimum size before entering adjust mode.
 * Returns null if the user only tapped accidentally.
 */
export function finalizeDrawnCropRect(
  raw: CropRectPct,
  minDrawWidth = 2.5,
  minDrawHeight = 2.0
): CropRectPct | null {
  const n = normalizeCropRect(raw);
  const w = n.x2 - n.x1;
  const h = n.y2 - n.y1;
  if (w < minDrawWidth || h < minDrawHeight) return null;

  let { x1, y1, x2, y2 } = n;
  if (x2 - x1 < MIN_CROP_WIDTH) {
    const cx = (x1 + x2) / 2;
    x1 = clamp(cx - MIN_CROP_WIDTH / 2, MIN_EDGE, MAX_EDGE - MIN_CROP_WIDTH);
    x2 = x1 + MIN_CROP_WIDTH;
  }
  if (y2 - y1 < MIN_CROP_HEIGHT) {
    const cy = (y1 + y2) / 2;
    y1 = clamp(cy - MIN_CROP_HEIGHT / 2, MIN_EDGE, MAX_EDGE - MIN_CROP_HEIGHT);
    y2 = y1 + MIN_CROP_HEIGHT;
  }
  return { x1, y1, x2, y2 };
}

/**
 * Applies a pointer delta (dx, dy in percentage points) to an initial crop rect
 * according to the active handle ('move' or one of the 8 resize handles).
 */
export function applyCropHandleDrag(
  startRect: CropRectPct,
  handle: CropHandle,
  dx: number,
  dy: number
): CropRectPct {
  const s = normalizeCropRect(startRect);
  const w = s.x2 - s.x1;
  const h = s.y2 - s.y1;

  if (handle === 'move') {
    const nextX1 = clamp(s.x1 + dx, MIN_EDGE, MAX_EDGE - w);
    const nextY1 = clamp(s.y1 + dy, MIN_EDGE, MAX_EDGE - h);
    return {
      x1: nextX1,
      y1: nextY1,
      x2: nextX1 + w,
      y2: nextY1 + h,
    };
  }

  let { x1, y1, x2, y2 } = s;

  if (handle.includes('w')) {
    x1 = clamp(s.x1 + dx, MIN_EDGE, s.x2 - MIN_CROP_WIDTH);
  }
  if (handle.includes('e')) {
    x2 = clamp(s.x2 + dx, s.x1 + MIN_CROP_WIDTH, MAX_EDGE);
  }
  if (handle.includes('n')) {
    y1 = clamp(s.y1 + dy, MIN_EDGE, s.y2 - MIN_CROP_HEIGHT);
  }
  if (handle.includes('s')) {
    y2 = clamp(s.y2 + dy, s.y1 + MIN_CROP_HEIGHT, MAX_EDGE);
  }

  return { x1, y1, x2, y2 };
}
