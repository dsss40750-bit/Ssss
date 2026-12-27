import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildDailyAgenda,
  buildWeeklyScheduleLayout,
  computeSchedulePlanProgress,
  formatHijriDateSafe,
  getDayLectureStatuses,
  getUpcomingExamBadges,
  getWeekStartSaturdayIso,
  type PlannerEvent,
  type PlannerLecture,
  type PlannerPlan,
} from '../../core/plannerLogic.ts';

const TODAY = '2026-05-05'; // Tuesday (dayIndex = 2)

test('weeklySchedule: getWeekStartSaturdayIso finds Saturday starting the week', () => {
  assert.equal(getWeekStartSaturdayIso('2026-05-05'), '2026-05-02'); // Tue -> Sat
  assert.equal(getWeekStartSaturdayIso('2026-05-02'), '2026-05-02'); // Sat -> Sat
  assert.equal(getWeekStartSaturdayIso('2026-05-08'), '2026-05-02'); // Fri -> Sat
});

test('weeklySchedule: buildWeeklyScheduleLayout builds 7 Arabic RTL days and marks off days', () => {
  const lectures: PlannerLecture[] = [
    { id: 'l1', subjectName: 'فيزياء', day: 'السبت', startTime: '08:00', endTime: '09:30' },
    { id: 'l2', subjectName: 'رياضيات', day: 'الأحد', startTime: '19:00', endTime: '20:30' },
  ];
  const layout = buildWeeklyScheduleLayout(lectures, { weeklyOffDays: [4, 5] }); // Thu, Fri off
  assert.equal(layout.days.length, 7);
  assert.equal(layout.days[0].dayName, 'السبت');
  assert.equal(layout.days[6].dayName, 'الجمعة');
  assert.equal(layout.days[5].isOffDay, true); // Thursday
  assert.equal(layout.days[6].isOffDay, true); // Friday
  assert.equal(layout.days[0].isOffDay, false); // Saturday
  assert.ok(layout.endHour >= 21); // expanded for 20:30 lecture
  assert.equal(layout.totalConflicts, 0);
});

test('weeklySchedule: overlapping lectures are assigned side-by-side lanes and conflict flags', () => {
  const lectures: PlannerLecture[] = [
    { id: 'a', subjectName: 'فيزياء', day: 'الاثنين', startTime: '09:00', endTime: '10:30' },
    { id: 'b', subjectName: 'كيمياء', day: 'الاثنين', startTime: '10:00', endTime: '11:30' },
    { id: 'c', subjectName: 'برمجة', day: 'الاثنين', startTime: '12:00', endTime: '13:00' },
  ];
  const layout = buildWeeklyScheduleLayout(lectures);
  const mon = layout.days.find((d) => d.dayName === 'الاثنين')!;
  const blockA = mon.blocks.find((x) => x.lecture.id === 'a')!;
  const blockB = mon.blocks.find((x) => x.lecture.id === 'b')!;
  const blockC = mon.blocks.find((x) => x.lecture.id === 'c')!;

  assert.equal(layout.totalConflicts, 1);
  assert.equal(blockA.hasConflict, true);
  assert.equal(blockB.hasConflict, true);
  assert.equal(blockA.laneCount, 2);
  assert.equal(blockB.laneCount, 2);
  assert.notEqual(blockA.laneIndex, blockB.laneIndex);
  assert.equal(blockC.hasConflict, false);
  assert.equal(blockC.laneCount, 1);
});

test('weeklySchedule: getDayLectureStatuses classifies current, next, upcoming, and done', () => {
  const lectures: PlannerLecture[] = [
    { id: 'early', subjectName: 'أ', day: 'الثلاثاء', startTime: '08:00', endTime: '09:00' },
    { id: 'now', subjectName: 'ب', day: 'الثلاثاء', startTime: '10:00', endTime: '11:30' },
    { id: 'next', subjectName: 'ج', day: 'الثلاثاء', startTime: '12:00', endTime: '13:00' },
    { id: 'later', subjectName: 'د', day: 'الثلاثاء', startTime: '15:00', endTime: '16:00' },
  ];
  const statuses = getDayLectureStatuses(lectures, 10 * 60 + 30, true);
  assert.equal(statuses.early, 'done');
  assert.equal(statuses.now, 'current');
  assert.equal(statuses.next, 'next');
  assert.equal(statuses.later, 'upcoming');
});

