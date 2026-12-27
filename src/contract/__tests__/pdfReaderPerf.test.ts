import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildPageRenderKey,
  captureZoomAnchor,
  clampZoom,
  computePinchRatioWithDeadzone,
  computeLivePinchTransform,
  computeRenderDimensions,
  findPdfHeaderOffsetInBytes,
  isStationaryTap,
  isValidDoubleTap,
  resolveCrispPageDisplayMetrics,
  resolveZoomScrollPosition,
  safePageAspectRatio,
  shouldKeepPageRendered,
  shouldUpdateContainerWidth,
} from '../../core/pdfReaderPerf.ts';

test('clampZoom bounds zoom within safe range and handles NaN', () => {
  assert.equal(clampZoom(1), 1);
  assert.equal(clampZoom(0.2), 0.75);
  assert.equal(clampZoom(9.9), 3.5);
  assert.equal(clampZoom(Number.NaN), 1);
  assert.equal(clampZoom(1.666), 1.67);
});

test('computeRenderDimensions caps extreme zoom dimensions and total pixels', () => {
  const normal = computeRenderDimensions({
    baseWidth: 595,
    baseHeight: 842,
    containerWidth: 800,
    zoom: 1,
    dpr: 1,
  });
  assert.equal(normal.width, 800);
  assert.ok(normal.height > 1100 && normal.height < 1150);

  const zoomed = computeRenderDimensions({
    baseWidth: 595,
    baseHeight: 842,
    containerWidth: 1200,
    zoom: 3.5,
    dpr: 2,
    maxDim: 2560,
    maxPixels: 5_500_000,
  });
  assert.ok(zoomed.width <= 2560);
  assert.ok(zoomed.height <= 2560);
  assert.ok(zoomed.width * zoomed.height <= 5_500_000);
});

test('buildPageRenderKey ignores tiny dimension jitter', () => {
  const k1 = buildPageRenderKey({
    pageNumber: 5,
    rotation: 0,
    renderWidth: 800,
    renderHeight: 1131,
  });
  const k2 = buildPageRenderKey({
    pageNumber: 5,
    rotation: 360,
    renderWidth: 801,
    renderHeight: 1132,
  });
  const k3 = buildPageRenderKey({
    pageNumber: 5,
    rotation: 0,
    renderWidth: 1200,
    renderHeight: 1696,
  });
  assert.equal(k1, k2);
  assert.notEqual(k1, k3);
});

test('shouldUpdateContainerWidth suppresses scrollbar-width churn', () => {
  assert.equal(shouldUpdateContainerWidth(800, 804), false);
  assert.equal(shouldUpdateContainerWidth(800, 796), false);
  assert.equal(shouldUpdateContainerWidth(800, 780), true);
  assert.equal(shouldUpdateContainerWidth(0, 500), true);
  assert.equal(shouldUpdateContainerWidth(800, 80), false);
});

test('zoom anchor preserves exact position on page 10 when zooming 1x -> 2x', () => {
  // 10 pages, each 1000px tall with 12px gap at 1x -> page 10 top = 9 * 1012 = 9108
  const pageTop1x = 9 * 1012;
  const pageHeight1x = 1000;
  const viewportHeight = 800;
  // User is scrolled halfway down page 10
  const scrollTop1x = pageTop1x + 500 - viewportHeight * 0.35;

  const anchor = captureZoomAnchor({
    pageNumber: 10,
    pageTopInScroll: pageTop1x,
    pageHeight: pageHeight1x,
    scrollTop: scrollTop1x,
    viewportHeight,
    scrollLeft: 0,
    scrollWidth: 800,
    viewportWidth: 800,
  });

  assert.equal(anchor.pageNumber, 10);
  assert.ok(Math.abs(anchor.pageFractionY - 0.5) < 0.001);

  // At 2x zoom, each page is 2000px tall with 12px gap -> page 10 top = 9 * 2012 = 18108
  const pageTop2x = 9 * 2012;
  const pageHeight2x = 2000;
  const resolved = resolveZoomScrollPosition({
    newPageTopInScroll: pageTop2x,
    newPageHeight: pageHeight2x,
    focalOffsetFromViewportTop: anchor.focalOffsetFromViewportTop,
    pageFractionY: anchor.pageFractionY,
    centerFractionX: anchor.centerFractionX,
    newScrollWidth: 1600,
    viewportWidth: 800,
    newScrollHeight: 20 * 2012,
    viewportHeight,
  });

  // Viewport focal point should still land on page 10 at 50% (18108 + 1000)
  const landedY = resolved.scrollTop + anchor.focalOffsetFromViewportTop;
  assert.ok(Math.abs(landedY - (pageTop2x + 1000)) <= 1);
  // Horizontal center stays centered
  assert.equal(resolved.scrollLeft, 400);
});

test('findPdfHeaderOffsetInBytes handles leading bytes and missing header', () => {
  const aligned = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]);
  assert.equal(findPdfHeaderOffsetInBytes(aligned), 0);

  const prefixed = new Uint8Array([0xef, 0xbb, 0xbf, 0x25, 0x50, 0x44, 0x46, 0x2d]);
  assert.equal(findPdfHeaderOffsetInBytes(prefixed), 3);

  const invalid = new Uint8Array([0x00, 0x01, 0x02, 0x03, 0x04, 0x05]);
  assert.equal(findPdfHeaderOffsetInBytes(invalid), -1);
});

