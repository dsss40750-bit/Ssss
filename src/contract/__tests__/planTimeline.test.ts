import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  TIMELINE_ZOOM_CONFIGS,
  buildHolidayBands,
  computeCenteredScrollLeft,
  computeRtlFillWidth,
  dayOffsetToRtlX,
  getHolidayInfoForDate,
  getRtlTrackWidth,
  rtlXToDayOffset,
} from '../../core/planTimeline.ts';
import type { ExamItem, SemesterItem, StudyPlanItem } from '../types.ts';

const basePlan: StudyPlanItem = {
  id: 'plan-1',
  name: 'الخطة الدراسية',
  startDate: '2026-12-01',
  endDate: '2027-01-15',
  weeklyOffDays: [5], // Friday
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
  deviceId: 'dev-1',
  rev: 1,
};

const baseSemester: SemesterItem = {
  id: 'sem-1',
  name: 'الفصل الأول',
  startDate: '2026-12-01',
  endDate: '2027-02-01',
  breakStartDate: '2026-12-28',
  breakEndDate: '2026-12-30',
  breakLabel: 'إجازة منتصف الفصل',
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
  deviceId: 'dev-1',
  rev: 1,
};

const holidayExam: ExamItem = {
  id: 'ex-hol',
  subjectName: 'إجازة رسمية',
  title: 'اليوم الوطني',
  examDate: '2026-12-26',
  endDate: '2026-12-27',
  examTime: '',
  difficulty: 'easy',
  isHoliday: true,
  kind: 'occasion',
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
  deviceId: 'dev-1',
  rev: 1,
};

describe('planTimeline RTL geometry & fill direction', () => {
  it('places oldest dates on the right and newer dates closer to the left circle', () => {
    const cfg = TIMELINE_ZOOM_CONFIGS.week;
    const totalDays = 30;
    const startX = dayOffsetToRtlX(0, totalDays, cfg);
    const midX = dayOffsetToRtlX(14, totalDays, cfg);
    const endX = dayOffsetToRtlX(29, totalDays, cfg);

    assert.ok(startX > midX, 'start date must be further right than middle date');
    assert.ok(midX > endX, 'middle date must be further right than future end date');
    assert.equal(endX, cfg.edgePad);
  });

  it('grows liquid fill width from the right toward the left circle as days advance', () => {
    const cfg = TIMELINE_ZOOM_CONFIGS.week;
    const totalDays = 30;
    const fillEarly = computeRtlFillWidth(5, totalDays, cfg);
    const fillLater = computeRtlFillWidth(20, totalDays, cfg);
    const trackWidth = getRtlTrackWidth(totalDays, cfg);

    assert.ok(fillLater > fillEarly, 'fill width must increase as today progresses toward the circle');
    assert.ok(fillLater <= trackWidth, 'fill width cannot exceed track width');
  });

  it('round-trips RTL X coordinates back to day offset accurately', () => {
    const cfg = TIMELINE_ZOOM_CONFIGS.day;
    const totalDays = 40;
    for (const offset of [0, 7, 15, 29, 39]) {
      const x = dayOffsetToRtlX(offset, totalDays, cfg);
      assert.equal(rtlXToDayOffset(x, totalDays, cfg), offset);
    }
  });

  it('computes distinct zoom densities for day, week, and month presets', () => {
    assert.ok(TIMELINE_ZOOM_CONFIGS.day.dayPx > TIMELINE_ZOOM_CONFIGS.week.dayPx);
    assert.ok(TIMELINE_ZOOM_CONFIGS.week.dayPx > TIMELINE_ZOOM_CONFIGS.month.dayPx);
    const centered = computeCenteredScrollLeft(15, 60, TIMELINE_ZOOM_CONFIGS.week, 320);
    assert.ok(centered >= 0);
  });
});

describe('planTimeline holiday detection & contiguous band merging', () => {
  it('detects weekly off-days, semester breaks, and multi-day exam holidays', () => {
    // 2026-12-25 is Friday (dow 5)
    assert.equal(getHolidayInfoForDate('2026-12-25', basePlan, baseSemester, [holidayExam]).source, 'plan_weekly');
    assert.equal(getHolidayInfoForDate('2026-12-26', basePlan, baseSemester, [holidayExam]).label, 'اليوم الوطني');
    assert.equal(getHolidayInfoForDate('2026-12-29', basePlan, baseSemester, [holidayExam]).label, 'إجازة منتصف الفصل');
    assert.equal(getHolidayInfoForDate('2026-12-24', basePlan, baseSemester, [holidayExam]).isHoliday, false);
  });

  it('merges consecutive dates from the same holiday source into a single band', () => {
    const bands = buildHolidayBands('2026-12-24', 10, basePlan, baseSemester, [holidayExam]);
    // 2026-12-25 (Fri weekly), 26-27 (exam holiday), 28-30 (semester break), 2027-01-01 (Fri weekly)
    assert.equal(bands.length, 4);
    assert.equal(bands[0].startIso, '2026-12-25');
    assert.equal(bands[0].endIso, '2026-12-25');
    assert.equal(bands[1].startIso, '2026-12-26');
    assert.equal(bands[1].endIso, '2026-12-27');
    assert.equal(bands[2].startIso, '2026-12-28');
    assert.equal(bands[2].endIso, '2026-12-30');
    assert.equal(bands[3].startIso, '2027-01-01');
  });
});
