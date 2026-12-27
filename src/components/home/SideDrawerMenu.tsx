import React, { useEffect, useRef, useState } from 'react';
import {
  Archive,
  Bell,
  BookOpen,
  ChevronRight,
  Database,
  Globe,
  HelpCircle,
  Moon,
  Palette,
  Settings,
  Share2,
  ShieldCheck,
  Star,
  Sun,
  UserCircle2,
  X,
} from 'lucide-react';
import type { AuthSession } from '../../core/subscription.ts';
import { triggerHaptic } from '../../core/haptics.ts';
import type { SettingsGroupId } from '../../screens/SettingsScreen.tsx';

interface SideDrawerMenuProps {
  open: boolean;
  onClose: () => void;
  isAr: boolean;
  isDark: boolean;
  hapticsEnabled?: boolean;
  authSession: AuthSession | null;
  onOpenSettingsGroup: (group: SettingsGroupId) => void;
  onToggleDark: () => void;
  onToggleLanguage: () => void;
  onOpenAppearanceStudio: () => void;
  onOpenFaqFeedback: () => void;
  onShareApp: () => void;
  onOpenRateApp: () => void;
}

export const SideDrawerMenu: React.FC<SideDrawerMenuProps> = ({
  open,
  onClose,
  isAr,
  isDark,
  hapticsEnabled = true,
  authSession,
  onOpenSettingsGroup,
  onToggleDark,
  onToggleLanguage,
  onOpenAppearanceStudio,
  onOpenFaqFeedback,
  onShareApp,
  onOpenRateApp,
}) => {
  const [dragX, setDragX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const pointerStartXRef = useRef<number | null>(null);
  const panelRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) {
      setDragX(0);
      setIsDragging(false);
      pointerStartXRef.current = null;
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, onClose]);

  const handlePointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    pointerStartXRef.current = e.clientX;
    setIsDragging(false);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (pointerStartXRef.current === null) return;
    const dx = e.clientX - pointerStartXRef.current;
    // Allow dragging strictly toward the LEFT edge (closing direction)
    if (dx < 0) {
      setIsDragging(true);
      setDragX(Math.max(-340, dx));
    } else if (isDragging) {
      setDragX(0);
    }
  };

  const handlePointerEnd = () => {
    if (pointerStartXRef.current === null) return;
    const shouldClose = dragX < -78;
    pointerStartXRef.current = null;
    setIsDragging(false);
    setDragX(0);
    if (shouldClose) {
      triggerHaptic('light', hapticsEnabled);
      onClose();
    }
  };

  const runAction = (fn: () => void) => {
    triggerHaptic('light', hapticsEnabled);
    onClose();
    window.setTimeout(fn, 60);
  };

  const displayName =
    authSession?.name?.trim() || (isAr ? 'مستخدم محلي' : 'Local Student');
  const displaySub =
    authSession?.identifier?.trim() || (isAr ? 'البيانات محفوظة على جهازك' : 'Stored locally on device');

  const itemBaseClass =
    'w-full min-h-[46px] px-3 py-2 rounded-2xl flex items-center gap-3 text-start transition-colors hover:bg-black/[0.045] dark:hover:bg-white/[0.06] active:scale-[0.99] cursor-pointer';
  const iconBoxBase =
    'w-9 h-9 rounded-xl inline-flex items-center justify-center shrink-0';

  const rowDir = isAr ? 'rtl' : 'ltr';

  return (
    <div
      dir="ltr"
      aria-hidden={!open}
      className={`fixed inset-0 z-50 transition-opacity duration-250 ${
        open ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
      }`}
    >
      {/* Dimmed Backdrop */}
      <button
        type="button"
        tabIndex={open ? 0 : -1}
        aria-label={isAr ? 'إغلاق القائمة' : 'Close menu'}
        onClick={onClose}
        className="absolute inset-0 bg-slate-950/45 backdrop-blur-[2px] cursor-pointer"
      />

      {/* Physical LEFT Slide-Out Drawer Panel */}
      <aside
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={isAr ? 'القائمة الرئيسية' : 'Main menu'}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        style={{
          transform: open ? `translateX(${dragX}px)` : 'translateX(-104%)',
          transition: isDragging
            ? 'none'
            : 'transform 260ms cubic-bezier(0.16, 1, 0.3, 1)',
        }}
        className="absolute top-0 bottom-0 left-0 w-[min(86vw,328px)] smax-glass-dock border-y-0 border-l-0 rounded-r-[28px] flex flex-col pt-safe pb-safe touch-pan-y select-none overflow-hidden shadow-[14px_0_48px_-12px_rgba(2,6,23,0.45)]"
      >
        {/* Drawer Header with Brand + Close X */}
        <div
          dir={rowDir}
          className="flex items-center justify-between gap-2 px-4 pt-4 pb-3 border-b border-[var(--smax-border)]/70"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-[14px] bg-gradient-to-br from-sky-500 via-indigo-600 to-cyan-500 text-white shadow-[0_6px_18px_-6px_var(--smax-glow-primary)] inline-flex items-center justify-center shrink-0">
              <BookOpen className="w-5 h-5" strokeWidth={2.2} />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-extrabold text-[var(--smax-text)] truncate">
                {displayName}
              </div>
              <div className="text-[11px] text-[var(--smax-text-muted)] truncate">
                {displaySub}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              triggerHaptic('light', hapticsEnabled);
              onClose();
            }}
            aria-label={isAr ? 'إغلاق القائمة' : 'Close menu'}
            className="w-10 h-10 rounded-xl inline-flex items-center justify-center text-[var(--smax-text-secondary)] hover:text-[var(--smax-text)] hover:bg-black/5 dark:hover:bg-white/10 active:scale-95 transition-all shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable 12 Menu Items in Exact Requested Order */}
        <nav
          dir={rowDir}
          aria-label={isAr ? 'أقسام القائمة' : 'Menu sections'}
          className="flex-1 overflow-y-auto no-scrollbar px-2.5 py-2.5 space-y-0.5"
        >
          {/* 1. إدارة الحساب */}
          <button
            type="button"
            onClick={() => runAction(() => onOpenSettingsGroup('account'))}
            className={itemBaseClass}
          >
            <span className={`${iconBoxBase} bg-sky-500/12 text-sky-600 dark:text-sky-400`}>
              <UserCircle2 className="w-[19px] h-[19px]" />
            </span>
            <span className="flex-1 text-[13.5px] font-semibold text-[var(--smax-text)] truncate">
              {isAr ? 'إدارة الحساب' : 'Account'}
            </span>
            <ChevronRight className={`w-4 h-4 text-[var(--smax-text-muted)]/70 ${isAr ? 'rotate-180' : ''}`} />
          </button>

          {/* 2. الأرشيف */}
          <button
            type="button"
            onClick={() => runAction(() => onOpenSettingsGroup('semesters'))}
            className={itemBaseClass}
          >
            <span className={`${iconBoxBase} bg-amber-500/12 text-amber-600 dark:text-amber-400`}>
              <Archive className="w-[19px] h-[19px]" />
            </span>
            <span className="flex-1 text-[13.5px] font-semibold text-[var(--smax-text)] truncate">
              {isAr ? 'الأرشيف' : 'Archive'}
            </span>
            <ChevronRight className={`w-4 h-4 text-[var(--smax-text-muted)]/70 ${isAr ? 'rotate-180' : ''}`} />
          </button>

          {/* 3. البيانات والتخزين */}
          <button
            type="button"
            onClick={() => runAction(() => onOpenSettingsGroup('storage'))}
            className={itemBaseClass}
          >
            <span className={`${iconBoxBase} bg-emerald-500/12 text-emerald-600 dark:text-emerald-400`}>
              <Database className="w-[19px] h-[19px]" />
            </span>
            <span className="flex-1 text-[13.5px] font-semibold text-[var(--smax-text)] truncate">
              {isAr ? 'البيانات والتخزين' : 'Data & Storage'}
            </span>
            <ChevronRight className={`w-4 h-4 text-[var(--smax-text-muted)]/70 ${isAr ? 'rotate-180' : ''}`} />
          </button>

          <div className="my-2 mx-3 border-t border-[var(--smax-border)]/60" />

          {/* 4. الوضع الداكن */}
          <button
            type="button"
            role="switch"
            aria-checked={isDark}
            onClick={() => {
              triggerHaptic('light', hapticsEnabled);
              onToggleDark();
            }}
            className={itemBaseClass}
          >
            <span className={`${iconBoxBase} bg-indigo-500/12 text-indigo-600 dark:text-indigo-400`}>
              {isDark ? <Moon className="w-[19px] h-[19px]" /> : <Sun className="w-[19px] h-[19px]" />}
            </span>
            <span className="flex-1 text-[13.5px] font-semibold text-[var(--smax-text)] truncate">
              {isAr ? 'الوضع الداكن' : 'Dark Mode'}
            </span>
            <span
              aria-hidden="true"
              className={`w-10 h-6 rounded-full p-0.5 transition-colors flex items-center ${
                isDark ? 'bg-[var(--smax-accent)] justify-end' : 'bg-slate-300 dark:bg-slate-700 justify-start'
              }`}
              dir="ltr"
            >
              <span className="w-5 h-5 rounded-full bg-white shadow-sm block" />
            </span>
          </button>

          {/* 5. الخلفيات والألوان */}
          <button
            type="button"
            onClick={() => runAction(onOpenAppearanceStudio)}
            className={itemBaseClass}
          >
            <span className={`${iconBoxBase} bg-gradient-to-br from-sky-500/18 via-indigo-500/18 to-rose-500/18 text-indigo-600 dark:text-indigo-300`}>
              <Palette className="w-[19px] h-[19px]" />
            </span>
            <span className="flex-1 text-[13.5px] font-semibold text-[var(--smax-text)] truncate">
              {isAr ? 'الخلفيات والألوان' : 'Wallpapers & Colors'}
            </span>
            <ChevronRight className={`w-4 h-4 text-[var(--smax-text-muted)]/70 ${isAr ? 'rotate-180' : ''}`} />
          </button>

          {/* 6. الإعدادات */}
          <button
            type="button"
            onClick={() => runAction(() => onOpenSettingsGroup('appearance'))}
            className={itemBaseClass}
          >
            <span className={`${iconBoxBase} bg-slate-500/12 text-slate-600 dark:text-slate-300`}>
              <Settings className="w-[19px] h-[19px]" />
            </span>
            <span className="flex-1 text-[13.5px] font-semibold text-[var(--smax-text)] truncate">
              {isAr ? 'الإعدادات' : 'Settings'}
            </span>
            <ChevronRight className={`w-4 h-4 text-[var(--smax-text-muted)]/70 ${isAr ? 'rotate-180' : ''}`} />
          </button>

          {/* 7. الإشعارات */}
          <button
            type="button"
            onClick={() => runAction(() => onOpenSettingsGroup('notifications'))}
            className={itemBaseClass}
          >
            <span className={`${iconBoxBase} bg-rose-500/12 text-rose-600 dark:text-rose-400`}>
              <Bell className="w-[19px] h-[19px]" />
            </span>
            <span className="flex-1 text-[13.5px] font-semibold text-[var(--smax-text)] truncate">
              {isAr ? 'الإشعارات' : 'Notifications'}
            </span>
            <ChevronRight className={`w-4 h-4 text-[var(--smax-text-muted)]/70 ${isAr ? 'rotate-180' : ''}`} />
          </button>

          {/* 8. اللغة */}
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light', hapticsEnabled);
              onToggleLanguage();
            }}
            className={itemBaseClass}
          >
            <span className={`${iconBoxBase} bg-cyan-500/12 text-cyan-600 dark:text-cyan-400`}>
              <Globe className="w-[19px] h-[19px]" />
            </span>
            <span className="flex-1 text-[13.5px] font-semibold text-[var(--smax-text)] truncate">
              {isAr ? 'اللغة' : 'Language'}
            </span>
            <span className="px-2 py-0.5 rounded-lg text-[11px] font-bold bg-[var(--smax-surface-subtle)] text-[var(--smax-text-secondary)] border border-[var(--smax-border)]">
              {isAr ? 'العربية' : 'English'}
            </span>
          </button>

          <div className="my-2 mx-3 border-t border-[var(--smax-border)]/60" />

          {/* 9. الأسئلة الشائعة والملاحظات */}
          <button
            type="button"
            onClick={() => runAction(onOpenFaqFeedback)}
            className={itemBaseClass}
          >
            <span className={`${iconBoxBase} bg-violet-500/12 text-violet-600 dark:text-violet-400`}>
              <HelpCircle className="w-[19px] h-[19px]" />
            </span>
            <span className="flex-1 text-[13.5px] font-semibold text-[var(--smax-text)] truncate">
              {isAr ? 'الأسئلة الشائعة والملاحظات' : 'FAQ & Feedback'}
            </span>
            <ChevronRight className={`w-4 h-4 text-[var(--smax-text-muted)]/70 ${isAr ? 'rotate-180' : ''}`} />
          </button>

          {/* 10. سياسة الخصوصية */}
          <button
            type="button"
            onClick={() => runAction(() => onOpenSettingsGroup('privacy'))}
            className={itemBaseClass}
          >
            <span className={`${iconBoxBase} bg-teal-500/12 text-teal-600 dark:text-teal-400`}>
              <ShieldCheck className="w-[19px] h-[19px]" />
            </span>
            <span className="flex-1 text-[13.5px] font-semibold text-[var(--smax-text)] truncate">
              {isAr ? 'سياسة الخصوصية' : 'Privacy Policy'}
            </span>
            <ChevronRight className={`w-4 h-4 text-[var(--smax-text-muted)]/70 ${isAr ? 'rotate-180' : ''}`} />
          </button>

          {/* 11. مشاركة التطبيق */}
          <button
            type="button"
            onClick={() => runAction(onShareApp)}
            className={itemBaseClass}
          >
            <span className={`${iconBoxBase} bg-blue-500/12 text-blue-600 dark:text-blue-400`}>
              <Share2 className="w-[19px] h-[19px]" />
            </span>
            <span className="flex-1 text-[13.5px] font-semibold text-[var(--smax-text)] truncate">
              {isAr ? 'مشاركة التطبيق' : 'Share App'}
            </span>
          </button>

          {/* 12. التقييم */}
          <button
            type="button"
            onClick={() => runAction(onOpenRateApp)}
            className={itemBaseClass}
          >
            <span className={`${iconBoxBase} bg-amber-500/15 text-amber-500 dark:text-amber-400`}>
              <Star className="w-[19px] h-[19px]" />
            </span>
            <span className="flex-1 text-[13.5px] font-semibold text-[var(--smax-text)] truncate">
              {isAr ? 'التقييم' : 'Rate App'}
            </span>
          </button>
        </nav>

        {/* Minimal Footer */}
        <div
          dir="ltr"
          className="px-4 py-2.5 border-t border-[var(--smax-border)]/50 text-[11px] font-semibold text-[var(--smax-text-muted)] flex items-center justify-between"
        >
          <span>smax</span>
          <span className="opacity-70">{isAr ? 'اسحب لليسار للإغلاق' : 'Swipe left to close'}</span>
        </div>
      </aside>
    </div>
  );
};

export default SideDrawerMenu;
