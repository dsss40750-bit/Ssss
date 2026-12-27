export type TranslationDict = {
  appName: string;
  navHome: string;
  navLibrary: string;
  navSubjects: string;
  navTasks: string;
  navFocus: string;
  navReview: string;
  navAi: string;
  navSettings: string;
  navReader: string;
  continueReading: string;
  whatToStudyNow: string;
  quickActions: string;
  addPdf: string;
  openCalc: string;
  askAssistant: string;
  startReview: string;
  openReader: string;
  noDocumentsYet: string;
  uploadFirstPdf: string;
  duplicateDetected: string;
  invalidPdfHeader: string;
  passwordProtectedPdf: string;
  trashLabel: string;
  restore: string;
  deletePermanently: string;
  moveToTrash: string;
  rename: string;
  dueCards: string;
  upcomingTasks: string;
  studyPlanToday: string;
  pomodoroStart: string;
  pomodoroPause: string;
  pomodoroResume: string;
  pomodoroComplete: string;
  rateComprehension: string;
  consentRequiredTitle: string;
  consentRequiredBody: string;
  grantDocumentConsent: string;
  revokeDocumentConsent: string;
  openPageInReader: string;
  noSourceAlert: string;
  sendToReview: string;
  confirmCardTitle: string;
  cleanReading: string;
  exitCleanReading: string;
  exportMarkdown: string;
  exportJson: string;
  exportAnnotatedPdf: string;
  exportMyData: string;
  clearLocalData: string;
  searchPlaceholder: string;
  allSubjects: string;
  onboardingWelcome: string;
  onboardingPrivacyNote: string;
  onboardingSkip: string;
  onboardingStart: string;
};

