import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { BackStackController } from '../../core/androidBack.ts';
import {
  formatStorageEstimateBytes,
  getStorageEstimateSummary,
  requestPersistentStorage,
} from '../../core/storagePersistence.ts';
import { acquireScreenWakeLock } from '../../core/wakeLock.ts';

const ROOT = process.cwd();

test('BackStackController closes nested modals LIFO on hardware back', () => {
  const pushed: unknown[] = [];
  const gone: number[] = [];
  const ctrl = new BackStackController({
    pushState: (data) => pushed.push(data),
    go: (delta = 0) => gone.push(delta),
  });

  const closed: string[] = [];
  ctrl.push(() => closed.push('reader'));
  ctrl.push(() => closed.push('calc'));

  assert.equal(ctrl.getDepth(), 2);
  assert.equal(ctrl.getPushedDepth(), 2);
  assert.equal(pushed.length, 2);

  // First hardware back closes top modal ('calc')
  assert.equal(ctrl.handlePopState(), true);
  assert.deepEqual(closed, ['calc']);
  assert.equal(ctrl.getDepth(), 1);
  assert.equal(ctrl.getPushedDepth(), 1);

  // Second hardware back closes 'reader'
  assert.equal(ctrl.handlePopState(), true);
  assert.deepEqual(closed, ['calc', 'reader']);
  assert.equal(ctrl.getDepth(), 0);
  assert.equal(ctrl.getPushedDepth(), 0);

  // Extra pop when empty returns false
  assert.equal(ctrl.handlePopState(), false);
  assert.equal(gone.length, 0);
});

test('BackStackController reconciles programmatic close and ignores its own popstate', () => {
  const gone: number[] = [];
  const ctrl = new BackStackController({
    pushState: () => {},
    go: (delta = 0) => gone.push(delta),
  });

  let closedByBack = 0;
  const unregister = ctrl.push(() => {
    closedByBack += 1;
  });
  assert.equal(ctrl.getDepth(), 1);
  assert.equal(ctrl.getPushedDepth(), 1);

  // Programmatic close via X button
  unregister();
  ctrl.reconcileNow();
  assert.deepEqual(gone, [-1]);
  assert.equal(ctrl.getPushedDepth(), 0);

  // Browser fires popstate from history.go(-1): must be ignored, not trigger onBack
  assert.equal(ctrl.handlePopState(), false);
  assert.equal(closedByBack, 0);
});

test('BackStackController skips history.go when modal A closes and modal B opens in same tick', () => {
  const pushed: unknown[] = [];
  const gone: number[] = [];
  const ctrl = new BackStackController({
    pushState: (data) => pushed.push(data),
    go: (delta = 0) => gone.push(delta),
  });

  const unregisterA = ctrl.push(() => {});
  assert.equal(pushed.length, 1);

  unregisterA();
  const unregisterB = ctrl.push(() => {});
  ctrl.reconcileNow();

  assert.equal(pushed.length, 1);
  assert.equal(gone.length, 0);
  assert.equal(ctrl.getDepth(), 1);
  assert.equal(ctrl.getPushedDepth(), 1);
  unregisterB();
});

test('storagePersistence helpers format bytes and handle missing navigator.storage safely', async () => {
  assert.equal(formatStorageEstimateBytes(0), '0 B');
  assert.equal(formatStorageEstimateBytes(512), '512 B');
  assert.equal(formatStorageEstimateBytes(1536), '1.5 KB');
  assert.equal(formatStorageEstimateBytes(2 * 1024 * 1024), '2.00 MB');

  const persistRes = await requestPersistentStorage();
  assert.equal(persistRes.supported, false);
  assert.equal(persistRes.persisted, false);

  const estRes = await getStorageEstimateSummary();
  assert.equal(estRes.supported, false);
  assert.equal(estRes.usageBytes, 0);
});

test('acquireScreenWakeLock returns null gracefully when unsupported', async () => {
  const lock = await acquireScreenWakeLock();
  assert.equal(lock, null);
});

test('index.css defines overscroll-behavior-y: none, user-select rules, safe-areas, and pdf-canvas-night', () => {
  const css = fs.readFileSync(path.join(ROOT, 'src', 'index.css'), 'utf8');
  assert.ok(css.includes('overscroll-behavior-y: none;'));
  assert.ok(css.includes('user-select: none;'));
  assert.ok(css.includes('env(safe-area-inset-top'));
  assert.ok(css.includes('env(safe-area-inset-bottom'));
  assert.ok(css.includes('.pdf-canvas-night'));
});