test('shouldKeepPageRendered keeps nearby pages warm and evicts far pages', () => {
  assert.equal(
    shouldKeepPageRendered({ pageNumber: 1, currentPage: 1, isInViewport: false, scrollMode: 'single' }),
    true
  );
  assert.equal(
    shouldKeepPageRendered({ pageNumber: 2, currentPage: 1, isInViewport: true, scrollMode: 'single' }),
    false
  );
  assert.equal(
    shouldKeepPageRendered({ pageNumber: 4, currentPage: 2, isInViewport: false, scrollMode: 'continuous' }),
    true
  );
  assert.equal(
    shouldKeepPageRendered({ pageNumber: 10, currentPage: 2, isInViewport: false, scrollMode: 'continuous' }),
    false
  );
});

test('safePageAspectRatio clamps corrupted dimensions', () => {
  assert.equal(safePageAspectRatio(0, 100), 1.414);
  assert.equal(safePageAspectRatio(595, 842), 842 / 595);
  assert.equal(safePageAspectRatio(100, 10000), 3.0);
  assert.equal(safePageAspectRatio(10000, 100), 0.4);
});

test('horizontal swipes are rejected as taps and never trigger double-tap zoom', () => {
  // Swiping left 60px quickly is NOT a stationary tap
  assert.equal(
    isStationaryTap({
      startX: 200,
      startY: 300,
      endX: 140,
      endY: 302,
      durationMs: 120,
      moved: true,
      multiTouch: false,
    }),
    false
  );
  // Even without moved flag, large horizontal delta fails
  assert.equal(
    isStationaryTap({
      startX: 200,
      startY: 300,
      endX: 245,
      endY: 300,
      durationMs: 90,
      moved: false,
      multiTouch: false,
    }),
    false
  );
  // Short stationary tap passes
  assert.equal(
    isStationaryTap({
      startX: 200,
      startY: 300,
      endX: 203,
      endY: 298,
      durationMs: 95,
      moved: false,
      multiTouch: false,
    }),
    true
  );
  // Two quick taps far apart horizontally do NOT double-tap zoom
  assert.equal(
    isValidDoubleTap({
      prevTap: { x: 100, y: 300, time: 1000 },
      currTap: { x: 220, y: 300, time: 1180 },
    }),
    false
  );
  // Two quick stationary taps in same spot DO double-tap zoom
  assert.equal(
    isValidDoubleTap({
      prevTap: { x: 200, y: 300, time: 1000 },
      currTap: { x: 208, y: 305, time: 1190 },
    }),
    true
  );
});

test('computePinchRatioWithDeadzone suppresses tiny accidental finger jitter', () => {
  assert.equal(computePinchRatioWithDeadzone({ startDist: 100, currentDist: 110 }), 1);
  assert.equal(computePinchRatioWithDeadzone({ startDist: 100, currentDist: 88 }), 1);
  assert.ok(computePinchRatioWithDeadzone({ startDist: 100, currentDist: 150 }) > 1.3);
  assert.ok(computePinchRatioWithDeadzone({ startDist: 100, currentDist: 50 }) < 0.7);
});

test('resolveCrispPageDisplayMetrics snaps CSS dimensions to integers and aligns to native DPR', () => {
  const dpr1 = resolveCrispPageDisplayMetrics({
    containerWidth: 374.4,
    aspectRatio: 1.4142,
    zoom: 1,
    devicePixelRatio: 1,
  });
  assert.equal(Number.isInteger(dpr1.displayWidth), true);
  assert.equal(Number.isInteger(dpr1.displayHeight), true);
  assert.equal(dpr1.canvasWidth, dpr1.displayWidth);
  assert.equal(dpr1.canvasHeight, dpr1.displayHeight);
  assert.equal(dpr1.outputScale, 1);

  const dpr2 = resolveCrispPageDisplayMetrics({
    containerWidth: 374,
    aspectRatio: 1.414,
    zoom: 1,
    devicePixelRatio: 2,
  });
  assert.equal(dpr2.canvasWidth, dpr2.displayWidth * 2);
  assert.equal(dpr2.canvasHeight, dpr2.displayHeight * 2);
});

test('computeLivePinchTransform keeps focal content point pinned on deep pages', () => {
  // User pinches 2x around (200, 4800) on page 10 with no pan
  const t = computeLivePinchTransform({
    anchorContentX: 200,
    anchorContentY: 4800,
    startMidClientX: 200,
    startMidClientY: 400,
    currMidClientX: 200,
    currMidClientY: 400,
    rawRatio: 2,
    currentZoom: 1,
  });
  assert.equal(t.ratio, 2);
  // Point (200, 4800) maps to tx + 200 * 2 = -200 + 400 = 200, ty + 4800 * 2 = -4800 + 9600 = 4800
  assert.equal(t.tx + 200 * t.ratio, 200);
  assert.equal(t.ty + 4800 * t.ratio, 4800);

  // Ratio clamps cleanly at MAX_READER_ZOOM
  const clamped = computeLivePinchTransform({
    anchorContentX: 100,
    anchorContentY: 100,
    startMidClientX: 100,
    startMidClientY: 100,
    currMidClientX: 120,
    currMidClientY: 130,
    rawRatio: 10,
    currentZoom: 2,
    maxZoom: 3.5,
  });
  assert.equal(clamped.ratio, 1.75);
});


