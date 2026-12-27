import React, { useEffect, useRef, useState } from 'react';
import { BookOpenText, Sparkles, WifiOff } from 'lucide-react';
import { useBackHandler } from '../core/androidBack.ts';
import { triggerHaptic } from '../core/haptics.ts';

interface OnboardingFlowProps {
  open: boolean;
  language: 'ar' | 'en';
  hapticsEnabled?: boolean;
  onComplete: () => void;
  onSkip: () => void;
}

interface SlideDef {
  id: string;
  icon: React.ComponentType<{ className?: string }>;
  iconBoxClass: string;
  titleAr: string;
  titleEn: string;
  subtitleAr: string;
  subtitleEn: string;
}

const SLIDES: SlideDef[] = [
  {
    id: 'library',
    icon: BookOpenText,
    iconBoxClass:
      'bg-sky-50 dark:bg-sky-950/70 text-sky-600 dark:text-sky-400 border-sky-100 dark:border-sky-900/60',
    titleAr: 'ملازمك في مكان واحد',
    titleEn: 'Your Study Files in One Place',
    subtitleAr: 'اقرأ ملفات PDF وأضف ملصقاتك وملاحظاتك بلمسة واحدة.',
    subtitleEn: 'Read PDFs and add your stickers and notes with a single tap.',
  },
  {
    id: 'ai',
    icon: Sparkles,
    iconBoxClass:
      'bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400 border-indigo-100 dark:border-indigo-900/60',
    titleAr: 'مساعدك الدراسي الذكي',
    titleEn: 'Your Smart Study Assistant',
    subtitleAr: 'صوّر أي مسألة أو ارفع محاضرتك ليشرحها ويلخصها لك فوراً.',
    subtitleEn: 'Snap any problem or upload your lecture for instant explanations.',
  },
  {
    id: 'offline',
    icon: WifiOff,
    iconBoxClass:
      'bg-emerald-50 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400 border-emerald-100 dark:border-emerald-900/60',
    titleAr: 'يعمل دائماً بدون إنترنت',
    titleEn: 'Always Works Offline',
    subtitleAr: 'جميع ملفاتك وجداولك محفوظة في هاتفك وتفتح في أي وقت.',
    subtitleEn: 'All your files and schedules stay safely on your device anytime.',
  },
];

