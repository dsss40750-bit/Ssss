import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Archive,
  Calendar,
  CalendarRange,
  CheckCircle2,
  Clock,
  FileText,
  ListChecks,
  ListOrdered,
  Palette,
  Palmtree,
  Plus,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { useBackHandler } from '../core/androidBack.ts';
import {
  computeMissingRecurringInstances,
  computePlannerStats,
  computeSchedulePlanProgress,
  findLectureConflicts,
  isDuplicateLecture,
  type ParsedQuickTask,
} from '../core/plannerLogic.ts';
import { useLiveLocalClock } from '../core/useLiveLocalClock.ts';
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx';
import { ErrorBoundary } from '../ui/ErrorBoundary.tsx';
import { AgendaView } from './tasks/AgendaView.tsx';
import { ArchiveSheet } from './tasks/ArchiveSheet.tsx';
import { BackgroundPickerPanel } from './tasks/BackgroundPicker.tsx';
import { DayView } from './tasks/DayView.tsx';
import { ExamRevisionModal } from './tasks/ExamRevisionModal.tsx';
import { PlannerFormsSheet, type AddSheetMode } from './tasks/PlannerFormsSheet.tsx';
import { TasksBoard } from './tasks/TasksBoard.tsx';
import { TimelineStrip } from './tasks/TimelineStrip.tsx';
import { WeeklyScheduleGrid } from './tasks/WeeklyScheduleGrid.tsx';
import {
  DAY_NAMES_BY_JS_INDEX,
  NONE_BG,
  type BgPatternId,
  type CardBackground,
  type LectureItem,
  type PlannerViewMode,
  type StudyPlan,
  type TaskRecurrence,
  type TaskSubtaskItem,
  type TimelineEvent,
  type TimelineScale,
} from './tasks/types.ts';
import {
  loadPlannerFromUnifiedDb,
  resolvePlanBackground,
  savePlannerToUnifiedDb,
  toISODate,
} from './tasks/utils.ts';

export type { BgPatternId, CardBackground, LectureItem, StudyPlan, TimelineEvent };

