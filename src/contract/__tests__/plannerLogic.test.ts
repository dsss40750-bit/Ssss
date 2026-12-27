import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildExamRevisionPlan,
  buildWeeklyScheduleLayout,
  computeActivePlanProgress,
  computePlannerStats,
  computeTimelineGreenZones,
  computeWeeklyStudyReport,
  doLecturesOverlap,
  extractLectureGroupKey,
  findLectureConflicts,
  hasValidPlanDates,
  isDuplicateLecture,
  isUntouchedLegacyDefaultPlan,
  mergeInstructorNames,
  parseIsoDateLocal,
  rebalanceOverdueTasks,
  sanitizeLoadedPlannerState,
  timeToMinutes,
  type PlannerLecture,
  type PlannerPlan,
} from '../../core/plannerLogic.ts';
import { applyPlannerToolCallsPure } from '../../core/aiWorkspaceExecutor.ts';

test('Empty state without an active study plan always has 0 vacations and 0 green timeline markers', () => {
  const stats = computePlannerStats(null, [], '2026-09-10');
  assert.equal(stats.offCount, 0);
  assert.equal(stats.completedAssignments, 0);
  assert.equal(stats.pendingAssignments, 0);
  assert.equal(stats.upcomingExams, 0);

  const rangeStart = parseIsoDateLocal('2026-09-01');
  const rangeEnd = parseIsoDateLocal('2026-09-30');
  rangeEnd.setHours(23, 59, 59, 999);
  const zones = computeTimelineGreenZones(
    null,
    rangeStart,
    rangeEnd,
    rangeEnd.getTime() - rangeStart.getTime()
  );
  assert.deepEqual(zones, []);
});

test('Untouched legacy default-plan is sanitized away so phantom 34 vacations cannot appear', () => {
  const legacyDefault: PlannerPlan = {
    id: 'default-plan',
    title: 'الفصل الحالي',
    startDate: '2026-09-01',
    endDate: '2026-12-28',
    weeklyOffDays: [4, 5],
    theme: 'default',
    lectures: [],
  };
  assert.equal(isUntouchedLegacyDefaultPlan(legacyDefault), true);

  const sanitized = sanitizeLoadedPlannerState({
    plans: [legacyDefault],
    activePlanId: 'default-plan',
    events: [],
  });

  assert.equal(sanitized.plans.length, 0);
  assert.equal(sanitized.activePlanId, '');
  assert.equal(computePlannerStats(sanitized.plans[0] ?? null, sanitized.events, '2026-09-10').offCount, 0);
});

test('Real user plan with explicit start and end dates computes offCount and clamps green zones strictly inside plan dates', () => {
  const realPlan: PlannerPlan = {
    id: 'plan-real-1',
    title: 'الفصل الأول 1448',
    startDate: '2026-09-06', // Sunday
    endDate: '2026-09-19', // Saturday (2 weeks -> 2 Thursdays + 2 Fridays = 4 off days)
    weeklyOffDays: [4, 5],
    theme: 'emerald',
    lectures: [],
  };

  assert.equal(hasValidPlanDates(realPlan), true);
  const stats = computePlannerStats(realPlan, [], '2026-09-06');
  assert.equal(stats.offCount, 4);

  // Month range extends beyond planStart/planEnd, but green zones must only appear inside [2026-09-06 .. 2026-09-19]
  const rangeStart = parseIsoDateLocal('2026-09-01');
  const rangeEnd = parseIsoDateLocal('2026-09-30');
  rangeEnd.setHours(23, 59, 59, 999);
  const zones = computeTimelineGreenZones(
    realPlan,
    rangeStart,
    rangeEnd,
    rangeEnd.getTime() - rangeStart.getTime()
  );
  assert.equal(zones.length, 4);
  for (const z of zones) {
    // Sep 6 is >= 16% into Sep, Sep 19 is <= 64% into Sep
    assert.ok(z.startPct >= 15, `expected zone startPct >= 15, got ${z.startPct}`);
    assert.ok(z.startPct <= 65, `expected zone startPct <= 65, got ${z.startPct}`);
  }
});

