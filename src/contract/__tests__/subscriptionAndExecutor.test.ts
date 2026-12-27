import assert from 'node:assert/strict';
import test from 'node:test';
import {
  FREE_DAILY_AI_LIMIT,
  OWNER_ADMIN_PIN,
  activateSubscriptionCode,
  canUseAiOrTranslate,
  clearAuthSession,
  consumeDailyAiUse,
  continueAsGuest,
  deleteOwnerGeneratedCode,
  generateOfflineActivationCode,
  generateOwnerActivationCode,
  getDailyAiUsage,
  getEffectiveSubscription,
  getOwnerGeneratedCodes,
  loadAuthSession,
  loginLocalAccount,
  loginWithGoogleProfile,
  normalizeActivationCode,
  registerLocalAccount,
  validateOfflineActivationCode,
  verifyOwnerPin,
} from '../../core/subscription.ts';
import { formatWorkspaceSummaryForSystemPrompt } from '../../core/aiChatMemory.ts';
import {
  applyPlannerToolCallsPure,
  buildExecutionSummaryReport,
  clearLastWorkspaceUndoSnapshot,
  extractPendingDeletions,
  extractPendingLectureConflicts,
  getLastWorkspaceUndoSnapshot,
  saveLastWorkspaceUndoSnapshot,
  undoLastWorkspaceAction,
  type PlannerPersistedState,
} from '../../core/aiWorkspaceExecutor.ts';

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
    removeItem(key: string) {
      map.delete(key);
    },
  };
}