export const TasksTab: React.FC<any> = (props) => {
  const { now, todayIso: todayISO, nowMinutes } = useLiveLocalClock();

  const [plans, setPlans] = useState<StudyPlan[]>([]);
  const [activePlanId, setActivePlanId] = useState<string>('');
  const [events, setEvents] = useState<TimelineEvent[]>([]);
  const [loaded, setLoaded] = useState(false);

  const [viewMode, setViewMode] = useState<PlannerViewMode>(() => {
    try {
      const saved = localStorage.getItem('smax_planner_view_mode_v1');
      if (saved === 'board' || saved === 'week_grid' || saved === 'agenda' || saved === 'day') {
        return saved;
      }
    } catch {
      // ignore storage errors
    }
    return 'board';
  });

  useEffect(() => {
    try {
      localStorage.setItem('smax_planner_view_mode_v1', viewMode);
    } catch {
      // ignore storage errors
    }
  }, [viewMode]);

  const [scale, setScale] = useState<TimelineScale>('week');
  const [panOffsetMs, setPanOffsetMs] = useState<number>(0);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [addSheetOpen, setAddSheetOpen] = useState(false);
  const [addMode, setAddMode] = useState<AddSheetMode>('menu');
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [cardBgSheetOpen, setCardBgSheetOpen] = useState(false);
  const [examPlanSource, setExamPlanSource] = useState<TimelineEvent | null>(null);
  const [examPlanDailyMin, setExamPlanDailyMin] = useState<number>(() =>
    Math.max(30, Number(props?.dailyGoalMinutes) || 90)
  );
  const [lastCreatedRevisionIds, setLastCreatedRevisionIds] = useState<string[] | null>(null);
  const [lastDeletedEvent, setLastDeletedEvent] = useState<TimelineEvent | null>(null);
  const undoDeleteTimerRef = useRef<number | null>(null);

  useBackHandler(cardBgSheetOpen, () => setCardBgSheetOpen(false));
  useBackHandler(archiveOpen, () => setArchiveOpen(false));
  useBackHandler(addSheetOpen, () => setAddSheetOpen(false));
  useBackHandler(Boolean(examPlanSource), () => setExamPlanSource(null));

  const [selectedDayIdx, setSelectedDayIdx] = useState<number>(now.getDay());

  // Plan form state
  const [planTitle, setPlanTitle] = useState('');
  const [planStart, setPlanStart] = useState(todayISO);
  const [planEnd, setPlanEnd] = useState(() => {
    const d = new Date(now);
    d.setMonth(d.getMonth() + 4);
    return toISODate(d);
  });
  const [planOffDays, setPlanOffDays] = useState<number[]>([4, 5]);
  const [planTheme, setPlanTheme] = useState<'default' | 'emerald' | 'indigo' | 'amber'>('default');
  const [planBgOpen, setPlanBgOpen] = useState(false);
  const [planCustomBg, setPlanCustomBg] = useState<CardBackground>(NONE_BG);
  const [planLectures, setPlanLectures] = useState<LectureItem[]>([]);
  const [lecSubject, setLecSubject] = useState('');
  const [lecDay, setLecDay] = useState('السبت');
  const [lecStart, setLecStart] = useState('08:00');
  const [lecEnd, setLecEnd] = useState('10:00');
  const [lecRoom, setLecRoom] = useState('');
  const [lecInstructor, setLecInstructor] = useState('');

  // Event form state
  const [evType, setEvType] = useState<'exam' | 'assignment' | 'occasion' | 'activity'>('exam');
  const [evTitle, setEvTitle] = useState('');
  const [evSubject, setEvSubject] = useState('');
  const [evStartDate, setEvStartDate] = useState(todayISO);
  const [evEndDate, setEvEndDate] = useState('');
  const [evBgStyle, setEvBgStyle] = useState<'none' | 'ramadan' | 'exams' | 'holiday'>('none');
  const [evBgOpen, setEvBgOpen] = useState(false);
  const [evCustomBg, setEvCustomBg] = useState<CardBackground>(NONE_BG);
  const [evScheduledTime, setEvScheduledTime] = useState('17:00');
  const [evEstimatedMinutes, setEvEstimatedMinutes] = useState('45');
  const [evPriority, setEvPriority] = useState<'low' | 'medium' | 'high'>('medium');
  const [evExamTime, setEvExamTime] = useState('09:00');
  const [evDifficulty, setEvDifficulty] = useState<'easy' | 'medium' | 'hard'>('medium');
  const [evNotes, setEvNotes] = useState('');
  const [evRecurrence, setEvRecurrence] = useState<TaskRecurrence>('none');
  const [evSubtasks, setEvSubtasks] = useState<TaskSubtaskItem[]>([]);

  const [editingPlanId, setEditingPlanId] = useState<string | null>(null);
  const [editingLectureId, setEditingLectureId] = useState<string | null>(null);
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [lectureFormNotice, setLectureFormNotice] = useState<string | null>(null);
  const [pendingLectureConflict, setPendingLectureConflict] = useState<{
    candidate: LectureItem;
    conflicts: LectureItem[];
    onProceed: () => void;
  } | null>(null);
  const [pendingManualDelete, setPendingManualDelete] = useState<{
    title: string;
    message: string;
    onConfirm: () => void;
  } | null>(null);

  const skipNextAutoSaveRef = useRef(false);
  const selfDispatchingRef = useRef(false);
  const loadSucceededRef = useRef(false);
  const lastSyncedSnapshotRef = useRef<string | null>(null);

  const buildPlannerSnapshot = useCallback(
    (nextPlans: StudyPlan[], nextActivePlanId: string, nextEvents: TimelineEvent[]) => {
      try {
        return JSON.stringify({ plans: nextPlans, activePlanId: nextActivePlanId, events: nextEvents });
      } catch {
        return '';
      }
    },
    []
  );

  useEffect(() => {
    return () => {
      if (undoDeleteTimerRef.current !== null) {
        window.clearTimeout(undoDeleteTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    let retryTimer: number | null = null;

    const syncFromUnifiedDb = (isRetry = false) => {
      void loadPlannerFromUnifiedDb(props?.activeSemesterId || null).then((saved) => {
        if (cancelled) return;
        // CRITICAL: Never overwrite existing UI state or enable auto-save when IDB read failed (saved === null).
        // Doing so would prime auto-save to soft-delete all plans/lectures/exams/tasks on the next write.
        if (!saved) {
          if (!isRetry) {
            retryTimer = window.setTimeout(() => syncFromUnifiedDb(true), 600);
          }
          return;
        }

        const baseEvents: TimelineEvent[] = saved.events || [];
        const generated = computeMissingRecurringInstances(baseEvents, todayISO, 14) as TimelineEvent[];
        const mergedEvents = generated.length > 0 ? [...baseEvents, ...generated] : baseEvents;

        loadSucceededRef.current = true;

        if (saved.plans.length > 0) {
          let currentActiveId = saved.activePlanId || saved.plans[0].id;
          const duePlan = saved.plans.find(
            (p) => p.startDate <= todayISO && p.endDate >= todayISO
          );
          if (!saved.plans.some((p) => p.id === currentActiveId)) {
            currentActiveId = duePlan ? duePlan.id : saved.plans[0].id;
          }
          lastSyncedSnapshotRef.current = buildPlannerSnapshot(
            saved.plans,
            currentActiveId,
            baseEvents
          );
          skipNextAutoSaveRef.current = generated.length === 0;
          setPlans(saved.plans);
          setActivePlanId(currentActiveId);
          setEvents(mergedEvents);
        } else {
          lastSyncedSnapshotRef.current = buildPlannerSnapshot([], '', baseEvents);
          skipNextAutoSaveRef.current = generated.length === 0;
          setPlans([]);
          setActivePlanId('');
          setEvents(mergedEvents);
          setSelectedEventId(null);
          setPanOffsetMs(0);
          setArchiveOpen(false);
          setCardBgSheetOpen(false);
        }
        setLoaded(true);
      });
    };

    syncFromUnifiedDb();

    const handleExternalUpdate = () => {
      if (selfDispatchingRef.current) {
        selfDispatchingRef.current = false;
        return;
      }
      syncFromUnifiedDb();
    };
    const handleWake = () => {
      if (!document.hidden && !loadSucceededRef.current) {
        syncFromUnifiedDb();
      }
    };
    window.addEventListener('smax-data-updated', handleExternalUpdate);
    document.addEventListener('visibilitychange', handleWake);
    window.addEventListener('pageshow', handleWake);
    return () => {
      cancelled = true;
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      window.removeEventListener('smax-data-updated', handleExternalUpdate);
      document.removeEventListener('visibilitychange', handleWake);
      window.removeEventListener('pageshow', handleWake);
    };
  }, [todayISO, props?.activeSemesterId, buildPlannerSnapshot]);

  useEffect(() => {
    if (!loaded || !loadSucceededRef.current) return;
    const active = plans.find((p) => p.id === activePlanId) || plans[0] || null;
    const snapshot = buildPlannerSnapshot(plans, activePlanId, events);
    if (skipNextAutoSaveRef.current || (snapshot && snapshot === lastSyncedSnapshotRef.current)) {
      skipNextAutoSaveRef.current = false;
      if (active && props?.onSubjectsSync) {
        const uniqueSubjects = Array.from(new Set(active.lectures.map((l) => l.subjectName)));
        props.onSubjectsSync(uniqueSubjects);
      }
      return;
    }
    void savePlannerToUnifiedDb(
      { plans, activePlanId, events },
      props?.activeSemesterId || null
    ).then((savedOk) => {
      if (!savedOk) return;
      if (snapshot) {
        lastSyncedSnapshotRef.current = snapshot;
      }
      selfDispatchingRef.current = true;
      window.dispatchEvent(new Event('smax-data-updated'));
    });
    if (active && props?.onSubjectsSync) {
      const uniqueSubjects = Array.from(new Set(active.lectures.map((l) => l.subjectName)));
      props.onSubjectsSync(uniqueSubjects);
    }
  }, [plans, activePlanId, events, loaded, buildPlannerSnapshot]);

  const activePlan = useMemo<StudyPlan | null>(
    () => plans.find((p) => p.id === activePlanId) || plans[0] || null,
    [plans, activePlanId]
  );

  const knownSubjects = useMemo<string[]>(() => {
    const set = new Set<string>();
    const propSubjects = (props?.subjects ?? []) as Array<{ name?: string }>;
    for (const s of propSubjects) {
      if (s?.name?.trim()) set.add(s.name.trim());
    }
    if (activePlan) {
      for (const l of activePlan.lectures) {
        if (l.subjectName?.trim()) set.add(l.subjectName.trim());
      }
    }
    for (const ev of events) {
      if (ev.subjectName?.trim()) set.add(ev.subjectName.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'ar'));
  }, [props?.subjects, activePlan, events]);

  const stats = useMemo(
    () => computePlannerStats(activePlan, events, todayISO),
    [events, activePlan, todayISO]
  );

  const planProgress = useMemo(
    () =>
      computeSchedulePlanProgress({
        activePlan,
        events,
        todayIso: todayISO,
        nowMinutes,
      }),
    [activePlan, events, todayISO, nowMinutes]
  );

  const handleAddLectureToDraft = () => {
    setLectureFormNotice(null);
    const subjectName = lecSubject.trim();
    if (!subjectName) return;
    if (lecEnd <= lecStart) {
      setLectureFormNotice('وقت نهاية المحاضرة يجب أن يكون بعد وقت البداية.');
      return;
    }
    const candidate: LectureItem = {
      id: `lec-${Date.now()}`,
      subjectName,
      day: lecDay,
      startTime: lecStart,
      endTime: lecEnd,
      room: lecRoom.trim() || undefined,
      instructor: lecInstructor.trim() || undefined,
    };
    if (isDuplicateLecture(planLectures, candidate)) {
      setLectureFormNotice('هذه المحاضرة مضافة مسبقاً بنفس المادة واليوم والوقت.');
      return;
    }
    const commitAdd = () => {
      setPlanLectures((prev) => [...prev, candidate]);
      setLecSubject('');
      setLecRoom('');
      setLecInstructor('');
      setLectureFormNotice(null);
    };
    const conflicts = findLectureConflicts(planLectures, candidate);
    if (conflicts.length > 0) {
      setPendingLectureConflict({ candidate, conflicts, onProceed: commitAdd });
      return;
    }
    commitAdd();
  };

  const resetPlanForm = () => {
    setEditingPlanId(null);
    setPlanTitle('');
    setPlanStart(todayISO);
    const d = new Date(now);
    d.setMonth(d.getMonth() + 4);
    setPlanEnd(toISODate(d));
    setPlanOffDays([4, 5]);
    setPlanTheme('default');
    setPlanCustomBg(NONE_BG);
    setPlanBgOpen(false);
    setPlanLectures([]);
    setLecSubject('');
    setLecRoom('');
    setLecInstructor('');
    setLectureFormNotice(null);
  };

  const resetEventForm = () => {
    setEditingEventId(null);
    setEvType('exam');
    setEvTitle('');
    setEvSubject('');
    setEvStartDate(todayISO);
    setEvEndDate('');
    setEvBgStyle('none');
    setEvCustomBg(NONE_BG);
    setEvBgOpen(false);
    setEvScheduledTime('17:00');
    setEvEstimatedMinutes('45');
    setEvPriority('medium');
    setEvExamTime('09:00');
    setEvDifficulty('medium');
    setEvNotes('');
    setEvRecurrence('none');
    setEvSubtasks([]);
  };

  const openEditPlan = (plan: StudyPlan) => {
    setEditingPlanId(plan.id);
    setPlanTitle(plan.title);
    setPlanStart(plan.startDate);
    setPlanEnd(plan.endDate);
    setPlanOffDays([...plan.weeklyOffDays]);
    setPlanTheme(plan.theme || 'default');
    setPlanCustomBg(plan.customBg || NONE_BG);
    setPlanBgOpen(false);
    setPlanLectures([...plan.lectures]);
    setLectureFormNotice(null);
    setArchiveOpen(false);
    setAddMode('plan');
    setAddSheetOpen(true);
  };

  const deletePlanById = (planId: string) => {
    setPlans((prev) => {
      const remaining = prev.filter((p) => p.id !== planId);
      if (activePlanId === planId) {
        setActivePlanId(remaining[0]?.id || '');
      }
      return remaining;
    });
  };

  const openAddLectureForActivePlan = useCallback(() => {
    if (!activePlan) return;
    setEditingLectureId(null);
    setLecSubject('');
    setLecDay(DAY_NAMES_BY_JS_INDEX[selectedDayIdx] || 'السبت');
    setLecStart('08:00');
    setLecEnd('10:00');
    setLecRoom('');
    setLecInstructor('');
    setLectureFormNotice(null);
    setAddMode('lecture');
    setAddSheetOpen(true);
  }, [activePlan, selectedDayIdx]);

  const openAddLecturePrefill = useCallback(
    (prefill: { day: string; startTime: string; endTime: string }) => {
      if (!activePlan) return;
      setEditingLectureId(null);
      setLecSubject('');
      setLecDay(prefill.day);
      setLecStart(prefill.startTime);
      setLecEnd(prefill.endTime);
      setLecRoom('');
      setLecInstructor('');
      setLectureFormNotice(null);
      setAddMode('lecture');
      setAddSheetOpen(true);
    },
    [activePlan]
  );

  const openEditLectureForActivePlan = useCallback((lec: LectureItem) => {
    setEditingLectureId(lec.id);
    setLecSubject(lec.subjectName);
    setLecDay(lec.day);
    setLecStart(lec.startTime);
    setLecEnd(lec.endTime);
    setLecRoom(lec.room || '');
    setLecInstructor(lec.instructor || '');
    setLectureFormNotice(null);
    setAddMode('lecture');
    setAddSheetOpen(true);
  }, []);

  const handleSaveActivePlanLecture = () => {
    if (!activePlan) return;
    setLectureFormNotice(null);
    const subjectName = lecSubject.trim();
    if (!subjectName) {
      setLectureFormNotice('يرجى إدخال اسم المادة.');
      return;
    }
    if (lecEnd <= lecStart) {
      setLectureFormNotice('وقت نهاية المحاضرة يجب أن يكون بعد وقت البداية.');
      return;
    }
    const candidate: LectureItem = {
      id: editingLectureId || `lec-${Date.now()}`,
      subjectName,
      day: lecDay,
      startTime: lecStart,
      endTime: lecEnd,
      room: lecRoom.trim() || undefined,
      instructor: lecInstructor.trim() || undefined,
    };
    if (isDuplicateLecture(activePlan.lectures, candidate, editingLectureId || undefined)) {
      setLectureFormNotice('هذه المحاضرة موجودة مسبقاً بنفس المادة واليوم والوقت.');
      return;
    }
    const commit = () => {
      setPlans((prev) =>
        prev.map((p) => {
          if (p.id !== activePlan.id) return p;
          const nextLectures = editingLectureId
            ? p.lectures.map((l) => (l.id === editingLectureId ? candidate : l))
            : [...p.lectures, candidate];
          return { ...p, lectures: nextLectures };
        })
      );
      setEditingLectureId(null);
      setLecSubject('');
      setLecRoom('');
      setLecInstructor('');
      setLectureFormNotice(null);
      setAddSheetOpen(false);
      setAddMode('menu');
    };
    const conflicts = findLectureConflicts(
      activePlan.lectures,
      candidate,
      editingLectureId || undefined
    );
    if (conflicts.length > 0) {
      setPendingLectureConflict({ candidate, conflicts, onProceed: commit });
      return;
    }
    commit();
  };

  const deleteLectureFromActivePlan = (lectureId: string) => {
    if (!activePlan) return;
    setPlans((prev) =>
      prev.map((p) =>
        p.id === activePlan.id
          ? { ...p, lectures: p.lectures.filter((l) => l.id !== lectureId) }
          : p
      )
    );
  };

  const openEditEvent = useCallback(
    (ev: TimelineEvent) => {
      setEditingEventId(ev.id);
      setEvType(ev.type);
      setEvTitle(ev.title);
      setEvSubject(ev.subjectName || '');
      setEvStartDate(ev.startDate || todayISO);
      setEvEndDate(ev.endDate || '');
      setEvBgStyle(ev.bgStyle || 'none');
      setEvCustomBg(ev.customBg || NONE_BG);
      setEvBgOpen(false);
      setEvScheduledTime(ev.scheduledTime || '17:00');
      setEvEstimatedMinutes(String(ev.estimatedMinutes || 45));
      setEvPriority(ev.priority || 'medium');
      setEvExamTime(ev.examTime || '09:00');
      setEvDifficulty(ev.difficulty || 'medium');
      setEvNotes(ev.notes || '');
      setEvRecurrence(ev.recurrence || 'none');
      setEvSubtasks(Array.isArray(ev.subtasks) ? ev.subtasks.map((s) => ({ ...s })) : []);
      setAddMode('event');
      setAddSheetOpen(true);
    },
    [todayISO]
  );

  const openFullEventFormWithPrefill = useCallback(
    (prefill?: Partial<ParsedQuickTask>) => {
      setEditingEventId(null);
      setEvType(prefill?.type || 'assignment');
      setEvTitle(prefill?.title || '');
      setEvSubject(prefill?.subjectName || '');
      setEvStartDate(prefill?.startDate || todayISO);
      setEvEndDate('');
      setEvBgStyle('none');
      setEvCustomBg(NONE_BG);
      setEvBgOpen(false);
      setEvScheduledTime(prefill?.time || '17:00');
      setEvEstimatedMinutes(String(prefill?.estimatedMinutes || 45));
      setEvPriority(prefill?.priority || 'medium');
      setEvExamTime(prefill?.time || '09:00');
      setEvDifficulty('medium');
      setEvNotes('');
      setEvRecurrence('none');
      setEvSubtasks([]);
      setAddMode('event');
      setAddSheetOpen(true);
    },
    [todayISO]
  );

  const handleQuickAdd = useCallback(
    (parsed: ParsedQuickTask) => {
      const id = `ev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const isExam = parsed.type === 'exam';
      const newEvent: TimelineEvent = {
        id,
        type: parsed.type,
        title: parsed.title.trim(),
        subjectName: parsed.subjectName?.trim() || undefined,
        startDate: parsed.startDate || todayISO,
        completed: false,
        examTime: isExam ? parsed.time || '09:00' : undefined,
        scheduledTime: !isExam && parsed.type !== 'occasion' ? parsed.time || '17:00' : undefined,
        estimatedMinutes: !isExam && parsed.type !== 'occasion' ? parsed.estimatedMinutes || 45 : undefined,
        priority: !isExam && parsed.type !== 'occasion' ? parsed.priority : undefined,
      };
      setEvents((prev) => [...prev, newEvent]);
      props?.onNotify?.(`تمت إضافة «${newEvent.title}»`);
    },
    [todayISO, props]
  );

  const handleSavePlan = () => {
    if (!planTitle.trim() || !planStart || !planEnd || planEnd < planStart) return;
    if (editingPlanId) {
      setPlans((prev) =>
        prev.map((p) =>
          p.id === editingPlanId
            ? {
                ...p,
                title: planTitle.trim(),
                startDate: planStart,
                endDate: planEnd,
                weeklyOffDays: planOffDays,
                theme: planTheme,
                customBg: planCustomBg.kind !== 'none' ? planCustomBg : undefined,
                lectures: planLectures,
              }
            : p
        )
      );
    } else {
      const newPlan: StudyPlan = {
        id: `plan-${Date.now()}`,
        title: planTitle.trim(),
        startDate: planStart,
        endDate: planEnd,
        weeklyOffDays: planOffDays,
        theme: planTheme,
        customBg: planCustomBg.kind !== 'none' ? planCustomBg : undefined,
        lectures: planLectures,
      };
      const wasEmpty = plans.length === 0;
      setPlans((prev) => [newPlan, ...prev]);
      if (wasEmpty || planStart <= todayISO) {
        setActivePlanId(newPlan.id);
      }
    }
    resetPlanForm();
    setAddSheetOpen(false);
    setAddMode('menu');
  };

  const handleSaveEvent = () => {
    if (!evTitle.trim()) return;
    const minsNum = Number(evEstimatedMinutes);
    const safeMinutes =
      Number.isFinite(minsNum) && minsNum >= 5 ? Math.min(480, Math.round(minsNum)) : 45;
    const id = editingEventId || `ev-${Date.now()}`;
    const existing = editingEventId ? events.find((e) => e.id === editingEventId) : undefined;
    const isTaskLike = evType === 'assignment' || evType === 'activity';
    const nextRecurrence: TaskRecurrence = isTaskLike ? evRecurrence : 'none';
    const recurrenceGroupId =
      nextRecurrence !== 'none'
        ? existing?.recurrenceGroupId || id
        : undefined;

    const payload: TimelineEvent = {
      id,
      type: evType,
      title: evTitle.trim(),
      subjectName: evSubject.trim() || undefined,
      startDate: evStartDate,
      endDate: evEndDate || undefined,
      completed: existing?.completed ?? false,
      bgStyle: evBgStyle,
      customBg: evCustomBg.kind !== 'none' ? evCustomBg : undefined,
      examTime: evType === 'exam' ? evExamTime || '09:00' : undefined,
      difficulty: evType === 'exam' ? evDifficulty : undefined,
      notes: evType === 'exam' ? evNotes.trim() || undefined : undefined,
      scheduledTime: isTaskLike ? evScheduledTime || '17:00' : undefined,
      estimatedMinutes: isTaskLike ? safeMinutes : undefined,
      priority: isTaskLike ? evPriority : undefined,
      subtasks: isTaskLike && evSubtasks.length > 0 ? evSubtasks : undefined,
      recurrence: nextRecurrence !== 'none' ? nextRecurrence : undefined,
      recurrenceGroupId,
    };

    setEvents((prev) => {
      const base = editingEventId
        ? prev.map((e) => (e.id === editingEventId ? payload : e))
        : [...prev, payload];
      if (nextRecurrence !== 'none') {
        const extra = computeMissingRecurringInstances(base, todayISO, 14) as TimelineEvent[];
        return extra.length > 0 ? [...base, ...extra] : base;
      }
      return base;
    });

    resetEventForm();
    setAddSheetOpen(false);
    setAddMode('menu');
  };

  const toggleEventCompleted = useCallback((id: string) => {
    setEvents((prev) =>
      prev.map((ev) => (ev.id === id ? { ...ev, completed: !ev.completed } : ev))
    );
  }, []);

  const deleteEvent = useCallback((id: string) => {
    setEvents((prev) => prev.filter((ev) => ev.id !== id));
    setSelectedEventId(null);
  }, []);

  const deleteTaskWithUndo = useCallback(
    (ev: TimelineEvent) => {
      // Keep ConfirmDialog for large/critical items (exams & occasions)
      if (ev.type === 'exam' || ev.type === 'occasion') {
        setPendingManualDelete({
          title: ev.type === 'exam' ? 'تأكيد حذف الاختبار' : 'تأكيد حذف الحدث',
          message: `هل أنت متأكد من حذف «${ev.title}» (${ev.startDate})؟`,
          onConfirm: () => deleteEvent(ev.id),
        });
        return;
      }
      deleteEvent(ev.id);
      setLastDeletedEvent(ev);
      if (undoDeleteTimerRef.current !== null) {
        window.clearTimeout(undoDeleteTimerRef.current);
      }
      undoDeleteTimerRef.current = window.setTimeout(() => {
        setLastDeletedEvent(null);
        undoDeleteTimerRef.current = null;
      }, 6000);
    },
    [deleteEvent]
  );

  const handleSnooze = useCallback(
    (id: string, targetDateIso: string) => {
      setEvents((prev) =>
        prev.map((ev) => (ev.id === id ? { ...ev, startDate: targetDateIso } : ev))
      );
      props?.onNotify?.(`تم تأجيل المهمة إلى ${targetDateIso}`);
    },
    [props]
  );

  const handleUpdateSubtasks = useCallback((id: string, nextSubtasks: TaskSubtaskItem[]) => {
    setEvents((prev) =>
      prev.map((ev) => {
        if (ev.id !== id) return ev;
        const allDone = nextSubtasks.length > 0 && nextSubtasks.every((s) => s.completed);
        return {
          ...ev,
          subtasks: nextSubtasks.length > 0 ? nextSubtasks : undefined,
          completed: allDone ? true : ev.completed,
        };
      })
    );
  }, []);

  const handleBulkComplete = useCallback(
    (ids: string[]) => {
      const idSet = new Set(ids);
      setEvents((prev) =>
        prev.map((ev) => (idSet.has(ev.id) ? { ...ev, completed: true } : ev))
      );
      props?.onNotify?.(`تم إكمال ${ids.length} مهام`);
    },
    [props]
  );

  const handleBulkDelete = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      setPendingManualDelete({
        title: 'تأكيد حذف المهام المحددة',
        message: `هل أنت متأكد من حذف ${ids.length} عنصر محدد؟ لا يمكن التراجع بعد التأكيد.`,
        onConfirm: () => {
          const idSet = new Set(ids);
          setEvents((prev) => prev.filter((ev) => !idSet.has(ev.id)));
          props?.onNotify?.(`تم حذف ${ids.length} عناصر`);
        },
      });
    },
    [props]
  );

  const handleBulkChangeSubject = useCallback(
    (ids: string[], subjectName: string) => {
      const idSet = new Set(ids);
      setEvents((prev) =>
        prev.map((ev) => (idSet.has(ev.id) ? { ...ev, subjectName } : ev))
      );
      props?.onNotify?.(`تم تغيير المادة لـ ${ids.length} مهام`);
    },
    [props]
  );

  const updateActivePlanBg = (nextBg: CardBackground) => {
    if (!activePlan) return;
    setPlans((prev) =>
      prev.map((p) =>
        p.id === activePlan.id
          ? {
              ...p,
              theme: nextBg.kind === 'none' ? 'default' : p.theme,
              customBg: nextBg.kind === 'none' ? undefined : nextBg,
            }
          : p
      )
    );
  };

  const activePlanBgValue: CardBackground = activePlan
    ? activePlan.customBg ?? resolvePlanBackground(activePlan) ?? NONE_BG
    : NONE_BG;

  return (
    <ErrorBoundary language="ar" resetKey={activePlanId}>
      <div dir="rtl" className="flex flex-col gap-2.5 px-3 pt-2 pb-24 select-none">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {viewMode === 'day' && (
              <button
                type="button"
                onClick={() => setSearchOpen((v) => !v)}
                className="w-11 h-11 sm:w-9 sm:h-9 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-700 dark:text-slate-200 active:scale-95 transition cursor-pointer"
                aria-label="بحث في الخطة"
              >
                <Search className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              onClick={() => setArchiveOpen(true)}
              className="min-h-11 sm:min-h-9 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 active:scale-95 transition cursor-pointer"
              aria-label="فتح أرشيف الخطط"
            >
              <Archive className="w-4 h-4 text-blue-600" />
              <span className="truncate max-w-[140px]">
                {activePlan ? activePlan.title : 'بدون خطة'}
              </span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setAddMode('menu');
              setAddSheetOpen(true);
            }}
            className="w-11 h-11 sm:w-9 sm:h-9 rounded-full bg-blue-600 hover:bg-blue-700 text-white flex items-center justify-center shadow-sm active:scale-95 transition cursor-pointer"
            aria-label="إضافة خطة أو مهمة أو محاضرة"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>

        {/* 4-mode keyboard-navigable View switcher */}
        <div
          role="tablist"
          aria-label="طريقة عرض المهام والخطة"
          onKeyDown={(e) => {
            const order: PlannerViewMode[] = ['board', 'week_grid', 'agenda', 'day'];
            const idx = order.indexOf(viewMode);
            if (e.key === 'ArrowLeft') {
              e.preventDefault();
              setViewMode(order[(idx + 1) % order.length]);
            } else if (e.key === 'ArrowRight') {
              e.preventDefault();
              setViewMode(order[(idx - 1 + order.length) % order.length]);
            }
          }}
          className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/60"
        >
          {(
            [
              { id: 'board', label: 'المهام', icon: ListChecks },
              { id: 'week_grid', label: 'الأسبوعي', icon: CalendarRange },
              { id: 'agenda', label: 'القائمة', icon: ListOrdered },
              { id: 'day', label: 'اليوم', icon: Calendar },
            ] as Array<{ id: PlannerViewMode; label: string; icon: React.ComponentType<{ className?: string }> }>
          ).map(({ id, label, icon: Icon }) => {
            const active = viewMode === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                tabIndex={active ? 0 : -1}
                aria-selected={active}
                onClick={() => setViewMode(id)}
                className={`min-h-11 sm:min-h-10 rounded-lg text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                  active
                    ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </div>

        {viewMode === 'day' && searchOpen && (
          <div className="relative">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="مادة، قاعة، دكتور..."
              aria-label="البحث في الخطة والمحاضرات"
              className="w-full min-h-11 px-3 text-xs rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              autoFocus
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="مسح البحث"
                onClick={() => setSearchQuery('')}
                className="absolute left-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        )}

        <div className="grid grid-cols-4 gap-1.5">
          <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-100 dark:border-emerald-900/50 p-2 flex flex-col items-center justify-center gap-0.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" aria-hidden="true" />
            <span className="text-sm font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
              {stats.completedAssignments}
            </span>
            <span className="text-[10px] text-emerald-700/80 dark:text-emerald-300/80">مسلّمة</span>
          </div>

          <div className="rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-100 dark:border-amber-900/50 p-2 flex flex-col items-center justify-center gap-0.5">
            <Clock className="w-4 h-4 text-amber-600" aria-hidden="true" />
            <span className="text-sm font-bold text-amber-700 dark:text-amber-400 tabular-nums">
              {stats.pendingAssignments}
            </span>
            <span className="text-[10px] text-amber-700/80 dark:text-amber-300/80">معلّقة</span>
          </div>

          <div className="rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-100 dark:border-rose-900/50 p-2 flex flex-col items-center justify-center gap-0.5">
            <FileText className="w-4 h-4 text-rose-600" aria-hidden="true" />
            <span className="text-sm font-bold text-rose-700 dark:text-rose-400 tabular-nums">
              {stats.upcomingExams}
            </span>
            <span className="text-[10px] text-rose-700/80 dark:text-rose-300/80">اختبارات</span>
          </div>

          <div className="rounded-xl bg-teal-50 dark:bg-teal-950/30 border border-teal-100 dark:border-teal-900/50 p-2 flex flex-col items-center justify-center gap-0.5">
            <Palmtree className="w-4 h-4 text-teal-600" aria-hidden="true" />
            <span
              data-testid="tasks-off-count"
              className="text-sm font-bold text-teal-700 dark:text-teal-400 tabular-nums"
            >
              {stats.offCount}
            </span>
            <span className="text-[10px] text-teal-700/80 dark:text-teal-300/80">إجازات</span>
          </div>
        </div>

        {planProgress.total > 0 && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                نسبة إنجاز الخطة النشطة
              </span>
              <span className="font-bold text-sky-700 dark:text-sky-400 tabular-nums">
                {planProgress.percent}% ({planProgress.completed}/{planProgress.total})
              </span>
            </div>
            <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-sky-600 transition-all duration-300"
                style={{ width: `${planProgress.percent}%` }}
              />
            </div>
          </div>
        )}

        {viewMode === 'board' ? (
          <ErrorBoundary language="ar" resetKey="tasks-board">
            <TasksBoard
              events={events}
              todayISO={todayISO}
              knownSubjects={knownSubjects}
              onQuickAdd={handleQuickAdd}
              onOpenFullForm={openFullEventFormWithPrefill}
              onToggleComplete={toggleEventCompleted}
              onSnooze={handleSnooze}
              onEdit={openEditEvent}
              onDelete={deleteTaskWithUndo}
              onUpdateSubtasks={handleUpdateSubtasks}
              onBulkComplete={handleBulkComplete}
              onBulkDelete={handleBulkDelete}
              onBulkChangeSubject={handleBulkChangeSubject}
              onStartFocus={props?.onStartFocus}
            />
          </ErrorBoundary>
        ) : viewMode === 'week_grid' ? (
          <ErrorBoundary language="ar" resetKey={`week-grid-${activePlanId}`}>
            <WeeklyScheduleGrid
              activePlan={activePlan}
              events={events}
              todayISO={todayISO}
              onEditLecture={openEditLectureForActivePlan}
              onDeleteLectureRequest={(lec) =>
                setPendingManualDelete({
                  title: 'تأكيد حذف المحاضرة',
                  message: `هل أنت متأكد من حذف محاضرة «${lec.subjectName}» (${lec.day} ${lec.startTime}–${lec.endTime})؟`,
                  onConfirm: () => deleteLectureFromActivePlan(lec.id),
                })
              }
              onAddLecturePrefill={openAddLecturePrefill}
              onAddTaskForSubject={(subjectName) =>
                openFullEventFormWithPrefill({ subjectName, type: 'assignment' })
              }
              onStartFocus={props?.onStartFocus}
              onOpenCreatePlan={() => {
                resetPlanForm();
                setAddMode('plan');
                setAddSheetOpen(true);
              }}
              onNotify={props?.onNotify}
            />
          </ErrorBoundary>
        ) : viewMode === 'agenda' ? (
          <ErrorBoundary language="ar" resetKey={`agenda-${activePlanId}`}>
            <AgendaView
              activePlan={activePlan}
              events={events}
              todayISO={todayISO}
              nowMinutes={nowMinutes}
              onToggleEventCompleted={toggleEventCompleted}
              onEditEvent={openEditEvent}
              onEditLecture={openEditLectureForActivePlan}
              onStartFocus={props?.onStartFocus}
            />
          </ErrorBoundary>
        ) : (
          <ErrorBoundary language="ar" resetKey={`schedule-${activePlanId}`}>
            <div className="space-y-2.5">
              <TimelineStrip
                now={now}
                scale={scale}
                onScaleChange={setScale}
                panOffsetMs={panOffsetMs}
                onPanOffsetChange={setPanOffsetMs}
                plans={plans}
                activePlan={activePlan}
                activePlanBgValue={activePlanBgValue}
                events={events}
                selectedEventId={selectedEventId}
                onSelectEventId={setSelectedEventId}
                onToggleEventCompleted={toggleEventCompleted}
                onEditEvent={openEditEvent}
                onDeleteEventRequest={(ev) =>
                  setPendingManualDelete({
                    title:
                      ev.type === 'exam'
                        ? 'تأكيد حذف الاختبار'
                        : ev.type === 'assignment'
                          ? 'تأكيد حذف التكليف'
                          : 'تأكيد حذف الحدث',
                    message: `هل أنت متأكد من حذف «${ev.title}» (${ev.startDate})؟`,
                    onConfirm: () => deleteEvent(ev.id),
                  })
                }
                onOpenExamPlan={(ev) => setExamPlanSource(ev)}
                onUpdateActivePlanBg={updateActivePlanBg}
                onOpenCardBgSheet={() => setCardBgSheetOpen(true)}
                onOpenCreatePlan={() => {
                  setAddMode('plan');
                  setAddSheetOpen(true);
                }}
                onOpenAiAssistant={props?.onOpenAiAssistant}
                onOpenAiImport={props?.onOpenAiImport}
              />

              <DayView
                now={now}
                activePlan={activePlan}
                selectedDayIdx={selectedDayIdx}
                onSelectDayIdx={setSelectedDayIdx}
                searchQuery={searchQuery}
                onOpenAddLecture={openAddLectureForActivePlan}
                onEditLecture={openEditLectureForActivePlan}
                onDeleteLectureRequest={(lec) =>
                  setPendingManualDelete({
                    title: 'تأكيد حذف المحاضرة',
                    message: `هل أنت متأكد من حذف محاضرة «${lec.subjectName}» (${lec.day} ${lec.startTime}–${lec.endTime})؟`,
                    onConfirm: () => deleteLectureFromActivePlan(lec.id),
                  })
                }
                onOpenCreatePlan={() => {
                  resetPlanForm();
                  setAddMode('plan');
                  setAddSheetOpen(true);
                }}
                onOpenAiAssistant={props?.onOpenAiAssistant}
                onOpenAiImport={props?.onOpenAiImport}
              />
            </div>
          </ErrorBoundary>
        )}

        {cardBgSheetOpen && activePlan && typeof document !== 'undefined' && createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="خلفية الخطة"
            className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-end justify-center"
            onClick={() => setCardBgSheetOpen(false)}
          >
            <div
              className="w-full max-w-md rounded-t-3xl bg-white dark:bg-slate-900 p-4 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] space-y-3 max-h-[85vh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold flex items-center gap-1.5">
                  <Palette className="w-4 h-4 text-blue-600" />
                  <span>خلفية الخطة ({activePlan.title})</span>
                </span>
                <button
                  type="button"
                  aria-label="إغلاق"
                  onClick={() => setCardBgSheetOpen(false)}
                  className="w-10 h-10 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <BackgroundPickerPanel value={activePlanBgValue} onChange={updateActivePlanBg} />

              <button
                type="button"
                onClick={() => setCardBgSheetOpen(false)}
                className="w-full min-h-11 rounded-xl bg-blue-600 text-white text-xs font-bold cursor-pointer"
              >
                تم
              </button>
            </div>
          </div>,
          document.body
        )}

        <ArchiveSheet
          open={archiveOpen}
          onClose={() => setArchiveOpen(false)}
          plans={plans}
          activePlan={activePlan}
          todayISO={todayISO}
          onSelectPlan={(planId) => {
            setActivePlanId(planId);
            setPanOffsetMs(0);
          }}
          onEditPlan={openEditPlan}
          onDeletePlanRequest={(p) =>
            setPendingManualDelete({
              title: 'تأكيد حذف الخطة',
              message: `هل أنت متأكد من حذف خطة «${p.title}» وجميع محاضراتها (${p.lectures.length})؟`,
              onConfirm: () => deletePlanById(p.id),
            })
          }
          onOpenCreatePlan={() => {
            setAddMode('plan');
            setAddSheetOpen(true);
          }}
        />

        <PlannerFormsSheet
          open={addSheetOpen}
          onClose={() => setAddSheetOpen(false)}
          addMode={addMode}
          onChangeMode={setAddMode}
          editingPlanId={editingPlanId}
          planTitle={planTitle}
          setPlanTitle={setPlanTitle}
          planStart={planStart}
          setPlanStart={setPlanStart}
          planEnd={planEnd}
          setPlanEnd={setPlanEnd}
          planOffDays={planOffDays}
          setPlanOffDays={setPlanOffDays}
          planTheme={planTheme}
          setPlanTheme={setPlanTheme}
          planBgOpen={planBgOpen}
          setPlanBgOpen={setPlanBgOpen}
          planCustomBg={planCustomBg}
          setPlanCustomBg={setPlanCustomBg}
          planLectures={planLectures}
          setPlanLectures={setPlanLectures}
          onAddLectureToDraft={handleAddLectureToDraft}
          onSavePlan={handleSavePlan}
          onResetPlanForm={resetPlanForm}
          editingLectureId={editingLectureId}
          lecSubject={lecSubject}
          setLecSubject={setLecSubject}
          lecDay={lecDay}
          setLecDay={setLecDay}
          lecStart={lecStart}
          setLecStart={setLecStart}
          lecEnd={lecEnd}
          setLecEnd={setLecEnd}
          lecRoom={lecRoom}
          setLecRoom={setLecRoom}
          lecInstructor={lecInstructor}
          setLecInstructor={setLecInstructor}
          lectureFormNotice={lectureFormNotice}
          onSaveActivePlanLecture={handleSaveActivePlanLecture}
          editingEventId={editingEventId}
          evType={evType}
          setEvType={setEvType}
          evTitle={evTitle}
          setEvTitle={setEvTitle}
          evSubject={evSubject}
          setEvSubject={setEvSubject}
          evStartDate={evStartDate}
          setEvStartDate={setEvStartDate}
          evEndDate={evEndDate}
          setEvEndDate={setEvEndDate}
          evBgStyle={evBgStyle}
          setEvBgStyle={setEvBgStyle}
          evBgOpen={evBgOpen}
          setEvBgOpen={setEvBgOpen}
          evCustomBg={evCustomBg}
          setEvCustomBg={setEvCustomBg}
          evScheduledTime={evScheduledTime}
          setEvScheduledTime={setEvScheduledTime}
          evEstimatedMinutes={evEstimatedMinutes}
          setEvEstimatedMinutes={setEvEstimatedMinutes}
          evPriority={evPriority}
          setEvPriority={setEvPriority}
          evExamTime={evExamTime}
          setEvExamTime={setEvExamTime}
          evDifficulty={evDifficulty}
          setEvDifficulty={setEvDifficulty}
          evNotes={evNotes}
          setEvNotes={setEvNotes}
          evRecurrence={evRecurrence}
          setEvRecurrence={setEvRecurrence}
          evSubtasks={evSubtasks}
          setEvSubtasks={setEvSubtasks}
          knownSubjects={knownSubjects}
          onSaveEvent={handleSaveEvent}
          onResetEventForm={resetEventForm}
          onOpenAiImport={props?.onOpenAiImport}
        />

        {pendingLectureConflict && typeof document !== 'undefined' && createPortal(
          <div
            role="alertdialog"
            aria-modal="true"
            className="fixed inset-0 z-[70] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          >
            <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700/70 shadow-2xl p-5 space-y-4">
              <div className="space-y-1">
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  تعارض في أوقات المحاضرات
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  المحاضرة «{pendingLectureConflict.candidate.subjectName}» ({pendingLectureConflict.candidate.day}{' '}
                  {pendingLectureConflict.candidate.startTime}–{pendingLectureConflict.candidate.endTime})
                  تتداخل مع:
                </p>
              </div>
              <ul className="rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 p-3 space-y-1 text-xs text-amber-950 dark:text-amber-100">
                {pendingLectureConflict.conflicts.map((c) => (
                  <li key={c.id} className="font-semibold">
                    • {c.subjectName} — {c.day} ({c.startTime}–{c.endTime})
                  </li>
                ))}
              </ul>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPendingLectureConflict(null)}
                  className="min-h-11 px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const fn = pendingLectureConflict.onProceed;
                    setPendingLectureConflict(null);
                    fn();
                  }}
                  className="min-h-11 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold cursor-pointer"
                >
                  حفظ رغم التعارض
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

        {lastDeletedEvent && (
          <div
            role="status"
            aria-live="polite"
            className="fixed bottom-[calc(6rem+env(safe-area-inset-bottom,0px))] lg:bottom-6 inset-x-4 sm:inset-x-auto sm:start-4 z-40 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 px-3.5 py-2.5 shadow-lg flex items-center justify-between gap-3 text-xs"
          >
            <span className="truncate">تم حذف «{lastDeletedEvent.title}»</span>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  const restored = lastDeletedEvent;
                  setEvents((prev) =>
                    prev.some((e) => e.id === restored.id) ? prev : [...prev, restored]
                  );
                  setLastDeletedEvent(null);
                  if (undoDeleteTimerRef.current !== null) {
                    window.clearTimeout(undoDeleteTimerRef.current);
                    undoDeleteTimerRef.current = null;
                  }
                }}
                className="min-h-9 px-2.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white font-semibold cursor-pointer inline-flex items-center gap-1"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>تراجع</span>
              </button>
              <button
                type="button"
                aria-label="إغلاق إشعار الحذف"
                onClick={() => {
                  setLastDeletedEvent(null);
                  if (undoDeleteTimerRef.current !== null) {
                    window.clearTimeout(undoDeleteTimerRef.current);
                    undoDeleteTimerRef.current = null;
                  }
                }}
                className="p-1.5 opacity-75 hover:opacity-100 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        {lastCreatedRevisionIds && lastCreatedRevisionIds.length > 0 && !lastDeletedEvent && (
          <div className="fixed bottom-[calc(6rem+env(safe-area-inset-bottom,0px))] lg:bottom-6 inset-x-4 sm:inset-x-auto sm:start-4 z-40 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 px-3.5 py-2.5 shadow-lg flex items-center justify-between gap-3 text-xs">
            <span>تمت إضافة {lastCreatedRevisionIds.length} مهام مراجعة للاختبار.</span>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  const drop = new Set(lastCreatedRevisionIds);
                  setEvents((prev) => prev.filter((ev) => !drop.has(ev.id)));
                  setLastCreatedRevisionIds(null);
                }}
                className="min-h-9 px-2.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white font-semibold cursor-pointer inline-flex items-center gap-1"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>تراجع</span>
              </button>
              <button
                type="button"
                aria-label="إغلاق إشعار التراجع"
                onClick={() => setLastCreatedRevisionIds(null)}
                className="p-1.5 opacity-75 hover:opacity-100 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        <ExamRevisionModal
          examPlanSource={examPlanSource}
          onClose={() => setExamPlanSource(null)}
          dailyMin={examPlanDailyMin}
          setDailyMin={setExamPlanDailyMin}
          todayISO={todayISO}
          activePlan={activePlan}
          events={events}
          subjects={(props?.subjects ?? []) as Array<{ id: string; name: string }>}
          documents={
            (props?.documents ?? []) as Array<{
              id: string;
              name: string;
              pageCount: number;
              subjectId?: string | null;
            }>
          }
          onApprove={(created) => {
            setEvents((prev) => [...prev, ...created]);
            setLastCreatedRevisionIds(created.map((e) => e.id));
            setExamPlanSource(null);
          }}
        />

        <ConfirmDialog
          open={Boolean(pendingManualDelete)}
          title={pendingManualDelete?.title || 'تأكيد الحذف'}
          message={pendingManualDelete?.message || ''}
          confirmLabel="تأكيد الحذف"
          cancelLabel="إلغاء"
          onCancel={() => setPendingManualDelete(null)}
          onConfirm={() => {
            const fn = pendingManualDelete?.onConfirm;
            setPendingManualDelete(null);
            if (fn) fn();
          }}
        />
      </div>
    </ErrorBoundary>
  );
};

export default TasksTab;
