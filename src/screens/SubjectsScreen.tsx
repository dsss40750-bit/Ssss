import React, { useEffect, useRef, useState } from 'react';
import { ClipboardCheck, Download, Pencil, Plus, Trash2, TrendingDown, TrendingUp } from 'lucide-react';
import type { TranslationDict } from '../contract/i18n.ts';
import type { DocumentMeta, Flashcard, Subject, TaskItem } from '../contract/types.ts';
import { exportSubjectZip } from '../core/exportImport.ts';
import { getDocumentIndex } from '../core/localPdfIndex.ts';
import {
  computeSubjectQuizTrend,
  loadSelfQuizHistory,
  type SelfQuizAttemptRecord,
} from '../core/selfQuiz.ts';
import { BottomSheet } from '../ui/BottomSheet.tsx';
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx';
import { SelfQuizModal } from '../ui/SelfQuizModal.tsx';

interface SubjectsScreenProps {
  t: TranslationDict;
  language: 'ar' | 'en';
  subjects: Subject[];
  documents: DocumentMeta[];
  tasks: TaskItem[];
  flashcards: Flashcard[];
  onSaveSubject: (
    partial: Omit<Subject, 'id' | 'createdAt' | 'updatedAt' | 'deviceId' | 'rev'> & { id?: string }
  ) => Promise<void>;
  onDeleteSubject: (id: string) => Promise<void>;
  onSaveFlashcards?: (
    cards: Array<{
      front: string;
      back: string;
      cardType?: Flashcard['cardType'];
      documentId?: string | null;
      page?: number | null;
      subjectId?: string | null;
      topic?: string | null;
    }>
  ) => Promise<void>;
  onAddRevisionTask?: (params: {
    subjectId: string | null;
    subjectName: string;
    weakTopics: string[];
  }) => Promise<void>;
}

const COLORS = ['#0284c7', '#059669', '#d97706', '#7c3aed', '#dc2626', '#0f766e', '#db2777', '#4f46e5'];