test('Plan without valid startDate/endDate produces 0 vacations and no green markers', () => {
  const brokenPlan: PlannerPlan = {
    id: 'plan-broken',
    title: 'خطة ناقصة',
    startDate: '',
    endDate: '',
    weeklyOffDays: [4, 5],
    theme: 'default',
    lectures: [],
  };
  assert.equal(hasValidPlanDates(brokenPlan), false);
  assert.equal(computePlannerStats(brokenPlan, [], '2026-09-10').offCount, 0);

  const rangeStart = parseIsoDateLocal('2026-09-01');
  const rangeEnd = parseIsoDateLocal('2026-09-30');
  rangeEnd.setHours(23, 59, 59, 999);
  assert.deepEqual(
    computeTimelineGreenZones(brokenPlan, rangeStart, rangeEnd, rangeEnd.getTime() - rangeStart.getTime()),
    []
  );
});

test('applyPlannerToolCallsPure does not invent synthetic default holidays when plans start empty', () => {
  const { nextState: afterEventOnly } = applyPlannerToolCallsPure(
    { plans: [], activePlanId: '', events: [] },
    [
      {
        name: 'manage_calendar_events',
        args: {
          operations: [
            { op: 'add', type: 'exam', title: 'اختبار قصير', startDate: '2026-09-15' },
          ],
        },
      },
    ],
    '2026-09-10'
  );
  assert.equal(afterEventOnly.plans.length, 0);
  assert.equal(afterEventOnly.activePlanId, '');
  assert.equal(computePlannerStats(null, afterEventOnly.events, '2026-09-10').offCount, 0);

  const { nextState: afterExplicitPlan } = applyPlannerToolCallsPure(
    { plans: [], activePlanId: '', events: [] },
    [
      {
        name: 'manage_study_plan',
        args: {
          op: 'add',
          title: 'الفصل الأول',
          startDate: '2026-09-06',
          endDate: '2026-09-19',
        },
      },
    ],
    '2026-09-06'
  );
  assert.equal(afterExplicitPlan.plans.length, 1);
  assert.deepEqual(afterExplicitPlan.plans[0].weeklyOffDays, []);
  assert.equal(computePlannerStats(afterExplicitPlan.plans[0], [], '2026-09-06').offCount, 0);
});

test('lecture conflict and duplicate detection catch overlaps while allowing adjacent slots', () => {
  assert.equal(timeToMinutes('08:30'), 510);
  assert.equal(timeToMinutes('25:00'), null);

  const existing: PlannerLecture[] = [
    { id: 'l1', subjectName: 'رياضيات', day: 'الإثنين', startTime: '08:00', endTime: '10:00' },
    { id: 'l2', subjectName: 'فيزياء', day: 'الثلاثاء', startTime: '10:00', endTime: '12:00' },
  ];

  // Touching boundary (10:00–12:00 after 08:00–10:00) is NOT a conflict
  assert.equal(
    doLecturesOverlap(existing[0], { day: 'الاثنين', startTime: '10:00', endTime: '12:00' }),
    false
  );
  // Partial overlap IS a conflict (even with hamza difference)
  const conflicts = findLectureConflicts(existing, {
    subjectName: 'كيمياء',
    day: 'الاثنين',
    startTime: '09:30',
    endTime: '11:00',
  });
  assert.equal(conflicts.length, 1);
  assert.equal(conflicts[0]?.id, 'l1');

  // Excluding self when editing avoids false conflict
  assert.equal(
    findLectureConflicts(
      existing,
      { subjectName: 'رياضيات', day: 'الاثنين', startTime: '08:30', endTime: '10:30' },
      'l1'
    ).length,
    0
  );

  // Duplicate check
  assert.equal(
    isDuplicateLecture(existing, {
      subjectName: 'رياضيات',
      day: 'الاثنين',
      startTime: '08:00',
      endTime: '10:00',
    }),
    true
  );
  assert.equal(
    isDuplicateLecture(existing, {
      subjectName: 'رياضيات',
      day: 'الاثنين',
      startTime: '08:00',
      endTime: '10:00',
    }, 'l1'),
    false
  );
});

