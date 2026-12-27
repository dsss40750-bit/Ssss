/**
 * Pure performance & zoom-anchor math utilities for the PDF reader.
 * Kept DOM-free so they can be verified deterministically with node:test.
 */

export const MIN_READER_ZOOM = 0.75;
export const MAX_READER_ZOOM = 3.5;

export function clampZoom(value: number, min = MIN_READER_ZOOM, max = MAX_READER_ZOOM): number {
  if (!Number.isFinite(value)) return 1;
  return Math.max(min, Math.min(max, Number(value.toFixed(2))));
}

/**
 * Quantizes render dimensions so tiny floating-point / scrollbar fluctuations
 * do not trigger redundant canvas re-renders.
 */
export function quantizeDimension(value: number, step = 4): number {
  if (!Number.isFinite(value) || value <= 0) return 1;
  return Math.max(1, Math.round(value / step) * step);
}

/**
 * Computes optimal raster render scale and capped pixel dimensions so pages stay crisp
 * without exhausting GPU/RAM or hanging mobile WebViews at high zoom.
 */
export function computeRenderDimensions(params: {
  baseWidth: number;
  baseHeight: number;
  containerWidth: number;
  zoom: number;
  dpr: number;
  maxDpr?: number;
  maxDim?: number;
  maxPixels?: number;
}): { scale: number; width: number; height: number } {
  const {
    baseWidth,
    baseHeight,
    containerWidth,
    zoom,
    dpr,
    maxDpr = 2.5,
    maxDim = 2560,
    maxPixels = 5_500_000,
  } = params;

  const safeBaseW = Math.max(1, baseWidth);
  const safeBaseH = Math.max(1, baseHeight);
  const safeContainerW = Math.max(1, containerWidth);
  const safeZoom = clampZoom(zoom);
  const safeDpr = Math.max(1, Math.min(dpr || 1, Math.max(1, maxDpr)));

  let targetScale = (safeContainerW / safeBaseW) * safeZoom * safeDpr;
  const rawW = safeBaseW * targetScale;
  const rawH = safeBaseH * targetScale;

  if (rawW > maxDim || rawH > maxDim) {
    targetScale *= Math.min(maxDim / rawW, maxDim / rawH);
  }

  const cappedW = safeBaseW * targetScale;
  const cappedH = safeBaseH * targetScale;
  if (cappedW * cappedH > maxPixels) {
    targetScale *= Math.sqrt(maxPixels / (cappedW * cappedH));
  }

  return {
    scale: targetScale,
    width: Math.max(1, Math.round(safeBaseW * targetScale)),
    height: Math.max(1, Math.round(safeBaseH * targetScale)),
  };
}

/**
 * Builds a stable render cache key for a single page so unchanged zoom/width/rotation
 * never triggers a redundant PDF.js canvas render.
 */
export function buildPageRenderKey(params: {
  pageNumber: number;
  rotation: number;
  renderWidth: number;
  renderHeight: number;
  step?: number;
}): string {
  const step = params.step ?? 4;
  const rot = ((params.rotation % 360) + 360) % 360;
  return `${params.pageNumber}:${rot}:${quantizeDimension(params.renderWidth, step)}x${quantizeDimension(params.renderHeight, step)}`;
}

/**
 * Determines whether a resize change is meaningful enough to re-layout/re-render pages.
 * Ignores tiny shifts caused by scrollbars appearing/disappearing during zoom.
 */
export function shouldUpdateContainerWidth(prevWidth: number, nextWidth: number, thresholdPx = 6): boolean {
  if (!Number.isFinite(nextWidth) || nextWidth <= 100) return false;
  if (!Number.isFinite(prevWidth) || prevWidth <= 100) return true;
  return Math.abs(nextWidth - prevWidth) > thresholdPx;
}

/**
 * Computes the relative anchor inside a page before zoom so scrollTop can be restored
 * synchronously after zoom changes, keeping the exact same spot on the exact same page visible.
 */
export function captureZoomAnchor(params: {
  pageNumber: number;
  pageTopInScroll: number;
  pageHeight: number;
  scrollTop: number;
  viewportHeight: number;
  focalOffsetFromViewportTop?: number;
  scrollLeft?: number;
  scrollWidth?: number;
  viewportWidth?: number;
}): {
  pageNumber: number;
  pageFractionY: number;
  focalOffsetFromViewportTop: number;
  centerFractionX: number;
} {
  const safeHeight = Math.max(1, params.pageHeight);
  const focalY =
    typeof params.focalOffsetFromViewportTop === 'number'
      ? Math.max(0, Math.min(params.viewportHeight, params.focalOffsetFromViewportTop))
      : params.viewportHeight * 0.35;

  const anchorContentY = params.scrollTop + focalY;
  const rawFraction = (anchorContentY - params.pageTopInScroll) / safeHeight;
  const pageFractionY = Math.max(0, Math.min(1, rawFraction));

  const scrollWidth = Math.max(1, params.scrollWidth ?? 1);
  const viewportWidth = Math.max(0, params.viewportWidth ?? 0);
  const scrollLeft = params.scrollLeft ?? 0;
  const centerFractionX =
    scrollWidth > viewportWidth
      ? Math.max(0, Math.min(1, (scrollLeft + viewportWidth / 2) / scrollWidth))
      : 0.5;

  return {
    pageNumber: params.pageNumber,
    pageFractionY,
    focalOffsetFromViewportTop: focalY,
    centerFractionX,
  };
}

