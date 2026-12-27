import React, { useEffect, useRef, useState } from 'react';
import { Image as ImageIcon, Lock, Mic, Paperclip, StickyNote, Video } from 'lucide-react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { Annotation, NormalizedRect } from '../contract/types.ts';

interface TextSpanBox {
  str: string;
  x: number;
  y: number;
  fontSize: number;
}

const TextLayer = React.memo(function TextLayer({ spans }: { spans: TextSpanBox[] }) {
  return (
    <div className="absolute inset-0 overflow-hidden">
      {spans.map((sp, i) => (
        <span
          key={i}
          style={{
            position: 'absolute',
            left: sp.x,
            top: sp.y,
            fontSize: sp.fontSize,
            lineHeight: 1,
            color: 'transparent',
            whiteSpace: 'pre',
          }}
        >
          {sp.str}
        </span>
      ))}
    </div>
  );
});

interface PdfPageViewProps {
  pdfProxy: PDFDocumentProxy;
  pageNumber: number;
  zoom: number;
  estimatedSize: { width: number; height: number };
  scrollRootRef: React.RefObject<HTMLElement | null>;
  registerPageRef: (pageNumber: number, el: HTMLDivElement | null) => void;
  annotations: Annotation[];
  pinPlacementMode: boolean;
  activeAnnId: string | null;
  justDraggedRef: React.MutableRefObject<boolean>;
  onTapPlacePin: (pageNumber: number, nx: number, ny: number) => void;
  onSelectAnnotation: (ann: Annotation) => void;
  onSaveMovedAnnotation: (ann: Annotation, nx: number, ny: number) => void;
  onTextSelected: (pageNumber: number, text: string, rects: NormalizedRect[]) => void;
  onCenterTap?: () => void;
  onDoubleTap?: () => void;
}

function getStickerVisualMeta(ann: Annotation): {
  bg: string;
  icon: React.ReactNode;
} {
  switch (ann.kind) {
    case 'file':
      return {
        bg: '#0d9488',
        icon: <Paperclip className="w-3.5 h-3.5" />,
      };
    case 'image':
      return {
        bg: '#059669',
        icon: <ImageIcon className="w-3.5 h-3.5" />,
      };
    case 'video':
      return {
        bg: '#7c3aed',
        icon: <Video className="w-3.5 h-3.5" />,
      };
    case 'audio':
      return {
        bg: '#0284c7',
        icon: <Mic className="w-3.5 h-3.5" />,
      };
    case 'calc':
      return {
        bg: '#0f766e',
        icon: <span className="text-[11px] font-bold leading-none">=</span>,
      };
    case 'question':
      return {
        bg: '#4f46e5',
        icon: <span className="text-[11px] font-bold leading-none">?</span>,
      };
    default:
      return {
        bg: ann.color || '#d97706',
        icon: <StickyNote className="w-3.5 h-3.5" />,
      };
  }
}

const AnnotationPinItem: React.FC<{
  ann: Annotation;
  isActive: boolean;
  justDraggedRef: React.MutableRefObject<boolean>;
  startPinDrag: (e: React.PointerEvent<HTMLElement>, ann: Annotation) => void;
  onSelectAnnotation: (ann: Annotation) => void;
}> = ({ ann, isActive, justDraggedRef, startPinDrag, onSelectAnnotation }) => {
  const { bg, icon } = getStickerVisualMeta(ann);

  return (
    <div
      style={{
        position: 'absolute',
        left: `${ann.x * 100}%`,
        top: `${ann.y * 100}%`,
        transform: 'translate(-50%, -50%)',
        touchAction: 'none',
      }}
      className={isActive ? 'z-30' : 'z-20'}
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        onPointerDown={(e) => startPinDrag(e, ann)}
        onClick={(e) => {
          e.stopPropagation();
          if (justDraggedRef.current) return;
          onSelectAnnotation(ann);
        }}
        title={ann.title}
        aria-label={ann.title || ann.kind}
        style={{ touchAction: 'none' }}
        className="relative w-10 h-10 -m-1.5 flex items-center justify-center touch-none select-none cursor-grab active:cursor-grabbing group focus:outline-none"
      >
        <span
          style={{ backgroundColor: bg }}
          className={`w-7 h-7 rounded-full shadow-md border-2 border-white flex items-center justify-center text-white transition-transform duration-150 group-hover:scale-110 group-active:scale-95 ${
            isActive ? 'ring-2 ring-sky-500 ring-offset-1' : ''
          }`}
        >
          {icon}
        </span>
        {ann.locked && (
          <span className="absolute top-0.5 end-0.5 w-3.5 h-3.5 rounded-full bg-slate-900 text-white border border-white flex items-center justify-center pointer-events-none">
            <Lock className="w-2 h-2" />
          </span>
        )}
      </button>
    </div>
  );
};

