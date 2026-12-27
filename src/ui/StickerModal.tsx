import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Download,
  FileText,
  Image as ImageIcon,
  Loader2,
  Lock,
  Maximize2,
  Mic,
  Minimize2,
  Paperclip,
  Send,
  StickyNote,
  Trash2,
  Unlock,
  Video,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { TranslationDict } from '../contract/i18n.ts';
import type { Annotation } from '../contract/types.ts';
import { getMediaBlob } from '../core/db.ts';
import {
  createScopedMediaObjectUrl,
  formatDurationSeconds,
  formatMediaBytes,
  revokeScopedMediaUrl,
  type ScopedMediaObject,
} from '../core/mediaAssets.ts';
import { createPdfLoadingTask } from '../core/pdfEngine.ts';

function AttachedPdfPageCanvas({
  proxy,
  pageNumber,
  targetWidth,
}: {
  proxy: PDFDocumentProxy;
  pageNumber: number;
  targetWidth: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    let renderTask: { cancel: () => void; promise: Promise<void> } | null = null;

    async function draw() {
      const page = await proxy.getPage(pageNumber);
      if (cancelled || !canvasRef.current) return;
      const baseVp = page.getViewport({ scale: 1 });
      const scale = Math.max(0.4, Math.min(2.2, targetWidth / Math.max(1, baseVp.width)));
      const viewport = page.getViewport({ scale });
      const canvas = canvasRef.current;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(viewport.width * dpr);
      canvas.height = Math.floor(viewport.height * dpr);
      canvas.style.width = `${viewport.width}px`;
      canvas.style.height = `${viewport.height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const task = page.render({ canvasContext: ctx, viewport, canvas });
      renderTask = task;
      await task.promise.catch(() => {});
    }

    void draw();
    return () => {
      cancelled = true;
      if (renderTask) {
        try {
          renderTask.cancel();
        } catch {
          // ignore
        }
      }
    };
  }, [proxy, pageNumber, targetWidth]);

  return (
    <div className="bg-white rounded-lg shadow-xs border border-slate-200 overflow-hidden mx-auto w-fit">
      <canvas ref={canvasRef} className="block max-w-full" />
    </div>
  );
}

function AttachedPdfPreview({
  buffer,
  expanded,
  isAr,
}: {
  buffer: ArrayBuffer;
  expanded: boolean;
  isAr: boolean;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [proxy, setProxy] = useState<PDFDocumentProxy | null>(null);
  const [pageCount, setPageCount] = useState(0);
  const [containerWidth, setContainerWidth] = useState(320);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth;
      if (w > 120) setContainerWidth(Math.max(240, w - 16));
    };
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [expanded]);

  useEffect(() => {
    let cancelled = false;
    const task = createPdfLoadingTask(buffer);
    setError(null);
    setProxy(null);

    void task.promise
      .then((loadedProxy) => {
        if (cancelled) {
          void task.destroy();
          return;
        }
        setProxy(loadedProxy);
        setPageCount(loadedProxy.numPages || 1);
      })
      .catch(() => {
        if (!cancelled) {
          setError(isAr ? 'تعذر عرض صفحات الملف المرفق.' : 'Could not render attached PDF.');
        }
      });

    return () => {
      cancelled = true;
      void task.destroy().catch(() => {});
    };
  }, [buffer, isAr]);

  const maxPreviewPages = Math.min(pageCount, 20);

  return (
    <div
      ref={containerRef}
      dir="ltr"
      className={`overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950 p-2 space-y-2.5 ${
        expanded ? 'max-h-[66vh]' : 'max-h-[44vh]'
      }`}
    >
      {error ? (
        <p dir={isAr ? 'rtl' : 'ltr'} className="text-xs text-amber-700 p-3 text-center">
          {error}
        </p>
      ) : !proxy ? (
        <div className="h-44 flex items-center justify-center text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin" />
        </div>
      ) : (
        Array.from({ length: maxPreviewPages }, (_, i) => i + 1).map((pNum) => (
          <AttachedPdfPageCanvas
            key={pNum}
            proxy={proxy}
            pageNumber={pNum}
            targetWidth={containerWidth}
          />
        ))
      )}
    </div>
  );
}

interface StickerModalProps {
  ann: Annotation;
  isAr: boolean;
  t: TranslationDict;
  draftTitle: string;
  draftBody: string;
  onDraftTitleChange: (val: string) => void;
  onDraftBodyChange: (val: string) => void;
  onBlurDraft: () => void;
  onToggleLock: (ann: Annotation) => void;
  onSendToReview: (ann: Annotation) => void;
  onDeleteAnnotation: (id: string) => void;
  onClose: () => void;
}

export const StickerModal: React.FC<StickerModalProps> = ({
  ann,
  isAr,
  t,
  draftTitle,
  draftBody,
  onDraftTitleChange,
  onDraftBodyChange,
  onBlurDraft,
  onToggleLock,
  onSendToReview,
  onDeleteAnnotation,
  onClose,
}) => {
  const isMediaSticker =
    ann.kind === 'image' ||
    ann.kind === 'video' ||
    ann.kind === 'audio' ||
    ann.kind === 'file';
  const mediaId = typeof ann.payload?.mediaId === 'string' ? ann.payload.mediaId : undefined;
  const attachedMime = typeof ann.payload?.mimeType === 'string' ? ann.payload.mimeType : '';
  const attachedFileName = typeof ann.payload?.fileName === 'string' ? ann.payload.fileName : ann.title;
  const attachedPageCount = Number(ann.payload?.pageCount ?? 0);

  const [mediaObj, setMediaObj] = useState<ScopedMediaObject | null>(null);
  const [pdfBuffer, setPdfBuffer] = useState<ArrayBuffer | null>(null);
  const [loadingMedia, setLoadingMedia] = useState(false);
  const [mediaLoadError, setMediaLoadError] = useState<string | null>(null);
  const [imageZoom, setImageZoom] = useState(1);
  const [expanded, setExpanded] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);

  // Create URL.createObjectURL ONLY while the sticker modal is open,
  // and ALWAYS revokeObjectURL immediately upon close/switch/unmount.
  useEffect(() => {
    setImageZoom(1);
    setExpanded(false);
    setMediaLoadError(null);
    setPdfBuffer(null);

    if (!isMediaSticker || !mediaId) {
      setMediaObj(null);
      setLoadingMedia(false);
      return;
    }

    let cancelled = false;
    let activeUrlToRevoke: string | null = null;
    setLoadingMedia(true);

    void Promise.all([
      createScopedMediaObjectUrl(mediaId),
      ann.kind === 'file' ? getMediaBlob(mediaId) : Promise.resolve(null),
    ])
      .then(async ([loaded, rawRecord]) => {
        if (cancelled) {
          if (loaded?.url) revokeScopedMediaUrl(loaded.url);
          return;
        }
        if (!loaded) {
          setMediaObj(null);
          setMediaLoadError(
            isAr
              ? 'تعذر العثور على الملف المرفق لهذا الملصق في الذاكرة المحلية.'
              : 'Could not find the attached media file in local storage.'
          );
          return;
        }
        activeUrlToRevoke = loaded.url;
        setMediaObj(loaded);

        if (ann.kind === 'file' && rawRecord && (loaded.mimeType.includes('pdf') || attachedMime.includes('pdf'))) {
          const buf = await rawRecord.blob.arrayBuffer();
          if (!cancelled) {
            setPdfBuffer(buf);
          }
        }
      })
      .catch(() => {
        if (!cancelled) {
          setMediaLoadError(
            isAr ? 'حدث خطأ أثناء تحميل الملف من التخزين المحلي.' : 'Failed to load attachment.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingMedia(false);
      });

    return () => {
      cancelled = true;
      if (activeUrlToRevoke) {
        revokeScopedMediaUrl(activeUrlToRevoke);
      }
    };
  }, [ann.id, ann.kind, attachedMime, isMediaSticker, mediaId, isAr]);

  const kindMeta = (() => {
    switch (ann.kind) {
      case 'file':
        return {
          label: isAr ? 'ملف مرفق' : 'Attached File',
          bg: '#0d9488',
          icon: <Paperclip className="w-4 h-4 text-white" />,
        };
      case 'image':
        return {
          label: isAr ? 'ملصق صورة' : 'Image Sticker',
          bg: '#059669',
          icon: <ImageIcon className="w-4 h-4 text-white" />,
        };
      case 'video':
        return {
          label: isAr ? 'ملصق فيديو' : 'Video Sticker',
          bg: '#7c3aed',
          icon: <Video className="w-4 h-4 text-white" />,
        };
      case 'audio':
        return {
          label: isAr ? 'ملصق صوتي' : 'Voice Sticker',
          bg: '#0284c7',
          icon: <Mic className="w-4 h-4 text-white" />,
        };
      case 'calc':
        return {
          label: isAr ? 'حساب علمي' : 'Calculation',
          bg: '#0f766e',
          icon: <span className="text-xs font-bold text-white">=</span>,
        };
      case 'question':
        return {
          label: isAr ? 'سؤال' : 'Question',
          bg: '#4f46e5',
          icon: <span className="text-xs font-bold text-white">?</span>,
        };
      default:
        return {
          label: isAr ? 'ملصق ملاحظة' : 'Note Sticker',
          bg: ann.color || '#d97706',
          icon: <StickyNote className="w-4 h-4 text-white" />,
        };
    }
  })();

  const durationSec = Number(ann.payload?.durationSec ?? mediaObj?.durationSec ?? 0);
  const sizeBytes = Number(ann.payload?.sizeBytes ?? mediaObj?.sizeBytes ?? 0);

  async function toggleFullscreenVideo() {
    const el = videoRef.current;
    if (el && typeof el.requestFullscreen === 'function' && !document.fullscreenElement) {
      try {
        await el.requestFullscreen();
        return;
      } catch {
        // Fallback to expanded modal size
      }
    }
    setExpanded((v) => !v);
  }

  const modal = (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-6"
      onClick={() => {
        onBlurDraft();
        onClose();
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full ${
          expanded ? 'sm:max-w-5xl' : 'sm:max-w-lg'
        } max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xl overflow-hidden pb-safe sheet-slide-up`}
      >
        <div className="sm:hidden pt-2.5 flex justify-center shrink-0">
          <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>
        {/* Modal Header */}
        <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              style={{ backgroundColor: kindMeta.bg }}
              className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 shadow-xs"
            >
              {kindMeta.icon}
            </span>
            <div className="min-w-0">
              <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 tabular-nums">
                <span>{kindMeta.label}</span>
                <span aria-hidden="true">·</span>
                <span>{isAr ? `صفحة ${ann.page}` : `Page ${ann.page}`}</span>
                {durationSec > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{formatDurationSeconds(durationSec)}</span>
                  </>
                )}
                {sizeBytes > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{formatMediaBytes(sizeBytes)}</span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => onToggleLock(ann)}
              title={ann.locked ? (isAr ? 'فك القفل' : 'Unlock') : isAr ? 'قفل الموضع' : 'Lock'}
              aria-label={ann.locked ? 'Unlock sticker' : 'Lock sticker'}
              className={`min-h-10 min-w-10 rounded-xl inline-flex items-center justify-center border transition-colors cursor-pointer ${
                ann.locked
                  ? 'border-amber-300 bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:border-amber-700 dark:text-amber-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              {ann.locked ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => {
                onBlurDraft();
                onClose();
              }}
              aria-label={isAr ? 'إغلاق' : 'Close'}
              className="min-h-10 min-w-10 rounded-xl inline-flex items-center justify-center border border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4">
          <input
            type="text"
            value={draftTitle}
            disabled={ann.locked}
            onChange={(e) => onDraftTitleChange(e.target.value)}
            onBlur={onBlurDraft}
            placeholder={isAr ? 'عنوان الملصق...' : 'Sticker title...'}
            className="w-full text-sm font-semibold bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2.5 focus:outline-none focus:ring-2 focus:ring-sky-500 disabled:opacity-70"
          />

          {/* Media Stage */}
          {isMediaSticker && (
            <div className="space-y-2.5">
              {loadingMedia ? (
                <div
                  aria-busy="true"
                  className="h-44 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800/70 animate-pulse flex flex-col items-center justify-center gap-2 p-4"
                >
                  <div className="h-4 w-32 rounded bg-slate-200 dark:bg-slate-700" />
                  <div className="h-3 w-48 rounded bg-slate-200/70 dark:bg-slate-700/70" />
                </div>
              ) : mediaLoadError ? (
                <div
                  role="alert"
                  className="p-3.5 rounded-xl border border-amber-200 bg-amber-50 text-amber-900 text-xs flex items-center gap-2"
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
                  <span>{mediaLoadError}</span>
                </div>
              ) : mediaObj ? (
                <>
                  {ann.kind === 'image' && (
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setImageZoom((z) => Math.max(0.75, Number((z - 0.25).toFixed(2))))
                            }
                            aria-label={isAr ? 'تصغير الصورة' : 'Zoom out image'}
                            className="min-h-10 min-w-10 rounded-lg border border-slate-200 dark:border-slate-700 inline-flex items-center justify-center hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <ZoomOut className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setImageZoom(1)}
                            className="min-h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium tabular-nums hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            {Math.round(imageZoom * 100)}%
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setImageZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))
                            }
                            aria-label={isAr ? 'تكبير الصورة' : 'Zoom in image'}
                            className="min-h-10 min-w-10 rounded-lg border border-slate-200 dark:border-slate-700 inline-flex items-center justify-center hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <ZoomIn className="w-4 h-4" />
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => setExpanded((e) => !e)}
                          className="min-h-10 inline-flex items-center gap-1.5 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          {expanded ? (
                            <>
                              <Minimize2 className="w-3.5 h-3.5" />
                              <span>{isAr ? 'الحجم العادي' : 'Normal'}</span>
                            </>
                          ) : (
                            <>
                              <Maximize2 className="w-3.5 h-3.5" />
                              <span>{isAr ? 'تكبير النافذة' : 'Expand'}</span>
                            </>
                          )}
                        </button>
                      </div>

                      <div
                        className={`overflow-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950 p-2 flex items-center justify-center ${
                          expanded ? 'max-h-[68vh]' : 'max-h-[46vh]'
                        }`}
                      >
                        <img
                          src={mediaObj.url}
                          alt={draftTitle || ann.title}
                          referrerPolicy="no-referrer"
                          style={{
                            width: `${Math.round(imageZoom * 100)}%`,
                            maxWidth: imageZoom > 1 ? 'none' : '100%',
                          }}
                          className="h-auto rounded-lg object-contain select-none transition-all duration-150"
                        />
                      </div>
                    </div>
                  )}

                  {ann.kind === 'video' && (
                    <div className="space-y-2.5">
                      <div className="rounded-xl overflow-hidden bg-black border border-slate-200 dark:border-slate-800">
                        <video
                          ref={videoRef}
                          src={mediaObj.url}
                          controls
                          playsInline
                          preload="metadata"
                          className={`w-full ${expanded ? 'max-h-[68vh]' : 'max-h-[46vh]'} mx-auto`}
                        />
                      </div>
                      <div className="flex items-center justify-end">
                        <button
                          type="button"
                          onClick={() => void toggleFullscreenVideo()}
                          className="min-h-10 inline-flex items-center gap-1.5 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Maximize2 className="w-3.5 h-3.5" />
                          <span>{isAr ? 'تكبير الفيديو' : 'Fullscreen'}</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {ann.kind === 'audio' && (
                    <div className="rounded-xl border border-sky-200 dark:border-sky-900/60 bg-sky-50/70 dark:bg-sky-950/20 p-3.5 space-y-2">
                      <div className="flex items-center gap-2 text-xs font-medium text-sky-800 dark:text-sky-300">
                        <Mic className="w-4 h-4 shrink-0" />
                        <span>
                          {isAr ? 'تشغيل التسجيل الصوتي المرفق' : 'Play Attached Audio'}
                        </span>
                      </div>
                      <audio controls src={mediaObj.url} className="w-full" />
                    </div>
                  )}

                  {ann.kind === 'file' && (
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2 rounded-xl border border-teal-200 dark:border-teal-900/60 bg-teal-50/70 dark:bg-teal-950/20 px-3 py-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <FileText className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate" dir="auto">
                              {attachedFileName}
                            </p>
                            {attachedPageCount > 0 && (
                              <p className="text-[11px] text-slate-500 tabular-nums">
                                {isAr ? `${attachedPageCount} صفحات` : `${attachedPageCount} pages`}
                              </p>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => setExpanded((e) => !e)}
                            className="min-h-9 inline-flex items-center gap-1 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium cursor-pointer"
                          >
                            {expanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                            <span>{expanded ? (isAr ? 'تصغير' : 'Normal') : isAr ? 'تكبير' : 'Expand'}</span>
                          </button>
                          <a
                            href={mediaObj.url}
                            download={attachedFileName || 'attachment.pdf'}
                            className="min-h-9 inline-flex items-center gap-1 px-2.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-medium"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>{isAr ? 'حفظ' : 'Save'}</span>
                          </a>
                        </div>
                      </div>

                      {pdfBuffer && (
                        <AttachedPdfPreview buffer={pdfBuffer} expanded={expanded} isAr={isAr} />
                      )}
                    </div>
                  )}
                </>
              ) : null}
            </div>
          )}

          {ann.selectedText && (
            <div className="p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200/80 dark:border-amber-900/60 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
              {ann.selectedText}
            </div>
          )}

          <textarea
            rows={3}
            value={draftBody}
            disabled={ann.locked}
            onChange={(e) => onDraftBodyChange(e.target.value)}
            onBlur={onBlurDraft}
            placeholder={isAr ? 'اكتب ملاحظة مرفقة...' : 'Write annotation note...'}
            className="w-full text-xs sm:text-sm p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-sky-500 disabled:opacity-70"
          />
        </div>

        {/* Modal Footer */}
        <div className="px-4 py-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 shrink-0 bg-slate-50/60 dark:bg-slate-900/80">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onDeleteAnnotation(ann.id)}
              className="min-h-11 inline-flex items-center gap-1.5 px-3.5 rounded-xl border border-rose-200 dark:border-rose-900 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-xs font-medium cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              <span>{isAr ? 'حذف الملصق' : 'Delete'}</span>
            </button>
            <button
              type="button"
              onClick={() => onSendToReview(ann)}
              className="min-h-11 inline-flex items-center gap-1.5 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5 text-sky-600" />
              <span>{t.sendToReview}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              onBlurDraft();
              onClose();
            }}
            className="min-h-11 px-4 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold cursor-pointer"
          >
            {isAr ? 'حفظ وإغلاق' : 'Done'}
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modal, document.body) : modal;
};
