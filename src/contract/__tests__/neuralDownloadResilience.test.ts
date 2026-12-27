import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildResumeHeaders,
  computeResumedPercent,
  computeRetryDelayMs,
  evaluateStorageBudget,
  parseContentRangeTotal,
  shouldRetryStatusOrError,
  shouldUseResumableDownload,
  toArabicDownloadError,
} from '../../core/neuralDownloadResilience.ts';

test('evaluateStorageBudget enforces safety margin and handles missing estimates', () => {
  const ok = evaluateStorageBudget({
    requiredMb: 235,
    quotaBytes: 2 * 1024 * 1024 * 1024,
    usageBytes: 100 * 1024 * 1024,
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.messageAr, null);

  const low = evaluateStorageBudget({
    requiredMb: 870,
    quotaBytes: 600 * 1024 * 1024,
    usageBytes: 100 * 1024 * 1024,
  });
  assert.equal(low.ok, false);
  assert.ok(low.shortageMb > 0);
  assert.ok(low.messageAr && low.messageAr.includes('ميغابايت'));

  const unknown = evaluateStorageBudget({ requiredMb: 870, quotaBytes: null, usageBytes: null });
  assert.equal(unknown.ok, true);
});

test('computeRetryDelayMs applies capped exponential backoff', () => {
  assert.equal(computeRetryDelayMs(1, 1500, 12_000), 1500);
  assert.equal(computeRetryDelayMs(2, 1500, 12_000), 3000);
  assert.equal(computeRetryDelayMs(3, 1500, 12_000), 6000);
  assert.equal(computeRetryDelayMs(4, 1500, 12_000), 12_000);
  assert.equal(computeRetryDelayMs(8, 1500, 12_000), 12_000);
});

test('shouldRetryStatusOrError retries transient issues and rejects permanent failures', () => {
  assert.equal(shouldRetryStatusOrError({ status: 503 }), true);
  assert.equal(shouldRetryStatusOrError({ status: 429 }), true);
  assert.equal(shouldRetryStatusOrError({ errorMessage: 'Failed to fetch' }), true);
  assert.equal(shouldRetryStatusOrError({ errorMessage: 'stall timeout' }), true);
  assert.equal(shouldRetryStatusOrError({ isOnline: false }), true);

  assert.equal(shouldRetryStatusOrError({ status: 404 }), false);
  assert.equal(shouldRetryStatusOrError({ status: 403 }), false);
  assert.equal(shouldRetryStatusOrError({ errorMessage: 'QuotaExceededError' }), false);
});

test('parseContentRangeTotal and resume helpers work strictly', () => {
  assert.deepEqual(parseContentRangeTotal('bytes 1024-2047/8192'), {
    start: 1024,
    end: 2047,
    total: 8192,
  });
  assert.deepEqual(parseContentRangeTotal('bytes */4096'), {
    start: null,
    end: null,
    total: 4096,
  });
  assert.deepEqual(parseContentRangeTotal('invalid'), {
    start: null,
    end: null,
    total: null,
  });

  assert.equal(shouldUseResumableDownload('https://huggingface.co/model.onnx', 'GET', null), true);
  assert.equal(shouldUseResumableDownload('https://huggingface.co/model.onnx', 'GET', 'bytes=0-0'), false);
  assert.equal(shouldUseResumableDownload('https://huggingface.co/model.onnx', 'HEAD', null), false);

  assert.deepEqual(buildResumeHeaders({ Accept: '*/*' }, 2048), {
    Accept: '*/*',
    Range: 'bytes=2048-',
  });
  assert.equal(computeResumedPercent(50, 200), 25);
  assert.equal(computeResumedPercent(300, 200), 100);
});

test('toArabicDownloadError maps technical errors to clear Arabic messages', () => {
  assert.ok(toArabicDownloadError(new Error('QuotaExceededError')).includes('مساحة'));
  assert.ok(toArabicDownloadError(new Error('Failed to fetch')).includes('انقطع'));
  assert.ok(toArabicDownloadError(new Error('stall timeout')).includes('توقف'));
  assert.ok(toArabicDownloadError(new Error('HTTP 429')).includes('مشغول'));
  assert.equal(toArabicDownloadError(new Error('رسالة عربية مخصصة')), 'رسالة عربية مخصصة');
});