/**
 * Computes the new scrollTop and scrollLeft after zoom layout updates so the captured anchor
 * stays pinned at the same viewport offset.
 */
export function resolveZoomScrollPosition(params: {
  newPageTopInScroll: number;
  newPageHeight: number;
  focalOffsetFromViewportTop: number;
  pageFractionY: number;
  centerFractionX: number;
  newScrollWidth: number;
  viewportWidth: number;
  newScrollHeight: number;
  viewportHeight: number;
}): { scrollTop: number; scrollLeft: number } {
  const targetAnchorY = params.newPageTopInScroll + params.pageFractionY * Math.max(1, params.newPageHeight);
  const maxScrollTop = Math.max(0, params.newScrollHeight - params.viewportHeight);
  const scrollTop = Math.max(0, Math.min(maxScrollTop, targetAnchorY - params.focalOffsetFromViewportTop));

  const maxScrollLeft = Math.max(0, params.newScrollWidth - params.viewportWidth);
  const scrollLeft =
    maxScrollLeft > 0
      ? Math.max(0, Math.min(maxScrollLeft, params.centerFractionX * params.newScrollWidth - params.viewportWidth / 2))
      : 0;

  return {
    scrollTop: Math.round(scrollTop),
    scrollLeft: Math.round(scrollLeft),
  };
}

/**
 * Finds the %PDF- magic header offset within the first 2048 bytes.
 * Returns 0 when already aligned (allowing zero-copy Uint8Array views), or -1 if missing.
 */
export function findPdfHeaderOffsetInBytes(raw: Uint8Array): number {
  const limit = Math.min(raw.length - 5, 2048);
  for (let i = 0; i <= limit; i += 1) {
    if (
      raw[i] === 0x25 &&
      raw[i + 1] === 0x50 &&
      raw[i + 2] === 0x44 &&
      raw[i + 3] === 0x46 &&
      raw[i + 4] === 0x2d
    ) {
      return i;
    }
  }
  return -1;
}

/**
 * Determines whether a page should keep its rendered bitmap warm in memory
 * based on viewport intersection and distance from currentPage.
 */
export function shouldKeepPageRendered(params: {
  pageNumber: number;
  currentPage: number;
  isInViewport: boolean;
  scrollMode: 'single' | 'continuous';
  activeOverscan?: number;
}): boolean {
  if (params.scrollMode === 'single') {
    return params.pageNumber === params.currentPage;
  }
  if (params.isInViewport) return true;
  const overscan = params.activeOverscan ?? 2;
  return Math.abs(params.pageNumber - params.currentPage) <= overscan;
}

/**
 * Computes the aspect ratio (height / width) clamped to sensible page proportions
 * so corrupted or extreme PDF MediaBox values cannot collapse or explode layout.
 */
export function safePageAspectRatio(width: number, height: number, fallback = 1.414): number {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return fallback;
  }
  const ratio = height / width;
  if (!Number.isFinite(ratio)) return fallback;
  return Math.max(0.4, Math.min(3.0, ratio));
}

export interface TouchTapPoint {
  x: number;
  y: number;
  time: number;
}

/**
 * Returns true only when a single-finger touch started and ended nearly in place
 * within a brief tap duration, rejecting horizontal/vertical swipes and drags.
 */
export function isStationaryTap(params: {
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  durationMs: number;
  moved: boolean;
  multiTouch: boolean;
  maxMovePx?: number;
  maxDurationMs?: number;
}): boolean {
  if (params.moved || params.multiTouch) return false;
  const maxMove = params.maxMovePx ?? 10;
  const maxDur = params.maxDurationMs ?? 250;
  if (!Number.isFinite(params.durationMs) || params.durationMs < 0 || params.durationMs > maxDur) {
    return false;
  }
  const dist = Math.hypot(params.endX - params.startX, params.endY - params.startY);
  return Number.isFinite(dist) && dist <= maxMove;
}

/**
 * Returns true only when two consecutive stationary taps occur close together
 * in both time and screen position so rapid horizontal scrolling never triggers zoom.
 */
export function isValidDoubleTap(params: {
  prevTap: TouchTapPoint | null;
  currTap: TouchTapPoint;
  maxDelayMs?: number;
  maxDistancePx?: number;
}): boolean {
  if (!params.prevTap) return false;
  const maxDelay = params.maxDelayMs ?? 280;
  const maxDistance = params.maxDistancePx ?? 28;
  const dt = params.currTap.time - params.prevTap.time;
  if (!Number.isFinite(dt) || dt < 0 || dt > maxDelay) return false;
  const dist = Math.hypot(params.currTap.x - params.prevTap.x, params.currTap.y - params.prevTap.y);
  return Number.isFinite(dist) && dist <= maxDistance;
}

