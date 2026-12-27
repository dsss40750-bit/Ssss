import React, { useState } from 'react';
import { CalendarRange, Check, ImagePlus, Pencil, Plus, Trash2 } from 'lucide-react';
import type { SemesterItem } from '../contract/types.ts';
import { BottomSheet } from './BottomSheet.tsx';

interface SemesterSwitcherBarProps {
  language: 'ar' | 'en';
  semesters: SemesterItem[];
  activeSemesterId: string;
  onSelectSemester: (semesterId: string) => void;
  onSaveSemester: (
    partial: Omit<SemesterItem, 'id' | 'createdAt' | 'updatedAt' | 'deviceId' | 'rev'> & { id?: string }
  ) => Promise<void>;
  onDeleteSemester: (id: string) => Promise<void>;
  onOpenImageImport: () => void;
}

function formatReadableDate(iso: string, isAr: boolean): string {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  return isAr ? `${d}/${m}/${y}` : iso;
}

function getTodayIsoOffset(daysOffset = 0): string {
  const dt = new Date();
  dt.setDate(dt.getDate() + daysOffset);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const SemesterSwitcherBar: React.FC<SemesterSwitcherBarProps> = ({
  language,
  semesters,
  activeSemesterId,
  onSelectSemester,
  onSaveSemester,
  onDeleteSemester,
  onOpenImageImport,
}) => {
  const isAr = language === 'ar';
  const activeSemester = semesters.find((s) => s.id === activeSemesterId) ?? semesters[0] ?? null;

  const [manageOpen, setManageOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [startDate, setStartDate] = useState(() => getTodayIsoOffset(0));
  const [endDate, setEndDate] = useState(() => getTodayIsoOffset(120));
  const [breakStartDate, setBreakStartDate] = useState('');
  const [breakEndDate, setBreakEndDate] = useState('');
  const [breakLabel, setBreakLabel] = useState('');

  function startCreate() {
    setEditingId(null);
    setName(isAr ? `الفصل الدراسي ${semesters.length + 1}` : `Semester ${semesters.length + 1}`);
    setStartDate(getTodayIsoOffset(0));
    setEndDate(getTodayIsoOffset(120));
    setBreakStartDate('');
    setBreakEndDate('');
    setBreakLabel('');
    setManageOpen(true);
  }

  function startEdit(sem: SemesterItem) {
    setEditingId(sem.id);
    setName(sem.name);
    setStartDate(sem.startDate);
    setEndDate(sem.endDate);
    setBreakStartDate(sem.breakStartDate ?? '');
    setBreakEndDate(sem.breakEndDate ?? '');
    setBreakLabel(sem.breakLabel ?? '');
    setManageOpen(true);
  }

  async function handleSaveForm(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    const existing = editingId ? semesters.find((s) => s.id === editingId) : undefined;
    await onSaveSemester({
      ...(existing ?? {}),
      id: existing?.id,
      name: name.trim(),
      startDate,
      endDate,
      breakStartDate: breakStartDate || null,
      breakEndDate: breakEndDate || null,
      breakLabel: breakLabel.trim(),
      color: existing?.color ?? '#0284c7',
    });
    setManageOpen(false);
    setEditingId(null);
  }

  return (
    <>
      <section
        aria-label={isAr ? 'مبدّل الفصول الدراسية' : 'Academic Semesters Switcher'}
        className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-2.5 overflow-hidden min-w-0"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 min-w-0">
          {/* Semester Switcher Tabs (horizontally scrollable inside card on narrow phones) */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 min-w-0 flex-1">
            {semesters.map((sem) => {
              const isActive = sem.id === activeSemester?.id;
              return (
                <button
                  key={sem.id}
                  type="button"
                  onClick={() => onSelectSemester(sem.id)}
                  className={`min-h-10 px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-sky-600 text-white shadow-xs'
                      : 'bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {sem.name}
                </button>
              );
            })}
            <button
              type="button"
              onClick={startCreate}
              aria-label={isAr ? 'فصل جديد' : 'Add Semester'}
              className="min-h-10 min-w-10 px-2.5 py-1.5 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-slate-500 hover:text-sky-600 hover:border-sky-400 inline-flex items-center justify-center gap-1 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span className="hidden sm:inline">{isAr ? 'فصل جديد' : 'New'}</span>
            </button>
          </div>

          {/* Right Quick Actions: AI Schedule Image Import + Edit Active Semester */}
          <div className="flex items-center justify-between sm:justify-end gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onOpenImageImport}
              className="min-h-10 flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900/50 text-xs font-semibold whitespace-nowrap cursor-pointer"
            >
              <ImagePlus className="w-4 h-4 shrink-0" />
              <span>{isAr ? 'استيراد صورة' : 'Import Image'}</span>
            </button>

            {activeSemester && (
              <button
                type="button"
                aria-label={isAr ? 'تعديل' : 'Edit'}
                onClick={() => startEdit(activeSemester)}
                className="min-h-10 min-w-10 inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0 cursor-pointer"
              >
                <Pencil className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Active Semester Calendar Details */}
        {activeSemester && (
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums border-t border-slate-100 dark:border-slate-800/80 pt-2">
            <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300 font-medium">
              <CalendarRange className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
              <span>
                {formatReadableDate(activeSemester.startDate, isAr)} –{' '}
                {formatReadableDate(activeSemester.endDate, isAr)}
              </span>
            </span>

            {activeSemester.breakStartDate && activeSemester.breakEndDate && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-amber-700 dark:text-amber-400 font-medium">
                  {activeSemester.breakLabel || (isAr ? 'إجازة' : 'Break')}:{' '}
                  {formatReadableDate(activeSemester.breakStartDate, isAr)} –{' '}
                  {formatReadableDate(activeSemester.breakEndDate, isAr)}
                </span>
              </>
            )}
          </div>
        )}
      </section>

      {/* Semester Add/Edit Bottom Sheet */}
      <BottomSheet
        open={manageOpen}
        onClose={() => setManageOpen(false)}
        title={
          editingId
            ? isAr
              ? 'تعديل بيانات الفصل الدراسي'
              : 'Edit Semester'
            : isAr
              ? 'إضافة فصل دراسي مستقل'
              : 'Add Independent Semester'
        }
        maxWidthClass="sm:max-w-lg"
      >
        <form onSubmit={(e) => void handleSaveForm(e)} className="space-y-4">

            <div className="space-y-3">
              <label className="space-y-1 text-xs block">
                <span className="font-medium text-slate-700 dark:text-slate-300 block">
                  {isAr ? 'اسم الفصل الدراسي' : 'Semester Name'}
                </span>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full min-h-11 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1 text-xs block">
                  <span className="font-medium text-slate-700 dark:text-slate-300 block">
                    {isAr ? 'تاريخ البداية' : 'Start Date'}
                  </span>
                  <input
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full min-h-11 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                  />
                </label>
                <label className="space-y-1 text-xs block">
                  <span className="font-medium text-slate-700 dark:text-slate-300 block">
                    {isAr ? 'تاريخ النهاية' : 'End Date'}
                  </span>
                  <input
                    type="date"
                    required
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full min-h-11 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                <label className="space-y-1 text-xs block">
                  <span className="font-medium text-slate-700 dark:text-slate-300 block">
                    {isAr ? 'بداية الإجازة (اختياري)' : 'Break Start'}
                  </span>
                  <input
                    type="date"
                    value={breakStartDate}
                    onChange={(e) => setBreakStartDate(e.target.value)}
                    className="w-full min-h-11 px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                  />
                </label>
                <label className="space-y-1 text-xs block">
                  <span className="font-medium text-slate-700 dark:text-slate-300 block">
                    {isAr ? 'نهاية الإجازة' : 'Break End'}
                  </span>
                  <input
                    type="date"
                    value={breakEndDate}
                    onChange={(e) => setBreakEndDate(e.target.value)}
                    className="w-full min-h-11 px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                  />
                </label>
                <label className="space-y-1 text-xs block">
                  <span className="font-medium text-slate-700 dark:text-slate-300 block">
                    {isAr ? 'تسمية الإجازة' : 'Break Label'}
                  </span>
                  <input
                    type="text"
                    value={breakLabel}
                    onChange={(e) => setBreakLabel(e.target.value)}
                    placeholder={isAr ? 'إجازة نصف العام' : 'Break'}
                    className="w-full min-h-11 px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                  />
                </label>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              {editingId && semesters.length > 1 ? (
                <button
                  type="button"
                  onClick={async () => {
                    await onDeleteSemester(editingId);
                    setManageOpen(false);
                    setEditingId(null);
                  }}
                  className="min-h-11 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-rose-200 dark:border-rose-800 text-rose-600 text-xs font-medium hover:bg-rose-50 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{isAr ? 'حذف الفصل' : 'Delete'}</span>
                </button>
              ) : (
                <span />
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setManageOpen(false)}
                  className="min-h-11 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium cursor-pointer"
                >
                  {isAr ? 'إلغاء' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="min-h-11 inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>{isAr ? 'حفظ الفصل' : 'Save Semester'}</span>
                </button>
              </div>
            </div>
          </form>
        </BottomSheet>
      </>
  );
};