test('Phase 4: computeActivePlanProgress accurately sums tasks, assignments, and reviews', () => {
  const progress = computeActivePlanProgress({
    todayIso: '2026-09-10',
    tasks: [
      { completed: true },
      { completed: false },
      { completed: false, deletedAt: '2026-09-01' },
    ],
    events: [
      { id: 'e1', type: 'assignment', title: 'واجب 1', startDate: '2026-09-12', completed: true },
      { id: 'e2', type: 'assignment', title: 'واجب 2', startDate: '2026-09-13', completed: false },
    ],
    flashcards: [
      { due: '2026-09-15T00:00:00.000Z', lastReviewedAt: '2026-09-10T08:00:00.000Z' },
      { due: '2026-09-09T00:00:00.000Z', lastReviewedAt: null },
    ],
  });
  assert.equal(progress.completed, 3);
  assert.equal(progress.total, 6);
  assert.equal(progress.percent, 50);
});

test('Phase 4: rebalanceOverdueTasks skips weekly off days, holidays, and exams', () => {
  // 2026-09-10 is Thursday
  const plan: PlannerPlan = {
    id: 'p1',
    title: 'خطة الفصل',
    startDate: '2026-09-01',
    endDate: '2026-09-30',
    weeklyOffDays: [5], // Friday off (2026-09-11)
    theme: 'default',
    lectures: [],
  };
  const events = [
    { id: 'hol', type: 'occasion' as const, title: 'إجازة رسمية', startDate: '2026-09-12', bgStyle: 'holiday' as const }, // Saturday
    { id: 'ex', type: 'exam' as const, title: 'اختبار فيزياء', startDate: '2026-09-13' }, // Sunday
  ];
  const tasks = [
    { id: 't1', dueDate: '2026-09-08', completed: false },
    { id: 't2', dueDate: '2026-09-09', completed: false },
    { id: 't3', dueDate: '2026-09-08', completed: true }, // completed -> untouched
  ];

  const result = rebalanceOverdueTasks({
    tasks,
    activePlan: plan,
    events,
    todayIso: '2026-09-10',
    maxTasksPerDay: 1,
  });

  assert.equal(result.overdueCount, 2);
  assert.equal(result.changes.length, 2);
  // First task lands on Thursday 2026-09-10
  assert.equal(result.changes[0].newDueDate, '2026-09-10');
  // Fri (11), Sat (12 holiday), Sun (13 exam) MUST be skipped -> next valid day is Monday 2026-09-14!
  assert.equal(result.changes[1].newDueDate, '2026-09-14');
  // Completed task untouched
  assert.equal(result.updatedTasks.find((t) => t.id === 't3')?.dueDate, '2026-09-08');
});

test('Phase 4: computeWeeklyStudyReport summarizes last 7 days and weakest subjects', () => {
  const report = computeWeeklyStudyReport({
    todayIso: '2026-09-10',
    sessions: [
      { startedAt: '2026-09-09T10:00:00.000Z', durationMinutes: 90 },
      { startedAt: '2026-09-05T10:00:00.000Z', durationMinutes: 30 },
      { startedAt: '2026-08-20T10:00:00.000Z', durationMinutes: 120 }, // outside window
    ],
    tasks: [
      { completed: true, completedAt: '2026-09-10T09:00:00.000Z', dueDate: '2026-09-10' },
      { completed: false, dueDate: '2026-09-10' },
    ],
    flashcards: [
      { subjectId: 's1', lastReviewedAt: '2026-09-08T12:00:00.000Z', ease: 1.8, reviewLapses: 2 },
      { subjectId: 's2', lastReviewedAt: '2026-09-01T12:00:00.000Z', ease: 2.6, reviewLapses: 0 },
    ],
    subjects: [
      { id: 's1', name: 'ميكانيك' },
      { id: 's2', name: 'عربي' },
    ],
  });

  assert.equal(report.studyMinutes, 120);
  assert.equal(report.studyHours, 2);
  assert.equal(report.completedTasksCount, 1);
  assert.equal(report.reviewedCardsCount, 1);
  assert.equal(report.weakestSubjects[0]?.subjectId, 's1');
});

