import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  CalendarClock,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Clock,
  Flag,
  Pencil,
  Plus,
  Repeat,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import {
  addDaysLocalIso,
  getRelativeDueLabel,
  getSubjectColor,
  getSubtaskProgress,
} from '../../core/plannerLogic.ts';
import type { TaskSubtaskItem, TimelineEvent } from './types.ts';

interface TaskCardProps {
  event: TimelineEvent;
  todayISO: string;
  selectionMode: boolean;
  selected: boolean;
  onToggleSelect: (id: string) => void;
  onToggleComplete: (id: string) => void;
  onSnooze: (id: string, targetDateIso: string) => void;
  onEdit: (ev: TimelineEvent) => void;
  onDelete: (ev: TimelineEvent) => void;
  onUpdateSubtasks: (id: string, nextSubtasks: TaskSubtaskItem[]) => void;
}

const TYPE_META: Record<TimelineEvent['type'], { label: string; colorClass: string }> = {
  assignment: { label: 'مهمة', colorClass: 'text-sky-700 dark:text-sky-300' },
  exam: { label: 'اختبار', colorClass: 'text-rose-700 dark:text-rose-300' },
  activity: { label: 'نشاط', colorClass: 'text-violet-700 dark:text-violet-300' },
  occasion: { label: 'مناسبة', colorClass: 'text-emerald-700 dark:text-emerald-300' },
};

const PRIORITY_META: Record<'high' | 'medium' | 'low', { label: string; cls: string }> = {
  high: { label: 'عالية', cls: 'text-rose-700 dark:text-rose-300' },
  medium: { label: 'متوسطة', cls: 'text-amber-700 dark:text-amber-300' },
  low: { label: 'منخفضة', cls: 'text-slate-500 dark:text-slate-400' },
};

