import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeCompactTimelinePercent,
  computeHijriTabularFallback,
  computeTimeElapsedPercent,
  getLocalMinutesOfDay,
  getMsUntilNextMinute,
  resolvePlanRolloverDate,
  toLocalIsoDate,
} from '../../core/planClock.ts';

test('toLocalIsoDate and getLocalMinutesOfDay format local time deterministically', () => {
  const sample = new Date(2026, 11, 26, 9, 35, 12, 250);
  assert.equal(toLocalIsoDate(sample), '2026-12-26');
  assert.equal(getLocalMinutesOfDay(sample), 9 * 60 + 35);
  assert.equal(getMsUntilNextMinute(sample), 47_750);
});

test('computeHijriTabularFallback returns valid offline Hijri date labels', () => {
  const ar = computeHijriTabularFallback('2026-12-26', true);
  assert.ok(ar.year >= 1447 && ar.year <= 1449);
  assert.ok(ar.month >= 1 && ar.month <= 12);
  assert.ok(ar.day >= 1 && ar.day <= 30);
  assert.ok(ar.fullLabel.endsWith('هـ'));

  const en = computeHijriTabularFallback('2026-12-26', false);
  assert.ok(en.fullLabel.endsWith('AH'));
});

test('computeCompactTimelinePercent ignores soft-deleted tasks and clamps bounds', () => {
  assert.equal(
    computeCompactTimelinePercent({
      tasks: [
        { completed: true },
        { completed: false },
        { completed: false, deletedAt: '2026-12-20T00:00:00Z' },
      ],
      hasValidPlanDates: false,
      planStart: '',
      planEnd: '',
      todayIso: '2026-12-26',
    }),
    50
  );

  // Falls back to elapsed plan duration when no active tasks exist
  assert.equal(
    computeCompactTimelinePercent({
      tasks: [],
      hasValidPlanDates: true,
      planStart: '2026-12-01',
      planEnd: '2026-12-31',
      todayIso: '2026-12-16',
    }),
    50
  );

  assert.equal(
    computeCompactTimelinePercent({
      tasks: [],
      hasValidPlanDates: false,
      planStart: '',
      planEnd: '',
      todayIso: '2026-12-26',
    }),
    0
  );
});

test('computeTimeElapsedPercent computes live day and multi-day progress accurately', () => {
  assert.equal(
    computeTimeElapsedPercent({
      horizon: 'day',
      focusDay: '2026-12-26',
      todayIso: '2026-12-26',
      startIso: '2026-12-26',
      endIso: '2026-12-26',
      totalDays: 1,
      nowMinutes: 720,
    }),
    50
  );
  assert.equal(
    computeTimeElapsedPercent({
      horizon: 'week',
      focusDay: '2026-12-26',
      todayIso: '2026-12-26',
      startIso: '2026-12-26',
      endIso: '2027-01-01',
      totalDays: 7,
      nowMinutes: 720,
    }),
    7
  );
  assert.equal(
    computeTimeElapsedPercent({
      horizon: 'week',
      focusDay: '2026-12-26',
      todayIso: '2027-01-10',
      startIso: '2026-12-26',
      endIso: '2027-01-01',
      totalDays: 7,
      nowMinutes: 720,
    }),
    100
  );
});

test('resolvePlanRolloverDate advances only when user was viewing previous today', () => {
  assert.equal(
    resolvePlanRolloverDate({
      currentFocusedIso: '2026-12-26',
      prevTodayIso: '2026-12-26',
      nextTodayIso: '2026-12-27',
    }),
    '2026-12-27'
  );
  assert.equal(
    resolvePlanRolloverDate({
      currentFocusedIso: '2026-12-20',
      prevTodayIso: '2026-12-26',
      nextTodayIso: '2026-12-27',
    }),
    '2026-12-20'
  );
});