test('weeklySchedule: buildDailyAgenda merges lectures, exams, tasks, and occasions chronologically', () => {
  const lectures: PlannerLecture[] = [
    { id: 'l1', subjectName: 'فيزياء', day: 'الثلاثاء', startTime: '10:00', endTime: '11:00' },
  ];
  const events: PlannerEvent[] = [
    { id: 'occ', type: 'occasion', title: 'أسبوع الأنشطة', startDate: '2026-05-01', endDate: '2026-05-10' },
    { id: 'ex', type: 'exam', title: 'اختبار رياضيات', startDate: TODAY, examTime: '08:30' },
    { id: 'task', type: 'assignment', title: 'تسليم تقرير', startDate: TODAY, scheduledTime: '17:00' },
  ];
  const agenda = buildDailyAgenda(TODAY, lectures, events, TODAY, 9 * 60);
  assert.deepEqual(
    agenda.map((i) => i.id),
    ['ev:occ', 'ev:ex', 'lec:l1', 'ev:task']
  );
  assert.equal(agenda[2].liveStatus, 'next');
});

test('weeklySchedule: getUpcomingExamBadges returns nearest 3 exams with Arabic countdown', () => {
  const events: PlannerEvent[] = [
    { id: 'past', type: 'exam', title: 'ماضي', startDate: '2026-05-01' },
    { id: 'e4', type: 'exam', title: 'رابع', startDate: '2026-05-20' },
    { id: 'e1', type: 'exam', title: 'فيزياء', subjectName: 'الفيزياء', startDate: '2026-05-10' },
    { id: 'e2', type: 'exam', title: 'كيمياء', startDate: '2026-05-06' },
    { id: 'e3', type: 'exam', title: 'أحياء', startDate: TODAY },
  ];
  const badges = getUpcomingExamBadges(events, TODAY, 3);
  assert.equal(badges.length, 3);
  assert.equal(badges[0].label, 'أحياء اليوم');
  assert.equal(badges[1].label, 'كيمياء غداً');
  assert.equal(badges[2].label, 'اختبار الفيزياء بعد 5 أيام');
});

test('weeklySchedule: formatHijriDateSafe returns a non-empty Umm al-Qura Hijri string', () => {
  const shortH = formatHijriDateSafe(TODAY, { short: true });
  const fullH = formatHijriDateSafe(TODAY, { withYear: true });
  assert.ok(shortH.length >= 2);
  assert.ok(fullH.length >= 5);
});

test('weeklySchedule: computeSchedulePlanProgress combines lectures, tasks, and reviews', () => {
  const plan: PlannerPlan = {
    id: 'p1',
    title: 'فصل الربيع',
    startDate: '2026-05-01',
    endDate: '2026-08-01',
    weeklyOffDays: [5],
    theme: 'default',
    lectures: [
      { id: 'l-sat', subjectName: 'أ', day: 'السبت', startTime: '08:00', endTime: '09:00' }, // done (before Tue)
      { id: 'l-tue-done', subjectName: 'ب', day: 'الثلاثاء', startTime: '08:00', endTime: '09:00' }, // done at 10:00
      { id: 'l-wed', subjectName: 'ج', day: 'الأربعاء', startTime: '08:00', endTime: '09:00' }, // upcoming
      { id: 'l-fri', subjectName: 'د', day: 'الجمعة', startTime: '08:00', endTime: '09:00' }, // off day skipped
    ],
  };
  const events: PlannerEvent[] = [
    { id: 't1', type: 'assignment', title: 'م1', startDate: TODAY, completed: true },
    { id: 't2', type: 'assignment', title: 'م2', startDate: TODAY, completed: false },
  ];
  const prog = computeSchedulePlanProgress({
    activePlan: plan,
    events,
    todayIso: TODAY,
    nowMinutes: 10 * 60,
    reviewsDone: 5,
    reviewsTotal: 10,
  });
  // lectures: 2/3, events: 1/2, reviews: 5/10 => 8/15 = 53%
  assert.equal(prog.lecturesDone, 2);
  assert.equal(prog.lecturesTotal, 3);
  assert.equal(prog.eventsDone, 1);
  assert.equal(prog.eventsTotal, 2);
  assert.equal(prog.completed, 8);
  assert.equal(prog.total, 15);
  assert.equal(prog.percent, 53);
});

test('weeklySchedule: handles 50 lectures smoothly in under 50ms', () => {
  const dayNames = ['السبت', 'الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء'];
  const many: PlannerLecture[] = [];
  for (let i = 0; i < 50; i += 1) {
    const startH = 7 + (i % 10);
    many.push({
      id: `bulk-${i}`,
      subjectName: `مادة ${i % 12}`,
      day: dayNames[i % 5],
      startTime: `${String(startH).padStart(2, '0')}:00`,
      endTime: `${String(startH + 1).padStart(2, '0')}:00`,
    });
  }
  const t0 = performance.now();
  const layout = buildWeeklyScheduleLayout(many);
  const elapsed = performance.now() - t0;
  assert.equal(
    layout.days.reduce((s, d) => s + d.blocks.length, 0),
    50
  );
  assert.ok(elapsed < 50, `Expected <50ms, got ${elapsed.toFixed(2)}ms`);
});
