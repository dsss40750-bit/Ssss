import React from 'react';
import { createPortal } from 'react-dom';
import { Calendar, FileText, Palette, Sparkles, Trash2, X } from 'lucide-react';
import { useBackHandler } from '../../core/androidBack.ts';
import { BackgroundPickerPanel } from './BackgroundPicker.tsx';
import {
  DAYS_AR,
  NONE_BG,
  type CardBackground,
  type LectureItem,
  type TaskRecurrence,
  type TaskSubtaskItem,
} from './types.ts';

export type AddSheetMode = 'menu' | 'plan' | 'event' | 'lecture';

interface PlannerFormsSheetProps {
  open: boolean;
  onClose: () => void;
  addMode: AddSheetMode;
  onChangeMode: (mode: AddSheetMode) => void;
  // Plan form
  editingPlanId: string | null;
  planTitle: string;
  setPlanTitle: (v: string) => void;
  planStart: string;
  setPlanStart: (v: string) => void;
  planEnd: string;
  setPlanEnd: (v: string) => void;
  planOffDays: number[];
  setPlanOffDays: React.Dispatch<React.SetStateAction<number[]>>;
  planTheme: 'default' | 'emerald' | 'indigo' | 'amber';
  setPlanTheme: (v: 'default' | 'emerald' | 'indigo' | 'amber') => void;
  planBgOpen: boolean;
  setPlanBgOpen: React.Dispatch<React.SetStateAction<boolean>>;
  planCustomBg: CardBackground;
  setPlanCustomBg: (v: CardBackground) => void;
  planLectures: LectureItem[];
  setPlanLectures: React.Dispatch<React.SetStateAction<LectureItem[]>>;
  onAddLectureToDraft: () => void;
  onSavePlan: () => void;
  onResetPlanForm: () => void;
  // Lecture form
  editingLectureId: string | null;
  lecSubject: string;
  setLecSubject: (v: string) => void;
  lecDay: string;
  setLecDay: (v: string) => void;
  lecStart: string;
  setLecStart: (v: string) => void;
  lecEnd: string;
  setLecEnd: (v: string) => void;
  lecRoom: string;
  setLecRoom: (v: string) => void;
  lecInstructor: string;
  setLecInstructor: (v: string) => void;
  lectureFormNotice: string | null;
  onSaveActivePlanLecture: () => void;
  // Event form
  editingEventId: string | null;
  evType: 'exam' | 'assignment' | 'occasion' | 'activity';
  setEvType: (v: 'exam' | 'assignment' | 'occasion' | 'activity') => void;
  evTitle: string;
  setEvTitle: (v: string) => void;
  evSubject: string;
  setEvSubject: (v: string) => void;
  evStartDate: string;
  setEvStartDate: (v: string) => void;
  evEndDate: string;
  setEvEndDate: (v: string) => void;
  evBgStyle: 'none' | 'ramadan' | 'exams' | 'holiday';
  setEvBgStyle: (v: 'none' | 'ramadan' | 'exams' | 'holiday') => void;
  evBgOpen: boolean;
  setEvBgOpen: React.Dispatch<React.SetStateAction<boolean>>;
  evCustomBg: CardBackground;
  setEvCustomBg: (v: CardBackground) => void;
  evScheduledTime: string;
  setEvScheduledTime: (v: string) => void;
  evEstimatedMinutes: string;
  setEvEstimatedMinutes: (v: string) => void;
  evPriority: 'low' | 'medium' | 'high';
  setEvPriority: (v: 'low' | 'medium' | 'high') => void;
  evExamTime: string;
  setEvExamTime: (v: string) => void;
  evDifficulty: 'easy' | 'medium' | 'hard';
  setEvDifficulty: (v: 'easy' | 'medium' | 'hard') => void;
  evNotes: string;
  setEvNotes: (v: string) => void;
  evRecurrence?: TaskRecurrence;
  setEvRecurrence?: (v: TaskRecurrence) => void;
  evSubtasks?: TaskSubtaskItem[];
  setEvSubtasks?: React.Dispatch<React.SetStateAction<TaskSubtaskItem[]>>;
  knownSubjects?: string[];
  onSaveEvent: () => void;
  onResetEventForm: () => void;
  onOpenAiImport?: () => void;
}

