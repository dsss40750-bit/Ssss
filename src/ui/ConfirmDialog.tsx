import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Trash2 } from 'lucide-react';

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  title,
  message,
  confirmLabel = 'تأكيد الحذف',
  cancelLabel = 'إلغاء',
  destructive = true,
  onConfirm,
  onCancel,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onCancel]);

  if (!open) return null;

  const dialog = (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="smax-confirm-title"
      aria-describedby="smax-confirm-message"
      onClick={onCancel}
      className="fixed inset-0 z-[70] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-[var(--smax-radius-lg)] bg-[var(--smax-surface)] border border-[var(--smax-border)] shadow-[var(--smax-shadow-lg)] p-5 space-y-4 sheet-slide-up"
      >
        <div className="flex items-start gap-3">
          {destructive && (
            <div className="w-11 h-11 rounded-[var(--smax-radius-md)] bg-[var(--smax-danger-soft)] text-[var(--smax-danger)] flex items-center justify-center shrink-0">
              <Trash2 className="w-5 h-5" aria-hidden="true" />
            </div>
          )}
          <div className="space-y-1 min-w-0">
            <h3 id="smax-confirm-title" className="text-base font-bold text-[var(--smax-text)]">
              {title}
            </h3>
            <p
              id="smax-confirm-message"
              className="text-xs text-[var(--smax-text-secondary)] leading-relaxed"
            >
              {message}
            </p>
          </div>
        </div>
        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-12 min-w-12 px-4 py-2 rounded-[var(--smax-radius-md)] border border-[var(--smax-border)] text-xs font-semibold text-[var(--smax-text-secondary)] hover:bg-[var(--smax-surface-subtle)] transition-colors duration-[var(--smax-duration-fast)] cursor-pointer"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`min-h-12 min-w-12 px-4 py-2 rounded-[var(--smax-radius-md)] text-xs font-semibold transition-all duration-[var(--smax-duration-fast)] active:scale-[0.98] cursor-pointer ${
              destructive
                ? 'bg-[var(--smax-danger)] text-white dark:text-slate-950 hover:opacity-90'
                : 'smax-accent-bg'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(dialog, document.body) : dialog;
};

export default ConfirmDialog;
