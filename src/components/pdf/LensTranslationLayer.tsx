import React, { useEffect, useRef, useState } from 'react';
import { BookOpen, Check, Copy, Languages, X } from 'lucide-react';
import type { LensOverlayBlock, LensTranslationData } from '../../core/pdfLensLayout.ts';
import { copyTextSafely } from '../../core/copyText.ts';

export interface LensStickerPinLike {
  id: string;
  pageNumber: number;
  xPct: number;
  yPct: number;
  label: string;
  lensData?: LensTranslationData;
}

interface LensOverlayBlocksProps {
  lensData: LensTranslationData;
  displayWidth?: number;
  displayHeight: number;
  pageTone: 'normal' | 'sepia' | 'night';
}

function estimateWrappedLineCount(
  text: string,
  usableWidthPx: number,
  fontPx: number,
  charWidthFactor: number
): number {
  const charsPerLine = Math.max(4, Math.floor(usableWidthPx / (fontPx * charWidthFactor)));
  const paragraphs = text.split(/\r?\n/);
  let totalLines = 0;

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      totalLines += 1;
      continue;
    }
    const words = trimmed.split(/\s+/);
    let lineLen = 0;
    let lines = 1;
    for (const word of words) {
      if (lineLen === 0) {
        if (word.length > charsPerLine) {
          lines += Math.floor((word.length - 1) / charsPerLine);
          lineLen = word.length % charsPerLine || charsPerLine;
        } else {
          lineLen = word.length;
        }
      } else if (lineLen + 1 + word.length <= charsPerLine) {
        lineLen += 1 + word.length;
      } else {
        lines += 1;
        if (word.length > charsPerLine) {
          lines += Math.floor((word.length - 1) / charsPerLine);
          lineLen = word.length % charsPerLine || charsPerLine;
        } else {
          lineLen = word.length;
        }
      }
    }
    totalLines += lines;
  }

  return Math.max(1, totalLines);
}

function renderTextWithFormulaBdi(text: string, isRtl: boolean): React.ReactNode {
  if (!isRtl) return text;
  const formulaRegex = /((?:[A-Za-z][A-Za-z0-9]*\s*=\s*)?\d+(?:\.\d+)?\s*[A-Za-zµΩ°]+(?:\/[A-Za-z0-9^²³()*]+)+|[A-Za-z][A-Za-z0-9]*\s*=\s*[A-Za-z0-9()+\-*/.^²³_]+(?:\s*[A-Za-zµΩ°/]+)?)/g;
  const parts = text.split(formulaRegex);
  if (parts.length <= 1) return text;
  return parts.map((part, i) =>
    i % 2 === 1 ? (
      <bdi key={i} dir="ltr" className="inline-block whitespace-nowrap">
        {part}
      </bdi>
    ) : (
      part
    )
  );
}

