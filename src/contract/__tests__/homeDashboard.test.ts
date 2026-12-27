import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_HOME_SHORTCUT_IDS,
  buildHomeCardOrder,
  computeDailyFocusProgress,
  computeNearestUpcomingExam,
  computeStudyStreak,
  getContinueReadingDocs,
  getTimeGreeting,
  loadHomeShortcuts,
  pickNextInSchedule,
  pickTopTodayTasks,
  saveHomeShortcuts,
} from '../../core/homeDashboard.ts';
import type {
  DocumentMeta,
  ExamItem,
  LectureItem,
  ReadingState,
  StudySession,
  TaskItem,
} from '../types.ts';

function makeBase(id: string) {
  return {
    id,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    deviceId: 'test',
    rev: 1,
  };
}

test('getTimeGreeting returns time-appropriate Arabic and English greetings', () => {
  assert.equal(getTimeGreeting(7, true), 'صباح الخير');
  assert.equal(getTimeGreeting(7, false), 'Good morning');
  assert.equal(getTimeGreeting(14, true), 'مساء الخير');
  assert.equal(getTimeGreeting(14, false), 'Good afternoon');
  assert.equal(getTimeGreeting(21, true), 'مساء الخير');
  assert.equal(getTimeGreeting(21, false), 'Good evening');
});

test('pickNextInSchedule prefers currently running lecture, then next upcoming lecture', () => {
  const todayIso = '2026-12-20'; // Sunday (dayOfWeek = 0)
  const lectures: LectureItem[] = [
    {
      ...makeBase('l1'),
      subjectName: 'رياضيات',
      dayOfWeek: 0,
      startTime: '08:00',
      endTime: '09:30',
      room: '101',
      instructor: 'د. أحمد',
    },
    {
      ...makeBase('l2'),
      subjectName: 'فيزياء',
      dayOfWeek: 0,
      startTime: '10:00',
      endTime: '11:30',
      room: '202',
      instructor: 'د. سامي',
    },
  ];

  // Currently in l1 (08:30 = 510)
  const active = pickNextInSchedule({
    lectures,
    tasks: [],
    exams: [],
    todayIso,
    nowMinutes: 8 * 60 + 30,
  });
  assert.equal(active?.kind, 'lecture');
  if (active?.kind === 'lecture') {
    assert.equal(active.id, 'l1');
    assert.equal(active.isCurrent, true);
    assert.equal(active.remainingMinutes, 60);
    assert.equal(active.room, '101');
  }

  // Between l1 and l2 (09:40)
  const upcoming = pickNextInSchedule({
    lectures,
    tasks: [],
    exams: [],
    todayIso,
    nowMinutes: 9 * 60 + 40,
  });
  assert.equal(upcoming?.kind, 'lecture');
  if (upcoming?.kind === 'lecture') {
    assert.equal(upcoming.id, 'l2');
    assert.equal(upcoming.isCurrent, false);
    assert.equal(upcoming.remainingMinutes, 20);
  }
});

test('pickNextInSchedule falls back to nearest exam/task when no lectures remain today', () => {
  const todayIso = '2026-12-20';
  const tasks: TaskItem[] = [
    {
      ...makeBase('t1'),
      title: 'حل واجب الكيمياء',
      dueDate: '2026-12-21',
      priority: 'high',
      estimatedMinutes: 45,
      completed: false,
      rescheduleCount: 0,
    },
  ];
  const exams: ExamItem[] = [
    {
      ...makeBase('e1'),
      subjectName: 'فيزياء عامة',
      examDate: '2026-12-20',
      examTime: '15:00',
      difficulty: 'hard',
    },
  ];

  const picked = pickNextInSchedule({
    lectures: [],
    tasks,
    exams,
    todayIso,
    nowMinutes: 12 * 60,
  });
  assert.equal(picked?.kind, 'exam');
  if (picked?.kind === 'exam') {
    assert.equal(picked.id, 'e1');
  }

  const none = pickNextInSchedule({
    lectures: [],
    tasks: [],
    exams: [],
    todayIso,
    nowMinutes: 12 * 60,
  });
  assert.equal(none, null);
});

