import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Filter,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  DEFAULT_TASK_FILTERS,
  filterAndSortTasks,
  groupTasksIntoSections,
  type ParsedQuickTask,
  type TaskFilterState,
  type TaskSortBy,
  type TaskStatusFilter,
} from '../../core/plannerLogic.ts';
import { QuickAddTaskBar } from './QuickAddTaskBar.tsx';
import { TaskCard } from './TaskCard.tsx';
import type { TaskSubtaskItem, TimelineEvent } from './types.ts';

const FILTERS_STORAGE_KEY = 'smax_tasks_filters_v1';

function loadSavedFilters(): TaskFilterState {
  try {
    const raw = localStorage.getItem(FILTERS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_TASK_FILTERS };
    const parsed = JSON.parse(raw) as Partial<TaskFilterState>;
    return {
      subject: typeof parsed.subject === 'string' ? parsed.subject : 'all',
      type:
        parsed.type === 'assignment' ||
        parsed.type === 'exam' ||
        parsed.type === 'activity' ||
        parsed.type === 'occasion'
          ? parsed.type
          : 'all',
      priority:
        parsed.priority === 'high' || parsed.priority === 'medium' || parsed.priority === 'low'
          ? parsed.priority
          : 'all',
      status:
        parsed.status === 'active' || parsed.status === 'overdue' || parsed.status === 'completed'
          ? parsed.status
          : 'all',
      sortBy:
        parsed.sortBy === 'priority' || parsed.sortBy === 'subject' ? parsed.sortBy : 'date',
      searchQuery: '',
    };
  } catch {
    return { ...DEFAULT_TASK_FILTERS };
  }
}

interface TasksBoardProps {
  events: TimelineEvent[];
  todayISO: string;
  knownSubjects: string[];
  onQuickAdd: (parsed: ParsedQuickTask) => void;
  onOpenFullForm: (prefill?: Partial<ParsedQuickTask>) => void;
  onToggleComplete: (id: string) => void;
  onSnooze: (id: string, targetDateIso: string) => void;
  onEdit: (ev: TimelineEvent) => void;
  onDelete: (ev: TimelineEvent) => void;
  onUpdateSubtasks: (id: string, nextSubtasks: TaskSubtaskItem[]) => void;
  onBulkComplete: (ids: string[]) => void;
  onBulkDelete: (ids: string[]) => void;
  onBulkChangeSubject: (ids: string[], subjectName: string) => void;
  onStartFocus?: () => void;
}

