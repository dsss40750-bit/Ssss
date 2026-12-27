import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyPlannerToolCallsPure,
  extractPendingDeletions,
  normalizeArabicText,
  resolveDayOfWeekAndLabel,
  type PlannerPersistedState,
} from '../../core/aiWorkspaceExecutor.ts';
import {
  extractLocalScheduleFromPdfPages,
  shouldTryLocalScheduleFallback,
} from '../../core/localPdfScheduleParser.ts';

const SAMPLE_PAGES = [
  {
    page: 1,
    text: [
      'جدول المحاضرات - قسم الميكانيك - المستوى الثاني',
      'الأحد 08:00 - 10:00 ديناميكا حرارية قاعة 201',
      'الاثنين 10:00 - 12:00 ميكانيكا موائع معمل 3',
      'الثلاثاء 08:00 - 10:00 رياضيات هندسية قاعة 105',
    ].join('\n'),
  },
];

function createSeedPlanner(): PlannerPersistedState {
  return {
    activePlanId: 'plan-cs',
    plans: [
      {
        id: 'plan-cs',
        title: 'خطة الحاسوب',
        startDate: '2026-09-01',
        endDate: '2026-12-30',
        weeklyOffDays: [5],
        theme: 'default',
        lectures: [
          {
            id: 'lec-1',
            subjectName: 'خوارزميات',
            day: 'الأحد',
            startTime: '08:00',
            endTime: '10:00',
            room: '101',
            instructor: '',
          },
        ],
      },
      {
        id: 'plan-mech',
        title: 'خطة الميكانيك',
        startDate: '2026-09-01',
        endDate: '2026-12-30',
        weeklyOffDays: [5],
        theme: 'emerald',
        lectures: [
          {
            id: 'lec-m1',
            subjectName: 'ديناميكا حرارية',
            day: 'الأحد',
            startTime: '08:00',
            endTime: '10:00',
            room: '201',
            instructor: '',
          },
          {
            id: 'lec-m2',
            subjectName: 'ميكانيكا موائع',
            day: 'الاثنين',
            startTime: '10:00',
            endTime: '12:00',
            room: 'معمل 3',
            instructor: '',
          },
        ],
      },
    ],
    events: [],
  };
}

test('Arabic dialect & typos: local schedule trigger recognizes Standard, Yemeni, and typo prompts', () => {
  const prompts = [
    'فعّل الخطة حق الميكانيك',
    'سوّي لي جدول',
    'اشتي أضيف محاضرة',
    'احذف المحاضره حقت الاحد',
    'استخرج جدول الميكانيك المستوى الثاني من الملف',
  ];
  for (const prompt of prompts) {
    assert.equal(
      shouldTryLocalScheduleFallback(prompt, SAMPLE_PAGES),
      true,
      `Expected schedule fallback detection for: ${prompt}`
    );
  }
});

test('Arabic dialect & typos: normalization and weekday resolution handle missing hamza and taa marbuta', () => {
  assert.equal(normalizeArabicText('فعّل الخطّة'), 'فعل الخطه');
  assert.equal(normalizeArabicText('احذف المحاضره حقت الاحد'), 'احذف المحاضره حقت الاحد');

  assert.equal(resolveDayOfWeekAndLabel('الاحد').dayLabelAr, 'الأحد');
  assert.equal(resolveDayOfWeekAndLabel('حقت الاحد').dayOfWeek, 0);
  assert.equal(resolveDayOfWeekAndLabel('الأربعاء').dayOfWeek, 3);
  assert.equal(resolveDayOfWeekAndLabel('الاربعاء').dayOfWeek, 3);
  assert.equal(resolveDayOfWeekAndLabel('الثلاثاء').dayOfWeek, 2);
});

test('Arabic dialect & typos: local schedule parser handles Yemeni phrasing and typos', () => {
  const parsed = extractLocalScheduleFromPdfPages(
    SAMPLE_PAGES,
    'سوّي لي جدول حق الميكانيك مستوي ثاني',
    'ar'
  );
  assert.ok(parsed.lectures.length >= 2, `Expected parsed lectures, got ${parsed.lectures.length}`);
  assert.ok(parsed.toolCalls.length >= 1, 'Expected generated workspace tool calls');
});

test('Arabic dialect & typos: executor activates "خطة الميكانيك", adds lecture, and deletes Sunday lecture with typos', () => {
  // 1) "فعّل الخطة حق الميكانيك"
  const seed = createSeedPlanner();
  const activated = applyPlannerToolCallsPure(
    seed,
    [{ name: 'manage_study_plan', args: { op: 'switch', title: 'الميكانيك' } }],
    '2026-09-10'
  );
  assert.equal(activated.nextState.activePlanId, 'plan-mech');

  // 2) "اشتي أضيف محاضرة" (missing hamza + typo day "الاربعاء")
  const added = applyPlannerToolCallsPure(
    activated.nextState,
    [
      {
        name: 'manage_lectures',
        args: {
          operations: [
            {
              op: 'add',
              subjectName: 'مقاومه مواد',
              dayNameAr: 'الاربعاء',
              startTime: '11:00',
              endTime: '13:00',
            },
          ],
        },
      },
    ],
    '2026-09-10'
  );
  const mechPlan = added.nextState.plans.find((p) => p.id === 'plan-mech');
  assert.ok(mechPlan && mechPlan.lectures.length === 3);

  // 3) "احذف المحاضره حقت الاحد" -> pending deletion safety catches exact Sunday lecture
  const deleteCalls = [
    {
      name: 'manage_lectures' as const,
      args: {
        operations: [
          {
            op: 'delete',
            matchSubjectName: 'ديناميكا حراريه',
            matchDayNameAr: 'الاحد',
          },
        ],
      },
    },
  ];
  const pending = extractPendingDeletions(deleteCalls, added.nextState, {
    subjects: [],
    lectures: [],
    exams: [],
    tasks: [],
  });
  assert.equal(pending.length, 1);
  assert.ok(pending[0].label.includes('ديناميكا حرارية'));

  // Confirmed deletion removes Sunday lecture cleanly
  const deleted = applyPlannerToolCallsPure(added.nextState, deleteCalls, '2026-09-10');
  const afterDelete = deleted.nextState.plans.find((p) => p.id === 'plan-mech');
  assert.equal(afterDelete?.lectures.length, 2);
});
