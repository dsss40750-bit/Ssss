import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useBackHandler } from '../core/androidBack.ts';

interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  maxWidthClass?: string;
  zIndexClass?: string;
  closeLabel?: string;
  children: React.ReactNode;
}

const SWIPE_CLOSE_THRESHOLD_PX = 90;

export const BottomSheet: React.FC<BottomSheetProps> = ({
  open,
  onClose,
  title,
  subtitle,
  maxWidthClass = 'sm:max-w-lg',
  zIndexClass = 'z-50',
  closeLabel = 'إغلاق',
  children,
}) => {
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const [dragging, setDragging] = useState(false);
  const startYRef = useRef<number | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);

  useBackHandler(open, onClose);

  useEffect(() => {
    if (!open) {
      setDragOffsetY(0);
      setDragging(false);
      startYRef.current = null;
      return;
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    // Allow swipe-to-dismiss only when scrolled to top of sheet
    if (sheetRef.current && sheetRef.current.scrollTop > 4) return;
    startYRef.current = e.touches[0].clientY;
    setDragging(true);
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (startYRef.current === null || e.touches.length !== 1) return;
    const delta = e.touches[0].clientY - startYRef.current;
    if (delta > 0) {
      setDragOffsetY(Math.min(delta, 280));
    } else {
      setDragOffsetY(0);
    }
  };

  const handleTouchEnd = () => {
    if (startYRef.current === null) return;
    const shouldClose = dragOffsetY >= SWIPE_CLOSE_THRESHOLD_PX;
    startYRef.current = null;
    setDragging(false);
    setDragOffsetY(0);
    if (shouldClose) onClose();
  };

  if (!open) return null;

  const sheetContent = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title || closeLabel}
      className={`fixed inset-0 ${zIndexClass} bg-slate-950/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4`}
      onClick={onClose}
    >
      <div
        ref={sheetRef}
        data-smax-sheet="true"
        style={
          dragOffsetY > 0
            ? {
                transform: `translateY(${dragOffsetY}px)`,
                transition: dragging ? 'none' : 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1)',
              }
            : undefined
        }
        className={`w-full ${maxWidthClass} max-h-[90vh] overflow-y-auto overflow-x-hidden rounded-t-3xl sm:rounded-2xl border border-[var(--smax-border)] bg-[var(--smax-surface)] text-[var(--smax-text)] shadow-2xl sheet-slide-up pb-safe`}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onTouchCancel={handleTouchEnd}
          className="sticky top-0 z-10 bg-[var(--smax-surface)]/95 backdrop-blur-sm px-5 pt-3 pb-3 border-b border-[var(--smax-border)] touch-pan-y select-none"
        >
          <div
            aria-hidden="true"
            className="w-10 h-1.5 rounded-full bg-[var(--smax-border-strong)]/50 mx-auto mb-2.5 sm:hidden"
          />
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              {title && (
                <h2 className="text-base font-bold text-[var(--smax-text)] truncate">
                  {title}
                </h2>
              )}
              {subtitle && (
                <p className="text-xs text-[var(--smax-text-muted)] mt-0.5">{subtitle}</p>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={closeLabel}
              className="min-w-12 min-h-12 inline-flex items-center justify-center rounded-xl border border-[var(--smax-border)] text-[var(--smax-text-secondary)] hover:bg-[var(--smax-surface-subtle)] shrink-0 cursor-pointer transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-5">{children}</div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(sheetContent, document.body) : sheetContent;
};
