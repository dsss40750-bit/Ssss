import React from 'react';
import { createPortal } from 'react-dom';
import { ShieldCheck, X } from 'lucide-react';
import { setCloudUploadConsent } from '../core/cloudAuth.ts';
import { cloudClient } from '../core/cloudClient.ts';

interface CloudConsentModalProps {
  open: boolean;
  language?: 'ar' | 'en';
  summary?: string;
  onAccept: () => void;
  onDecline: () => void;
}

export const CloudConsentModal: React.FC<CloudConsentModalProps> = ({
  open,
  language = 'ar',
  summary,
  onAccept,
  onDecline,
}) => {
  if (!open) return null;
  const isAr = language === 'ar';

  const handleConfirm = () => {
    setCloudUploadConsent(true);
    void cloudClient.setConsent('ai_document', true);
    onAccept();
  };

  const modal = (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      role="dialog"
      aria-modal="true"
      aria-label={isAr ? 'موافقة الخصوصية قبل رفع البيانات' : 'Privacy consent before upload'}
      className="fixed inset-0 z-[100] bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {isAr ? 'موافقة قبل إرسال الملفات للسحابة' : 'Consent Before Cloud Upload'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onDecline}
            aria-label={isAr ? 'إغلاق' : 'Close'}
            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-2.5 text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          <p>
            {isAr
              ? 'لتحليل هذا المحتوى بالمساعد الذكي السحابي، سيُرسل التطبيق ما يلي فقط عند طلبك:'
              : 'To analyze this content with Cloud AI, the app will send only the following upon your request:'}
          </p>
          <ul className="list-disc ps-5 space-y-1 text-slate-700 dark:text-slate-200">
            <li>
              {summary ||
                (isAr
                  ? 'ملفات PDF أو الصفحات أو الصور التي تختار إرفاقها أو تحليلها.'
                  : 'PDF files, pages, or images that you choose to attach or analyze.')}
            </li>
            <li>
              {isAr
                ? 'تُعالج البيانات عبر خادم التطبيق ثم نموذج Gemini لتوليد الإجابة فقط.'
                : 'Data is processed through the app server and Gemini solely to generate your answer.'}
            </li>
            <li>
              {isAr
                ? 'تبقى مكتبتك وملاحظاتك ومهامك المحلية محفوظة على جهازك فقط، ويمكنك سحب هذه الموافقة أو حذف بياناتك السحابية في أي وقت من الإعدادات.'
                : 'Your local library, notes, and tasks remain on your device. You can revoke this consent or delete your cloud data anytime from Settings.'}
            </li>
          </ul>
        </div>

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onDecline}
            className="min-h-10 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            {isAr ? 'إلغاء' : 'Cancel'}
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            className="min-h-10 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold cursor-pointer"
          >
            {isAr ? 'أوافق وأكمل' : 'Agree & Continue'}
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modal, document.body) : modal;
};
