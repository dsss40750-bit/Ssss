import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  BookOpen,
  CalendarOff,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Clock,
  FileText,
  GraduationCap,
  ImagePlus,
  Loader2,
  MapPin,
  MoonStar,
  Pause,
  Pencil,
  Play,
  Plus,
  Search,
  Sparkles,
  Square,
  Timer,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { normalizeArabic } from '../contract/arabic.ts';
import type { TranslationDict } from '../contract/i18n.ts';
import type {
  DocumentMeta,
  EventBgPattern,
  ExamDifficulty,
  ExamItem,
  LectureItem,
  PlanThemeStyle,
  SemesterItem,
  StudyPlanItem,
  StudySession,
  Subject,
  TaskItem,
  TaskPriority,
} from '../contract/types.ts';
import { unifiedAiService } from '../core/unifiedAiService.ts';
import { triggerHaptic } from '../core/haptics.ts';
import { useOnlineStatus } from '../core/useOnlineStatus.ts';
import { BottomSheet } from '../ui/BottomSheet.tsx';
import { OfflineAiBadge } from '../ui/OfflineAiBadge.tsx';
import {
  addDaysIso,
  formatGregorianInfo,
  formatHijriInfo,
  getDayOfWeekFromIso,
  getDaysDiff,
  getLocalTodayIso,
  isHolidayDate,
  StudyTimelineCard,
  type TimelineHorizonMode,
} from '../ui/StudyTimelineCard.tsx';

export interface PlannerEditIntent {
  kind: 'task' | 'exam';
  id: string;
}

type AddSheetStep = 'choice' | 'plan' | 'item' | 'lecture_edit';
type PlanInputMode = 'manual' | 'ai';
type ItemTypeOption = 'exam' | 'assignment' | 'occasion' | 'event';

interface DraftPlanLecture {
  tempId: string;
  subjectName: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  room: string;
  instructor: string;
}

interface TasksScreenProps {
  t: TranslationDict;
  language: 'ar' | 'en';
  hapticsEnabled?: boolean;
  tasks: TaskItem[];
  subjects: Subject[];
  exams: ExamItem[];
  documents: DocumentMeta[];
  studyPlans: StudyPlanItem[];
  allStudyPlans: StudyPlanItem[];
  lectures: LectureItem[];
  activeSemester: SemesterItem | null;
  defaultFocusMin: number;
  aiEnabled: boolean;
  initialEditIntent?: PlannerEditIntent | null;
  onConsumeEditIntent?: () => void;
  onSaveTask: (
    partial: Omit<TaskItem, 'id' | 'createdAt' | 'updatedAt' | 'deviceId' | 'rev'> & { id?: string }
  ) => Promise<void>;
  onDeleteTask: (id: string) => Promise<void>;
  onSaveExam: (
    partial: Omit<ExamItem, 'id' | 'createdAt' | 'updatedAt' | 'deviceId' | 'rev'> & { id?: string }
  ) => Promise<void>;
  onDeleteExam: (id: string) => Promise<void>;
  onSaveStudyPlan: (
    partial: Omit<StudyPlanItem, 'id' | 'createdAt' | 'updatedAt' | 'deviceId' | 'rev'> & { id?: string }
  ) => Promise<StudyPlanItem>;
  onDeleteStudyPlan: (id: string) => Promise<void>;
  onSaveLecture: (
    partial: Omit<LectureItem, 'id' | 'createdAt' | 'updatedAt' | 'deviceId' | 'rev'> & { id?: string }
  ) => Promise<void>;
  onDeleteLecture: (id: string) => Promise<void>;
  onOpenDocument: (docId: string, page?: number) => void;
  onSaveSession: (
    partial: Omit<StudySession, 'id' | 'createdAt' | 'updatedAt' | 'deviceId' | 'rev'>
  ) => Promise<void>;
}

const WEEKDAYS_LIST = [
  { id: 6, ar: 'السبت', shortAr: 'س', en: 'Sat' },
  { id: 0, ar: 'الأحد', shortAr: 'ح', en: 'Sun' },
  { id: 1, ar: 'الاثنين', shortAr: 'ن', en: 'Mon' },
  { id: 2, ar: 'الثلاثاء', shortAr: 'ث', en: 'Tue' },
  { id: 3, ar: 'الأربعاء', shortAr: 'ر', en: 'Wed' },
  { id: 4, ar: 'الخميس', shortAr: 'خ', en: 'Thu' },
  { id: 5, ar: 'الجمعة', shortAr: 'ج', en: 'Fri' },
];

const PLAN_THEMES: Array<{ id: PlanThemeStyle; labelAr: string; labelEn: string; swatch: string }> = [
  { id: 'default', labelAr: 'افتراضي', labelEn: 'Default', swatch: 'bg-white border-slate-300' },
  { id: 'sky', labelAr: 'هادئ سماوي', labelEn: 'Calm Sky', swatch: 'bg-sky-100 border-sky-300' },
  { id: 'emerald', labelAr: 'أخضر مريح', labelEn: 'Sage', swatch: 'bg-emerald-100 border-emerald-300' },
  { id: 'amber', labelAr: 'دافئ', labelEn: 'Warm', swatch: 'bg-amber-100 border-amber-300' },
  { id: 'violet', labelAr: 'تركيز عميق', labelEn: 'Focus', swatch: 'bg-violet-100 border-violet-300' },
  { id: 'lanterns', labelAr: 'فوانيس', labelEn: 'Lanterns', swatch: 'bg-amber-200 border-amber-400' },
];

const EVENT_PATTERNS: Array<{
  id: EventBgPattern;
  labelAr: string;
  labelEn: string;
  previewClass: string;
}> = [
  { id: 'none', labelAr: 'بدون', labelEn: 'None', previewClass: 'bg-white dark:bg-slate-900 border-slate-300' },
  { id: 'lanterns', labelAr: 'فوانيس وهلال', labelEn: 'Lanterns', previewClass: 'bg-amber-100 border-amber-300' },
  { id: 'calm_exam', labelAr: 'هادئة للاختبارات', labelEn: 'Calm Exam', previewClass: 'bg-sky-100 border-sky-300' },
  { id: 'nature_holiday', labelAr: 'إجازة هادئة', labelEn: 'Holiday', previewClass: 'bg-emerald-100 border-emerald-300' },
  { id: 'celebration', labelAr: 'احتفالية', labelEn: 'Event', previewClass: 'bg-violet-100 border-violet-300' },
];