function computeFittedFontPx(
  block: LensOverlayBlock,
  displayWidth: number,
  displayHeight: number,
  isRegionSingle: boolean
): { fontPx: number; lineHeight: number; estimatedLines: number } {
  const pageW = displayWidth > 0 ? displayWidth : displayHeight * 0.72;
  const boxW = Math.max(18, (block.wPct / 100) * pageW);
  const boxH = Math.max(10, (block.hPct / 100) * displayHeight);

  const text = block.translated.trim();
  const isArabic = /[\u0600-\u06FF]/.test(text);
  // Arabic glyphs are visually tighter horizontally and benefit from slightly looser line leading
  const charWidthFactor = isArabic ? 0.44 : 0.53;
  const lineHeight = isRegionSingle ? 1.4 : isArabic ? 1.24 : 1.18;

  const padX = boxH < 17 ? 4 : 8;
  const padY = boxH < 17 ? 0 : 2;
  const usableW = Math.max(12, boxW - padX);
  const usableH = Math.max(8, boxH - padY);

  const baseFont = block.fontSizePct
    ? Math.max(7.2, Math.min(22, (block.fontSizePct / 100) * displayHeight * 0.92))
    : Math.max(8.5, Math.min(15, isRegionSingle ? 13 : boxH * 0.62));

  // Region single blocks grow vertically (minHeight + overflow-y-auto), so keep comfortable reading size
  if (isRegionSingle) {
    return {
      fontPx: Math.max(10.5, Math.min(14, baseFont)),
      lineHeight,
      estimatedLines: estimateWrappedLineCount(text, usableW, Math.max(10.5, Math.min(14, baseFont)), charWidthFactor),
    };
  }

  // Reserve room for Arabic ascenders and descenders (ل، ن، ر، ي، ج) inside tight heading boxes
  const maxSingleFont = Math.min(baseFont, usableH / (isArabic ? 1.18 : 1.08));
  let bestFont = Math.max(5.5, maxSingleFont);
  let bestLines = 1;

  // Step down from ideal size until text wraps cleanly inside the box height
  for (let candidate = maxSingleFont; candidate >= 5.5; candidate -= 0.35) {
    const lines = estimateWrappedLineCount(text, usableW, candidate, charWidthFactor);
    const neededH = lines * candidate * lineHeight;
    bestFont = candidate;
    bestLines = lines;
    if (neededH <= usableH * 1.03) {
      break;
    }
  }

  return {
    fontPx: Math.max(5.5, Math.min(maxSingleFont, bestFont)),
    lineHeight,
    estimatedLines: bestLines,
  };
}

/**
 * Renders Google Lens-style translated text blocks directly over the PDF page text.
 * Uses 100% opaque tone-matched surfaces and wrap-aware font fitting so original
 * text never ghosts through and translations stay crisp and legible.
 */
