import React, { useState } from 'react';
import { Mail, Star } from 'lucide-react';
import {
  buildFeedbackMailto,
  loadSavedAppRating,
  saveAppRating,
} from '../../core/appearanceStudio.ts';
import { BottomSheet } from '../../ui/BottomSheet.tsx';

interface RateAppSheetProps {
  open: boolean;
  onClose: () => void;
  isAr: boolean;
}

export const RateAppSheet: React.FC<RateAppSheetProps> = ({ open, onClose, isAr }) => {
  const [stars, setStars] = useState<number>(() => loadSavedAppRating());
  const [submitted, setSubmitted] = useState(false);

  const handleSelect = (n: number) => {
    setStars(saveAppRating(n));
    setSubmitted(true);
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={isAr ? 'تقييم التطبيق' : 'Rate smax'}
      closeLabel={isAr ? 'إغلاق' : 'Close'}
    >
      <div className="py-2 flex flex-col items-center gap-4 text-center">
        <div dir="ltr" className="flex items-center justify-center gap-2">
          {[1, 2, 3, 4, 5].map((n) => {
            const active = n <= stars;
            return (
              <button
                key={n}
                type="button"
                onClick={() => handleSelect(n)}
                aria-label={isAr ? `${n} نجوم` : `${n} stars`}
                className="w-12 h-12 rounded-2xl inline-flex items-center justify-center hover:bg-amber-500/10 active:scale-90 transition-all cursor-pointer"
              >
                <Star
                  className={`w-8 h-8 transition-colors ${
                    active
                      ? 'fill-amber-400 text-amber-400 drop-shadow-[0_0_8px_rgba(251,191,36,0.5)]'
                      : 'text-[var(--smax-text-muted)]/50'
                  }`}
                />
              </button>
            );
          })}
        </div>

        {submitted ? (
          <div className="space-y-3 w-full">
            <p className="text-sm font-bold text-[var(--smax-text)]">
              {stars >= 4
                ? isAr
                  ? 'شكراً لتقييمك!'
                  : 'Thanks for your rating!'
                : isAr
                  ? 'شكراً لك — أخبرنا كيف نحوّلها إلى 5 نجوم.'
                  : 'Thanks — tell us how to improve.'}
            </p>
            {stars <= 3 && (
              <a
                href={buildFeedbackMailto(
                  'suggestion',
                  isAr ? `تقييمي: ${stars}/5 — ملاحظتي: ` : `My rating: ${stars}/5 — `
                )}
                className="w-full min-h-11 rounded-2xl smax-accent-bg inline-flex items-center justify-center gap-2 text-xs font-bold"
              >
                <Mail className="w-4 h-4" />
                {isAr ? 'إرسال اقتراح تحسين' : 'Send Feedback'}
              </a>
            )}
          </div>
        ) : (
          <p className="text-xs text-[var(--smax-text-muted)]">
            {isAr ? 'اختر عدد النجوم' : 'Select a star rating'}
          </p>
        )}
      </div>
    </BottomSheet>
  );
};

export default RateAppSheet;
