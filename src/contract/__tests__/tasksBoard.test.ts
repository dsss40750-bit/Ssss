import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeMissingRecurringInstances,
  DEFAULT_TASK_FILTERS,
  filterAndSortTasks,
  getRelativeDueLabel,
  getSubtaskProgress,
  groupTasksIntoSections,
  parseQuickTaskInput,
  type PlannerEvent,
} from '../../core/plannerLogic.ts';

const TODAY = '2026-05-05'; // Tuesday (dayIndex = 2)

test('tasksBoard: parseQuickTaskInput handles Arabic-Indic digits, tomorrow, and AM time', () => {
  const res = parseQuickTaskInput('مراجعة كيمياء بكرة ٩:٣٠ص', {
    todayIso: TODAY,
    knownSubjects: ['كيمياء', 'فيزياء'],
  });
  assert.equal(res.ok, true);
  assert.equal(res.startDate, '2026-05-06');
  assert.equal(res.time, '09:30');
  assert.equal(res.subjectName, 'كيمياء');
  assert.equal(res.type, 'activity');
  assert.equal(res.confidence, 'high');
});

test('tasksBoard: parseQuickTaskInput handles weekday ("الخميس") and PM shorthand ("5م")', () => {
  const res = parseQuickTaskInput('تقرير فيزياء الخميس 5م', {
    todayIso: TODAY,
    knownSubjects: ['فيزياء'],
  });
  assert.equal(res.ok, true);
  assert.equal(res.startDate, '2026-05-07');
  assert.equal(res.time, '17:00');
  assert.equal(res.subjectName, 'فيزياء');
  assert.equal(res.type, 'assignment');
});

test('tasksBoard: parseQuickTaskInput handles "الأسبوع الجاي" and explicit duration', () => {
  const res = parseQuickTaskInput('واجب برمجة الأسبوع الجاي ساعتين', {
    todayIso: TODAY,
    knownSubjects: ['برمجة'],
  });
  assert.equal(res.ok, true);
  assert.equal(res.startDate, '2026-05-12');
  assert.equal(res.estimatedMinutes, 120);
  assert.equal(res.subjectName, 'برمجة');
});

test('tasksBoard: parseQuickTaskInput handles Arabic month date ("اختبار رياضيات 3 يناير")', () => {
  const res = parseQuickTaskInput('اختبار رياضيات 3 يناير', {
    todayIso: TODAY,
    knownSubjects: ['رياضيات'],
  });
  assert.equal(res.ok, true);
  assert.equal(res.type, 'exam');
  assert.equal(res.subjectName, 'رياضيات');
  assert.equal(res.startDate, '2027-01-03');
});

test('tasksBoard: filterAndSortTasks ignores tashkeel/hamzas and sorts by priority and subject', () => {
  const events: PlannerEvent[] = [
    {
      id: '1',
      type: 'assignment',
      title: 'تَلْخِيصُ الْإِلِكْتِرُونِيَّات',
      subjectName: 'فيزياء',
      startDate: '2026-05-08',
      priority: 'low',
    },
    {
      id: '2',
      type: 'assignment',
      title: 'حل واجب',
      subjectName: 'احياء',
      startDate: '2026-05-06',
      priority: 'high',
    },
    {
      id: '3',
      type: 'exam',
      title: 'اختبار نهائي',
      subjectName: 'برمجة',
      startDate: '2026-05-10',
      priority: 'medium',
    },
  ];

  const searchRes = filterAndSortTasks(
    events,
    { ...DEFAULT_TASK_FILTERS, searchQuery: 'تلخيص الالكترونيات' },
    TODAY
  );
  assert.equal(searchRes.length, 1);
  assert.equal(searchRes[0].id, '1');

  const byPrio = filterAndSortTasks(
    events,
    { ...DEFAULT_TASK_FILTERS, sortBy: 'priority' },
    TODAY
  );
  assert.deepEqual(
    byPrio.map((e) => e.id),
    ['2', '3', '1']
  );

  const bySubj = filterAndSortTasks(
    events,
    { ...DEFAULT_TASK_FILTERS, sortBy: 'subject' },
    TODAY
  );
  assert.deepEqual(
    bySubj.map((e) => e.id),
    ['2', '3', '1']
  );
});

test('tasksBoard: groupTasksIntoSections separates overdue, today, upcoming, and completed', () => {
  const events: PlannerEvent[] = [
    { id: 'late', type: 'assignment', title: 'متأخرة', startDate: '2026-05-03', completed: false },
    { id: 'now', type: 'assignment', title: 'اليوم', startDate: TODAY, completed: false },
    { id: 'next', type: 'exam', title: 'قادمة', startDate: '2026-05-09', completed: false },
    { id: 'done', type: 'assignment', title: 'منجزة', startDate: '2026-05-02', completed: true },
  ];
  const sections = groupTasksIntoSections(events, TODAY);
  assert.deepEqual(sections.overdue.map((e) => e.id), ['late']);
  assert.deepEqual(sections.today.map((e) => e.id), ['now']);
  assert.deepEqual(sections.upcoming.map((e) => e.id), ['next']);
  assert.deepEqual(sections.completed.map((e) => e.id), ['done']);
});

test('tasksBoard: getRelativeDueLabel returns natural Arabic labels', () => {
  assert.equal(getRelativeDueLabel(TODAY, TODAY), 'اليوم');
  assert.equal(getRelativeDueLabel('2026-05-06', TODAY), 'غداً');
  assert.equal(getRelativeDueLabel('2026-05-07', TODAY), 'بعد يومين');
  assert.equal(getRelativeDueLabel('2026-05-10', TODAY), 'بعد 5 أيام');
  assert.equal(getRelativeDueLabel('2026-05-04', TODAY), 'متأخرة يوم');
  assert.equal(getRelativeDueLabel('2026-05-03', TODAY), 'متأخرة يومين');
  assert.equal(getRelativeDueLabel('2026-05-02', TODAY), 'متأخرة 3 أيام');
});

test('tasksBoard: getSubtaskProgress computes percentage accurately', () => {
  assert.deepEqual(getSubtaskProgress([]), { done: 0, total: 0, percent: 0 });
  assert.deepEqual(
    getSubtaskProgress([
      { id: 'a', title: '١', completed: true },
      { id: 'b', title: '٢', completed: true },
      { id: 'c', title: '٣', completed: false },
      { id: 'd', title: '٤', completed: false },
    ]),
    { done: 2, total: 4, percent: 50 }
  );
});

test('tasksBoard: computeMissingRecurringInstances generates daily & weekly instances idempotently', () => {
  const base: PlannerEvent[] = [
    {
      id: 'tpl-daily',
      type: 'activity',
      title: 'مراجعة بطاقات',
      startDate: TODAY,
      recurrence: 'daily',
      recurrenceGroupId: 'grp-daily',
      subtasks: [{ id: 's1', title: '20 بطاقة', completed: true }],
    },
    {
      id: 'tpl-weekly',
      type: 'assignment',
      title: 'تقرير أسبوعي',
      startDate: TODAY,
      recurrence: 'weekly',
      recurrenceGroupId: 'grp-weekly',
    },
  ];

  const firstGen = computeMissingRecurringInstances(base, TODAY, 7);
  assert.equal(firstGen.length, 8);
  const dailyNext = firstGen.find((e) => e.recurrenceGroupId === 'grp-daily');
  assert.equal(dailyNext?.subtasks?.[0].completed, false);

  const secondGen = computeMissingRecurringInstances([...base, ...firstGen], TODAY, 7);
  assert.equal(secondGen.length, 0);
});
