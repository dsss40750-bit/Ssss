import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  Sun,
  Moon,
  Eye,
  RotateCw,
  FileOutput,
  Play,
  Pause,
  ZoomIn,
  ZoomOut,
  Highlighter,
  StickyNote,
  Stamp,
  Paperclip,
  Undo2,
  Bookmark,
  BookmarkCheck,
  FileText,
  Share2,
  Download,
  FileDown,
  Search,
  Languages,
  Sparkles,
  Calculator,
  Layers,
  GraduationCap,
  Printer,
  Copy,
  Check,
  Loader2,
  Info,
  Type,
  Minus,
  Plus,
  PenTool,
  Eraser,
  Square as SquareIcon,
  ArrowUpRight,
  PenLine,
  Volume2,
  Square as StopIcon,
  BookOpen,
  ScrollText,
  ImageDown,
  Scissors,
  Merge,
  ListTree,
  Grid2x2,
  ChevronRight,
  ChevronLeft,
  Trash2,
  FileCheck2,
  SlidersHorizontal,
} from 'lucide-react';
import type { PdfMetadataSummary, PdfOutlineItem, StrokeToolKind } from '../core/pdfTools.ts';
import { formatMediaBytes } from '../core/mediaAssets.ts';

export type PdfPageTone = 'normal' | 'sepia' | 'night';
export type PdfRotation = 0 | 90 | 180 | 270;
export type PdfScrollSpeed = 'slow' | 'medium' | 'fast';
export type PdfScrollMode = 'continuous' | 'single';

export interface PdfReaderSheetsProps {
  activeSheet:
    | null
    | 'view_mode'
    | 'edit_menu'
    | 'manage'
    | 'share'
    | 'tools'
    | 'reflow'
    | 'more_menu'
    | 'doc_info';
  onClose: () => void;
  pdfDoc: any;
  docTitle: string;
  currentPage: number;
  numPages: number;
  pinsCount: number;
  strokesCount: number;
  currentPageStrokesCount: number;
  pageTone: PdfPageTone;
  onSetPageTone: (tone: PdfPageTone) => void;
  brightness: number; // 0.5..1
  onSetBrightness: (val: number) => void;
  scrollMode: PdfScrollMode;
  onSetScrollMode: (mode: PdfScrollMode) => void;
  pageRotation: PdfRotation;
  currentPageRotation: PdfRotation;
  perPageRotations?: Record<number, PdfRotation>;
  onSetPageRotation: (rot: PdfRotation) => void;
  onRotateCurrentPage: () => void;
  autoScroll: boolean;
  scrollSpeed: PdfScrollSpeed;
  onToggleAutoScroll: () => void;
  onSetScrollSpeed: (speed: PdfScrollSpeed) => void;
  zoom: number;
  onSetZoom: (zoom: number) => void;
  bookmarkedPages: number[];
  onToggleBookmark: (page: number) => void;
  onJumpToPage: (page: number) => void;
  // Outline & Metadata
  outlineItems: PdfOutlineItem[];
  docMetadata: PdfMetadataSummary | null;
  onOpenDocInfo: () => void;
  // TTS (Read Aloud)
  ttsPlaying: boolean;
  ttsRate: number;
  onToggleTts: () => void;
  onStopTts: () => void;
  onSetTtsRate: (rate: number) => void;
  // Reflow
  reflowText: string;
  reflowLoading: boolean;
  reflowFontSize: number;
  reflowLineHeight: number;
  onSetReflowFontSize: (size: number) => void;
  onSetReflowLineHeight: (lh: number) => void;
  onOpenReflow: (pageOverride?: number) => void;
  // Edit tools
  drawMode: boolean;
  activeTool: StrokeToolKind;
  onStartDrawTool: (tool: StrokeToolKind) => void;
  onUndoStroke: () => void;
  onClearPageStrokes: () => void;
  onOpenNote: () => void;
  onOpenStamps: () => void;
  onOpenMedia: () => void;
  onOpenSignature: () => void;
  // Organize (Extract / Merge)
  onExtractPages: (rangeStr: string) => void;
  onMergePdfFile: (file: File) => void;
  // Share / Export
  shareBusy: boolean;
  shareStatus: string | null;
  onShareDocument: () => void;
  onDownloadPdf: () => void;
  onExportAnnotatedPdf: () => void;
  onExportPageAsPng: () => void;
  onExportWordDoc: () => void;
  onExportFullWordDoc: () => void;
  onExportText: () => void;
  onExportAnnotationsSummary: () => void;
  // Tools
  onOpenSearch: () => void;
  onOpenTranslate: () => void;
  onOpenAi: () => void;
  onOpenCalc: () => void;
  onOpenCards: () => void;
  onOpenSelfQuiz: () => void;
  onOpenManageOrganizer: () => void;
  initialManageTab?: 'pages' | 'outline' | 'organize';
  onPrint: () => void;
}

const SheetBackdrop: React.FC<{ onClose: () => void; children: React.ReactNode }> = ({
  onClose,
  children,
}) => (
  <>
    <div
      onClick={onClose}
      className="fixed inset-0 z-[45] bg-slate-950/35 backdrop-blur-[1px]"
      aria-hidden="true"
    />
    {children}
  </>
);

const SheetHeader: React.FC<{
  title: string;
  subtitle?: string;
  onClose: () => void;
}> = ({ title, subtitle, onClose }) => (
  <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-200 dark:border-slate-800">
    <div className="min-w-0">
      <h2 className="text-sm font-bold text-slate-900 dark:text-white truncate">{title}</h2>
      {subtitle && (
        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">{subtitle}</p>
      )}
    </div>
    <button
      type="button"
      onClick={onClose}
      aria-label="إغلاق"
      className="w-8 h-8 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-500 dark:text-slate-300 shrink-0 cursor-pointer"
    >
      <X className="w-4 h-4" />
    </button>
  </div>
);