export const PlannerFormsSheet: React.FC<PlannerFormsSheetProps> = (p) => {
  const [newSubtaskText, setNewSubtaskText] = React.useState('');
  useBackHandler(p.open, p.onClose);
  if (!p.open) return null;

  const heading =
    p.addMode === 'menu'
      ? 'إضافة'
      : p.addMode === 'plan'
        ? p.editingPlanId
          ? 'تعديل الخطة'
          : 'خطة جديدة'
        : p.addMode === 'lecture'
          ? p.editingLectureId
            ? 'تعديل المحاضرة'
            : 'إضافة محاضرة'
          : p.editingEventId
            ? 'تعديل الحدث'
            : 'حدث / اختبار / مهمة';

  const addDraftSubtask = () => {
    const clean = newSubtaskText.trim();
    if (!clean || !p.setEvSubtasks) return;
    p.setEvSubtasks((prev) => [
      ...prev,
      { id: `sub-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, title: clean, completed: false },
    ]);
    setNewSubtaskText('');
  };

  const sheet = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={heading}
      className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-end sm:items-center justify-center sm:p-4"
      onClick={p.onClose}
    >
      <div
        className="w-full max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 p-4 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] space-y-3 max-h-[88vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <span className="text-sm font-bold text-slate-900 dark:text-slate-100">{heading}</span>
          <button
            type="button"
            onClick={p.onClose}
            aria-label="إغلاق النافذة"
            className="w-11 h-11 sm:w-9 sm:h-9 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {p.addMode === 'menu' && (
          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => {
                p.onResetPlanForm();
                p.onChangeMode('plan');
              }}
              className="min-h-24 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-col items-center justify-center gap-2 active:scale-95 transition cursor-pointer"
            >
              <Calendar className="w-6 h-6 text-blue-600" />
              <span className="text-xs font-bold">خطة دراسية</span>
            </button>

            <button
              type="button"
              onClick={() => {
                p.onResetEventForm();
                p.onChangeMode('event');
              }}
              className="min-h-24 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-col items-center justify-center gap-2 active:scale-95 transition cursor-pointer"
            >
              <FileText className="w-6 h-6 text-rose-600" />
              <span className="text-xs font-bold">مهمة / اختبار / حدث</span>
            </button>

            {p.onOpenAiImport && (
              <button
                type="button"
                onClick={() => {
                  p.onClose();
                  p.onOpenAiImport?.();
                }}
                className="col-span-2 min-h-11 p-3 rounded-2xl bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 flex items-center justify-center gap-2 text-xs font-bold cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                <span>استيراد خطة بالذكاء الاصطناعي</span>
              </button>
            )}
          </div>
        )}

        {p.addMode === 'plan' && (
          <div className="space-y-2.5 text-xs">
            <input
              type="text"
              value={p.planTitle}
              onChange={(e) => p.setPlanTitle(e.target.value)}
              placeholder="اسم الخطة (مثلاً: المستوى الثاني)"
              aria-label="اسم الخطة"
              className="w-full min-h-11 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            />

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] text-slate-500 block mb-0.5">البداية</label>
                <input
                  type="date"
                  value={p.planStart}
                  onChange={(e) => p.setPlanStart(e.target.value)}
                  className="w-full min-h-10 px-2 rounded-xl bg-slate-100 dark:bg-slate-800 outline-none tabular-nums"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-500 block mb-0.5">النهاية</label>
                <input
                  type="date"
                  value={p.planEnd}
                  onChange={(e) => p.setPlanEnd(e.target.value)}
                  className="w-full min-h-10 px-2 rounded-xl bg-slate-100 dark:bg-slate-800 outline-none tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className="text-[10px] text-slate-500 block mb-1">الإجازة الأسبوعية</label>
              <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5">
                {DAYS_AR.map((d) => {
                  const active = p.planOffDays.includes(d.index);
                  return (
                    <button
                      key={d.index}
                      type="button"
                      onClick={() =>
                        p.setPlanOffDays((prev) =>
                          prev.includes(d.index)
                            ? prev.filter((x) => x !== d.index)
                            : [...prev, d.index]
                        )
                      }
                      className={`min-h-9 px-2 py-1 rounded-lg text-[11px] font-medium transition cursor-pointer whitespace-nowrap text-center ${
                        active
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {d.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => p.setPlanBgOpen((v) => !v)}
                  className="min-h-9 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Palette className="w-3.5 h-3.5 text-blue-600" />
                  <span>إضافة خلفية</span>
                </button>

                <div className="flex items-center gap-1.5">
                  {(
                    [
                      { id: 'default', label: 'افتراضي', color: 'bg-slate-200' },
                      { id: 'emerald', label: 'زمردي', color: 'bg-emerald-400' },
                      { id: 'indigo', label: 'نيلي', color: 'bg-indigo-400' },
                      { id: 'amber', label: 'ذهبي', color: 'bg-amber-400' },
                    ] as const
                  ).map((th) => (
                    <button
                      key={th.id}
                      type="button"
                      aria-label={`سمة ${th.label}`}
                      onClick={() => {
                        p.setPlanTheme(th.id);
                        if (th.id === 'default') p.setPlanCustomBg(NONE_BG);
                        else {
                          const gradMap = {
                            emerald: { id: 'emerald-soft', color: '#059669' },
                            indigo: { id: 'indigo-soft', color: '#4f46e5' },
                            amber: { id: 'amber-soft', color: '#d97706' },
                          } as const;
                          const g = gradMap[th.id];
                          p.setPlanCustomBg({ kind: 'gradient', gradientId: g.id, color: g.color });
                        }
                      }}
                      className={`w-7 h-7 rounded-full ${th.color} cursor-pointer ${
                        p.planTheme === th.id ? 'ring-2 ring-blue-600 ring-offset-1' : ''
                      }`}
                    />
                  ))}
                </div>
              </div>

              {p.planBgOpen && (
                <BackgroundPickerPanel value={p.planCustomBg} onChange={p.setPlanCustomBg} />
              )}
            </div>

            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 space-y-2">
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="text"
                  value={p.lecSubject}
                  onChange={(e) => p.setLecSubject(e.target.value)}
                  placeholder="اسم المادة"
                  aria-label="اسم المادة"
                  className="min-h-9 px-2.5 rounded-lg bg-white dark:bg-slate-800 outline-none"
                />
                <select
                  value={p.lecDay}
                  onChange={(e) => p.setLecDay(e.target.value)}
                  aria-label="يوم المحاضرة"
                  className="min-h-9 px-2 rounded-lg bg-white dark:bg-slate-800 outline-none"
                >
                  {DAYS_AR.map((d) => (
                    <option key={d.index} value={d.label}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="time"
                  value={p.lecStart}
                  onChange={(e) => p.setLecStart(e.target.value)}
                  aria-label="وقت بداية المحاضرة"
                  className="min-h-9 px-2 rounded-lg bg-white dark:bg-slate-800 outline-none tabular-nums"
                />
                <input
                  type="time"
                  value={p.lecEnd}
                  onChange={(e) => p.setLecEnd(e.target.value)}
                  aria-label="وقت نهاية المحاضرة"
                  className="min-h-9 px-2 rounded-lg bg-white dark:bg-slate-800 outline-none tabular-nums"
                />
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="text"
                  value={p.lecRoom}
                  onChange={(e) => p.setLecRoom(e.target.value)}
                  placeholder="القاعة (اختياري)"
                  className="min-h-9 px-2.5 rounded-lg bg-white dark:bg-slate-800 outline-none"
                />
                <input
                  type="text"
                  value={p.lecInstructor}
                  onChange={(e) => p.setLecInstructor(e.target.value)}
                  placeholder="الدكتور / المعيد"
                  className="min-h-9 px-2.5 rounded-lg bg-white dark:bg-slate-800 outline-none"
                />
              </div>

              {p.lectureFormNotice && (
                <div className="rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 px-2.5 py-1.5 text-[11px] font-medium text-rose-700 dark:text-rose-300">
                  {p.lectureFormNotice}
                </div>
              )}

              <button
                type="button"
                onClick={p.onAddLectureToDraft}
                className="w-full min-h-9 rounded-lg bg-slate-200 dark:bg-slate-700 font-bold text-[11px] cursor-pointer"
              >
                + إدراج المادة ({p.planLectures.length})
              </button>

              {p.planLectures.length > 0 && (
                <ul className="max-h-28 overflow-y-auto space-y-1 pt-1">
                  {p.planLectures.map((l) => (
                    <li
                      key={l.id}
                      className="flex items-center justify-between gap-2 rounded-lg bg-white dark:bg-slate-900 px-2 py-1 text-[11px]"
                    >
                      <span className="truncate tabular-nums">
                        {l.subjectName} • {l.day} ({l.startTime}–{l.endTime})
                      </span>
                      <button
                        type="button"
                        onClick={() => p.setPlanLectures((prev) => prev.filter((x) => x.id !== l.id))}
                        className="text-rose-500 p-1 cursor-pointer"
                        aria-label={`حذف ${l.subjectName}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <button
              type="button"
              onClick={p.onSavePlan}
              className="w-full min-h-11 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold cursor-pointer"
            >
              {p.editingPlanId ? 'حفظ تعديلات الخطة' : 'حفظ الخطة'}
            </button>
          </div>
        )}

        {p.addMode === 'lecture' && (
          <div className="space-y-2.5 text-xs">
            <div className="grid grid-cols-2 gap-1.5">
              <input
                type="text"
                list="smax-known-subjects"
                value={p.lecSubject}
                onChange={(e) => p.setLecSubject(e.target.value)}
                placeholder="اسم المادة"
                aria-label="اسم المادة"
                className="min-h-11 px-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 outline-none"
              />
              <select
                value={p.lecDay}
                onChange={(e) => p.setLecDay(e.target.value)}
                aria-label="اليوم"
                className="min-h-11 px-2 rounded-xl bg-slate-100 dark:bg-slate-800 outline-none"
              >
                {DAYS_AR.map((d) => (
                  <option key={d.index} value={d.label}>
                    {d.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <div>
                <label className="text-[10px] text-slate-500 block mb-0.5">من</label>
                <input
                  type="time"
                  value={p.lecStart}
                  onChange={(e) => p.setLecStart(e.target.value)}
                  className="w-full min-h-11 px-2 rounded-xl bg-slate-100 dark:bg-slate-800 outline-none tabular-nums"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-500 block mb-0.5">إلى</label>
                <input
                  type="time"
                  value={p.lecEnd}
                  onChange={(e) => p.setLecEnd(e.target.value)}
                  className="w-full min-h-11 px-2 rounded-xl bg-slate-100 dark:bg-slate-800 outline-none tabular-nums"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <input
                type="text"
                value={p.lecRoom}
                onChange={(e) => p.setLecRoom(e.target.value)}
                placeholder="القاعة (اختياري)"
                className="min-h-11 px-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 outline-none"
              />
              <input
                type="text"
                value={p.lecInstructor}
                onChange={(e) => p.setLecInstructor(e.target.value)}
                placeholder="الدكتور / المعيد"
                className="min-h-11 px-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 outline-none"
              />
            </div>
            {p.lectureFormNotice && (
              <div className="rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 px-2.5 py-1.5 text-[11px] font-medium text-rose-700 dark:text-rose-300">
                {p.lectureFormNotice}
              </div>
            )}
            <button
              type="button"
              onClick={p.onSaveActivePlanLecture}
              className="w-full min-h-11 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold cursor-pointer"
            >
              {p.editingLectureId ? 'حفظ تعديلات المحاضرة' : 'إضافة المحاضرة'}
            </button>
          </div>
        )}

        {p.addMode === 'event' && (
          <div className="space-y-2.5 text-xs">
            <div className="grid grid-cols-4 gap-1">
              {(
                [
                  { id: 'exam', label: 'اختبار' },
                  { id: 'assignment', label: 'مهمة' },
                  { id: 'occasion', label: 'مناسبة' },
                  { id: 'activity', label: 'نشاط' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => p.setEvType(t.id)}
                  className={`min-h-10 py-1.5 rounded-lg font-medium cursor-pointer ${
                    p.evType === t.id
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <input
              type="text"
              value={p.evTitle}
              onChange={(e) => p.setEvTitle(e.target.value)}
              placeholder="العنوان (مثلاً: اختبار نصفي / تقرير فيزياء)"
              aria-label="عنوان الحدث"
              className="w-full min-h-11 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            />

            <input
              type="text"
              list="smax-known-subjects"
              value={p.evSubject}
              onChange={(e) => p.setEvSubject(e.target.value)}
              placeholder="المادة (اختياري)"
              aria-label="المادة"
              className="w-full min-h-11 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 outline-none"
            />

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] text-slate-500 block mb-0.5">التاريخ / البداية</label>
                <input
                  type="date"
                  value={p.evStartDate}
                  onChange={(e) => p.setEvStartDate(e.target.value)}
                  className="w-full min-h-10 px-2 rounded-xl bg-slate-100 dark:bg-slate-800 outline-none tabular-nums"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-500 block mb-0.5">النهاية (للفترة)</label>
                <input
                  type="date"
                  value={p.evEndDate}
                  onChange={(e) => p.setEvEndDate(e.target.value)}
                  className="w-full min-h-10 px-2 rounded-xl bg-slate-100 dark:bg-slate-800 outline-none tabular-nums"
                />
              </div>
            </div>

            {p.evType === 'exam' && (
              <div className="space-y-2 p-2.5 rounded-xl bg-rose-50/60 dark:bg-rose-950/25 border border-rose-200/70 dark:border-rose-900/50">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10px] text-slate-500 block mb-0.5">وقت الاختبار</label>
                    <input
                      type="time"
                      value={p.evExamTime}
                      onChange={(e) => p.setEvExamTime(e.target.value)}
                      className="w-full min-h-9 px-2 rounded-lg bg-white dark:bg-slate-800 outline-none tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-slate-500 block mb-0.5">درجة الصعوبة</label>
                    <select
                      value={p.evDifficulty}
                      onChange={(e) =>
                        p.setEvDifficulty(e.target.value as 'easy' | 'medium' | 'hard')
                      }
                      className="w-full min-h-9 px-2 rounded-lg bg-white dark:bg-slate-800 outline-none"
                    >
                      <option value="easy">سهل</option>
                      <option value="medium">متوسط</option>
                      <option value="hard">صعب</option>
                    </select>
                  </div>
                </div>
                <textarea
                  value={p.evNotes}
                  onChange={(e) => p.setEvNotes(e.target.value)}
                  rows={2}
                  placeholder="ملاحظات الاختبار (الفصول المطلوبة، القاعة...)"
                  className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 outline-none text-[11px]"
                />
              </div>
            )}

            {(p.evType === 'assignment' || p.evType === 'activity') && (
              <div className="space-y-2 p-2.5 rounded-xl bg-blue-50/60 dark:bg-blue-950/25 border border-blue-200/70 dark:border-blue-900/50">
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="text-[10px] text-slate-500 block mb-0.5">الوقت</label>
                    <input
                      type="time"
                      value={p.evScheduledTime}
                      onChange={(e) => p.setEvScheduledTime(e.target.value)}
                      className="w-full min-h-9 px-1.5 rounded-lg bg-white dark:bg-slate-800 outline-none tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-slate-500 block mb-0.5">المدة (د)</label>
                    <input
                      type="number"
                      min={5}
                      max={480}
                      step={5}
                      value={p.evEstimatedMinutes}
                      onChange={(e) => p.setEvEstimatedMinutes(e.target.value)}
                      className="w-full min-h-9 px-2 rounded-lg bg-white dark:bg-slate-800 outline-none tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-slate-500 block mb-0.5">الأولوية</label>
                    <select
                      value={p.evPriority}
                      onChange={(e) =>
                        p.setEvPriority(e.target.value as 'low' | 'medium' | 'high')
                      }
                      className="w-full min-h-9 px-1.5 rounded-lg bg-white dark:bg-slate-800 outline-none"
                    >
                      <option value="low">منخفضة</option>
                      <option value="medium">متوسطة</option>
                      <option value="high">عالية</option>
                    </select>
                  </div>
                </div>

                {p.setEvRecurrence && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                      التكرار:
                    </span>
                    <div className="inline-flex rounded-lg bg-white/80 dark:bg-slate-900 p-0.5 gap-0.5">
                      {(
                        [
                          { id: 'none', label: 'مرة واحدة' },
                          { id: 'daily', label: 'يومي' },
                          { id: 'weekly', label: 'أسبوعي' },
                        ] as const
                      ).map((r) => (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => p.setEvRecurrence?.(r.id)}
                          className={`min-h-8 px-2.5 rounded-md text-[10.5px] font-semibold cursor-pointer ${
                            (p.evRecurrence ?? 'none') === r.id
                              ? 'bg-blue-600 text-white'
                              : 'text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {r.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {p.setEvSubtasks && (
                  <div className="space-y-1.5 pt-1 border-t border-blue-200/60 dark:border-blue-900/40">
                    <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200 block">
                      مهام فرعية (Checklist)
                    </span>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={newSubtaskText}
                        onChange={(e) => setNewSubtaskText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            addDraftSubtask();
                          }
                        }}
                        placeholder="أضف خطوة فرعية..."
                        className="flex-1 min-h-9 px-2.5 rounded-lg bg-white dark:bg-slate-800 outline-none text-[11px]"
                      />
                      <button
                        type="button"
                        onClick={addDraftSubtask}
                        className="min-h-9 px-3 rounded-lg bg-blue-600 text-white font-bold text-[11px] cursor-pointer"
                      >
                        إضافة
                      </button>
                    </div>
                    {(p.evSubtasks?.length ?? 0) > 0 && (
                      <ul className="space-y-1 max-h-24 overflow-y-auto">
                        {p.evSubtasks!.map((st) => (
                          <li
                            key={st.id}
                            className="flex items-center justify-between gap-2 rounded-lg bg-white dark:bg-slate-900 px-2 py-1 text-[11px]"
                          >
                            <span className="truncate">{st.title}</span>
                            <button
                              type="button"
                              aria-label={`حذف المهمة الفرعية ${st.title}`}
                              onClick={() =>
                                p.setEvSubtasks?.((prev) => prev.filter((x) => x.id !== st.id))
                              }
                              className="text-rose-500 p-1 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => p.setEvBgOpen((v) => !v)}
                  className="min-h-9 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Palette className="w-3.5 h-3.5 text-amber-500" />
                  <span>إضافة خلفية</span>
                </button>

                <div className="flex items-center gap-1">
                  {(
                    [
                      { id: 'none', label: 'بدون' },
                      { id: 'ramadan', label: 'رمضان' },
                      { id: 'exams', label: 'اختبارات' },
                      { id: 'holiday', label: 'إجازة' },
                    ] as const
                  ).map((bg) => (
                    <button
                      key={bg.id}
                      type="button"
                      onClick={() => {
                        p.setEvBgStyle(bg.id);
                        if (bg.id === 'none') p.setEvCustomBg(NONE_BG);
                        else if (bg.id === 'ramadan') {
                          p.setEvCustomBg({ kind: 'pattern', patternId: 'crescent', color: '#d97706' });
                        } else if (bg.id === 'exams') {
                          p.setEvCustomBg({ kind: 'pattern', patternId: 'graduation', color: '#e11d48' });
                        } else {
                          p.setEvCustomBg({ kind: 'pattern', patternId: 'waves', color: '#059669' });
                        }
                      }}
                      className={`min-h-8 px-2 py-1 rounded-lg text-[10px] font-medium cursor-pointer ${
                        p.evBgStyle === bg.id
                          ? 'bg-amber-500 text-white'
                          : 'bg-slate-100 dark:bg-slate-800'
                      }`}
                    >
                      {bg.label}
                    </button>
                  ))}
                </div>
              </div>

              {p.evBgOpen && (
                <BackgroundPickerPanel value={p.evCustomBg} onChange={p.setEvCustomBg} />
              )}
            </div>

            <button
              type="button"
              onClick={p.onSaveEvent}
              className="w-full min-h-11 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold cursor-pointer"
            >
              {p.editingEventId ? 'حفظ التعديلات' : 'إضافة للمخطط'}
            </button>
          </div>
        )}

        {(p.knownSubjects?.length ?? 0) > 0 && (
          <datalist id="smax-known-subjects">
            {p.knownSubjects!.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        )}
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(sheet, document.body) : sheet;
};