export const LensOverlayBlocks: React.FC<LensOverlayBlocksProps> = ({
  lensData,
  displayWidth,
  displayHeight,
  pageTone,
}) => {
  const [peekBlock, setPeekBlock] = useState<LensOverlayBlock | null>(null);
  const [copiedPeek, setCopiedPeek] = useState(false);

  const isRegionSingle =
    lensData.scope === 'region' && lensData.blocks.length === 1;

  // Fully opaque surfaces matched to exact PDF canvas tones (.pdf-canvas-night renders white as ~#1c1c1c)
  const surfaceClass =
    pageTone === 'night'
      ? 'bg-[#1c1c1c] text-[#f1f3f5] border-white/10'
      : pageTone === 'sepia'
        ? 'bg-[#f4ebd3] text-[#2d2417] border-amber-900/15'
        : 'bg-white text-slate-900 border-slate-200/70';

  const resolvedPageW = displayWidth && displayWidth > 0 ? displayWidth : displayHeight * 0.72;

  return (
    <div
      className="absolute inset-0 z-[15] pointer-events-none"
      data-lens-overlay={lensData.scope}
    >
      {lensData.blocks.map((block, idx) => {
        const dir = block.dir ?? (lensData.targetLang === 'ar' ? 'rtl' : 'ltr');
        const boxPxH = (block.hPct / 100) * displayHeight;
        const isTiny = boxPxH < 17;
        const { fontPx, lineHeight, estimatedLines } = computeFittedFontPx(
          block,
          resolvedPageW,
          displayHeight,
          isRegionSingle
        );
        const hasTerms = Boolean(block.glossaryTerms && block.glossaryTerms.length > 0);
        const centerVertically = !isRegionSingle && (isTiny || estimatedLines <= 2);

        return (
          <div
            key={idx}
            dir={dir}
            data-floating-card="true"
            onClick={(e) => {
              e.stopPropagation();
              const sel = window.getSelection()?.toString().trim();
              if (!sel) setPeekBlock(block);
            }}
            style={{
              left: `${block.xPct}%`,
              top: `${block.yPct}%`,
              width: `${block.wPct}%`,
              height: isRegionSingle ? undefined : `${block.hPct}%`,
              minHeight: isRegionSingle ? `${block.hPct}%` : undefined,
              fontSize: `${fontPx.toFixed(1)}px`,
              lineHeight,
            }}
            className={`absolute rounded-[3px] pointer-events-auto select-text break-words overflow-hidden cursor-pointer ${surfaceClass} ${
              isRegionSingle
                ? 'p-2.5 rounded-lg border shadow-sm overflow-y-auto max-h-[65%]'
                : isTiny
                  ? 'px-[2px] py-0 border-0 flex items-center'
                  : centerVertically
                    ? 'px-1 py-[1px] border-0 flex items-center'
                    : 'px-1 py-[1px] border-0 flex items-start'
            } ${dir === 'rtl' ? 'text-right' : 'text-left'} ${
              hasTerms && !isTiny ? 'ring-1 ring-emerald-500/18' : ''
            }`}
          >
            <span className="w-full select-text whitespace-pre-wrap overflow-hidden">
              {renderTextWithFormulaBdi(block.translated, dir === 'rtl')}
            </span>
          </div>
        );
      })}

      {peekBlock && (
        <div
          className="fixed inset-0 z-[72] flex items-end sm:items-center justify-center p-3 pointer-events-auto bg-slate-950/30 backdrop-blur-[1px]"
          onClick={(e) => {
            e.stopPropagation();
            setPeekBlock(null);
          }}
        >
          <div
            dir="rtl"
            data-floating-card="true"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md max-h-[70dvh] rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden flex flex-col"
          >
            <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
              <span className="text-xs font-bold text-indigo-600 dark:text-indigo-400">
                معاينة النص المترجم
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    void copyTextSafely(peekBlock.translated).then((ok) => {
                      if (!ok) return;
                      setCopiedPeek(true);
                      window.setTimeout(() => setCopiedPeek(false), 1500);
                    });
                  }}
                  className="h-8 px-2.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  {copiedPeek ? (
                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedPeek ? 'نُسخ' : 'نسخ'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPeekBlock(null)}
                  className="w-8 h-8 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center cursor-pointer"
                  aria-label="إغلاق"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-3.5 space-y-3 overflow-y-auto select-text">
              <p
                dir={peekBlock.dir ?? (lensData.targetLang === 'ar' ? 'rtl' : 'ltr')}
                className="text-sm leading-relaxed text-slate-900 dark:text-slate-100 whitespace-pre-wrap select-text"
              >
                {peekBlock.translated}
              </p>

              {peekBlock.glossaryTerms && peekBlock.glossaryTerms.length > 0 && (
                <div className="pt-2.5 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
                  <div className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1">
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>مصطلحات علمية معتمدة في هذه الفقرة</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {peekBlock.glossaryTerms.map((term, i) => (
                      <span
                        key={i}
                        className="px-2 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-[11px] text-emerald-900 dark:text-emerald-200"
                      >
                        <strong dir="ltr">{term.src}</strong> ← {term.dst}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {peekBlock.original && (
                <details className="pt-1">
                  <summary className="text-[11px] font-semibold text-slate-500 cursor-pointer">
                    النص الأصلي
                  </summary>
                  <p
                    dir={lensData.targetLang === 'ar' ? 'ltr' : 'rtl'}
                    className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed whitespace-pre-wrap select-text"
                  >
                    {peekBlock.original}
                  </p>
                </details>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

interface TranslationStickerPinProps {
  pin: LensStickerPinLike;
  overlayVisible: boolean;
  disabled?: boolean;
  pageWrapperRef: React.RefObject<HTMLDivElement | null>;
  onToggleOverlay: (pinId: string) => void;
  onMovePin: (pinId: string, xPct: number, yPct: number) => void;
  onDeletePin: (pinId: string) => void;
  onDeleteZoneStateChange: (state: { active: boolean; hoveringDelete: boolean }) => void;
}

const LONG_PRESS_MS = 340;
const DRAG_THRESHOLD_PX = 6;
const DELETE_ZONE_BOTTOM_OFFSET_PX = 82;
const DELETE_ZONE_HIT_RADIUS_PX = 54;

function isPointInDeleteZone(clientX: number, clientY: number): boolean {
  const cx = window.innerWidth / 2;
  const cy = window.innerHeight - DELETE_ZONE_BOTTOM_OFFSET_PX;
  return Math.hypot(clientX - cx, clientY - cy) <= DELETE_ZONE_HIT_RADIUS_PX;
}

/**
 * Interactive translation sticker:
 * - Tap: show/hide Lens overlay on the page
 * - Drag (region stickers): move anywhere on the page and save permanently
 * - Long-press + drag to bottom-center X: permanently delete sticker & overlay
 */
export const TranslationStickerPin: React.FC<TranslationStickerPinProps> = ({
  pin,
  overlayVisible,
  disabled = false,
  pageWrapperRef,
  onToggleOverlay,
  onMovePin,
  onDeletePin,
  onDeleteZoneStateChange,
}) => {
  const isPageScope = pin.lensData?.scope === 'page';
  const [livePos, setLivePos] = useState<{ xPct: number; yPct: number } | null>(null);
  const [deleteDragging, setDeleteDragging] = useState(false);

  const stateRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startXPct: number;
    startYPct: number;
    moved: boolean;
    longPressTriggered: boolean;
    hoveringDelete: boolean;
    timer: number | null;
    latestXPct: number;
    latestYPct: number;
  } | null>(null);

  const clearTimer = () => {
    if (stateRef.current?.timer) {
      window.clearTimeout(stateRef.current.timer);
      stateRef.current.timer = null;
    }
  };

  useEffect(() => {
    return () => {
      clearTimer();
      if (stateRef.current?.longPressTriggered) {
        onDeleteZoneStateChange({ active: false, hoveringDelete: false });
      }
    };
  }, [onDeleteZoneStateChange]);

  const computePct = (clientX: number, clientY: number) => {
    const rect = pageWrapperRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) {
      return { xPct: pin.xPct, yPct: pin.yPct };
    }
    return {
      xPct: Math.max(4, Math.min(96, ((clientX - rect.left) / rect.width) * 100)),
      yPct: Math.max(3, Math.min(96, ((clientY - rect.top) / rect.height) * 100)),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);

    const st = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startXPct: pin.xPct,
      startYPct: pin.yPct,
      moved: false,
      longPressTriggered: false,
      hoveringDelete: false,
      timer: null as number | null,
      latestXPct: pin.xPct,
      latestYPct: pin.yPct,
    };

    st.timer = window.setTimeout(() => {
      if (!stateRef.current || stateRef.current.pointerId !== e.pointerId) return;
      stateRef.current.longPressTriggered = true;
      setDeleteDragging(true);
      try {
        navigator.vibrate?.(25);
      } catch {
        // ignore unsupported vibrate
      }
      onDeleteZoneStateChange({ active: true, hoveringDelete: false });
    }, LONG_PRESS_MS);

    stateRef.current = st;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const st = stateRef.current;
    if (!st || st.pointerId !== e.pointerId) return;
    e.stopPropagation();

    const dist = Math.hypot(e.clientX - st.startClientX, e.clientY - st.startClientY);
    if (!st.moved && dist >= DRAG_THRESHOLD_PX) {
      st.moved = true;
      // If dragging a page-pinned sticker before long-press completes, cancel accidental click
      if (!st.longPressTriggered && isPageScope) {
        clearTimer();
      }
    }

    if (st.longPressTriggered) {
      const next = computePct(e.clientX, e.clientY);
      st.latestXPct = next.xPct;
      st.latestYPct = next.yPct;
      setLivePos(next);
      const hovering = isPointInDeleteZone(e.clientX, e.clientY);
      if (hovering !== st.hoveringDelete) {
        st.hoveringDelete = hovering;
        onDeleteZoneStateChange({ active: true, hoveringDelete: hovering });
      }
      return;
    }

    if (st.moved && !isPageScope) {
      clearTimer();
      const next = computePct(e.clientX, e.clientY);
      st.latestXPct = next.xPct;
      st.latestYPct = next.yPct;
      setLivePos(next);
    }
  };

  const finishPointer = (e: React.PointerEvent<HTMLButtonElement>, cancelled: boolean) => {
    const st = stateRef.current;
    if (!st || st.pointerId !== e.pointerId) return;
    e.stopPropagation();
    clearTimer();

    const wasLongPress = st.longPressTriggered;
    const hoveredDelete = st.hoveringDelete || isPointInDeleteZone(e.clientX, e.clientY);
    const didMove = st.moved;
    const finalX = st.latestXPct;
    const finalY = st.latestYPct;

    stateRef.current = null;
    setDeleteDragging(false);
    setLivePos(null);

    if (wasLongPress) {
      onDeleteZoneStateChange({ active: false, hoveringDelete: false });
      if (!cancelled && hoveredDelete) {
        onDeletePin(pin.id);
      }
      return;
    }

    if (cancelled) return;

    if (didMove && !isPageScope) {
      onMovePin(pin.id, finalX, finalY);
      return;
    }

    if (!didMove) {
      onToggleOverlay(pin.id);
    }
  };

  const xPct = livePos?.xPct ?? pin.xPct;
  const yPct = livePos?.yPct ?? pin.yPct;

  return (
    <button
      type="button"
      data-floating-card="true"
      data-translation-sticker={pin.lensData?.scope || 'legacy'}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(e) => finishPointer(e, false)}
      onPointerCancel={(e) => finishPointer(e, true)}
      onContextMenu={(e) => e.preventDefault()}
      style={{
        left: `${xPct}%`,
        top: `${yPct}%`,
      }}
      title={
        overlayVisible
          ? 'اضغط لإخفاء الترجمة — اضغط مطولاً واسحب إلى × للحذف'
          : 'اضغط لإظهار الترجمة — اضغط مطولاً واسحب إلى × للحذف'
      }
      aria-label={overlayVisible ? 'إخفاء ملصق الترجمة' : 'إظهار ملصق الترجمة'}
      aria-pressed={overlayVisible}
      className={`absolute -translate-x-1/2 -translate-y-1/2 w-9 h-9 rounded-full shadow-lg flex items-center justify-center z-25 cursor-grab active:cursor-grabbing touch-none transition-transform select-none border ${
        deleteDragging
          ? 'scale-125 bg-rose-600 text-white border-rose-300 ring-4 ring-rose-500/35'
          : overlayVisible
            ? 'bg-indigo-600 text-white border-white/80 hover:scale-105'
            : 'bg-white/95 dark:bg-slate-900/95 text-indigo-600 dark:text-indigo-300 border-indigo-300 dark:border-indigo-700 hover:scale-105'
      } ${disabled ? 'pointer-events-none opacity-45' : ''}`}
    >
      <Languages className="w-4 h-4 pointer-events-none" />
      {isPageScope && !deleteDragging && (
        <span
          aria-hidden="true"
          className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border border-white ${
            overlayVisible ? 'bg-emerald-400' : 'bg-slate-400'
          }`}
        />
      )}
    </button>
  );
};

interface StickerDeleteDropZoneProps {
  active: boolean;
  hovering: boolean;
}

export const StickerDeleteDropZone: React.FC<StickerDeleteDropZoneProps> = ({
  active,
  hovering,
}) => {
  if (!active) return null;
  return (
    <div
      dir="rtl"
      aria-hidden="true"
      className="fixed bottom-[calc(2.25rem+env(safe-area-inset-bottom,0px))] left-1/2 -translate-x-1/2 z-[75] flex flex-col items-center gap-1.5 pointer-events-none"
    >
      <div
        className={`w-14 h-14 rounded-full flex items-center justify-center shadow-2xl border-2 transition-all duration-150 ${
          hovering
            ? 'bg-rose-600 text-white border-white scale-125 ring-8 ring-rose-500/30'
            : 'bg-slate-900/90 text-rose-400 border-rose-400/70 scale-100'
        }`}
      >
        <X className="w-7 h-7" strokeWidth={2.5} />
      </div>
      <span
        className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold shadow ${
          hovering ? 'bg-rose-600 text-white' : 'bg-slate-900/85 text-slate-200'
        }`}
      >
        {hovering ? 'أفلت لحذف الملصق' : 'اسحب هنا للحذف'}
      </span>
    </div>
  );
};