/** Lazy-rendered real PDF page thumbnail for the Manage Pages sheet */
const PageThumbnailTile: React.FC<{
  pdfDoc: any;
  pageNumber: number;
  active: boolean;
  marked: boolean;
  rotation: number;
  onClick: () => void;
}> = ({ pdfDoc, pageNumber, active, marked, rotation, onClick }) => {
  const hostRef = useRef<HTMLButtonElement | null>(null);
  const [thumbUrl, setThumbUrl] = useState<string | null>(null);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const scrollRoot = el.closest('.overflow-y-auto');
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setInView(true);
          obs.disconnect();
        }
      },
      { root: scrollRoot || null, rootMargin: '120px' }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    if (!inView || !pdfDoc) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const liveCanvas = document.querySelector(`#pdf-page-${pageNumber} canvas`) as HTMLCanvasElement | null;
        if (liveCanvas && liveCanvas.width > 20 && liveCanvas.height > 20 && rotation === 0) {
          const maxW = 140;
          const s = Math.min(1, maxW / liveCanvas.width);
          const tc = document.createElement('canvas');
          tc.width = Math.max(1, Math.round(liveCanvas.width * s));
          tc.height = Math.max(1, Math.round(liveCanvas.height * s));
          const tctx = tc.getContext('2d');
          if (tctx) {
            tctx.fillStyle = '#ffffff';
            tctx.fillRect(0, 0, tc.width, tc.height);
            tctx.drawImage(liveCanvas, 0, 0, tc.width, tc.height);
            if (!cancelled) setThumbUrl(tc.toDataURL('image/jpeg', 0.62));
            return;
          }
        }
        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled) return;
        const baseVp = page.getViewport({ scale: 1, rotation });
        const scale = Math.min(0.45, Math.max(0.14, 140 / Math.max(1, baseVp.width)));
        const vp = page.getViewport({ scale, rotation });
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.floor(vp.width));
        canvas.height = Math.max(1, Math.floor(vp.height));
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvas, canvasContext: ctx, viewport: vp }).promise;
        if (!cancelled) setThumbUrl(canvas.toDataURL('image/jpeg', 0.6));
      } catch {
        // leave plain fallback
      }
    }, 30);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [inView, pdfDoc, pageNumber, rotation]);

  return (
    <button
      ref={hostRef}
      type="button"
      onClick={onClick}
      className={`group flex flex-col items-center gap-1 p-1 rounded-xl border transition cursor-pointer relative ${
        active
          ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/40 ring-1 ring-sky-500'
          : marked
            ? 'border-amber-300 dark:border-amber-700 bg-amber-50/70 dark:bg-amber-950/30'
            : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800'
      }`}
    >
      <div className="w-full aspect-[3/4] rounded-lg overflow-hidden bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-700 flex items-center justify-center">
        {thumbUrl ? (
          <img
            src={thumbUrl}
            alt={`صفحة ${pageNumber}`}
            className="w-full h-full object-contain block"
          />
        ) : (
          <span className="text-[11px] font-bold text-slate-400 tabular-nums">{pageNumber}</span>
        )}
      </div>
      <span
        className={`text-[10px] font-bold tabular-nums leading-none ${
          active ? 'text-sky-700 dark:text-sky-300' : 'text-slate-600 dark:text-slate-300'
        }`}
      >
        {pageNumber}
      </span>
      {marked && (
        <BookmarkCheck className="w-3.5 h-3.5 text-amber-500 absolute top-1.5 left-1.5 drop-shadow" />
      )}
    </button>
  );
};

