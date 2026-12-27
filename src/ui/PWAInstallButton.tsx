import React, { useState } from 'react';
import { Download, Share, Smartphone } from 'lucide-react';
import { usePWAInstall } from '../core/usePWAInstall.ts';
import { BottomSheet } from './BottomSheet.tsx';

interface PWAInstallButtonProps {
  language: 'ar' | 'en';
  variant?: 'header' | 'settings';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  language,
  variant = 'header',
}) => {
  const isAr = language === 'ar';
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={
          variant === 'settings'
            ? 'min-h-11 inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium transition-colors cursor-pointer'
            : 'min-h-11 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer'
        }
      >
        <Download className="w-4 h-4 shrink-0 text-sky-600 dark:text-sky-400" />
        <span>{isAr ? 'تثبيت التطبيق' : 'Install App'}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={
            variant === 'settings'
              ? 'min-h-11 inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-sm font-medium transition-colors cursor-pointer'
              : 'min-h-11 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer'
          }
        >
          <Smartphone className="w-4 h-4 shrink-0 text-sky-600 dark:text-sky-400" />
          <span>{isAr ? 'تثبيت على الجهاز' : 'Install on iOS'}</span>
        </button>

        <BottomSheet
          open={showIOSGuide}
          onClose={() => setShowIOSGuide(false)}
          title={isAr ? 'تثبيت smax على iPhone / iPad' : 'Install smax on iPhone / iPad'}
          maxWidthClass="sm:max-w-md"
        >
          <div className="space-y-4 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
            <ol className="space-y-2.5 list-decimal list-inside">
              <li>
                {isAr ? (
                  <>
                    اضغط على زر <strong className="inline-flex items-center gap-1"><Share className="w-3.5 h-3.5 inline" /> مشاركة</strong> في شريط Safari.
                  </>
                ) : (
                  <>
                    Tap the <strong>Share</strong> button in Safari toolbar.
                  </>
                )}
              </li>
              <li>
                {isAr
                  ? 'اختر «إضافة إلى الصفحة الرئيسية» (Add to Home Screen).'
                  : 'Scroll down and tap Add to Home Screen.'}
              </li>
              <li>
                {isAr
                  ? 'افتح smax من الشاشة الرئيسية ليعمل بملء الشاشة وبدون إنترنت.'
                  : 'Launch smax from your home screen for standalone offline access.'}
              </li>
            </ol>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="w-full min-h-11 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium cursor-pointer"
            >
              {isAr ? 'حسناً' : 'Close'}
            </button>
          </div>
        </BottomSheet>
      </>
    );
  }

  return null;
};
