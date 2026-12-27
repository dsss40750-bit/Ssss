import React, { useMemo, useState } from 'react';
import { Calendar, Check, Clock, CornerDownLeft, Plus, SlidersHorizontal, Tag } from 'lucide-react';
import {
  getRelativeDueLabel,
  getSubjectColor,
  parseQuickTaskInput,
  type ParsedQuickTask,
} from '../../core/plannerLogic.ts';
import type { TimelineEvent } from './types.ts';

interface QuickAddTaskBarProps {
  todayISO: string;
  knownSubjects: string[];
  onConfirmQuickAdd: (parsed: ParsedQuickTask) => void;
  onOpenFullForm: (prefill?: Partial<ParsedQuickTask>) => void;
}

const TYPE_LABEL_AR: Record<TimelineEvent['type'], string> = {
  assignment: 'مهمة',
  exam: 'اختبار',
  activity: 'نشاط',
  occasion: 'مناسبة',
};

export const QuickAddTaskBar: React.FC<QuickAddTaskBarProps> = React.memo(({
  todayISO,
  knownSubjects,
  onConfirmQuickAdd,
  onOpenFullForm,
}) => {
  const [text, setText] = useState('');
  const [focused, setFocused] = useState(false);

  const parsed = useMemo(
    () => parseQuickTaskInput(text, { todayIso: todayISO, knownSubjects }),
    [text, todayISO, knownSubjects]
  );

  const showPreview = text.trim().length > 0;
  const subColor = parsed.subjectName ? getSubjectColor(parsed.subjectName) : null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    if (parsed.confidence === 'low' && text.trim().length < 3) {
      onOpenFullForm(parsed);
      return;
    }
    onConfirmQuickAdd(parsed);
    setText('');
  };

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 space-y-2 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
      <form onSubmit={handleSubmit} className="flex items-center gap-1.5">
        <div
          className={`flex-1 flex items-center gap-2 rounded-xl border px-3 transition-colors ${
            focused
              ? 'border-blue-500 bg-white dark:bg-slate-950 ring-2 ring-blue-500/15'
              : 'border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/60'
          }`}
        >
          <Plus className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
          <input
            type="text"
            value={text}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onChange={(e) => setText(e.target.value)}
            placeholder="مهمة جديدة..."
            aria-label="إضافة سريعة لمهمة أو اختبار بسطر واحد"
            className="w-full min-h-11 bg-transparent text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none"
          />
        </div>

        <button
          type="button"
          onClick={() => onOpenFullForm(showPreview ? parsed : undefined)}
          aria-label="فتح النموذج الكامل"
          title="فتح النموذج الكامل"
          className="min-w-11 min-h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center justify-center shrink-0 cursor-pointer"
        >
          <SlidersHorizontal className="w-4 h-4" />
        </button>
      </form>

      {showPreview && (
        <div
          aria-live="polite"
          className="rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/90 dark:bg-slate-800/70 p-2.5 space-y-2 text-xs"
        >
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-bold text-slate-900 dark:text-slate-100" dir="auto">
              {parsed.title}
            </span>
            <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
            <span className="text-[11px] font-semibold text-blue-700 dark:text-blue-300">
              {TYPE_LABEL_AR[parsed.type]}
            </span>
            {parsed.subjectName && subColor && (
              <>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                <span className={`inline-flex items-center gap-1 text-[11px] font-semibold ${subColor.text}`}>
                  <Tag className="w-3 h-3" aria-hidden="true" />
                  <span>{parsed.subjectName}</span>
                </span>
              </>
            )}
            <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
            <span className="inline-flex items-center gap-1 text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
              <Calendar className="w-3 h-3" aria-hidden="true" />
              <span>
                {getRelativeDueLabel(parsed.startDate, todayISO)} ({parsed.startDate})
              </span>
            </span>
            {parsed.time && (
              <>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                <span className="inline-flex items-center gap-1 text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
                  <Clock className="w-3 h-3" aria-hidden="true" />
                  <span dir="ltr">{parsed.time}</span>
                </span>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <span className="text-[10.5px] text-slate-500 dark:text-slate-400">
              {parsed.confidence === 'low'
                ? 'بلا موعد'
                : 'معاينة'}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onOpenFullForm(parsed)}
                className="min-h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-600 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
              >
                تعديل بالتفصيل
              </button>
              <button
                type="button"
                onClick={() => {
                  onConfirmQuickAdd(parsed);
                  setText('');
                }}
                className="min-h-9 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                <span>تأكيد وإضافة</span>
                <CornerDownLeft className="w-3 h-3 opacity-80 hidden sm:inline" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
});
