import React, { useState } from 'react';
import {
  AlertTriangle,
  CalendarRange,
  Check,
  GraduationCap,
  ImagePlus,
  Loader2,
  Sparkles,
  Upload,
} from 'lucide-react';
import type {
  ExamDifficulty,
  ExamItem,
  SemesterItem,
  Subject,
  TaskItem,
  TaskPriority,
} from '../contract/types.ts';
import { unifiedAiService } from '../core/unifiedAiService.ts';
import { hasCloudUploadConsent } from '../core/cloudAuth.ts';
import { useOnlineStatus } from '../core/useOnlineStatus.ts';
import { BottomSheet } from './BottomSheet.tsx';
import { CloudConsentModal } from './CloudConsentModal.tsx';
import { OfflineAiBadge } from './OfflineAiBadge.tsx';
import { ScheduleExtractSkeleton } from './SkeletonLoaders.tsx';

interface ScheduleImportModalProps {
  open: boolean;
  language: 'ar' | 'en';
  semesters: SemesterItem[];
  activeSemesterId: string;
  onClose: () => void;
  onSelectSemester: (semesterId: string) => void;
  onSaveSemester: (
    partial: Omit<SemesterItem, 'id' | 'createdAt' | 'updatedAt' | 'deviceId' | 'rev'> & { id?: string }
  ) => Promise<SemesterItem>;
  onSaveSubject: (
    partial: Omit<Subject, 'id' | 'createdAt' | 'updatedAt' | 'deviceId' | 'rev'> & { id?: string }
  ) => Promise<Subject>;
  onSaveExam: (
    partial: Omit<ExamItem, 'id' | 'createdAt' | 'updatedAt' | 'deviceId' | 'rev'> & { id?: string }
  ) => Promise<ExamItem>;
  onSaveTask: (
    partial: Omit<TaskItem, 'id' | 'createdAt' | 'updatedAt' | 'deviceId' | 'rev'> & { id?: string }
  ) => Promise<TaskItem>;
}

interface ReviewSemester {
  include: boolean;
  name: string;
  startDate: string;
  endDate: string;
  breakStartDate: string;
  breakEndDate: string;
  breakLabel: string;
}

interface ReviewSubject {
  include: boolean;
  name: string;
  instructor: string;
}

interface ReviewExam {
  include: boolean;
  subjectName: string;
  examDate: string;
  examTime: string;
  difficulty: ExamDifficulty;
  notes: string;
}

interface ReviewSession {
  include: boolean;
  title: string;
  subjectName: string;
  dueDate: string;
  scheduledTime: string;
  durationMinutes: number;
  priority: TaskPriority;
}

function getLocalTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