test('pickTopTodayTasks prioritizes overdue before today and caps at limit', () => {
  const todayIso = '2026-12-20';
  const tasks: TaskItem[] = [
    { ...makeBase('a'), title: 'اليوم عادي', dueDate: '2026-12-20', priority: 'low', estimatedMinutes: 20, completed: false, rescheduleCount: 0 },
    { ...makeBase('b'), title: 'متأخرة', dueDate: '2026-12-18', priority: 'medium', estimatedMinutes: 30, completed: false, rescheduleCount: 0 },
    { ...makeBase('c'), title: 'اليوم عاجل', dueDate: '2026-12-20', priority: 'high', estimatedMinutes: 30, completed: false, rescheduleCount: 0 },
    { ...makeBase('d'), title: 'غداً', dueDate: '2026-12-21', priority: 'high', estimatedMinutes: 30, completed: false, rescheduleCount: 0 },
    { ...makeBase('e'), title: 'مكتملة', dueDate: '2026-12-20', priority: 'high', estimatedMinutes: 30, completed: true, rescheduleCount: 0 },
    { ...makeBase('f'), title: 'اليوم متوسط', dueDate: '2026-12-20', priority: 'medium', estimatedMinutes: 30, completed: false, rescheduleCount: 0 },
  ];

  const res = pickTopTodayTasks(tasks, todayIso, 3);
  assert.equal(res.overdueCount, 1);
  assert.equal(res.todayCount, 3);
  assert.equal(res.totalRelevantCount, 4);
  assert.deepEqual(
    res.tasks.map((t) => t.id),
    ['b', 'c', 'f']
  );
});

test('computeStudyStreak calculates real consecutive days strictly from logged sessions', () => {
  const todayIso = '2026-12-20';
  assert.equal(computeStudyStreak([], todayIso), 0);

  const sessions: StudySession[] = [
    { ...makeBase('s1'), startedAt: '2026-12-20T09:00:00', endedAt: '2026-12-20T09:25:00', durationMinutes: 25, mode: 'pomodoro' },
    { ...makeBase('s2'), startedAt: '2026-12-19T14:00:00', endedAt: '2026-12-19T14:30:00', durationMinutes: 30, mode: 'pomodoro' },
    { ...makeBase('s3'), startedAt: '2026-12-18T11:00:00', endedAt: '2026-12-18T11:45:00', durationMinutes: 45, mode: 'free' },
    // gap on 17th
    { ...makeBase('s4'), startedAt: '2026-12-16T11:00:00', endedAt: '2026-12-16T11:25:00', durationMinutes: 25, mode: 'pomodoro' },
    // zero-minute session should be ignored
    { ...makeBase('s0'), startedAt: '2026-12-17T11:00:00', endedAt: '2026-12-17T11:00:00', durationMinutes: 0, mode: 'free' },
  ];
  assert.equal(computeStudyStreak(sessions, todayIso), 3);

  // Streak ending yesterday stays active
  const onlyYesterday = sessions.filter((s) => s.id !== 's1');
  assert.equal(computeStudyStreak(onlyYesterday, todayIso), 2);

  // Broken streak returns 0
  const oldOnly: StudySession[] = [
    { ...makeBase('old'), startedAt: '2026-12-10T10:00:00', endedAt: '2026-12-10T10:30:00', durationMinutes: 30, mode: 'pomodoro' },
  ];
  assert.equal(computeStudyStreak(oldOnly, todayIso), 0);
});

test('computeDailyFocusProgress handles empty state and daily goal percentage', () => {
  const empty = computeDailyFocusProgress([], '2026-12-20', 60);
  assert.equal(empty.hasAnySessions, false);
  assert.equal(empty.todayMinutes, 0);
  assert.equal(empty.percent, 0);

  const sessions: StudySession[] = [
    { ...makeBase('s1'), startedAt: '2026-12-20T09:00:00', endedAt: '2026-12-20T09:30:00', durationMinutes: 30, mode: 'pomodoro' },
    { ...makeBase('s2'), startedAt: '2026-12-20T12:00:00', endedAt: '2026-12-20T12:15:00', durationMinutes: 15, mode: 'free' },
  ];
  const progress = computeDailyFocusProgress(sessions, '2026-12-20', 60);
  assert.equal(progress.hasAnySessions, true);
  assert.equal(progress.todayMinutes, 45);
  assert.equal(progress.todaySessionsCount, 2);
  assert.equal(progress.percent, 75);
});

test('computeNearestUpcomingExam classifies urgency tiers and skips holidays/completed', () => {
  const todayIso = '2026-12-20';
  const exams: ExamItem[] = [
    { ...makeBase('h'), subjectName: 'إجازة', examDate: '2026-12-20', examTime: '00:00', difficulty: 'easy', isHoliday: true },
    { ...makeBase('done'), subjectName: 'منتهي', examDate: '2026-12-20', examTime: '08:00', difficulty: 'easy', completed: true },
    { ...makeBase('e1'), subjectName: 'تشريح', examDate: '2026-12-22', examTime: '09:00', difficulty: 'hard' },
    { ...makeBase('e2'), subjectName: 'كيمياء', examDate: '2026-12-28', examTime: '09:00', difficulty: 'medium' },
  ];

  const nearest = computeNearestUpcomingExam(exams, todayIso);
  assert.equal(nearest?.exam.id, 'e1');
  assert.equal(nearest?.daysUntil, 2);
  assert.equal(nearest?.urgency, 'soon');
});

