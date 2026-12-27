import test from 'node:test';
import assert from 'node:assert/strict';
import type { ExamItem, LectureItem, TaskItem } from '../types.ts';
import {
  DEFAULT_REMINDER_SETTINGS,
  computeScheduledReminders,
  isWithinQuietHours,
} from '../../core/notificationService.ts';

const baseMeta = {
  createdAt: '2026-05-01T00:00:00.000Z',
  updatedAt: '2026-05-01T00:00:00.000Z',
  deviceId: 'dev-1',
  rev: 1,
};

test('quiet hours correctly handle overnight and same-day ranges', () => {
  assert.equal(isWithinQuietHours(new Date(2026, 4, 1, 23, 30), '22:00', '07:00'), true);
  assert.equal(isWithinQuietHours(new Date(2026, 4, 1, 6, 59), '22:00', '07:00'), true);
  assert.equal(isWithinQuietHours(new Date(2026, 4, 1, 7, 0), '22:00', '07:00'), false);
  assert.equal(isWithinQuietHours(new Date(2026, 4, 1, 15, 0), '22:00', '07:00'), false);

  // Same-day window
  assert.equal(isWithinQuietHours(new Date(2026, 4, 1, 14, 0), '13:00', '16:00'), true);
  assert.equal(isWithinQuietHours(new Date(2026, 4, 1, 12, 59), '13:00', '16:00'), false);
  // Equal start/end disables window
  assert.equal(isWithinQuietHours(new Date(2026, 4, 1, 2, 0), '22:00', '22:00'), false);
});

test('computeScheduledReminders schedules lecture (15m lead), exam (1d & 1h), task, and daily review', () => {
  // Friday 2026-05-01 08:00 local time
  const now = new Date(2026, 4, 1, 8, 0, 0, 0);
  const nowMs = now.getTime();

  const lectures: LectureItem[] = [
    {
      ...baseMeta,
      id: 'lec-1',
      subjectName: 'الفيزياء',
      dayOfWeek: now.getDay(),
      startTime: '10:00',
      endTime: '11:30',
      room: 'A101',
      instructor: 'د. أحمد',
    },
  ];

  const exams: ExamItem[] = [
    {
      ...baseMeta,
      id: 'ex-1',
      subjectName: 'الرياضيات',
      examDate: '2026-05-02',
      examTime: '12:00',
      difficulty: 'hard',
      kind: 'exam',
    },
  ];

  const tasks: TaskItem[] = [
    {
      ...baseMeta,
      id: 'tk-1',
      title: 'حل واجب الفصل الثالث',
      dueDate: '2026-05-01',
      scheduledTime: '16:00',
      priority: 'high',
      estimatedMinutes: 45,
      completed: false,
      rescheduleCount: 0,
    },
    {
      ...baseMeta,
      id: 'tk-done',
      title: 'مهمة مكتملة',
      dueDate: '2026-05-01',
      scheduledTime: '14:00',
      priority: 'low',
      estimatedMinutes: 15,
      completed: true,
      rescheduleCount: 0,
    },
  ];

  const list = computeScheduledReminders({
    lectures,
    exams,
    tasks,
    settings: {
      ...DEFAULT_REMINDER_SETTINGS,
      enabled: true,
      lectureEnabled: true,
      lectureLeadMinutes: 15,
      examEnabled: true,
      taskEnabled: true,
      dailyReviewEnabled: true,
      dailyReviewTime: '20:00',
      quietHoursEnabled: true,
      quietHoursStart: '22:00',
      quietHoursEnd: '07:00',
    },
    nowMs,
    horizonHours: 48,
    language: 'ar',
  });

  const ids = list.map((r) => r.id);
  assert.ok(ids.some((id) => id.startsWith('lec_lec-1_')));
  assert.ok(ids.includes('exam_day_ex-1'));
  assert.ok(ids.includes('exam_hour_ex-1'));
  assert.ok(ids.includes('task_tk-1'));
  assert.ok(!ids.includes('task_tk-done'));
  assert.ok(ids.some((id) => id.startsWith('daily_review_')));

  const lecReminder = list.find((r) => r.kind === 'lecture')!;
  assert.equal(lecReminder.triggerAtMs, new Date(2026, 4, 1, 9, 45).getTime());

  const examHour = list.find((r) => r.id === 'exam_hour_ex-1')!;
  assert.equal(examHour.triggerAtMs, new Date(2026, 4, 2, 11, 0).getTime());
});

test('computeScheduledReminders suppresses quiet-hour triggers and disabled state', () => {
  const nowMs = new Date(2026, 4, 1, 8, 0, 0, 0).getTime();
  const tasks: TaskItem[] = [
    {
      ...baseMeta,
      id: 'tk-night',
      title: 'مراجعة ليلية متأخرة',
      dueDate: '2026-05-01',
      scheduledTime: '23:30',
      priority: 'medium',
      estimatedMinutes: 20,
      completed: false,
      rescheduleCount: 0,
    },
  ];

  const suppressed = computeScheduledReminders({
    lectures: [],
    exams: [],
    tasks,
    settings: {
      ...DEFAULT_REMINDER_SETTINGS,
      enabled: true,
      quietHoursEnabled: true,
      quietHoursStart: '22:00',
      quietHoursEnd: '07:00',
    },
    nowMs,
  });
  assert.equal(suppressed.length, 0);

  const disabled = computeScheduledReminders({
    lectures: [],
    exams: [],
    tasks,
    settings: {
      ...DEFAULT_REMINDER_SETTINGS,
      enabled: false,
      quietHoursEnabled: false,
    },
    nowMs,
  });
  assert.equal(disabled.length, 0);

  const allowedWhenQuietOff = computeScheduledReminders({
    lectures: [],
    exams: [],
    tasks,
    settings: {
      ...DEFAULT_REMINDER_SETTINGS,
      enabled: true,
      quietHoursEnabled: false,
    },
    nowMs,
  });
  assert.equal(allowedWhenQuietOff.length, 1);
});

test('computeScheduledReminders drops deleted/edited items on reschedule', () => {
  const nowMs = new Date(2026, 4, 1, 8, 0, 0, 0).getTime();
  const exams: ExamItem[] = [
    {
      ...baseMeta,
      id: 'ex-del',
      subjectName: 'كيمياء',
      examDate: '2026-05-02',
      examTime: '10:00',
      difficulty: 'medium',
      kind: 'exam',
      deletedAt: '2026-05-01T07:00:00.000Z',
    },
    {
      ...baseMeta,
      id: 'ex-holiday',
      subjectName: 'إجازة رسمية',
      examDate: '2026-05-02',
      examTime: '09:00',
      difficulty: 'easy',
      kind: 'occasion',
      isHoliday: true,
    },
  ];

  const list = computeScheduledReminders({
    lectures: [],
    exams,
    tasks: [],
    settings: {
      ...DEFAULT_REMINDER_SETTINGS,
      enabled: true,
    },
    nowMs,
  });
  assert.equal(list.length, 0);
});
