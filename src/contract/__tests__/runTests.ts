import assert from 'node:assert/strict';
import { normalizeArabic } from '../arabic.ts';
import { evaluateExpression } from '../calculator.ts';
import { buildCardDeepLink, parseDeepLink } from '../deeplink.ts';
import { calculateSm2 } from '../sm2.ts';
import { generateUuidV7 } from '../uuid.ts';

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`✓ ${name}`);
}

// 1. UUIDv7 tests
test('UUIDv7 generates valid v7 format and monotonically orders timestamps', () => {
  const id1 = generateUuidV7(1700000000000);
  const id2 = generateUuidV7(1700000005000);
  assert.match(id1, /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.ok(id1 < id2);
});

// 2. Arabic normalization tests (SH-04, RD-05, SH-06)
test('Arabic normalization strips tashkeel, unifies hamzas, taa marbuta, and converts digits', () => {
  assert.equal(normalizeArabic('الْمُذَاكَرَةُ الْإِلِكْتِرُونِيَّةُ ١٢٣'), 'المذاكره الالكترونيه 123');
  assert.equal(normalizeArabic('أحمد إلى آفاق'), 'احمد الي افاق');
});

// 3. RD-11 Mandatory Scientific Calculator unit tests
test('RD-11 Calculator: 2(3+4)=14', () => {
  const res = evaluateExpression('2(3+4)');
  assert.equal(res.ok, true);
  if (res.ok) assert.equal(res.formatted, '14');
});

test('RD-11 Calculator: (2+3)(4+5)=45', () => {
  const res = evaluateExpression('(2+3)(4+5)');
  assert.equal(res.ok, true);
  if (res.ok) assert.equal(res.formatted, '45');
});

test('RD-11 Calculator: 2π ≈ 6.2832', () => {
  const res = evaluateExpression('2π');
  assert.equal(res.ok, true);
  if (res.ok) assert.ok(Math.abs(res.value - 6.2831853) < 0.0001);
});

test('RD-11 Calculator: 3sin(30)=1.5 in DEG mode', () => {
  const res = evaluateExpression('3sin(30)', { angleUnit: 'DEG' });
  assert.equal(res.ok, true);
  if (res.ok) assert.equal(res.formatted, '1.5');
});

test('RD-11 Calculator: sin30=0.5 without parentheses', () => {
  const res = evaluateExpression('sin30', { angleUnit: 'DEG' });
  assert.equal(res.ok, true);
  if (res.ok) assert.equal(res.formatted, '0.5');
});

test('RD-11 Calculator: auto-closes missing parenthesis (2+3 -> 5', () => {
  const res = evaluateExpression('(2+3');
  assert.equal(res.ok, true);
  if (res.ok) assert.equal(res.formatted, '5');
});

test('RD-11 Calculator: 5/0 returns error (no Infinity)', () => {
  const res = evaluateExpression('5/0');
  assert.equal(res.ok, false);
});

test('RD-11 Calculator: √(-1) returns error (no NaN)', () => {
  const res = evaluateExpression('√(-1)');
  assert.equal(res.ok, false);
});

test('RD-11 Calculator: 0.1+0.2 displays cleanly as 0.3', () => {
  const res = evaluateExpression('0.1+0.2');
  assert.equal(res.ok, true);
  if (res.ok) assert.equal(res.formatted, '0.3');
});

// 4. SM-2 scheduling tests
test('SM-2 scheduler advances interval and resets on failure', () => {
  const now = new Date('2026-01-01T00:00:00.000Z');
  const first = calculateSm2({ ease: 2.5, interval: 0, reps: 0 }, 4, now);
  assert.equal(first.reps, 1);
  assert.equal(first.interval, 1);

  const second = calculateSm2(first, 4, now);
  assert.equal(second.reps, 2);
  assert.equal(second.interval, 6);

  const fail = calculateSm2(second, 1, now);
  assert.equal(fail.reps, 0);
  assert.equal(fail.interval, 1);
});

// 5. Deep-link untrusted validation tests
test('Deep-link parser validates smax://card/new and rejects oversized or invalid pages', () => {
  const built = buildCardDeepLink({ doc: 'doc-1', page: 3, front: 'سؤال', back: 'جواب' });
  const parsed = parseDeepLink(built);
  assert.equal(parsed.ok, true);
  if (parsed.ok && parsed.link.kind === 'shell_card_new') {
    assert.equal(parsed.link.page, 3);
    assert.equal(parsed.link.front, 'سؤال');
  }

  const tooLong = 'a'.repeat(1001);
  const rejectedLen = parseDeepLink(`smax://card/new?page=1&front=${tooLong}&back=ok`);
  assert.equal(rejectedLen.ok, false);

  const badPage = parseDeepLink('smaxreader://open?doc=123&page=0');
  assert.equal(badPage.ok, false);
});

console.log(`\nAll ${passed} contract tests passed.`);

// Run all test suites in src/contract/__tests__ via npm test
import './aiChatMemory.test.ts';
import './aiKeyPoolAndByok.test.ts';
import './androidPolish.test.ts';
import './annotationSync.test.ts';
import './arabicDialectAssistant.test.ts';
import './audioRecorder.test.ts';
import './calculatorAdvanced.test.ts';
import './designTokensAndContrast.test.ts';
import './flashcardFoldersAndAi.test.ts';
import './focusTimer.test.ts';
import './homeDashboard.test.ts';
import './localPdfIndex.test.ts';
import './notificationService.test.ts';
import './offlineTranslator.test.ts';
import './pdfRelevance.test.ts';
import './plannerDb.test.ts';
import './plannerLogic.test.ts';
import './pollinationsAndLocalSchedule.test.ts';
import './pwaOffline.test.ts';
import './qualityAndErrorBoundary.test.ts';
import './securityPrivacy.test.ts';
import './selfQuiz.test.ts';
import './settingsAndDiagnostics.test.ts';
import './smartReview.test.ts';
import './spatialLighting.test.ts';
import './subscriptionAndExecutor.test.ts';
import './tasksBoard.test.ts';
import './weeklySchedule.test.ts';