test('buildHomeCardOrder puts shortcuts first, omits continue_reading and duplicate exams, and shows onboarding for new users', () => {
  const newUserOrder = buildHomeCardOrder({
    hasNextSchedule: false,
    hasTodayTasks: false,
    dueCardsCount: 0,
    hasUpcomingExam: false,
    hasSessions: false,
    hasDocs: false,
    hasSubjects: false,
    hasAnyTasks: false,
    hasAnyExams: false,
    hasPlanProgress: false,
    hasRebalance: false,
  });
  assert.equal(newUserOrder[0], 'onboarding');
  assert.ok(newUserOrder.includes('shortcuts'));
  assert.ok(!newUserOrder.includes('continue_reading'));
  assert.ok(!newUserOrder.includes('review_today'));
  assert.ok(!newUserOrder.includes('today_tasks'));

  const activeOrder = buildHomeCardOrder({
    hasNextSchedule: true,
    hasTodayTasks: true,
    dueCardsCount: 5,
    hasUpcomingExam: true,
    isNextScheduleSameExam: false,
    hasSessions: true,
    hasDocs: true,
    hasSubjects: true,
    hasAnyTasks: true,
    hasAnyExams: true,
    hasPlanProgress: true,
    hasRebalance: false,
  });
  assert.equal(activeOrder[0], 'shortcuts');
  assert.ok(!activeOrder.includes('onboarding'));
  assert.ok(!activeOrder.includes('continue_reading'));
  assert.ok(activeOrder.indexOf('shortcuts') < activeOrder.indexOf('next_schedule'));
  assert.ok(activeOrder.indexOf('shortcuts') < activeOrder.indexOf('today_tasks'));
  assert.ok(activeOrder.indexOf('shortcuts') < activeOrder.indexOf('review_today'));
  assert.ok(activeOrder.indexOf('shortcuts') < activeOrder.indexOf('upcoming_exam'));
  assert.ok(activeOrder.indexOf('shortcuts') < activeOrder.indexOf('daily_progress'));

  const dedupedOrder = buildHomeCardOrder({
    hasNextSchedule: true,
    hasTodayTasks: false,
    dueCardsCount: 0,
    hasUpcomingExam: true,
    isNextScheduleSameExam: true,
    hasSessions: false,
    hasDocs: true,
    hasSubjects: true,
    hasAnyTasks: false,
    hasAnyExams: true,
    hasPlanProgress: false,
    hasRebalance: false,
  });
  assert.equal(dedupedOrder[0], 'shortcuts');
  assert.ok(dedupedOrder.includes('next_schedule'));
  assert.ok(!dedupedOrder.includes('upcoming_exam'));
  assert.ok(!dedupedOrder.includes('continue_reading'));
});

test('getContinueReadingDocs returns up to 3 most recent docs with clamped progress', () => {
  const docs: DocumentMeta[] = [
    { ...makeBase('d1'), name: 'a.pdf', contentHash: 'h1', pageCount: 100, lastOpenedAt: '2026-12-18T00:00:00Z' } as DocumentMeta,
    { ...makeBase('d2'), name: 'b.pdf', contentHash: 'h2', pageCount: 50, lastOpenedAt: '2026-12-20T00:00:00Z' } as DocumentMeta,
    { ...makeBase('d3'), name: 'c.pdf', contentHash: 'h3', pageCount: 40, lastOpenedAt: '2026-12-19T00:00:00Z' } as DocumentMeta,
    { ...makeBase('d4'), name: 'd.pdf', contentHash: 'h4', pageCount: 20, lastOpenedAt: '2026-12-10T00:00:00Z' } as DocumentMeta,
  ];
  const readingStates: ReadingState[] = [
    { ...makeBase('rs2'), documentId: 'd2', page: 25, offsetX: 0, offsetY: 0, zoom: 1, viewMode: 'single' },
  ];

  const top3 = getContinueReadingDocs(docs, readingStates, 3);
  assert.deepEqual(
    top3.map((e) => e.doc.id),
    ['d2', 'd3', 'd1']
  );
  assert.equal(top3[0].progressPct, 50);
  assert.equal(top3[1].page, 1);
});

test('home shortcuts save/load with fallback defaults and deduplication', () => {
  const store = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
  };

  assert.deepEqual(loadHomeShortcuts(mockStorage), DEFAULT_HOME_SHORTCUT_IDS);
  saveHomeShortcuts(['tasks', 'ai', 'tasks', 'invalid' as unknown as 'ai'], mockStorage);
  assert.deepEqual(loadHomeShortcuts(mockStorage), ['tasks', 'ai']);
});