export const TRANSLATIONS: Record<'ar' | 'en', TranslationDict> = {
  ar: {
    appName: 'smax',
    navHome: 'الرئيسية',
    navLibrary: 'المكتبة',
    navSubjects: 'المواد',
    navTasks: 'المهام',
    navFocus: 'التركيز',
    navReview: 'المراجعة',
    navAi: 'المساعد الذكي',
    navSettings: 'الإعدادات',
    navReader: 'القارئ',
    continueReading: 'أكمل من حيث توقفت',
    whatToStudyNow: 'ماذا أدرس الآن؟',
    quickActions: 'اختصارات سريعة',
    addPdf: 'إضافة ملف PDF',
    openCalc: 'الحاسبة العلمية',
    askAssistant: 'اسأل المساعد',
    startReview: 'ابدأ المراجعة',
    openReader: 'افتح في القارئ',
    noDocumentsYet: 'المكتبة فارغة حاليًا',
    uploadFirstPdf: 'أضف أول ملف PDF من جهازك للبدء.',
    duplicateDetected: 'هذا الملف موجود مسبقًا في مكتبتك بنفس البصمة الرقمية.',
    invalidPdfHeader: 'الملف المختار ليس PDF صالحًا (توقيع %PDF مفقود).',
    passwordProtectedPdf: 'هذا المستند محمي بكلمة مرور ولا يسمح بالتعليق.',
    trashLabel: 'سلة المهملات (30 يومًا)',
    restore: 'استعادة',
    deletePermanently: 'حذف نهائي',
    moveToTrash: 'نقل إلى السلة',
    rename: 'إعادة تسمية',
    dueCards: 'بطاقات مستحقة اليوم',
    upcomingTasks: 'المهام القادمة',
    studyPlanToday: 'خطة اليوم',
    pomodoroStart: 'بدء الجلسة',
    pomodoroPause: 'إيقاف مؤقت',
    pomodoroResume: 'استئناف',
    pomodoroComplete: 'إنهاء وحفظ الجلسة',
    rateComprehension: 'قيّم فهمك للجلسة',
    consentRequiredTitle: 'موافقة صريحة مطلوبة للمستند',
    consentRequiredBody: 'لا تُرفع أو تُعالج أي صفحات من ملفاتك المحلية بواسطة المساعد الذكي إلا بعد موافقتك الصريحة لهذا المستند.',
    grantDocumentConsent: 'موافقة وفهرسة المستند',
    revokeDocumentConsent: 'سحب الموافقة وحذف الفهرس',
    openPageInReader: 'افتح الصفحة في القارئ',
    noSourceAlert: 'تنبيه: لا يوجد مصدر موثّق لهذه الإجابة داخل المستند.',
    sendToReview: 'أرسل إلى المراجعة',
    confirmCardTitle: 'تأكيد إضافة بطاقة مراجعة',
    cleanReading: 'القراءة النظيفة',
    exitCleanReading: 'إظهار الأشرطة',
    exportMarkdown: 'تصدير Markdown',
    exportJson: 'تصدير JSON',
    exportAnnotatedPdf: 'تصدير PDF مُعلَّق',
    exportMyData: 'تصدير بياناتي (JSON)',
    clearLocalData: 'مسح البيانات المحلية',
    searchPlaceholder: 'ابحث بالعنوان أو النص العربي الموحّد...',
    allSubjects: 'كل المواد',
    onboardingWelcome: 'مساحة مذاكرة هادئة تجمع مكتبتك وقارئ PDF ومراجعاتك محليًا أولًا.',
    onboardingPrivacyNote: 'ملفاتك تبقى على جهازك ولا تُرسل أي بيانات للسحابة أو الذكاء الاصطناعي دون إذنك الصريح لكل مستند.',
    onboardingSkip: 'تخطي والدخول مباشرة',
    onboardingStart: 'حفظ الإعدادات والبدء',
  },
  en: {
    appName: 'smax',
    navHome: 'Home',
    navLibrary: 'Library',
    navSubjects: 'Subjects',
    navTasks: 'Tasks',
    navFocus: 'Focus',
    navReview: 'Review',
    navAi: 'AI Assistant',
    navSettings: 'Settings',
    navReader: 'Reader',
    continueReading: 'Continue where you left off',
    whatToStudyNow: 'What to study now?',
    quickActions: 'Quick Actions',
    addPdf: 'Add PDF File',
    openCalc: 'Scientific Calculator',
    askAssistant: 'Ask Assistant',
    startReview: 'Start Review',
    openReader: 'Open in Reader',
    noDocumentsYet: 'Your library is empty',
    uploadFirstPdf: 'Add your first PDF from your device to get started.',
    duplicateDetected: 'This PDF already exists in your library with an identical content hash.',
    invalidPdfHeader: 'Selected file is not a valid PDF (%PDF header missing).',
    passwordProtectedPdf: 'This document is password-protected and read-only.',
    trashLabel: 'Trash (30 days)',
    restore: 'Restore',
    deletePermanently: 'Delete Permanently',
    moveToTrash: 'Move to Trash',
    rename: 'Rename',
    dueCards: 'Due Flashcards',
    upcomingTasks: 'Upcoming Tasks',
    studyPlanToday: "Today's Plan",
    pomodoroStart: 'Start Session',
    pomodoroPause: 'Pause',
    pomodoroResume: 'Resume',
    pomodoroComplete: 'Complete & Save',
    rateComprehension: 'Rate your comprehension',
    consentRequiredTitle: 'Explicit Document Consent Required',
    consentRequiredBody: 'Local documents never leave your device unless you explicitly grant AI consent for this specific file.',
    grantDocumentConsent: 'Grant Consent & Index',
    revokeDocumentConsent: 'Revoke Consent & Delete Index',
    openPageInReader: 'Open page in Reader',
    noSourceAlert: 'Notice: No verified source found inside the document for this answer.',
    sendToReview: 'Send to Review',
    confirmCardTitle: 'Confirm New Flashcard',
    cleanReading: 'Clean Reading',
    exitCleanReading: 'Show Toolbars',
    exportMarkdown: 'Export Markdown',
    exportJson: 'Export JSON',
    exportAnnotatedPdf: 'Export Annotated PDF',
    exportMyData: 'Export My Data (JSON)',
    clearLocalData: 'Clear Local Data',
    searchPlaceholder: 'Search titles or normalized Arabic text...',
    allSubjects: 'All Subjects',
    onboardingWelcome: 'A calm, local-first study workspace combining your PDF library, reader, and spaced repetition.',
    onboardingPrivacyNote: 'Your files remain local on your device. Nothing is sent to Cloud AI without explicit per-document consent.',
    onboardingSkip: 'Skip without account',
    onboardingStart: 'Save & Begin',
  },
};
