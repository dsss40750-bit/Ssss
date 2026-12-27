import assert from 'node:assert/strict';
import {
  arabicDayNameToIndex,
  computeLegacyPlannerMigration,
  dayIndexToArabicName,
  localEntitiesToPlannerState,
} from '../../core/plannerDb.ts';
import type { ExamItem, LectureItem, StudyPlanItem, TaskItem } from '../types.ts';

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`✓ ${name}`);
}

test('day index and Arabic day name convert consistently', () => {
  assert.equal(dayIndexToArabicName(0), 'الأحد');
  assert.equal(dayIndexToArabicName(6), 'السبت');
  assert.equal(arabicDayNameToIndex('الإثنين'), 1);
  assert.equal(arabicDayNameToIndex('الثلاثاء'), 2);
  assert.equal(arabicDayNameToIndex('الخميس'), 4);
  assert.equal(arabicDayNameToIndex('السبت'), 6);
});

test('localEntitiesToPlannerState builds unified plans, lectures, and events with metadata', () => {
  const plans: StudyPlanItem[] = [
    {
      id: 'plan-1',
      name: 'الفصل الأول',
      startDate: '2026-09-01',
      endDate: '2027-01-15',
      weeklyOffDays: [4, 5],
      themeStyle: 'emerald',
      createdAt: '2026-09-01T00:00:00.000Z',
      updatedAt: '2026-09-01T00:00:00.000Z',
      deviceId: 'd1',
      rev: 1,
      deletedAt: null,
    },
  ];
  const lectures: LectureItem[] = [
    {
      id: 'lec-1',
      planId: 'plan-1',
      subjectName: 'رياضيات',
      dayOfWeek: 0,
      startTime: '08:00',
      endTime: '10:00',
      room: 'A1',
      instructor: 'د. أحمد',
      createdAt: '2026-09-01T00:00:00.000Z',
      updatedAt: '2026-09-01T00:00:00.000Z',
      deviceId: 'd1',
      rev: 1,
      deletedAt: null,
    },
  ];
  const exams: ExamItem[] = [
    {
      id: 'ex-1',
      subjectName: 'فيزياء',
      title: 'اختبار فيزياء نصفي',
      examDate: '2026-10-12',
      examTime: '09:30',
      difficulty: 'hard',
      notes: 'الفصل الأول والثاني',
      kind: 'exam',
      createdAt: '2026-09-01T00:00:00.000Z',
      updatedAt: '2026-09-01T00:00:00.000Z',
      deviceId: 'd1',
      rev: 1,
      deletedAt: null,
    },
  ];
  const tasks: TaskItem[] = [
    {
      id: 'tk-1',
      kind: 'assignment',
      title: 'حل واجب الجبر',
      dueDate: '2026-10-05',
      scheduledTime: '18:00',
      estimatedMinutes: 60,
      priority: 'high',
      completed: false,
      rescheduleCount: 0,
      createdAt: '2026-09-01T00:00:00.000Z',
      updatedAt: '2026-09-01T00:00:00.000Z',
      deviceId: 'd1',
      rev: 1,
      deletedAt: null,
    },
  ];

  const state = localEntitiesToPlannerState({
    plans,
    lectures,
    tasks,
    exams,
    meta: { activePlanId: 'plan-1', planThemes: { 'plan-1': 'emerald' } },
  });

  assert.equal(state.activePlanId, 'plan-1');
  assert.equal(state.plans.length, 1);
  assert.equal(state.plans[0]?.lectures[0]?.day, 'الأحد');
  assert.equal(state.plans[0]?.lectures[0]?.room, 'A1');
  const exEv = state.events.find((e) => e.id === 'ex-1');
  assert.equal(exEv?.examTime, '09:30');
  assert.equal(exEv?.difficulty, 'hard');
  assert.equal(exEv?.notes, 'الفصل الأول والثاني');
  const tkEv = state.events.find((e) => e.id === 'tk-1');
  assert.equal(tkEv?.scheduledTime, '18:00');
  assert.equal(tkEv?.estimatedMinutes, 60);
  assert.equal(tkEv?.priority, 'high');
});

test('computeLegacyPlannerMigration imports missing records and never resurrects deleted ones', () => {
  const diff = computeLegacyPlannerMigration(
    {
      activePlanId: 'legacy-plan',
      plans: [
        {
          id: 'legacy-plan',
          title: 'خطة قديمة',
          startDate: '2026-09-01',
          endDate: '2026-12-30',
          weeklyOffDays: [5],
          theme: 'indigo',
          lectures: [
            {
              id: 'lec-deleted',
              subjectName: 'محاضرة محذوفة',
              day: 'السبت',
              startTime: '08:00',
              endTime: '10:00',
            },
            {
              id: 'lec-new',
              subjectName: 'كيمياء',
              day: 'الاثنين',
              startTime: '10:00',
              endTime: '12:00',
            },
          ],
        },
      ],
      events: [
        {
          id: 'ev-new-exam',
          type: 'exam',
          title: 'اختبار كيمياء',
          subjectName: 'كيمياء',
          startDate: '2026-11-01',
        },
        {
          id: 'ev-new-task',
          type: 'assignment',
          title: 'واجب مختبر',
          startDate: '2026-10-20',
          completed: true,
        },
      ],
    },
    {
      allPlans: [],
      allLectures: [
        {
          id: 'lec-deleted',
          planId: 'legacy-plan',
          subjectName: 'محاضرة محذوفة',
          dayOfWeek: 6,
          startTime: '08:00',
          endTime: '10:00',
          room: '',
          instructor: '',
          createdAt: '2026-09-01T00:00:00.000Z',
          updatedAt: '2026-09-01T00:00:00.000Z',
          deviceId: 'd1',
          rev: 2,
          deletedAt: '2026-09-02T00:00:00.000Z',
        },
      ],
      allTasks: [],
      allExams: [],
    }
  );

  assert.equal(diff.plansToSave.length, 1);
  assert.equal(diff.lecturesToSave.length, 1);
  assert.equal(diff.lecturesToSave[0]?.id, 'lec-new');
  assert.equal(diff.examsToSave.length, 1);
  assert.equal(diff.tasksToSave.length, 1);
  assert.equal(diff.meta.activePlanId, 'legacy-plan');
});

console.log(`\nAll ${passed} plannerDb tests passed.`);
