import assert from 'node:assert/strict';
import test from 'node:test';
import {
  advanceTimerIfFinished,
  computeActualSessionMinutes,
  computeStudyHoursBySubject,
  createInitialTimerState,
  getRemainingSeconds,
  normalizeTimerState,
  pauseTimerState,
  resumeTimerState,
  startTimerState,
} from '../../core/focusTimer.ts';

test('FocusTimer: wall-clock countdown stays accurate across tab switches and screen lock', () => {
  const t0 = Date.UTC(2026, 11, 20, 10, 0, 0);
  const initial = createInitialTimerState(25, 5);
  assert.equal(initial.durationSec, 1500);

  const running = startTimerState({ ...initial, subjectId: 's1', taskId: 'tk1' }, t0, 'focus');
  // 10 minutes pass while screen was locked / app in background
  const t10 = t0 + 10 * 60 * 1000;
  assert.equal(getRemainingSeconds(running, t10), 900);

  // Pause and wait 30 minutes — remaining should stay frozen at 900s
  const paused = pauseTimerState(running, t10);
  assert.equal(getRemainingSeconds(paused, t10 + 30 * 60 * 1000), 900);

  // Resume and finish full session
  const resumed = resumeTimerState(paused, t10 + 30 * 60 * 1000);
  const afterDone = advanceTimerIfFinished(resumed, t10 + 46 * 60 * 1000);
  assert.equal(afterDone.finishedNow, true);
  assert.equal(afterDone.state.status, 'rating');
  assert.equal(computeActualSessionMinutes(afterDone.state, t10 + 46 * 60 * 1000), 25);
});

test('FocusTimer: migrates legacy timer records without phase or taskId safely', () => {
  const migrated = normalizeTimerState(
    {
      status: 'paused',
      durationSec: 2700,
      endTimeMs: null,
      remainingSecWhenPaused: 1200,
      startedAtIso: '2026-12-20T09:00:00.000Z',
      subjectId: 'math',
      documentId: 'doc-1',
      page: 4,
    },
    25,
    5
  );
  assert.equal(migrated.phase, 'focus');
  assert.equal(migrated.focusMinutes, 45);
  assert.equal(migrated.breakMinutes, 5);
  assert.equal(migrated.taskId, '');
  assert.equal(migrated.page, 4);
});

test('FocusTimer: aggregates study hours for today and last 7 days per subject', () => {
  const summary = computeStudyHoursBySubject(
    [
      { subjectId: 'math', endedAt: '2026-12-20T11:00:00Z', durationMinutes: 60 },
      { subjectId: 'math', endedAt: '2026-12-18T11:00:00Z', durationMinutes: 30 },
      { subjectId: 'phys', endedAt: '2026-12-15T11:00:00Z', durationMinutes: 120 },
      // Older than 7 days -> excluded
      { subjectId: 'phys', endedAt: '2026-12-01T11:00:00Z', durationMinutes: 180 },
      // Soft-deleted -> excluded
      { subjectId: 'math', endedAt: '2026-12-20T12:00:00Z', durationMinutes: 60, deletedAt: '2026-12-20T12:05:00Z' },
    ],
    [
      { id: 'math', name: 'الرياضيات', color: '#0284c7' },
      { id: 'phys', name: 'الفيزياء', color: '#10b981' },
    ],
    '2026-12-20'
  );

  assert.equal(summary.todayMinutes, 60);
  assert.equal(summary.todayHours, 1);
  assert.equal(summary.weekMinutes, 210);
  assert.equal(summary.weekHours, 3.5);
  assert.equal(summary.rows[0].subjectId, 'phys');
  assert.equal(summary.rows[0].weekHours, 2);
  assert.equal(summary.rows[1].subjectId, 'math');
  assert.equal(summary.rows[1].todayHours, 1);
  assert.equal(summary.rows[1].weekHours, 1.5);
});
