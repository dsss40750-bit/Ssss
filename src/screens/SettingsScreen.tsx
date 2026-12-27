import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Accessibility,
  AlertCircle,
  ArrowRightLeft,
  Bell,
  BookOpen,
  CalendarRange,
  Check,
  CheckCircle2,
  Database,
  Download,
  FileDown,
  HardDrive,
  Info,
  Loader2,
  LogOut,
  Palette,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  User,
  X,
} from 'lucide-react';
import { normalizeArabic } from '../contract/arabic.ts';
import type { TranslationDict } from '../contract/i18n.ts';
import type {
  AccentColorOption,
  AppSettings,
  FontScaleOption,
  SemesterItem,
  StudyPlanItem,
  Subject,
} from '../contract/types.ts';
import { nowIsoUtc } from '../contract/uuid.ts';
import {
  exportAllLocalJson,
} from '../core/db.ts';
import {
  BACKUP_CATEGORIES,
  DEFAULT_EXPORT_SELECTION,
  createSelectionFromManifest,
  createSelectiveBackupFile,
  formatBackupBytes,
  getInstalledTranslationPacksStorageInfo,
  inspectBackupFile,
  isAnyCategorySelected,
  restoreBackupFile,
  type BackupSelection,
  type InspectedBackupFile,
  type InstalledPacksStorageInfo,
} from '../core/selectiveBackup.ts';
import { downloadBlob } from '../core/exportImport.ts';
import { triggerHaptic } from '../core/haptics.ts';
import { useOfflineReady } from '../core/offlineStatus.ts';
import { useOnlineStatus } from '../core/useOnlineStatus.ts';
import {
  formatStorageEstimateBytes,
  getStorageEstimateSummary,
  requestPersistentStorage,
  type StoragePersistenceSummary,
} from '../core/storagePersistence.ts';
import {
  SUBSCRIPTION_UPDATED_EVENT,
  loadAuthSession,
} from '../core/subscription.ts';
import {
  CLOUD_AUTH_UPDATED_EVENT,
  getCloudAuthHeaders,
  hasCloudUploadConsent,
  setCloudUploadConsent,
} from '../core/cloudAuth.ts';
import type { PdfIndexProgress } from '../core/localPdfIndex.ts';
import { cloudClient } from '../core/cloudClient.ts';
import {
  getApiBaseUrl,
  isValidApiBaseUrl,
  resolveApiUrl,
  setApiBaseUrl,
} from '../core/apiConfig.ts';
import {
  ACCENT_COLOR_PRESETS,
  AUTO_BACKUP_INTERVAL_DAYS,
  getAppVersion,
  getBackupAgeDays,
  shouldShowBackupReminder,
} from '../core/settingsMigration.ts';
import { buildDiagnosticReport } from '../core/diagnostics.ts';
import {
  clearAppCaches,
  loadFullStorageBreakdown,
  loadSafetyBackupMeta,
  saveSafetyBackupSnapshot,
  type SafetyBackupMeta,
  type StorageBreakdown,
} from '../core/storageBreakdown.ts';
import { PWAInstallButton } from '../ui/PWAInstallButton.tsx';
import { SemesterSwitcherBar } from '../ui/SemesterSwitcherBar.tsx';
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx';
import { BottomSheet } from '../ui/BottomSheet.tsx';
import { ErrorBoundary } from '../ui/ErrorBoundary.tsx';
import { SettingsSection } from '../components/settings/SettingsSection.tsx';
import { ByokKeyManagerPanel } from '../ui/AiQuotaAndKeySheet.tsx';
import {
  REMINDERS_UPDATED_EVENT,
  loadReminderSettings,
  notificationService,
  saveReminderSettings,
  type NotificationPermissionState,
  type ReminderSettings,
} from '../core/notificationService.ts';

export type SettingsGroupId =
  | 'account'
  | 'appearance'
  | 'learning'
  | 'notifications'
  | 'ai'
  | 'privacy'
  | 'storage'
  | 'semesters'
  | 'accessibility'
  | 'about';
type GroupId = SettingsGroupId;

type AiStatusKind = 'idle' | 'checking' | 'connected' | 'quota_exceeded' | 'unavailable' | 'offline';

interface SettingsScreenProps {
  t: TranslationDict;
  settings: AppSettings;
  semesters: SemesterItem[];
  subjects?: Subject[];
  studyPlans?: StudyPlanItem[];
  activeSemesterId: string;
  onSelectSemester: (semesterId: string) => void;
  onSaveSemester: (
    partial: Omit<SemesterItem, 'id' | 'createdAt' | 'updatedAt' | 'deviceId' | 'rev'> & { id?: string }
  ) => Promise<void>;
  onDeleteSemester: (id: string) => Promise<void>;
  onMoveSubjectToSemester?: (subjectId: string, targetSemesterId: string) => Promise<void>;
  onMovePlanToSemester?: (planId: string, targetSemesterId: string) => Promise<void>;
  onOpenImageImport: () => void;
  onUpdateSettings: (partial: Partial<AppSettings>) => void;
  onReplayOnboarding: () => void;
  onRefreshAfterBackupImport: () => Promise<void>;
  onClearLocalData: () => Promise<void>;
  onRebuildPdfIndex?: () => Promise<number>;
  indexProgress?: PdfIndexProgress | null;
  onSignOut: () => void;
  focusGroup?: SettingsGroupId | null;
  focusNonce?: number;
}

const WEEK_DAYS = [
  { id: 6, ar: 'السبت', en: 'Sat' },
  { id: 0, ar: 'الأحد', en: 'Sun' },
  { id: 1, ar: 'الاثنين', en: 'Mon' },
  { id: 2, ar: 'الثلاثاء', en: 'Tue' },
  { id: 3, ar: 'الأربعاء', en: 'Wed' },
  { id: 4, ar: 'الخميس', en: 'Thu' },
  { id: 5, ar: 'الجمعة', en: 'Fri' },
];