export const TaskCard: React.FC<TaskCardProps> = React.memo(({
  event,
  todayISO,
  selectionMode,
  selected,
  onToggleSelect,
  onToggleComplete,
  onSnooze,
  onEdit,
  onDelete,
  onUpdateSubtasks,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [snoozeOpen, setSnoozeOpen] = useState(false);
  const [customDate, setCustomDate] = useState(event.startDate || todayISO);
  const [newSubtask, setNewSubtask] = useState('');
  const [swipeX, setSwipeX] = useState(0);
  const touchStartRef = useRef<{ x: number; y: number; active: boolean } | null>(null);

  const subtasks = event.subtasks ?? [];
  const subProgress = getSubtaskProgress(subtasks);
  const isOverdue = !event.completed && Boolean(event.startDate) && event.startDate < todayISO;
  const relLabel = getRelativeDueLabel(event.startDate, todayISO);
  const subjectStyle = event.subjectName ? getSubjectColor(event.subjectName) : null;
  const typeMeta = TYPE_META[event.type];
  const priority = event.priority || 'medium';
  const priorityMeta = PRIORITY_META[priority];
  const timeStr = event.examTime || event.scheduledTime;

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (selectionMode) return;
    const t = e.touches[0];
    if (!t) return;
    touchStartRef.current = { x: t.clientX, y: t.clientY, active: true };
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = touchStartRef.current;
    if (!start || !start.active) return;
    const t = e.touches[0];
    if (!t) return;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dy) > Math.abs(dx) * 1.15 && Math.abs(dx) < 16) {
      start.active = false;
      setSwipeX(0);
      return;
    }
    if (Math.abs(dx) > 8) {
      setSwipeX(Math.max(-96, Math.min(96, dx)));
    }
  };

  const handleTouchEnd = () => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start) return;
    if (swipeX >= 68) {
      onToggleComplete(event.id);
    } else if (swipeX <= -68) {
      onDelete(event);
    }
    setSwipeX(0);
  };

  const handleAddSubtask = () => {
    const clean = newSubtask.trim();
    if (!clean) return;
    onUpdateSubtasks(event.id, [
      ...subtasks,
      { id: `sub-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, title: clean, completed: false },
    ]);
    setNewSubtask('');
  };

  const handleToggleSubtask = (subId: string) => {
    const next = subtasks.map((s) => (s.id === subId ? { ...s, completed: !s.completed } : s));
    onUpdateSubtasks(event.id, next);
  };

  const handleDeleteSubtask = (subId: string) => {
    onUpdateSubtasks(
      event.id,
      subtasks.filter((s) => s.id !== subId)
    );
  };

  return (
    <div className="relative overflow-hidden rounded-2xl">
      {/* Subtle swipe feedback layer */}
      {swipeX !== 0 && (
        <div
          aria-hidden="true"
          className={`absolute inset-0 flex items-center justify-between px-4 text-xs font-bold text-white ${
            swipeX > 0 ? 'bg-emerald-600' : 'bg-rose-600'
          }`}
        >
          <span>{swipeX > 0 ? (event.completed ? 'إعادة فتح' : 'إكمال') : ''}</span>
          <span>{swipeX < 0 ? 'حذف' : ''}</span>
        </div>
      )}

      <div
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        style={swipeX ? { transform: `translateX(${swipeX}px)` } : undefined}
        className={`relative rounded-2xl border p-3 transition-transform duration-150 ${
          selected
            ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/35'
            : isOverdue
              ? 'border-rose-200 dark:border-rose-900/70 bg-rose-50/55 dark:bg-rose-950/20'
              : 'border-slate-200/85 dark:border-slate-800 bg-white dark:bg-slate-900'
        }`}
      >
        <div className="flex items-start gap-2.5">
          {selectionMode ? (
            <button
              type="button"
              onClick={() => onToggleSelect(event.id)}
              aria-label={selected ? `إلغاء تحديد ${event.title}` : `تحديد ${event.title}`}
              className="min-w-11 min-h-11 -m-1.5 flex items-center justify-center text-blue-600 dark:text-blue-400 shrink-0 cursor-pointer"
            >
              {selected ? <CheckSquare className="w-5 h-5" /> : <Square className="w-5 h-5 text-slate-400" />}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onToggleComplete(event.id)}
              aria-label={event.completed ? `إعادة فتح ${event.title}` : `إكمال ${event.title}`}
              className="min-w-11 min-h-11 -m-1.5 flex items-center justify-center shrink-0 cursor-pointer"
            >
              <span
                className={`w-5 h-5 rounded-md border flex items-center justify-center transition-colors ${
                  event.completed
                    ? 'bg-emerald-600 border-emerald-600 text-white'
                    : isOverdue
                      ? 'border-rose-400 dark:border-rose-500 hover:bg-rose-100 dark:hover:bg-rose-950/40'
                      : 'border-slate-300 dark:border-slate-600 hover:border-blue-500'
                }`}
              >
                {event.completed && <Check className="w-3.5 h-3.5" aria-hidden="true" />}
              </span>
            </button>
          )}

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-start justify-between gap-2">
              <p
                dir="auto"
                className={`text-sm font-semibold leading-snug break-words ${
                  event.completed
                    ? 'line-through text-slate-400 dark:text-slate-500'
                    : 'text-slate-900 dark:text-slate-100'
                }`}
              >
                {event.title}
              </p>

              {event.recurrence && event.recurrence !== 'none' && (
                <span
                  className="inline-flex items-center gap-0.5 text-[10.5px] font-medium text-indigo-700 dark:text-indigo-300 shrink-0"
                  title={event.recurrence === 'daily' ? 'مهمة يومية متكررة' : 'مهمة أسبوعية متكررة'}
                >
                  <Repeat className="w-3 h-3" aria-hidden="true" />
                  <span>{event.recurrence === 'daily' ? 'يومي' : 'أسبوعي'}</span>
                </span>
              )}
            </div>

            {/* Clean unboxed inline metadata (no pill sandwich) */}
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-600 dark:text-slate-400">
              {event.subjectName && subjectStyle && (
                <span className={`inline-flex items-center gap-1 font-semibold ${subjectStyle.text}`}>
                  <span
                    aria-hidden="true"
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: subjectStyle.hex }}
                  />
                  <span>{event.subjectName}</span>
                </span>
              )}

              <span className={`font-semibold ${typeMeta.colorClass}`}>{typeMeta.label}</span>

              <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>

              <span
                className={`inline-flex items-center gap-1 font-semibold tabular-nums ${
                  isOverdue ? 'text-rose-700 dark:text-rose-300' : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {isOverdue && <AlertCircle className="w-3 h-3" aria-hidden="true" />}
                <span>{relLabel || event.startDate}</span>
              </span>

              {timeStr && (
                <>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                  <span className="inline-flex items-center gap-0.5 tabular-nums" dir="ltr">
                    <Clock className="w-3 h-3" aria-hidden="true" />
                    {timeStr}
                  </span>
                </>
              )}

              {event.estimatedMinutes && (event.type === 'assignment' || event.type === 'activity') && (
                <>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                  <span className="tabular-nums">{event.estimatedMinutes} د</span>
                </>
              )}

              {(event.type === 'assignment' || event.type === 'activity') && (
                <>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                  <span className={`inline-flex items-center gap-0.5 font-medium ${priorityMeta.cls}`}>
                    <Flag className="w-3 h-3" aria-hidden="true" />
                    <span>{priorityMeta.label}</span>
                  </span>
                </>
              )}
            </div>

            {/* Subtask progress bar */}
            {subProgress.total > 0 && (
              <div className="pt-1 space-y-1">
                <div className="flex items-center justify-between text-[10.5px] text-slate-500 dark:text-slate-400 tabular-nums">
                  <span>المهام الفرعية</span>
                  <span>
                    {subProgress.done}/{subProgress.total} ({subProgress.percent}%)
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full transition-all duration-200 ${
                      subProgress.percent === 100 ? 'bg-emerald-600' : 'bg-blue-600'
                    }`}
                    style={{ width: `${subProgress.percent}%` }}
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Action buttons row (>= 44px mobile touch targets) */}
        {!selectionMode && (
          <div className="mt-2 pt-2 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-1">
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              aria-expanded={expanded}
              className="min-h-10 px-2.5 rounded-xl text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1 cursor-pointer"
            >
              {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              <span>
                {subProgress.total > 0 ? `خطوات (${subProgress.done}/${subProgress.total})` : 'خطوات فرعية'}
              </span>
            </button>

            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={() => setSnoozeOpen((v) => !v)}
                aria-label={`تأجيل ${event.title}`}
                aria-expanded={snoozeOpen}
                className="min-w-10 min-h-10 rounded-xl text-slate-500 hover:text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/30 flex items-center justify-center cursor-pointer"
              >
                <CalendarClock className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onEdit(event)}
                aria-label={`تعديل ${event.title}`}
                className="min-w-10 min-h-10 rounded-xl text-slate-500 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/30 flex items-center justify-center cursor-pointer"
              >
                <Pencil className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onDelete(event)}
                aria-label={`حذف ${event.title}`}
                className="min-w-10 min-h-10 rounded-xl text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 flex items-center justify-center cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Quick Snooze Bar */}
        {snoozeOpen && (
          <div className="mt-2 pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  onSnooze(event.id, addDaysLocalIso(todayISO, 1));
                  setSnoozeOpen(false);
                }}
                className="min-h-9 px-3 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-amber-100 dark:hover:bg-amber-950/40 text-slate-700 dark:text-slate-200 font-semibold cursor-pointer"
              >
                غداً
              </button>
              <button
                type="button"
                onClick={() => {
                  onSnooze(event.id, addDaysLocalIso(todayISO, 7));
                  setSnoozeOpen(false);
                }}
                className="min-h-9 px-3 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-amber-100 dark:hover:bg-amber-950/40 text-slate-700 dark:text-slate-200 font-semibold cursor-pointer"
              >
                الأسبوع القادم
              </button>
              <div className="flex items-center gap-1 flex-1 min-w-[165px]">
                <input
                  type="date"
                  value={customDate}
                  onChange={(e) => setCustomDate(e.target.value)}
                  aria-label="تاريخ تأجيل مخصص"
                  className="flex-1 min-h-9 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-[11px] tabular-nums"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (customDate) onSnooze(event.id, customDate);
                    setSnoozeOpen(false);
                  }}
                  className="min-h-9 px-2.5 rounded-lg bg-amber-600 text-white text-[11px] font-bold cursor-pointer"
                >
                  نقل
                </button>
              </div>
              <button
                type="button"
                aria-label="إغلاق خيارات التأجيل"
                onClick={() => setSnoozeOpen(false)}
                className="min-w-9 min-h-9 rounded-lg text-slate-400 hover:text-slate-700 flex items-center justify-center cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Expandable Subtasks Checklist */}
        {expanded && (
          <div className="mt-2 pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
            {subtasks.length > 0 && (
              <ul className="space-y-1">
                {subtasks.map((st) => (
                  <li
                    key={st.id}
                    className="flex items-center gap-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 px-2 py-1"
                  >
                    <button
                      type="button"
                      onClick={() => handleToggleSubtask(st.id)}
                      aria-label={st.completed ? `إلغاء إكمال ${st.title}` : `إكمال ${st.title}`}
                      className="min-w-8 min-h-8 flex items-center justify-center cursor-pointer shrink-0"
                    >
                      <span
                        className={`w-4 h-4 rounded border flex items-center justify-center ${
                          st.completed
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : 'border-slate-300 dark:border-slate-600'
                        }`}
                      >
                        {st.completed && <Check className="w-3 h-3" aria-hidden="true" />}
                      </span>
                    </button>
                    <span
                      dir="auto"
                      className={`flex-1 text-xs ${
                        st.completed
                          ? 'line-through text-slate-400 dark:text-slate-500'
                          : 'text-slate-800 dark:text-slate-200'
                      }`}
                    >
                      {st.title}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDeleteSubtask(st.id)}
                      aria-label={`حذف الخطوة الفرعية ${st.title}`}
                      className="min-w-8 min-h-8 flex items-center justify-center text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={newSubtask}
                onChange={(e) => setNewSubtask(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddSubtask();
                  }
                }}
                placeholder="أضف خطوة فرعية..."
                aria-label="إضافة مهمة فرعية"
                className="flex-1 min-h-10 px-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              />
              <button
                type="button"
                onClick={handleAddSubtask}
                aria-label="حفظ الخطوة الفرعية"
                className="min-h-10 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>إضافة</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
});