export const PdfReaderSheets: React.FC<PdfReaderSheetsProps> = ({
  activeSheet,
  onClose,
  pdfDoc,
  docTitle,
  currentPage,
  numPages,
  pinsCount,
  strokesCount,
  currentPageStrokesCount,
  pageTone,
  onSetPageTone,
  brightness,
  onSetBrightness,
  scrollMode,
  onSetScrollMode,
  pageRotation,
  currentPageRotation,
  onSetPageRotation,
  onRotateCurrentPage,
  autoScroll,
  scrollSpeed,
  onToggleAutoScroll,
  onSetScrollSpeed,
  perPageRotations,
  zoom,
  onSetZoom,
  bookmarkedPages,
  onToggleBookmark,
  onJumpToPage,
  outlineItems,
  docMetadata,
  onOpenDocInfo,
  ttsPlaying,
  ttsRate,
  onToggleTts,
  onStopTts,
  onSetTtsRate,
  reflowText,
  reflowLoading,
  reflowFontSize,
  reflowLineHeight,
  onSetReflowFontSize,
  onSetReflowLineHeight,
  onOpenReflow,
  drawMode,
  activeTool,
  onStartDrawTool,
  onUndoStroke,
  onClearPageStrokes,
  onOpenNote,
  onOpenStamps,
  onOpenMedia,
  onOpenSignature,
  onExtractPages,
  onMergePdfFile,
  shareBusy,
  shareStatus,
  onShareDocument,
  onDownloadPdf,
  onExportAnnotatedPdf,
  onExportPageAsPng,
  onExportWordDoc,
  onExportFullWordDoc,
  onExportText,
  onExportAnnotationsSummary,
  onOpenSearch,
  onOpenTranslate,
  onOpenAi,
  onOpenCalc,
  onOpenCards,
  onOpenSelfQuiz,
  onOpenManageOrganizer,
  initialManageTab = 'pages',
  onPrint,
}) => {
  const [jumpVal, setJumpVal] = useState(String(currentPage));
  const [copiedReflow, setCopiedReflow] = useState(false);
  const [manageTab, setManageTab] = useState<'pages' | 'outline' | 'organize'>(initialManageTab);
  const [showThumbnails, setShowThumbnails] = useState(true);
  const [extractRange, setExtractRange] = useState('');
  const [visiblePagesLimit, setVisiblePagesLimit] = useState(150);

  useEffect(() => {
    setJumpVal(String(currentPage));
  }, [currentPage]);

  useEffect(() => {
    if (activeSheet === 'manage') {
      setManageTab(initialManageTab);
      setVisiblePagesLimit((prev) => Math.max(prev, Math.min(numPages, Math.ceil(currentPage / 150) * 150 || 150)));
    }
  }, [activeSheet, initialManageTab, currentPage, numPages]);

  if (!activeSheet) return null;

  const isBookmarked = bookmarkedPages.includes(currentPage);
  const sheetBaseClass =
    'fixed bottom-[calc(3.85rem+env(safe-area-inset-bottom,0px))] left-2 right-2 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 sm:w-[min(94vw,470px)] z-[50] rounded-2xl bg-white/98 dark:bg-[#191c22]/98 backdrop-blur-xl border border-slate-200 dark:border-slate-700/80 shadow-2xl p-3.5 max-h-[calc(100dvh-9rem)] overflow-y-auto overscroll-contain';

  // --- قائمة المزيد (⋮) في الشريط العلوي ---
  if (activeSheet === 'more_menu') {
    return (
      <SheetBackdrop onClose={onClose}>
        <div
          dir="rtl"
          data-floating-card="true"
          className="fixed top-[calc(3.25rem+env(safe-area-inset-top,0px))] left-3 z-50 w-64 rounded-2xl bg-white/98 dark:bg-[#1c2026]/98 backdrop-blur-xl border border-slate-200 dark:border-slate-700 shadow-2xl py-1.5 overflow-hidden"
        >
          <button
            type="button"
            onClick={() => {
              onToggleBookmark(currentPage);
              onClose();
            }}
            className="w-full px-3.5 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
          >
            {isBookmarked ? (
              <BookmarkCheck className="w-4 h-4 text-amber-500 shrink-0" />
            ) : (
              <Bookmark className="w-4 h-4 text-slate-500 shrink-0" />
            )}
            <span>{isBookmarked ? 'إزالة الإشارة المرجعية' : `إضافة إشارة ص ${currentPage}`}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onSetPageTone(pageTone === 'sepia' ? 'normal' : 'sepia');
              onClose();
            }}
            className="w-full px-3.5 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
          >
            <Eye className="w-4 h-4 text-amber-600 shrink-0" />
            <span>{pageTone === 'sepia' ? 'إلغاء وضع راحة العين' : 'وضع راحة العين (دافئ)'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onToggleTts();
              onClose();
            }}
            className="w-full px-3.5 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
          >
            <Volume2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{ttsPlaying ? 'إيقاف القراءة الصوتية' : 'استماع للصفحة (قراءة صوتية)'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onToggleAutoScroll();
              onClose();
            }}
            className="w-full px-3.5 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
          >
            {autoScroll ? (
              <Pause className="w-4 h-4 text-sky-500 shrink-0" />
            ) : (
              <Play className="w-4 h-4 text-sky-500 shrink-0" />
            )}
            <span>{autoScroll ? 'إيقاف التمرير التلقائي' : 'تشغيل التمرير التلقائي'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onOpenReflow();
            }}
            className="w-full px-3.5 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
          >
            <FileOutput className="w-4 h-4 text-blue-600 shrink-0" />
            <span>عرض نص مرن / تصدير Word</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onClose();
              onExportAnnotatedPdf();
            }}
            className="w-full px-3.5 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
          >
            <FileCheck2 className="w-4 h-4 text-teal-600 shrink-0" />
            <span>حفظ نسخة PDF بالتعليقات</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onOpenDocInfo();
            }}
            className="w-full px-3.5 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
          >
            <Info className="w-4 h-4 text-sky-600 shrink-0" />
            <span>معلومات وخصائص الملف</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onClose();
              onPrint();
            }}
            className="w-full px-3.5 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
          >
            <Printer className="w-4 h-4 text-slate-500 shrink-0" />
            <span>طباعة المستند</span>
          </button>

          <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
          <div className="px-3.5 py-2 text-[11px] text-slate-500 dark:text-slate-400">
            <div className="truncate font-semibold text-slate-700 dark:text-slate-200">
              {docTitle}
            </div>
            <div className="tabular-nums mt-0.5">
              {numPages} صفحة · {pinsCount} ملصق · {bookmarkedPages.length} إشارة
            </div>
          </div>
        </div>
      </SheetBackdrop>
    );
  }

  // --- خصائص ومعلومات المستند ---
  if (activeSheet === 'doc_info') {
    const rows = [
      { label: 'اسم الملف', value: docTitle },
      { label: 'عدد الصفحات', value: `${numPages} صفحة` },
      {
        label: 'حجم الملف',
        value: docMetadata?.fileSizeBytes ? formatMediaBytes(docMetadata.fileSizeBytes) : '—',
      },
      { label: 'الملصقات والتعليقات', value: `${pinsCount} ملصق · ${strokesCount} رسم/تظليل` },
      { label: 'الإشارات المرجعية', value: `${bookmarkedPages.length} إشارة` },
      { label: 'عناصر الفهرس المضمن', value: `${outlineItems.length} عنوان` },
      ...(docMetadata?.title ? [{ label: 'العنوان الداخلي', value: docMetadata.title }] : []),
      ...(docMetadata?.author ? [{ label: 'المؤلف', value: docMetadata.author }] : []),
      ...(docMetadata?.subject ? [{ label: 'الموضوع', value: docMetadata.subject }] : []),
      ...(docMetadata?.creator ? [{ label: 'برنامج الإنشاء', value: docMetadata.creator }] : []),
    ];
    return (
      <SheetBackdrop onClose={onClose}>
        <div dir="rtl" data-floating-card="true" className={sheetBaseClass}>
          <div className="space-y-3">
            <SheetHeader title="معلومات وخصائص الملف" subtitle={docTitle} onClose={onClose} />
            <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
              {rows.map((r) => (
                <div
                  key={r.label}
                  className="px-3 py-2 flex items-center justify-between gap-3 text-xs bg-slate-50/50 dark:bg-slate-800/40"
                >
                  <span className="text-slate-500 dark:text-slate-400 shrink-0">{r.label}</span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100 truncate tabular-nums">
                    {r.value}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </SheetBackdrop>
    );
  }

  // --- وضع العرض (View Mode) ---
  if (activeSheet === 'view_mode') {
    return (
      <SheetBackdrop onClose={onClose}>
        <div dir="rtl" data-floating-card="true" className={sheetBaseClass}>
          <div className="space-y-3.5">
            <SheetHeader
              title="وضع العرض"
              subtitle="نمط التقليب، الإضاءة، السطوع، القراءة الصوتية"
              onClose={onClose}
            />

            {/* نمط التصفح: مستمر / صفحة بصفحة */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                نمط عرض الصفحات
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onSetScrollMode('continuous')}
                  className={`h-10 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition ${
                    scrollMode === 'continuous'
                      ? 'bg-sky-600 text-white border-sky-600'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <ScrollText className="w-4 h-4 shrink-0" />
                  <span>تمرير مستمر</span>
                </button>
                <button
                  type="button"
                  onClick={() => onSetScrollMode('single')}
                  className={`h-10 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition ${
                    scrollMode === 'single'
                      ? 'bg-sky-600 text-white border-sky-600'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <BookOpen className="w-4 h-4 shrink-0" />
                  <span>صفحة بصفحة</span>
                </button>
              </div>
            </div>

            {/* إضاءة الصفحة */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                وضع القراءة وإضاءة الورق
              </div>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    {
                      id: 'normal',
                      label: 'نهاري',
                      icon: Sun,
                      swatch: 'bg-white text-slate-900 border-slate-300',
                    },
                    {
                      id: 'sepia',
                      label: 'راحة العين',
                      icon: Eye,
                      swatch: 'bg-amber-50 text-amber-900 border-amber-300',
                    },
                    {
                      id: 'night',
                      label: 'ليلي',
                      icon: Moon,
                      swatch: 'bg-slate-900 text-amber-300 border-slate-700',
                    },
                  ] as const
                ).map((tone) => {
                  const Icon = tone.icon;
                  const active = pageTone === tone.id;
                  return (
                    <button
                      key={tone.id}
                      type="button"
                      onClick={() => onSetPageTone(tone.id)}
                      className={`h-10 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                        active
                          ? 'ring-2 ring-sky-500 border-sky-500 ' + tone.swatch
                          : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{tone.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* شريط السطوع للقراءة المريحة */}
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-bold text-slate-700 dark:text-slate-200">
                <span className="flex items-center gap-1.5">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-sky-600" />
                  سطوع القراءة
                </span>
                <span className="tabular-nums text-sky-600 dark:text-sky-400">
                  {Math.round(brightness * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.5}
                max={1}
                step={0.05}
                value={brightness}
                onChange={(e) => onSetBrightness(Number(e.target.value))}
                aria-label="سطوع القراءة"
                className="w-full accent-sky-600 cursor-pointer"
              />
            </div>

            {/* تدوير الصفحات */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300 flex items-center justify-between">
                <span>تدوير المستند</span>
                <button
                  type="button"
                  onClick={onRotateCurrentPage}
                  className="text-[10px] font-bold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                >
                  تدوير ص {currentPage} فقط ({currentPageRotation}°)
                </button>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {([0, 90, 180, 270] as PdfRotation[]).map((rot) => (
                  <button
                    key={rot}
                    type="button"
                    onClick={() => onSetPageRotation(rot)}
                    className={`h-9 rounded-xl border text-xs font-bold tabular-nums cursor-pointer transition ${
                      pageRotation === rot
                        ? 'bg-sky-600 text-white border-sky-600'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {rot}°
                  </button>
                ))}
              </div>
            </div>

            {/* التكبير وملاءمة العرض */}
            <div className="flex items-center justify-between gap-2 p-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-200">التكبير</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onSetZoom(Math.max(0.75, Number((zoom - 0.25).toFixed(2))))}
                  aria-label="تصغير"
                  className="w-8 h-8 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-center cursor-pointer"
                >
                  <ZoomOut className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onSetZoom(1)}
                  dir="ltr"
                  className="min-w-14 h-8 px-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold tabular-nums cursor-pointer"
                  title="ملاءمة العرض"
                >
                  {Math.round(zoom * 100)}%
                </button>
                <button
                  type="button"
                  onClick={() => onSetZoom(Math.min(3.5, Number((zoom + 0.25).toFixed(2))))}
                  aria-label="تكبير"
                  className="w-8 h-8 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-center cursor-pointer"
                >
                  <ZoomIn className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* القراءة الصوتية للصفحة (TTS) */}
            <div className="flex items-center justify-between gap-2 p-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onToggleTts}
                  className={`px-3 h-9 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition ${
                    ttsPlaying
                      ? 'bg-emerald-600 text-white'
                      : 'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {ttsPlaying ? (
                    <Pause className="w-3.5 h-3.5" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5 text-emerald-600" />
                  )}
                  <span>{ttsPlaying ? 'إيقاف مؤقت' : 'قراءة صوتية'}</span>
                </button>
                {ttsPlaying && (
                  <button
                    type="button"
                    onClick={onStopTts}
                    aria-label="إيقاف"
                    className="w-9 h-9 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 flex items-center justify-center cursor-pointer"
                  >
                    <StopIcon className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <div className="flex items-center gap-1" dir="ltr">
                {[0.85, 1, 1.25, 1.5].map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => onSetTtsRate(r)}
                    className={`px-1.5 h-8 rounded-lg text-[10px] font-bold tabular-nums cursor-pointer ${
                      ttsRate === r
                        ? 'bg-slate-900 text-white dark:bg-emerald-500/20 dark:text-emerald-300'
                        : 'text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-700/60'
                    }`}
                  >
                    {r}x
                  </button>
                ))}
              </div>
            </div>

            {/* التمرير التلقائي */}
            <div className="flex items-center justify-between gap-2 p-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
              <button
                type="button"
                onClick={onToggleAutoScroll}
                className={`px-3 h-9 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition ${
                  autoScroll
                    ? 'bg-sky-600 text-white'
                    : 'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700'
                }`}
              >
                {autoScroll ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                <span>{autoScroll ? 'إيقاف التمرير' : 'تمرير تلقائي'}</span>
              </button>
              <div className="flex items-center gap-1">
                {(
                  [
                    { id: 'slow', label: 'بطيء' },
                    { id: 'medium', label: 'متوسط' },
                    { id: 'fast', label: 'سريع' },
                  ] as const
                ).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => onSetScrollSpeed(s.id)}
                    className={`px-2 h-8 rounded-lg text-[11px] font-semibold cursor-pointer ${
                      scrollSpeed === s.id
                        ? 'bg-slate-900 text-white dark:bg-sky-500/20 dark:text-sky-300'
                        : 'text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-700/60'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            {/* وضع القراءة المرن (Reflow) */}
            <button
              type="button"
              onClick={() => onOpenReflow()}
              className="w-full h-11 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Type className="w-4 h-4" />
              <span>وضع القراءة المرن للنص (Reflow للجوال)</span>
            </button>
          </div>
        </div>
      </SheetBackdrop>
    );
  }

  // --- تعديل وتعليقات (Edit / Annotate) ---
  if (activeSheet === 'edit_menu') {
    const drawTools: Array<{
      id: StrokeToolKind;
      label: string;
      icon: React.FC<{ className?: string }>;
      color: string;
    }> = [
      { id: 'highlighter', label: 'تظليل', icon: Highlighter, color: 'bg-amber-500' },
      { id: 'pen', label: 'قلم حر', icon: PenTool, color: 'bg-sky-600' },
      { id: 'line', label: 'تسطير/خط', icon: Minus, color: 'bg-indigo-600' },
      { id: 'rect', label: 'مستطيل', icon: SquareIcon, color: 'bg-rose-600' },
      { id: 'arrow', label: 'سهم', icon: ArrowUpRight, color: 'bg-purple-600' },
      { id: 'eraser', label: 'ممحاة', icon: Eraser, color: 'bg-slate-700' },
    ];
    return (
      <SheetBackdrop onClose={onClose}>
        <div dir="rtl" data-floating-card="true" className={sheetBaseClass}>
          <div className="space-y-3">
            <SheetHeader
              title="تعديل وتعليقات"
              subtitle="أدوات الرسم، التظليل، التوقيع الرقمي، والملصقات"
              onClose={onClose}
            />

            {/* أدوات التظليل والرسم والأشكال */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                أدوات الرسم والتأشير المباشر
              </div>
              <div className="grid grid-cols-3 gap-2">
                {drawTools.map((tool) => {
                  const Icon = tool.icon;
                  const active = drawMode && activeTool === tool.id;
                  return (
                    <button
                      key={tool.id}
                      type="button"
                      onClick={() => onStartDrawTool(tool.id)}
                      className={`p-2.5 rounded-xl border flex flex-col items-center gap-1.5 text-[11px] font-bold cursor-pointer transition ${
                        active
                          ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 ring-1 ring-sky-500'
                          : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <span
                        className={`w-8 h-8 rounded-lg ${tool.color} text-white flex items-center justify-center`}
                      >
                        <Icon className="w-4 h-4" />
                      </span>
                      <span>{tool.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* الملاحظات والملصقات والتوقيع الرقمي */}
            <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={onOpenSignature}
                className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-blue-50/70 dark:bg-blue-950/30 hover:bg-blue-100/70 flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-slate-100 cursor-pointer"
              >
                <span className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
                  <PenLine className="w-4 h-4" />
                </span>
                <span>توقيع رقمي</span>
              </button>

              <button
                type="button"
                onClick={onOpenNote}
                className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-sky-50/70 dark:bg-sky-950/30 hover:bg-sky-100/70 flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-slate-100 cursor-pointer"
              >
                <span className="w-8 h-8 rounded-lg bg-sky-600 text-white flex items-center justify-center shrink-0">
                  <StickyNote className="w-4 h-4" />
                </span>
                <span>ملاحظة نصية</span>
              </button>

              <button
                type="button"
                onClick={onOpenStamps}
                className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-amber-50/70 dark:bg-amber-950/30 hover:bg-amber-100/70 flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-slate-100 cursor-pointer"
              >
                <span className="w-8 h-8 rounded-lg bg-amber-500 text-white flex items-center justify-center shrink-0">
                  <Stamp className="w-4 h-4" />
                </span>
                <span>ملصقات ورموز</span>
              </button>

              <button
                type="button"
                onClick={onOpenMedia}
                className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-emerald-50/70 dark:bg-emerald-950/30 hover:bg-emerald-100/70 flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-slate-100 cursor-pointer"
              >
                <span className="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
                  <Paperclip className="w-4 h-4" />
                </span>
                <span>وسائط وصوت</span>
              </button>
            </div>

            {currentPageStrokesCount > 0 && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onUndoStroke}
                  className="flex-1 h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Undo2 className="w-4 h-4" />
                  <span>تراجع ({currentPageStrokesCount})</span>
                </button>
                <button
                  type="button"
                  onClick={onClearPageStrokes}
                  className="h-10 px-3 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 text-xs font-bold text-rose-700 dark:text-rose-300 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>مسح الصفحة</span>
                </button>
              </div>
            )}

            <button
              type="button"
              disabled={shareBusy}
              onClick={() => {
                onClose();
                onExportAnnotatedPdf();
              }}
              className="w-full h-10 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <FileCheck2 className="w-4 h-4" />
              <span>حفظ نسخة PDF مدمج بها التعديلات</span>
            </button>
          </div>
        </div>
      </SheetBackdrop>
    );
  }

  // --- إدارة الصفحات (Manage: Thumbnails / Outline / Organize) ---
  if (activeSheet === 'manage') {
    const pagesArray = Array.from({ length: Math.min(numPages, visiblePagesLimit) }, (_, i) => i + 1);
    return (
      <SheetBackdrop onClose={onClose}>
        <div dir="rtl" data-floating-card="true" className={sheetBaseClass}>
          <div className="space-y-3">
            <SheetHeader
              title="إدارة الصفحات"
              subtitle={`${numPages} صفحة · ${pinsCount} ملصق · ${bookmarkedPages.length} إشارة · ${outlineItems.length} عنوان`}
              onClose={onClose}
            />

            {/* تبويبات فرعية نظيفة */}
            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80">
              {(
                [
                  { id: 'pages', label: 'الصفحات', icon: Grid2x2 },
                  { id: 'outline', label: 'الفهرس', icon: ListTree },
                  { id: 'organize', label: 'تنظيم PDF', icon: Scissors },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = manageTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setManageTab(tab.id)}
                    className={`h-9 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 transition cursor-pointer ${
                      active
                        ? 'bg-white dark:bg-slate-900 text-sky-600 dark:text-sky-400 shadow-xs'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {manageTab === 'pages' && (
              <div className="space-y-2.5">
                {/* انتقال سريع + إشارة مرجعية */}
                <div className="flex items-center gap-2">
                  <div className="flex-1 flex items-center gap-1.5">
                    <input
                      type="number"
                      min={1}
                      max={numPages || 1}
                      value={jumpVal}
                      onChange={(e) => setJumpVal(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          onJumpToPage(Number(jumpVal) || 1);
                          onClose();
                        }
                      }}
                      placeholder={`1 - ${numPages}`}
                      className="flex-1 h-9 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-center tabular-nums outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        onJumpToPage(Number(jumpVal) || 1);
                        onClose();
                      }}
                      className="h-9 px-3 rounded-xl bg-sky-600 text-white text-xs font-bold cursor-pointer"
                    >
                      اذهب
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => onToggleBookmark(currentPage)}
                    className={`h-9 px-2.5 rounded-xl border text-xs font-bold flex items-center gap-1 shrink-0 cursor-pointer transition ${
                      isBookmarked
                        ? 'bg-amber-500 text-white border-amber-500'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {isBookmarked ? (
                      <BookmarkCheck className="w-3.5 h-3.5" />
                    ) : (
                      <Bookmark className="w-3.5 h-3.5" />
                    )}
                    <span>{isBookmarked ? 'محفوظة' : 'إشارة'}</span>
                  </button>
                </div>

                <div className="flex items-center justify-between text-[11px] font-bold text-slate-600 dark:text-slate-300">
                  <span>{showThumbnails ? 'معاينة مصغرات الصفحات' : 'أرقام الصفحات السريعة'}</span>
                  <button
                    type="button"
                    onClick={() => setShowThumbnails((v) => !v)}
                    className="text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                  >
                    {showThumbnails ? 'عرض أرقام' : 'عرض مصغرات'}
                  </button>
                </div>

                {showThumbnails ? (
                  <div className="grid grid-cols-4 gap-2 max-h-60 overflow-y-auto p-0.5">
                    {pagesArray.map((p) => (
                      <PageThumbnailTile
                        key={p}
                        pdfDoc={pdfDoc}
                        pageNumber={p}
                        active={p === currentPage}
                        marked={bookmarkedPages.includes(p)}
                        rotation={(pageRotation + (perPageRotations?.[p] ?? 0)) % 360}
                        onClick={() => {
                          onJumpToPage(p);
                          onClose();
                        }}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="grid grid-cols-6 gap-1.5 max-h-52 overflow-y-auto p-1">
                    {pagesArray.map((p) => {
                      const active = p === currentPage;
                      const marked = bookmarkedPages.includes(p);
                      return (
                        <button
                          key={p}
                          type="button"
                          onClick={() => {
                            onJumpToPage(p);
                            onClose();
                          }}
                          className={`h-9 rounded-lg border text-xs font-bold tabular-nums relative transition cursor-pointer ${
                            active
                              ? 'bg-sky-600 text-white border-sky-600 shadow-sm'
                              : marked
                                ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border-amber-300 dark:border-amber-700'
                                : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          {p}
                        </button>
                      );
                    })}
                  </div>
                )}
                {numPages > visiblePagesLimit && (
                  <div className="flex items-center justify-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setVisiblePagesLimit((v) => Math.min(numPages, v + 150))}
                      className="h-8 px-3 rounded-lg bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800 text-[11px] font-bold cursor-pointer"
                    >
                      عرض المزيد ({visiblePagesLimit} / {numPages})
                    </button>
                    <button
                      type="button"
                      onClick={() => setVisiblePagesLimit(numPages)}
                      className="h-8 px-3 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-bold cursor-pointer"
                    >
                      عرض الكل
                    </button>
                  </div>
                )}
              </div>
            )}

            {manageTab === 'outline' && (
              <div className="space-y-3 max-h-72 overflow-y-auto">
                {bookmarkedPages.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-bold text-amber-600 dark:text-amber-400">
                      إشاراتي المرجعية ({bookmarkedPages.length})
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {[...bookmarkedPages]
                        .sort((a, b) => a - b)
                        .map((p) => (
                          <div
                            key={p}
                            className="inline-flex items-center rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 overflow-hidden"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                onJumpToPage(p);
                                onClose();
                              }}
                              className="px-2.5 py-1 text-xs font-bold text-amber-800 dark:text-amber-200 tabular-nums cursor-pointer"
                            >
                              ص {p}
                            </button>
                            <button
                              type="button"
                              onClick={() => onToggleBookmark(p)}
                              aria-label={`حذف إشارة صفحة ${p}`}
                              className="px-1.5 py-1 text-amber-600 hover:bg-amber-100 dark:hover:bg-amber-900/50 cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        ))}
                    </div>
                  </div>
                )}

                <div className="space-y-1">
                  <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                    فهرس المستند (Table of Contents)
                  </div>
                  {outlineItems.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center bg-slate-50 dark:bg-slate-800/50 rounded-xl">
                      لا يحتوي هذا الملف على فهرس مضمّن. يمكنك إضافة إشاراتك المرجعية الخاصة.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
                      {outlineItems.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            onJumpToPage(item.page);
                            onClose();
                          }}
                          style={{ paddingRight: `${12 + item.level * 12}px` }}
                          className="w-full py-2 pl-3 text-right hover:bg-sky-50 dark:hover:bg-sky-950/30 flex items-center justify-between gap-2 text-xs cursor-pointer"
                        >
                          <span className="truncate font-medium text-slate-800 dark:text-slate-100">
                            {item.title}
                          </span>
                          <span className="text-[11px] font-bold text-sky-600 dark:text-sky-400 tabular-nums shrink-0">
                            {item.page}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {manageTab === 'organize' && (
              <div className="space-y-3">
                {shareStatus && (
                  <div className="px-3 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-[11px] font-semibold text-emerald-800 dark:text-emerald-200">
                    {shareStatus}
                  </div>
                )}

                {/* تدوير */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={onRotateCurrentPage}
                    className="h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-bold text-slate-800 dark:text-slate-100 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <RotateCw className="w-3.5 h-3.5 text-sky-600" />
                    <span>تدوير ص {currentPage} (90°)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSetPageRotation((((pageRotation + 90) % 360) as PdfRotation))}
                    className="h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-bold text-slate-800 dark:text-slate-100 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <RotateCw className="w-3.5 h-3.5 text-indigo-600" />
                    <span>تدوير الكل ({pageRotation}°)</span>
                  </button>
                </div>

                {/* استخراج صفحات إلى ملف PDF جديد */}
                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 space-y-2">
                  <div className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                    <Scissors className="w-4 h-4 text-rose-600" />
                    <span>استخراج صفحات إلى ملف PDF جديد</span>
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={extractRange}
                      onChange={(e) => setExtractRange(e.target.value)}
                      dir="ltr"
                      placeholder={`مثال: 1-3, ${currentPage}`}
                      className="flex-1 h-9 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold outline-none"
                    />
                    <button
                      type="button"
                      disabled={shareBusy}
                      onClick={() => onExtractPages(extractRange.trim() || String(currentPage))}
                      className="h-9 px-3 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer shrink-0"
                    >
                      {shareBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : 'استخراج'}
                    </button>
                  </div>
                  <p className="text-[10px] text-slate-500">
                    يعمل 100% بدون إنترنت. اتركه فارغاً لاستخراج الصفحة الحالية ({currentPage}).
                  </p>
                </div>

                {/* دمج ملف PDF آخر */}
                <label className="w-full min-h-11 px-3 rounded-xl border border-dashed border-sky-400 bg-sky-50/70 dark:bg-sky-950/30 hover:bg-sky-100/70 text-xs font-bold text-sky-900 dark:text-sky-100 flex items-center justify-center gap-2 cursor-pointer">
                  <input
                    type="file"
                    accept=".pdf,application/pdf"
                    className="sr-only"
                    onChange={(e) => {
                      const f = e.currentTarget.files?.[0];
                      e.currentTarget.value = '';
                      if (f) onMergePdfFile(f);
                    }}
                  />
                  <Merge className="w-4 h-4 text-sky-600 shrink-0" />
                  <span>دمج ملف PDF آخر مع هذا المستند وتنزيله</span>
                </label>

                <button
                  type="button"
                  disabled={shareBusy}
                  onClick={onExportAnnotatedPdf}
                  className="w-full h-10 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <FileCheck2 className="w-4 h-4" />
                  <span>حفظ الملف بعد التدوير والتعليقات</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </SheetBackdrop>
    );
  }

  // --- مشاركة وتصدير (Share & Export) ---
  if (activeSheet === 'share') {
    return (
      <SheetBackdrop onClose={onClose}>
        <div dir="rtl" data-floating-card="true" className={sheetBaseClass}>
          <div className="space-y-2.5">
            <SheetHeader title="مشاركة وتصدير" subtitle={docTitle} onClose={onClose} />

            {shareStatus && (
              <div className="px-3 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-[11px] font-semibold text-emerald-800 dark:text-emerald-200">
                {shareStatus}
              </div>
            )}

            <div className="space-y-1.5">
              <button
                type="button"
                disabled={shareBusy}
                onClick={onShareDocument}
                className="w-full min-h-10 px-3 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-xs font-bold flex items-center gap-2.5 cursor-pointer"
              >
                {shareBusy ? (
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                ) : (
                  <Share2 className="w-4 h-4 shrink-0" />
                )}
                <span>مشاركة ملف الـ PDF الأصلي</span>
              </button>

              <button
                type="button"
                disabled={shareBusy}
                onClick={onExportAnnotatedPdf}
                className="w-full min-h-10 px-3 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-xs font-bold flex items-center gap-2.5 cursor-pointer"
              >
                <FileCheck2 className="w-4 h-4 shrink-0" />
                <span>تصدير نسخة PDF بالتظليل والرسومات والتوقيع</span>
              </button>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  disabled={shareBusy}
                  onClick={onDownloadPdf}
                  className="min-h-10 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-4 h-4 text-slate-600 dark:text-slate-300 shrink-0" />
                  <span>تنزيل PDF</span>
                </button>

                <button
                  type="button"
                  disabled={shareBusy}
                  onClick={onExportPageAsPng}
                  className="min-h-10 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5 cursor-pointer"
                >
                  <ImageDown className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>الصفحة كصورة PNG</span>
                </button>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  disabled={shareBusy}
                  onClick={onExportWordDoc}
                  className="min-h-10 px-2.5 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/30 text-[11px] font-bold text-blue-900 dark:text-blue-100 flex items-center gap-1.5 cursor-pointer"
                >
                  <FileOutput className="w-4 h-4 text-blue-600 shrink-0" />
                  <span>ص {currentPage} → Word</span>
                </button>

                <button
                  type="button"
                  disabled={shareBusy}
                  onClick={onExportFullWordDoc}
                  className="min-h-10 px-2.5 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/30 text-[11px] font-bold text-indigo-900 dark:text-indigo-100 flex items-center gap-1.5 cursor-pointer"
                >
                  <FileOutput className="w-4 h-4 text-indigo-600 shrink-0" />
                  <span>كل الملف → Word</span>
                </button>
              </div>

              <button
                type="button"
                disabled={shareBusy}
                onClick={onExportText}
                className="w-full min-h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2.5 cursor-pointer"
              >
                <FileText className="w-4 h-4 text-slate-600 dark:text-slate-300 shrink-0" />
                <span>تصدير نص الصفحة {currentPage} (.txt)</span>
              </button>

              <button
                type="button"
                disabled={shareBusy}
                onClick={onExportAnnotationsSummary}
                className="w-full min-h-10 px-3 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 text-xs font-bold text-amber-900 dark:text-amber-100 flex items-center gap-2.5 cursor-pointer"
              >
                <FileDown className="w-4 h-4 text-amber-600 shrink-0" />
                <span>تصدير ملخص الملاحظات والملصقات ({pinsCount})</span>
              </button>
            </div>
          </div>
        </div>
      </SheetBackdrop>
    );
  }

  // --- الأدوات (Tools) — بدون تكرار لأدوات زر (+) أو التعديل أو الإدارة أو المشاركة ---
  if (activeSheet === 'tools') {
    const tools = [
      { id: 'cards', label: 'بطاقات المراجعة', icon: Layers, color: 'bg-emerald-600', action: onOpenCards },
      { id: 'quiz', label: 'اختبار ذاتي', icon: GraduationCap, color: 'bg-rose-600', action: onOpenSelfQuiz },
      { id: 'tts', label: ttsPlaying ? 'إيقاف القراءة' : 'قراءة صوتية', icon: Volume2, color: 'bg-teal-600', action: onToggleTts },
      { id: 'reflow', label: 'قراءة مرنة / Word', icon: FileOutput, color: 'bg-blue-600', action: () => onOpenReflow() },
      { id: 'print', label: 'طباعة', icon: Printer, color: 'bg-indigo-600', action: onPrint },
      { id: 'info', label: 'خصائص الملف', icon: Info, color: 'bg-slate-600', action: onOpenDocInfo },
    ];
    return (
      <SheetBackdrop onClose={onClose}>
        <div dir="rtl" data-floating-card="true" className={sheetBaseClass}>
          <div className="space-y-3">
            <SheetHeader title="أدوات الدراسة والملف" subtitle="أدوات إضافية غير موجودة في زر (+)" onClose={onClose} />
            <div className="grid grid-cols-3 gap-2.5">
              {tools.map((t) => {
                const Icon = t.icon;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      if (t.id !== 'reflow' && t.id !== 'info') onClose();
                      t.action();
                    }}
                    className="flex flex-col items-center gap-1.5 p-2.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition cursor-pointer"
                  >
                    <span className={`w-11 h-11 rounded-2xl ${t.color} text-white flex items-center justify-center shadow-sm`}>
                      <Icon className="w-5 h-5" />
                    </span>
                    <span className="text-[11px] font-bold text-slate-800 dark:text-slate-100 text-center leading-tight">
                      {t.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </SheetBackdrop>
    );
  }

  // --- وضع القراءة المرن للنص (Reflow / Word View) ---
  if (activeSheet === 'reflow') {
    const isRtl = /[\u0600-\u06FF]/.test(reflowText);
    return (
      <SheetBackdrop onClose={onClose}>
        <div
          dir="rtl"
          data-floating-card="true"
          className="fixed inset-x-2 top-[calc(3.5rem+env(safe-area-inset-top,0px))] bottom-[calc(4.25rem+env(safe-area-inset-bottom,0px))] sm:left-1/2 sm:right-auto sm:-translate-x-1/2 sm:w-[min(94vw,680px)] z-50 rounded-2xl bg-white dark:bg-[#191c22] border border-slate-200 dark:border-slate-700 shadow-2xl flex flex-col overflow-hidden"
        >
          <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => {
                  const prev = Math.max(1, currentPage - 1);
                  onJumpToPage(prev);
                  onOpenReflow(prev);
                }}
                aria-label="الصفحة السابقة"
                className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center disabled:opacity-40 cursor-pointer shrink-0"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <span className="text-xs font-bold text-slate-900 dark:text-white tabular-nums whitespace-nowrap">
                ص {currentPage} / {numPages}
              </span>
              <button
                type="button"
                disabled={currentPage >= numPages}
                onClick={() => {
                  const next = Math.min(numPages, currentPage + 1);
                  onJumpToPage(next);
                  onOpenReflow(next);
                }}
                aria-label="الصفحة التالية"
                className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center disabled:opacity-40 cursor-pointer shrink-0"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                aria-label="تصغير الخط"
                onClick={() => onSetReflowFontSize(Math.max(12, reflowFontSize - 2))}
                className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center cursor-pointer"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="text-[11px] font-bold tabular-nums w-6 text-center">{reflowFontSize}</span>
              <button
                type="button"
                aria-label="تكبير الخط"
                onClick={() => onSetReflowFontSize(Math.min(28, reflowFontSize + 2))}
                className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() =>
                  onSetReflowLineHeight(reflowLineHeight >= 2.1 ? 1.45 : reflowLineHeight >= 1.75 ? 2.1 : 1.75)
                }
                title="تباعد الأسطر"
                className="h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 text-[10px] font-bold cursor-pointer"
              >
                {reflowLineHeight >= 2.1 ? 'واسع' : reflowLineHeight >= 1.75 ? 'مريح' : 'ضيق'}
              </button>
              <button
                type="button"
                aria-label="إغلاق"
                onClick={onClose}
                className="w-8 h-8 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div
            className={`flex-1 min-h-0 overflow-y-auto p-4 ${
              pageTone === 'sepia'
                ? 'bg-amber-50/80 text-amber-950'
                : pageTone === 'night'
                  ? 'bg-[#12151c] text-slate-100'
                  : 'bg-white text-slate-900 dark:bg-[#191c22] dark:text-slate-100'
            }`}
          >
            {reflowLoading ? (
              <div className="h-full flex flex-col items-center justify-center gap-2 text-xs text-slate-500">
                <Loader2 className="w-6 h-6 animate-spin text-sky-600" />
                <span>جاري استخراج نص الصفحة {currentPage}...</span>
              </div>
            ) : reflowText.trim() ? (
              <div
                dir={isRtl ? 'rtl' : 'ltr'}
                style={{ fontSize: `${reflowFontSize}px`, lineHeight: reflowLineHeight }}
                className="whitespace-pre-wrap break-words font-normal select-text"
              >
                {reflowText}
              </div>
            ) : (
              <div className="h-full flex flex-col items-center justify-center text-center gap-2 text-xs text-slate-500">
                <FileText className="w-8 h-8 opacity-40" />
                <p>لا يوجد نص قابل للاستخراج في هذه الصفحة (قد تكون الصفحة ممسوحة ضوئياً كصورة).</p>
              </div>
            )}
          </div>

          <div className="px-3 py-2.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={!reflowText.trim()}
              onClick={() => {
                void navigator.clipboard?.writeText(reflowText).then(() => {
                  setCopiedReflow(true);
                  setTimeout(() => setCopiedReflow(false), 1800);
                });
              }}
              className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              {copiedReflow ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedReflow ? 'تم النسخ' : 'نسخ'}</span>
            </button>

            <button
              type="button"
              disabled={!reflowText.trim()}
              onClick={onToggleTts}
              className={`h-9 px-3 rounded-xl text-xs font-bold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer ${
                ttsPlaying
                  ? 'bg-emerald-600 text-white'
                  : 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800'
              }`}
            >
              <Volume2 className="w-3.5 h-3.5" />
              <span>{ttsPlaying ? 'إيقاف' : 'استماع'}</span>
            </button>

            <button
              type="button"
              disabled={!reflowText.trim() || shareBusy}
              onClick={onExportWordDoc}
              className="h-9 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <FileOutput className="w-3.5 h-3.5" />
              <span>Word (.doc)</span>
            </button>

            <button
              type="button"
              disabled={!reflowText.trim() || shareBusy}
              onClick={onExportText}
              className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>(.txt)</span>
            </button>
          </div>
        </div>
      </SheetBackdrop>
    );
  }

  return null;
};

export default PdfReaderSheets;