export const PdfPageView: React.FC<PdfPageViewProps> = React.memo(function PdfPageView({
  pdfProxy,
  pageNumber,
  zoom,
  estimatedSize,
  scrollRootRef,
  registerPageRef,
  annotations,
  pinPlacementMode,
  activeAnnId,
  justDraggedRef,
  onTapPlacePin,
  onSelectAnnotation,
  onSaveMovedAnnotation,
  onTextSelected,
  onCenterTap,
  onDoubleTap,
}) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const renderTaskRef = useRef<{ cancel: () => void } | null>(null);
  const lastPointerTapMsRef = useRef<number>(0);

  const [isNearViewport, setIsNearViewport] = useState(pageNumber <= 2);
  const [pageSize, setPageSize] = useState(estimatedSize);
  const [hasMeasured, setHasMeasured] = useState(false);
  const [rendered, setRendered] = useState(false);
  const [textSpans, setTextSpans] = useState<TextSpanBox[]>([]);

  // Keep unmeasured page estimate scaled cleanly with zoom
  useEffect(() => {
    if (!hasMeasured) {
      setPageSize(estimatedSize);
    }
  }, [estimatedSize.width, estimatedSize.height, hasMeasured]);

  useEffect(() => {
    const el = wrapperRef.current;
    registerPageRef(pageNumber, el);
    return () => registerPageRef(pageNumber, null);
  }, [pageNumber, registerPageRef]);

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setIsNearViewport(true);
          } else {
            setIsNearViewport(false);
          }
        }
      },
      {
        root: scrollRootRef.current,
        rootMargin: '750px 0px',
      }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [scrollRootRef]);

  useEffect(() => {
    if (!isNearViewport) {
      if (renderTaskRef.current) {
        try {
          renderTaskRef.current.cancel();
        } catch {
          // ignore
        }
        renderTaskRef.current = null;
      }
      if (canvasRef.current) {
        canvasRef.current.width = 0;
        canvasRef.current.height = 0;
      }
      setRendered(false);
      setTextSpans([]);
      return;
    }

    let cancelled = false;
    async function render() {
      if (!canvasRef.current) return;
      if (renderTaskRef.current) {
        try {
          renderTaskRef.current.cancel();
        } catch {
          // ignore
        }
        renderTaskRef.current = null;
      }

      const pdfPage = await pdfProxy.getPage(pageNumber);
      if (cancelled) return;

      const viewport = pdfPage.getViewport({ scale: zoom });
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(viewport.width * dpr);
      canvas.height = Math.floor(viewport.height * dpr);
      canvas.style.width = `${viewport.width}px`;
      canvas.style.height = `${viewport.height}px`;
      setPageSize({ width: viewport.width, height: viewport.height });
      setHasMeasured(true);

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const task = pdfPage.render({ canvasContext: ctx, viewport, canvas });
      renderTaskRef.current = task;
      try {
        await task.promise;
      } catch (err) {
        const name =
          err && typeof err === 'object' && 'name' in err
            ? String((err as { name: string }).name)
            : '';
        if (name === 'RenderingCancelledException') return;
        throw err;
      } finally {
        if (renderTaskRef.current === task) {
          renderTaskRef.current = null;
        }
      }
      if (cancelled) return;
      setRendered(true);

      const textContent = await pdfPage.getTextContent();
      if (cancelled) return;
      const spans: TextSpanBox[] = [];
      for (const item of textContent.items) {
        if (!('str' in item) || !item.str.trim()) continue;
        const tx = item.transform;
        const [vx, vy] = viewport.convertToViewportPoint(tx[4], tx[5]);
        const fontHeight = Math.hypot(tx[2], tx[3]) * zoom || 12 * zoom;
        spans.push({
          str: item.str,
          x: vx,
          y: vy - fontHeight * 0.85,
          fontSize: fontHeight,
        });
      }
      setTextSpans(spans);
    }

    void render();
    return () => {
      cancelled = true;
      if (renderTaskRef.current) {
        try {
          renderTaskRef.current.cancel();
        } catch {
          // ignore
        }
        renderTaskRef.current = null;
      }
    };
  }, [pdfProxy, pageNumber, zoom, isNearViewport]);

  function handleMouseUp() {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !wrapperRef.current) return;
    const selectedText = sel.toString().trim();
    if (!selectedText) return;

    const containerRect = wrapperRef.current.getBoundingClientRect();
    const range = sel.getRangeAt(0);
    const clientRects = Array.from(range.getClientRects());

    const rects: NormalizedRect[] = clientRects
      .filter((r) => r.width > 2 && r.height > 2)
      .map((r) => ({
        x: Math.max(0, Math.min(1, (r.left - containerRect.left) / containerRect.width)),
        y: Math.max(0, Math.min(1, (r.top - containerRect.top) / containerRect.height)),
        w: Math.max(0.01, Math.min(1, r.width / containerRect.width)),
        h: Math.max(0.01, Math.min(1, r.height / containerRect.height)),
      }));

    if (rects.length > 0) {
      onTextSelected(pageNumber, selectedText, rects);
    }
  }

  function startPinDrag(e: React.PointerEvent<HTMLElement>, ann: Annotation) {
    if (!wrapperRef.current) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.stopPropagation();

    if (ann.locked) {
      // Locked stickers don't drag; clicking opens the modal normally
      return;
    }

    const container = wrapperRef.current;
    const targetBtn = e.currentTarget;
    const pinWrapper = targetBtn.parentElement;
    const startX = e.clientX;
    const startY = e.clientY;
    const pointerId = e.pointerId;
    const threshold = e.pointerType === 'touch' ? 7 : 4;
    let moved = false;

    try {
      targetBtn.setPointerCapture(pointerId);
    } catch {
      // ignore if unsupported
    }

    const computeNorm = (clientX: number, clientY: number) => {
      const rect = container.getBoundingClientRect();
      const nx = Math.max(0.025, Math.min(0.975, (clientX - rect.left) / Math.max(1, rect.width)));
      const ny = Math.max(0.025, Math.min(0.975, (clientY - rect.top) / Math.max(1, rect.height)));
      return { nx, ny };
    };

    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      if (!moved && Math.hypot(ev.clientX - startX, ev.clientY - startY) < threshold) return;
      moved = true;
      if (ev.cancelable) ev.preventDefault();
      const { nx, ny } = computeNorm(ev.clientX, ev.clientY);
      if (pinWrapper) {
        pinWrapper.style.left = `${nx * 100}%`;
        pinWrapper.style.top = `${ny * 100}%`;
      }
    };

    const cleanup = () => {
      try {
        if (targetBtn.hasPointerCapture(pointerId)) {
          targetBtn.releasePointerCapture(pointerId);
        }
      } catch {
        // ignore
      }
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
    };

    const onUp = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      cleanup();
      if (!moved) {
        // Clean Tap: open modal reliably even on touch devices where setPointerCapture might suppress click
        lastPointerTapMsRef.current = Date.now();
        onSelectAnnotation(ann);
        return;
      }
      justDraggedRef.current = true;
      window.setTimeout(() => {
        justDraggedRef.current = false;
      }, 220);
      const { nx, ny } = computeNorm(ev.clientX, ev.clientY);
      onSaveMovedAnnotation(ann, nx, ny);
    };

    const onCancel = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      cleanup();
      if (pinWrapper) {
        pinWrapper.style.left = `${ann.x * 100}%`;
        pinWrapper.style.top = `${ann.y * 100}%`;
      }
    };

    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  }

  return (
    <div
      ref={wrapperRef}
      data-page-number={pageNumber}
      dir="ltr"
      style={{ width: pageSize.width, height: pageSize.height }}
      className={`relative bg-white shadow-sm ring-1 ring-slate-200 select-text shrink-0 ${
        pinPlacementMode ? 'cursor-crosshair' : ''
      }`}
      onDoubleClick={(e) => {
        if (pinPlacementMode || !onDoubleTap) return;
        e.stopPropagation();
        onDoubleTap();
      }}
      onClick={(e) => {
        if (!wrapperRef.current) return;
        const rect = wrapperRef.current.getBoundingClientRect();
        const nx = (e.clientX - rect.left) / Math.max(1, rect.width);
        const ny = (e.clientY - rect.top) / Math.max(1, rect.height);
        if (pinPlacementMode) {
          e.stopPropagation();
          onTapPlacePin(pageNumber, nx, ny);
          return;
        }
        const selected = window.getSelection()?.toString().trim();
        const inCenterZone = nx >= 0.12 && nx <= 0.88 && ny >= 0.12 && ny <= 0.88;
        if (!selected && !justDraggedRef.current && inCenterZone && onCenterTap) {
          e.stopPropagation();
          onCenterTap();
        }
      }}
      onMouseUp={handleMouseUp}
      onTouchEnd={() => window.setTimeout(handleMouseUp, 120)}
    >
      <canvas ref={canvasRef} className="block" />

      {!rendered && (
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-white dark:bg-slate-900 p-6 sm:p-10 space-y-4 pointer-events-none"
        >
          <div className="h-5 w-1/2 rounded bg-slate-200/80 dark:bg-slate-800 animate-pulse" />
          <div className="h-3.5 w-full rounded bg-slate-100 dark:bg-slate-800/70 animate-pulse" />
          <div className="h-3.5 w-11/12 rounded bg-slate-100 dark:bg-slate-800/70 animate-pulse" />
          <div className="h-3.5 w-10/12 rounded bg-slate-100 dark:bg-slate-800/70 animate-pulse" />
          <div className="h-36 w-full rounded-xl bg-slate-100/90 dark:bg-slate-800/50 animate-pulse mt-4" />
        </div>
      )}

      {isNearViewport && textSpans.length > 0 && <TextLayer spans={textSpans} />}

      {/* Normalized Rect Annotations */}
      {annotations
        .filter((a) => a.rects && a.rects.length > 0)
        .map((ann) =>
          ann.rects.map((r, idx) => (
            <div
              key={`${ann.id}-${idx}`}
              onClick={(e) => {
                e.stopPropagation();
                onSelectAnnotation(ann);
              }}
              style={{
                position: 'absolute',
                left: `${r.x * 100}%`,
                top: `${r.y * 100}%`,
                width: `${r.w * 100}%`,
                height: `${r.h * 100}%`,
                backgroundColor:
                  ann.kind === 'highlight' ? 'rgba(253, 224, 71, 0.38)' : 'transparent',
                borderBottom: ann.kind === 'underline' ? '2px solid #0284c7' : undefined,
                cursor: 'pointer',
              }}
            >
              {ann.kind === 'strike' && (
                <div className="w-full h-0.5 bg-rose-600 absolute top-1/2 -translate-y-1/2" />
              )}
            </div>
          ))
        )}

      {/* Uniform Circular Draggable Stickers (Note, Calc, Question, Image, Video, Audio) */}
      {annotations
        .filter((a) => !a.rects || a.rects.length === 0)
        .map((ann) => (
          <AnnotationPinItem
            key={ann.id}
            ann={ann}
            isActive={activeAnnId === ann.id}
            justDraggedRef={justDraggedRef}
            startPinDrag={startPinDrag}
            onSelectAnnotation={(selected) => {
              if (Date.now() - lastPointerTapMsRef.current < 320 && !selected.locked) {
                return;
              }
              onSelectAnnotation(selected);
            }}
          />
        ))}
    </div>
  );
});