test('Phase 2: buildExamRevisionPlan distributes pages with last 2 days reserved for quick review', () => {
  const plan = buildExamRevisionPlan({
    examTitle: 'اختبار الفيزياء',
    subjectName: 'الفيزياء',
    todayIso: '2026-10-01',
    examDate: '2026-10-08', // 7 days available
    difficulty: 'medium',
    dailyStudyMinutes: 90,
    weeklyOffDays: [],
    documents: [{ id: 'd1', name: 'physics.pdf', pageCount: 50 }],
  });

  assert.equal(plan.ok, true);
  assert.equal(plan.totalAvailableDays, 7);
  assert.equal(plan.reviewDaysCount, 2);
  assert.equal(plan.studyDaysCount, 5);
  assert.equal(plan.insufficientDays, false);
  const lastTwo = plan.days.slice(-2);
  assert.ok(lastTwo.every((d) => d.phase === 'quick_review'));
  assert.equal(plan.days[0].pageStart, 1);
  assert.equal(plan.days[4].pageEnd, 50);
});

test('Phase 2: buildExamRevisionPlan warns honestly when days are insufficient instead of cramming', () => {
  const plan = buildExamRevisionPlan({
    examTitle: 'اختبار الكيمياء',
    subjectName: 'الكيمياء',
    todayIso: '2026-10-01',
    examDate: '2026-10-03', // only 2 days
    difficulty: 'hard',
    dailyStudyMinutes: 60,
    documents: [{ id: 'd1', name: 'chem.pdf', pageCount: 120 }],
  });
  assert.equal(plan.ok, true);
  assert.equal(plan.insufficientDays, true);
  assert.ok(plan.warning && plan.warning.includes('الوقت ضيق'));
});

test('Phase 2: buildExamRevisionPlan skips weekly off days and holiday events', () => {
  // 2026-09-10 = Thu, 11 = Fri (off), 12 = Sat (holiday), 13 = Sun, 14 = Mon, 15 = Tue (exam)
  const plan = buildExamRevisionPlan({
    examTitle: 'اختبار رياضيات',
    subjectName: 'رياضيات',
    todayIso: '2026-09-10',
    examDate: '2026-09-15',
    weeklyOffDays: [5],
    events: [
      { id: 'hol1', type: 'occasion', title: 'إجازة رسمية', startDate: '2026-09-12', bgStyle: 'holiday' },
    ],
    dailyStudyMinutes: 90,
  });
  const scheduledDates = plan.days.map((d) => d.dateIso);
  assert.ok(!scheduledDates.includes('2026-09-11'));
  assert.ok(!scheduledDates.includes('2026-09-12'));
  assert.equal(plan.totalAvailableDays, 3);
});

test('Phase 2: buildExamRevisionPlan handles subjects with no linked PDF documents', () => {
  const plan = buildExamRevisionPlan({
    examTitle: 'اختبار برمجة',
    subjectName: 'برمجة',
    todayIso: '2026-10-01',
    examDate: '2026-10-06',
    documents: [],
  });
  assert.equal(plan.ok, true);
  assert.equal(plan.totalPages, 0);
  assert.equal(plan.days.length, 5);
  assert.equal(plan.days.filter((d) => d.phase === 'quick_review').length, 2);
});

test('extractLectureGroupKey normalizes Arabic/English group markers and ignores plain room numbers', () => {
  assert.equal(extractLectureGroupKey({ group: 'مجموعة ١', subjectName: 'فيزياء' }), '1');
  assert.equal(extractLectureGroupKey({ group: 'Group 1', subjectName: 'فيزياء' }), '1');
  assert.equal(extractLectureGroupKey({ group: 'شعبة أ', subjectName: 'برمجة' }), 'ا');
  assert.equal(extractLectureGroupKey({ group: 'G2', subjectName: 'رسم' }), '2');
  assert.equal(extractLectureGroupKey({ subjectName: 'ميكانيكا عملي (مجموعة 2)' }), '2');
  assert.equal(extractLectureGroupKey({ subjectName: 'كيمياء', room: 'معمل 1 - شعبة ب' }), 'ب');
  assert.equal(extractLectureGroupKey({ subjectName: 'ميكانيكا 1', room: 'قاعة 101' }), null);
  assert.equal(extractLectureGroupKey({ subjectName: 'دوائر كهربائية', room: 'مختبر 2' }), null);
});