function formatTimerClock(sec: number): string {
  const safe = Math.max(0, sec);
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

async function compressScheduleImage(file: File): Promise<{ base64: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('read_failed'));
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const img = new Image();
      img.onerror = () => {
        resolve({
          base64: dataUrl.replace(/^data:[^;]+;base64,/, ''),
          mimeType: file.type || 'image/jpeg',
        });
      };
      img.onload = () => {
        const maxDim = 1600;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve({
            base64: dataUrl.replace(/^data:[^;]+;base64,/, ''),
            mimeType: file.type || 'image/jpeg',
          });
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const outUrl = canvas.toDataURL('image/jpeg', 0.85);
        resolve({
          base64: outUrl.replace(/^data:[^;]+;base64,/, ''),
          mimeType: 'image/jpeg',
        });
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

export const TasksScreen: React.FC<TasksScreenProps> = ({
  language,
  hapticsEnabled = true,
  tasks,
  subjects,
  exams,
  documents,
  studyPlans,
  allStudyPlans,
  lectures,
  activeSemester,
  defaultFocusMin,
  aiEnabled,
  initialEditIntent,
  onConsumeEditIntent,
  onSaveTask,
  onDeleteTask,
  onSaveExam,
  onDeleteExam,
  onSaveStudyPlan,
  onDeleteStudyPlan,
  onSaveLecture,
  onDeleteLecture,
  onOpenDocument,
  onSaveSession,
}) => {
  const isAr = language === 'ar';
  const today = getLocalTodayIso();
  const isOnline = useOnlineStatus();

  // Header & navigation states
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [showArchiveSheet, setShowArchiveSheet] = useState(false);
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);

  // Timeline state
  const [viewMode, setViewMode] = useState<TimelineHorizonMode>('week');
  const [selectedDay, setSelectedDay] = useState(today);

  // Daily Lectures Wheel state (weekday selector)
  const [wheelDow, setWheelDow] = useState<number>(() => getDayOfWeekFromIso(today));
  const wheelDragStartRef = useRef<{ x: number; y: number } | null>(null);

  // Unified (+) Sheet state
  const [showAddSheet, setShowAddSheet] = useState(false);
  const [addStep, setAddStep] = useState<AddSheetStep>('choice');

  // Plan Form State (Option 1)
  const [planInputMode, setPlanInputMode] = useState<PlanInputMode>('manual');
  const [planName, setPlanName] = useState('');
  const [planStartDate, setPlanStartDate] = useState(today);
  const [planEndDate, setPlanEndDate] = useState(addDaysIso(today, 90));
  const [planWeeklyOffDays, setPlanWeeklyOffDays] = useState<number[]>([4, 5]);
  const [planThemeStyle, setPlanThemeStyle] = useState<PlanThemeStyle>('default');
  const [draftLectures, setDraftLectures] = useState<DraftPlanLecture[]>([]);
  const [draftSubName, setDraftSubName] = useState('');
  const [draftDow, setDraftDow] = useState<number>(0);
  const [draftStartTime, setDraftStartTime] = useState('08:00');
  const [draftEndTime, setDraftEndTime] = useState('09:30');
  const [draftRoom, setDraftRoom] = useState('');
  const [draftInstructor, setDraftInstructor] = useState('');
  const [planBusy, setPlanBusy] = useState(false);

  // AI Plan Import inside Option 1
  const [aiPlanText, setAiPlanText] = useState('');
  const [aiDailyHours, setAiDailyHours] = useState(3);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [offlineAiAttempted, setOfflineAiAttempted] = useState(false);
  const [aiPendingExams, setAiPendingExams] = useState<
    Array<{ subjectName: string; examDate: string; examTime: string; difficulty: ExamDifficulty; notes?: string }>
  >([]);
  const [aiPendingSessions, setAiPendingSessions] = useState<
    Array<{ title: string; subjectName: string; dueDate: string; scheduledTime: string; durationMinutes: number; priority: TaskPriority }>
  >([]);

  // Item Form State (Option 2: Exam / Assignment / Occasion / Event)
  const [editingExamId, setEditingExamId] = useState<string | null>(null);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [itemType, setItemType] = useState<ItemTypeOption>('exam');
  const [itemTitle, setItemTitle] = useState('');
  const [itemSubjectId, setItemSubjectId] = useState('');
  const [itemStartDate, setItemStartDate] = useState(today);
  const [itemEndDate, setItemEndDate] = useState('');
  const [itemTime, setItemTime] = useState('09:00');
  const [itemBgPattern, setItemBgPattern] = useState<EventBgPattern>('calm_exam');
  const [itemIsHoliday, setItemIsHoliday] = useState(false);
  const [itemNotes, setItemNotes] = useState('');

  // Single Lecture Edit Form
  const [editingLectureId, setEditingLectureId] = useState<string | null>(null);
  const [lecSubjectName, setLecSubjectName] = useState('');
  const [lecDayOfWeek, setLecDayOfWeek] = useState(0);
  const [lecStartTime, setLecStartTime] = useState('08:00');
  const [lecEndTime, setLecEndTime] = useState('09:30');
  const [lecRoom, setLecRoom] = useState('');
  const [lecInstructor, setLecInstructor] = useState('');

  // Focus Pomodoro Bar
  const [pomoTask, setPomoTask] = useState<TaskItem | null>(null);
  const [pomoSecondsLeft, setPomoSecondsLeft] = useState(defaultFocusMin * 60);
  const [pomoTotalSeconds, setPomoTotalSeconds] = useState(defaultFocusMin * 60);
  const [pomoRunning, setPomoRunning] = useState(false);
  const [pomoStartedAt, setPomoStartedAt] = useState<string | null>(null);

  // Optimistic task toggles
  const [optimisticTaskPatches, setOptimisticTaskPatches] = useState<
    Record<string, Partial<TaskItem>>
  >({});
  const taskSaveTimersRef = useRef<Map<string, number>>(new Map());
  const taskSavePayloadsRef = useRef<Map<string, TaskItem>>(new Map());

  const effectiveTasks = useMemo(
    () =>
      tasks.map((tk) =>
        optimisticTaskPatches[tk.id] ? { ...tk, ...optimisticTaskPatches[tk.id] } : tk
      ),
    [tasks, optimisticTaskPatches]
  );

  useEffect(() => {
    if (isOnline) setOfflineAiAttempted(false);
  }, [isOnline]);

  useEffect(() => {
    if (searchOpen) {
      window.setTimeout(() => searchInputRef.current?.focus(), 40);
    } else {
      setQuery('');
    }
  }, [searchOpen]);

  useEffect(() => {
    return () => {
      for (const timer of taskSaveTimersRef.current.values()) {
        window.clearTimeout(timer);
      }
      taskSaveTimersRef.current.clear();
      for (const payload of taskSavePayloadsRef.current.values()) {
        void onSaveTask(payload);
      }
      taskSavePayloadsRef.current.clear();
    };
  }, []);

  useEffect(() => {
    if (!pomoRunning || !pomoTask) return;
    const id = window.setInterval(() => {
      setPomoSecondsLeft((prev) => {
        if (prev <= 1) {
          setPomoRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [pomoRunning, pomoTask]);

  // Auto-activate pending future plans when today reaches plan.startDate
  const autoActivatedRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const duePending = studyPlans.find(
      (p) =>
        !p.isArchived &&
        p.status === 'pending' &&
        p.startDate <= today &&
        p.endDate >= today &&
        !autoActivatedRef.current.has(p.id)
    );
    if (!duePending) return;
    autoActivatedRef.current.add(duePending.id);
    void (async () => {
      const currentActive = studyPlans.find(
        (p) => !p.isArchived && p.id !== duePending.id && p.status !== 'pending'
      );
      if (currentActive) {
        await onSaveStudyPlan({ ...currentActive, isArchived: true, status: 'archived' });
      }
      await onSaveStudyPlan({ ...duePending, isArchived: false, status: 'active' });
    })();
  }, [studyPlans, today, onSaveStudyPlan]);

  // Determine the currently active / selected plan
  const currentActivePlan = useMemo(() => {
    const startedActive = studyPlans.find(
      (p) => !p.isArchived && p.status !== 'pending' && p.startDate <= today
    );
    if (startedActive) return startedActive;
    const anyActive = studyPlans.find((p) => !p.isArchived && p.startDate <= today);
    if (anyActive) return anyActive;
    return studyPlans.find((p) => !p.isArchived) ?? studyPlans[0] ?? null;
  }, [studyPlans, today]);

  const viewingPlan = useMemo(() => {
    if (selectedPlanId) {
      const hit = allStudyPlans.find((p) => p.id === selectedPlanId);
      if (hit) return hit;
    }
    return currentActivePlan;
  }, [selectedPlanId, allStudyPlans, currentActivePlan]);

  // Keep weekday wheel synced when user taps a date on the timeline
  useEffect(() => {
    setWheelDow(getDayOfWeekFromIso(selectedDay));
  }, [selectedDay]);

  // Consume external edit intents (e.g. from HomeScreen)
  useEffect(() => {
    if (!initialEditIntent) return;
    if (initialEditIntent.kind === 'task') {
      const targetTask = tasks.find((tk) => tk.id === initialEditIntent.id);
      if (targetTask) {
        openEditTask(targetTask);
        setSelectedDay(targetTask.dueDate);
      }
    } else if (initialEditIntent.kind === 'exam') {
      const targetExam = exams.find((ex) => ex.id === initialEditIntent.id);
      if (targetExam) {
        openEditExam(targetExam);
        setSelectedDay(targetExam.examDate);
      }
    }
    onConsumeEditIntent?.();
  }, [initialEditIntent, tasks, exams, onConsumeEditIntent]);

  function scheduleDebouncedTaskSave(nextTask: TaskItem) {
    setOptimisticTaskPatches((prev) => ({
      ...prev,
      [nextTask.id]: {
        completed: nextTask.completed,
        completedAt: nextTask.completedAt,
        dueDate: nextTask.dueDate,
        rescheduleCount: nextTask.rescheduleCount,
      },
    }));
    taskSavePayloadsRef.current.set(nextTask.id, nextTask);
    const prevTimer = taskSaveTimersRef.current.get(nextTask.id);
    if (prevTimer !== undefined) window.clearTimeout(prevTimer);

    const timer = window.setTimeout(() => {
      taskSaveTimersRef.current.delete(nextTask.id);
      const payload = taskSavePayloadsRef.current.get(nextTask.id);
      taskSavePayloadsRef.current.delete(nextTask.id);
      if (payload) {
        void onSaveTask(payload).then(() => {
          setOptimisticTaskPatches((prev) => {
            if (!(payload.id in prev)) return prev;
            const copy = { ...prev };
            delete copy[payload.id];
            return copy;
          });
        });
      }
    }, 450);
    taskSaveTimersRef.current.set(nextTask.id, timer);
  }

  // Search filter
  const normQ = normalizeArabic(query);
  const matchesQuery = (...parts: Array<string | undefined | null>) => {
    if (!normQ) return true;
    return parts.some((p) => p && normalizeArabic(p).includes(normQ));
  };

  // Scope items to the selected/active plan when viewing a specific plan (while keeping unlinked legacy items inside date bounds)
  const planScopedTasks = useMemo(() => {
    return effectiveTasks.filter((tk) => {
      if (viewingPlan) {
        if (tk.planId && tk.planId !== viewingPlan.id) return false;
        if (!tk.planId && (tk.dueDate < viewingPlan.startDate || tk.dueDate > viewingPlan.endDate)) {
          // Allow unlinked tasks when viewing the default active plan, otherwise strict
          if (selectedPlanId && viewingPlan.id === selectedPlanId) return false;
        }
      }
      const subName = subjects.find((s) => s.id === tk.subjectId)?.name;
      return matchesQuery(tk.title, subName);
    });
  }, [effectiveTasks, viewingPlan, selectedPlanId, subjects, normQ]);

  const planScopedExams = useMemo(() => {
    return exams.filter((ex) => {
      if (viewingPlan) {
        if (ex.planId && ex.planId !== viewingPlan.id) return false;
        if (
          !ex.planId &&
          selectedPlanId &&
          viewingPlan.id === selectedPlanId &&
          (ex.examDate < viewingPlan.startDate || ex.examDate > viewingPlan.endDate)
        ) {
          return false;
        }
      }
      return matchesQuery(ex.title, ex.subjectName, ex.notes);
    });
  }, [exams, viewingPlan, selectedPlanId, normQ]);

  const planScopedLectures = useMemo(() => {
    return lectures.filter((lec) => {
      if (viewingPlan && lec.planId && lec.planId !== viewingPlan.id) return false;
      return matchesQuery(lec.subjectName, lec.room, lec.instructor);
    });
  }, [lectures, viewingPlan, normQ]);

  // 4 Bento Stats (Numbers + Icons ONLY)
  const bentoStats = useMemo(() => {
    const submittedCount = planScopedTasks.filter((tk) => tk.completed).length;
    const pendingCount = planScopedTasks.filter((tk) => !tk.completed).length;
    const upcomingExamsCount = planScopedExams.filter(
      (ex) => !ex.isHoliday && (!ex.kind || ex.kind === 'exam') && !ex.completed && ex.examDate >= today
    ).length;

    let offDaysCount = 0;
    const spanStart = viewingPlan?.startDate || activeSemester?.startDate || today;
    const spanEnd = viewingPlan?.endDate || activeSemester?.endDate || addDaysIso(spanStart, 89);
    const totalDays = Math.max(0, Math.min(200, getDaysDiff(spanEnd, spanStart) + 1));
    for (let i = 0; i < totalDays; i += 1) {
      if (isHolidayDate(addDaysIso(spanStart, i), viewingPlan, activeSemester, planScopedExams)) {
        offDaysCount += 1;
      }
    }

    return {
      submittedCount,
      pendingCount,
      upcomingExamsCount,
      offDaysCount,
    };
  }, [planScopedTasks, planScopedExams, viewingPlan, activeSemester, today]);

  // Today's exact moment info for the 3-column date bar below timeline
  const todayHijri = useMemo(() => formatHijriInfo(today, isAr), [today, isAr]);
  const todayGreg = useMemo(() => formatGregorianInfo(today, isAr), [today, isAr]);

  // Daily Lectures Wheel data
  const wheelOrderedDays = useMemo(() => {
    // 7 weekdays centered around `wheelDow`: [-2, -1, 0, +1, +2] or full 7 rotated so wheelDow is in exact center index 3
    const baseOrder = isAr ? [6, 0, 1, 2, 3, 4, 5] : [0, 1, 2, 3, 4, 5, 6];
    const centerPos = baseOrder.indexOf(wheelDow);
    const rotated: typeof WEEKDAYS_LIST = [];
    for (let offset = -3; offset <= 3; offset += 1) {
      const idx = (centerPos + offset + 7) % 7;
      const dayId = baseOrder[idx];
      const meta = WEEKDAYS_LIST.find((d) => d.id === dayId)!;
      rotated.push(meta);
    }
    return rotated;
  }, [wheelDow, isAr]);

  const activeWheelDayMeta = WEEKDAYS_LIST.find((d) => d.id === wheelDow) ?? WEEKDAYS_LIST[0];

  const wheelDayLectures = useMemo(() => {
    return planScopedLectures
      .filter((lec) => lec.dayOfWeek === wheelDow)
      .sort((a, b) => a.startTime.localeCompare(b.startTime));
  }, [planScopedLectures, wheelDow]);

  const wheelDayIsWeeklyOff = Boolean(viewingPlan?.weeklyOffDays?.includes(wheelDow));

  function shiftWheelDay(delta: number) {
    triggerHaptic('light', hapticsEnabled);
    const baseOrder = isAr ? [6, 0, 1, 2, 3, 4, 5] : [0, 1, 2, 3, 4, 5, 6];
    const curIdx = baseOrder.indexOf(wheelDow);
    const nextIdx = (curIdx + delta + 7) % 7;
    setWheelDow(baseOrder[nextIdx]);
  }

  // Archive classification (active, future/pending, past/archived)
  const sortedPlansForArchive = useMemo(() => {
    return [...allStudyPlans].sort((a, b) => b.startDate.localeCompare(a.startDate));
  }, [allStudyPlans]);

  // Reset forms
  function resetAllAddForms() {
    setPlanInputMode('manual');
    setPlanName('');
    setPlanStartDate(activeSemester?.startDate || today);
    setPlanEndDate(activeSemester?.endDate || addDaysIso(today, 90));
    setPlanWeeklyOffDays([4, 5]);
    setPlanThemeStyle('default');
    setDraftLectures([]);
    setDraftSubName('');
    setDraftDow(wheelDow);
    setDraftStartTime('08:00');
    setDraftEndTime('09:30');
    setDraftRoom('');
    setDraftInstructor('');
    setAiPlanText('');
    setAiError(null);
    setAiPendingExams([]);
    setAiPendingSessions([]);

    setEditingExamId(null);
    setEditingTaskId(null);
    setItemType('exam');
    setItemTitle('');
    setItemSubjectId('');
    setItemStartDate(selectedDay || today);
    setItemEndDate('');
    setItemTime('09:00');
    setItemBgPattern('calm_exam');
    setItemIsHoliday(false);
    setItemNotes('');
    setEditingLectureId(null);
  }

  function openAddChoice() {
    resetAllAddForms();
    setAddStep('choice');
    setShowAddSheet(true);
  }

  function openEditTask(task: TaskItem) {
    resetAllAddForms();
    setEditingTaskId(task.id);
    setItemType('assignment');
    setItemTitle(task.title);
    setItemSubjectId(task.subjectId ?? '');
    setItemStartDate(task.dueDate);
    setItemEndDate(task.endDate ?? '');
    setItemTime(task.scheduledTime || '17:00');
    setItemBgPattern(task.bgPattern ?? 'none');
    setAddStep('item');
    setShowAddSheet(true);
  }

  function openEditExam(exam: ExamItem) {
    resetAllAddForms();
    setEditingExamId(exam.id);
    setItemType(
      exam.kind === 'occasion'
        ? 'occasion'
        : exam.kind === 'event'
          ? 'event'
          : 'exam'
    );
    setItemTitle(exam.title || exam.subjectName);
    setItemSubjectId(exam.subjectId ?? '');
    setItemStartDate(exam.examDate);
    setItemEndDate(exam.endDate ?? '');
    setItemTime(exam.examTime || '09:00');
    setItemBgPattern(exam.bgPattern ?? (exam.kind === 'occasion' ? 'lanterns' : 'calm_exam'));
    setItemIsHoliday(Boolean(exam.isHoliday));
    setItemNotes(exam.notes ?? '');
    setAddStep('item');
    setShowAddSheet(true);
  }

  function openEditLecture(lec: LectureItem) {
    setEditingLectureId(lec.id);
    setLecSubjectName(lec.subjectName);
    setLecDayOfWeek(lec.dayOfWeek);
    setLecStartTime(lec.startTime);
    setLecEndTime(lec.endTime);
    setLecRoom(lec.room);
    setLecInstructor(lec.instructor);
    setAddStep('lecture_edit');
    setShowAddSheet(true);
  }

  function handleAddDraftLecture() {
    if (!draftSubName.trim()) return;
    setDraftLectures((prev) => [
      ...prev,
      {
        tempId: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        subjectName: draftSubName.trim(),
        dayOfWeek: draftDow,
        startTime: draftStartTime || '08:00',
        endTime: draftEndTime || '09:30',
        room: draftRoom.trim(),
        instructor: draftInstructor.trim(),
      },
    ]);
    setDraftSubName('');
    setDraftRoom('');
    setDraftInstructor('');
  }

  async function handlePlanImageUpload(file: File) {
    setAiError(null);
    setAiBusy(true);
    try {
      const { base64, mimeType } = await compressScheduleImage(file);
      const res = await unifiedAiService.parseScheduleImage({
        imageBase64: base64,
        mimeType,
        todayDate: today,
        language,
      });
      if (!res.ok) {
        if (res.offline || !isOnline) setOfflineAiAttempted(true);
        setAiError(res.message);
        return;
      }
      setOfflineAiAttempted(false);
      const sem = res.data.semesters[0];
      if (sem) {
        if (!planName.trim()) setPlanName(sem.name);
        if (sem.startDate) setPlanStartDate(sem.startDate);
        if (sem.endDate) setPlanEndDate(sem.endDate);
      } else if (!planName.trim()) {
        setPlanName(isAr ? 'خطة الجدول المستورد' : 'Imported Plan');
      }

      if (res.data.subjects.length > 0) {
        setDraftLectures((prev) => [
          ...prev,
          ...res.data.subjects.map((sub, i) => ({
            tempId: `ai-${Date.now()}-${i}`,
            subjectName: sub.name,
            dayOfWeek: i % 5,
            startTime: '09:00',
            endTime: '10:30',
            room: '',
            instructor: sub.instructor || '',
          })),
        ]);
      }
      setAiPendingExams(res.data.exams || []);
      setAiPendingSessions(res.data.sessions || []);
      setPlanInputMode('manual');
    } catch {
      setAiError(isAr ? 'تعذر تحليل الصورة' : 'Failed to analyze image');
    } finally {
      setAiBusy(false);
    }
  }

  async function handleGenerateAiPlanFromText() {
    setAiError(null);
    setAiBusy(true);
    const topicList = aiPlanText
      .split(/[,،\n]+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .map((name) => ({ name }));

    const mergedSubs =
      topicList.length > 0
        ? topicList
        : subjects.length > 0
          ? subjects.map((s) => ({ name: s.name }))
          : [{ name: isAr ? 'المواد الدراسية' : 'Study Subjects' }];

    try {
      const res = await unifiedAiService.generateStudyPlan({
        subjects: mergedSubs,
        exams: planScopedExams.map((ex) => ({
          subjectName: ex.subjectName,
          examDate: ex.examDate,
          examTime: ex.examTime || '09:00',
          difficulty: ex.difficulty,
        })),
        documents: documents.map((d) => ({
          id: d.id,
          name: d.name.replace(/_/g, ' '),
          pageCount: Math.max(1, d.pageCount),
          subjectName: subjects.find((s) => s.id === d.subjectId)?.name,
        })),
        dailyHours: aiDailyHours,
        startDate: planStartDate || today,
        preferredStartTime: '16:00',
        language,
      });

      if (!res.ok) {
        if (res.offline || !isOnline) setOfflineAiAttempted(true);
        setAiError(res.message);
        return;
      }
      setOfflineAiAttempted(false);
      if (!planName.trim()) {
        setPlanName(isAr ? 'خطة المذاكرة الذكية' : 'AI Study Plan');
      }
      setAiPendingSessions(
        res.data.sessions.map((s) => ({
          title: s.title,
          subjectName: s.subjectName,
          dueDate: s.dueDate,
          scheduledTime: s.scheduledTime || '16:00',
          durationMinutes: s.durationMinutes,
          priority: s.priority,
        }))
      );
      if (topicList.length > 0 && draftLectures.length === 0) {
        setDraftLectures(
          topicList.map((tItem, idx) => ({
            tempId: `txt-${Date.now()}-${idx}`,
            subjectName: tItem.name,
            dayOfWeek: idx % 5,
            startTime: '09:00',
            endTime: '10:30',
            room: '',
            instructor: '',
          }))
        );
      }
      setPlanInputMode('manual');
    } finally {
      setAiBusy(false);
    }
  }

  async function handleSaveNewPlan(e: React.FormEvent) {
    e.preventDefault();
    if (!planName.trim() || planBusy) return;
    setPlanBusy(true);
    try {
      const startIso = planStartDate || today;
      const endIso = planEndDate >= startIso ? planEndDate : startIso;
      const isFuturePending = startIso > today;

      // If immediate active plan, archive previously active plan in current semester
      if (!isFuturePending && currentActivePlan && currentActivePlan.status !== 'pending') {
        await onSaveStudyPlan({
          ...currentActivePlan,
          id: currentActivePlan.id,
          isArchived: true,
          status: 'archived',
        });
      }

      const savedPlan = await onSaveStudyPlan({
        name: planName.trim(),
        startDate: startIso,
        endDate: endIso,
        weeklyOffDays: planWeeklyOffDays,
        isArchived: false,
        status: isFuturePending ? 'pending' : 'active',
        themeStyle: planThemeStyle,
      });

      // Save pending draft lecture if the user typed a subject name without clicking "+"
      const lecturesToSave = [...draftLectures];
      if (draftSubName.trim()) {
        lecturesToSave.push({
          tempId: 'inline-last',
          subjectName: draftSubName.trim(),
          dayOfWeek: draftDow,
          startTime: draftStartTime || '08:00',
          endTime: draftEndTime || '09:30',
          room: draftRoom.trim(),
          instructor: draftInstructor.trim(),
        });
      }

      for (const lec of lecturesToSave) {
        await onSaveLecture({
          planId: savedPlan.id,
          subjectName: lec.subjectName,
          dayOfWeek: lec.dayOfWeek,
          startTime: lec.startTime,
          endTime: lec.endTime,
          room: lec.room,
          instructor: lec.instructor,
        });
      }

      for (const ex of aiPendingExams) {
        await onSaveExam({
          planId: savedPlan.id,
          subjectName: ex.subjectName,
          title: ex.subjectName,
          kind: 'exam',
          examDate: ex.examDate,
          examTime: ex.examTime || '09:00',
          difficulty: ex.difficulty || 'medium',
          notes: ex.notes || '',
          bgPattern: 'calm_exam',
        });
      }

      for (const sess of aiPendingSessions) {
        await onSaveTask({
          planId: savedPlan.id,
          kind: 'study',
          title: sess.title,
          dueDate: sess.dueDate,
          scheduledTime: sess.scheduledTime || '16:00',
          priority: sess.priority || 'medium',
          estimatedMinutes: sess.durationMinutes || 45,
          completed: false,
          rescheduleCount: 0,
          aiGenerated: true,
        });
      }

      setSelectedPlanId(savedPlan.id);
      if (isFuturePending) {
        setViewMode('semester');
      }
      setShowAddSheet(false);
      resetAllAddForms();
    } finally {
      setPlanBusy(false);
    }
  }

  async function handleSaveItemForm(e: React.FormEvent) {
    e.preventDefault();
    const chosenSub = subjects.find((s) => s.id === itemSubjectId);
    const cleanTitle = itemTitle.trim() || chosenSub?.name || '';
    if (!cleanTitle) return;

    const cleanEnd = itemEndDate && itemEndDate >= itemStartDate ? itemEndDate : null;

    if (itemType === 'assignment') {
      const existingTask = editingTaskId ? tasks.find((tk) => tk.id === editingTaskId) : undefined;
      await onSaveTask({
        ...(existingTask ?? {}),
        id: existingTask?.id,
        planId: existingTask?.planId ?? viewingPlan?.id ?? null,
        kind: 'assignment',
        title: cleanTitle,
        subjectId: itemSubjectId || null,
        dueDate: itemStartDate,
        endDate: cleanEnd,
        scheduledTime: itemTime || '23:59',
        priority: existingTask?.priority ?? 'medium',
        estimatedMinutes: existingTask?.estimatedMinutes ?? 45,
        completed: existingTask?.completed ?? false,
        completedAt: existingTask?.completedAt ?? null,
        rescheduleCount: existingTask?.rescheduleCount ?? 0,
        bgPattern: itemBgPattern,
      });
    } else {
      const existingExam = editingExamId ? exams.find((ex) => ex.id === editingExamId) : undefined;
      const mappedKind: 'exam' | 'event' | 'occasion' =
        itemType === 'occasion' ? 'occasion' : itemType === 'event' ? 'event' : 'exam';
      await onSaveExam({
        ...(existingExam ?? {}),
        id: existingExam?.id,
        planId: existingExam?.planId ?? viewingPlan?.id ?? null,
        subjectId: itemSubjectId || null,
        subjectName: chosenSub?.name || cleanTitle,
        title: cleanTitle,
        kind: mappedKind,
        examDate: itemStartDate,
        endDate: cleanEnd,
        examTime: itemTime || '09:00',
        difficulty: existingExam?.difficulty ?? 'medium',
        notes: itemNotes.trim(),
        bgPattern: itemBgPattern,
        isHoliday: mappedKind === 'exam' ? false : itemIsHoliday,
        completed: existingExam?.completed ?? false,
      });
    }

    setSelectedDay(itemStartDate);
    setShowAddSheet(false);
    resetAllAddForms();
  }

  async function handleSaveSingleLectureEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!lecSubjectName.trim()) return;
    const existing = editingLectureId ? lectures.find((l) => l.id === editingLectureId) : undefined;
    await onSaveLecture({
      ...(existing ?? {}),
      id: existing?.id,
      planId: existing?.planId ?? viewingPlan?.id ?? null,
      subjectName: lecSubjectName.trim(),
      dayOfWeek: lecDayOfWeek,
      startTime: lecStartTime || '08:00',
      endTime: lecEndTime || '09:30',
      room: lecRoom.trim(),
      instructor: lecInstructor.trim(),
    });
    setWheelDow(lecDayOfWeek);
    setShowAddSheet(false);
    resetAllAddForms();
  }

  async function completePomodoroSession(markTaskDone: boolean) {
    if (!pomoTask) return;
    const elapsedMins = Math.max(
      1,
      Math.round((pomoTotalSeconds - pomoSecondsLeft) / 60) || defaultFocusMin
    );
    await onSaveSession({
      subjectId: pomoTask.subjectId ?? null,
      documentId: pomoTask.documentId ?? null,
      page: pomoTask.pageStart ?? 1,
      startedAt: pomoStartedAt ?? new Date(Date.now() - elapsedMins * 60_000).toISOString(),
      endedAt: new Date().toISOString(),
      durationMinutes: elapsedMins,
      mode: 'pomodoro',
      notes: pomoTask.title,
    });
    if (markTaskDone && !pomoTask.completed) {
      await onSaveTask({
        ...pomoTask,
        completed: true,
        completedAt: new Date().toISOString(),
      });
    }
    triggerHaptic('success', hapticsEnabled);
    setPomoRunning(false);
    setPomoTask(null);
  }

  const PrevChevron = isAr ? ChevronRight : ChevronLeft;
  const NextChevron = isAr ? ChevronLeft : ChevronRight;

  // Compact list of active plan tasks/assignments for quick status management below the wheel
  const upcomingPlanItems = useMemo(() => {
    return [...planScopedTasks]
      .sort((a, b) => {
        if (a.completed !== b.completed) return a.completed ? 1 : -1;
        return a.dueDate.localeCompare(b.dueDate);
      })
      .slice(0, 12);
  }, [planScopedTasks]);

  return (
    <div className="space-y-3 pb-16 min-w-0">
      {/* 1. Compact Top Bar: RTL Order — Search (20px), Archive (20px) on Right; Circular (+) on Left */}
      <div className="flex items-center justify-between gap-2 min-w-0">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSearchOpen((v) => !v)}
            aria-label={isAr ? 'بحث' : 'Search'}
            className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 border transition-colors cursor-pointer ${
              searchOpen
                ? 'bg-sky-600 text-white border-sky-600'
                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            {searchOpen ? <X className="w-5 h-5" /> : <Search className="w-5 h-5" />}
          </button>

          <button
            type="button"
            onClick={() => setShowArchiveSheet(true)}
            aria-label={isAr ? 'أرشيف الخطط' : 'Plans Archive'}
            className="w-10 h-10 rounded-full border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-center shrink-0 cursor-pointer"
          >
            <Archive className="w-5 h-5" />
          </button>
        </div>

        <button
          type="button"
          onClick={openAddChoice}
          aria-label={isAr ? 'إضافة خطة أو حدث' : 'Add plan or event'}
          className="w-10 h-10 rounded-full bg-sky-600 hover:bg-sky-700 active:scale-95 text-white flex items-center justify-center shadow-xs transition-all cursor-pointer shrink-0"
        >
          <Plus className="w-5 h-5" />
        </button>
      </div>

      {/* Collapsible Compact Search Field */}
      {searchOpen && (
        <div className="relative min-w-0">
          <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
          <input
            ref={searchInputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={isAr ? 'بحث...' : 'Search...'}
            className="w-full min-h-10 ps-9 pe-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-600"
          />
        </div>
      )}

      {/* 3. Current Plan 4-Card Bento Stats Row (Icons + Numbers ONLY, zero explanatory sentences) */}
      <div className="grid grid-cols-4 gap-2 min-w-0">
        <div
          aria-label={isAr ? `التكاليف المسلّمة: ${bentoStats.submittedCount}` : `Completed: ${bentoStats.submittedCount}`}
          title={isAr ? 'التكاليف المسلّمة' : 'Completed'}
          className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 py-2.5 px-2 flex flex-col items-center justify-center gap-1 shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
        >
          <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span className="text-base font-bold text-slate-900 dark:text-slate-100 tabular-nums leading-none">
            {bentoStats.submittedCount}
          </span>
        </div>

        <div
          aria-label={isAr ? `التكاليف غير المسلّمة: ${bentoStats.pendingCount}` : `Pending: ${bentoStats.pendingCount}`}
          title={isAr ? 'التكاليف غير المسلّمة' : 'Pending'}
          className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 py-2.5 px-2 flex flex-col items-center justify-center gap-1 shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
        >
          <ClipboardList className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
          <span className="text-base font-bold text-slate-900 dark:text-slate-100 tabular-nums leading-none">
            {bentoStats.pendingCount}
          </span>
        </div>

        <div
          aria-label={isAr ? `الاختبارات القادمة: ${bentoStats.upcomingExamsCount}` : `Upcoming Exams: ${bentoStats.upcomingExamsCount}`}
          title={isAr ? 'الاختبارات القادمة' : 'Upcoming Exams'}
          className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 py-2.5 px-2 flex flex-col items-center justify-center gap-1 shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
        >
          <FileText className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0" />
          <span className="text-base font-bold text-slate-900 dark:text-slate-100 tabular-nums leading-none">
            {bentoStats.upcomingExamsCount}
          </span>
        </div>

        <div
          aria-label={isAr ? `أيام الإجازة: ${bentoStats.offDaysCount}` : `Off Days: ${bentoStats.offDaysCount}`}
          title={isAr ? 'أيام الإجازة' : 'Off Days'}
          className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 py-2.5 px-2 flex flex-col items-center justify-center gap-1 shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
        >
          <CalendarOff className="w-5 h-5 text-sky-600 dark:text-sky-400 shrink-0" />
          <span className="text-base font-bold text-slate-900 dark:text-slate-100 tabular-nums leading-none">
            {bentoStats.offDaysCount}
          </span>
        </div>
      </div>

      {/* 4. Dual Continuous Geometric Timeline (140px fixed canvas, switcher at top, Hijri top / Gregorian bottom) */}
      <StudyTimelineCard
        language={language}
        tasks={planScopedTasks}
        exams={planScopedExams}
        subjects={subjects}
        documents={documents}
        horizonMode={viewMode}
        onHorizonChange={setViewMode}
        selectedDay={selectedDay}
        onSelectDay={setSelectedDay}
        activePlan={viewingPlan}
        allPlans={studyPlans}
        activeSemester={activeSemester}
        onToggleTask={async (tk) => {
          triggerHaptic(tk.completed ? 'light' : 'success', hapticsEnabled);
          scheduleDebouncedTaskSave({
            ...tk,
            completed: !tk.completed,
            completedAt: !tk.completed ? new Date().toISOString() : null,
          });
        }}
        onToggleExam={async (ex) => {
          triggerHaptic(ex.completed ? 'light' : 'success', hapticsEnabled);
          await onSaveExam({
            ...ex,
            completed: !ex.completed,
          });
        }}
        onOpenDocument={onOpenDocument}
        onEditTask={openEditTask}
        onEditExam={openEditExam}
      />

      {/* 5. Current Full Date Bar Directly Under Timeline: Hijri (Right) | Bold Today Weekday (Center) | Gregorian (Left) */}
      <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] grid grid-cols-3 items-center gap-2 min-w-0">
        <div className="text-start text-xs font-semibold text-slate-700 dark:text-slate-200 truncate">
          {todayHijri.fullLabel}
        </div>
        <div className="text-center text-sm sm:text-base font-extrabold text-sky-700 dark:text-sky-400 truncate">
          {todayGreg.weekday}
        </div>
        <div className="text-end text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums truncate">
          {todayGreg.fullLabel}
        </div>
      </div>

      {/* 6. Interactive Horizontal Daily Lectures Wheel */}
      <section
        aria-label={isAr ? 'عجلة المحاضرات اليومية' : 'Daily Lectures Wheel'}
        className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-3 select-none min-w-0"
      >
        {/* Horizontal Swipeable Weekday Dial (Active Day Prominent in Exact Center) */}
        <div
          onPointerDown={(e) => {
            wheelDragStartRef.current = { x: e.clientX, y: e.clientY };
          }}
          onPointerUp={(e) => {
            const start = wheelDragStartRef.current;
            wheelDragStartRef.current = null;
            if (!start) return;
            const dx = e.clientX - start.x;
            const dy = e.clientY - start.y;
            if (Math.abs(dx) < 36 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
            const dir = dx > 0 ? (isAr ? 1 : -1) : (isAr ? -1 : 1);
            shiftWheelDay(dir);
          }}
          className="flex items-center justify-between gap-1 touch-pan-y"
        >
          <button
            type="button"
            aria-label={isAr ? 'اليوم السابق' : 'Prev day'}
            onClick={() => shiftWheelDay(-1)}
            className="w-9 h-9 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center text-slate-500 shrink-0 cursor-pointer"
          >
            <PrevChevron className="w-4 h-4" />
          </button>

          <div className="flex-1 grid grid-cols-5 sm:grid-cols-7 items-center gap-1 min-w-0">
            {wheelOrderedDays.map((dayMeta, idx) => {
              const isCenter = dayMeta.id === wheelDow;
              const hideOnNarrow = idx === 0 || idx === 6;
              return (
                <button
                  key={dayMeta.id}
                  type="button"
                  onClick={() => setWheelDow(dayMeta.id)}
                  className={`min-h-9 rounded-xl px-1 text-center transition-all cursor-pointer truncate ${
                    hideOnNarrow ? 'hidden sm:inline-flex sm:items-center sm:justify-center' : 'inline-flex items-center justify-center'
                  } ${
                    isCenter
                      ? 'bg-sky-600 text-white text-xs sm:text-sm font-extrabold shadow-xs scale-105'
                      : idx === 2 || idx === 4
                        ? 'text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                        : 'text-[11px] font-medium text-slate-400 dark:text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {isAr ? dayMeta.ar : dayMeta.en}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            aria-label={isAr ? 'اليوم التالي' : 'Next day'}
            onClick={() => shiftWheelDay(1)}
            className="w-9 h-9 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center text-slate-500 shrink-0 cursor-pointer"
          >
            <NextChevron className="w-4 h-4" />
          </button>
        </div>

        {/* Equal-Sized Lecture Cards Alongside Active Day */}
        <div className="flex flex-col md:flex-row items-stretch gap-2.5 min-w-0">
          {/* Featured Center-Day Anchor Card */}
          <div
            className={`md:w-32 shrink-0 rounded-xl border p-3 flex md:flex-col items-center justify-between md:justify-center gap-1 text-center ${
              wheelDayIsWeeklyOff
                ? 'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/25 text-emerald-700 dark:text-emerald-300'
                : 'border-sky-200/80 dark:border-sky-800/70 bg-sky-50/60 dark:bg-sky-950/25 text-sky-800 dark:text-sky-200'
            }`}
          >
            <span className="text-base font-extrabold">
              {isAr ? activeWheelDayMeta.ar : activeWheelDayMeta.en}
            </span>
            <span className="text-xs font-bold tabular-nums opacity-80">
              {wheelDayLectures.length}
            </span>
          </div>

          {/* Uniform Equal Square Lecture Boxes */}
          <div className="flex-1 min-w-0">
            {wheelDayLectures.length === 0 ? (
              <div className="h-full min-h-[112px] rounded-xl border border-dashed border-slate-200 dark:border-slate-800 flex items-center justify-center text-xs font-medium text-slate-400">
                {wheelDayIsWeeklyOff
                  ? isAr
                    ? 'إجازة'
                    : 'Off'
                  : isAr
                    ? 'لا توجد محاضرات'
                    : 'No lectures'}
              </div>
            ) : (
              <div
                onPointerDown={(e) => e.stopPropagation()}
                onTouchStart={(e) => e.stopPropagation()}
                onTouchMove={(e) => e.stopPropagation()}
                className="flex items-stretch gap-2.5 overflow-x-auto pb-1 snap-x snap-mandatory touch-pan-x"
              >
                {wheelDayLectures.map((lec) => {
                  const linkedSub = lec.subjectId ? subjects.find((s) => s.id === lec.subjectId) : null;
                  const accent = lec.color || linkedSub?.color || '#0284c7';
                  return (
                    <article
                      key={lec.id}
                      className="snap-start shrink-0 w-[148px] min-h-[126px] rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 p-2.5 flex flex-col justify-between gap-2 relative"
                    >
                      <div className="flex items-start justify-between gap-1 min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: accent }}
                          />
                          <h3
                            dir="auto"
                            className="text-xs font-bold text-slate-900 dark:text-slate-100 line-clamp-2 leading-snug"
                          >
                            {lec.subjectName}
                          </h3>
                        </div>
                        <button
                          type="button"
                          aria-label={isAr ? 'تعديل' : 'Edit'}
                          onClick={() => openEditLecture(lec)}
                          className="w-6 h-6 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 inline-flex items-center justify-center shrink-0 cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                      </div>

                      <div className="space-y-1 text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
                        <div className="flex items-center gap-1 truncate">
                          <Clock className="w-3 h-3 text-sky-600 dark:text-sky-400 shrink-0" />
                          <span className="truncate">
                            {lec.startTime} – {lec.endTime}
                          </span>
                        </div>

                        {lec.room && (
                          <div className="flex items-center gap-1 truncate">
                            <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                            <span className="truncate">{lec.room}</span>
                          </div>
                        )}

                        {lec.instructor && (
                          <div className="flex items-center gap-1 truncate">
                            <User className="w-3 h-3 text-slate-400 shrink-0" />
                            <span dir="auto" className="truncate">
                              {lec.instructor}
                            </span>
                          </div>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Active Pomodoro Focus Timer Bar (only visible while focusing) */}
      {pomoTask && (
        <section className="rounded-xl border border-sky-300 dark:border-sky-800 bg-white dark:bg-slate-900 p-3 shadow-sm flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-8 h-8 rounded-xl bg-sky-600 text-white flex items-center justify-center shrink-0">
              <Timer className="w-4 h-4" />
            </span>
            <span className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
              {pomoTask.title}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 px-1.5">
              {formatTimerClock(pomoSecondsLeft)}
            </span>
            <button
              type="button"
              onClick={() => setPomoRunning((r) => !r)}
              className="h-9 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium inline-flex items-center cursor-pointer"
            >
              {pomoRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => void completePomodoroSession(true)}
              className="h-9 px-3 rounded-xl bg-emerald-600 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setPomoRunning(false);
                setPomoTask(null);
              }}
              className="w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-500 inline-flex items-center justify-center cursor-pointer"
            >
              <Square className="w-3.5 h-3.5" />
            </button>
          </div>
        </section>
      )}

      {/* Compact Active Tasks / Assignments List */}
      {upcomingPlanItems.length > 0 && (
        <section className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          {upcomingPlanItems.map((tk) => {
            const sub = subjects.find((s) => s.id === tk.subjectId);
            const linkedDoc = tk.documentId ? documents.find((d) => d.id === tk.documentId) : null;
            return (
              <div key={tk.id} className="p-2.5 flex items-center justify-between gap-2 min-w-0">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <button
                    type="button"
                    aria-label={tk.completed ? 'Incomplete' : 'Complete'}
                    onClick={() => {
                      triggerHaptic(tk.completed ? 'light' : 'success', hapticsEnabled);
                      scheduleDebouncedTaskSave({
                        ...tk,
                        completed: !tk.completed,
                        completedAt: !tk.completed ? new Date().toISOString() : null,
                      });
                    }}
                    className="w-8 h-8 inline-flex items-center justify-center shrink-0 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <span
                      className={`w-4.5 h-4.5 rounded-md border flex items-center justify-center ${
                        tk.completed
                          ? 'bg-emerald-600 border-emerald-600 text-white'
                          : 'border-slate-300 dark:border-slate-600'
                      }`}
                    >
                      {tk.completed && <Check className="w-3 h-3" />}
                    </span>
                  </button>

                  <div className="min-w-0 flex-1">
                    <p
                      dir="auto"
                      className={`text-xs font-semibold truncate ${
                        tk.completed ? 'line-through text-slate-400' : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {tk.title}
                    </p>
                    <div className="flex items-center gap-1.5 text-[10.5px] text-slate-500 tabular-nums truncate">
                      <span>{tk.dueDate}</span>
                      {sub && (
                        <>
                          <span>·</span>
                          <span>{sub.name}</span>
                        </>
                      )}
                      {linkedDoc && (
                        <>
                          <span>·</span>
                          <button
                            type="button"
                            onClick={() => onOpenDocument(linkedDoc.id, tk.pageStart ?? 1)}
                            className="text-sky-600 dark:text-sky-400 inline-flex items-center gap-0.5 cursor-pointer"
                          >
                            <BookOpen className="w-3 h-3" />
                            <span>{linkedDoc.name.replace(/\.pdf$/i, '')}</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {!tk.completed && (
                    <button
                      type="button"
                      aria-label={isAr ? 'تركيز' : 'Focus'}
                      onClick={() => {
                        const mins = Math.max(5, Math.min(90, defaultFocusMin || tk.estimatedMinutes || 25));
                        setPomoTask(tk);
                        setPomoTotalSeconds(mins * 60);
                        setPomoSecondsLeft(mins * 60);
                        setPomoStartedAt(new Date().toISOString());
                        setPomoRunning(true);
                      }}
                      className="w-8 h-8 rounded-lg text-sky-600 dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/30 inline-flex items-center justify-center cursor-pointer"
                    >
                      <Timer className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label={isAr ? 'تعديل' : 'Edit'}
                    onClick={() => openEditTask(tk)}
                    className="w-8 h-8 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={isAr ? 'حذف' : 'Delete'}
                    onClick={() => void onDeleteTask(tk.id)}
                    className="w-8 h-8 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 inline-flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </section>
      )}

      {/* Plans Archive BottomSheet (Previous, Active & Future Pending Plans) */}
      <BottomSheet
        open={showArchiveSheet}
        onClose={() => setShowArchiveSheet(false)}
        title={isAr ? 'أرشيف الخطط' : 'Plans Archive'}
        maxWidthClass="sm:max-w-lg"
      >
        <div className="space-y-2.5">
          {sortedPlansForArchive.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-6 text-center text-xs text-slate-500">
              {isAr ? 'لا توجد خطط محفوظة' : 'No saved plans'}
            </div>
          ) : (
            sortedPlansForArchive.map((plan) => {
              const isSelected = viewingPlan?.id === plan.id;
              const isPending = plan.startDate > today;
              const isPast = plan.endDate < today || Boolean(plan.isArchived);
              const badgeLabel = isPending
                ? isAr
                  ? 'معلّقة'
                  : 'Pending'
                : !isPast
                  ? isAr
                    ? 'نشطة'
                    : 'Active'
                  : isAr
                    ? 'سابقة'
                    : 'Past';

              return (
                <div
                  key={plan.id}
                  className={`rounded-xl border p-3 flex items-center justify-between gap-2 transition-colors ${
                    isSelected
                      ? 'border-sky-500 bg-sky-50/70 dark:bg-sky-950/30'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                  }`}
                >
                  <button
                    type="button"
                    onClick={async () => {
                      setSelectedPlanId(plan.id);
                      if (plan.startDate > today) {
                        setSelectedDay(plan.startDate);
                        setViewMode('semester');
                      } else if (today >= plan.startDate && today <= plan.endDate) {
                        setSelectedDay(today);
                      } else {
                        setSelectedDay(plan.startDate);
                      }
                      setShowArchiveSheet(false);
                    }}
                    className="min-w-0 flex-1 text-start cursor-pointer"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span dir="auto" className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                        {plan.name}
                      </span>
                      <span
                        className={`text-[10.5px] font-bold ${
                          isPending
                            ? 'text-violet-600 dark:text-violet-400'
                            : !isPast
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-slate-400'
                        }`}
                      >
                        · {badgeLabel}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                      {plan.startDate} – {plan.endDate}
                    </p>
                  </button>

                  <button
                    type="button"
                    aria-label={isAr ? 'حذف' : 'Delete'}
                    onClick={async () => {
                      await onDeleteStudyPlan(plan.id);
                      if (selectedPlanId === plan.id) setSelectedPlanId(null);
                    }}
                    className="w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-700 text-rose-600 inline-flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </BottomSheet>

      {/* Unified (+) Add BottomSheet — Clean 2-Option Launcher */}
      <BottomSheet
        open={showAddSheet}
        onClose={() => setShowAddSheet(false)}
        title={
          addStep === 'choice'
            ? isAr
              ? 'إضافة'
              : 'Add'
            : addStep === 'plan'
              ? isAr
                ? 'خطة دراسية جديدة'
                : 'New Study Plan'
              : addStep === 'lecture_edit'
                ? isAr
                  ? 'تعديل المحاضرة'
                  : 'Edit Lecture'
                : isAr
                  ? 'إضافة حدث / اختبار / تكليف / مناسبة'
                  : 'Add Event / Exam / Task / Occasion'
        }
        maxWidthClass="sm:max-w-xl"
      >
        {/* STEP 0: Two Clean Options */}
        {addStep === 'choice' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 py-1">
            <button
              type="button"
              onClick={() => setAddStep('plan')}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 hover:border-sky-500 p-4 text-start flex items-center gap-3 transition-colors cursor-pointer"
            >
              <span className="w-10 h-10 rounded-xl bg-sky-600 text-white inline-flex items-center justify-center shrink-0">
                <GraduationCap className="w-5 h-5" />
              </span>
              <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {isAr ? 'خطة دراسية جديدة' : 'New Study Plan'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setAddStep('item')}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 hover:border-sky-500 p-4 text-start flex items-center gap-3 transition-colors cursor-pointer"
            >
              <span className="w-10 h-10 rounded-xl bg-amber-500 text-white inline-flex items-center justify-center shrink-0">
                <MoonStar className="w-5 h-5" />
              </span>
              <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {isAr ? 'إضافة حدث / اختبار / تكليف / مناسبة' : 'Event / Exam / Task / Occasion'}
              </span>
            </button>
          </div>
        )}

        {/* OPTION 1: New Study Plan (Manual or AI Import Image/Text + Weekly Off Days + Background + Inline Lectures) */}
        {addStep === 'plan' && (
          <div className="space-y-4">
            {aiEnabled && (
              <div className="grid grid-cols-2 rounded-xl bg-slate-100 dark:bg-slate-800 p-1 gap-1">
                <button
                  type="button"
                  onClick={() => setPlanInputMode('manual')}
                  className={`min-h-9 rounded-lg text-xs font-semibold cursor-pointer ${
                    planInputMode === 'manual'
                      ? 'bg-white dark:bg-slate-900 text-sky-700 dark:text-sky-400 shadow-xs'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {isAr ? 'إدخال يدوي' : 'Manual'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAiError(null);
                    setPlanInputMode('ai');
                  }}
                  className={`min-h-9 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                    planInputMode === 'ai'
                      ? 'bg-white dark:bg-slate-900 text-violet-700 dark:text-violet-400 shadow-xs'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{isAr ? 'استيراد بالذكاء الاصطناعي' : 'AI Import'}</span>
                </button>
              </div>
            )}

            {planInputMode === 'ai' ? (
              <div className="space-y-3">
                {!isOnline && offlineAiAttempted && <OfflineAiBadge language={language} />}

                <label className="w-full min-h-12 rounded-xl border border-dashed border-sky-400 bg-sky-50/50 dark:bg-sky-950/20 flex items-center justify-center gap-2 text-xs font-semibold text-sky-700 dark:text-sky-300 cursor-pointer">
                  <ImagePlus className="w-4 h-4" />
                  <span>{isAr ? 'رفع صورة الجدول الدراسي' : 'Upload Schedule Image'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    disabled={aiBusy}
                    onChange={(e) => {
                      const f = e.currentTarget.files?.[0];
                      e.currentTarget.value = '';
                      if (f) void handlePlanImageUpload(f);
                    }}
                  />
                </label>

                <textarea
                  rows={3}
                  value={aiPlanText}
                  onChange={(e) => setAiPlanText(e.target.value)}
                  placeholder={isAr ? 'أو اكتب أسماء المواد / الخطة...' : 'Or paste subjects / syllabus...'}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                />

                <div className="flex items-center gap-3">
                  <label className="flex-1 space-y-1 text-xs block">
                    <span className="font-semibold text-slate-700 dark:text-slate-300 block">
                      {isAr ? 'ساعات المذاكرة يومياً' : 'Daily Hours'}
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={12}
                      value={aiDailyHours}
                      onChange={(e) => setAiDailyHours(Math.max(1, Number(e.target.value)))}
                      className="w-full min-h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm tabular-nums"
                    />
                  </label>
                  <button
                    type="button"
                    disabled={aiBusy}
                    onClick={() => void handleGenerateAiPlanFromText()}
                    className="mt-5 min-h-10 px-4 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    {aiBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                    <span>{isAr ? 'استخراج' : 'Generate'}</span>
                  </button>
                </div>

                {aiError && (
                  <p className="text-xs text-rose-600 dark:text-rose-400">{aiError}</p>
                )}
              </div>
            ) : (
              <form onSubmit={(e) => void handleSaveNewPlan(e)} className="space-y-3.5">
                <label className="space-y-1 text-xs block">
                  <span className="font-semibold text-slate-700 dark:text-slate-300 block">
                    {isAr ? 'اسم الخطة' : 'Plan Name'}
                  </span>
                  <input
                    type="text"
                    required
                    value={planName}
                    onChange={(e) => setPlanName(e.target.value)}
                    placeholder={isAr ? 'الفصل الدراسي' : 'Study Plan'}
                    className="w-full min-h-10 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                  />
                </label>

                <div className="grid grid-cols-2 gap-2.5">
                  <label className="space-y-1 text-xs block">
                    <span className="font-semibold text-slate-700 dark:text-slate-300 block">
                      {isAr ? 'تاريخ البداية' : 'Start Date'}
                    </span>
                    <input
                      type="date"
                      required
                      value={planStartDate}
                      onChange={(e) => setPlanStartDate(e.target.value)}
                      className="w-full min-h-10 px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                    />
                  </label>
                  <label className="space-y-1 text-xs block">
                    <span className="font-semibold text-slate-700 dark:text-slate-300 block">
                      {isAr ? 'تاريخ النهاية' : 'End Date'}
                    </span>
                    <input
                      type="date"
                      required
                      value={planEndDate}
                      onChange={(e) => setPlanEndDate(e.target.value)}
                      className="w-full min-h-10 px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                    />
                  </label>
                </div>

                {planStartDate > today && (
                  <p className="text-[11px] font-semibold text-violet-700 dark:text-violet-300">
                    {isAr ? 'معلّقة حتى تاريخ البداية' : 'Pending until start date'}
                  </p>
                )}

                {/* Multi-select Weekly Off Days */}
                <div className="space-y-1.5 text-xs">
                  <span className="font-semibold text-slate-700 dark:text-slate-300 block">
                    {isAr ? 'أيام الإجازة الأسبوعية' : 'Weekly Off Days'}
                  </span>
                  <div className="grid grid-cols-7 gap-1">
                    {WEEKDAYS_LIST.map((d) => {
                      const checked = planWeeklyOffDays.includes(d.id);
                      return (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() =>
                            setPlanWeeklyOffDays((prev) =>
                              prev.includes(d.id) ? prev.filter((x) => x !== d.id) : [...prev, d.id]
                            )
                          }
                          className={`min-h-9 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                            checked
                              ? 'bg-emerald-600 border-emerald-600 text-white'
                              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {isAr ? d.shortAr : d.en}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Plan Theme Background Picker */}
                <div className="space-y-1.5 text-xs">
                  <span className="font-semibold text-slate-700 dark:text-slate-300 block">
                    {isAr ? 'خلفية الخطة' : 'Plan Theme'}
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    {PLAN_THEMES.map((th) => (
                      <button
                        key={th.id}
                        type="button"
                        onClick={() => setPlanThemeStyle(th.id)}
                        className={`h-8 px-2.5 rounded-xl border text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                          planThemeStyle === th.id
                            ? 'border-sky-600 ring-1 ring-sky-600 text-sky-700 dark:text-sky-300'
                            : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <span className={`w-3 h-3 rounded-full border ${th.swatch}`} />
                        <span>{isAr ? th.labelAr : th.labelEn}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Inline Lectures / Subjects Inside Plan */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 space-y-2.5">
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-200 block">
                    {isAr ? 'المواد والمحاضرات' : 'Subjects & Lectures'}
                  </span>

                  {draftLectures.length > 0 && (
                    <div className="space-y-1.5 max-h-32 overflow-y-auto">
                      {draftLectures.map((dl) => {
                        const dayMeta = WEEKDAYS_LIST.find((w) => w.id === dl.dayOfWeek);
                        return (
                          <div
                            key={dl.tempId}
                            className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                          >
                            <span className="truncate font-semibold text-slate-800 dark:text-slate-200">
                              {dl.subjectName} · {isAr ? dayMeta?.ar : dayMeta?.en} ({dl.startTime}-{dl.endTime})
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setDraftLectures((prev) => prev.filter((x) => x.tempId !== dl.tempId))
                              }
                              className="text-rose-500 cursor-pointer shrink-0"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={draftSubName}
                      onChange={(e) => setDraftSubName(e.target.value)}
                      placeholder={isAr ? 'اسم المادة' : 'Subject'}
                      className="min-h-9 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                    />
                    <select
                      value={draftDow}
                      onChange={(e) => setDraftDow(Number(e.target.value))}
                      className="min-h-9 px-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                    >
                      {WEEKDAYS_LIST.map((d) => (
                        <option key={d.id} value={d.id}>
                          {isAr ? d.ar : d.en}
                        </option>
                      ))}
                    </select>
                    <input
                      type="time"
                      value={draftStartTime}
                      onChange={(e) => setDraftStartTime(e.target.value)}
                      className="min-h-9 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                    />
                    <input
                      type="time"
                      value={draftEndTime}
                      onChange={(e) => setDraftEndTime(e.target.value)}
                      className="min-h-9 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                    />
                    <input
                      type="text"
                      value={draftRoom}
                      onChange={(e) => setDraftRoom(e.target.value)}
                      placeholder={isAr ? 'القاعة' : 'Room'}
                      className="min-h-9 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                    />
                    <input
                      type="text"
                      value={draftInstructor}
                      onChange={(e) => setDraftInstructor(e.target.value)}
                      placeholder={isAr ? 'الدكتور / المعيد' : 'Instructor'}
                      className="min-h-9 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={handleAddDraftLecture}
                    className="w-full min-h-9 rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50/70 dark:bg-sky-950/30 text-sky-700 dark:text-sky-300 text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{isAr ? 'إضافة محاضرة' : 'Add Lecture'}</span>
                  </button>
                </div>

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setAddStep('choice')}
                    className="min-h-10 px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium cursor-pointer"
                  >
                    {isAr ? 'رجوع' : 'Back'}
                  </button>
                  <button
                    type="submit"
                    disabled={planBusy}
                    className="min-h-10 px-5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                  >
                    {isAr ? 'حفظ الخطة' : 'Save Plan'}
                  </button>
                </div>
              </form>
            )}
          </div>
        )}

        {/* OPTION 2: Add Event / Exam / Assignment / Occasion */}
        {addStep === 'item' && (
          <form onSubmit={(e) => void handleSaveItemForm(e)} className="space-y-3.5">
            <div className="grid grid-cols-4 gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
              {(
                [
                  { id: 'exam', label: isAr ? 'اختبار' : 'Exam' },
                  { id: 'assignment', label: isAr ? 'تكليف' : 'Task' },
                  { id: 'occasion', label: isAr ? 'مناسبة' : 'Occasion' },
                  { id: 'event', label: isAr ? 'نشاط' : 'Activity' },
                ] as const
              ).map((kindOpt) => (
                <button
                  key={kindOpt.id}
                  type="button"
                  onClick={() => {
                    setItemType(kindOpt.id);
                    if (kindOpt.id === 'occasion' && itemBgPattern === 'calm_exam') {
                      setItemBgPattern('lanterns');
                    } else if (kindOpt.id === 'exam') {
                      setItemBgPattern('calm_exam');
                    }
                  }}
                  className={`min-h-9 rounded-lg text-xs font-semibold cursor-pointer ${
                    itemType === kindOpt.id
                      ? 'bg-white dark:bg-slate-900 text-sky-700 dark:text-sky-400 shadow-xs'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {kindOpt.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="space-y-1 text-xs block">
                <span className="font-semibold text-slate-700 dark:text-slate-300 block">
                  {isAr ? 'العنوان' : 'Title'}
                </span>
                <input
                  type="text"
                  required
                  value={itemTitle}
                  onChange={(e) => setItemTitle(e.target.value)}
                  placeholder={isAr ? 'العنوان...' : 'Title'}
                  className="w-full min-h-10 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                />
              </label>

              <label className="space-y-1 text-xs block">
                <span className="font-semibold text-slate-700 dark:text-slate-300 block">
                  {isAr ? 'المادة (اختياري)' : 'Subject (optional)'}
                </span>
                <select
                  value={itemSubjectId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setItemSubjectId(id);
                    const sub = subjects.find((s) => s.id === id);
                    if (sub && !itemTitle) setItemTitle(sub.name);
                  }}
                  className="w-full min-h-10 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                >
                  <option value="">{isAr ? 'عام' : 'General'}</option>
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1 text-xs block">
                <span className="font-semibold text-slate-700 dark:text-slate-300 block">
                  {isAr ? 'من تاريخ' : 'Start Date'}
                </span>
                <input
                  type="date"
                  required
                  value={itemStartDate}
                  onChange={(e) => setItemStartDate(e.target.value)}
                  className="w-full min-h-10 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                />
              </label>

              <label className="space-y-1 text-xs block">
                <span className="font-semibold text-slate-700 dark:text-slate-300 block">
                  {isAr ? 'إلى تاريخ (اختياري)' : 'End Date (optional)'}
                </span>
                <input
                  type="date"
                  value={itemEndDate}
                  min={itemStartDate}
                  onChange={(e) => setItemEndDate(e.target.value)}
                  className="w-full min-h-10 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1 text-xs block">
                <span className="font-semibold text-slate-700 dark:text-slate-300 block">
                  {isAr ? 'الوقت' : 'Time'}
                </span>
                <input
                  type="time"
                  value={itemTime}
                  onChange={(e) => setItemTime(e.target.value)}
                  className="w-full min-h-10 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                />
              </label>

              {itemType !== 'exam' && itemType !== 'assignment' && (
                <label className="min-h-10 mt-5 px-3 py-2 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/20 flex items-center gap-2 text-xs font-semibold text-emerald-800 dark:text-emerald-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={itemIsHoliday}
                    onChange={(e) => setItemIsHoliday(e.target.checked)}
                    className="w-4 h-4 accent-emerald-600"
                  />
                  <span>{isAr ? 'إجازة' : 'Holiday'}</span>
                </label>
              )}
            </div>

            {/* Expressive Timeline Background Pattern Selector */}
            <div className="space-y-1.5 text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-300 block">
                {isAr ? 'شكل خلفية الفترة الزمنية' : 'Period Background'}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {EVENT_PATTERNS.map((pat) => (
                  <button
                    key={pat.id}
                    type="button"
                    onClick={() => setItemBgPattern(pat.id)}
                    className={`h-8 px-2.5 rounded-xl border text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                      itemBgPattern === pat.id
                        ? 'border-sky-600 ring-1 ring-sky-600 text-sky-700 dark:text-sky-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <span className={`w-3 h-3 rounded-full border ${pat.previewClass}`} />
                    <span>{isAr ? pat.labelAr : pat.labelEn}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              {!editingExamId && !editingTaskId && (
                <button
                  type="button"
                  onClick={() => setAddStep('choice')}
                  className="min-h-10 px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium cursor-pointer"
                >
                  {isAr ? 'رجوع' : 'Back'}
                </button>
              )}
              <button
                type="submit"
                className="min-h-10 px-5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold cursor-pointer"
              >
                {isAr ? 'حفظ' : 'Save'}
              </button>
            </div>
          </form>
        )}

        {/* Single Lecture Quick Edit */}
        {addStep === 'lecture_edit' && (
          <form onSubmit={(e) => void handleSaveSingleLectureEdit(e)} className="space-y-3">
            <div className="grid grid-cols-2 gap-2.5">
              <input
                type="text"
                required
                value={lecSubjectName}
                onChange={(e) => setLecSubjectName(e.target.value)}
                placeholder={isAr ? 'اسم المادة' : 'Subject'}
                className="min-h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
              />
              <select
                value={lecDayOfWeek}
                onChange={(e) => setLecDayOfWeek(Number(e.target.value))}
                className="min-h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              >
                {WEEKDAYS_LIST.map((d) => (
                  <option key={d.id} value={d.id}>
                    {isAr ? d.ar : d.en}
                  </option>
                ))}
              </select>
              <input
                type="time"
                value={lecStartTime}
                onChange={(e) => setLecStartTime(e.target.value)}
                className="min-h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
              />
              <input
                type="time"
                value={lecEndTime}
                onChange={(e) => setLecEndTime(e.target.value)}
                className="min-h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
              />
              <input
                type="text"
                value={lecRoom}
                onChange={(e) => setLecRoom(e.target.value)}
                placeholder={isAr ? 'القاعة' : 'Room'}
                className="min-h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
              />
              <input
                type="text"
                value={lecInstructor}
                onChange={(e) => setLecInstructor(e.target.value)}
                placeholder={isAr ? 'الدكتور' : 'Instructor'}
                className="min-h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
              />
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              {editingLectureId ? (
                <button
                  type="button"
                  onClick={async () => {
                    await onDeleteLecture(editingLectureId);
                    setShowAddSheet(false);
                  }}
                  className="min-h-10 px-3 rounded-xl border border-rose-200 dark:border-rose-800 text-rose-600 text-xs font-semibold cursor-pointer"
                >
                  {isAr ? 'حذف' : 'Delete'}
                </button>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddSheet(false)}
                  className="min-h-10 px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium cursor-pointer"
                >
                  {isAr ? 'إلغاء' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="min-h-10 px-5 rounded-xl bg-sky-600 text-white text-xs font-semibold cursor-pointer"
                >
                  {isAr ? 'حفظ' : 'Save'}
                </button>
              </div>
            </div>
          </form>
        )}
      </BottomSheet>
    </div>
  );
};