test('Offline activation codes encode & validate 30, 120, and 365 day durations with checksum', () => {
  for (const days of [30, 120, 365] as const) {
    const code = generateOfflineActivationCode(days);
    assert.match(code, /^SMAX-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    const res = validateOfflineActivationCode(code);
    assert.equal(res.valid, true);
    if (res.valid) {
      assert.equal(res.durationDays, days);
      assert.equal(res.normalizedCode, code);
    }
  }

  // Tampered checksum is rejected
  const realCode = generateOfflineActivationCode(120);
  const lastChar = realCode[realCode.length - 1];
  const badChar = lastChar === 'A' ? 'B' : 'A';
  const tampered = realCode.slice(0, -1) + badChar;
  const tamperedRes = validateOfflineActivationCode(tampered);
  assert.equal(tamperedRes.valid, false);

  // Incomplete code fails format check
  assert.equal(validateOfflineActivationCode('SMAX-123').valid, false);
  assert.equal(normalizeActivationCode('smax ab12 cd34'), 'SMAX-AB12-CD34');
});

test('App access is completely free and unlimited without paid subscription or daily caps', () => {
  const st = createMemoryStorage();
  const day1 = new Date('2026-06-10T09:00:00.000Z').getTime();

  const sub = getEffectiveSubscription(day1, st);
  assert.equal(sub.isPro, true);

  for (let i = 0; i < FREE_DAILY_AI_LIMIT + 5; i++) {
    consumeDailyAiUse(day1, st);
  }
  const quota = canUseAiOrTranslate(day1, st);
  assert.equal(quota.allowed, true);
  assert.equal(quota.isPro, true);
  assert.equal(quota.remaining, Number.POSITIVE_INFINITY);
});

test('Auth sessions support local register/login, Google sign-in, guest offline, and sign out', () => {
  const st = createMemoryStorage();

  const reg = registerLocalAccount(
    { name: 'سارة علي', identifier: 'sara@example.com', password: 'secret' },
    st
  );
  assert.equal(reg.ok, true);
  assert.equal(loadAuthSession(st)?.name, 'سارة علي');

  // Duplicate email fails
  const dupReg = registerLocalAccount(
    { name: 'سارة ٢', identifier: 'sara@example.com', password: 'secret' },
    st
  );
  assert.equal(dupReg.ok, false);

  clearAuthSession(st);
  assert.equal(loadAuthSession(st), null);

  // Wrong password fails
  assert.equal(loginLocalAccount({ identifier: 'sara@example.com', password: 'wrong' }, st).ok, false);

  // Correct password succeeds
  const login = loginLocalAccount({ identifier: 'sara@example.com', password: 'secret' }, st);
  assert.equal(login.ok, true);
  assert.equal(loadAuthSession(st)?.provider, 'local');

  // Google profile
  const google = loginWithGoogleProfile({ name: 'أحمد Google', email: 'ahmad@gmail.com' }, st);
  assert.equal(google.provider, 'google');
  assert.equal(loadAuthSession(st)?.identifier, 'ahmad@gmail.com');

  // Guest offline
  const guest = continueAsGuest(st);
  assert.equal(guest.provider, 'guest');
  assert.equal(loadAuthSession(st)?.provider, 'guest');
});

test('Owner code generator verifies PIN, tracks redeemed codes, and supports deletion', () => {
  const st = createMemoryStorage();
  assert.equal(verifyOwnerPin('0000'), false);
  assert.equal(verifyOwnerPin(OWNER_ADMIN_PIN), true);

  const c1 = generateOwnerActivationCode(365, st);
  const c2 = generateOwnerActivationCode(30, st);
  assert.equal(getOwnerGeneratedCodes(st).length, 2);
  assert.equal(getOwnerGeneratedCodes(st)[0].redeemedAt, null);

  // Redeeming c2 updates status in owner log
  activateSubscriptionCode(c2.code, Date.now(), st);
  const updatedList = getOwnerGeneratedCodes(st);
  const c2Entry = updatedList.find((x) => x.code === c2.code);
  assert.ok(c2Entry?.redeemedAt);

  deleteOwnerGeneratedCode(c1.code, st);
  assert.equal(getOwnerGeneratedCodes(st).length, 1);
});

test('AI Workspace Executor handles multi-operation CRUD across plans, lectures, subjects, holidays, and occasions', () => {
  const initialState: PlannerPersistedState = {
    activePlanId: 'plan-1',
    plans: [
      {
        id: 'plan-1',
        title: 'الفصل الأول',
        startDate: '2026-09-01',
        endDate: '2026-12-30',
        weeklyOffDays: [2, 5], // Tuesday & Friday
        theme: 'default',
        lectures: [
          {
            id: 'lec-1',
            subjectName: 'قواعد البيانات',
            day: 'الأحد',
            startTime: '08:00',
            endTime: '09:30',
            room: '101',
          },
          {
            id: 'lec-2',
            subjectName: 'نظم التشغيل',
            day: 'الاثنين',
            startTime: '10:00',
            endTime: '11:30',
          },
        ],
      },
    ],
    events: [
      {
        id: 'ev-1',
        type: 'occasion',
        title: 'إجازة رسمية',
        startDate: '2026-09-22',
        bgStyle: 'holiday',
      },
    ],
  };

  const { nextState, metrics } = applyPlannerToolCallsPure(
    initialState,
    [
      // Update Sunday lecture time ("غيّر وقت محاضرة الأحد")
      {
        name: 'manage_lectures',
        args: {
          operations: [
            {
              op: 'update',
              matchSubjectName: 'قواعد البيانات',
              matchDayNameAr: 'الأحد',
              startTime: '09:00',
              endTime: '10:30',
              room: '205',
            },
            {
              op: 'add',
              subjectName: 'هندسة البرمجيات',
              dayNameAr: 'الأربعاء',
              startTime: '11:00',
              endTime: '12:30',
            },
            {
              op: 'delete',
              matchSubjectName: 'نظم التشغيل',
            },
          ],
        },
      },
      // Add religious/national Eid & Hijri occasions + delete Tuesday off-day ("احذف إجازة يوم الثلاثاء")
      {
        name: 'manage_calendar_events',
        args: {
          operations: [
            {
              op: 'add',
              type: 'occasion',
              title: 'عيد الفطر المبارك',
              startDate: '2026-03-20',
              endDate: '2026-03-23',
              bgStyle: 'ramadan',
              color: '#059669',
            },
            {
              op: 'add',
              type: 'exam',
              title: 'اختبار منتصف الفصل',
              subjectName: 'قواعد البيانات',
              startDate: '2026-10-15',
            },
            {
              op: 'delete',
              title: 'إجازة يوم الثلاثاء',
            },
          ],
        },
      },
      // Rename subject across lectures & events
      {
        name: 'manage_subjects',
        args: {
          operations: [
            {
              op: 'update',
              name: 'قواعد البيانات',
              newName: 'قواعد البيانات المتقدمة',
            },
          ],
        },
      },
    ],
    '2026-09-01'
  );

  const activePlan = nextState.plans[0];
  assert.ok(activePlan);
  if (!activePlan) throw new Error('Expected activePlan to exist');
  assert.equal(activePlan.lectures.length, 2);

  const sundayLec = activePlan.lectures.find((l) => l.day === 'الأحد');
  assert.ok(sundayLec);
  if (!sundayLec) throw new Error('Expected Sunday lecture to exist');
  assert.equal(sundayLec.startTime, '09:00');
  assert.equal(sundayLec.endTime, '10:30');
  assert.equal(sundayLec.room, '205');
  assert.equal(sundayLec.subjectName, 'قواعد البيانات المتقدمة'); // synced rename!

  // Deleted Monday lecture
  assert.equal(
    activePlan.lectures.some((l) => l.subjectName === 'نظم التشغيل'),
    false
  );

  // Added Wednesday lecture
  assert.equal(
    activePlan.lectures.some((l) => l.subjectName === 'هندسة البرمجيات' && l.day === 'الأربعاء'),
    true
  );

  // Tuesday (2) removed from weeklyOffDays via delete fallback, Friday (5) preserved
  assert.deepEqual(activePlan.weeklyOffDays, [5]);
  assert.equal(metrics.offDaysRemoved.length, 1);

  // Added Eid occasion with custom color and exam synced with subject rename
  const eidEvent = nextState.events.find((e) => e.title === 'عيد الفطر المبارك');
  assert.ok(eidEvent);
  assert.equal(eidEvent.bgStyle, 'ramadan');
  assert.equal(eidEvent.customBg?.color, '#059669');

  const midterm = nextState.events.find((e) => e.title === 'اختبار منتصف الفصل');
  assert.ok(midterm);
  assert.equal(midterm.subjectName, 'قواعد البيانات المتقدمة');
});

test('AI Workspace Executor handles switch-or-create plan, clearLectures, clear_all, and deduplication', () => {
  const initialState: PlannerPersistedState = {
    activePlanId: 'plan-1',
    plans: [
      {
        id: 'plan-1',
        title: 'الخطة العامة',
        startDate: '2026-09-01',
        endDate: '2026-12-30',
        weeklyOffDays: [5],
        theme: 'default',
        lectures: [
          {
            id: 'lec-old',
            subjectName: 'مادة عامة',
            day: 'الأحد',
            startTime: '08:00',
            endTime: '09:30',
          },
        ],
      },
    ],
    events: [],
  };

  // Switching to a plan title that does not exist yet should create & activate it
  const { nextState } = applyPlannerToolCallsPure(
    initialState,
    [
      {
        name: 'manage_study_plan',
        args: { op: 'switch', title: 'خطة الميكانيك', clearLectures: true },
      },
      {
        name: 'manage_lectures',
        args: {
          operations: [
            {
              op: 'add',
              subjectName: 'ديناميكا حرارية',
              dayNameAr: 'الأحد',
              startTime: '08:00',
              endTime: '10:00',
            },
            {
              op: 'add',
              subjectName: 'ديناميكا حرارية',
              dayNameAr: 'الأحد',
              startTime: '08:00',
              endTime: '10:00',
              room: 'قاعة 204',
            },
          ],
        },
      },
    ],
    '2026-09-01'
  );

  const mechPlan = nextState.plans.find((p) => p.title === 'خطة الميكانيك');
  assert.ok(mechPlan);
  if (!mechPlan) throw new Error('Expected mechPlan to exist');
  assert.equal(nextState.activePlanId, mechPlan.id);
  assert.equal(mechPlan.lectures.length, 1);
  assert.equal(mechPlan.lectures[0].room, 'قاعة 204');

  // Switching back to existing plan with clearLectures=true clears its stale lectures
  const { nextState: clearedState } = applyPlannerToolCallsPure(
    nextState,
    [
      {
        name: 'manage_study_plan',
        args: { op: 'activate', title: 'الخطة العامة', clearLectures: true },
      },
    ],
    '2026-09-01'
  );
  assert.equal(clearedState.activePlanId, 'plan-1');
  assert.equal(clearedState.plans.find((p) => p.id === 'plan-1')?.lectures.length, 0);

  // Even when manage_lectures precedes manage_study_plan in parallel tool call order,
  // lectures must land in the newly switched/created plan rather than the prior plan.
  const { nextState: reorderedState } = applyPlannerToolCallsPure(
    { activePlanId: '', plans: [], events: [] },
    [
      {
        name: 'manage_lectures',
        args: {
          operations: [
            {
              op: 'add',
              subjectName: 'ديناميكا حرارية',
              dayNameAr: 'الأحد',
              startTime: '08:00',
              endTime: '10:00',
            },
          ],
        },
      },
      {
        name: 'manage_study_plan',
        args: { op: 'switch', title: 'خطة الميكانيك' },
      },
    ],
    '2026-09-01'
  );
  const targetMechPlan = reorderedState.plans.find((p) => p.title === 'خطة الميكانيك');
  assert.ok(targetMechPlan);
  if (!targetMechPlan) throw new Error('Expected targetMechPlan to exist');
  assert.equal(reorderedState.activePlanId, targetMechPlan.id);
  assert.equal(targetMechPlan.lectures.length, 1);
  assert.equal(targetMechPlan.lectures[0].subjectName, 'ديناميكا حرارية');
});

test('Delete safety extracts exact pending items for subjects, lectures, events, and clear_all', () => {
  const state: PlannerPersistedState = {
    activePlanId: 'p1',
    plans: [
      {
        id: 'p1',
        title: 'الخطة الرئيسية',
        startDate: '2026-09-01',
        endDate: '2026-12-30',
        weeklyOffDays: [5],
        theme: 'default',
        lectures: [
          { id: 'l1', subjectName: 'فيزياء', day: 'الأحد', startTime: '08:00', endTime: '09:30' },
          { id: 'l2', subjectName: 'كيمياء', day: 'الاثنين', startTime: '10:00', endTime: '11:30' },
        ],
      },
    ],
    events: [
      { id: 'e1', type: 'exam', title: 'اختبار الفيزياء', startDate: '2026-10-10' },
    ],
  };

  const pending = extractPendingDeletions(
    [
      { name: 'manage_subjects', args: { operations: [{ op: 'delete', name: 'فيزياء' }] } },
      { name: 'manage_lectures', args: { operations: [{ op: 'delete', matchSubjectName: 'كيمياء' }] } },
      { name: 'manage_calendar_events', args: { operations: [{ op: 'delete', matchTitle: 'اختبار الفيزياء' }] } },
      { name: 'manage_lectures', args: { operations: [{ op: 'clear_all' }] } },
    ],
    state,
    {
      subjects: [
        {
          id: 's1',
          name: 'فيزياء',
          color: '#2563eb',
          semester: 'الفصل الأول',
          instructor: '',
          university: '',
          progress: 0,
          createdAt: '2026-09-01T00:00:00.000Z',
          updatedAt: '2026-09-01T00:00:00.000Z',
          deviceId: 'd1',
          rev: 1,
        },
      ],
    }
  );

  assert.equal(pending.some((p) => p.kind === 'subject' && p.label.includes('فيزياء')), true);
  assert.equal(pending.some((p) => p.kind === 'lecture' && p.label.includes('كيمياء')), true);
  assert.equal(pending.some((p) => p.kind === 'exam' && p.label.includes('اختبار الفيزياء')), true);
  assert.equal(pending.some((p) => p.kind === 'clear_all_lectures'), true);
});

test('Executor records unmatched update/delete failures and builds verified Arabic summary', () => {
  const initialState: PlannerPersistedState = {
    activePlanId: 'p1',
    plans: [
      {
        id: 'p1',
        title: 'الخطة',
        startDate: '2026-09-01',
        endDate: '2026-12-30',
        weeklyOffDays: [5],
        theme: 'default',
        lectures: [],
      },
    ],
    events: [],
  };

  const { metrics } = applyPlannerToolCallsPure(
    initialState,
    [
      { name: 'manage_lectures', args: { operations: [{ op: 'update', matchSubjectName: 'مادة غير موجودة', startTime: '10:00' }] } },
      { name: 'manage_lectures', args: { operations: [{ op: 'delete', matchSubjectName: 'مادة مفقودة' }] } },
      { name: 'manage_calendar_events', args: { operations: [{ op: 'update', matchTitle: 'اختبار غير موجود', startDate: '2026-11-01' }] } },
      { name: 'manage_calendar_events', args: { operations: [{ op: 'delete', matchTitle: 'حدث مفقود' }] } },
    ],
    '2026-09-01'
  );

  assert.equal(metrics.failed.length, 4);
  const summary = buildExecutionSummaryReport([], metrics.failed, 'ar');
  assert.match(summary, /عمليات لم تُنفّذ أو فشلت/);
  assert.match(summary, /مادة غير موجودة/);
  assert.match(summary, /حدث مفقود/);
});

test('Undo snapshot can be saved, retrieved, undone, and cleared safely', async () => {
  clearLastWorkspaceUndoSnapshot();
  assert.equal(getLastWorkspaceUndoSnapshot(), null);

  saveLastWorkspaceUndoSnapshot({
    id: 'undo-test-1',
    createdAt: '2026-09-01T00:00:00.000Z',
    label: 'اختبار تراجع',
    planner: { plans: [], activePlanId: '', events: [] },
    subjects: [],
    lectures: [],
    exams: [],
    tasks: [],
    flashcards: [],
  });

  const saved = getLastWorkspaceUndoSnapshot();
  assert.ok(saved);
  if (!saved) throw new Error('Expected saved snapshot');
  assert.equal(saved.id, 'undo-test-1');

  const undoRes = await undoLastWorkspaceAction('undo-test-1');
  assert.equal(undoRes.ok, true);
  assert.equal(getLastWorkspaceUndoSnapshot(), null);

  const secondUndo = await undoLastWorkspaceAction('undo-test-1');
  assert.equal(secondUndo.ok, false);
});

test('parallel group lectures skip false conflicts, preserve groups, merge doctor/TA names, and appear in AI summary', () => {
  const calls = [
    {
      name: 'manage_lectures' as const,
      args: {
        operations: [
          {
            op: 'add',
            subjectName: 'ديناميكا عملي',
            dayNameAr: 'الأحد',
            startTime: '08:00',
            endTime: '10:00',
            room: 'معمل 1',
            group: 'مجموعة 1',
            instructor: 'د. أحمد علي',
          },
          {
            op: 'add',
            subjectName: 'مقاومة مواد عملي',
            dayNameAr: 'الأحد',
            startTime: '08:00',
            endTime: '10:00',
            room: 'معمل 2',
            group: 'مجموعة 2',
            instructor: 'م. خالد سالم',
          },
          {
            op: 'add',
            subjectName: 'ديناميكا عملي',
            dayNameAr: 'الأحد',
            startTime: '08:00',
            endTime: '10:00',
            group: 'مجموعة 1',
            instructor: 'م. سعيد عمر',
          },
        ],
      },
    },
  ];

  const baseState: PlannerPersistedState = {
    activePlanId: 'plan-1',
    plans: [
      {
        id: 'plan-1',
        title: 'خطة الميكانيك',
        startDate: '2026-09-01',
        endDate: '2027-01-15',
        weeklyOffDays: [5],
        theme: 'default',
        lectures: [],
      },
    ],
    events: [],
  };

  assert.equal(extractPendingLectureConflicts(calls, baseState).length, 0);

  const { nextState } = applyPlannerToolCallsPure(baseState, calls, '2026-09-01');
  const lecs = nextState.plans[0].lectures;
  assert.equal(lecs.length, 2);
  assert.equal(lecs[0].group, 'مجموعة 1');
  assert.equal(lecs[0].instructor, 'د. أحمد علي / م. سعيد عمر');
  assert.equal(lecs[1].group, 'مجموعة 2');
  assert.equal(lecs[1].instructor, 'م. خالد سالم');

  const summary = formatWorkspaceSummaryForSystemPrompt(
    {
      subjects: [{ name: 'ديناميكا', instructor: 'د. أحمد علي / م. سعيد عمر' }],
      lectures: lecs.map((l) => ({
        subjectName: l.subjectName,
        dayOfWeek: 0,
        dayNameAr: l.day,
        startTime: l.startTime,
        endTime: l.endTime,
        room: l.room,
        instructor: l.instructor,
        group: l.group,
      })),
    },
    'ar'
  );
  assert.match(summary, /مجموعة 1/);
  assert.match(summary, /مجموعة 2/);
  assert.match(summary, /د\. أحمد علي/);
  assert.match(summary, /م\. خالد سالم/);
  assert.match(summary, /معمل 2/);
});