test('parallel lectures for different groups do not conflict or duplicate, while same-group/ungrouped still conflict', () => {
  const existing: PlannerLecture[] = [
    {
      id: 'g1',
      subjectName: 'ديناميكا عملي',
      day: 'الأحد',
      startTime: '08:00',
      endTime: '10:00',
      room: 'معمل 1',
      group: 'مجموعة 1',
      instructor: 'م. خالد سالم',
    },
    {
      id: 'ungrouped',
      subjectName: 'رياضيات',
      day: 'الإثنين',
      startTime: '10:00',
      endTime: '12:00',
    },
  ];

  // Different explicit group at the exact same day/time => NOT a conflict, NOT a duplicate
  assert.equal(
    findLectureConflicts(existing, {
      subjectName: 'مقاومة مواد عملي',
      day: 'الأحد',
      startTime: '08:00',
      endTime: '10:00',
      group: 'مجموعة 2',
    }).length,
    0
  );
  assert.equal(
    isDuplicateLecture(existing, {
      subjectName: 'ديناميكا عملي',
      day: 'الأحد',
      startTime: '08:00',
      endTime: '10:00',
      group: 'مجموعة 2',
    }),
    false
  );

  // Same group (Arabic-Indic digit vs Western digit) => STILL conflicts and duplicates
  assert.equal(
    findLectureConflicts(existing, {
      subjectName: 'رسم هندسي',
      day: 'الأحد',
      startTime: '08:30',
      endTime: '10:00',
      group: 'مجموعة ١',
    }).length,
    1
  );
  assert.equal(
    isDuplicateLecture(existing, {
      subjectName: 'ديناميكا عملي',
      day: 'الأحد',
      startTime: '08:00',
      endTime: '10:00',
      group: 'Group 1',
    }),
    true
  );

  // Embedded group markers without explicit group field => NOT a conflict
  const embedded: PlannerLecture[] = [
    { id: 'e1', subjectName: 'ورشة لحام (مجموعة 1)', day: 'الثلاثاء', startTime: '08:00', endTime: '10:00' },
  ];
  assert.equal(
    findLectureConflicts(embedded, {
      subjectName: 'ورشة خراطة (مجموعة 2)',
      day: 'الثلاثاء',
      startTime: '08:00',
      endTime: '10:00',
    }).length,
    0
  );

  // Grouped vs ungrouped overlap => STILL conflicts (ungrouped applies to all students)
  assert.equal(
    findLectureConflicts(existing, {
      subjectName: 'فيزياء',
      day: 'الإثنين',
      startTime: '10:00',
      endTime: '12:00',
      group: 'مجموعة 1',
    }).length,
    1
  );

  // Weekly layout places parallel groups side-by-side in 2 lanes WITHOUT conflict warning
  const layout = buildWeeklyScheduleLayout([
    existing[0],
    {
      id: 'g2',
      subjectName: 'مقاومة مواد عملي',
      day: 'الأحد',
      startTime: '08:00',
      endTime: '10:00',
      room: 'معمل 2',
      group: 'مجموعة 2',
    },
  ]);
  const sun = layout.days.find((d) => d.dayName === 'الأحد');
  assert.ok(sun);
  assert.equal(sun.blocks.length, 2);
  assert.equal(sun.blocks[0].laneCount, 2);
  assert.equal(sun.blocks[0].hasConflict, false);
  assert.equal(sun.blocks[1].hasConflict, false);
  assert.equal(layout.totalConflicts, 0);
});

test('mergeInstructorNames preserves both doctor and TA names without duplicates', () => {
  assert.equal(
    mergeInstructorNames('د. أحمد محمد', 'م. خالد سالم'),
    'د. أحمد محمد / م. خالد سالم'
  );
  assert.equal(
    mergeInstructorNames('د. أحمد محمد', 'د. أحمد محمد / م. خالد سالم'),
    'د. أحمد محمد / م. خالد سالم'
  );
  assert.equal(
    mergeInstructorNames('أحمد محمد', 'د. أحمد محمد'),
    'د. أحمد محمد'
  );
  assert.equal(mergeInstructorNames('د. أحمد محمد', undefined), 'د. أحمد محمد');
  assert.equal(mergeInstructorNames('', 'معيد سالم علي'), 'معيد سالم علي');
  assert.equal(mergeInstructorNames('', ''), undefined);
});