export const SettingsScreen: React.FC<SettingsScreenProps> = ({
  t,
  settings,
  semesters,
  subjects = [],
  studyPlans = [],
  activeSemesterId,
  onSelectSemester,
  onSaveSemester,
  onDeleteSemester,
  onMoveSubjectToSemester,
  onMovePlanToSemester,
  onOpenImageImport,
  onUpdateSettings,
  onReplayOnboarding,
  onRefreshAfterBackupImport,
  onClearLocalData,
  onRebuildPdfIndex,
  indexProgress,
  onSignOut,
  focusGroup,
  focusNonce,
}) => {
  const isAr = settings.language === 'ar';
  const isOnline = useOnlineStatus();
  const offlineReady = useOfflineReady();
  const appVersion = getAppVersion();

  const [query, setQuery] = useState('');
  const [openGroups, setOpenGroups] = useState<Record<GroupId, boolean>>({
    account: true,
    appearance: false,
    learning: false,
    notifications: false,
    ai: false,
    privacy: false,
    storage: false,
    semesters: false,
    accessibility: false,
    about: false,
  });
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const savedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!focusGroup) return;
    setQuery('');
    setOpenGroups((prev) => ({
      account: focusGroup === 'account',
      appearance: focusGroup === 'appearance',
      learning: focusGroup === 'learning',
      notifications: focusGroup === 'notifications',
      ai: focusGroup === 'ai',
      privacy: focusGroup === 'privacy',
      storage: focusGroup === 'storage',
      semesters: focusGroup === 'semesters',
      accessibility: focusGroup === 'accessibility',
      about: focusGroup === 'about',
      ...(prev[focusGroup] ? { [focusGroup]: true } : {}),
    }));
    window.setTimeout(() => {
      const targetEl = document.getElementById(`settings-section-${focusGroup}`);
      targetEl?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 90);
  }, [focusGroup, focusNonce]);

  const [authSession, setAuthSession] = useState(() => loadAuthSession());
  const [storageBreakdown, setStorageBreakdown] = useState<StorageBreakdown | null>(null);
  const [storageEstimate, setStorageEstimate] = useState<StoragePersistenceSummary | null>(null);
  const [safetyBackupMeta, setSafetyBackupMeta] = useState<SafetyBackupMeta | null>(() =>
    loadSafetyBackupMeta()
  );
  const [backupStatus, setBackupStatus] = useState<string | null>(null);
  const [backupProgressLabel, setBackupProgressLabel] = useState<string | null>(null);
  const [backupBusy, setBackupBusy] = useState<
    'export' | 'restore' | 'reindex' | 'cache' | 'persist' | null
  >(null);
  const [exportSheetOpen, setExportSheetOpen] = useState(false);
  const [exportSelection, setExportSelection] = useState<BackupSelection>(DEFAULT_EXPORT_SELECTION);
  const [installedPacksInfo, setInstalledPacksInfo] = useState<InstalledPacksStorageInfo>({
    packCount: 0,
    entryCount: 0,
    totalBytes: 0,
    packIds: [],
  });
  const [importCandidate, setImportCandidate] = useState<InspectedBackupFile | null>(null);
  const [importSelection, setImportSelection] = useState<BackupSelection>(DEFAULT_EXPORT_SELECTION);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);

  const [uploadConsentGranted, setUploadConsentGranted] = useState<boolean>(() =>
    hasCloudUploadConsent()
  );
  const [cloudPrivacyBusy, setCloudPrivacyBusy] = useState(false);
  const [cloudPrivacyStatus, setCloudPrivacyStatus] = useState<string | null>(null);

  const [apiBaseUrlInput, setApiBaseUrlInput] = useState<string>(() => getApiBaseUrl());
  const [apiBaseUrlStatus, setApiBaseUrlStatus] = useState<string | null>(null);

  const [aiStatus, setAiStatus] = useState<AiStatusKind>('idle');
  const [aiStatusDetail, setAiStatusDetail] = useState<string>('');

  const [reminderSettings, setReminderSettings] = useState<ReminderSettings>(() =>
    loadReminderSettings()
  );
  const [notifPerm, setNotifPerm] = useState<NotificationPermissionState>('default');
  const [scheduledCount, setScheduledCount] = useState<number>(0);

  // Explicit destructive confirmations
  const [confirmSignOutOpen, setConfirmSignOutOpen] = useState(false);
  const [confirmClearLocalOpen, setConfirmClearLocalOpen] = useState(false);
  const [confirmDeleteCloudOpen, setConfirmDeleteCloudOpen] = useState(false);

  // Move subject/plan between semesters
  const [moveKind, setMoveKind] = useState<'subject' | 'plan'>('subject');
  const [moveItemId, setMoveItemId] = useState<string>('');
  const [moveTargetSemesterId, setMoveTargetSemesterId] = useState<string>('');
  const [confirmMoveOpen, setConfirmMoveOpen] = useState(false);

  const flashSaved = useCallback(
    (msg?: string) => {
      setSavedNotice(msg ?? (isAr ? 'تم الحفظ' : 'Saved'));
      if (savedTimerRef.current) window.clearTimeout(savedTimerRef.current);
      savedTimerRef.current = window.setTimeout(() => setSavedNotice(null), 1800);
    },
    [isAr]
  );

  const updateWithFeedback = useCallback(
    (partial: Partial<AppSettings>, customMsg?: string) => {
      onUpdateSettings(partial);
      flashSaved(customMsg);
    },
    [onUpdateSettings, flashSaved]
  );

  const refreshStorage = useCallback(async () => {
    const [breakdown, est] = await Promise.all([
      loadFullStorageBreakdown(),
      getStorageEstimateSummary(),
    ]);
    setStorageBreakdown(breakdown);
    setStorageEstimate(est);
    setSafetyBackupMeta(loadSafetyBackupMeta());
  }, []);

  const checkAiServiceStatus = useCallback(async () => {
    if (!isOnline) {
      setAiStatus('offline');
      setAiStatusDetail(isAr ? 'لا يوجد اتصال بالإنترنت.' : 'No internet connection.');
      return;
    }
    setAiStatus('checking');
    setAiStatusDetail('');
    try {
      const res = await fetch(resolveApiUrl('/api/ai/status'), {
        method: 'GET',
        headers: {
          ...getCloudAuthHeaders(),
        },
      });
      if (res.status === 429) {
        setAiStatus('quota_exceeded');
        setAiStatusDetail(
          isAr ? 'تم بلوغ حد الاستخدام المؤقت.' : 'Rate limit or quota reached.'
        );
        return;
      }
      if (!res.ok) {
        setAiStatus('unavailable');
        setAiStatusDetail(
          res.status === 401
            ? isAr
              ? 'يتطلب تسجيل الدخول للتحقق من الحالة.'
              : 'Sign in required to check status.'
            : isAr
              ? 'تعذر الاتصال بخدمة المساعد حالياً.'
              : 'AI service unavailable right now.'
        );
        return;
      }
      const data = (await res.json()) as {
        ok?: boolean;
        configured?: boolean;
        geminiConfigured?: boolean;
      };
      if (data.geminiConfigured || data.configured) {
        setAiStatus('connected');
        setAiStatusDetail(
          isAr ? 'الخدمة جاهزة وتستجيب.' : 'Primary AI service is ready.'
        );
      } else {
        setAiStatus('unavailable');
        setAiStatusDetail(
          isAr ? 'الخدمة الأساسية غير مفعّلة على الخادم.' : 'Primary provider is not configured.'
        );
      }
    } catch {
      setAiStatus('unavailable');
      setAiStatusDetail(
        isAr ? 'تعذر الوصول إلى خادم المساعد.' : 'Could not reach AI server.'
      );
    }
  }, [isOnline, isAr]);

  useEffect(() => {
    let active = true;
    void refreshStorage();
    void notificationService.getPermissionState().then((p) => {
      if (active) setNotifPerm(p);
    });
    setScheduledCount(notificationService.getScheduledReminders().length);

    const syncAccount = () => setAuthSession(loadAuthSession());
    const syncConsent = () => setUploadConsentGranted(hasCloudUploadConsent());
    const syncReminders = () => {
      setReminderSettings(loadReminderSettings());
      setScheduledCount(notificationService.getScheduledReminders().length);
    };

    window.addEventListener(SUBSCRIPTION_UPDATED_EVENT, syncAccount);
    window.addEventListener(CLOUD_AUTH_UPDATED_EVENT, syncConsent);
    window.addEventListener(REMINDERS_UPDATED_EVENT, syncReminders);
    return () => {
      active = false;
      if (savedTimerRef.current) window.clearTimeout(savedTimerRef.current);
      window.removeEventListener(SUBSCRIPTION_UPDATED_EVENT, syncAccount);
      window.removeEventListener(CLOUD_AUTH_UPDATED_EVENT, syncConsent);
      window.removeEventListener(REMINDERS_UPDATED_EVENT, syncReminders);
    };
  }, [refreshStorage]);

  const toggleGroup = useCallback(
    (id: GroupId) => {
      triggerHaptic('light', settings.haptics);
      setOpenGroups((prev) => ({ ...prev, [id]: !prev[id] }));
    },
    [settings.haptics]
  );

  const groupSearchMeta = useMemo<Record<GroupId, string>>(
    () => ({
      account: normalizeArabic('الحساب تسجيل الخروج الملف الشخصي مجاني account sign out profile guest'),
      appearance: normalizeArabic(
        'المظهر اللون الخط الحجم داكن فاتح تلقائي تقليل الحركة الاهتزاز اللغة appearance theme accent color font size dark light auto haptics motion language'
      ),
      learning: normalizeArabic(
        'التعلم الدراسة الهدف اليومي التركيز بومودورو الاستراحة وقت المذاكرة الإجازة الأسبوعية المراجعة learning study daily goal focus pomodoro break off days review time'
      ),
      notifications: normalizeArabic(
        'الإشعارات التذكيرات المحاضرة الاختبار المهمة المراجعة ساعات الهدوء notifications reminders lecture exam task quiet hours'
      ),
      ai: normalizeArabic(
        'الذكاء الاصطناعي المساعد لغة الرد حالة الخدمة متصل سيرفر مفتاح خاص gemini byok ai assistant status language'
      ),
      privacy: normalizeArabic(
        'الخصوصية البيانات الموافقة السحابة سحب حذف بياناتي السحابية privacy data consent revoke cloud delete local'
      ),
      storage: normalizeArabic(
        'التخزين النسخ الاحتياطي تصدير استيراد ملفات كبيرة الكاش ذاكرة مستمرة فهرس البحث storage backup export import cache persistent storage index'
      ),
      semesters: normalizeArabic(
        'الفصول الدراسية الأرشيف نقل مادة خطة semesters archive move subject plan'
      ),
      accessibility: normalizeArabic(
        'إمكانية الوصول تباين عالي خط واضح أزرار كبيرة accessibility high contrast readable font larger buttons'
      ),
      about: normalizeArabic(
        'حول التطبيق الإصدار التشخيص سجل الأخطاء الجولة التعريفية تثبيت about version diagnostic log tour install pwa'
      ),
    }),
    []
  );

  const normalizedQuery = normalizeArabic(query.trim());
  const visibleGroup = (id: GroupId): boolean => {
    if (!normalizedQuery) return true;
    return groupSearchMeta[id].includes(normalizedQuery);
  };
  const isGroupOpen = (id: GroupId): boolean =>
    normalizedQuery ? visibleGroup(id) : openGroups[id];
  const aiPanelVisible = isGroupOpen('ai');

  // Check AI live status whenever AI group becomes visible (toggle or search)
  useEffect(() => {
    if (aiPanelVisible && aiStatus === 'idle') {
      void checkAiServiceStatus();
    }
  }, [aiPanelVisible, aiStatus, checkAiServiceStatus]);

  const backupAgeDays = getBackupAgeDays(settings.lastBackupAt);
  const backupReminderDue = shouldShowBackupReminder(
    settings.lastBackupAt,
    settings.backupReminderEnabled !== false
  );

  const activeSemester = semesters.find((s) => s.id === activeSemesterId) ?? semesters[0] ?? null;
  const archivedSemesters = semesters.filter((s) => s.id !== activeSemester?.id);
  const offDays = settings.defaultWeeklyOffDays ?? [5];
  const activeAccent: AccentColorOption = settings.accentColor ?? 'sky';

  const movableItems = moveKind === 'subject' ? subjects : studyPlans;
  const selectedMoveItem = movableItems.find((item) => item.id === moveItemId) ?? null;
  const targetSemesterObj = semesters.find((s) => s.id === moveTargetSemesterId) ?? null;

  async function openExportBackupSheet() {
    setBackupStatus(null);
    setExportSheetOpen(true);
    try {
      const info = await getInstalledTranslationPacksStorageInfo();
      setInstalledPacksInfo(info);
      setExportSelection((prev) => ({
        ...prev,
        translationPacks: info.entryCount > 0 ? prev.translationPacks : false,
      }));
    } catch {
      // keep default empty info
    }
  }

  async function handleConfirmSelectiveExport() {
    if (!isAnyCategorySelected(exportSelection)) {
      setBackupStatus(
        isAr ? 'اختر عنصراً واحداً على الأقل للتصدير.' : 'Select at least one category to export.'
      );
      return;
    }
    setExportSheetOpen(false);
    setBackupBusy('export');
    setBackupStatus(null);
    setBackupProgressLabel(isAr ? 'جاري تجهيز النسخة...' : 'Preparing backup...');
    try {
      const res = await createSelectiveBackupFile(exportSelection, (ar, en) =>
        setBackupProgressLabel(isAr ? ar : en)
      );
      downloadBlob(res.blob, res.filename);
      updateWithFeedback({ lastBackupAt: nowIsoUtc() }, isAr ? 'تم تصدير النسخة' : 'Backup exported');
      triggerHaptic('success', settings.haptics);
      const packHint = res.includesPacks
        ? isAr
          ? ` (مع حزم الترجمة: ${formatBackupBytes(res.packBytes)})`
          : ` (with offline packs: ${formatBackupBytes(res.packBytes)})`
        : '';
      setBackupStatus(
        isAr
          ? `تم تصدير النسخة الاحتياطية بنجاح${packHint}.`
          : `Backup exported successfully${packHint}.`
      );
    } catch (err) {
      setBackupStatus(
        err instanceof Error && /[\u0600-\u06FF]/.test(err.message)
          ? err.message
          : isAr
            ? 'تعذر تصدير النسخة الاحتياطية.'
            : 'Failed to export backup.'
      );
    } finally {
      setBackupBusy(null);
      setBackupProgressLabel(null);
    }
  }

  async function handlePickBackupFile(file: File | null) {
    if (!file) return;
    setBackupBusy('restore');
    setBackupStatus(null);
    setBackupProgressLabel(isAr ? 'جاري فحص ملف النسخة...' : 'Inspecting backup file...');
    try {
      const inspected = await inspectBackupFile(file);
      const defaultSel = createSelectionFromManifest(inspected.manifest);
      setImportCandidate(inspected);
      setImportSelection(defaultSel);
    } catch {
      setBackupStatus(
        isAr
          ? 'ملف النسخة الاحتياطية غير صالح أو تالف. لم تتغير بياناتك الحالية.'
          : 'Invalid or corrupted backup file. Your existing data was not changed.'
      );
    } finally {
      setBackupBusy(null);
      setBackupProgressLabel(null);
    }
  }

  async function handleConfirmSelectiveRestore() {
    if (!importCandidate) return;
    if (!isAnyCategorySelected(importSelection)) {
      setBackupStatus(
        isAr ? 'اختر عنصراً واحداً على الأقل للاستعادة.' : 'Select at least one category to restore.'
      );
      return;
    }
    const candidate = importCandidate;
    const selection = { ...importSelection };
    setImportCandidate(null);
    setBackupBusy('restore');
    setBackupStatus(null);
    setBackupProgressLabel(isAr ? 'جاري حفظ لقطة أمان...' : 'Saving safety snapshot...');
    try {
      // Automatic safety backup snapshot before import
      const snap = await saveSafetyBackupSnapshot('before_import', exportAllLocalJson);
      setSafetyBackupMeta(snap);

      const res = await restoreBackupFile(candidate, selection, (ar, en) =>
        setBackupProgressLabel(isAr ? ar : en)
      );
      await onRefreshAfterBackupImport();
      await refreshStorage();
      triggerHaptic('success', settings.haptics);
      flashSaved(isAr ? 'تمت الاستعادة' : 'Restored');
      const parts: string[] = [];
      if (selection.workspace || selection.planner || selection.pdfFiles) {
        parts.push(
          isAr ? `${res.importedCount} عنصر` : `${res.importedCount} items`
        );
      }
      if (res.plannerCount > 0) {
        parts.push(isAr ? `${res.plannerCount} خطة/محاضرة` : `${res.plannerCount} planner`);
      }
      if (res.pdfCount > 0) {
        parts.push(`${res.pdfCount} PDF`);
      }
      if (res.pinsCount > 0) {
        parts.push(isAr ? `${res.pinsCount} ملصق` : `${res.pinsCount} pins`);
      }
      if (res.mediaCount > 0) {
        parts.push(isAr ? `${res.mediaCount} وسائط` : `${res.mediaCount} media`);
      }
      if (res.translationDataRestored) {
        parts.push(isAr ? 'ذاكرة وتفضيلات الترجمة' : 'translation memory');
      }
      if (res.packEntriesRestored > 0) {
        parts.push(
          isAr
            ? `حزم الترجمة بدون نت (${res.packEntriesRestored} ملف)`
            : `offline packs (${res.packEntriesRestored} files)`
        );
      }
      setBackupStatus(
        isAr
          ? `تمت الاستعادة بنجاح${parts.length ? ` (${parts.join(' · ')})` : ''}.`
          : `Restored successfully${parts.length ? ` (${parts.join(' · ')})` : ''}.`
      );
    } catch {
      setBackupStatus(
        isAr
          ? 'تعذرت استعادة النسخة المختارة. بياناتك السابقة لم تُحذف.'
          : 'Failed to restore selected backup. Your previous data was kept.'
      );
    } finally {
      setBackupBusy(null);
      setBackupProgressLabel(null);
    }
  }

  async function handleClearCache() {
    setBackupBusy('cache');
    setBackupStatus(null);
    try {
      await clearAppCaches();
      await refreshStorage();
      flashSaved(isAr ? 'تم مسح الذاكرة المؤقتة' : 'Cache cleared');
      setBackupStatus(
        isAr
          ? 'تم مسح الذاكرة المؤقتة وفهرس البحث المحلي. ملفات PDF نفسها لم تُحذف.'
          : 'Cache and local search index cleared. Your PDF files were kept.'
      );
    } catch {
      setBackupStatus(isAr ? 'تعذر مسح الذاكرة المؤقتة.' : 'Failed to clear cache.');
    } finally {
      setBackupBusy(null);
    }
  }

  async function handleRequestPersistence() {
    setBackupBusy('persist');
    setBackupStatus(null);
    try {
      const res = await requestPersistentStorage();
      await refreshStorage();
      if (!res.supported) {
        setBackupStatus(
          isAr
            ? 'المتصفح الحالي لا يدعم ميزة التخزين المستمر.'
            : 'Persistent storage is not supported in this browser.'
        );
      } else if (res.persisted) {
        setBackupStatus(
          isAr
            ? 'تم حماية تخزين التطبيق لمنع النظام من حذفه تلقائياً.'
            : 'App storage is now protected from automatic eviction.'
        );
      } else {
        setBackupStatus(
          isAr
            ? 'لم يمنح المتصفح الحماية التلقائية بعد. يُنصح بتثبيت التطبيق أو عمل نسخ احتياطية دورية.'
            : 'Browser did not grant persistence yet. Install the app or export periodic backups.'
        );
      }
    } finally {
      setBackupBusy(null);
    }
  }

  function handleExportDiagnostics() {
    const report = buildDiagnosticReport({
      version: appVersion,
      userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : 'Unknown',
      platform: typeof navigator !== 'undefined' ? navigator.platform : 'Unknown',
      language: settings.language,
      online: isOnline,
    });
    const blob = new Blob([report], { type: 'text/plain;charset=utf-8' });
    downloadBlob(blob, `smax_diagnostics_${new Date().toISOString().slice(0, 10)}.txt`);
    flashSaved(isAr ? 'تم تصدير السجل' : 'Log exported');
  }

  const toggleOffDay = (dayId: number) => {
    const next = offDays.includes(dayId)
      ? offDays.filter((d) => d !== dayId)
      : [...offDays, dayId].sort((a, b) => a - b);
    updateWithFeedback({ defaultWeeklyOffDays: next });
  };

  const anyVisible = (Object.keys(groupSearchMeta) as GroupId[]).some((id) => visibleGroup(id));

  const storageTotalForBars = Math.max(1, storageBreakdown?.totalBytes ?? 0);

  return (
    <ErrorBoundary language={settings.language} resetKey="settings-screen">
      <div className="space-y-3.5 max-w-2xl min-w-0">
        {/* Header + Instant Save Confirmation */}
        <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100">
              {t.navSettings}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {savedNotice && (
              <span
                role="status"
                aria-live="polite"
                className="inline-flex items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 px-2.5 py-1 text-xs font-semibold"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{savedNotice}</span>
              </span>
            )}
            {offlineReady && !savedNotice && (
              <span
                data-testid="offline-ready-badge"
                className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-300 shrink-0"
              >
                <span>{isAr ? 'جاهز أوفلاين' : 'Offline Ready'}</span>
              </span>
            )}
          </div>
        </div>

        {/* Settings Search */}
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3.5 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label={isAr ? 'ابحث في الإعدادات' : 'Search settings'}
            placeholder={
              isAr ? 'ابحث في الإعدادات (الخط، النسخ، الإشعارات، الخصوصية...)' : 'Search settings...'
            }
            className="w-full min-h-11 ps-10 pe-12 py-2.5 rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label={isAr ? 'مسح البحث' : 'Clear search'}
              className="w-11 h-11 rounded-xl absolute top-1/2 -translate-y-1/2 end-0.5 flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {!anyVisible && (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 text-center text-sm text-slate-500 dark:text-slate-400">
            {isAr ? 'لا توجد إعدادات مطابقة لبحثك.' : 'No matching settings found.'}
          </div>
        )}

        {/* 1. Account */}
        {visibleGroup('account') && (
          <SettingsSection
            id="account"
            title={isAr ? 'الحساب' : 'Account'}
            subtitle={authSession?.name || (isAr ? 'طالب (وضع أوفلاين)' : 'Guest Student')}
            icon={User}
            iconTintClass="bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400"
            open={isGroupOpen('account')}
            onToggle={() => toggleGroup('account')}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 space-y-0.5">
                <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                  {authSession?.name || (isAr ? 'طالب (وضع أوفلاين)' : 'Guest Student')}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate" dir="auto">
                  {authSession?.identifier ||
                    (isAr ? 'جلسة محلية بدون إنترنت' : 'Local offline session')}
                </p>
                <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  {isAr
                    ? 'مجاني بالكامل · جميع المميزات مفتوحة'
                    : '100% Free · All Features Unlocked'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConfirmSignOutOpen(true)}
                className="min-h-11 px-4 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <LogOut className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                <span>{isAr ? 'تسجيل الخروج' : 'Sign Out'}</span>
              </button>
            </div>
          </SettingsSection>
        )}

        {/* 2. Appearance (Instant Live Preview) */}
        {visibleGroup('appearance') && (
          <SettingsSection
            id="appearance"
            title={isAr ? 'المظهر' : 'Appearance'}
            subtitle={isAr ? 'اللغة، السمة، اللون المميز، حجم الخط' : 'Language, theme, accent, font size'}
            icon={Palette}
            iconTintClass="bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400"
            open={isGroupOpen('appearance')}
            onToggle={() => toggleGroup('appearance')}
          >
            {/* Live Preview Box */}
            <div className="rounded-xl bg-slate-50 dark:bg-slate-950 p-3 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  {isAr ? 'معاينة فورية للمظهر' : 'Live Appearance Preview'}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {isAr ? 'تُطبّق تغييرات اللون والخط مباشرة.' : 'Color & font changes apply immediately.'}
                </p>
              </div>
              <span className="smax-accent-bg text-white text-xs font-semibold px-3 py-1.5 rounded-xl shrink-0">
                {isAr ? 'نموذج' : 'Sample'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="space-y-1.5 text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-300 block">
                  {isAr ? 'اللغة' : 'Language'}
                </span>
                <select
                  value={settings.language}
                  onChange={(e) =>
                    updateWithFeedback({ language: e.target.value as 'ar' | 'en' })
                  }
                  className="w-full min-h-11 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                >
                  <option value="ar">العربية (RTL)</option>
                  <option value="en">English (LTR)</option>
                </select>
              </label>

              <label className="space-y-1.5 text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-300 block">
                  {isAr ? 'الوضع' : 'Theme'}
                </span>
                <select
                  value={settings.theme}
                  onChange={(e) =>
                    updateWithFeedback({ theme: e.target.value as 'auto' | 'light' | 'dark' })
                  }
                  className="w-full min-h-11 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                >
                  <option value="auto">{isAr ? 'تلقائي حسب النظام' : 'Auto (System)'}</option>
                  <option value="light">{isAr ? 'فاتح' : 'Light'}</option>
                  <option value="dark">{isAr ? 'داكن' : 'Dark'}</option>
                </select>
              </label>
            </div>

            {/* Accent Color Swatches (5 choices) */}
            <div className="space-y-2">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 block">
                {isAr ? 'اللون المميز' : 'Accent Color'}
              </span>
              <div className="flex flex-wrap gap-2">
                {ACCENT_COLOR_PRESETS.map((preset) => {
                  const active = activeAccent === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => updateWithFeedback({ accentColor: preset.id })}
                      aria-label={isAr ? preset.labelAr : preset.labelEn}
                      aria-pressed={active}
                      className={`min-h-11 px-3 rounded-xl border inline-flex items-center gap-2 text-xs font-semibold transition-colors cursor-pointer ${
                        active
                          ? 'border-slate-900 dark:border-slate-100 bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                          : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <span
                        className={`w-4 h-4 rounded-full shrink-0 flex items-center justify-center ${preset.swatchClass}`}
                      >
                        {active && <Check className="w-2.5 h-2.5 text-white" />}
                      </span>
                      <span>{isAr ? preset.labelAr : preset.labelEn}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Font Size (4 steps) */}
            <div className="space-y-2">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 block">
                {isAr ? 'حجم الخط' : 'Font Size'}
              </span>
              <div className="grid grid-cols-4 gap-2">
                {(
                  [
                    { id: 'small', ar: 'صغير', en: 'Small' },
                    { id: 'normal', ar: 'عادي', en: 'Normal' },
                    { id: 'large', ar: 'كبير', en: 'Large' },
                    { id: 'xlarge', ar: 'كبير جداً', en: 'X-Large' },
                  ] as Array<{ id: FontScaleOption; ar: string; en: string }>
                ).map((opt) => {
                  const active = settings.fontScale === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updateWithFeedback({ fontScale: opt.id })}
                      aria-pressed={active}
                      className={`min-h-11 px-2 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                        active
                          ? 'smax-accent-bg border-transparent text-white'
                          : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      {isAr ? opt.ar : opt.en}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Numeral Style */}
            <div className="space-y-2">
              <span className="text-xs font-semibold text-[var(--smax-text-secondary)] block">
                {isAr ? 'نمط الأرقام' : 'Numeral Style'}
              </span>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: 'western', ar: 'أرقام قياسية (123)', en: 'Western (123)' },
                    { id: 'arabic_indic', ar: 'أرقام عربية هندية (١٢٣)', en: 'Arabic-Indic (١٢٣)' },
                  ] as const
                ).map((opt) => {
                  const active = (settings.numeralStyle ?? 'western') === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updateWithFeedback({ numeralStyle: opt.id })}
                      aria-pressed={active}
                      className={`min-h-12 px-3 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                        active
                          ? 'smax-accent-bg border-transparent'
                          : 'border-[var(--smax-border)] text-[var(--smax-text-secondary)] hover:bg-[var(--smax-surface-subtle)]'
                      }`}
                    >
                      {isAr ? opt.ar : opt.en}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="min-h-11 px-3 py-2 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex items-center gap-2.5 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.reduceMotion}
                  onChange={(e) => updateWithFeedback({ reduceMotion: e.target.checked })}
                  className="w-4 h-4 accent-sky-700 shrink-0"
                />
                <span>{isAr ? 'تقليل الحركة' : 'Reduce Motion'}</span>
              </label>

              <label className="min-h-11 px-3 py-2 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex items-center gap-2.5 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.haptics}
                  onChange={(e) => {
                    const next = e.target.checked;
                    updateWithFeedback({ haptics: next });
                    if (next) triggerHaptic('medium', true);
                  }}
                  className="w-4 h-4 accent-sky-700 shrink-0"
                />
                <span>{isAr ? 'الاهتزاز اللمسي' : 'Haptic Feedback'}</span>
              </label>
            </div>
          </SettingsSection>
        )}

        {/* 3. Learning & Study */}
        {visibleGroup('learning') && (
          <SettingsSection
            id="learning"
            title={isAr ? 'التعلّم والدراسة' : 'Learning & Study'}
            subtitle={isAr ? 'الهدف اليومي، جلسات التركيز، أيام الإجازة' : 'Daily goal, focus timers, off days'}
            icon={BookOpen}
            iconTintClass="bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400"
            open={isGroupOpen('learning')}
            onToggle={() => toggleGroup('learning')}
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="space-y-1.5 text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-300 block">
                  {isAr ? 'الهدف اليومي (دقيقة)' : 'Daily Goal (min)'}
                </span>
                <input
                  type="number"
                  min={10}
                  max={720}
                  step={5}
                  value={settings.dailyGoalMinutes}
                  onChange={(e) =>
                    updateWithFeedback({
                      dailyGoalMinutes: Math.max(10, Math.min(720, Number(e.target.value) || 60)),
                    })
                  }
                  className="w-full min-h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm tabular-nums"
                />
              </label>

              <label className="space-y-1.5 text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-300 block">
                  {isAr ? 'مدة التركيز (دقيقة)' : 'Focus Duration (min)'}
                </span>
                <input
                  type="number"
                  min={5}
                  max={180}
                  step={5}
                  value={settings.pomodoroFocusMin}
                  onChange={(e) =>
                    updateWithFeedback({
                      pomodoroFocusMin: Math.max(5, Math.min(180, Number(e.target.value) || 25)),
                    })
                  }
                  className="w-full min-h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm tabular-nums"
                />
              </label>

              <label className="space-y-1.5 text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-300 block">
                  {isAr ? 'مدة الاستراحة (دقيقة)' : 'Break Duration (min)'}
                </span>
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={settings.pomodoroBreakMin}
                  onChange={(e) =>
                    updateWithFeedback({
                      pomodoroBreakMin: Math.max(1, Math.min(60, Number(e.target.value) || 5)),
                    })
                  }
                  className="w-full min-h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm tabular-nums"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="space-y-1.5 text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-300 block">
                  {isAr ? 'الوقت المفضل للمذاكرة يومياً' : 'Preferred Daily Study Time'}
                </span>
                <input
                  type="time"
                  value={settings.preferredStudyTime ?? '18:00'}
                  onChange={(e) => updateWithFeedback({ preferredStudyTime: e.target.value })}
                  className="w-full min-h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm tabular-nums"
                />
              </label>

              <label className="space-y-1.5 text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-300 block">
                  {isAr ? 'وقت المراجعة اليومية' : 'Daily Review Time'}
                </span>
                <input
                  type="time"
                  value={settings.dailyReviewTime ?? '20:00'}
                  onChange={(e) => {
                    const nextTime = e.target.value;
                    updateWithFeedback({ dailyReviewTime: nextTime });
                    setReminderSettings(saveReminderSettings({ dailyReviewTime: nextTime }));
                  }}
                  className="w-full min-h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm tabular-nums"
                />
              </label>
            </div>

            <div className="space-y-2">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 block">
                {isAr ? 'أيام الإجازة الأسبوعية الافتراضية' : 'Default Weekly Off Days'}
              </span>
              <div className="flex flex-wrap gap-1.5">
                {WEEK_DAYS.map((day) => {
                  const active = offDays.includes(day.id);
                  return (
                    <button
                      key={day.id}
                      type="button"
                      onClick={() => toggleOffDay(day.id)}
                      aria-pressed={active}
                      className={`min-h-11 px-3 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                        active
                          ? 'smax-accent-bg border-transparent text-white'
                          : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      {isAr ? day.ar : day.en}
                    </button>
                  );
                })}
              </div>
            </div>
          </SettingsSection>
        )}

        {/* 4. Notifications */}
        {visibleGroup('notifications') && (
          <SettingsSection
            id="notifications"
            title={isAr ? 'الإشعارات' : 'Notifications'}
            subtitle={
              isAr
                ? 'التذكيرات تعمل عند توفر الخدمة وإذن المتصفح'
                : 'Works when service & browser permission are available'
            }
            icon={Bell}
            iconTintClass="bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400"
            open={isGroupOpen('notifications')}
            onToggle={() => toggleGroup('notifications')}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-0.5 min-w-0">
                <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {isAr ? 'تفعيل التذكيرات المحلية' : 'Enable Local Reminders'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isAr
                    ? 'تعمل عند توفر الخدمة وإذن الإشعارات على جهازك.'
                    : 'Delivered when the service and device permission are available.'}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-label={isAr ? 'تفعيل التذكيرات المحلية' : 'Enable Local Reminders'}
                aria-checked={reminderSettings.enabled}
                onClick={() => {
                  const nextEnabled = !reminderSettings.enabled;
                  if (nextEnabled) {
                    void notificationService.requestPermission().then((perm) => {
                      setNotifPerm(perm);
                      setReminderSettings(saveReminderSettings({ enabled: true }));
                      flashSaved();
                    });
                  } else {
                    setReminderSettings(saveReminderSettings({ enabled: false }));
                    void notificationService.cancelAll();
                    setScheduledCount(0);
                    flashSaved();
                  }
                }}
                className={`min-h-11 min-w-[56px] rounded-full p-1.5 transition-colors cursor-pointer shrink-0 flex items-center ${
                  reminderSettings.enabled
                    ? 'bg-sky-600 justify-end'
                    : 'bg-slate-300 dark:bg-slate-700 justify-start'
                }`}
              >
                <span className="w-6 h-6 rounded-full bg-white shadow-sm block" />
              </button>
            </div>

            {notificationService.getAdapterKind() === 'web' && (
              <div className="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/35 p-3 text-xs text-amber-900 dark:text-amber-100 leading-relaxed">
                {isAr
                  ? 'ملاحظة: في الويب/PWA تعمل التذكيرات عند توفر الخدمة، وقد لا تصل إن كان التطبيق مغلقاً بالكامل. الإشعارات المضمونة في الخلفية تتطلب نسخة أندرويد.'
                  : 'Note: On Web/PWA, reminders run when the service is available and are not guaranteed while the app is fully closed. Reliable background alarms require Android.'}
              </div>
            )}

            {notifPerm === 'denied' && reminderSettings.enabled && (
              <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50/80 dark:bg-rose-950/40 p-3 text-xs text-rose-800 dark:text-rose-200">
                {isAr
                  ? 'إذن الإشعارات مرفوض في المتصفح. يمكنك إعادة السماح به من إعدادات الموقع.'
                  : 'Notification permission is blocked in your browser. Re-enable it in site settings.'}
              </div>
            )}

            <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center justify-between gap-3 text-xs">
                <span className="font-medium text-slate-800 dark:text-slate-100">
                  {isAr ? 'المحاضرات (دقائق التنبيه المسبق)' : 'Lectures (lead minutes)'}
                </span>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={5}
                    max={180}
                    step={5}
                    aria-label={isAr ? 'دقائق قبل المحاضرة' : 'Lecture lead minutes'}
                    value={reminderSettings.lectureLeadMinutes}
                    onChange={(e) => {
                      setReminderSettings(
                        saveReminderSettings({ lectureLeadMinutes: Number(e.target.value) || 15 })
                      );
                      flashSaved();
                    }}
                    className="w-16 min-h-11 px-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-center tabular-nums text-xs"
                  />
                  <input
                    type="checkbox"
                    aria-label={isAr ? 'تفعيل تذكير المحاضرات' : 'Enable lecture reminders'}
                    checked={reminderSettings.lectureEnabled}
                    onChange={(e) => {
                      setReminderSettings(saveReminderSettings({ lectureEnabled: e.target.checked }));
                      flashSaved();
                    }}
                    className="w-5 h-5 accent-sky-600"
                  />
                </div>
              </div>

              <label className="min-h-11 flex items-center justify-between gap-3 text-xs cursor-pointer">
                <span className="font-medium text-slate-800 dark:text-slate-100">
                  {isAr ? 'الاختبارات (قبل يوم وقبل ساعة)' : 'Exams (1 day & 1 hour before)'}
                </span>
                <input
                  type="checkbox"
                  checked={reminderSettings.examEnabled}
                  onChange={(e) => {
                    setReminderSettings(saveReminderSettings({ examEnabled: e.target.checked }));
                    flashSaved();
                  }}
                  className="w-5 h-5 accent-sky-600"
                />
              </label>

              <label className="min-h-11 flex items-center justify-between gap-3 text-xs cursor-pointer">
                <span className="font-medium text-slate-800 dark:text-slate-100">
                  {isAr ? 'المهام المستحقة' : 'Due tasks'}
                </span>
                <input
                  type="checkbox"
                  checked={reminderSettings.taskEnabled}
                  onChange={(e) => {
                    setReminderSettings(saveReminderSettings({ taskEnabled: e.target.checked }));
                    flashSaved();
                  }}
                  className="w-5 h-5 accent-sky-600"
                />
              </label>

              <div className="min-h-11 flex items-center justify-between gap-3 text-xs">
                <span className="font-medium text-slate-800 dark:text-slate-100">
                  {isAr ? 'المراجعة اليومية' : 'Daily review'}
                </span>
                <div className="flex items-center gap-2">
                  <input
                    type="time"
                    aria-label={isAr ? 'وقت تذكير المراجعة اليومية' : 'Daily review reminder time'}
                    value={reminderSettings.dailyReviewTime}
                    onChange={(e) => {
                      const tVal = e.target.value;
                      setReminderSettings(saveReminderSettings({ dailyReviewTime: tVal }));
                      updateWithFeedback({ dailyReviewTime: tVal });
                    }}
                    className="min-h-11 px-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs tabular-nums"
                  />
                  <input
                    type="checkbox"
                    aria-label={isAr ? 'تفعيل تذكير المراجعة اليومية' : 'Enable daily review reminder'}
                    checked={reminderSettings.dailyReviewEnabled}
                    onChange={(e) => {
                      setReminderSettings(
                        saveReminderSettings({ dailyReviewEnabled: e.target.checked })
                      );
                      flashSaved();
                    }}
                    className="w-5 h-5 accent-sky-600"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
              <label className="min-h-11 flex items-center justify-between gap-3 text-xs cursor-pointer">
                <span className="font-semibold text-slate-800 dark:text-slate-100">
                  {isAr ? 'ساعات الهدوء' : 'Quiet hours'}
                </span>
                <input
                  type="checkbox"
                  checked={reminderSettings.quietHoursEnabled}
                  onChange={(e) => {
                    setReminderSettings(
                      saveReminderSettings({ quietHoursEnabled: e.target.checked })
                    );
                    flashSaved();
                  }}
                  className="w-5 h-5 accent-sky-600"
                />
              </label>
              {reminderSettings.quietHoursEnabled && (
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <label className="space-y-1">
                    <span className="text-slate-500 dark:text-slate-400 block">
                      {isAr ? 'من' : 'From'}
                    </span>
                    <input
                      type="time"
                      value={reminderSettings.quietHoursStart}
                      onChange={(e) => {
                        setReminderSettings(
                          saveReminderSettings({ quietHoursStart: e.target.value })
                        );
                        flashSaved();
                      }}
                      className="w-full min-h-11 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 tabular-nums"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-500 dark:text-slate-400 block">
                      {isAr ? 'إلى' : 'To'}
                    </span>
                    <input
                      type="time"
                      value={reminderSettings.quietHoursEnd}
                      onChange={(e) => {
                        setReminderSettings(
                          saveReminderSettings({ quietHoursEnd: e.target.value })
                        );
                        flashSaved();
                      }}
                      className="w-full min-h-11 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 tabular-nums"
                    />
                  </label>
                </div>
              )}
            </div>

            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {isAr
                ? `التذكيرات المجدولة خلال 48 ساعة: ${scheduledCount}`
                : `Scheduled reminders (next 48h): ${scheduledCount}`}
            </div>
          </SettingsSection>
        )}

        {/* 5. AI Assistant */}
        {visibleGroup('ai') && (
          <SettingsSection
            id="ai"
            title={isAr ? 'الذكاء الاصطناعي' : 'AI Assistant'}
            subtitle={isAr ? 'الحالة الحية، لغة الرد، المزود الاحتياطي' : 'Live status, language, fallback provider'}
            icon={Sparkles}
            iconTintClass="bg-violet-50 dark:bg-violet-950/60 text-violet-600 dark:text-violet-400"
            open={isGroupOpen('ai')}
            onToggle={() => toggleGroup('ai')}
          >
            {/* Live Service Status */}
            <div className="rounded-xl bg-slate-50 dark:bg-slate-950 p-3 flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5 min-w-0">
                <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  {isAr ? 'حالة الخدمة' : 'Service Status'}:{' '}
                  <span
                    className={
                      aiStatus === 'connected'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : aiStatus === 'quota_exceeded'
                          ? 'text-amber-700 dark:text-amber-400'
                          : aiStatus === 'unavailable' || aiStatus === 'offline'
                            ? 'text-rose-700 dark:text-rose-400'
                            : 'text-slate-500 dark:text-slate-400'
                    }
                  >
                    {aiStatus === 'checking'
                      ? isAr
                        ? 'جارٍ التحقق...'
                        : 'Checking...'
                      : aiStatus === 'connected'
                        ? isAr
                          ? 'متصل'
                          : 'Connected'
                        : aiStatus === 'quota_exceeded'
                          ? isAr
                            ? 'حصة منتهية'
                            : 'Quota Reached'
                          : aiStatus === 'offline'
                            ? isAr
                              ? 'أوفلاين'
                              : 'Offline'
                            : aiStatus === 'unavailable'
                              ? isAr
                                ? 'غير متاح'
                                : 'Unavailable'
                              : isAr
                                ? 'لم يُفحص بعد'
                                : 'Not checked'}
                  </span>
                </div>
                {aiStatusDetail && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">{aiStatusDetail}</p>
                )}
              </div>
              <button
                type="button"
                disabled={aiStatus === 'checking'}
                onClick={() => void checkAiServiceStatus()}
                aria-label={isAr ? 'تحديث حالة خدمة الذكاء الاصطناعي' : 'Refresh AI service status'}
                className="min-h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-4 h-4 ${aiStatus === 'checking' ? 'animate-spin' : ''}`} />
                <span>{isAr ? 'فحص' : 'Check'}</span>
              </button>
            </div>

            <label className="min-h-11 px-3 py-2 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex items-center gap-2.5 text-xs font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={settings.aiEnabled}
                onChange={(e) => updateWithFeedback({ aiEnabled: e.target.checked })}
                className="w-5 h-5 accent-sky-700 shrink-0"
              />
              <span>{isAr ? 'تفعيل المساعد الذكي' : 'Enable AI Assistant'}</span>
            </label>

            <label className="space-y-1.5 text-xs block">
              <span className="font-semibold text-slate-700 dark:text-slate-300 block">
                {isAr ? 'لغة الرد' : 'Response Language'}
              </span>
              <select
                value={settings.aiResponseLanguage ?? 'auto'}
                onChange={(e) =>
                  updateWithFeedback({
                    aiResponseLanguage: e.target.value as 'auto' | 'ar' | 'en',
                  })
                }
                className="w-full min-h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
              >
                <option value="auto">{isAr ? 'تلقائي حسب لغة السؤال' : 'Auto (match prompt)'}</option>
                <option value="ar">{isAr ? 'العربية دائماً' : 'Always Arabic'}</option>
                <option value="en">{isAr ? 'الإنجليزية دائماً' : 'Always English'}</option>
              </select>
            </label>

            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {isAr
                ? 'يُرسل السؤال والمحتوى المحدد فقط عند الإرسال.'
                : 'Only your prompt and selected context are sent.'}
            </p>

            {/* BYOK / Custom API Key Manager */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5 space-y-3">
              <div>
                <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  {isAr ? 'مفاتيحك الخاصة (BYOK)' : 'Your API Keys (BYOK)'}
                </h3>
              </div>
              <ByokKeyManagerPanel
                language={settings.language}
                onNotify={(msg) => flashSaved(msg)}
              />
            </div>

            {/* Cloud Server URL for Android APK */}
            <div className="rounded-xl bg-slate-50 dark:bg-slate-950 p-3 space-y-2">
              <label
                htmlFor="smax-api-base-url"
                className="block text-xs font-bold text-slate-800 dark:text-slate-200"
              >
                {isAr
                  ? 'عنوان السيرفر السحابي (لتطبيق أندرويد)'
                  : 'Cloud Server URL (Android APK)'}
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  id="smax-api-base-url"
                  type="url"
                  dir="ltr"
                  value={apiBaseUrlInput}
                  onChange={(e) => {
                    setApiBaseUrlInput(e.target.value);
                    setApiBaseUrlStatus(null);
                  }}
                  placeholder="https://your-smax-server.example.com"
                  className="flex-1 min-h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!isValidApiBaseUrl(apiBaseUrlInput)) {
                      setApiBaseUrlStatus(
                        isAr
                          ? 'يرجى إدخال رابط صحيح يبدأ بـ https:// أو http://'
                          : 'Please enter a valid http:// or https:// URL'
                      );
                      return;
                    }
                    const saved = setApiBaseUrl(apiBaseUrlInput);
                    setApiBaseUrlInput(saved);
                    flashSaved(isAr ? 'تم حفظ العنوان' : 'URL saved');
                    setApiBaseUrlStatus(
                      saved
                        ? isAr
                          ? 'تم حفظ عنوان السيرفر السحابي.'
                          : 'Cloud server URL saved.'
                        : isAr
                          ? 'تمت إعادة التعيين إلى النطاق الحالي.'
                          : 'Reset to current origin.'
                    );
                  }}
                  className="min-h-11 px-4 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold cursor-pointer shrink-0"
                >
                  {isAr ? 'حفظ' : 'Save'}
                </button>
              </div>
              {apiBaseUrlStatus && (
                <p className="text-xs font-medium text-sky-700 dark:text-sky-400">
                  {apiBaseUrlStatus}
                </p>
              )}
            </div>
          </SettingsSection>
        )}

        {/* 6. Privacy & Data */}
        {visibleGroup('privacy') && (
          <SettingsSection
            id="privacy"
            title={isAr ? 'الخصوصية والبيانات' : 'Privacy & Data'}
            subtitle={isAr ? 'الموافقات السحابية وما يبقى محلياً على جهازك' : 'Cloud consents and local-only guarantees'}
            icon={ShieldCheck}
            iconTintClass="bg-teal-50 dark:bg-teal-950/60 text-teal-600 dark:text-teal-400"
            open={isGroupOpen('privacy')}
            onToggle={() => toggleGroup('privacy')}
          >
            <div className="rounded-xl bg-slate-50 dark:bg-slate-950 p-3 text-xs text-slate-600 dark:text-slate-300 leading-relaxed space-y-1">
              <p className="font-bold text-slate-800 dark:text-slate-100">
                {isAr ? 'ما الذي يبقى محلياً على جهازك فقط؟' : 'What stays strictly local on your device?'}
              </p>
              <p>
                {isAr
                  ? 'ملفات PDF، الملاحظات والملصقات، المواد، المهام، الاختبارات، جلسات التركيز، البطاقات التعليمية، وفهرس البحث المحلي تُحفظ داخل متصفحك/جهازك وتعمل بدون إنترنت.'
                  : 'All PDFs, annotations, subjects, tasks, exams, focus sessions, flashcards, and local search indexes remain on your device and work offline.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="space-y-0.5">
                <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  {isAr ? 'موافقة رفع الملفات للسحابة' : 'Cloud Upload Consent'}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {uploadConsentGranted
                    ? isAr
                      ? 'الحالة: ممنوحة (يمكن سحبها في أي وقت)'
                      : 'Status: Granted (revocable anytime)'
                    : isAr
                      ? 'الحالة: غير ممنوحة'
                      : 'Status: Not granted'}
                </p>
              </div>
              {uploadConsentGranted && (
                <button
                  type="button"
                  disabled={cloudPrivacyBusy}
                  onClick={async () => {
                    setCloudPrivacyBusy(true);
                    setCloudPrivacyStatus(null);
                    setCloudUploadConsent(false);
                    setUploadConsentGranted(false);
                    await cloudClient.setConsent('ai_document', false);
                    setCloudPrivacyStatus(
                      isAr
                        ? 'تم سحب موافقة رفع الملفات للسحابة بنجاح.'
                        : 'Cloud upload consent revoked.'
                    );
                    flashSaved();
                    setCloudPrivacyBusy(false);
                  }}
                  className="min-h-11 px-3.5 rounded-xl border border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300 text-xs font-semibold hover:bg-amber-50 dark:hover:bg-amber-950/40 cursor-pointer disabled:opacity-60"
                >
                  {isAr ? 'سحب الموافقة' : 'Revoke Consent'}
                </button>
              )}
            </div>

            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5 min-w-0">
                <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  {isAr ? 'حذف بياناتي السحابية' : 'Delete My Cloud Data'}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {isAr
                    ? 'يحذف بياناتك من السيرفر فقط دون المساس بملفاتك المحلية.'
                    : 'Removes server-stored data without affecting local files.'}
                </p>
              </div>
              <button
                type="button"
                disabled={cloudPrivacyBusy}
                onClick={() => setConfirmDeleteCloudOpen(true)}
                className="min-h-11 px-3.5 rounded-xl border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 text-xs font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/30 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <Trash2 className="w-4 h-4" />
                <span>{isAr ? 'حذف بياناتي السحابية' : 'Delete Cloud Data'}</span>
              </button>
            </div>

            {cloudPrivacyStatus && (
              <p className="text-xs font-medium text-sky-700 dark:text-sky-400">
                {cloudPrivacyStatus}
              </p>
            )}
          </SettingsSection>
        )}

        {/* 7. Storage & Backup */}
        {visibleGroup('storage') && (
          <SettingsSection
            id="storage"
            title={isAr ? 'التخزين والنسخ الاحتياطي' : 'Storage & Backup'}
            subtitle={
              storageEstimate
                ? formatStorageEstimateBytes(storageEstimate.usageBytes)
                : isAr
                  ? 'تفصيل المساحة والنسخ الآمن'
                  : 'Usage breakdown & backups'
            }
            icon={HardDrive}
            iconTintClass="bg-cyan-50 dark:bg-cyan-950/60 text-cyan-600 dark:text-cyan-400"
            open={isGroupOpen('storage')}
            onToggle={() => toggleGroup('storage')}
          >
            {/* Detailed Breakdown */}
            {storageBreakdown && (
              <div className="rounded-xl bg-slate-50 dark:bg-slate-950 p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-bold text-slate-800 dark:text-slate-100">
                    <Database className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                    <span>{isAr ? 'تفصيل المساحة المستخدمة' : 'Storage Breakdown'}</span>
                  </span>
                  <span className="font-mono-tabular font-semibold text-slate-900 dark:text-slate-100">
                    {formatStorageEstimateBytes(storageBreakdown.totalBytes)}
                    {storageBreakdown.quotaBytes
                      ? ` / ${formatStorageEstimateBytes(storageBreakdown.quotaBytes)}`
                      : ''}
                  </span>
                </div>

                <div className="space-y-2 text-xs">
                  {(
                    [
                      {
                        label: isAr ? `ملفات PDF (${storageBreakdown.docsCount})` : `PDFs (${storageBreakdown.docsCount})`,
                        bytes: storageBreakdown.pdfBytes,
                        barClass: 'bg-sky-600',
                      },
                      {
                        label: isAr
                          ? `فهرس البحث (${storageBreakdown.indexDocsCount})`
                          : `Search Index (${storageBreakdown.indexDocsCount})`,
                        bytes: storageBreakdown.indexBytes,
                        barClass: 'bg-indigo-600',
                      },
                      {
                        label: isAr
                          ? `الوسائط والملصقات (${storageBreakdown.mediaCount})`
                          : `Media (${storageBreakdown.mediaCount})`,
                        bytes: storageBreakdown.mediaBytes,
                        barClass: 'bg-amber-600',
                      },
                      {
                        label: isAr
                          ? `سجلات قاعدة البيانات (${storageBreakdown.entitiesCount})`
                          : `DB Records (${storageBreakdown.entitiesCount})`,
                        bytes: storageBreakdown.dbRecordsBytes,
                        barClass: 'bg-emerald-600',
                      },
                    ]
                  ).map((row) => (
                    <div key={row.label} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums">
                        <span className="text-slate-600 dark:text-slate-300">{row.label}</span>
                        <span className="font-semibold text-slate-800 dark:text-slate-100">
                          {formatStorageEstimateBytes(row.bytes)}
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${row.barClass}`}
                          style={{
                            width: `${row.bytes > 0 ? Math.max(3, Math.round((row.bytes / storageTotalForBars) * 100)) : 0}%`,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>

                {/* Top 5 Largest Files */}
                {storageBreakdown.topFiles.length > 0 && (
                  <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800 space-y-1.5">
                    <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
                      {isAr ? 'أكبر 5 ملفات' : 'Top 5 Largest Files'}
                    </p>
                    <ul className="space-y-1">
                      {storageBreakdown.topFiles.map((file) => (
                        <li
                          key={file.id}
                          className="flex items-center justify-between gap-2 text-[11px]"
                        >
                          <span dir="auto" className="truncate text-slate-700 dark:text-slate-300">
                            {file.name.replace(/_/g, ' ')}
                          </span>
                          <span className="font-mono-tabular font-semibold text-slate-800 dark:text-slate-200 shrink-0">
                            {formatStorageEstimateBytes(file.sizeBytes)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={backupBusy !== null}
                    onClick={() => void handleClearCache()}
                    className="min-h-11 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-60"
                  >
                    {isAr ? 'مسح الذاكرة المؤقتة' : 'Clear Cache'}
                  </button>
                  <button
                    type="button"
                    disabled={backupBusy !== null}
                    onClick={() => void handleRequestPersistence()}
                    className="min-h-11 px-3 rounded-xl border border-sky-300 dark:border-sky-800 bg-white dark:bg-slate-900 text-sky-700 dark:text-sky-300 text-xs font-semibold hover:bg-sky-50 dark:hover:bg-sky-950/30 cursor-pointer disabled:opacity-60"
                  >
                    {storageEstimate?.persisted
                      ? isAr
                        ? 'التخزين محمي بالفعل'
                        : 'Storage Protected'
                      : isAr
                        ? 'طلب التخزين المستمر'
                        : 'Request Persistent Storage'}
                  </button>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {isAr
                    ? 'التخزين المستمر يقلل احتمال حذف النظام لملفاتك تلقائياً عند امتلاء مساحة الجهاز.'
                    : 'Persistent storage reduces the chance of your browser clearing files when space is low.'}
                </p>
              </div>
            )}

            {/* Backup Metadata & Optional Biweekly Reminder */}
            <div className="space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 text-slate-700 dark:text-slate-300 tabular-nums">
                <span>
                  {isAr ? 'آخر نسخة احتياطية: ' : 'Last backup: '}
                  <strong>
                    {settings.lastBackupAt
                      ? `${settings.lastBackupAt.slice(0, 10)}${
                          backupAgeDays !== null
                            ? isAr
                              ? ` (منذ ${backupAgeDays} يوم)`
                              : ` (${backupAgeDays}d ago)`
                            : ''
                        }`
                      : isAr
                        ? 'لا توجد بعد'
                        : 'None yet'}
                  </strong>
                </span>
                {safetyBackupMeta && (
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    {isAr
                      ? `لقطة أمان تلقائية: ${safetyBackupMeta.savedAt.slice(0, 10)}`
                      : `Auto safety snapshot: ${safetyBackupMeta.savedAt.slice(0, 10)}`}
                  </span>
                )}
              </div>

              <label className="min-h-11 flex items-center justify-between gap-2 cursor-pointer">
                <span className="text-slate-700 dark:text-slate-300">
                  {isAr
                    ? `تذكير بالنسخ الاحتياطي كل ${AUTO_BACKUP_INTERVAL_DAYS} يوماً`
                    : `Remind to back up every ${AUTO_BACKUP_INTERVAL_DAYS} days`}
                </span>
                <input
                  type="checkbox"
                  checked={settings.backupReminderEnabled !== false}
                  onChange={(e) =>
                    updateWithFeedback({ backupReminderEnabled: e.target.checked })
                  }
                  className="w-5 h-5 accent-sky-600 shrink-0"
                />
              </label>

              {backupReminderDue && (
                <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 px-3 py-2 flex items-center gap-2 text-amber-900 dark:text-amber-200">
                  <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span>
                    {isAr
                      ? 'يُنصح بتصدير نسخة احتياطية الآن لحفظ بياناتك.'
                      : 'Recommended: export a backup now to protect your data.'}
                  </span>
                </div>
              )}
            </div>

            <input
              ref={restoreInputRef}
              type="file"
              accept=".json,application/json,.zip,application/zip,application/x-zip-compressed"
              tabIndex={-1}
              aria-hidden="true"
              className="sr-only"
              onChange={(e) => {
                const f = e.currentTarget.files?.[0] ?? null;
                e.currentTarget.value = '';
                void handlePickBackupFile(f);
              }}
            />

            {backupProgressLabel && (
              <div className="rounded-xl border border-sky-200 dark:border-sky-900/60 bg-sky-50/70 dark:bg-sky-950/30 px-3 py-2 text-[11px] font-semibold text-sky-800 dark:text-sky-200 inline-flex items-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                <span>{backupProgressLabel}</span>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={backupBusy !== null}
                onClick={() => void openExportBackupSheet()}
                className="flex-1 sm:flex-initial min-h-11 inline-flex items-center justify-center gap-1.5 px-4 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                {backupBusy === 'export' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
                <span>{isAr ? 'تصدير نسخة احتياطية' : 'Export Backup'}</span>
              </button>

              <button
                type="button"
                disabled={backupBusy !== null}
                onClick={() => restoreInputRef.current?.click()}
                className="flex-1 sm:flex-initial min-h-11 inline-flex items-center justify-center gap-1.5 px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 cursor-pointer whitespace-nowrap"
              >
                {backupBusy === 'restore' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Upload className="w-4 h-4" />
                )}
                <span>{isAr ? 'استيراد نسخة احتياطية' : 'Import Backup'}</span>
              </button>

              {onRebuildPdfIndex && (
                <button
                  type="button"
                  disabled={backupBusy !== null || Boolean(indexProgress?.active)}
                  onClick={() => {
                    setBackupBusy('reindex');
                    setBackupStatus(null);
                    void onRebuildPdfIndex()
                      .then((count) => {
                        setBackupStatus(
                          isAr
                            ? `تمت إعادة بناء فهرس البحث (${count} مستند).`
                            : `Search index rebuilt (${count} documents).`
                        );
                        return refreshStorage();
                      })
                      .catch(() => {
                        setBackupStatus(
                          isAr ? 'تعذرت إعادة بناء فهرس البحث.' : 'Failed to rebuild search index.'
                        );
                      })
                      .finally(() => setBackupBusy(null));
                  }}
                  className="min-h-11 inline-flex items-center justify-center gap-1.5 px-3.5 rounded-xl border border-sky-200 dark:border-sky-800 text-sky-700 dark:text-sky-300 text-xs font-semibold hover:bg-sky-50 dark:hover:bg-sky-950/30 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw
                    className={`w-4 h-4 ${
                      backupBusy === 'reindex' || indexProgress?.active ? 'animate-spin' : ''
                    }`}
                  />
                  <span>
                    {indexProgress?.active
                      ? isAr
                        ? `فهرسة ${indexProgress.current}/${indexProgress.total}`
                        : `Indexing ${indexProgress.current}/${indexProgress.total}`
                      : isAr
                        ? 'إعادة بناء الفهرس'
                        : 'Rebuild Index'}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setConfirmClearLocalOpen(true)}
                className="w-full sm:w-auto min-h-11 inline-flex items-center justify-center gap-1.5 px-3.5 rounded-xl border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 text-xs font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>{t.clearLocalData}</span>
              </button>
            </div>

            {backupStatus && (
              <p className="text-xs font-medium text-sky-700 dark:text-sky-400">{backupStatus}</p>
            )}
          </SettingsSection>
        )}

        {/* 8. Semesters (+ Move Subject/Plan between Semesters) */}
        {visibleGroup('semesters') && (
          <SettingsSection
            id="semesters"
            title={isAr ? 'الفصول الدراسية' : 'Semesters'}
            subtitle={activeSemester?.name}
            icon={CalendarRange}
            iconTintClass="bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400"
            open={isGroupOpen('semesters')}
            onToggle={() => toggleGroup('semesters')}
          >
            <SemesterSwitcherBar
              language={settings.language}
              semesters={semesters}
              activeSemesterId={activeSemesterId}
              onSelectSemester={onSelectSemester}
              onSaveSemester={onSaveSemester}
              onDeleteSemester={onDeleteSemester}
              onOpenImageImport={onOpenImageImport}
            />

            {archivedSemesters.length > 0 && (
              <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                <div className="px-3 py-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
                  {isAr ? 'الفصول المؤرشفة' : 'Archived Semesters'}
                </div>
                {archivedSemesters.map((sem) => (
                  <div
                    key={sem.id}
                    className="px-3 py-2.5 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {sem.name}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {sem.startDate} · {sem.endDate}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSelectSemester(sem.id)}
                      className="min-h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-sky-700 dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/40 shrink-0 cursor-pointer"
                    >
                      {isAr ? 'تفعيل' : 'Activate'}
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Move Subject or Plan Between Semesters */}
            {semesters.length >= 2 && (onMoveSubjectToSemester || onMovePlanToSemester) && (
              <div className="rounded-xl bg-slate-50 dark:bg-slate-950 p-3.5 space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
                  <ArrowRightLeft className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                  <span>
                    {isAr ? 'نقل مادة أو خطة إلى فصل آخر' : 'Move Subject or Plan to Another Semester'}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <select
                    aria-label={isAr ? 'نوع العنصر' : 'Item type'}
                    value={moveKind}
                    onChange={(e) => {
                      setMoveKind(e.target.value as 'subject' | 'plan');
                      setMoveItemId('');
                    }}
                    className="min-h-11 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                  >
                    <option value="subject">{isAr ? 'مادة دراسية' : 'Subject'}</option>
                    <option value="plan">{isAr ? 'خطة دراسية' : 'Study Plan'}</option>
                  </select>

                  <select
                    aria-label={isAr ? 'العنصر المراد نقله' : 'Item to move'}
                    value={moveItemId}
                    onChange={(e) => setMoveItemId(e.target.value)}
                    className="min-h-11 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                  >
                    <option value="">
                      {moveKind === 'subject'
                        ? isAr
                          ? 'اختر مادة...'
                          : 'Choose subject...'
                        : isAr
                          ? 'اختر خطة...'
                          : 'Choose plan...'}
                    </option>
                    {movableItems.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label={isAr ? 'الفصل الهدف' : 'Target semester'}
                    value={moveTargetSemesterId}
                    onChange={(e) => setMoveTargetSemesterId(e.target.value)}
                    className="min-h-11 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                  >
                    <option value="">{isAr ? 'اختر الفصل الهدف...' : 'Target semester...'}</option>
                    {semesters.map((sem) => (
                      <option key={sem.id} value={sem.id}>
                        {sem.name}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="button"
                  disabled={!moveItemId || !moveTargetSemesterId}
                  onClick={() => setConfirmMoveOpen(true)}
                  className="min-h-11 px-4 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-40 text-white text-xs font-semibold cursor-pointer"
                >
                  {isAr ? 'نقل الآن' : 'Move Now'}
                </button>
              </div>
            )}
          </SettingsSection>
        )}

        {/* 9. Accessibility */}
        {visibleGroup('accessibility') && (
          <SettingsSection
            id="accessibility"
            title={isAr ? 'إمكانية الوصول' : 'Accessibility'}
            subtitle={isAr ? 'التباين العالي، الخط الواضح، أزرار أكبر' : 'High contrast, readable font, larger buttons'}
            icon={Accessibility}
            iconTintClass="bg-purple-50 dark:bg-purple-950/60 text-purple-600 dark:text-purple-400"
            open={isGroupOpen('accessibility')}
            onToggle={() => toggleGroup('accessibility')}
          >
            <div className="space-y-2.5">
              <label className="min-h-11 px-3 py-2 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex items-center justify-between gap-3 text-xs font-medium cursor-pointer">
                <span>{isAr ? 'تباين عالي' : 'High Contrast'}</span>
                <input
                  type="checkbox"
                  checked={Boolean(settings.highContrast)}
                  onChange={(e) => updateWithFeedback({ highContrast: e.target.checked })}
                  className="w-5 h-5 accent-sky-600 shrink-0"
                />
              </label>

              <label className="min-h-11 px-3 py-2 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex items-center justify-between gap-3 text-xs font-medium cursor-pointer">
                <span>{isAr ? 'خط أكثر وضوحاً وتباعداً' : 'Readable Font & Spacing'}</span>
                <input
                  type="checkbox"
                  checked={Boolean(settings.readableFont)}
                  onChange={(e) => updateWithFeedback({ readableFont: e.target.checked })}
                  className="w-5 h-5 accent-sky-600 shrink-0"
                />
              </label>

              <label className="min-h-11 px-3 py-2 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex items-center justify-between gap-3 text-xs font-medium cursor-pointer">
                <span>{isAr ? 'أزرار وعناصر لمس أكبر' : 'Larger Buttons & Controls'}</span>
                <input
                  type="checkbox"
                  checked={Boolean(settings.largerButtons)}
                  onChange={(e) => updateWithFeedback({ largerButtons: e.target.checked })}
                  className="w-5 h-5 accent-sky-600 shrink-0"
                />
              </label>
            </div>
          </SettingsSection>
        )}

        {/* 10. About */}
        {visibleGroup('about') && (
          <SettingsSection
            id="about"
            title={isAr ? 'حول التطبيق' : 'About'}
            subtitle={`smax · v${appVersion}`}
            icon={Info}
            iconTintClass="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
            open={isGroupOpen('about')}
            onToggle={() => toggleGroup('about')}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
              <span>{isAr ? 'اسم التطبيق' : 'Application'}</span>
              <strong className="text-slate-900 dark:text-slate-100">smax</strong>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
              <span>{isAr ? 'رقم الإصدار' : 'Version'}</span>
              <strong className="font-mono-tabular text-slate-900 dark:text-slate-100">
                {appVersion}
              </strong>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={handleExportDiagnostics}
                className="min-h-11 px-4 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <FileDown className="w-4 h-4 shrink-0" />
                <span>{isAr ? 'تصدير سجل التشخيص' : 'Export Diagnostic Log'}</span>
              </button>

              <button
                type="button"
                onClick={onReplayOnboarding}
                className="min-h-11 px-4 rounded-xl border border-sky-200 dark:border-sky-800 text-sky-700 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-950/30 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Sparkles className="w-4 h-4 shrink-0" />
                <span>{isAr ? 'إعادة الجولة التعريفية' : 'Replay Intro Tour'}</span>
              </button>
            </div>

            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {isAr
                ? 'سجل التشخيص يحتوي على رقم الإصدار والمتصفح وآخر الأخطاء فقط بدون أي بيانات شخصية أو مفاتيح سرية.'
                : 'The diagnostic log includes only app version, browser info, and sanitized recent errors — zero personal data or secrets.'}
            </p>

            <div className="pt-1 flex justify-start">
              <PWAInstallButton language={settings.language} variant="settings" />
            </div>
          </SettingsSection>
        )}

        {/* Destructive Action Confirm Dialogs */}
        <ConfirmDialog
          open={confirmSignOutOpen}
          title={isAr ? 'تأكيد تسجيل الخروج' : 'Confirm Sign Out'}
          message={
            isAr
              ? 'هل تريد تسجيل الخروج من هذا الحساب؟ ملفاتك المحلية تبقى محفوظة على الجهاز.'
              : 'Sign out of this account? Your local files remain saved on this device.'
          }
          confirmLabel={isAr ? 'تسجيل الخروج' : 'Sign Out'}
          cancelLabel={isAr ? 'إلغاء' : 'Cancel'}
          destructive={false}
          onCancel={() => setConfirmSignOutOpen(false)}
          onConfirm={() => {
            setConfirmSignOutOpen(false);
            onSignOut();
          }}
        />

        <ConfirmDialog
          open={confirmDeleteCloudOpen}
          title={isAr ? 'حذف البيانات السحابية' : 'Delete Cloud Data'}
          message={
            isAr
              ? 'سيُحذف كل ما خُزّن لحسابك على السيرفر (الفهارس، المحادثات، الموافقات) دون حذف ملفاتك المحلية. هل أنت متأكد؟'
              : 'This permanently deletes your server-stored data (indexes, chats, consents) without affecting local files. Continue?'
          }
          confirmLabel={isAr ? 'تأكيد الحذف النهائي' : 'Confirm Delete'}
          cancelLabel={isAr ? 'إلغاء' : 'Cancel'}
          destructive
          onCancel={() => setConfirmDeleteCloudOpen(false)}
          onConfirm={() => {
            setConfirmDeleteCloudOpen(false);
            void (async () => {
              setCloudPrivacyBusy(true);
              setCloudPrivacyStatus(null);
              const res = await cloudClient.deleteMyCloudData();
              setCloudUploadConsent(false);
              setUploadConsentGranted(false);
              if (res.ok) {
                setCloudPrivacyStatus(
                  isAr
                    ? 'تم حذف جميع بياناتك السحابية من السيرفر بنجاح.'
                    : 'All cloud data has been deleted from the server.'
                );
              } else {
                setCloudPrivacyStatus(res.message);
              }
              setCloudPrivacyBusy(false);
            })();
          }}
        />

        <ConfirmDialog
          open={confirmClearLocalOpen}
          title={isAr ? 'مسح البيانات المحلية' : 'Clear Local Data'}
          message={
            isAr
              ? 'سيتم حفظ لقطة أمان تلقائية ثم مسح جميع ملفاتك المحلية وملاحظاتك ومهامك من هذا الجهاز. لا يمكن التراجع بسهولة عن مسح ملفات PDF الكبيرة.'
              : 'An automatic safety snapshot will be saved before clearing all local files, notes, and tasks from this device. Large PDFs cannot be restored from the snapshot.'
          }
          confirmLabel={isAr ? 'تأكيد المسح' : 'Confirm Clear'}
          cancelLabel={isAr ? 'إلغاء' : 'Cancel'}
          destructive
          onCancel={() => setConfirmClearLocalOpen(false)}
          onConfirm={() => {
            setConfirmClearLocalOpen(false);
            void (async () => {
              await saveSafetyBackupSnapshot('before_clear', exportAllLocalJson);
              await onClearLocalData();
              await refreshStorage();
            })();
          }}
        />

        <ConfirmDialog
          open={confirmMoveOpen}
          title={isAr ? 'تأكيد النقل بين الفصول' : 'Confirm Move Between Semesters'}
          message={
            selectedMoveItem && targetSemesterObj
              ? isAr
                ? `هل تريد نقل "${selectedMoveItem.name}" إلى فصل "${targetSemesterObj.name}"؟`
                : `Move "${selectedMoveItem.name}" to "${targetSemesterObj.name}"?`
              : ''
          }
          confirmLabel={isAr ? 'نقل الآن' : 'Move'}
          cancelLabel={isAr ? 'إلغاء' : 'Cancel'}
          destructive={false}
          onCancel={() => setConfirmMoveOpen(false)}
          onConfirm={() => {
            setConfirmMoveOpen(false);
            if (!moveItemId || !moveTargetSemesterId) return;
            void (async () => {
              if (moveKind === 'subject' && onMoveSubjectToSemester) {
                await onMoveSubjectToSemester(moveItemId, moveTargetSemesterId);
              } else if (moveKind === 'plan' && onMovePlanToSemester) {
                await onMovePlanToSemester(moveItemId, moveTargetSemesterId);
              }
              setMoveItemId('');
              flashSaved(isAr ? 'تم النقل' : 'Moved');
            })();
          }}
        />
        <BottomSheet
          open={exportSheetOpen}
          onClose={() => setExportSheetOpen(false)}
          title={isAr ? 'النسخ الاحتياطي الاختياري' : 'Selective Backup'}
          subtitle={
            isAr
              ? 'اختر الأقسام التي تريد حفظها في ملف النسخة الاحتياطية.'
              : 'Choose which sections to include in your backup file.'
          }
          closeLabel={isAr ? 'إغلاق' : 'Close'}
        >
          <div className="space-y-3" dir={isAr ? 'rtl' : 'ltr'}>
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <button
                type="button"
                onClick={() =>
                  setExportSelection({
                    workspace: true,
                    planner: true,
                    pdfFiles: true,
                    translationData: true,
                    translationPacks: installedPacksInfo.entryCount > 0,
                  })
                }
                className="font-bold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
              >
                {isAr ? 'تحديد الكل' : 'Select all'}
              </button>
              <button
                type="button"
                onClick={() =>
                  setExportSelection({
                    workspace: false,
                    planner: false,
                    pdfFiles: false,
                    translationData: false,
                    translationPacks: false,
                  })
                }
                className="font-semibold text-slate-500 dark:text-slate-400 hover:underline cursor-pointer"
              >
                {isAr ? 'إلغاء الكل' : 'Clear all'}
              </button>
            </div>

            <div className="space-y-2">
              {BACKUP_CATEGORIES.map((cat) => {
                const isPacks = cat.key === 'translationPacks';
                const packsUnavailable = isPacks && installedPacksInfo.entryCount === 0;
                const checked = exportSelection[cat.key];
                const metaText =
                  isPacks
                    ? packsUnavailable
                      ? isAr
                        ? 'لا توجد حزم منزّلة حالياً'
                        : 'No packs downloaded'
                      : `${installedPacksInfo.packCount} · ${formatBackupBytes(installedPacksInfo.totalBytes)}`
                    : cat.key === 'pdfFiles' && storageBreakdown
                      ? formatBackupBytes(storageBreakdown.pdfBytes + storageBreakdown.mediaBytes)
                      : null;

                return (
                  <label
                    key={cat.key}
                    className={`flex items-start gap-3 p-3 rounded-xl border transition ${
                      packsUnavailable
                        ? 'opacity-55 cursor-not-allowed border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40'
                        : checked
                          ? 'cursor-pointer border-sky-300 dark:border-sky-800 bg-sky-50/50 dark:bg-sky-950/25'
                          : 'cursor-pointer border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <input
                      type="checkbox"
                      disabled={packsUnavailable}
                      checked={checked}
                      onChange={(e) =>
                        setExportSelection((prev) => ({
                          ...prev,
                          [cat.key]: e.target.checked,
                        }))
                      }
                      className="mt-0.5 w-4 h-4 accent-sky-600 shrink-0"
                    />
                    <div className="flex-1 min-w-0 space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                          {isAr ? cat.titleAr : cat.titleEn}
                        </span>
                        {metaText && (
                          <span
                            dir={isPacks && packsUnavailable ? undefined : 'ltr'}
                            className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums shrink-0"
                          >
                            {metaText}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                        {isAr ? cat.descAr : cat.descEn}
                      </p>
                    </div>
                  </label>
                );
              })}
            </div>

            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
              {exportSelection.translationPacks
                ? isAr
                  ? 'سيتم التصدير كأرشيف مضغوط (ZIP) يضم البيانات مع ملفات الترجمة بدون نت.'
                  : 'Will export as a binary ZIP archive containing your data and offline packs.'
                : isAr
                  ? 'سيتم التصدير كملف JSON خفيف وسريع متوافق مع جميع النسخ السابقة.'
                  : 'Will export as a fast JSON file compatible with previous versions.'}
            </p>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                disabled={!isAnyCategorySelected(exportSelection)}
                onClick={() => void handleConfirmSelectiveExport()}
                className="flex-1 min-h-11 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>{isAr ? 'تصدير المحدد' : 'Export Selected'}</span>
              </button>
              <button
                type="button"
                onClick={() => setExportSheetOpen(false)}
                className="min-h-11 px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                {isAr ? 'إلغاء' : 'Cancel'}
              </button>
            </div>
          </div>
        </BottomSheet>

        <BottomSheet
          open={Boolean(importCandidate)}
          onClose={() => setImportCandidate(null)}
          title={isAr ? 'استعادة اختيارية من النسخة' : 'Selective Restore'}
          subtitle={
            importCandidate
              ? `${importCandidate.file.name}${
                  importCandidate.manifest.exportedAt
                    ? ` · ${importCandidate.manifest.exportedAt.slice(0, 10)}`
                    : ''
                }`
              : undefined
          }
          closeLabel={isAr ? 'إغلاق' : 'Close'}
        >
          {importCandidate && (
            <div className="space-y-3" dir={isAr ? 'rtl' : 'ltr'}>
              <div className="space-y-2">
                {BACKUP_CATEGORIES.map((cat) => {
                  const summary = importCandidate.manifest.categories[cat.key];
                  if (!summary.present) return null;
                  const checked = importSelection[cat.key];
                  const detail =
                    cat.key === 'translationPacks'
                      ? `${summary.count} · ${formatBackupBytes(summary.bytes)}`
                      : summary.count > 0
                        ? isAr
                          ? `${summary.count} عنصر`
                          : `${summary.count} items`
                        : isAr
                          ? 'متاح'
                          : 'Included';

                  return (
                    <label
                      key={cat.key}
                      className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition ${
                        checked
                          ? 'border-sky-300 dark:border-sky-800 bg-sky-50/50 dark:bg-sky-950/25'
                          : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) =>
                          setImportSelection((prev) => ({
                            ...prev,
                            [cat.key]: e.target.checked,
                          }))
                        }
                        className="mt-0.5 w-4 h-4 accent-sky-600 shrink-0"
                      />
                      <div className="flex-1 min-w-0 space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                            {isAr ? cat.titleAr : cat.titleEn}
                          </span>
                          <span
                            dir={cat.key === 'translationPacks' ? 'ltr' : undefined}
                            className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums shrink-0"
                          >
                            {detail}
                          </span>
                        </div>
                        <p className="text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                          {isAr ? cat.descAr : cat.descEn}
                        </p>
                      </div>
                    </label>
                  );
                })}
              </div>

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  disabled={!isAnyCategorySelected(importSelection)}
                  onClick={() => void handleConfirmSelectiveRestore()}
                  className="flex-1 min-h-11 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-4 h-4" />
                  <span>{isAr ? 'استعادة المحدد' : 'Restore Selected'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setImportCandidate(null)}
                  className="min-h-11 px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {isAr ? 'إلغاء' : 'Cancel'}
                </button>
              </div>
            </div>
          )}
        </BottomSheet>
      </div>
    </ErrorBoundary>
  );
};
