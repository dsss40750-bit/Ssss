import React, { useState } from 'react';
import { Check, ChevronDown, Copy, Mail } from 'lucide-react';
import { buildFeedbackMailto, FEEDBACK_EMAIL } from '../../core/appearanceStudio.ts';
import { BottomSheet } from '../../ui/BottomSheet.tsx';

interface FaqFeedbackSheetProps {
  open: boolean;
  onClose: () => void;
  isAr: boolean;
}

const FAQ_ITEMS = [
  {
    qAr: 'هل يعمل التطبيق بدون إنترنت؟',
    qEn: 'Does the app work offline?',
    aAr: 'نعم، ملفاتك وملاحظاتك ومهامك والترجمة الأساسية محفوظة وتعمل محلياً على جهازك.',
    aEn: 'Yes. Your files, notes, tasks, and core translation work offline locally.',
  },
  {
    qAr: 'أين تُحفظ بياناتي الدراسية؟',
    qEn: 'Where is my study data stored?',
    aAr: 'تُحفظ محلياً في المتصفح/الجهاز مع إمكانية تصدير نسخة احتياطية من «البيانات والتخزين».',
    aEn: 'Data stays locally on your device, with manual backup export in Data & Storage.',
  },
  {
    qAr: 'كيف أضيف مفتاح الذكاء الاصطناعي؟',
    qEn: 'How do I add an AI API key?',
    aAr: 'من القائمة الجانبية → الإعدادات → الذكاء الاصطناعي.',
    aEn: 'From the side menu → Settings → AI.',
  },
  {
    qAr: 'كيف أغيّر شكل الخلفيات والرسائل؟',
    qEn: 'How do I change wallpapers and themes?',
    aAr: 'من القائمة الجانبية → الخلفيات والألوان.',
    aEn: 'From the side menu → Wallpapers & Colors.',
  },
];

export const FaqFeedbackSheet: React.FC<FaqFeedbackSheetProps> = ({ open, onClose, isAr }) => {
  const [openIdx, setOpenIdx] = useState<number | null>(0);
  const [category, setCategory] = useState<'suggestion' | 'bug' | 'question'>('suggestion');
  const [message, setMessage] = useState('');
  const [contact, setContact] = useState('');
  const [copied, setCopied] = useState(false);

  const mailtoHref = buildFeedbackMailto(
    category,
    message || (isAr ? 'ملاحظة حول تطبيق smax' : 'Feedback about smax'),
    contact
  );

  const handleCopy = async () => {
    const text = `${message.trim()}\n${contact.trim() ? `للتواصل: ${contact.trim()}\n` : ''}إلى: ${FEEDBACK_EMAIL}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // Ignore clipboard failure silently
    }
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={isAr ? 'الأسئلة الشائعة والملاحظات' : 'FAQ & Feedback'}
      closeLabel={isAr ? 'إغلاق' : 'Close'}
    >
      <div className="space-y-5">
        {/* FAQ Accordion */}
        <div className="space-y-2">
          {FAQ_ITEMS.map((item, idx) => {
            const expanded = openIdx === idx;
            return (
              <div
                key={item.qEn}
                className="rounded-2xl border border-[var(--smax-border)] bg-[var(--smax-surface)] overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => setOpenIdx(expanded ? null : idx)}
                  className="w-full min-h-11 px-3.5 py-2.5 flex items-center justify-between gap-2 text-start text-xs font-bold text-[var(--smax-text)] cursor-pointer"
                >
                  <span>{isAr ? item.qAr : item.qEn}</span>
                  <ChevronDown
                    className={`w-4 h-4 text-[var(--smax-text-muted)] shrink-0 transition-transform ${
                      expanded ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {expanded && (
                  <p className="px-3.5 pb-3 text-xs text-[var(--smax-text-secondary)] leading-relaxed">
                    {isAr ? item.aAr : item.aEn}
                  </p>
                )}
              </div>
            );
          })}
        </div>

        {/* Feedback Form targeting sda774214@gmail.com */}
        <div className="space-y-3 pt-3 border-t border-[var(--smax-border)]/70">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[var(--smax-text)]">
              {isAr ? 'أرسل ملاحظتك' : 'Send Feedback'}
            </span>
            <span
              dir="ltr"
              className="text-[11px] font-medium text-[var(--smax-text-muted)] truncate"
            >
              {FEEDBACK_EMAIL}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                { id: 'suggestion', ar: 'اقتراح', en: 'Idea' },
                { id: 'bug', ar: 'بلاغ خطأ', en: 'Bug' },
                { id: 'question', ar: 'استفسار', en: 'Question' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setCategory(opt.id)}
                className={`min-h-9 rounded-xl border text-xs font-semibold cursor-pointer transition-all ${
                  category === opt.id
                    ? 'border-[var(--smax-accent)] bg-[var(--smax-accent-soft)] text-[var(--smax-accent)] dark:text-white'
                    : 'border-[var(--smax-border)] bg-[var(--smax-surface)] text-[var(--smax-text-secondary)]'
                }`}
              >
                {isAr ? opt.ar : opt.en}
              </button>
            ))}
          </div>

          <textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            rows={3}
            placeholder={isAr ? 'اكتب ملاحظتك...' : 'Write your message...'}
            className="w-full rounded-2xl border border-[var(--smax-border)] bg-[var(--smax-surface)] px-3.5 py-2.5 text-sm text-[var(--smax-text)] placeholder:text-[var(--smax-text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--smax-accent)]/40 resize-none"
          />

          <input
            type="text"
            value={contact}
            onChange={(e) => setContact(e.target.value)}
            placeholder={isAr ? 'بريدك للتواصل (اختياري)' : 'Your email (optional)'}
            className="w-full min-h-11 rounded-2xl border border-[var(--smax-border)] bg-[var(--smax-surface)] px-3.5 text-sm text-[var(--smax-text)] placeholder:text-[var(--smax-text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--smax-accent)]/40"
          />

          <div className="flex items-center gap-2">
            <a
              href={mailtoHref}
              onClick={(e) => {
                if (!message.trim()) {
                  e.preventDefault();
                }
              }}
              aria-disabled={!message.trim()}
              className={`flex-1 min-h-11 rounded-2xl smax-accent-bg inline-flex items-center justify-center gap-2 text-xs font-bold transition-opacity ${
                message.trim() ? 'opacity-100 cursor-pointer' : 'opacity-45 pointer-events-none'
              }`}
            >
              <Mail className="w-4 h-4" />
              {isAr ? 'إرسال بالبريد' : 'Send Email'}
            </a>

            <button
              type="button"
              onClick={() => void handleCopy()}
              aria-label={isAr ? 'نسخ النص والبريد' : 'Copy text and email'}
              className="min-h-11 px-3.5 rounded-2xl border border-[var(--smax-border)] bg-[var(--smax-surface)] hover:bg-[var(--smax-surface-subtle)] text-xs font-semibold text-[var(--smax-text)] inline-flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              {copied ? (
                <>
                  <Check className="w-4 h-4 text-emerald-500" />
                  {isAr ? 'تم النسخ' : 'Copied'}
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" />
                  {isAr ? 'نسخ' : 'Copy'}
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </BottomSheet>
  );
};

export default FaqFeedbackSheet;
