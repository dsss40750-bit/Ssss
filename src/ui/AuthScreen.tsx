import React, { useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Check,
  Eye,
  EyeOff,
  Lock,
  Mail,
  ShieldCheck,
  User,
  UserCheck,
  WifiOff,
} from 'lucide-react';
import {
  continueAsGuest,
  loginLocalAccount,
  loginWithGoogleProfile,
  registerLocalAccount,
  type AuthSession,
} from '../core/subscription.ts';

interface AuthScreenProps {
  language?: 'ar' | 'en';
  cloudMode?: boolean;
  onAuthenticated: (session: AuthSession) => void;
  onBack?: () => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  language = 'ar',
  cloudMode = false,
  onAuthenticated,
  onBack,
}) => {
  const isAr = language === 'ar';
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [name, setName] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [googlePromptOpen, setGooglePromptOpen] = useState(false);
  const [googleEmail, setGoogleEmail] = useState('');
  const [googleName, setGoogleName] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mode === 'signup') {
      const res = registerLocalAccount({ name, identifier, password });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      onAuthenticated(res.session);
      return;
    }

    const res = loginLocalAccount({ identifier, password });
    if (!res.ok) {
      setError(res.error);
      return;
    }
    onAuthenticated(res.session);
  };

  const handleGoogleContinue = (e: React.FormEvent) => {
    e.preventDefault();
    const session = loginWithGoogleProfile({
      name: googleName.trim() || undefined,
      email: googleEmail.trim() || undefined,
    });
    onAuthenticated(session);
  };

  const handleGuestContinue = () => {
    const session = continueAsGuest();
    onAuthenticated(session);
  };

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className="min-h-screen w-full bg-[#F7F9FC] dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col justify-between px-4 py-6 sm:py-10 pt-[calc(1.5rem+env(safe-area-inset-top,0px))] pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))]"
    >
      <div className="w-full max-w-md mx-auto my-auto space-y-5">
        {/* Header Brand */}
        <div className="text-center space-y-2.5">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-sky-600 text-white flex items-center justify-center shadow-md shadow-sky-600/20">
            <BookOpen className="w-7 h-7" />
          </div>
          <div className="space-y-1">
            <h1 className="text-2xl font-bold font-display tracking-tight text-slate-900 dark:text-white">
              {cloudMode
                ? isAr
                  ? 'تسجيل الدخول للخدمات السحابية'
                  : 'Sign in for Cloud Features'
                : isAr
                  ? 'مرحباً بك في smax'
                  : 'Welcome to smax'}
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              {cloudMode
                ? isAr
                  ? 'المكتبة والقارئ والمهام والخطط والحاسبة والبطاقات تعمل بدون تسجيل دخول وبدون إنترنت. سجّل دخولك فقط لاستخدام المساعد السحابي.'
                  : 'Library, Reader, Tasks, Plans, Calculator, and Flashcards work offline without sign-in. Sign in only for Cloud AI features.'
                : isAr
                  ? 'مساحتك الجامعية المتكاملة لتنظيم المحاضرات وقراءة الـ PDF والمذاكرة الذكية'
                  : 'Your unified academic workspace for schedules, PDFs, and smart study'}
            </p>
          </div>
        </div>

        {/* Auth Card */}
        <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-sm space-y-4">
          {/* Login / Sign Up Switcher */}
          <div
            role="tablist"
            className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`min-h-10 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                mode === 'login'
                  ? 'bg-white dark:bg-slate-900 text-sky-700 dark:text-sky-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {isAr ? 'تسجيل الدخول' : 'Sign In'}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signup'}
              onClick={() => {
                setMode('signup');
                setError(null);
              }}
              className={`min-h-10 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                mode === 'signup'
                  ? 'bg-white dark:bg-slate-900 text-sky-700 dark:text-sky-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {isAr ? 'إنشاء حساب' : 'Create Account'}
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 dark:border-rose-800/80 bg-rose-50 dark:bg-rose-950/40 px-3 py-2.5 flex items-start gap-2 text-xs text-rose-800 dark:text-rose-200"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3">
            {mode === 'signup' && (
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 block">
                  {isAr ? 'الاسم الكامل' : 'Full Name'}
                </span>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={isAr ? 'مثال: أحمد محمد' : 'e.g. Ahmed Mohammed'}
                    required
                    className="w-full min-h-11 ps-9 pe-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm outline-none focus:border-sky-500"
                  />
                </div>
              </label>
            )}

            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 block">
                {isAr ? 'البريد الإلكتروني أو رقم الهاتف' : 'Email or Phone Number'}
              </span>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  dir="auto"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder={isAr ? '\u2066student@example.com\u2069  أو  \u206677xxxxxxx\u2069' : 'email@example.com or phone'}
                  required
                  className="w-full min-h-11 ps-9 pe-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm outline-none focus:border-sky-500"
                />
              </div>
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 block">
                {isAr ? 'كلمة المرور' : 'Password'}
              </span>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                  className="w-full min-h-11 ps-9 pe-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm outline-none focus:border-sky-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((p) => !p)}
                  aria-label={showPassword ? (isAr ? 'إخفاء كلمة المرور' : 'Hide password') : isAr ? 'إظهار كلمة المرور' : 'Show password'}
                  className="absolute end-0 inset-y-0 w-10 flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </label>

            <button
              type="submit"
              className="w-full min-h-11 rounded-xl bg-sky-600 hover:bg-sky-700 active:scale-[0.99] text-white text-sm font-bold flex items-center justify-center gap-2 transition cursor-pointer shadow-xs"
            >
              <UserCheck className="w-4 h-4" />
              <span>
                {mode === 'signup'
                  ? isAr
                    ? 'إنشاء الحساب والمتابعة'
                    : 'Create Account'
                  : isAr
                    ? 'تسجيل الدخول'
                    : 'Sign In'}
              </span>
            </button>
          </form>

          <div className="relative flex items-center py-0.5">
            <div className="flex-1 border-t border-slate-200 dark:border-slate-800" />
            <span className="px-3 text-[11px] font-medium text-slate-400">
              {isAr ? 'أو' : 'or'}
            </span>
            <div className="flex-1 border-t border-slate-200 dark:border-slate-800" />
          </div>

          {/* Google Sign In */}
          {!googlePromptOpen ? (
            <button
              type="button"
              onClick={() => setGooglePromptOpen(true)}
              className="w-full min-h-11 px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/70 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs sm:text-sm font-semibold flex items-center justify-center gap-2.5 transition cursor-pointer"
            >
              <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-8.97Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                />
              </svg>
              <span>{isAr ? 'تسجيل الدخول عبر Google' : 'Sign in with Google'}</span>
            </button>
          ) : (
            <form
              onSubmit={handleGoogleContinue}
              className="rounded-xl border border-sky-200 dark:border-sky-800/80 bg-sky-50/60 dark:bg-sky-950/30 p-3 space-y-2.5"
            >
              <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                {isAr ? 'تأكيد الدخول بحساب Google' : 'Continue with Google'}
              </div>
              <input
                type="text"
                value={googleName}
                onChange={(e) => setGoogleName(e.target.value)}
                placeholder={isAr ? 'الاسم (اختياري)' : 'Display Name (optional)'}
                className="w-full min-h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs outline-none"
              />
              <input
                type="email"
                dir="ltr"
                value={googleEmail}
                onChange={(e) => setGoogleEmail(e.target.value)}
                placeholder="name@gmail.com"
                className="w-full min-h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs outline-none"
              />
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  className="flex-1 min-h-10 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{isAr ? 'متابعة بحساب Google' : 'Continue'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setGooglePromptOpen(false)}
                  className="min-h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium cursor-pointer"
                >
                  {isAr ? 'إلغاء' : 'Cancel'}
                </button>
              </div>
            </form>
          )}

          {/* Free Offline Note */}
          <div className="flex items-center justify-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 pt-1">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>
              {isAr
                ? 'حفظ محلي أوفلاين بالكامل · باقة مجانية متاحة دائماً'
                : 'Works offline · Free plan always included'}
            </span>
          </div>
        </div>

        {/* Continue as Guest (Anonymous Device Identity) at Bottom */}
        <div className="space-y-2">
          <button
            type="button"
            onClick={handleGuestContinue}
            className="w-full min-h-12 px-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 hover:bg-white dark:hover:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 shadow-xs transition cursor-pointer"
          >
            <WifiOff className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
            <span>
              {cloudMode
                ? isAr
                  ? 'المتابعة بمعرّف جهاز مؤقت (خيار مجهول)'
                  : 'Continue with anonymous device ID'
                : isAr
                  ? 'المتابعة كضيف (وضع أوفلاين)'
                  : 'Continue as Guest (Offline)'}
            </span>
          </button>
          {cloudMode && onBack && (
            <button
              type="button"
              onClick={onBack}
              className="w-full min-h-10 px-4 rounded-xl text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 transition cursor-pointer"
            >
              {isAr ? 'العودة إلى الدراسة المحلية بدون دخول' : 'Back to local study without sign-in'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
