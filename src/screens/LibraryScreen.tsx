import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  BookOpen,
  Calendar,
  ChevronLeft,
  ChevronRight,
  FilePlus2,
  Folder,
  FolderInput,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { normalizeArabic } from '../contract/arabic.ts';
import type { TranslationDict } from '../contract/i18n.ts';
import type { DocumentMeta, ReadingState, SemesterItem, Subject } from '../contract/types.ts';
import { getPdfBytes } from '../core/db.ts';
import {
  getAllDocumentIndexes,
  searchAcrossDocuments,
  type PdfIndexProgress,
  type PdfSearchHit,
} from '../core/localPdfIndex.ts';
import { renderPdfCoverThumbnail } from '../core/pdfEngine.ts';

type LibraryMode = 'all' | 'subjects' | 'semester';
type SortMode = 'recent' | 'name' | 'size';

interface LibraryScreenProps {
  t: TranslationDict;
  language: 'ar' | 'en';
  documents: DocumentMeta[];
  trashedDocuments: DocumentMeta[];
  subjects: Subject[];
  semesters: SemesterItem[];
  activeSemesterId: string;
  allDocuments: DocumentMeta[];
  allSubjects: Subject[];
  readingStates: ReadingState[];
  uploadingPdf?: boolean;
  indexProgress?: PdfIndexProgress | null;
  onUploadFiles: (
    files: FileList | File[],
    target?: { subjectId?: string | null; semesterId?: string | null }
  ) => Promise<void>;
  onOpenDocument: (docId: string, page?: number) => void;
  onRenameDocument: (doc: DocumentMeta, nextName: string) => Promise<void>;
  onMoveDocument: (doc: DocumentMeta, subjectId: string | null) => Promise<void>;
  onTrashDocument: (docId: string) => Promise<void>;
  onRestoreDocument: (docId: string) => Promise<void>;
  onHardDeleteDocument: (docId: string) => Promise<void>;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function sortDocsList(list: DocumentMeta[], sortBy: SortMode): DocumentMeta[] {
  return [...list].sort((a, b) => {
    if (sortBy === 'name') return a.name.localeCompare(b.name);
    if (sortBy === 'size') return b.size - a.size;
    const ta = a.lastOpenedAt ? new Date(a.lastOpenedAt).getTime() : new Date(a.updatedAt).getTime();
    const tb = b.lastOpenedAt ? new Date(b.lastOpenedAt).getTime() : new Date(b.updatedAt).getTime();
    return tb - ta;
  });
}

const PdfCoverThumb: React.FC<{
  doc: DocumentMeta;
  accentColor?: string;
  onClick: () => void;
}> = ({ doc, accentColor = '#0284c7', onClick }) => {
  const [coverUrl, setCoverUrl] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setCoverUrl(null);
    void (async () => {
      try {
        const bytes = await getPdfBytes(doc.contentHash);
        if (!bytes || cancelled) return;
        const thumb = await renderPdfCoverThumbnail(doc.contentHash, bytes, 150);
        if (!cancelled && thumb) {
          setCoverUrl(thumb);
        }
      } catch {
        // Use fallback gradient cover cleanly
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [doc.id, doc.contentHash]);

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={doc.name}
      className="relative w-14 aspect-[3/4] shrink-0 rounded-e-lg rounded-s-[3px] overflow-hidden border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 shadow-[0_3px_10px_rgba(15,23,42,0.12)] cursor-pointer group"
    >
      {coverUrl ? (
        <img
          src={coverUrl}
          alt={doc.name}
          className="w-full h-full object-cover object-top group-hover:scale-[1.02] transition-transform"
        />
      ) : (
        <div
          className="w-full h-full flex flex-col justify-between p-1.5 text-white text-start"
          style={{
            background: `linear-gradient(155deg, ${accentColor}, #0f172a)`,
          }}
        >
          <span className="w-4 h-0.5 rounded-full bg-white/45" />
          <span className="text-[8px] font-bold leading-tight line-clamp-3 opacity-95">
            {doc.name.replace(/\.pdf$/i, '').replace(/_/g, ' ')}
          </span>
        </div>
      )}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 start-0 w-1.5 bg-gradient-to-e from-black/25 via-black/10 to-transparent"
      />
    </button>
  );
};

export const LibraryScreen: React.FC<LibraryScreenProps> = ({
  t,
  language,
  documents,
  trashedDocuments,
  subjects,
  semesters,
  activeSemesterId,
  allDocuments,
  allSubjects,
  readingStates,
  uploadingPdf = false,
  indexProgress,
  onUploadFiles,
  onOpenDocument,
  onRenameDocument,
  onMoveDocument,
  onTrashDocument,
  onRestoreDocument,
  onHardDeleteDocument,
}) => {
  const isAr = language === 'ar';
  const [mode, setMode] = useState<LibraryMode>('subjects');
  const [sortBy, setSortBy] = useState<SortMode>('recent');
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [contentHits, setContentHits] = useState<PdfSearchHit[]>([]);
  const [searchingContent, setSearchingContent] = useState(false);
  const [viewTrash, setViewTrash] = useState(false);
  const [selectedSubjectId, setSelectedSubjectId] = useState<string | null>(null);
  const [inArchive, setInArchive] = useState(false);
  const [archiveSemesterId, setArchiveSemesterId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');

  const libraryInputRef = useRef<HTMLInputElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const uploadTargetRef = useRef<{ subjectId?: string | null; semesterId?: string | null }>({});

  const fallbackSemesterId = semesters[0]?.id ?? '';
  const currentSemester = useMemo(
    () => semesters.find((s) => s.id === activeSemesterId) ?? semesters[0] ?? null,
    [semesters, activeSemesterId]
  );

  const archivedSemesters = useMemo(
    () => semesters.filter((s) => s.id !== activeSemesterId),
    [semesters, activeSemesterId]
  );

  const normQuery = normalizeArabic(query);

  useEffect(() => {
    const clean = query.trim();
    if (!searchOpen || clean.length < 2) {
      setContentHits([]);
      setSearchingContent(false);
      return;
    }
    let cancelled = false;
    setSearchingContent(true);
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const allRecords = await getAllDocumentIndexes();
          if (cancelled) return;
          const allowedIds = new Set(documents.map((d) => d.id));
          const scopedRecords =
            allRecords.filter((r) => allowedIds.size === 0 || allowedIds.has(r.docId));
          const hits = searchAcrossDocuments(
            scopedRecords.length > 0 ? scopedRecords : allRecords,
            clean,
            30
          );
          if (!cancelled) {
            setContentHits(hits);
            setSearchingContent(false);
          }
        } catch {
          if (!cancelled) {
            setContentHits([]);
            setSearchingContent(false);
          }
        }
      })();
    }, 150);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, searchOpen, documents]);

  const matchesQuery = (text: string) => {
    if (!normQuery) return true;
    return normalizeArabic(text).includes(normQuery);
  };

  const triggerPdfUpload = (target?: { subjectId?: string | null; semesterId?: string | null }) => {
    uploadTargetRef.current = target ?? {
      subjectId: selectedSubjectId,
      semesterId: inArchive ? archiveSemesterId : activeSemesterId,
    };
    libraryInputRef.current?.click();
  };

  useEffect(() => {
    if (searchOpen) {
      window.setTimeout(() => searchInputRef.current?.focus(), 40);
    } else {
      setQuery('');
    }
  }, [searchOpen]);

  // Helper to get docs & subjects belonging to any specific semesterId
  const getSemesterSubjects = (semId: string) =>
    allSubjects.filter((s) =>
      s.semesterId ? s.semesterId === semId : semId === fallbackSemesterId
    );

  const getSemesterDocs = (semId: string) =>
    allDocuments.filter((d) =>
      d.semesterId ? d.semesterId === semId : semId === fallbackSemesterId
    );

  // Active Archive semester data
  const archiveSemester = useMemo(
    () => semesters.find((s) => s.id === archiveSemesterId) ?? null,
    [semesters, archiveSemesterId]
  );

  const archiveSemSubjects = useMemo(
    () => (archiveSemesterId ? getSemesterSubjects(archiveSemesterId) : []),
    [archiveSemesterId, allSubjects, fallbackSemesterId]
  );

  const archiveSemDocs = useMemo(
    () => (archiveSemesterId ? getSemesterDocs(archiveSemesterId) : []),
    [archiveSemesterId, allDocuments, fallbackSemesterId]
  );

  // Which subjects list is active in the current context (for folder lookup & move dropdown)
  const contextSubjects = inArchive && archiveSemesterId ? archiveSemSubjects : subjects;
  const contextDocs = inArchive && archiveSemesterId ? archiveSemDocs : documents;

  const activeSubject = useMemo(
    () => contextSubjects.find((s) => s.id === selectedSubjectId) ?? null,
    [contextSubjects, selectedSubjectId]
  );

  // Navigation back handler when inside Trash / Subject / Archive
  const handleBack = () => {
    setEditingId(null);
    if (viewTrash) {
      setViewTrash(false);
      return;
    }
    if (selectedSubjectId) {
      setSelectedSubjectId(null);
      return;
    }
    if (inArchive && archiveSemesterId) {
      setArchiveSemesterId(null);
      return;
    }
    if (inArchive) {
      setInArchive(false);
    }
  };

  const isSubView = viewTrash || inArchive || selectedSubjectId !== null;

  const subViewTitle = useMemo(() => {
    if (viewTrash) return t.trashLabel;
    if (selectedSubjectId && activeSubject) return activeSubject.name;
    if (inArchive && archiveSemester) return archiveSemester.name;
    if (inArchive) return isAr ? 'الأرشيف' : 'Archive';
    return t.navLibrary;
  }, [viewTrash, selectedSubjectId, activeSubject, inArchive, archiveSemester, isAr, t.trashLabel, t.navLibrary]);

  // Filtered lists for each context
  const filteredActiveSubjects = useMemo(
    () => subjects.filter((s) => matchesQuery(s.name)),
    [subjects, normQuery]
  );

  const unassignedActiveDocs = useMemo(() => {
    const validIds = new Set(subjects.map((s) => s.id));
    const list = documents.filter(
      (d) => (!d.subjectId || !validIds.has(d.subjectId)) && matchesQuery(d.name)
    );
    return sortDocsList(list, sortBy);
  }, [documents, subjects, normQuery, sortBy]);

  const filteredAllDocs = useMemo(() => {
    const base = viewTrash ? trashedDocuments : documents;
    return sortDocsList(
      base.filter((d) => matchesQuery(d.name)),
      sortBy
    );
  }, [viewTrash, trashedDocuments, documents, normQuery, sortBy]);

  const subjectFolderDocs = useMemo(() => {
    if (!selectedSubjectId) return [];
    return sortDocsList(
      contextDocs.filter((d) => d.subjectId === selectedSubjectId && matchesQuery(d.name)),
      sortBy
    );
  }, [selectedSubjectId, contextDocs, normQuery, sortBy]);

  const filteredArchiveSemesters = useMemo(
    () => archivedSemesters.filter((s) => matchesQuery(s.name)),
    [archivedSemesters, normQuery]
  );

  const filteredArchiveSubjects = useMemo(
    () => archiveSemSubjects.filter((s) => matchesQuery(s.name)),
    [archiveSemSubjects, normQuery]
  );

  const unassignedArchiveDocs = useMemo(() => {
    const validIds = new Set(archiveSemSubjects.map((s) => s.id));
    return sortDocsList(
      archiveSemDocs.filter(
        (d) => (!d.subjectId || !validIds.has(d.subjectId)) && matchesQuery(d.name)
      ),
      sortBy
    );
  }, [archiveSemDocs, archiveSemSubjects, normQuery, sortBy]);

  const BackChevron = isAr ? ChevronRight : ChevronLeft;

  const renderBookCard = (
    doc: DocumentMeta,
    availableSubjects: Subject[],
    options?: { hideSubjectLabel?: boolean; isTrash?: boolean }
  ) => {
    const sub = availableSubjects.find((s) => s.id === doc.subjectId);
    const rs = readingStates.find((r) => r.documentId === doc.id);
    const isEditing = editingId === doc.id;
    const currentPage = rs?.page ?? 1;
    const progressPct = Math.min(
      100,
      Math.round((currentPage / Math.max(1, doc.pageCount)) * 100)
    );

    return (
      <article
        key={doc.id}
        className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col gap-2.5 min-w-0"
      >
        <div className="flex items-start gap-3 min-w-0">
          <PdfCoverThumb
            doc={doc}
            accentColor={sub?.color ?? '#0284c7'}
            onClick={() => {
              if (!options?.isTrash) onOpenDocument(doc.id, currentPage);
            }}
          />

          <div className="flex-1 min-w-0 space-y-1.5">
            {isEditing ? (
              <div className="flex items-center gap-1.5 min-w-0">
                <input
                  type="text"
                  value={editingName}
                  onChange={(e) => setEditingName(e.target.value)}
                  className="flex-1 min-w-0 min-h-9 px-2.5 py-1 rounded-lg border border-sky-600 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                />
                <button
                  type="button"
                  onClick={async () => {
                    if (editingName.trim()) {
                      await onRenameDocument(doc, editingName.trim());
                    }
                    setEditingId(null);
                  }}
                  className="min-h-9 px-2.5 rounded-lg bg-sky-600 text-white text-xs font-medium cursor-pointer"
                >
                  {isAr ? 'حفظ' : 'Save'}
                </button>
                <button
                  type="button"
                  onClick={() => setEditingId(null)}
                  className="min-h-9 px-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs cursor-pointer"
                >
                  {isAr ? 'إلغاء' : 'Cancel'}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  if (!options?.isTrash) onOpenDocument(doc.id, currentPage);
                }}
                className="w-full text-start cursor-pointer"
              >
                <h3
                  dir="auto"
                  title={doc.name}
                  className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate hover:text-sky-600 dark:hover:text-sky-400 transition-colors"
                >
                  {doc.name.replace(/\.pdf$/i, '').replace(/_/g, ' ')}
                </h3>
              </button>
            )}

            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              {!options?.hideSubjectLabel && sub && (
                <>
                  <span className="inline-flex items-center gap-1 font-medium text-slate-700 dark:text-slate-300 truncate max-w-[130px]">
                    <span
                      className="w-1.5 h-1.5 rounded-full shrink-0"
                      style={{ backgroundColor: sub.color }}
                    />
                    <span className="truncate">{sub.name}</span>
                  </span>
                  <span aria-hidden="true">·</span>
                </>
              )}
              <span>
                {doc.pageCount} {isAr ? 'ص' : 'p'}
              </span>
              <span aria-hidden="true">·</span>
              <span>{formatBytes(doc.size)}</span>
              {doc.isPasswordProtected && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-amber-600 dark:text-amber-400 font-medium">
                    {isAr ? 'محمي' : 'Locked'}
                  </span>
                </>
              )}
            </div>

            {!options?.isTrash && (
              <div className="space-y-1 pt-0.5">
                <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  <span>
                    {currentPage}/{doc.pageCount}
                  </span>
                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                    {progressPct}%
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${progressPct}%`,
                      backgroundColor: sub?.color ?? '#0284c7',
                    }}
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 min-w-0">
          {!options?.isTrash ? (
            <>
              <div className="inline-flex items-center gap-1 border border-slate-200 dark:border-slate-700 rounded-lg px-2 h-8 bg-white dark:bg-slate-900 min-w-0">
                <FolderInput className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <select
                  aria-label={isAr ? 'نقل لمادة' : 'Move to subject'}
                  value={doc.subjectId ?? ''}
                  onChange={(e) => void onMoveDocument(doc, e.target.value || null)}
                  className="bg-transparent text-[11px] text-slate-700 dark:text-slate-200 py-0.5 max-w-[115px] focus:outline-none truncate"
                >
                  <option value="">{isAr ? 'بدون مادة' : 'Unassigned'}</option>
                  {availableSubjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => onOpenDocument(doc.id, currentPage)}
                  className="h-8 inline-flex items-center gap-1 px-2.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-semibold cursor-pointer"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>{isAr ? 'قراءة' : 'Read'}</span>
                </button>
                <button
                  type="button"
                  aria-label={t.rename}
                  title={t.rename}
                  onClick={() => {
                    setEditingId(doc.id);
                    setEditingName(doc.name);
                  }}
                  className="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  aria-label={t.moveToTrash}
                  title={t.moveToTrash}
                  onClick={() => void onTrashDocument(doc.id)}
                  className="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </>
          ) : (
            <div className="flex items-center justify-end gap-2 w-full">
              <button
                type="button"
                onClick={() => void onRestoreDocument(doc.id)}
                className="h-8 inline-flex items-center gap-1 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{t.restore}</span>
              </button>
              <button
                type="button"
                onClick={() => void onHardDeleteDocument(doc.id)}
                className="h-8 inline-flex items-center gap-1 px-2.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{t.deletePermanently}</span>
              </button>
            </div>
          )}
        </div>
      </article>
    );
  };

  const renderSubjectFolderCard = (sub: Subject, docsList: DocumentMeta[]) => {
    const count = docsList.filter((d) => d.subjectId === sub.id).length;
    return (
      <button
        key={sub.id}
        type="button"
        onClick={() => setSelectedSubjectId(sub.id)}
        className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 text-start hover:border-slate-300 dark:hover:border-slate-700 active:scale-[0.98] transition-all flex items-center gap-2.5 min-w-0 cursor-pointer"
      >
        <span
          className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
          style={{
            backgroundColor: `${sub.color}1a`,
            color: sub.color,
          }}
        >
          <Folder className="w-5 h-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p dir="auto" className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
            {sub.name}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {count} {isAr ? 'كتاب' : count === 1 ? 'book' : 'books'}
          </p>
        </div>
      </button>
    );
  };

  const renderArchiveRootFolderCard = () => (
    <button
      type="button"
      onClick={() => {
        setInArchive(true);
        setArchiveSemesterId(null);
        setSelectedSubjectId(null);
      }}
      className="rounded-xl border border-amber-200/80 dark:border-amber-900/50 bg-amber-50/50 dark:bg-amber-950/20 p-3 text-start hover:border-amber-300 dark:hover:border-amber-800 active:scale-[0.98] transition-all flex items-center gap-2.5 min-w-0 cursor-pointer"
    >
      <span className="w-9 h-9 rounded-xl bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
        <Archive className="w-5 h-5" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
          {isAr ? 'الأرشيف' : 'Archive'}
        </p>
        <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
          {archivedSemesters.length} {isAr ? 'فصل' : archivedSemesters.length === 1 ? 'term' : 'terms'}
        </p>
      </div>
    </button>
  );

  const canUploadHere =
    !viewTrash && !(inArchive && archiveSemesterId === null);

  return (
    <div className="space-y-3 pb-24 min-w-0">
      <input
        ref={libraryInputRef}
        type="file"
        accept=".pdf,application/pdf"
        multiple
        tabIndex={-1}
        aria-hidden="true"
        className="sr-only"
        onChange={(e) => {
          const picked = e.currentTarget.files ? Array.from(e.currentTarget.files) : [];
          e.currentTarget.value = '';
          if (picked.length > 0) {
            const target = uploadTargetRef.current;
            uploadTargetRef.current = {};
            void onUploadFiles(picked, target);
          }
        }}
      />

      {/* Compact Top Header */}
      {!isSubView ? (
        <div className="flex items-center justify-between gap-2 min-w-0">
          {/* Compact Search + Inline Filter Tabs */}
          <div className="flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              onClick={() => setSearchOpen((v) => !v)}
              aria-label={t.searchPlaceholder}
              className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 border transition-colors cursor-pointer ${
                searchOpen
                  ? 'bg-sky-600 text-white border-sky-600'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              {searchOpen ? <X className="w-5 h-5" /> : <Search className="w-5 h-5" />}
            </button>

            <div
              role="tablist"
              aria-label={isAr ? 'فرز المكتبة' : 'Library view'}
              className="inline-flex items-center rounded-xl bg-slate-100 dark:bg-slate-800/80 p-1 gap-0.5 min-w-0"
            >
              <span className="hidden sm:inline text-[11px] font-medium text-slate-500 dark:text-slate-400 px-1.5">
                {isAr ? 'بحسب:' : 'By:'}
              </span>
              {(
                [
                  { id: 'all', label: isAr ? 'الكل' : 'All' },
                  { id: 'subjects', label: isAr ? 'المواد' : 'Subjects' },
                  { id: 'semester', label: isAr ? 'الفصل' : 'Term' },
                ] as const
              ).map((tab) => {
                const active = mode === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setMode(tab.id)}
                    className={`min-h-8 px-2.5 py-1 rounded-lg text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-white dark:bg-slate-900 text-sky-700 dark:text-sky-400 shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setViewTrash(true)}
            aria-label={t.trashLabel}
            title={t.trashLabel}
            className="relative w-10 h-10 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-center shrink-0 cursor-pointer"
          >
            <Trash2 className="w-5 h-5" />
            {trashedDocuments.length > 0 && (
              <span className="absolute -top-1 -end-1 min-w-4 h-4 px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                {trashedDocuments.length}
              </span>
            )}
          </button>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={handleBack}
              aria-label={isAr ? 'رجوع' : 'Back'}
              className="w-10 h-10 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-center shrink-0 cursor-pointer"
            >
              <BackChevron className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 dir="auto" className="text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                {subViewTitle}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {selectedSubjectId && (
              <button
                type="button"
                disabled={uploadingPdf}
                onClick={() =>
                  triggerPdfUpload({
                    subjectId: selectedSubjectId,
                    semesterId: inArchive ? archiveSemesterId : activeSemesterId,
                  })
                }
                className="min-h-10 inline-flex items-center gap-1.5 px-3 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
              >
                {uploadingPdf ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <FilePlus2 className="w-4 h-4" />
                )}
                <span>{isAr ? 'إضافة كتاب' : 'Add PDF'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setSearchOpen((v) => !v)}
              aria-label={t.searchPlaceholder}
              className={`w-10 h-10 rounded-full flex items-center justify-center border transition-colors cursor-pointer ${
                searchOpen
                  ? 'bg-sky-600 text-white border-sky-600'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              {searchOpen ? <X className="w-5 h-5" /> : <Search className="w-5 h-5" />}
            </button>
          </div>
        </div>
      )}

      {/* Background PDF Indexing Progress Bar */}
      {indexProgress?.active && (
        <div
          role="status"
          className="rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50/90 dark:bg-sky-950/40 px-3 py-2 space-y-1.5"
        >
          <div className="flex items-center justify-between gap-2 text-xs text-sky-900 dark:text-sky-100">
            <span className="truncate font-medium">
              {isAr
                ? `جارٍ فهرسة "${indexProgress.docName.replace(/_/g, ' ')}" للبحث بدون إنترنت…`
                : `Indexing "${indexProgress.docName.replace(/_/g, ' ')}" for offline search…`}
            </span>
            <span className="tabular-nums shrink-0">
              {indexProgress.current}/{indexProgress.total}
            </span>
          </div>
          <div className="h-1.5 rounded-full bg-sky-200/70 dark:bg-sky-900 overflow-hidden">
            <div
              className="h-full bg-sky-600 transition-all duration-200"
              style={{
                width: `${Math.min(100, Math.round((indexProgress.current / Math.max(1, indexProgress.total)) * 100))}%`,
              }}
            />
          </div>
        </div>
      )}

      {/* Collapsible Compact Search Bar + Offline Cross-Document Hits */}
      {searchOpen && (
        <div className="space-y-2 min-w-0">
          <div className="relative min-w-0">
            <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
            <input
              ref={searchInputRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={isAr ? 'ابحث باسم الملف أو داخل نص جميع ملفات PDF…' : 'Search file names or inside all PDFs…'}
              aria-label={isAr ? 'بحث في المكتبة ومحتوى الملفات' : 'Search library and document contents'}
              className="w-full min-h-10 ps-9 pe-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-600"
            />
          </div>
          {query.trim().length >= 2 && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
              <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>
                  {isAr ? 'نتائج البحث داخل نصوص الملفات (محلياً بدون إنترنت)' : 'Matches inside PDF text (offline)'}
                </span>
                <span className="tabular-nums">
                  {searchingContent ? (isAr ? 'جارٍ البحث…' : 'Searching…') : contentHits.length}
                </span>
              </div>
              {contentHits.length === 0 && !searchingContent ? (
                <p className="px-3 py-3 text-xs text-slate-500 dark:text-slate-400">
                  {isAr
                    ? 'لا توجد نتائج داخل النصوص المفهرسة. افتح الملف أو أعد بناء الفهرس من الإعدادات.'
                    : 'No matches in indexed PDF text. Open a file or rebuild the index in Settings.'}
                </p>
              ) : (
                <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                  {contentHits.map((hit, idx) => (
                    <button
                      key={`${hit.docId}_${hit.page}_${idx}`}
                      type="button"
                      onClick={() => onOpenDocument(hit.docId, hit.page)}
                      className="w-full px-3 py-2.5 text-start hover:bg-sky-50/70 dark:hover:bg-sky-950/30 transition-colors cursor-pointer space-y-0.5"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {hit.docName.replace(/_/g, ' ')}
                        </span>
                        <span className="text-sky-700 dark:text-sky-400 font-medium tabular-nums shrink-0">
                          {isAr ? `صفحة ${hit.page}` : `Page ${hit.page}`}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed">
                        {hit.snippet}
                      </p>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* VIEW 1: Trash */}
      {viewTrash && (
        <div className="space-y-3">
          {filteredAllDocs.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 text-center">
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                {isAr ? 'السلة فارغة' : 'Trash empty'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {filteredAllDocs.map((doc) =>
                renderBookCard(doc, allSubjects, { isTrash: true })
              )}
            </div>
          )}
        </div>
      )}

      {/* VIEW 2: Inside a Subject Folder (Current or Archived Semester) */}
      {!viewTrash && selectedSubjectId !== null && (
        <div className="space-y-3">
          {subjectFolderDocs.length > 1 && (
            <div className="flex items-center justify-end gap-1">
              {(
                [
                  { id: 'recent', label: isAr ? 'الأحدث' : 'Recent' },
                  { id: 'name', label: isAr ? 'الاسم' : 'Name' },
                  { id: 'size', label: isAr ? 'الحجم' : 'Size' },
                ] as const
              ).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSortBy(s.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer ${
                    sortBy === s.id
                      ? 'bg-sky-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          )}

          {subjectFolderDocs.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 text-center space-y-3">
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                {isAr ? 'لا توجد كتب بعد' : 'No books yet'}
              </p>
              <button
                type="button"
                disabled={uploadingPdf}
                onClick={() =>
                  triggerPdfUpload({
                    subjectId: selectedSubjectId,
                    semesterId: inArchive ? archiveSemesterId : activeSemesterId,
                  })
                }
                className="min-h-10 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
              >
                {uploadingPdf ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <FilePlus2 className="w-4 h-4" />
                )}
                <span>{isAr ? 'إضافة كتاب' : 'Add PDF'}</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {subjectFolderDocs.map((doc) =>
                renderBookCard(doc, contextSubjects, { hideSubjectLabel: true })
              )}
            </div>
          )}
        </div>
      )}

      {/* VIEW 3: Archive — Level 1 (Previous Semesters List) */}
      {!viewTrash && inArchive && archiveSemesterId === null && (
        <div className="space-y-2.5">
          {filteredArchiveSemesters.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 text-center">
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                {isAr ? 'لا توجد فصول سابقة' : 'No previous semesters'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {filteredArchiveSemesters.map((sem) => {
                const semSubsCount = getSemesterSubjects(sem.id).length;
                const semDocsCount = getSemesterDocs(sem.id).length;
                return (
                  <button
                    key={sem.id}
                    type="button"
                    onClick={() => setArchiveSemesterId(sem.id)}
                    className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 text-start hover:border-slate-300 dark:hover:border-slate-700 active:scale-[0.99] transition-all flex items-center gap-3 cursor-pointer"
                  >
                    <span className="w-10 h-10 rounded-xl bg-amber-100/80 dark:bg-amber-900/40 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
                      <Calendar className="w-5 h-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p dir="auto" className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                        {sem.name}
                      </p>
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                        <span>
                          {semSubsCount} {isAr ? 'مادة' : 'subjects'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {semDocsCount} {isAr ? 'كتاب' : 'books'}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* VIEW 4: Archive — Level 2 (Inside Specific Previous Semester) */}
      {!viewTrash && inArchive && archiveSemesterId !== null && selectedSubjectId === null && (
        <div className="space-y-4">
          {filteredArchiveSubjects.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {filteredArchiveSubjects.map((sub) =>
                renderSubjectFolderCard(sub, archiveSemDocs)
              )}
            </div>
          )}

          {unassignedArchiveDocs.length > 0 && (
            <div className="space-y-2">
              {filteredArchiveSubjects.length > 0 && (
                <h2 className="text-xs font-semibold text-slate-500 dark:text-slate-400 px-0.5">
                  {isAr ? 'ملفات عامة' : 'General files'}
                </h2>
              )}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {unassignedArchiveDocs.map((doc) => renderBookCard(doc, archiveSemSubjects))}
              </div>
            </div>
          )}

          {filteredArchiveSubjects.length === 0 && unassignedArchiveDocs.length === 0 && (
            <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 text-center">
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                {isAr ? 'لا توجد ملفات في هذا الفصل' : 'No files in this semester'}
              </p>
            </div>
          )}
        </div>
      )}

      {/* VIEW 5: Root Library — Mode = 'subjects' (Default Folders View) */}
      {!isSubView && mode === 'subjects' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {filteredActiveSubjects.map((sub) => renderSubjectFolderCard(sub, documents))}
            {matchesQuery(isAr ? 'الأرشيف' : 'Archive') && renderArchiveRootFolderCard()}
          </div>

          {unassignedActiveDocs.length > 0 && (
            <div className="space-y-2">
              <h2 className="text-xs font-semibold text-slate-500 dark:text-slate-400 px-0.5">
                {isAr ? 'بدون مادة' : 'Unassigned'}
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {unassignedActiveDocs.map((doc) => renderBookCard(doc, subjects))}
              </div>
            </div>
          )}

          {filteredActiveSubjects.length === 0 && unassignedActiveDocs.length === 0 && (
            <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 text-center space-y-2.5">
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                {t.noDocumentsYet}
              </p>
              <button
                type="button"
                disabled={uploadingPdf}
                onClick={() => triggerPdfUpload({ subjectId: null, semesterId: activeSemesterId })}
                className="min-h-10 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
              >
                {uploadingPdf ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <FilePlus2 className="w-4 h-4" />
                )}
                <span>{t.addPdf}</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* VIEW 6: Root Library — Mode = 'all' */}
      {!isSubView && mode === 'all' && (
        <div className="space-y-3">
          {filteredAllDocs.length > 1 && (
            <div className="flex items-center justify-end gap-1">
              {(
                [
                  { id: 'recent', label: isAr ? 'الأحدث' : 'Recent' },
                  { id: 'name', label: isAr ? 'الاسم' : 'Name' },
                  { id: 'size', label: isAr ? 'الحجم' : 'Size' },
                ] as const
              ).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSortBy(s.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer ${
                    sortBy === s.id
                      ? 'bg-sky-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          )}

          {filteredAllDocs.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 text-center space-y-2.5">
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                {t.noDocumentsYet}
              </p>
              <button
                type="button"
                disabled={uploadingPdf}
                onClick={() => triggerPdfUpload({ subjectId: null, semesterId: activeSemesterId })}
                className="min-h-10 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
              >
                {uploadingPdf ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <FilePlus2 className="w-4 h-4" />
                )}
                <span>{t.addPdf}</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {filteredAllDocs.map((doc) => renderBookCard(doc, subjects))}
            </div>
          )}
        </div>
      )}

      {/* VIEW 7: Root Library — Mode = 'semester' */}
      {!isSubView && mode === 'semester' && (
        <div className="space-y-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between px-0.5">
              <h2 className="text-xs font-bold text-slate-700 dark:text-slate-200 truncate">
                {currentSemester?.name || (isAr ? 'الفصل الحالي' : 'Current Term')}
              </h2>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {documents.length} {isAr ? 'كتاب' : 'books'}
              </span>
            </div>

            {filteredActiveSubjects.length > 0 ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {filteredActiveSubjects.map((sub) => renderSubjectFolderCard(sub, documents))}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 text-center">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isAr ? 'لا توجد مواد مضافة' : 'No subjects yet'}
                </p>
              </div>
            )}

            {unassignedActiveDocs.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                {unassignedActiveDocs.map((doc) => renderBookCard(doc, subjects))}
              </div>
            )}
          </div>

          <div className="space-y-2">
            <h2 className="text-xs font-bold text-slate-500 dark:text-slate-400 px-0.5">
              {isAr ? 'الأرشيف' : 'Archive'}
            </h2>
            {filteredArchiveSemesters.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 text-center">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isAr ? 'لا توجد فصول سابقة' : 'No previous semesters'}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {filteredArchiveSemesters.map((sem) => {
                  const semSubsCount = getSemesterSubjects(sem.id).length;
                  const semDocsCount = getSemesterDocs(sem.id).length;
                  return (
                    <button
                      key={sem.id}
                      type="button"
                      onClick={() => {
                        setInArchive(true);
                        setArchiveSemesterId(sem.id);
                      }}
                      className="rounded-xl border border-amber-200/70 dark:border-amber-900/40 bg-amber-50/40 dark:bg-amber-950/15 p-3 text-start hover:border-amber-300 dark:hover:border-amber-800 transition-all flex items-center gap-2.5 cursor-pointer"
                    >
                      <span className="w-9 h-9 rounded-xl bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
                        <Archive className="w-5 h-5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p dir="auto" className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {sem.name}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          {semSubsCount} {isAr ? 'مادة' : 'subj'} · {semDocsCount} {isAr ? 'كتاب' : 'books'}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Sleek Small Circular Floating (+) Action Button */}
      {canUploadHere && (
        <button
          type="button"
          disabled={uploadingPdf}
          onClick={() =>
            triggerPdfUpload({
              subjectId: selectedSubjectId,
              semesterId: inArchive ? archiveSemesterId : activeSemesterId,
            })
          }
          aria-label={t.addPdf}
          title={t.addPdf}
          className="fixed bottom-[calc(5.75rem+env(safe-area-inset-bottom,0px))] lg:bottom-8 end-4 sm:end-8 z-20 w-12 h-12 rounded-full bg-sky-600 hover:bg-sky-700 disabled:opacity-60 active:scale-95 text-white shadow-lg shadow-sky-600/30 flex items-center justify-center transition-all cursor-pointer"
        >
          {uploadingPdf ? (
            <Loader2 className="w-5 h-5 animate-spin" />
          ) : (
            <Plus className="w-5 h-5" />
          )}
        </button>
      )}
    </div>
  );
};