export const TasksBoard: React.FC<TasksBoardProps> = ({
  events,
  todayISO,
  knownSubjects,
  onQuickAdd,
  onOpenFullForm,
  onToggleComplete,
  onSnooze,
  onEdit,
  onDelete,
  onUpdateSubtasks,
  onBulkComplete,
  onBulkDelete,
  onBulkChangeSubject,
  onStartFocus,
}) => {
  const [filters, setFilters] = useState<TaskFilterState>(() => loadSavedFilters());
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkSubject, setBulkSubject] = useState('');
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({
    completed: true,
  });

  useEffect(() => {
    try {
      const toPersist: TaskFilterState = { ...filters, searchQuery: '' };
      localStorage.setItem(FILTERS_STORAGE_KEY, JSON.stringify(toPersist));
    } catch {
      // ignore storage restrictions
    }
  }, [filters]);

  const subjectOptions = useMemo(() => {
    const set = new Set<string>();
    for (const s of knownSubjects) if (s.trim()) set.add(s.trim());
    for (const ev of events) if (ev.subjectName?.trim()) set.add(ev.subjectName.trim());
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'ar'));
  }, [knownSubjects, events]);

  const filtered = useMemo(
    () => filterAndSortTasks(events, filters, todayISO),
    [events, filters, todayISO]
  );

  const sections = useMemo(() => groupTasksIntoSections(filtered, todayISO), [filtered, todayISO]);

  const hasActiveFilters =
    filters.subject !== 'all' ||
    filters.type !== 'all' ||
    filters.priority !== 'all' ||
    filters.status !== 'all' ||
    filters.searchQuery.trim().length > 0;

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const exitSelection = () => {
    setSelectionMode(false);
    setSelectedIds(new Set());
  };

  const toggleSection = (key: string) => {
    setCollapsed((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const sectionDefs: Array<{
    key: 'overdue' | 'today' | 'upcoming' | 'completed';
    title: string;
    items: TimelineEvent[];
    accentClass: string;
    headerClass: string;
    icon?: React.ReactNode;
  }> = [
    {
      key: 'overdue',
      title: 'متأخرة',
      items: sections.overdue,
      accentClass: 'text-rose-700 dark:text-rose-300',
      headerClass: 'bg-rose-50 dark:bg-rose-950/35 border-rose-200 dark:border-rose-900/60',
      icon: <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400" aria-hidden="true" />,
    },
    {
      key: 'today',
      title: 'اليوم',
      items: sections.today,
      accentClass: 'text-sky-800 dark:text-sky-300',
      headerClass: 'bg-sky-50/70 dark:bg-sky-950/30 border-sky-200/80 dark:border-sky-900/50',
    },
    {
      key: 'upcoming',
      title: 'قادمة',
      items: sections.upcoming,
      accentClass: 'text-slate-800 dark:text-slate-200',
      headerClass: 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700',
    },
    {
      key: 'completed',
      title: 'مكتملة',
      items: sections.completed,
      accentClass: 'text-emerald-800 dark:text-emerald-300',
      headerClass: 'bg-emerald-50/60 dark:bg-emerald-950/25 border-emerald-200/70 dark:border-emerald-900/50',
    },
  ];

  const isCompletelyEmpty = filtered.length === 0;

  return (
    <div className="space-y-3">
      {/* 1.3 Quick Single-Line Add */}
      <QuickAddTaskBar
        todayISO={todayISO}
        knownSubjects={subjectOptions}
        onConfirmQuickAdd={onQuickAdd}
        onOpenFullForm={onOpenFullForm}
      />

      {/* 1.2 Search, Filter & Multi-Select Toolbar */}
      <div className="space-y-2">
        <div className="flex items-center gap-1.5">
          <div className="relative flex-1">
            <Search
              className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={filters.searchQuery}
              onChange={(e) => setFilters((prev) => ({ ...prev, searchQuery: e.target.value }))}
              placeholder="ابحث في المهام (بدون همزات أو تشكيل)..."
              aria-label="بحث في المهام"
              className="w-full min-h-11 pr-9 pl-8 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            />
            {filters.searchQuery && (
              <button
                type="button"
                aria-label="مسح نص البحث"
                onClick={() => setFilters((prev) => ({ ...prev, searchQuery: '' }))}
                className="absolute left-1 top-1/2 -translate-y-1/2 min-w-9 min-h-9 flex items-center justify-center text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setFiltersOpen((v) => !v)}
            aria-label="مرشّحات وترتيب المهام"
            aria-expanded={filtersOpen}
            className={`min-h-11 px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer ${
              hasActiveFilters || filtersOpen
                ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200'
            }`}
          >
            <Filter className="w-4 h-4" />
            <span className="hidden sm:inline">تصفية</span>
          </button>

          <button
            type="button"
            onClick={() => (selectionMode ? exitSelection() : setSelectionMode(true))}
            aria-label={selectionMode ? 'إلغاء التحديد المتعدد' : 'تحديد متعدد للمهام'}
            className={`min-h-11 px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer ${
              selectionMode
                ? 'border-blue-600 bg-blue-600 text-white'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200'
            }`}
          >
            <CheckSquare className="w-4 h-4" />
            <span className="hidden sm:inline">{selectionMode ? 'تم' : 'تحديد'}</span>
          </button>
        </div>

        {filtersOpen && (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 space-y-2.5 text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <label className="space-y-1">
                <span className="text-[10.5px] font-semibold text-slate-500 dark:text-slate-400">
                  المادة
                </span>
                <select
                  value={filters.subject}
                  onChange={(e) => setFilters((prev) => ({ ...prev, subject: e.target.value }))}
                  className="w-full min-h-10 px-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                >
                  <option value="all">الكل</option>
                  {subjectOptions.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[10.5px] font-semibold text-slate-500 dark:text-slate-400">
                  النوع
                </span>
                <select
                  value={filters.type}
                  onChange={(e) =>
                    setFilters((prev) => ({
                      ...prev,
                      type: e.target.value as TaskFilterState['type'],
                    }))
                  }
                  className="w-full min-h-10 px-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                >
                  <option value="all">الكل</option>
                  <option value="assignment">مهمة</option>
                  <option value="exam">اختبار</option>
                  <option value="activity">نشاط</option>
                  <option value="occasion">مناسبة</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[10.5px] font-semibold text-slate-500 dark:text-slate-400">
                  الأولوية
                </span>
                <select
                  value={filters.priority}
                  onChange={(e) =>
                    setFilters((prev) => ({
                      ...prev,
                      priority: e.target.value as TaskFilterState['priority'],
                    }))
                  }
                  className="w-full min-h-10 px-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                >
                  <option value="all">الكل</option>
                  <option value="high">عالية</option>
                  <option value="medium">متوسطة</option>
                  <option value="low">منخفضة</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[10.5px] font-semibold text-slate-500 dark:text-slate-400">
                  الحالة
                </span>
                <select
                  value={filters.status}
                  onChange={(e) =>
                    setFilters((prev) => ({
                      ...prev,
                      status: e.target.value as TaskStatusFilter,
                    }))
                  }
                  className="w-full min-h-10 px-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                >
                  <option value="all">الكل</option>
                  <option value="active">نشطة</option>
                  <option value="overdue">متأخرة</option>
                  <option value="completed">مكتملة</option>
                </select>
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  الترتيب:
                </span>
                {(
                  [
                    { id: 'date', label: 'الموعد' },
                    { id: 'priority', label: 'الأولوية' },
                    { id: 'subject', label: 'المادة' },
                  ] as Array<{ id: TaskSortBy; label: string }>
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setFilters((prev) => ({ ...prev, sortBy: opt.id }))}
                    className={`min-h-9 px-3 rounded-lg text-[11px] font-semibold cursor-pointer ${
                      filters.sortBy === opt.id
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={() => setFilters({ ...DEFAULT_TASK_FILTERS })}
                  className="min-h-9 px-2.5 rounded-lg text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                >
                  إعادة ضبط
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* 1.7 Multi-Select Bulk Action Bar */}
      {selectionMode && (
        <div className="rounded-2xl border border-blue-200 dark:border-blue-800 bg-blue-50/90 dark:bg-blue-950/40 p-2.5 space-y-2 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-blue-900 dark:text-blue-200 tabular-nums">
              محدد: {selectedIds.size}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  if (selectedIds.size === filtered.length) setSelectedIds(new Set());
                  else setSelectedIds(new Set(filtered.map((e) => e.id)));
                }}
                className="min-h-9 px-2.5 rounded-lg bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 font-semibold text-blue-700 dark:text-blue-300 cursor-pointer"
              >
                {selectedIds.size === filtered.length ? 'إلغاء الكل' : 'تحديد الكل'}
              </button>
              <button
                type="button"
                onClick={exitSelection}
                aria-label="إغلاق شريط التحديد"
                className="min-w-9 min-h-9 rounded-lg text-blue-700 dark:text-blue-300 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {selectedIds.size > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  onBulkComplete(Array.from(selectedIds));
                  exitSelection();
                }}
                className="min-h-10 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>إكمال</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onBulkDelete(Array.from(selectedIds));
                  exitSelection();
                }}
                className="min-h-10 px-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>حذف</span>
              </button>

              <div className="flex items-center gap-1 flex-1 min-w-[170px]">
                <input
                  type="text"
                  list="smax-bulk-subjects"
                  value={bulkSubject}
                  onChange={(e) => setBulkSubject(e.target.value)}
                  placeholder="تغيير المادة..."
                  aria-label="اسم المادة الجديدة للمهام المحددة"
                  className="flex-1 min-h-10 px-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs outline-none"
                />
                <button
                  type="button"
                  disabled={!bulkSubject.trim()}
                  onClick={() => {
                    if (!bulkSubject.trim()) return;
                    onBulkChangeSubject(Array.from(selectedIds), bulkSubject.trim());
                    setBulkSubject('');
                    exitSelection();
                  }}
                  className="min-h-10 px-3 rounded-xl bg-blue-600 text-white font-bold disabled:opacity-50 cursor-pointer"
                >
                  تطبيق
                </button>
              </div>
              <datalist id="smax-bulk-subjects">
                {subjectOptions.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </div>
          )}
        </div>
      )}

      {/* 1.9 Helpful Empty State */}
      {isCompletelyEmpty ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/50 p-6 text-center space-y-3">
          <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
            {hasActiveFilters
              ? 'لا نتائج مطابقة'
              : 'لا مهام حالياً'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {hasActiveFilters ? (
              <button
                type="button"
                onClick={() => setFilters({ ...DEFAULT_TASK_FILTERS })}
                className="min-h-11 px-4 rounded-xl bg-blue-600 text-white text-xs font-bold cursor-pointer"
              >
                مسح المرشّحات
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => onOpenFullForm()}
                  className="min-h-11 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>إضافة مهمة</span>
                </button>
                {onStartFocus && (
                  <button
                    type="button"
                    onClick={onStartFocus}
                    className="min-h-11 px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4 text-sky-600" />
                    <span>ابدأ جلسة تركيز</span>
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {sectionDefs.map((sec) => {
            if (sec.items.length === 0 && sec.key !== 'today') return null;
            const isCollapsed = Boolean(collapsed[sec.key]);
            return (
              <section key={sec.key} aria-label={`${sec.title} (${sec.items.length})`} className="space-y-2">
                <button
                  type="button"
                  onClick={() => toggleSection(sec.key)}
                  aria-expanded={!isCollapsed}
                  className={`w-full min-h-11 px-3 rounded-xl border flex items-center justify-between gap-2 text-xs font-bold cursor-pointer ${sec.headerClass}`}
                >
                  <span className={`inline-flex items-center gap-1.5 ${sec.accentClass}`}>
                    {sec.icon}
                    <span>{sec.title}</span>
                    <span className="tabular-nums opacity-80">({sec.items.length})</span>
                  </span>
                  {isCollapsed ? (
                    <ChevronDown className="w-4 h-4 text-slate-500" aria-hidden="true" />
                  ) : (
                    <ChevronUp className="w-4 h-4 text-slate-500" aria-hidden="true" />
                  )}
                </button>

                {!isCollapsed && (
                  sec.items.length === 0 && sec.key === 'today' ? (
                    <div className="rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 p-4 text-center space-y-2">
                      <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                        لا مهام اليوم، أضف مهمة أو ابدأ جلسة تركيز
                      </p>
                      <div className="flex flex-wrap items-center justify-center gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenFullForm()}
                          className="min-h-10 px-3.5 rounded-xl bg-blue-600 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>مهمة جديدة</span>
                        </button>
                        {onStartFocus && (
                          <button
                            type="button"
                            onClick={onStartFocus}
                            className="min-h-10 px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-semibold cursor-pointer"
                          >
                            جلسة تركيز
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {sec.items.map((ev) => (
                        <TaskCard
                          key={ev.id}
                          event={ev}
                          todayISO={todayISO}
                          selectionMode={selectionMode}
                          selected={selectedIds.has(ev.id)}
                          onToggleSelect={toggleSelect}
                          onToggleComplete={onToggleComplete}
                          onSnooze={onSnooze}
                          onEdit={onEdit}
                          onDelete={onDelete}
                          onUpdateSubtasks={onUpdateSubtasks}
                        />
                      ))}
                    </div>
                  )
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
};
