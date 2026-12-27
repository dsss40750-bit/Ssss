import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Coffee, Pause, Play, RotateCcw } from 'lucide-react';
import type { TranslationDict } from '../contract/i18n.ts';
import type { DocumentMeta, StudySession, Subject, TaskItem } from '../contract/types.ts';
import {
  advanceTimerIfFinished,
  clampMinutes,
  computeActualSessionMinutes,
  computeStudyHoursBySubject,
  finishTimerEarly,
  getRemainingSeconds,
  loadTimerState,
  pauseTimerState,
  resetTimerState,
  resumeTimerState,
  saveTimerState,
  startTimerState,
  type PersistedFocusTimerState,
} from '../core/focusTimer.ts';
import { triggerHaptic } from '../core/haptics.ts';
import { acquireScreenWakeLock, type WakeLockSentinelLike } from '../core/wakeLock.ts';

interface FocusScreenProps {
  t: TranslationDict;
  language: 'ar' | 'en';
  hapticsEnabled?: boolean;
  subjects: Subject[];
  tasks: TaskItem[];
  documents: DocumentMeta[];
  sessions: StudySession[];
  defaultFocusMin: number;
  defaultBreakMin?: number;
  onUpdateFocusDefaults?: (focusMin: number, breakMin: number) => void;
  onCompleteTask?: (taskId: string) => Promise<void>;
  onSaveSession: (
    partial: Omit<StudySession, 'id' | 'createdAt' | 'updatedAt' | 'deviceId' | 'rev'>
  ) => Promise<void>;
}

function getLocalTodayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export const FocusScreen: React.FC<FocusScreenProps> = ({
  t,
  language,
  hapticsEnabled = true,
  subjects,
  tasks,
  documents,
  sessions,
  defaultFocusMin,
  defaultBreakMin = 5,
  onUpdateFocusDefaults,
  onCompleteTask,
  onSaveSession,
}) => {
  const isAr = language === 'ar';
  const wakeLockRef = useRef<WakeLockSentinelLike | null>(null);

  const [timer, setTimer] = useState<PersistedFocusTimerState>(() => {
    const loaded = loadTimerState(defaultFocusMin, defaultBreakMin);
    return advanceTimerIfFinished(loaded, Date.now()).state;
  });

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [rating, setRating] = useState<1 | 2 | 3 | 4 | 5>(4);
  const [notes, setNotes] = useState('');
  const [taskCompletedAnswer, setTaskCompletedAnswer] = useState<'yes' | 'no' | null>(null);
  const [saving, setSaving] = useState(false);

  // Persist timer state immediately on every change
  useEffect(() => {
    saveTimerState(timer);
  }, [timer]);

  // Keep screen awake while timer is actively running
  useEffect(() => {
    let active = true;

    const releaseWakeLock = () => {
      const lock = wakeLockRef.current;
      wakeLockRef.current = null;
      if (lock && !lock.released) {
        void lock.release().catch(() => {});
      }
    };

    const requestWakeLock = async () => {
      if (timer.status !== 'running' || !active) return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      if (wakeLockRef.current && !wakeLockRef.current.released) return;
      const acquired = await acquireScreenWakeLock();
      if (!active || timer.status !== 'running') {
        if (acquired) void acquired.release().catch(() => {});
        return;
      }
      wakeLockRef.current = acquired;
    };

    if (timer.status === 'running') {
      void requestWakeLock();
    } else {
      releaseWakeLock();
    }

    const onVisibility = () => {
      const now = Date.now();
      setNowMs(now);
      setTimer((prev) => {
        const res = advanceTimerIfFinished(prev, now);
        if (res.finishedNow) {
          triggerHaptic('success', hapticsEnabled);
        }
        return res.state;
      });
      if (document.visibilityState === 'visible' && timer.status === 'running') {
        void requestWakeLock();
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onVisibility);
      releaseWakeLock();
    };
  }, [timer.status, hapticsEnabled]);

  // Wall-clock tick (never drifts even if browser throttles intervals)
  useEffect(() => {
    if (timer.status !== 'running') return;
    const id = window.setInterval(() => {
      const now = Date.now();
      setNowMs(now);
      setTimer((prev) => {
        const res = advanceTimerIfFinished(prev, now);
        if (res.finishedNow) {
          triggerHaptic('success', hapticsEnabled);
        }
        return res.state;
      });
    }, 500);
    return () => window.clearInterval(id);
  }, [timer.status, hapticsEnabled]);

  const remainingSec = getRemainingSeconds(timer, nowMs);
  const mins = Math.floor(remainingSec / 60);
  const secs = remainingSec % 60;
  const formattedClock = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

  const availableTasks = useMemo(() => {
    const active = tasks.filter((tk) => !tk.deletedAt && !tk.completed);
    if (!timer.subjectId) return active;
    return active.filter((tk) => !tk.subjectId || tk.subjectId === timer.subjectId);
  }, [tasks, timer.subjectId]);

  const selectedTask = useMemo(
    () => tasks.find((tk) => tk.id === timer.taskId) ?? null,
    [tasks, timer.taskId]
  );

  const studySummary = useMemo(
    () => computeStudyHoursBySubject(sessions, subjects, getLocalTodayIso()),
    [sessions, subjects]
  );

  function updateDurations(nextFocus: number, nextBreak: number) {
    const focus = clampMinutes(nextFocus, 1, 180, timer.focusMinutes);
    const brk = clampMinutes(nextBreak, 1, 60, timer.breakMinutes);
    setTimer((prev) => resetTimerState(prev, prev.phase, { focusMinutes: focus, breakMinutes: brk }));
    onUpdateFocusDefaults?.(focus, brk);
  }

  function handleStart(phase: 'focus' | 'break' = timer.phase) {
    const now = Date.now();
    setNowMs(now);
    setTaskCompletedAnswer(null);
    setTimer((prev) => startTimerState(prev, now, phase));
  }

  function handlePause() {
    setTimer((prev) => pauseTimerState(prev, Date.now()));
  }

  function handleResume() {
    const now = Date.now();
    setNowMs(now);
    setTimer((prev) => resumeTimerState(prev, now));
  }

  function handleFinishEarly() {
    setTimer((prev) => finishTimerEarly(prev, Date.now()));
  }

  function handleReset(nextPhase: 'focus' | 'break' = timer.phase) {
    setTaskCompletedAnswer(null);
    setTimer((prev) => resetTimerState(prev, nextPhase));
  }

  async function saveCompletedSession(startBreakAfter: boolean) {
    if (saving) return;
    setSaving(true);
    try {
      const now = Date.now();
      if (timer.phase === 'focus') {
        const durationMinutes = computeActualSessionMinutes(timer, now);
        await onSaveSession({
          subjectId: timer.subjectId || null,
          taskId: timer.taskId || null,
          documentId: timer.documentId || null,
          page: timer.documentId ? timer.page : null,
          startedAt:
            timer.startedAtIso ?? new Date(now - durationMinutes * 60_000).toISOString(),
          endedAt: timer.completedAtIso ?? new Date(now).toISOString(),
          durationMinutes,
          mode: 'pomodoro',
          comprehensionRating: rating,
          notes: notes.trim() || undefined,
        });
        if (timer.taskId && taskCompletedAnswer === 'yes' && onCompleteTask) {
          await onCompleteTask(timer.taskId);
        }
        triggerHaptic('success', hapticsEnabled);
      }
      setNotes('');
      setTaskCompletedAnswer(null);
      if (startBreakAfter) {
        const startNow = Date.now();
        setNowMs(startNow);
        setTimer((prev) => startTimerState(prev, startNow, 'break'));
      } else {
        setTimer((prev) => resetTimerState(prev, 'focus'));
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-3.5 min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100">
          {t.navFocus}
        </h1>
        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold ${
            timer.phase === 'break'
              ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
              : 'bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800'
          }`}
        >
          {timer.phase === 'break' ? <Coffee className="w-3.5 h-3.5" /> : null}
          {timer.phase === 'break'
            ? isAr
              ? 'استراحة'
              : 'Break'
            : isAr
              ? 'جلسة تركيز'
              : 'Focus Session'}
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 sm:gap-4 items-start min-w-0">
        <section className="lg:col-span-7 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] min-w-0">
          {/* Phase toggle & editable durations when idle */}
          {timer.status === 'idle' && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleReset('focus')}
                  className={`min-h-10 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                    timer.phase === 'focus'
                      ? 'bg-sky-600 text-white border-sky-600'
                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {isAr ? `تركيز (${timer.focusMinutes} د)` : `Focus (${timer.focusMinutes}m)`}
                </button>
                <button
                  type="button"
                  onClick={() => handleReset('break')}
                  className={`min-h-10 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                    timer.phase === 'break'
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {isAr ? `استراحة (${timer.breakMinutes} د)` : `Break (${timer.breakMinutes}m)`}
                </button>
              </div>

              {timer.phase === 'focus' ? (
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {[15, 25, 45, 60].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => updateDurations(m, timer.breakMinutes)}
                      className={`min-h-9 px-3 rounded-lg text-xs font-medium tabular-nums border cursor-pointer ${
                        timer.focusMinutes === m
                          ? 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border-sky-400 dark:border-sky-700'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {m} {isAr ? 'د' : 'min'}
                    </button>
                  ))}
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400">
                    <span>{isAr ? 'مخصص:' : 'Custom:'}</span>
                    <input
                      type="number"
                      min={1}
                      max={180}
                      aria-label={isAr ? 'مدة التركيز بالدقائق' : 'Focus duration minutes'}
                      value={timer.focusMinutes}
                      onChange={(e) => updateDurations(Number(e.target.value), timer.breakMinutes)}
                      className="w-16 min-h-9 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-center tabular-nums"
                    />
                  </label>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {[5, 10, 15].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => updateDurations(timer.focusMinutes, m)}
                      className={`min-h-9 px-3 rounded-lg text-xs font-medium tabular-nums border cursor-pointer ${
                        timer.breakMinutes === m
                          ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-400 dark:border-emerald-700'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {m} {isAr ? 'د' : 'min'}
                    </button>
                  ))}
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400">
                    <span>{isAr ? 'مخصص:' : 'Custom:'}</span>
                    <input
                      type="number"
                      min={1}
                      max={60}
                      aria-label={isAr ? 'مدة الاستراحة بالدقائق' : 'Break duration minutes'}
                      value={timer.breakMinutes}
                      onChange={(e) => updateDurations(timer.focusMinutes, Number(e.target.value))}
                      className="w-16 min-h-9 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-center tabular-nums"
                    />
                  </label>
                </div>
              )}
            </div>
          )}

          {/* Wall-clock readout */}
          <div className="text-center py-2 space-y-1">
            <div className="text-5xl sm:text-6xl font-bold tracking-tight font-mono-tabular text-slate-900 dark:text-slate-100">
              {formattedClock}
            </div>
            {timer.status === 'running' && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {isAr
                  ? 'يستمر المؤقت بالوقت الفعلي حتى لو انتقلت لشاشة أخرى أو أغلقت الشاشة.'
                  : 'Timer tracks real wall-clock time across tab switches and screen lock.'}
              </p>
            )}
          </div>

          {/* Subject / Task / Document Links */}
          {timer.phase === 'focus' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
              <select
                aria-label={isAr ? 'المادة' : 'Subject'}
                value={timer.subjectId}
                disabled={timer.status !== 'idle'}
                onChange={(e) => {
                  const nextSub = e.target.value;
                  setTimer((p) => ({
                    ...p,
                    subjectId: nextSub,
                    taskId:
                      p.taskId &&
                      tasks.some((tk) => tk.id === p.taskId && (!nextSub || !tk.subjectId || tk.subjectId === nextSub))
                        ? p.taskId
                        : '',
                  }));
                }}
                className="w-full min-w-0 min-h-11 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
              >
                <option value="">{isAr ? 'مادة اختيارية' : 'Optional Subject'}</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>

              <select
                aria-label={isAr ? 'المهمة' : 'Task'}
                value={timer.taskId}
                disabled={timer.status !== 'idle'}
                onChange={(e) => {
                  const nextTaskId = e.target.value;
                  const tk = tasks.find((x) => x.id === nextTaskId);
                  setTimer((p) => ({
                    ...p,
                    taskId: nextTaskId,
                    subjectId: p.subjectId || tk?.subjectId || '',
                  }));
                }}
                className="w-full min-w-0 min-h-11 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
              >
                <option value="">{isAr ? 'مهمة اختيارية' : 'Optional Task'}</option>
                {availableTasks.map((tk) => (
                  <option key={tk.id} value={tk.id}>
                    {tk.title}
                  </option>
                ))}
              </select>

              <select
                aria-label={isAr ? 'المستند' : 'Document'}
                value={timer.documentId}
                disabled={timer.status !== 'idle'}
                onChange={(e) => setTimer((p) => ({ ...p, documentId: e.target.value }))}
                className="w-full min-w-0 min-h-11 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
              >
                <option value="">{isAr ? 'مستند اختياري' : 'Optional Document'}</option>
                {documents.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name.replace(/_/g, ' ')}
                  </option>
                ))}
              </select>

              <label className="flex items-center gap-2 min-h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm">
                <span className="text-xs text-slate-500 dark:text-slate-400 shrink-0">
                  {isAr ? 'الصفحة:' : 'Page:'}
                </span>
                <input
                  type="number"
                  min={1}
                  aria-label={isAr ? 'رقم الصفحة' : 'Page number'}
                  value={timer.page}
                  disabled={timer.status !== 'idle' || !timer.documentId}
                  onChange={(e) => setTimer((p) => ({ ...p, page: Math.max(1, Number(e.target.value)) }))}
                  className="w-full min-w-0 bg-transparent text-sm text-center tabular-nums focus:outline-none disabled:opacity-50"
                />
              </label>
            </div>
          )}

          {/* Controls */}
          {timer.status !== 'rating' ? (
            <div className="flex flex-wrap items-center justify-center gap-3">
              {timer.status === 'idle' && (
                <button
                  type="button"
                  onClick={() => handleStart(timer.phase)}
                  className={`w-full sm:w-auto min-h-12 inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl text-white text-sm font-medium cursor-pointer ${
                    timer.phase === 'break'
                      ? 'bg-emerald-600 hover:bg-emerald-700'
                      : 'bg-sky-600 hover:bg-sky-700'
                  }`}
                >
                  <Play className="w-4 h-4" />
                  <span>
                    {timer.phase === 'break'
                      ? isAr
                        ? 'بدء الاستراحة'
                        : 'Start Break'
                      : t.pomodoroStart}
                  </span>
                </button>
              )}
              {timer.status === 'running' && (
                <>
                  <button
                    type="button"
                    onClick={handlePause}
                    className="flex-1 sm:flex-initial min-h-12 inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-medium cursor-pointer"
                  >
                    <Pause className="w-4 h-4" />
                    <span>{t.pomodoroPause}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleFinishEarly}
                    className="flex-1 sm:flex-initial min-h-12 inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{t.pomodoroComplete}</span>
                  </button>
                </>
              )}
              {timer.status === 'paused' && (
                <>
                  <button
                    type="button"
                    onClick={handleResume}
                    className="flex-1 sm:flex-initial min-h-12 inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium cursor-pointer"
                  >
                    <Play className="w-4 h-4" />
                    <span>{t.pomodoroResume}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleFinishEarly}
                    className="flex-1 sm:flex-initial min-h-12 inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-medium cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{t.pomodoroComplete}</span>
                  </button>
                  <button
                    type="button"
                    aria-label={isAr ? 'إعادة ضبط المؤقت' : 'Reset timer'}
                    onClick={() => handleReset(timer.phase)}
                    className="min-h-12 min-w-12 inline-flex items-center justify-center px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-sm cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                </>
              )}
            </div>
          ) : timer.phase === 'break' ? (
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3 text-center">
              <h2 className="text-base font-semibold text-emerald-700 dark:text-emerald-300">
                {isAr ? 'انتهت الاستراحة! هل أنت جاهز لجلسة جديدة؟' : 'Break finished! Ready to focus again?'}
              </h2>
              <button
                type="button"
                onClick={() => handleReset('focus')}
                className="w-full sm:w-auto min-h-11 px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium cursor-pointer"
              >
                {isAr ? 'العودة للتركيز' : 'Back to Focus'}
              </button>
            </div>
          ) : (
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4">
              {selectedTask && (
                <div className="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 p-3 space-y-2">
                  <p className="text-xs font-bold text-amber-900 dark:text-amber-100">
                    {isAr
                      ? `هل أُنجزت المهمة: «${selectedTask.title}»؟`
                      : `Did you finish the task "${selectedTask.title}"?`}
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setTaskCompletedAnswer('yes')}
                      className={`min-h-9 px-3.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                        taskCompletedAnswer === 'yes'
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {isAr ? 'نعم، أُنجزت' : 'Yes, completed'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setTaskCompletedAnswer('no')}
                      className={`min-h-9 px-3.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                        taskCompletedAnswer === 'no'
                          ? 'bg-slate-800 dark:bg-slate-200 text-white dark:text-slate-900 border-slate-800'
                          : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {isAr ? 'ليس بعد' : 'Not yet'}
                    </button>
                  </div>
                </div>
              )}

              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {t.rateComprehension}
              </h2>
              <div className="grid grid-cols-5 sm:flex sm:flex-wrap gap-2">
                {([1, 2, 3, 4, 5] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRating(r)}
                    className={`min-h-11 px-2 sm:px-4 py-2 rounded-xl border text-sm font-medium tabular-nums cursor-pointer ${
                      rating === r
                        ? 'bg-sky-700 text-white border-sky-700'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {r}/5
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={isAr ? 'ملاحظة قصيرة عن الجلسة (اختياري)...' : 'Short session note (optional)...'}
                className="w-full min-h-11 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void saveCompletedSession(true)}
                  className="flex-1 sm:flex-initial min-h-11 inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium cursor-pointer disabled:opacity-60"
                >
                  <Coffee className="w-4 h-4" />
                  <span>{isAr ? `حفظ وبدء استراحة (${timer.breakMinutes} د)` : `Save & Break (${timer.breakMinutes}m)`}</span>
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void saveCompletedSession(false)}
                  className="flex-1 sm:flex-initial min-h-11 px-5 py-2.5 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-sm font-medium cursor-pointer disabled:opacity-60"
                >
                  {isAr ? 'حفظ الجلسة' : 'Save Session'}
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Summary + Session Log */}
        <div className="lg:col-span-5 space-y-3.5 min-w-0">
          <section className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] min-w-0">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {isAr ? 'ساعات المذاكرة اليوم والأسبوع' : 'Study Hours Today & This Week'}
            </h2>
            <div className="grid grid-cols-2 gap-2 text-center">
              <div className="rounded-lg bg-slate-50 dark:bg-slate-950 p-2">
                <div className="text-base font-bold text-sky-700 dark:text-sky-400 tabular-nums">
                  {studySummary.todayHours}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {isAr ? 'ساعة اليوم' : 'Hours today'}
                </div>
              </div>
              <div className="rounded-lg bg-slate-50 dark:bg-slate-950 p-2">
                <div className="text-base font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                  {studySummary.weekHours}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {isAr ? 'ساعة هذا الأسبوع' : 'Hours this week'}
                </div>
              </div>
            </div>
            {studySummary.rows.length > 0 && (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {studySummary.rows.slice(0, 5).map((r) => (
                  <li key={r.subjectId} className="py-1.5 flex items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: r.color }}
                      />
                      <span className="truncate text-slate-800 dark:text-slate-200 font-medium">
                        {r.subjectId === '__free__' ? (isAr ? 'دراسة عامة' : 'General study') : r.subjectName}
                      </span>
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                      {isAr
                        ? `اليوم ${r.todayHours} س · الأسبوع ${r.weekHours} س`
                        : `${r.todayHours}h / ${r.weekHours}h`}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)] min-w-0">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {isAr ? 'سجل الجلسات' : 'Recent Sessions'}
            </h2>
            {sessions.length === 0 ? (
              <p className="text-xs text-slate-500">
                {isAr ? 'لا توجد جلسات' : 'No sessions yet'}
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {[...sessions]
                  .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
                  .slice(0, 6)
                  .map((s) => {
                    const sub = subjects.find((x) => x.id === s.subjectId);
                    const tk = s.taskId ? tasks.find((x) => x.id === s.taskId) : null;
                    return (
                      <li key={s.id} className="py-2.5 space-y-0.5 min-w-0">
                        <div className="flex items-center justify-between gap-2 text-xs sm:text-sm min-w-0">
                          <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                            {sub ? sub.name : isAr ? 'جلسة حرة' : 'Focus Session'}
                          </span>
                          <span className="text-xs font-medium text-slate-600 dark:text-slate-400 tabular-nums shrink-0">
                            {s.durationMinutes} {isAr ? 'د' : 'm'}
                            {s.comprehensionRating ? ` · ${s.comprehensionRating}/5` : ''}
                          </span>
                        </div>
                        {tk && (
                          <p className="text-[11px] text-sky-700 dark:text-sky-400 truncate">
                            {isAr ? `المهمة: ${tk.title}` : `Task: ${tk.title}`}
                          </p>
                        )}
                        <p className="text-[10.5px] text-slate-400 tabular-nums">
                          {String(s.endedAt || s.startedAt).slice(0, 10)}
                        </p>
                        {s.notes && (
                          <p className="text-xs text-slate-500 dark:text-slate-400 break-words">{s.notes}</p>
                        )}
                      </li>
                    );
                  })}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