/**
 * Computes live pinch zoom ratio with a dead-zone so accidental slight finger drift
 * while panning/holding never zooms the page.
 */
export function computePinchRatioWithDeadzone(params: {
  startDist: number;
  currentDist: number;
  deadzonePx?: number;
  minRatio?: number;
  maxRatio?: number;
}): number {
  const {
    startDist,
    currentDist,
    deadzonePx = 14,
    minRatio = 0.5,
    maxRatio = 2.5,
  } = params;
  if (!Number.isFinite(startDist) || startDist <= 0 || !Number.isFinite(currentDist) || currentDist <= 0) {
    return 1;
  }
  const delta = currentDist - startDist;
  if (Math.abs(delta) <= deadzonePx) {
    return 1;
  }
  const effectiveDelta = delta > 0 ? delta - deadzonePx : delta + deadzonePx;
  const ratio = (startDist + effectiveDelta) / startDist;
  return Math.max(minRatio, Math.min(maxRatio, ratio));
}

/**
 * Computes exact integer CSS dimensions and backing-store render DPR aligned to the
 * real screen pixel grid so thin font stems never suffer fractional downscale dropouts.
 */
export function resolveCrispPageDisplayMetrics(params: {
  containerWidth: number;
  aspectRatio: number;
  zoom: number;
  devicePixelRatio: number;
  maxDpr?: number;
  maxDim?: number;
  maxPixels?: number;
}): {
  displayWidth: number;
  displayHeight: number;
  canvasWidth: number;
  canvasHeight: number;
  outputScale: number;
} {
  const safeContainerW = Math.max(1, params.containerWidth);
  const safeAspect = Math.max(0.4, Math.min(3.0, Number.isFinite(params.aspectRatio) ? params.aspectRatio : 1.414));
  const safeZoom = clampZoom(params.zoom);
  const maxDpr = Math.max(1, params.maxDpr ?? 2.5);
  const maxDim = Math.max(256, params.maxDim ?? 3072);
  const maxPixels = Math.max(65_536, params.maxPixels ?? 7_500_000);

  const displayWidth = Math.max(1, Math.round(safeContainerW * safeZoom));
  const displayHeight = Math.max(1, Math.round(displayWidth * safeAspect));

  const nativeDpr =
    Number.isFinite(params.devicePixelRatio) && params.devicePixelRatio > 0
      ? Math.max(1, Math.min(params.devicePixelRatio, maxDpr))
      : 1;

  let outputScale = nativeDpr;
  if (displayWidth * outputScale > maxDim || displayHeight * outputScale > maxDim) {
    outputScale = Math.min(maxDim / displayWidth, maxDim / displayHeight);
  }
  if (displayWidth * outputScale * (displayHeight * outputScale) > maxPixels) {
    outputScale *= Math.sqrt(maxPixels / (displayWidth * outputScale * displayHeight * outputScale));
  }

  return {
    displayWidth,
    displayHeight,
    canvasWidth: Math.max(1, Math.round(displayWidth * outputScale)),
    canvasHeight: Math.max(1, Math.round(displayHeight * outputScale)),
    outputScale,
  };
}

/**
 * Computes a GPU-composited live pinch transform (`transform-origin: 0 0`)
 * that keeps the exact point between the user's two fingers pinned on screen
 * regardless of which page in a tall document is currently visible.
 */
export function computeLivePinchTransform(params: {
  anchorContentX: number;
  anchorContentY: number;
  currMidClientX: number;
  currMidClientY: number;
  startMidClientX: number;
  startMidClientY: number;
  rawRatio: number;
  currentZoom: number;
  minZoom?: number;
  maxZoom?: number;
}): {
  ratio: number;
  tx: number;
  ty: number;
} {
  const minZoom = params.minZoom ?? MIN_READER_ZOOM;
  const maxZoom = params.maxZoom ?? MAX_READER_ZOOM;
  const safeCurrentZoom = Math.max(0.1, Number.isFinite(params.currentZoom) ? params.currentZoom : 1);
  const minRatio = minZoom / safeCurrentZoom;
  const maxRatio = maxZoom / safeCurrentZoom;
  const ratio = Number.isFinite(params.rawRatio)
    ? Math.max(minRatio, Math.min(maxRatio, params.rawRatio))
    : 1;

  const panX = params.currMidClientX - params.startMidClientX;
  const panY = params.currMidClientY - params.startMidClientY;

  const tx = params.anchorContentX + panX - params.anchorContentX * ratio;
  const ty = params.anchorContentY + panY - params.anchorContentY * ratio;

  return {
    ratio,
    tx: Math.round(tx * 10) / 10,
    ty: Math.round(ty * 10) / 10,
  };
}
