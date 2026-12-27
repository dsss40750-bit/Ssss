import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MIN_CROP_HEIGHT,
  MIN_CROP_WIDTH,
  applyCropHandleDrag,
  computeVisibleDefaultCropRect,
  createDefaultCropRect,
  finalizeDrawnCropRect,
  normalizeCropRect,
} from '../../core/regionCropMath.ts';

test('normalizeCropRect orders inverted corners and clamps to page bounds', () => {
  const r = normalizeCropRect({ x1: 90, y1: 80, x2: -5, y2: 120 });
  assert.deepEqual(r, { x1: 1, y1: 80, x2: 90, y2: 99 });
});

test('finalizeDrawnCropRect rejects tiny taps and pads small drags to min size', () => {
  assert.equal(finalizeDrawnCropRect({ x1: 20, y1: 20, x2: 21, y2: 20.5 }), null);
  const padded = finalizeDrawnCropRect({ x1: 50, y1: 50, x2: 53, y2: 52.5 });
  assert.ok(padded);
  assert.ok(padded.x2 - padded.x1 >= MIN_CROP_WIDTH - 0.001);
  assert.ok(padded.y2 - padded.y1 >= MIN_CROP_HEIGHT - 0.001);
});

test('applyCropHandleDrag moves box cleanly while preserving size and clamping bounds', () => {
  const start = createDefaultCropRect();
  const moved = applyCropHandleDrag(start, 'move', 20, -100);
  assert.equal(moved.y1, 1);
  assert.equal(moved.y2 - moved.y1, start.y2 - start.y1);
  assert.equal(moved.x2, 99);
  assert.equal(moved.x2 - moved.x1, start.x2 - start.x1);
});

test('applyCropHandleDrag resizes all 8 handles without inverting', () => {
  const start = { x1: 20, y1: 20, x2: 70, y2: 60 };

  const se = applyCropHandleDrag(start, 'se', 15, 20);
  assert.deepEqual(se, { x1: 20, y1: 20, x2: 85, y2: 80 });

  const nw = applyCropHandleDrag(start, 'nw', 999, 999);
  assert.equal(nw.x2 - nw.x1, MIN_CROP_WIDTH);
  assert.equal(nw.y2 - nw.y1, MIN_CROP_HEIGHT);
  assert.equal(nw.x2, 70);
  assert.equal(nw.y2, 60);

  const n = applyCropHandleDrag(start, 'n', 50, -10);
  assert.deepEqual(n, { x1: 20, y1: 10, x2: 70, y2: 60 });

  const w = applyCropHandleDrag(start, 'w', -10, 50);
  assert.deepEqual(w, { x1: 10, y1: 20, x2: 70, y2: 60 });
});

test('computeVisibleDefaultCropRect centers cleanly inside the visible page slice', () => {
  const rect = computeVisibleDefaultCropRect(10, 55);
  assert.equal(rect.x1, 10);
  assert.equal(rect.x2, 90);
  assert.ok(rect.y1 >= 10 && rect.y2 <= 55);
  const center = (rect.y1 + rect.y2) / 2;
  assert.ok(Math.abs(center - 32.5) < 0.01);
});