async function compressImageToBase64(file: File): Promise<{ base64: string; mimeType: string; previewUrl: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('read_failed'));
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const img = new Image();
      img.onerror = () => {
        // fallback directly if image element fails
        const base64 = dataUrl.replace(/^data:[^;]+;base64,/, '');
        resolve({ base64, mimeType: file.type || 'image/jpeg', previewUrl: dataUrl });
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
          const base64 = dataUrl.replace(/^data:[^;]+;base64,/, '');
          resolve({ base64, mimeType: file.type || 'image/jpeg', previewUrl: dataUrl });
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const outDataUrl = canvas.toDataURL('image/jpeg', 0.86);
        const base64 = outDataUrl.replace(/^data:[^;]+;base64,/, '');
        resolve({ base64, mimeType: 'image/jpeg', previewUrl: outDataUrl });
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

const SUBJECT_PALETTE = ['#0284c7', '#059669', '#d97706', '#7c3aed', '#dc2626', '#0f766e'];

export const ScheduleImportModal: React.FC<ScheduleImportModalProps> = ({
  open,
  language,
  semesters,
  activeSemesterId,
  onClose,
  onSelectSemester,
  onSaveSemester,
  onSaveSubject,
  onSaveExam,
  onSaveTask,
}) => {
  const isAr = language === 'ar';
  const [step, setStep] = useState<'upload' | 'review'>('upload');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [imageBase64, setImageBase64] = useState<string>('');
  const [mimeType, setMimeType] = useState<string>('image/jpeg');
  const [hint, setHint] = useState('');
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [offlineAttempted, setOfflineAttempted] = useState(false);
  const isOnline = useOnlineStatus();

  const [targetSemesterId, setTargetSemesterId] = useState(activeSemesterId);
  const [summary, setSummary] = useState('');
  const [reviewSemesters, setReviewSemesters] = useState<ReviewSemester[]>([]);
  const [reviewSubjects, setReviewSubjects] = useState<ReviewSubject[]>([]);
  const [reviewExams, setReviewExams] = useState<ReviewExam[]>([]);
  const [reviewSessions, setReviewSessions] = useState<ReviewSession[]>([]);
  const [consentOpen, setConsentOpen] = useState(false);

  if (!open) return null;

  async function handleFileSelect(file: File | null) {
    if (!file) return;
    setErrorMsg(null);
    try {
      const processed = await compressImageToBase64(file);
      setPreviewUrl(processed.previewUrl);
      setImageBase64(processed.base64);
      setMimeType(processed.mimeType);
    } catch {
      setErrorMsg(isAr ? 'تعذر قراءة الصورة المختارة.' : 'Could not read the selected image.');
    }
  }

  async function handleAnalyzeImage(skipConsentCheck = false) {
    if (!imageBase64) return;
    if (!skipConsentCheck && !hasCloudUploadConsent()) {
      setConsentOpen(true);
      return;
    }
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await unifiedAiService.parseScheduleImage({
        imageBase64,
        mimeType,
        hint,
        todayDate: getLocalTodayIso(),
        language,
      });
      if (!res.ok) {
        if (res.offline || !isOnline) setOfflineAttempted(true);
        setErrorMsg(res.message);
        return;
      }
      setOfflineAttempted(false);

      setTargetSemesterId(activeSemesterId || semesters[0]?.id || '');
      setSummary(res.data.summary);
      setReviewSemesters(
        res.data.semesters.map((s) => ({
          include: true,
          name: s.name,
          startDate: s.startDate,
          endDate: s.endDate,
          breakStartDate: s.breakStartDate ?? '',
          breakEndDate: s.breakEndDate ?? '',
          breakLabel: s.breakLabel ?? '',
        }))
      );
      setReviewSubjects(
        res.data.subjects.map((s) => ({
          include: true,
          name: s.name,
          instructor: s.instructor ?? '',
        }))
      );
      setReviewExams(
        res.data.exams.map((ex) => ({
          include: true,
          subjectName: ex.subjectName,
          examDate: ex.examDate,
          examTime: ex.examTime || '09:00',
          difficulty: ex.difficulty,
          notes: ex.notes ?? '',
        }))
      );
      setReviewSessions(
        res.data.sessions.map((ss) => ({
          include: true,
          title: ss.title,
          subjectName: ss.subjectName,
          dueDate: ss.dueDate,
          scheduledTime: ss.scheduledTime || '16:00',
          durationMinutes: ss.durationMinutes || 50,
          priority: ss.priority,
        }))
      );
      setStep('review');
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmImport() {
    setSaving(true);
    try {
      let chosenSemesterId = targetSemesterId || activeSemesterId || semesters[0]?.id || '';

      // 1. Update or add extracted semesters if checked
      const includedSemesters = reviewSemesters.filter((s) => s.include && s.name.trim());
      if (includedSemesters.length > 0) {
        for (let idx = 0; idx < includedSemesters.length; idx++) {
          const item = includedSemesters[idx];
          const existingMatch = semesters.find(
            (s) =>
              s.name.trim() === item.name.trim() ||
              (idx === 0 && s.name.includes('الأول') && item.name.includes('الأول')) ||
              (idx === 1 && s.name.includes('الثاني') && item.name.includes('الثاني'))
          );
          const savedSem = await onSaveSemester({
            ...(existingMatch ?? {}),
            id: existingMatch?.id,
            name: item.name.trim(),
            startDate: item.startDate,
            endDate: item.endDate,
            breakStartDate: item.breakStartDate || null,
            breakEndDate: item.breakEndDate || null,
            breakLabel: item.breakLabel.trim(),
            color: existingMatch?.color ?? SUBJECT_PALETTE[idx % SUBJECT_PALETTE.length],
          });
          if (idx === 0 && !targetSemesterId) {
            chosenSemesterId = savedSem.id;
          }
        }
      }

      const targetSem = semesters.find((s) => s.id === chosenSemesterId);

      // 2. Save extracted subjects under chosen semester
      const createdSubjectIds = new Map<string, string>();
      const includedSubjects = reviewSubjects.filter((s) => s.include && s.name.trim());
      for (let i = 0; i < includedSubjects.length; i++) {
        const s = includedSubjects[i];
        const savedSub = await onSaveSubject({
          semesterId: chosenSemesterId || null,
          name: s.name.trim(),
          color: SUBJECT_PALETTE[i % SUBJECT_PALETTE.length],
          semester: targetSem?.name || '',
          instructor: s.instructor.trim(),
          university: '',
          examDate: null,
          progress: 0,
        });
        createdSubjectIds.set(s.name.trim().toLowerCase(), savedSub.id);
      }

      // 3. Save extracted exams under chosen semester
      for (const ex of reviewExams.filter((x) => x.include && x.subjectName.trim())) {
        const subId = createdSubjectIds.get(ex.subjectName.trim().toLowerCase()) ?? null;
        await onSaveExam({
          semesterId: chosenSemesterId || null,
          subjectId: subId,
          subjectName: ex.subjectName.trim(),
          examDate: ex.examDate,
          examTime: ex.examTime || '09:00',
          difficulty: ex.difficulty,
          notes: ex.notes.trim(),
        });
      }

      // 4. Save extracted study/lecture sessions under chosen semester
      for (const ss of reviewSessions.filter((x) => x.include && x.title.trim())) {
        const subId = ss.subjectName
          ? createdSubjectIds.get(ss.subjectName.trim().toLowerCase()) ?? null
          : null;
        await onSaveTask({
          semesterId: chosenSemesterId || null,
          title: ss.title.trim(),
          subjectId: subId,
          dueDate: ss.dueDate,
          scheduledTime: ss.scheduledTime || '16:00',
          priority: ss.priority,
          estimatedMinutes: Math.max(15, Math.min(240, ss.durationMinutes || 50)),
          completed: false,
          rescheduleCount: 0,
          aiGenerated: true,
        });
      }

      if (chosenSemesterId) {
        onSelectSemester(chosenSemesterId);
      }

      // Reset & close
      setStep('upload');
      setPreviewUrl(null);
      setImageBase64('');
      setHint('');
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <BottomSheet
      open={open}
      onClose={() => {
        if (!busy && !saving) onClose();
      }}
      title={
        step === 'upload'
          ? isAr
            ? 'استيراد خطة أو جدول من صورة (Gemini)'
            : 'Import Plan or Timetable from Image'
          : isAr
            ? 'مراجعة البيانات المستخرجة'
            : 'Review Extracted Schedule'
      }
      subtitle={
        step === 'upload'
          ? undefined
          : isAr
            ? 'راجع العناصر واختر الفصل'
            : 'Review items & select semester'
      }
      maxWidthClass="sm:max-w-2xl"
    >
      <div className="space-y-5">
        {!isOnline && offlineAttempted && (
          <div className="flex items-center">
            <OfflineAiBadge language={language} />
          </div>
        )}
        {errorMsg && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 p-4 flex items-start gap-2.5 text-xs text-rose-800 dark:text-rose-200"
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {step === 'upload' ? (
          <div className="space-y-4">
            <label className="block rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-sky-500 bg-slate-50/70 dark:bg-slate-950/50 p-6 text-center cursor-pointer transition-colors">
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(e) => {
                  const file = e.currentTarget.files?.[0] ?? null;
                  e.currentTarget.value = '';
                  void handleFileSelect(file);
                }}
              />
              {previewUrl ? (
                <div className="space-y-3">
                  <img
                    src={previewUrl}
                    alt={isAr ? 'معاينة صورة الجدول' : 'Schedule preview'}
                    className="max-h-56 mx-auto rounded-xl border border-slate-200 dark:border-slate-800 object-contain"
                  />
                  <span className="text-xs font-medium text-sky-700 dark:text-sky-400 block">
                    {isAr ? 'اضغط هنا لتغيير الصورة' : 'Tap to choose a different image'}
                  </span>
                </div>
              ) : (
                <div className="space-y-2 py-4">
                  <Upload className="w-8 h-8 mx-auto text-sky-600" />
                  <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                    {isAr ? 'صورة الجدول' : 'Schedule image'}
                  </p>
                  <p className="text-xs text-slate-500">
                    {isAr ? 'تقويم · محاضرات · اختبارات' : 'JPG, PNG, WebP'}
                  </p>
                </div>
              )}
            </label>

            <label className="space-y-1.5 text-xs block">
              <span className="font-medium text-slate-700 dark:text-slate-300 block">
                {isAr ? 'ملاحظة (اختياري)' : 'Note (optional)'}
              </span>
              <input
                type="text"
                value={hint}
                onChange={(e) => setHint(e.target.value)}
                placeholder={
                  isAr
                    ? 'تفاصيل إضافية...'
                    : 'Extra details...'
                }
                className="w-full min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
              />
            </label>

            {busy && <ScheduleExtractSkeleton isAr={isAr} />}

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="min-h-11 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium cursor-pointer"
              >
                {isAr ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={!imageBase64 || busy}
                onClick={() => void handleAnalyzeImage()}
                className="min-h-11 inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                <span>
                  {busy
                    ? isAr
                      ? 'جارٍ استخراج الجدول عبر Gemini...'
                      : 'Extracting with Gemini...'
                    : isAr
                      ? 'قراءة الجدول بالذكاء الاصطناعي'
                      : 'Extract Schedule'}
                </span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            {summary && (
              <div className="rounded-xl bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200/80 dark:border-sky-800 px-4 py-3 text-xs text-sky-900 dark:text-sky-200 leading-relaxed">
                {summary}
              </div>
            )}

            {/* Target Semester Selector */}
            <label className="space-y-1.5 text-xs block">
              <span className="font-semibold text-slate-700 dark:text-slate-300 block">
                {isAr ? 'إضافة المواد والاختبارات والجلسات إلى الفصل:' : 'Target Semester:'}
              </span>
              <select
                value={targetSemesterId}
                onChange={(e) => setTargetSemesterId(e.target.value)}
                className="w-full min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-medium"
              >
                {semesters.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.startDate} → {s.endDate})
                  </option>
                ))}
              </select>
            </label>

            {/* Extracted Semesters */}
            {reviewSemesters.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <CalendarRange className="w-3.5 h-3.5 text-sky-600" />
                  <span>{isAr ? `تواريخ الفصول المستخرجة (${reviewSemesters.length})` : 'Extracted Semesters'}</span>
                </h3>
                <div className="space-y-2">
                  {reviewSemesters.map((sem, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 space-y-2 bg-slate-50/60 dark:bg-slate-950/40"
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={sem.include}
                          onChange={(e) =>
                            setReviewSemesters((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, include: e.target.checked } : x))
                            )
                          }
                          className="w-5 h-5 shrink-0 accent-sky-600 cursor-pointer"
                        />
                        <input
                          type="text"
                          value={sem.name}
                          onChange={(e) =>
                            setReviewSemesters((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x))
                            )
                          }
                          className="flex-1 min-w-0 min-h-11 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <input
                          type="date"
                          value={sem.startDate}
                          onChange={(e) =>
                            setReviewSemesters((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, startDate: e.target.value } : x))
                            )
                          }
                          className="min-w-0 min-h-11 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                        />
                        <input
                          type="date"
                          value={sem.endDate}
                          onChange={(e) =>
                            setReviewSemesters((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, endDate: e.target.value } : x))
                            )
                          }
                          className="min-w-0 min-h-11 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Extracted Subjects */}
            {reviewSubjects.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  {isAr ? `المواد الدراسية (${reviewSubjects.length})` : 'Subjects'}
                </h3>
                <div className="space-y-2">
                  {reviewSubjects.map((sub, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 p-2.5 flex flex-wrap sm:flex-nowrap items-center gap-2 bg-slate-50/60 dark:bg-slate-950/40 min-w-0"
                    >
                      <input
                        type="checkbox"
                        checked={sub.include}
                        onChange={(e) =>
                          setReviewSubjects((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, include: e.target.checked } : x))
                          )
                        }
                        className="w-5 h-5 shrink-0 accent-sky-600 cursor-pointer"
                      />
                      <input
                        type="text"
                        value={sub.name}
                        onChange={(e) =>
                          setReviewSubjects((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x))
                          )
                        }
                        className="flex-1 min-w-0 min-h-11 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium"
                      />
                      <input
                        type="text"
                        value={sub.instructor}
                        placeholder={isAr ? 'الأستاذ' : 'Instructor'}
                        onChange={(e) =>
                          setReviewSubjects((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, instructor: e.target.value } : x))
                          )
                        }
                        className="w-full sm:w-32 min-w-0 min-h-11 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Extracted Exams */}
            {reviewExams.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <GraduationCap className="w-3.5 h-3.5 text-rose-600" />
                  <span>{isAr ? `الاختبارات المستخرجة (${reviewExams.length})` : 'Extracted Exams'}</span>
                </h3>
                <div className="space-y-2">
                  {reviewExams.map((ex, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 space-y-2 bg-slate-50/60 dark:bg-slate-950/40"
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={ex.include}
                          onChange={(e) =>
                            setReviewExams((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, include: e.target.checked } : x))
                            )
                          }
                          className="w-5 h-5 shrink-0 accent-sky-600 cursor-pointer"
                        />
                        <input
                          type="text"
                          value={ex.subjectName}
                          onChange={(e) =>
                            setReviewExams((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, subjectName: e.target.value } : x))
                            )
                          }
                          className="flex-1 min-w-0 min-h-11 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="date"
                          value={ex.examDate}
                          onChange={(e) =>
                            setReviewExams((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, examDate: e.target.value } : x))
                            )
                          }
                          className="min-w-0 min-h-11 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                        />
                        <input
                          type="time"
                          value={ex.examTime}
                          onChange={(e) =>
                            setReviewExams((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, examTime: e.target.value } : x))
                            )
                          }
                          className="min-w-0 min-h-11 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Extracted Sessions */}
            {reviewSessions.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  {isAr ? `الجلسات والمحاضرات (${reviewSessions.length})` : 'Study Sessions'}
                </h3>
                <div className="space-y-2">
                  {reviewSessions.map((ss, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 space-y-2 bg-slate-50/60 dark:bg-slate-950/40"
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={ss.include}
                          onChange={(e) =>
                            setReviewSessions((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, include: e.target.checked } : x))
                            )
                          }
                          className="w-5 h-5 shrink-0 accent-sky-600 cursor-pointer"
                        />
                        <input
                          type="text"
                          value={ss.title}
                          onChange={(e) =>
                            setReviewSessions((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, title: e.target.value } : x))
                            )
                          }
                          className="flex-1 min-w-0 min-h-11 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="date"
                          value={ss.dueDate}
                          onChange={(e) =>
                            setReviewSessions((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, dueDate: e.target.value } : x))
                            )
                          }
                          className="min-w-0 min-h-11 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                        />
                        <input
                          type="time"
                          value={ss.scheduledTime}
                          onChange={(e) =>
                            setReviewSessions((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, scheduledTime: e.target.value } : x))
                            )
                          }
                          className="min-w-0 min-h-11 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                disabled={saving}
                onClick={() => setStep('upload')}
                className="min-h-11 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium cursor-pointer"
              >
                {isAr ? 'تغيير الصورة' : 'Back'}
              </button>

              <button
                type="button"
                disabled={saving}
                onClick={() => void handleConfirmImport()}
                className="min-h-11 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                <span>{isAr ? 'اعتماد وإضافة للفصل' : 'Confirm & Import'}</span>
              </button>
            </div>
          </div>
        )}
      </div>
      <CloudConsentModal
        open={consentOpen}
        language={language}
        summary={
          isAr
            ? 'سيُرسل ملف صورة الجدول التي اخترتها إلى خادم التطبيق ونموذج Gemini لاستخراج المواد والمحاضرات والاختبارات فقط.'
            : 'The selected schedule image will be sent to the app server and Gemini solely to extract subjects, lectures, and exams.'
        }
        onAccept={() => {
          setConsentOpen(false);
          void handleAnalyzeImage(true);
        }}
        onDecline={() => setConsentOpen(false)}
      />
    </BottomSheet>
  );
};
