import assert from 'node:assert/strict';
import test from 'node:test';
import { extractLocalScheduleFromPdfPages } from '../../core/localPdfScheduleParser.ts';
import {
  formatPdfTextItemsToLines,
  selectRelevantPdfPages,
  type PdfPageText,
} from '../../core/pdfRelevance.ts';
import {
  applyPlannerToolCallsPure,
  type PlannerPersistedState,
} from '../../core/aiWorkspaceExecutor.ts';
import { streamAssistantChatAi, translateParagraphAi } from '../../../server/geminiProvider.ts';

test('Server provider never falls back silently to any text-only backup when GEMINI_API_KEY is missing', async () => {
  const prevGemini = process.env.GEMINI_API_KEY;
  const prevApi = process.env.API_KEY;
  const originalFetch = globalThis.fetch;
  let fetchCalled = false;

  delete process.env.GEMINI_API_KEY;
  delete process.env.API_KEY;

  globalThis.fetch = (async () => {
    fetchCalled = true;
    throw new Error('Pollinations must not be called automatically');
  }) as typeof fetch;

  try {
    await assert.rejects(
      () => translateParagraphAi({ text: 'No silent fallback', to: 'ar' }),
      /GEMINI_API_KEY_MISSING/
    );

    await assert.rejects(async () => {
      for await (const _evt of streamAssistantChatAi({ prompt: 'لخص الدرس', language: 'ar' })) {
        // should throw before emitting
      }
    }, /GEMINI_API_KEY_MISSING/);

    assert.equal(fetchCalled, false);
  } finally {
    globalThis.fetch = originalFetch;
    if (prevGemini === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevGemini;
    if (prevApi === undefined) delete process.env.API_KEY;
    else process.env.API_KEY = prevApi;
  }
});

test('formatPdfTextItemsToLines preserves schedule table line breaks by Y coordinate', () => {
  const formatted = formatPdfTextItemsToLines([
    { str: 'قسم الهندسة الميكانيكية', transform: [1, 0, 0, 1, 100, 700] },
    { str: '- المستوى الثاني', transform: [1, 0, 0, 1, 240, 700] },
    { str: 'الأحد 08:00 - 10:00 ديناميكا حرارية قاعة 204', transform: [1, 0, 0, 1, 100, 660] },
    { str: 'الاثنين 10:00 - 12:00 مقاومة مواد مدرج 3', transform: [1, 0, 0, 1, 100, 635] },
  ]);

  const lines = formatted.split('\n');
  assert.equal(lines.length, 3);
  assert.match(lines[0], /قسم الهندسة الميكانيكية - المستوى الثاني/);
  assert.match(lines[1], /الأحد 08:00 - 10:00/);
  assert.match(lines[2], /الاثنين 10:00 - 12:00/);
});

test('selectRelevantPdfPages & extractLocalScheduleFromPdfPages extract ميكانيك مستوى ثاني locally and apply into Planner state', () => {
  const pages: PdfPageText[] = Array.from({ length: 48 }, (_, idx) => {
    const page = idx + 1;
    if (page === 5) {
      return {
        page,
        text: [
          'قسم الهندسة المدنية - المستوى الأول',
          'السبت 08:00 - 10:00 مساحة 1 قاعة 101 د. طارق',
        ].join('\n'),
      };
    }
    if (page === 18) {
      return {
        page,
        text: [
          'قسم الهندسة الميكانيكية - المستوى الثاني',
          'الأحد ٠٨:٠٠ - ١٠:٠٠ ديناميكا حرارية 1 قاعة 204 د. أحمد علي',
          'يوم الاثنين',
          '10:00 - 12:00 مقاومة مواد معمل 3 م. خالد حسن',
          'الأربعاء 1:00 م - 3:00 م ميكانيكا الموائع مدرج 5 د. سالم عمر',
        ].join('\n'),
      };
    }
    return {
      page,
      text: `قسم الهندسة الكهربائية المستوى الثالث صفحة ${page}\nالخميس 08:00 - 09:00 دوائر منطقية`,
    };
  });

  const rel = selectRelevantPdfPages(pages, 'استخرج جدول ميكانيك مستوى ثاني', {
    maxPages: 5,
    maxChars: 12000,
  });
  assert.ok(rel.selectedPages.includes(18));

  const parsed = extractLocalScheduleFromPdfPages(pages, 'ميكانيك مستوى ثاني', 'ar');
  assert.equal(parsed.foundSchedule, true);
  assert.ok(parsed.selectedPages.includes(18));
  assert.equal(parsed.lectures.length, 3);
  assert.deepEqual(
    parsed.lectures.map((l) => ({
      dayNameAr: l.dayNameAr,
      startTime: l.startTime,
      endTime: l.endTime,
      subject: l.subjectName,
    })),
    [
      { dayNameAr: 'الأحد', startTime: '08:00', endTime: '10:00', subject: 'ديناميكا حرارية 1' },
      { dayNameAr: 'الاثنين', startTime: '10:00', endTime: '12:00', subject: 'مقاومة مواد' },
      { dayNameAr: 'الأربعاء', startTime: '13:00', endTime: '15:00', subject: 'ميكانيكا الموائع' },
    ]
  );

  // Verify direct persistence into TasksTab PlannerPersistedState
  const initialState: PlannerPersistedState = {
    plans: [
      {
        id: 'plan-1',
        title: 'الخطة الرئيسية',
        startDate: '2026-09-01',
        endDate: '2026-12-30',
        weeklyOffDays: [5],
        theme: 'default',
        lectures: [],
      },
    ],
    activePlanId: 'plan-1',
    events: [],
  };

  const { nextState } = applyPlannerToolCallsPure(initialState, parsed.toolCalls, '2026-09-05');
  assert.equal(nextState.plans[0].lectures.length, 3);
  assert.equal(nextState.plans[0].lectures[0].subjectName, 'ديناميكا حرارية 1');
  assert.equal(nextState.plans[0].lectures[0].day, 'الأحد');
  assert.equal(nextState.plans[0].lectures[2].startTime, '13:00');
});

test('extractLocalScheduleFromPdfPages handles compound selective filter: full Mechanical plan + ONLY Civil practicals', () => {
  const pages: PdfPageText[] = Array.from({ length: 16 }, (_, idx) => {
    const page = idx + 1;
    if (page === 3) {
      return {
        page,
        text: [
          'قسم الهندسة الميكانيكية',
          'الأحد 08:00 - 10:00 ديناميكا حرارية قاعة 101 د. خالد',
          'الاثنين 10:00 - 12:00 معمل مقاومة مواد عملي معمل 2 م. سامي',
        ].join('\n'),
      };
    }
    if (page === 9) {
      return {
        page,
        text: [
          'قسم الهندسة المدنية',
          'السبت 08:00 - 10:00 تحليل إنشائي نظري قاعة 301 د. عمر',
          'الثلاثاء 10:00 - 12:00 تربة وأساسات (نظري) قاعة 302 د. طارق',
          'الأربعاء 12:00 - 14:00 فحص مواد البناء عملي معمل 5 م. نادر',
          'الخميس 09:00 - 11:00 مساحة تطبيقية مختبر 4 م. علي',
        ].join('\n'),
      };
    }
    if (page === 12) {
      return {
        page,
        text: [
          'قسم الهندسة الكهربائية',
          'الأحد 08:00 - 10:00 دوائر كهربائية عملي معمل 1 م. فهد',
        ].join('\n'),
      };
    }
    return {
      page,
      text: `صفحة عامة ${page}`,
    };
  });

  const parsed = extractLocalScheduleFromPdfPages(
    pages,
    'يفعل الخطه حق الميكانيك وعملي المواد حق المدني بس',
    'ar'
  );

  assert.equal(parsed.foundSchedule, true);
  assert.equal(parsed.planTitle, 'خطة الميكانيك');

  const names = parsed.lectures.map((l) => l.subjectName);
  // All Mechanical lectures included
  assert.ok(names.some((n) => n.includes('ديناميكا حرارية')));
  assert.ok(names.some((n) => n.includes('مقاومة مواد')));
  // Only Civil practical/lab sessions included
  assert.ok(names.some((n) => n.includes('فحص مواد البناء')));
  assert.ok(names.some((n) => n.includes('مساحة تطبيقية')));
  // Civil theory strictly excluded
  assert.equal(names.some((n) => n.includes('تحليل إنشائي')), false);
  assert.equal(names.some((n) => n.includes('تربة وأساسات')), false);
  // Electrical strictly excluded
  assert.equal(names.some((n) => n.includes('دوائر كهربائية')), false);

  const initialState: PlannerPersistedState = {
    plans: [
      {
        id: 'plan-old',
        title: 'الخطة الافتراضية',
        startDate: '2026-09-01',
        endDate: '2026-12-30',
        weeklyOffDays: [5],
        theme: 'default',
        lectures: [
          {
            id: 'old-lec',
            subjectName: 'مادة قديمة غير مطلوبة',
            day: 'السبت',
            startTime: '08:00',
            endTime: '09:30',
          },
        ],
      },
    ],
    activePlanId: 'plan-old',
    events: [],
  };

  const { nextState } = applyPlannerToolCallsPure(initialState, parsed.toolCalls, '2026-09-05');
  const activePlan = nextState.plans.find((p) => p.id === nextState.activePlanId);
  assert.ok(activePlan);
  if (!activePlan) throw new Error('Expected activePlan to exist');
  assert.equal(activePlan.title, 'خطة الميكانيك');
  assert.equal(activePlan.lectures.length, 4);
  assert.equal(
    activePlan.lectures.some((l) => l.subjectName === 'مادة قديمة غير مطلوبة'),
    false
  );
});