export const SubjectsScreen: React.FC<SubjectsScreenProps> = ({
  t,
  language,
  subjects,
  documents,
  tasks,
  flashcards,
  onSaveSubject,
  onDeleteSubject,
  onSaveFlashcards,
  onAddRevisionTask,
}) => {
  const isAr = language === 'ar';
  const [showForm, setShowForm] = useState(false);
  const [editingSubjectId, setEditingSubjectId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [semester, setSemester] = useState('');
  const [instructor, setInstructor] = useState('');
  const [university, setUniversity] = useState('');
  const [examDate, setExamDate] = useState('');
  const [color, setColor] = useState(COLORS[0]);
  const [exportingId, setExportingId] = useState<string | null>(null);
  const [pendingDeleteSubject, setPendingDeleteSubject] = useState<Subject | null>(null);
  const [optimisticProgress, setOptimisticProgress] = useState<Record<string, number>>({});
  const [quizHistory, setQuizHistory] = useState<SelfQuizAttemptRecord[]>(() => loadSelfQuizHistory());
  const [quizSubject, setQuizSubject] = useState<Subject | null>(null);
  const [quizPages, setQuizPages] = useState<Array<{ page: number; text: string }>>([]);
  const [quizLoadingId, setQuizLoadingId] = useState<string | null>(null);
  const progressTimersRef = useRef<Map<string, number>>(new Map());
  const progressPayloadsRef = useRef<Map<string, Subject>>(new Map());

  useEffect(() => {
    return () => {
      for (const timer of progressTimersRef.current.values()) {
        window.clearTimeout(timer);
      }
      progressTimersRef.current.clear();
      for (const sub of progressPayloadsRef.current.values()) {
        void onSaveSubject(sub);
      }
      progressPayloadsRef.current.clear();
    };
  }, []);

  function handleDebouncedProgressChange(sub: Subject, nextProgress: number) {
    setOptimisticProgress((prev) => ({ ...prev, [sub.id]: nextProgress }));
    const nextSubject: Subject = { ...sub, progress: nextProgress };
    progressPayloadsRef.current.set(sub.id, nextSubject);

    const prevTimer = progressTimersRef.current.get(sub.id);
    if (prevTimer !== undefined) window.clearTimeout(prevTimer);

    const timer = window.setTimeout(() => {
      progressTimersRef.current.delete(sub.id);
      const payload = progressPayloadsRef.current.get(sub.id);
      progressPayloadsRef.current.delete(sub.id);
      if (payload) {
        void onSaveSubject(payload).then(() => {
          setOptimisticProgress((prev) => {
            if (!(payload.id in prev)) return prev;
            const copy = { ...prev };
            delete copy[payload.id];
            return copy;
          });
        });
      }
    }, 500);
    progressTimersRef.current.set(sub.id, timer);
  }

  function openNewSubjectForm() {
    setEditingSubjectId(null);
    setName('');
    setSemester('');
    setInstructor('');
    setUniversity('');
    setExamDate('');
    setColor(COLORS[subjects.length % COLORS.length]);
    setShowForm(true);
  }

  function openEditSubjectForm(sub: Subject) {
    setEditingSubjectId(sub.id);
    setName(sub.name);
    setSemester(sub.semester || '');
    setInstructor(sub.instructor || '');
    setUniversity(sub.university || '');
    setExamDate(sub.examDate || '');
    setColor(sub.color || COLORS[0]);
    setShowForm(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    const existing = editingSubjectId ? subjects.find((s) => s.id === editingSubjectId) : undefined;
    await onSaveSubject({
      ...(existing ?? {}),
      id: existing?.id,
      name: name.trim(),
      semester: semester.trim(),
      instructor: instructor.trim(),
      university: university.trim(),
      examDate: examDate || null,
      color,
      progress: existing?.progress ?? 0,
    });
    setEditingSubjectId(null);
    setName('');
    setInstructor('');
    setUniversity('');
    setExamDate('');
    setShowForm(false);
  }

  return (
    <div className="space-y-3.5 min-w-0">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100 truncate">
          {t.navSubjects}
        </h1>

        <button
          type="button"
          onClick={openNewSubjectForm}
          className="min-h-10 inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>{isAr ? 'مادة جديدة' : 'New Subject'}</span>
        </button>
      </div>

      <BottomSheet
        open={showForm}
        onClose={() => {
          setShowForm(false);
          setEditingSubjectId(null);
        }}
        title={
          editingSubjectId
            ? isAr
              ? 'تعديل بيانات ولون المادة'
              : 'Edit Subject & Color'
            : isAr
              ? 'إضافة مادة دراسية جديدة'
              : 'New Subject'
        }
        maxWidthClass="sm:max-w-xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="space-y-1.5 text-sm">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                {isAr ? 'اسم المادة' : 'Subject Name'}
              </span>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full min-h-11 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </label>
            <label className="space-y-1.5 text-sm">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                {isAr ? 'الفصل الدراسي' : 'Semester'}
              </span>
              <input
                type="text"
                value={semester}
                onChange={(e) => setSemester(e.target.value)}
                placeholder={isAr ? 'الفصل الأول...' : 'Semester...'}
                className="w-full min-h-11 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </label>
            <label className="space-y-1.5 text-sm">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                {isAr ? 'المعلم / الدكتور' : 'Instructor'}
              </span>
              <input
                type="text"
                value={instructor}
                onChange={(e) => setInstructor(e.target.value)}
                className="w-full min-h-11 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </label>
            <label className="space-y-1.5 text-sm">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                {isAr ? 'الجامعة / الكلية' : 'University'}
              </span>
              <input
                type="text"
                value={university}
                onChange={(e) => setUniversity(e.target.value)}
                className="w-full min-h-11 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </label>
            <label className="space-y-1.5 text-sm">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                {isAr ? 'موعد الاختبار' : 'Exam Date'}
              </span>
              <input
                type="date"
                value={examDate}
                onChange={(e) => setExamDate(e.target.value)}
                className="w-full min-h-11 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </label>
            <div className="space-y-1.5 text-sm md:col-span-2">
              <span className="font-medium text-slate-700 dark:text-slate-300 block">
                {isAr ? 'لون المادة (ينعكس على البطاقة والمكتبة والخطة)' : 'Subject Color'}
              </span>
              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                {COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={c}
                    onClick={() => setColor(c)}
                    className={`w-11 h-11 rounded-full border-2 transition-transform cursor-pointer ${
                      color === c
                        ? 'border-slate-900 dark:border-white scale-110 ring-2 ring-offset-2 ring-slate-400/50'
                        : 'border-transparent hover:scale-105'
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-1">
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                setEditingSubjectId(null);
              }}
              className="min-h-11 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm cursor-pointer"
            >
              {isAr ? 'إلغاء' : 'Cancel'}
            </button>
            <button
              type="submit"
              className="min-h-11 px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium cursor-pointer"
            >
              {editingSubjectId
                ? isAr
                  ? 'حفظ التعديلات'
                  : 'Save Changes'
                : isAr
                  ? 'حفظ المادة'
                  : 'Save Subject'}
            </button>
          </div>
        </form>
      </BottomSheet>

      {subjects.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 text-center space-y-3">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            {isAr ? 'لا توجد مواد' : 'No subjects yet'}
          </p>
          <button
            type="button"
            onClick={openNewSubjectForm}
            className="min-h-10 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{isAr ? 'إضافة مادة' : 'Add Subject'}</span>
          </button>
        </div>
      ) : (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 min-w-0">
        {subjects.map((sub) => {
          const docCount = documents.filter((d) => d.subjectId === sub.id).length;
          const openTasks = tasks.filter((tk) => tk.subjectId === sub.id && !tk.completed).length;
          const displayProgress = optimisticProgress[sub.id] ?? sub.progress;
          const quizTrend = computeSubjectQuizTrend(quizHistory, sub.id);

          return (
            <article
              key={sub.id}
              className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col justify-between gap-3 min-w-0"
            >
              <div className="space-y-1.5 min-w-0">
                <div className="flex items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-3 h-3 rounded-full shrink-0"
                      style={{ backgroundColor: sub.color }}
                      aria-hidden="true"
                    />
                    <h2 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {sub.name}
                    </h2>
                  </div>
                  <span
                    className="text-xs font-bold tabular-nums shrink-0"
                    style={{ color: sub.color }}
                  >
                    {displayProgress}%
                  </span>
                </div>

                {(sub.instructor || sub.university || sub.semester || sub.examDate) && (
                  <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-1.5 tabular-nums">
                    {sub.instructor && <span>{sub.instructor}</span>}
                    {sub.university && (
                      <>
                        {sub.instructor && <span aria-hidden="true">·</span>}
                        <span>{sub.university}</span>
                      </>
                    )}
                    {sub.semester && (
                      <>
                        {(sub.instructor || sub.university) && <span aria-hidden="true">·</span>}
                        <span>{sub.semester}</span>
                      </>
                    )}
                    {sub.examDate && (
                      <>
                        {(sub.instructor || sub.university || sub.semester) && <span aria-hidden="true">·</span>}
                        <span>{isAr ? `الاختبار: ${sub.examDate}` : `Exam: ${sub.examDate}`}</span>
                      </>
                    )}
                  </div>
                )}
              </div>

              <div className="space-y-2.5 min-w-0">
                <div className="min-h-10 h-10 flex items-center">
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={displayProgress}
                    aria-label={isAr ? `تقدم ${sub.name}` : `Progress for ${sub.name}`}
                    onChange={(e) => handleDebouncedProgressChange(sub, Number(e.target.value))}
                    style={{ accentColor: sub.color }}
                    className="w-full"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    <span>
                      {isAr
                        ? `${docCount} ملفات · ${openTasks} مهام`
                        : `${docCount} files · ${openTasks} tasks`}
                    </span>
                    {quizTrend.attempts > 0 && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-600 dark:text-sky-400">
                        {quizTrend.direction === 'up' && <TrendingUp className="w-3 h-3 text-emerald-600" />}
                        {quizTrend.direction === 'down' && <TrendingDown className="w-3 h-3 text-rose-600" />}
                        <span>{quizTrend.latestPercent}%</span>
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={quizLoadingId === sub.id}
                      onClick={() => {
                        setQuizLoadingId(sub.id);
                        void (async () => {
                          try {
                            const linkedDocs = documents.filter((d) => d.subjectId === sub.id);
                            const pages: Array<{ page: number; text: string }> = [];
                            for (const d of linkedDocs.slice(0, 4)) {
                              const idx = await getDocumentIndex(d.id).catch(() => null);
                              if (idx?.pages?.length) {
                                for (const p of idx.pages.slice(0, 8)) {
                                  if (p.text?.trim()) pages.push({ page: p.page, text: p.text });
                                }
                              }
                              if (pages.length >= 16) break;
                            }
                            setQuizPages(pages.slice(0, 16));
                            setQuizSubject(sub);
                          } finally {
                            setQuizLoadingId(null);
                          }
                        })();
                      }}
                      className="min-h-10 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50/70 dark:bg-sky-950/40 text-xs font-semibold text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900/50 cursor-pointer"
                    >
                      <ClipboardCheck className="w-3.5 h-3.5" />
                      <span>{quizLoadingId === sub.id ? '…' : isAr ? 'اختبر نفسي' : 'Quiz'}</span>
                    </button>
                    <button
                      type="button"
                      aria-label={isAr ? 'تعديل المادة' : 'Edit subject'}
                      onClick={() => openEditSubjectForm(sub)}
                      className="min-h-10 min-w-10 inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={exportingId === sub.id}
                      onClick={async () => {
                        setExportingId(sub.id);
                        try {
                          await exportSubjectZip({
                            subject: sub,
                            documents,
                            tasks,
                            flashcards,
                          });
                        } finally {
                          setExportingId(null);
                        }
                      }}
                      className="min-h-10 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{exportingId === sub.id ? '...' : 'ZIP'}</span>
                    </button>
                    <button
                      type="button"
                      aria-label={isAr ? `حذف المادة ${sub.name}` : `Delete subject ${sub.name}`}
                      onClick={() => setPendingDeleteSubject(sub)}
                      className="min-h-10 min-w-10 inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            </article>
          );
        })}
      </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingDeleteSubject)}
        title={isAr ? 'تأكيد حذف المادة' : 'Confirm Subject Deletion'}
        message={
          pendingDeleteSubject
            ? isAr
              ? `هل أنت متأكد من حذف المادة «${pendingDeleteSubject.name}»؟`
              : `Are you sure you want to delete "${pendingDeleteSubject.name}"?`
            : ''
        }
        confirmLabel={isAr ? 'تأكيد الحذف' : 'Delete'}
        cancelLabel={isAr ? 'إلغاء' : 'Cancel'}
        onCancel={() => setPendingDeleteSubject(null)}
        onConfirm={() => {
          const target = pendingDeleteSubject;
          setPendingDeleteSubject(null);
          if (target) void onDeleteSubject(target.id);
        }}
      />

      <SelfQuizModal
        open={Boolean(quizSubject)}
        onClose={() => {
          setQuizSubject(null);
          setQuizHistory(loadSelfQuizHistory());
        }}
        language={language}
        subjectId={quizSubject?.id ?? null}
        subjectName={quizSubject?.name ?? ''}
        sourcePages={quizPages}
        flashcards={
          quizSubject
            ? flashcards.filter((c) => c.subjectId === quizSubject.id)
            : []
        }
        onSaveFlashcards={onSaveFlashcards}
        onAddRevisionTask={onAddRevisionTask}
      />
    </div>
  );
};