export const OnboardingFlow: React.FC<OnboardingFlowProps> = ({
  open,
  language,
  hapticsEnabled = true,
  onComplete,
  onSkip,
}) => {
  const isAr = language === 'ar';
  const [step, setStep] = useState(0);
  const [dragX, setDragX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const pointerStartRef = useRef<{ id: number; x: number; y: number } | null>(null);

  useEffect(() => {
    if (open) {
      setStep(0);
      setDragX(0);
      setIsDragging(false);
      pointerStartRef.current = null;
    }
  }, [open]);

  useBackHandler(open, onSkip);

  if (!open) return null;

  const isLast = step === SLIDES.length - 1;
  const dirSign = isAr ? -1 : 1;

  function goToStep(next: number) {
    const clamped = Math.max(0, Math.min(SLIDES.length - 1, next));
    if (clamped !== step) {
      triggerHaptic('light', hapticsEnabled);
    }
    setStep(clamped);
    setDragX(0);
    setIsDragging(false);
  }

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    pointerStartRef.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
    setIsDragging(true);
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const start = pointerStartRef.current;
    if (!start || start.id !== e.pointerId) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (Math.abs(dy) > Math.abs(dx) * 1.4 && Math.abs(dx) < 12) return;
    // Apply gentle resistance at edges
    const atStartEdge = step === 0 && (isAr ? dx < 0 : dx > 0);
    const atEndEdge = step === SLIDES.length - 1 && (isAr ? dx > 0 : dx < 0);
    const resisted = atStartEdge || atEndEdge ? dx * 0.25 : dx;
    setDragX(resisted);
  }

  function handlePointerEnd(e: React.PointerEvent<HTMLDivElement>) {
    const start = pointerStartRef.current;
    if (!start || start.id !== e.pointerId) return;
    pointerStartRef.current = null;
    const dx = e.clientX - start.x;
    const threshold = 48;

    if (isAr) {
      if (dx > threshold && step < SLIDES.length - 1) {
        goToStep(step + 1);
        return;
      }
      if (dx < -threshold && step > 0) {
        goToStep(step - 1);
        return;
      }
    } else {
      if (dx < -threshold && step < SLIDES.length - 1) {
        goToStep(step + 1);
        return;
      }
      if (dx > threshold && step > 0) {
        goToStep(step - 1);
        return;
      }
    }
    setDragX(0);
    setIsDragging(false);
  }

  function handlePrimaryCta() {
    if (isLast) {
      triggerHaptic('success', hapticsEnabled);
      onComplete();
    } else {
      goToStep(step + 1);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isAr ? 'جولة تعريفية في تطبيق smax' : 'smax Onboarding'}
      className="fixed inset-0 z-50 pt-safe pb-safe flex flex-col justify-between bg-[#F7F9FC] dark:bg-slate-950 text-slate-900 dark:text-slate-100 select-none overflow-hidden"
    >
      {/* Top Bar with Skip button */}
      <div className="w-full max-w-2xl mx-auto px-5 pt-4 flex items-center justify-between">
        <span className="text-lg font-bold font-display tracking-tight text-slate-900 dark:text-slate-100">
          smax
        </span>
        <button
          type="button"
          onClick={() => {
            triggerHaptic('light', hapticsEnabled);
            onSkip();
          }}
          className="min-h-11 px-3.5 rounded-xl text-sm font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-200/50 dark:hover:bg-slate-800/60 transition-colors cursor-pointer"
        >
          {isAr ? 'تخطي' : 'Skip'}
        </button>
      </div>

      {/* Swipeable 3-Card Stage */}
      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        style={{ touchAction: 'pan-y' }}
        className="flex-1 w-full max-w-2xl mx-auto flex items-center justify-center px-5 overflow-hidden cursor-grab active:cursor-grabbing"
      >
        <div className="relative w-full max-w-md h-[340px] sm:h-[380px]">
          {SLIDES.map((slide, idx) => {
            const Icon = slide.icon;
            const translatePercent = (idx - step) * dirSign * 100;
            const isActive = idx === step;

            return (
              <div
                key={slide.id}
                aria-hidden={!isActive}
                style={{
                  transform: `translate3d(calc(${translatePercent}% + ${dragX}px), 0, 0)`,
                }}
                className={`absolute inset-0 flex flex-col items-center justify-center text-center px-4 sm:px-6 ${
                  isDragging ? '' : 'transition-transform duration-300 ease-out'
                }`}
              >
                <div
                  className={`w-28 h-28 sm:w-32 sm:h-32 rounded-3xl border flex items-center justify-center shadow-sm mb-8 ${slide.iconBoxClass}`}
                >
                  <Icon className="w-14 h-14 sm:w-16 sm:h-16 stroke-[1.75]" />
                </div>

                <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-slate-100 tracking-tight mb-3">
                  {isAr ? slide.titleAr : slide.titleEn}
                </h1>

                <p className="text-sm sm:text-base text-slate-500 dark:text-slate-400 leading-relaxed max-w-sm">
                  {isAr ? slide.subtitleAr : slide.subtitleEn}
                </p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Bottom Thumb-Zone Controls: Progress Dots + Primary CTA */}
      <div className="w-full max-w-2xl mx-auto px-5 pb-6 pt-2 flex flex-col items-center gap-5">
        {/* Progress Dots */}
        <div className="flex items-center justify-center gap-1" role="tablist" aria-label={isAr ? 'مؤشر الشرائح' : 'Slide progress'}>
          {SLIDES.map((slide, idx) => {
            const active = idx === step;
            return (
              <button
                key={slide.id}
                type="button"
                role="tab"
                aria-selected={active}
                aria-label={isAr ? `البطاقة ${idx + 1}` : `Slide ${idx + 1}`}
                onClick={() => goToStep(idx)}
                className="min-h-11 min-w-8 flex items-center justify-center cursor-pointer"
              >
                <span
                  className={`h-2 rounded-full transition-all duration-200 ${
                    active
                      ? 'w-7 bg-sky-600 dark:bg-sky-400'
                      : 'w-2 bg-slate-300 dark:bg-slate-700'
                  }`}
                />
              </button>
            );
          })}
        </div>

        {/* Thumb-Zone Primary Action Button */}
        <button
          type="button"
          onClick={handlePrimaryCta}
          className="w-full max-w-sm min-h-12 px-6 py-3 rounded-2xl bg-sky-600 hover:bg-sky-700 active:scale-[0.98] text-white text-sm sm:text-base font-semibold shadow-sm transition-all cursor-pointer"
        >
          {isLast ? (isAr ? 'ابدأ الآن' : 'Start Now') : isAr ? 'التالي' : 'Next'}
        </button>
      </div>
    </div>
  );
};
