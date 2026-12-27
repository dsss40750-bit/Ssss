import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Archive,
  BookmarkCheck,
  BookmarkPlus,
  BookOpen,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  KeyRound,
  Layers,
  Loader2,
  Mic,
  Pause,
  Pencil,
  Pin,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  Sparkles,
  Square,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { getMessageBubbleClasses, useAppearanceConfig } from '../core/appearanceStudio.ts';
import type { TranslationDict } from '../contract/i18n.ts';
import type {
  ActivePdfContext,
  AiAttachment,
  AiChatMessage,
  AiConversation,
  AiExecutedAction,
  AppSettings,
  DocumentMeta,
  ExamItem,
  Flashcard,
  LectureItem,
  ReadingState,
  SemesterItem,
  StudyPlanItem,
  Subject,
  TaskItem,
} from '../contract/types.ts';
import { generateUuidV7, nowIsoUtc } from '../contract/uuid.ts';
import {
  MAX_CHAT_HISTORY_TURNS,
  editUserMessageAndTruncate,
  prepareHistoryForApi,
} from '../core/aiChatMemory.ts';
import {
  buildExecutionSummaryReport,
  executeWorkspaceActionCallsDetailed,
  extractPendingDeletions,
  extractPendingLectureConflicts,
  loadTasksTabPlannerState,
  undoLastWorkspaceAction,
  unifiedAiService,
  type PendingDeletionItem,
  type PendingLectureConflict,
  type UnifiedAiToolCall,
  type UnifiedAiToolName,
  type UnifiedWorkspaceHandlers,
} from '../core/unifiedAiService.ts';
import { stripUnverifiedActionClaims } from '../core/aiResponseSanitizer.ts';
import { getMediaBlob, getPdfBytes, saveMediaBlob } from '../core/db.ts';
import { getDocumentIndex } from '../core/localPdfIndex.ts';
import { hasCloudUploadConsent } from '../core/cloudAuth.ts';
import { CloudConsentModal } from '../ui/CloudConsentModal.tsx';
import { AiQuotaAndKeySheet } from '../ui/AiQuotaAndKeySheet.tsx';
import {
  BYOK_PROVIDER_PRESETS,
  BYOK_UPDATED_EVENT,
  loadByokConfig,
  type AiErrorDiagnostics,
  type AiQuotaStatus,
  type ByokConfig,
} from '../core/byokProviders.ts';
import {
  compressAndReadImageFile,
  createScopedMediaObjectUrl,
  formatDurationSeconds,
  formatMediaBytes,
  probeMediaMetadata,
  revokeScopedMediaUrl,
} from '../core/mediaAssets.ts';
import {
  computeContentHash,
  createPdfLoadingTask,
  extractPageTextFromProxy,
  extractTextFromProxy,
  inspectPdfQuick,
  readFileAsArrayBuffer,
  verifyPdfMagicHeader,
} from '../core/pdfEngine.ts';
import {
  analyzePdfAttachmentHints,
  extractExplicitPageNumbers,
  isFragmentedOrPresentationArabicText,
  selectRelevantPdfPages,
  slicePdfPagesByRange,
  type PdfPageText,
} from '../core/pdfRelevance.ts';
import { extractLocalScheduleFromPdfPages } from '../core/localPdfScheduleParser.ts';
import { useBackHandler } from '../core/androidBack.ts';
import {
  formatInAppMicError,
  isEmbeddedIframeContext,
  startResilientAudioCapture,
  type ResilientAudioSession,
} from '../core/audioRecorder.ts';
import { useOnlineStatus } from '../core/useOnlineStatus.ts';
import { BottomSheet } from '../ui/BottomSheet.tsx';
import { MarkdownMathView } from '../ui/MarkdownMathView.tsx';
import { copyTextSafely } from '../core/copyText.ts';
import { OfflineAiBadge } from '../ui/OfflineAiBadge.tsx';

interface PendingAttachment {
  attachment: AiAttachment;
  dataBase64?: string;
  extractedText?: string;
  pdfPages?: PdfPageText[];
  rawPdfBuffer?: ArrayBuffer;
  saveToLibrary: boolean;
  isLargePdf?: boolean;
  requiresVisualAnalysis?: boolean;
  rangeStart?: number;
  rangeEnd?: number;
  selectionMode?: 'range' | 'auto';
}

interface StreamAttachmentPayload {
  kind: 'image' | 'audio' | 'pdf';
  name: string;
  mimeType: string;
  dataBase64?: string;
  extractedText?: string;
  pageNumber?: number | null;
  pageCount?: number | null;
}

interface FailedReplyState {
  prompt: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  attachmentsPayload: StreamAttachmentPayload[];
  activePageContext: { docId?: string; docName: string; pageNumber: number; pageText: string } | null;
  localPdfPages?: PdfPageText[];
  errorMessage: string;
  diagnostics?: AiErrorDiagnostics;
}

interface PendingDeleteApprovalState {
  items: PendingDeletionItem[];
  resolve: (approved: boolean) => void;
}

interface PendingConflictApprovalState {
  conflicts: PendingLectureConflict[];
  resolve: (approved: boolean) => void;
}

export type ReaderAiLaunchPayload = ActivePdfContext & {
  token: number;
  pageImageBase64?: string;
  pagePreviewDataUrl?: string;
};

interface AiAssistantScreenProps {
  t: TranslationDict;
  settings: AppSettings;
  documents: DocumentMeta[];
  readingStates: ReadingState[];
  activeSemester: SemesterItem | null;
  studyPlans: StudyPlanItem[];
  subjects: Subject[];
  lectures: LectureItem[];
  exams: ExamItem[];
  tasks: TaskItem[];
  workspaceHandlers: UnifiedWorkspaceHandlers;
  activePdfContext: ActivePdfContext | null;
  readerAiLaunch?: ReaderAiLaunchPayload | null;
  onConsumeReaderAiLaunch?: () => void;
  conversation: AiConversation | null;
  conversations: AiConversation[];
  onSelectConversation: (conversationId: string | null) => void;
  onNavigateTab: (tab: 'tasks' | 'library' | 'review' | 'home') => void;
  onOpenDocument: (docId: string, page?: number) => void;
  onSaveCard: (
    partial: Omit<Flashcard, 'id' | 'createdAt' | 'updatedAt' | 'deviceId' | 'rev'>
  ) => Promise<void>;
  onSaveNoteToLibrary: (payload: {
    documentId: string;
    page: number;
    title: string;
    body: string;
  }) => Promise<void>;
  onPinReplyToPdfPage: (payload: {
    documentId: string;
    page: number;
    title: string;
    body: string;
  }) => Promise<void>;
  onSaveConversation: (payload: {
    id?: string;
    title: string;
    messages: AiChatMessage[];
  }) => Promise<AiConversation>;
  onClearConversation: (conversationId: string) => Promise<void>;
  onNotify?: (msg: string) => void;
  onSavePdfToLibrary: (payload: {
    buffer: ArrayBuffer;
    fileName: string;
    pageCount: number;
    contentHash: string;
  }) => Promise<DocumentMeta | null>;
}

const SMART_STUDY_CHIPS_AR = [
  'لخّص بأهم النقاط',
  'اشرح بأسلوب مبسط',
  'اصنع 5 أسئلة اختبار',
  'استخرج القوانين والمصطلحات',
];

const SMART_STUDY_CHIPS_EN = [
  'Summarize key points',
  'Explain simply step by step',
  'Create 5 quiz questions',
  'Extract formulas & key terms',
];

function inferAudioMimeType(file: File): string {
  const raw = (file.type || '').split(';')[0].trim().toLowerCase();
  if (raw === 'audio/m4a' || raw === 'audio/x-m4a') return 'audio/mp4';
  if (raw === 'audio/x-wav' || raw === 'audio/wave') return 'audio/wav';
  if (raw === 'audio/mp3') return 'audio/mpeg';
  if (raw.startsWith('audio/')) return raw;

  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const map: Record<string, string> = {
    mp3: 'audio/mpeg',
    m4a: 'audio/mp4',
    mp4: 'audio/mp4',
    wav: 'audio/wav',
    ogg: 'audio/ogg',
    opus: 'audio/ogg',
    aac: 'audio/aac',
    webm: 'audio/webm',
    flac: 'audio/flac',
  };
  return map[ext] || 'audio/mpeg';
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(reader.error || new Error('File read failed'));
    reader.readAsDataURL(blob);
  });
}

async function renderPdfPagesAsImages(
  buffer: ArrayBuffer,
  pageNumbers: number[]
): Promise<Array<{ page: number; base64: string }>> {
  const uniquePages = Array.from(new Set(pageNumbers.filter((p) => Number.isInteger(p) && p >= 1))).slice(0, 6);
  if (uniquePages.length === 0) return [];
  const loadingTask = createPdfLoadingTask(buffer);
  const rendered: Array<{ page: number; base64: string }> = [];
  try {
    const pdf = await loadingTask.promise;
    const total = Math.max(1, pdf.numPages || 1);
    for (const rawPage of uniquePages) {
      const targetPage = Math.max(1, Math.min(total, rawPage));
      const pdfPage = await pdf.getPage(targetPage);
      const viewport = pdfPage.getViewport({ scale: 1.35 });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await pdfPage.render({ canvasContext: ctx, viewport, canvas }).promise;
        const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
        const base64 = dataUrl.split(',')[1];
        if (base64) {
          rendered.push({ page: targetPage, base64 });
        }
      }
    }
    await loadingTask.destroy();
  } catch {
    await loadingTask.destroy().catch(() => {});
  }
  return rendered;
}

async function createImageThumbnailDataUrl(blob: Blob, maxSize = 300): Promise<string> {
  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image load error'));
      el.src = objectUrl;
    });
    const w = Math.max(1, img.naturalWidth || 200);
    const h = Math.max(1, img.naturalHeight || 200);
    const scale = Math.min(1, maxSize / Math.max(w, h));
    const targetW = Math.max(1, Math.round(w * scale));
    const targetH = Math.max(1, Math.round(h * scale));
    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';
    ctx.drawImage(img, 0, 0, targetW, targetH);
    return canvas.toDataURL('image/jpeg', 0.78);
  } catch {
    return '';
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function formatConversationTime(iso: string, isAr: boolean): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return new Intl.DateTimeFormat(isAr ? 'ar-EG' : 'en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(d);
  } catch {
    return '';
  }
}

function extractFallbackFlashcardsFromMarkdown(
  text: string,
  isAr: boolean
): Array<{ front: string; back: string }> {
  const clean = text.replace(/\r\n/g, '\n').trim();
  if (!clean) return [];

  const cards: Array<{ front: string; back: string }> = [];
  const lines = clean.split('\n');

  // 1. Try bullet / bold definitions like "- **المفهوم**: الشرح" or "1. **السؤال**: الإجابة"
  for (const line of lines) {
    const trimmed = line.replace(/^[-*•\d.)\s]+/, '').trim();
    const boldDefMatch = trimmed.match(/^\*\*(.+?)\*\*\s*[:：\-–]\s*(.+)$/);
    if (boldDefMatch) {
      const front = boldDefMatch[1].trim();
      const back = boldDefMatch[2].replace(/\*\*/g, '').trim();
      if (front.length >= 3 && back.length >= 6) {
        cards.push({ front, back });
      }
      continue;
    }
    const colonMatch = trimmed.match(/^([^:：]{4,60})\s*[:：]\s*(.{8,})$/);
    if (colonMatch && !trimmed.startsWith('http')) {
      cards.push({
        front: colonMatch[1].replace(/\*\*/g, '').trim(),
        back: colonMatch[2].replace(/\*\*/g, '').trim(),
      });
    }
  }

  if (cards.length >= 2) return cards.slice(0, 6);

  // 2. Fallback to markdown sections
  const sections = clean.split(/\n(?=#{1,3}\s+)/);
  for (const sec of sections) {
    const secLines = sec.split('\n').map((l) => l.trim()).filter(Boolean);
    if (secLines.length >= 2) {
      const heading = secLines[0].replace(/^#{1,4}\s*/, '').replace(/\*\*/g, '').trim();
      const body = secLines.slice(1).join(' ').replace(/\*\*/g, '').trim().slice(0, 260);
      if (heading && body) {
        cards.push({
          front: isAr ? `ما المقصود بـ ${heading}؟` : `Explain: ${heading}`,
          back: body,
        });
      }
    }
  }

  return cards.slice(0, 5);
}

function AudioBubblePlayer({
  mediaId,
  name,
  durationSec,
  sizeBytes,
  isUser,
  isAr,
}: {
  mediaId?: string;
  name: string;
  durationSec?: number;
  sizeBytes?: number;
  isUser: boolean;
  isAr: boolean;
}) {
  const [playing, setPlaying] = useState(false);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
      }
      revokeScopedMediaUrl(audioUrl);
    };
  }, [audioUrl]);

  async function togglePlay() {
    if (!mediaId) return;
    if (audioRef.current && audioUrl) {
      if (playing) {
        audioRef.current.pause();
        setPlaying(false);
      } else {
        await audioRef.current.play().catch(() => {});
        setPlaying(true);
      }
      return;
    }

    const obj = await createScopedMediaObjectUrl(mediaId);
    if (!obj) return;
    setAudioUrl(obj.url);
    window.setTimeout(() => {
      if (audioRef.current) {
        void audioRef.current.play().catch(() => {});
        setPlaying(true);
      }
    }, 30);
  }

  return (
    <div
      className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs ${
        isUser
          ? 'bg-white/15 text-white border border-white/20'
          : 'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700'
      }`}
    >
      {mediaId ? (
        <button
          type="button"
          onClick={() => void togglePlay()}
          aria-label={playing ? (isAr ? 'إيقاف مؤقت' : 'Pause') : isAr ? 'تشغيل' : 'Play'}
          className={`w-11 h-11 min-w-[44px] min-h-[44px] rounded-full inline-flex items-center justify-center shrink-0 cursor-pointer ${
            isUser
              ? 'bg-white text-sky-700 hover:bg-sky-50'
              : 'bg-sky-600 text-white hover:bg-sky-700'
          }`}
        >
          {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
        </button>
      ) : (
        <div className="w-11 h-11 rounded-full bg-white/20 inline-flex items-center justify-center shrink-0">
          <Mic className="w-4 h-4" />
        </div>
      )}
      <div className="min-w-0 flex-1">
        <p className="font-medium truncate" dir="auto">
          {name}
        </p>
        <p
          className={`text-[11px] tabular-nums ${
            isUser ? 'text-sky-100' : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          {durationSec ? formatDurationSeconds(durationSec) : isAr ? 'ملف صوتي' : 'Audio'}
          {sizeBytes ? ` · ${formatMediaBytes(sizeBytes)}` : ''}
        </p>
      </div>
      {audioUrl && (
        <audio
          ref={audioRef}
          src={audioUrl}
          onEnded={() => setPlaying(false)}
          onPause={() => setPlaying(false)}
          className="hidden"
        />
      )}
    </div>
  );
}

export const AiAssistantScreen: React.FC<AiAssistantScreenProps> = ({
  t,
  settings,
  documents,
  readingStates,
  activeSemester,
  studyPlans,
  subjects,
  lectures,
  exams,
  tasks,
  workspaceHandlers,
  activePdfContext,
  readerAiLaunch,
  onConsumeReaderAiLaunch,
  conversation,
  conversations,
  onSelectConversation,
  onNavigateTab,
  onOpenDocument,
  onSaveCard,
  onSaveNoteToLibrary,
  onPinReplyToPdfPage,
  onSaveConversation,
  onClearConversation,
  onNotify,
  onSavePdfToLibrary,
}) => {
  const isAr = settings.language === 'ar';
  const isOnline = useOnlineStatus();

  const [messages, setMessages] = useState<AiChatMessage[]>(() => conversation?.messages ?? []);
  const [appearance] = useAppearanceConfig();
  const bubbleClasses = useMemo(
    () =>
      getMessageBubbleClasses(
        appearance.messageColor,
        appearance.uiTheme,
        appearance.customMessageHex
      ),
    [appearance.messageColor, appearance.uiTheme, appearance.customMessageHex]
  );
  const [question, setQuestion] = useState('');
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [pendingAttachments, setPendingAttachments] = useState<PendingAttachment[]>([]);
  const [preparingAttachment, setPreparingAttachment] = useState(false);

  const [streaming, setStreaming] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [failedReply, setFailedReply] = useState<FailedReplyState | null>(null);
  const [offlineAttempted, setOfflineAttempted] = useState(false);
  const [pendingDeleteApproval, setPendingDeleteApproval] =
    useState<PendingDeleteApprovalState | null>(null);
  const [pendingConflictApproval, setPendingConflictApproval] =
    useState<PendingConflictApprovalState | null>(null);
  const [pendingUploadConsent, setPendingUploadConsent] = useState<{
    resolve: (accepted: boolean) => void;
    summary: string;
  } | null>(null);
  const [lastUndoSnapshotId, setLastUndoSnapshotId] = useState<string | null>(null);
  const [undoingAction, setUndoingAction] = useState(false);

  const [attachSheetOpen, setAttachSheetOpen] = useState(false);
  const [attachSheetMode, setAttachSheetMode] = useState<'menu' | 'library'>('menu');
  const [historySheetOpen, setHistorySheetOpen] = useState(false);
  const [libraryDocId, setLibraryDocId] = useState<string>(
    activePdfContext?.docId || documents[0]?.id || ''
  );
  const [libraryScope, setLibraryScope] = useState<'page' | 'summary'>('page');
  const [libraryPageNum, setLibraryPageNum] = useState<number>(activePdfContext?.page || 1);

  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [convertingCardsMsgId, setConvertingCardsMsgId] = useState<string | null>(null);
  const [convertedMsgIds, setConvertedMsgIds] = useState<Record<string, number>>({});
  const [savedNoteMsgIds, setSavedNoteMsgIds] = useState<Record<string, boolean>>({});

  // Save AI reply as Note inside Library sheet state
  const [noteSheetMsg, setNoteSheetMsg] = useState<AiChatMessage | null>(null);
  const [noteDocId, setNoteDocId] = useState<string>('');
  const [notePageNum, setNotePageNum] = useState<number>(1);
  const [noteTitle, setNoteTitle] = useState<string>('');
  const [savingNote, setSavingNote] = useState(false);

  const [lightboxImageUrl, setLightboxImageUrl] = useState<string | null>(null);
  const [generatedCards, setGeneratedCards] = useState<
    Array<{ front: string; back: string; page: number; docId?: string; added?: boolean }>
  >([]);
  const [savingFlashcards, setSavingFlashcards] = useState(false);
  const [savingPdfId, setSavingPdfId] = useState<string | null>(null);
  const [recordingAudio, setRecordingAudio] = useState(false);
  const [startingAudio, setStartingAudio] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [micErrorBanner, setMicErrorBanner] = useState<string | null>(null);
  const [visualPdfNotice, setVisualPdfNotice] = useState<string | null>(null);
  const [aiQuota, setAiQuota] = useState<AiQuotaStatus | null>(null);
  const [activeByok, setActiveByok] = useState<ByokConfig | null>(() => loadByokConfig());
  const [quotaSheetOpen, setQuotaSheetOpen] = useState(false);
  const [quotaSheetView, setQuotaSheetView] = useState<'overview' | 'byok'>('overview');
  const [quotaExceededReason, setQuotaExceededReason] = useState<string | null>(null);

  useEffect(() => {
    const syncByok = () => {
      setActiveByok(loadByokConfig());
      if (isOnline) {
        void unifiedAiService.fetchQuotaStatus().then((q) => {
          if (q) setAiQuota(q);
        });
      }
    };
    syncByok();
    window.addEventListener(BYOK_UPDATED_EVENT, syncByok);
    window.addEventListener('storage', syncByok);
    return () => {
      window.removeEventListener(BYOK_UPDATED_EVENT, syncByok);
      window.removeEventListener('storage', syncByok);
    };
  }, [isOnline]);

  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const pdfInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const startingAudioRef = useRef(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const threadEndRef = useRef<HTMLDivElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const conversationIdRef = useRef<string | undefined>(conversation?.id);

  async function safeSaveConversation(
    payload: { id?: string; title: string; messages: AiChatMessage[] },
    options?: { restoreQuestion?: string }
  ): Promise<AiConversation | null> {
    try {
      const saved = await onSaveConversation(payload);
      conversationIdRef.current = saved.id;
      return saved;
    } catch {
      if (options?.restoreQuestion !== undefined) {
        setQuestion((prev) => (prev.trim() ? prev : options.restoreQuestion!));
      }
      setErrorBanner(
        isAr
          ? 'تعذّر حفظ المحادثة محلياً على الجهاز (قد تكون مساحة التخزين ممتلئة أو محجوبة). تبقّت الرسائل معروضة مؤقتاً — تجنّب إغلاق الصفحة وحاول مرة أخرى.'
          : 'Could not save the conversation locally on this device (storage may be full or blocked). Messages remain visible temporarily — avoid closing this page and try again.'
      );
      return null;
    }
  }
  const audioSessionRef = useRef<ResilientAudioSession | null>(null);
  const recordTimerRef = useRef<number | null>(null);
  const recordStartMsRef = useRef<number>(0);
  const pdfTextCacheRef = useRef<Map<string, PdfPageText[]>>(new Map());

  const smartChips = isAr ? SMART_STUDY_CHIPS_AR : SMART_STUDY_CHIPS_EN;

  const prevConvIdRef = useRef<string | undefined>(conversation?.id);

  // Sync messages when selected conversation changes or updates while idle
  useEffect(() => {
    const idChanged = prevConvIdRef.current !== conversation?.id;
    prevConvIdRef.current = conversation?.id;
    conversationIdRef.current = conversation?.id;
    if (!streaming) {
      setMessages(conversation?.messages ?? []);
    }
    if (idChanged) {
      setFailedReply(null);
      setErrorBanner(null);
      setEditingMessageId(null);
    }
  }, [conversation?.id, conversation?.updatedAt]);

  // Auto-attach active PDF page when opened from Reader's "اسأل AI" button
  useEffect(() => {
    if (!readerAiLaunch) return;
    const attId = `reader_ctx_${readerAiLaunch.docId}_${readerAiLaunch.page}`;
    const cleanDocName = readerAiLaunch.docName.replace(/_/g, ' ');
    const nextItem: PendingAttachment = readerAiLaunch.pageImageBase64
      ? {
          attachment: {
            id: attId,
            kind: 'image',
            name: `${cleanDocName} (${isAr ? `صفحة ${readerAiLaunch.page}` : `Page ${readerAiLaunch.page}`})`,
            mimeType: 'image/jpeg',
            documentId: readerAiLaunch.docId,
            pageNumber: readerAiLaunch.page,
            savedToLibrary: true,
            previewDataUrl:
              readerAiLaunch.pagePreviewDataUrl ||
              `data:image/jpeg;base64,${readerAiLaunch.pageImageBase64}`,
          },
          dataBase64: readerAiLaunch.pageImageBase64,
          extractedText: readerAiLaunch.pageText,
          saveToLibrary: false,
        }
      : {
          attachment: {
            id: attId,
            kind: 'pdf',
            name: cleanDocName,
            mimeType: 'application/pdf',
            documentId: readerAiLaunch.docId,
            pageNumber: readerAiLaunch.page,
            pageCount: readerAiLaunch.pageCount,
            savedToLibrary: true,
          },
          extractedText:
            readerAiLaunch.pageText?.trim() ||
            `${cleanDocName} — ${isAr ? `الصفحة ${readerAiLaunch.page}` : `Page ${readerAiLaunch.page}`}`,
          saveToLibrary: false,
        };

    setPendingAttachments((prev) => {
      const filtered = prev.filter((p) => !p.attachment.id.startsWith('reader_ctx_'));
      return [nextItem, ...filtered].slice(0, 5);
    });
    setLibraryDocId(readerAiLaunch.docId);
    setLibraryPageNum(readerAiLaunch.page);
    onConsumeReaderAiLaunch?.();
    window.setTimeout(() => textareaRef.current?.focus(), 60);
  }, [readerAiLaunch?.token]);

  useEffect(() => {
    if (isOnline) setOfflineAttempted(false);
  }, [isOnline]);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: settings.reduceMotion ? 'auto' : 'smooth' });
  }, [messages.length, streamingText, settings.reduceMotion]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(128, Math.max(40, el.scrollHeight))}px`;
  }, [question]);

  useEffect(() => {
    return () => {
      revokeScopedMediaUrl(lightboxImageUrl);
    };
  }, [lightboxImageUrl]);

  useEffect(() => {
    return () => {
      if (recordTimerRef.current !== null) {
        window.clearInterval(recordTimerRef.current);
        recordTimerRef.current = null;
      }
      audioSessionRef.current?.cancel();
      audioSessionRef.current = null;
    };
  }, []);

  useBackHandler(Boolean(lightboxImageUrl), () => {
    revokeScopedMediaUrl(lightboxImageUrl);
    setLightboxImageUrl(null);
  });

  useBackHandler(Boolean(editingMessageId), () => {
    setEditingMessageId(null);
    setQuestion('');
  });

  const sortedDocuments = useMemo(
    () =>
      [...documents].sort((a, b) =>
        (b.lastOpenedAt || b.updatedAt).localeCompare(a.lastOpenedAt || a.updatedAt)
      ),
    [documents]
  );

  const sortedConversations = useMemo(
    () => [...conversations].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [conversations]
  );

  const selectedLibraryDoc = useMemo(
    () => sortedDocuments.find((d) => d.id === libraryDocId) ?? sortedDocuments[0] ?? null,
    [sortedDocuments, libraryDocId]
  );

  const selectedNoteDoc = useMemo(
    () => sortedDocuments.find((d) => d.id === noteDocId) ?? sortedDocuments[0] ?? null,
    [sortedDocuments, noteDocId]
  );

  useEffect(() => {
    if (selectedLibraryDoc) {
      const rs = readingStates.find((r) => r.documentId === selectedLibraryDoc.id);
      const nextPage =
        activePdfContext?.docId === selectedLibraryDoc.id
          ? activePdfContext.page
          : rs?.page || 1;
      setLibraryPageNum(Math.min(Math.max(1, selectedLibraryDoc.pageCount || 1), Math.max(1, nextPage)));
    }
  }, [selectedLibraryDoc?.id]);

  function addPending(item: PendingAttachment) {
    setPendingAttachments((prev) => {
      if (prev.length >= 5) {
        setErrorBanner(
          isAr ? 'الحد الأقصى 5 مرفقات في الرسالة الواحدة.' : 'Maximum 5 attachments per message.'
        );
        return prev;
      }
      return [...prev, item];
    });
  }

  async function handleImagePicked(files: File[] | FileList | null) {
    const fileList = files ? Array.from(files) : [];
    if (fileList.length === 0) return;
    setErrorBanner(null);
    setPreparingAttachment(true);
    setAttachSheetOpen(false);
    try {
      for (const file of fileList.slice(0, 4)) {
        if (!file.type.startsWith('image/')) {
          setErrorBanner(isAr ? 'يرجى اختيار ملف صورة صالح.' : 'Please select a valid image file.');
          continue;
        }
        const compressed = await compressAndReadImageFile(file);
        const [dataBase64, previewDataUrl] = await Promise.all([
          blobToBase64(compressed.blob),
          createImageThumbnailDataUrl(compressed.blob),
        ]);
        const attId = generateUuidV7();
        const mediaId = `ai_att_${attId}`;
        await saveMediaBlob(mediaId, compressed.mimeType, compressed.blob, {
          width: compressed.width,
          height: compressed.height,
        });

        addPending({
          attachment: {
            id: attId,
            kind: 'image',
            name: file.name || (isAr ? 'صورة مسألة.jpg' : 'image.jpg'),
            mimeType: compressed.mimeType,
            sizeBytes: compressed.blob.size,
            mediaId,
            previewDataUrl,
          },
          dataBase64,
          saveToLibrary: false,
        });
      }
    } catch {
      setErrorBanner(isAr ? 'تعذر تجهيز الصورة المرفقة.' : 'Could not process the selected image.');
    } finally {
      setPreparingAttachment(false);
    }
  }

  async function handleAudioPicked(files: File[] | FileList | null) {
    const file = files?.[0];
    if (!file) return;
    setErrorBanner(null);
    setPreparingAttachment(true);
    setAttachSheetOpen(false);
    try {
      if (file.size > 18 * 1024 * 1024) {
        setErrorBanner(
          isAr
            ? 'حجم الملف الصوتي كبير جداً (الحد الأقصى 18 ميجابايت).'
            : 'Audio file exceeds the 18 MB limit.'
        );
        return;
      }
      const mimeType = inferAudioMimeType(file);
      const [meta, dataBase64] = await Promise.all([
        probeMediaMetadata(file, 'audio'),
        blobToBase64(file),
      ]);
      const attId = generateUuidV7();
      const mediaId = `ai_att_${attId}`;
      await saveMediaBlob(mediaId, mimeType, file, {
        durationSec: meta.durationSec,
      });

      addPending({
        attachment: {
          id: attId,
          kind: 'audio',
          name: file.name || (isAr ? 'تسجيل صوتي' : 'Audio file'),
          mimeType,
          sizeBytes: file.size,
          durationSec: meta.durationSec,
          mediaId,
        },
        dataBase64,
        saveToLibrary: false,
      });
    } catch {
      setErrorBanner(isAr ? 'تعذر قراءة الملف الصوتي.' : 'Could not load audio file.');
    } finally {
      setPreparingAttachment(false);
    }
  }

  function clearAudioTimer() {
    if (recordTimerRef.current !== null) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
  }

  async function stopAndAttachLiveRecording() {
    const session = audioSessionRef.current;
    audioSessionRef.current = null;
    clearAudioTimer();
    setRecordingAudio(false);
    setRecordingSeconds(0);
    if (!session) return;

    setPreparingAttachment(true);
    setMicErrorBanner(null);
    try {
      const captured = await session.stop();
      if (!captured || captured.blob.size === 0) {
        setMicErrorBanner(
          isAr
            ? 'لم يتم التقاط صوت واضح. تأكد من الميكروفون أو اختر ملفاً صوتياً من جهازك.'
            : 'No audio was captured. Check your microphone or pick an audio file.'
        );
        return;
      }
      if (captured.blob.size > 18 * 1024 * 1024) {
        setMicErrorBanner(
          isAr
            ? 'حجم التسجيل الصوتي كبير جداً (الحد الأقصى 18 ميجابايت).'
            : 'Recorded audio exceeds the 18 MB limit.'
        );
        return;
      }
      const dataBase64 = await blobToBase64(captured.blob);
      const attId = generateUuidV7();
      const mediaId = `ai_att_${attId}`;
      await saveMediaBlob(mediaId, captured.mimeType, captured.blob, {
        durationSec: captured.durationSec,
      });

      addPending({
        attachment: {
          id: attId,
          kind: 'audio',
          name: isAr
            ? `تسجيل صوتي (${formatDurationSeconds(captured.durationSec)})`
            : `Voice Note (${formatDurationSeconds(captured.durationSec)})`,
          mimeType: captured.mimeType,
          sizeBytes: captured.blob.size,
          durationSec: captured.durationSec,
          mediaId,
        },
        dataBase64,
        saveToLibrary: false,
      });
    } catch {
      setMicErrorBanner(
        isAr ? 'تعذر حفظ التسجيل الصوتي الملتقط.' : 'Could not save the recorded audio.'
      );
    } finally {
      setPreparingAttachment(false);
    }
  }

  function cancelLiveAudioRecording() {
    clearAudioTimer();
    const session = audioSessionRef.current;
    audioSessionRef.current = null;
    session?.cancel();
    setRecordingAudio(false);
    setRecordingSeconds(0);
  }

  async function startLiveAudioRecording() {
    if (streaming || preparingAttachment || startingAudioRef.current) return;
    if (recordingAudio) {
      await stopAndAttachLiveRecording();
      return;
    }

    startingAudioRef.current = true;
    setStartingAudio(true);
    setErrorBanner(null);
    setMicErrorBanner(null);
    setAttachSheetOpen(false);
    setAttachSheetMode('menu');

    try {
      const session = await startResilientAudioCapture();
      audioSessionRef.current = session;
      recordStartMsRef.current = Date.now();
      setRecordingSeconds(0);
      setRecordingAudio(true);
      clearAudioTimer();
      recordTimerRef.current = window.setInterval(() => {
        setRecordingSeconds(Math.max(0, Math.round((Date.now() - recordStartMsRef.current) / 1000)));
      }, 400);
    } catch (err) {
      clearAudioTimer();
      setRecordingAudio(false);
      setRecordingSeconds(0);
      const diag = formatInAppMicError(err, { isAr });
      setMicErrorBanner(diag.message);
    } finally {
      startingAudioRef.current = false;
      setStartingAudio(false);
    }
  }

  async function handleNewPdfPicked(files: File[] | FileList | null) {
    const file = files?.[0];
    if (!file) return;
    setErrorBanner(null);
    setPreparingAttachment(true);
    setAttachSheetOpen(false);
    try {
      const buffer = await readFileAsArrayBuffer(file);
      if (!verifyPdfMagicHeader(buffer)) {
        setErrorBanner(t.invalidPdfHeader);
        return;
      }
      const inspected = await inspectPdfQuick(buffer);
      if (!inspected.valid) {
        setErrorBanner(inspected.error || t.invalidPdfHeader);
        return;
      }
      if (inspected.isPasswordProtected) {
        setErrorBanner(t.passwordProtectedPdf);
        return;
      }

      const contentHash = await computeContentHash(buffer);
      let pdfPages = pdfTextCacheRef.current.get(contentHash) ?? [];
      if (pdfPages.length === 0) {
        const loadingTask = createPdfLoadingTask(buffer);
        try {
          const pdf = await loadingTask.promise;
          pdfPages = await extractTextFromProxy(pdf);
          await loadingTask.destroy();
          if (pdfPages.length > 0) {
            pdfTextCacheRef.current.set(contentHash, pdfPages);
          }
        } catch {
          await loadingTask.destroy().catch(() => {});
        }
      }

      const initialSelection = selectRelevantPdfPages(pdfPages, '', {
        maxPages: 12,
        maxChars: 28000,
      });
      const resolvedPageCount = inspected.pageCount || pdfPages.length || 1;
      const pdfHints = analyzePdfAttachmentHints(
        pdfPages,
        resolvedPageCount,
        initialSelection.extractedText,
        initialSelection.hasExtractableText
      );

      const attId = generateUuidV7();
      const mediaId = `ai_pdf_${attId}`;
      await saveMediaBlob(mediaId, 'application/pdf', buffer.slice(0));

      addPending({
        attachment: {
          id: attId,
          kind: 'pdf',
          name: file.name,
          mimeType: 'application/pdf',
          sizeBytes: buffer.byteLength,
          pageCount: pdfHints.pageCount,
          contentHash,
          savedToLibrary: false,
          mediaId,
        },
        extractedText: initialSelection.extractedText,
        pdfPages,
        rawPdfBuffer: buffer,
        saveToLibrary: false,
        isLargePdf: pdfHints.isLargePdf,
        requiresVisualAnalysis: pdfHints.requiresVisualAnalysis,
        rangeStart: pdfHints.isLargePdf ? 1 : undefined,
        rangeEnd: pdfHints.isLargePdf ? Math.min(pdfHints.pageCount, 12) : undefined,
      });
    } catch {
      setErrorBanner(isAr ? 'تعذر معالجة ملف PDF المرفق.' : 'Failed to process PDF file.');
    } finally {
      setPreparingAttachment(false);
    }
  }

  async function handleAttachFromLibrary() {
    if (!selectedLibraryDoc) return;
    setErrorBanner(null);
    setPreparingAttachment(true);
    try {
      const buffer = await getPdfBytes(selectedLibraryDoc.contentHash);
      if (!buffer) {
        setErrorBanner(
          isAr
            ? 'تعذر العثور على بيانات ملف PDF محلياً.'
            : 'Could not read local PDF bytes from IndexedDB.'
        );
        return;
      }

      const loadingTask = createPdfLoadingTask(buffer);
      let extractedText = '';
      let pdfPages: PdfPageText[] = [];
      let pageImageBase64: string | undefined;
      let pagePreviewDataUrl: string | undefined;

      try {
        const pdf = await loadingTask.promise;
        const total = Math.max(1, pdf.numPages || selectedLibraryDoc.pageCount || 1);

        if (libraryScope === 'page') {
          const targetPage = Math.min(total, Math.max(1, libraryPageNum));
          extractedText = await extractPageTextFromProxy(pdf, targetPage);

          if (extractedText.trim().length < 25) {
            const pdfPage = await pdf.getPage(targetPage);
            const viewport = pdfPage.getViewport({ scale: 1.5 });
            const canvas = document.createElement('canvas');
            canvas.width = Math.round(viewport.width);
            canvas.height = Math.round(viewport.height);
            const ctx = canvas.getContext('2d');
            if (ctx) {
              await pdfPage.render({ canvasContext: ctx, viewport, canvas }).promise;
              const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
              pageImageBase64 = dataUrl.split(',')[1];
              pagePreviewDataUrl = dataUrl;
            }
          } else {
            pdfPages = [{ page: targetPage, text: extractedText }];
          }
        } else {
          const cachedPages = pdfTextCacheRef.current.get(selectedLibraryDoc.contentHash);
          if (cachedPages && cachedPages.length > 0) {
            pdfPages = cachedPages;
          } else {
            pdfPages = await extractTextFromProxy(pdf);
            if (pdfPages.length > 0) {
              pdfTextCacheRef.current.set(selectedLibraryDoc.contentHash, pdfPages);
            }
          }

          const initialSelection = selectRelevantPdfPages(pdfPages, '', {
            maxPages: 12,
            maxChars: 28000,
            focusPage: libraryPageNum,
          });
          extractedText = initialSelection.extractedText;

          if (!initialSelection.hasExtractableText) {
            const targetPage = Math.max(1, Math.min(total, libraryPageNum));
            const pdfPage = await pdf.getPage(targetPage);
            const viewport = pdfPage.getViewport({ scale: 1.4 });
            const canvas = document.createElement('canvas');
            canvas.width = Math.round(viewport.width);
            canvas.height = Math.round(viewport.height);
            const ctx = canvas.getContext('2d');
            if (ctx) {
              ctx.fillStyle = '#ffffff';
              ctx.fillRect(0, 0, canvas.width, canvas.height);
              await pdfPage.render({ canvasContext: ctx, viewport, canvas }).promise;
              const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
              pageImageBase64 = dataUrl.split(',')[1];
              pagePreviewDataUrl = dataUrl;
            }
          }
        }
        await loadingTask.destroy();
      } catch {
        await loadingTask.destroy().catch(() => {});
      }

      const attId = generateUuidV7();
      if (pageImageBase64) {
        addPending({
          attachment: {
            id: attId,
            kind: 'image',
            name: `${selectedLibraryDoc.name.replace(/_/g, ' ')} (${isAr ? `صفحة ${libraryPageNum}` : `Page ${libraryPageNum}`})`,
            mimeType: 'image/jpeg',
            documentId: selectedLibraryDoc.id,
            pageNumber: libraryPageNum,
            savedToLibrary: true,
            previewDataUrl: pagePreviewDataUrl,
          },
          dataBase64: pageImageBase64,
          extractedText,
          saveToLibrary: false,
          requiresVisualAnalysis: true,
        });
      } else {
        const libHints = analyzePdfAttachmentHints(
          pdfPages,
          selectedLibraryDoc.pageCount,
          extractedText,
          extractedText.trim().length > 0
        );
        const showLargeAlert = libraryScope === 'summary' && libHints.isLargePdf;
        addPending({
          attachment: {
            id: attId,
            kind: 'pdf',
            name: selectedLibraryDoc.name.replace(/_/g, ' '),
            mimeType: 'application/pdf',
            sizeBytes: selectedLibraryDoc.size,
            pageCount: selectedLibraryDoc.pageCount,
            pageNumber: libraryScope === 'page' ? libraryPageNum : null,
            documentId: selectedLibraryDoc.id,
            contentHash: selectedLibraryDoc.contentHash,
            savedToLibrary: true,
          },
          extractedText,
          pdfPages,
          rawPdfBuffer: buffer,
          saveToLibrary: false,
          isLargePdf: showLargeAlert,
          requiresVisualAnalysis: libHints.requiresVisualAnalysis,
          rangeStart: showLargeAlert ? 1 : undefined,
          rangeEnd: showLargeAlert ? Math.min(libHints.pageCount, 12) : undefined,
        });
      }

      setAttachSheetOpen(false);
      setAttachSheetMode('menu');
    } catch {
      setErrorBanner(
        isAr ? 'حدث خطأ أثناء تجهيز الملف من المكتبة.' : 'Failed to load library document.'
      );
    } finally {
      setPreparingAttachment(false);
    }
  }

  async function savePdfAttachmentToLibrary(payload: {
    attachment: AiAttachment;
    rawBuffer?: ArrayBuffer;
  }): Promise<DocumentMeta | null> {
    const { attachment, rawBuffer } = payload;
    setSavingPdfId(attachment.id);
    try {
      let buffer = rawBuffer;
      if (!buffer && attachment.mediaId) {
        const stored = await getMediaBlob(attachment.mediaId);
        if (stored) {
          buffer = await stored.blob.arrayBuffer();
        }
      }
      if (!buffer) return null;

      const savedDoc = await onSavePdfToLibrary({
        buffer,
        fileName: attachment.name,
        pageCount: attachment.pageCount || 1,
        contentHash: attachment.contentHash || (await computeContentHash(buffer)),
      });

      if (savedDoc) {
        const updatedMessages = messages.map((msg) => ({
          ...msg,
          attachments: msg.attachments?.map((att) =>
            att.id === attachment.id
              ? { ...att, savedToLibrary: true, documentId: savedDoc.id }
              : att
          ),
        }));
        setMessages(updatedMessages);
        if (updatedMessages.length > 0) {
          await safeSaveConversation({
            id: conversationIdRef.current,
            title: conversation?.title || updatedMessages[0]?.content.slice(0, 60) || t.navAi,
            messages: updatedMessages,
          });
        }
      }
      return savedDoc;
    } finally {
      setSavingPdfId(null);
    }
  }

  async function openLightboxForAttachment(att: AiAttachment) {
    if (att.mediaId) {
      const obj = await createScopedMediaObjectUrl(att.mediaId);
      if (obj) {
        setLightboxImageUrl(obj.url);
        return;
      }
    }
    if (att.previewDataUrl) {
      setLightboxImageUrl(att.previewDataUrl);
    }
  }

  async function tryLocalPdfFallback(params: {
    baseMessages: AiChatMessage[];
    conversationTitleSeed: string;
    preserveExistingTitle?: boolean;
    prompt: string;
    localPdfPages?: PdfPageText[];
  }): Promise<boolean> {
    if (!params.localPdfPages || params.localPdfPages.length === 0) return false;
    const localParsed = extractLocalScheduleFromPdfPages(
      params.localPdfPages,
      params.prompt,
      settings.language
    );

    if (localParsed.foundSchedule && localParsed.toolCalls.length > 0) {
      const actions = await unifiedAiService.executeUnifiedToolCalls(
        localParsed.toolCalls,
        workspaceHandlers,
        {
          language: settings.language,
          activePdfContext,
        }
      );
      const assistantMsg: AiChatMessage = {
        id: generateUuidV7(),
        role: 'assistant',
        content: localParsed.markdownSummary,
        executedActions: actions.length > 0 ? actions : undefined,
        createdAt: nowIsoUtc(),
      };
      const finalMessages = [...params.baseMessages, assistantMsg];
      setStreaming(false);
      setStreamingText('');
      setMessages(finalMessages);
      await safeSaveConversation({
        id: conversationIdRef.current,
        title:
          params.preserveExistingTitle === false
            ? params.conversationTitleSeed
            : conversation?.title || params.conversationTitleSeed,
        messages: finalMessages,
      });
      return true;
    }

    if (localParsed.fallbackExcerptSummary) {
      const assistantMsg: AiChatMessage = {
        id: generateUuidV7(),
        role: 'assistant',
        content: localParsed.fallbackExcerptSummary,
        createdAt: nowIsoUtc(),
      };
      const finalMessages = [...params.baseMessages, assistantMsg];
      setStreaming(false);
      setStreamingText('');
      setMessages(finalMessages);
      await safeSaveConversation({
        id: conversationIdRef.current,
        title:
          params.preserveExistingTitle === false
            ? params.conversationTitleSeed
            : conversation?.title || params.conversationTitleSeed,
        messages: finalMessages,
      });
      return true;
    }

    return false;
  }

  async function executeAssistantStream(params: {
    baseMessages: AiChatMessage[];
    conversationTitleSeed: string;
    preserveExistingTitle?: boolean;
    prompt: string;
    history: Array<{ role: 'user' | 'assistant'; content: string }>;
    attachmentsPayload: StreamAttachmentPayload[];
    activePageContext: { docId?: string; docName: string; pageNumber: number; pageText: string } | null;
    localPdfPages?: PdfPageText[];
  }) {
    setStreaming(true);
    setStreamingText('');
    setFailedReply(null);
    setActiveByok(loadByokConfig());

    if (!isOnline && params.localPdfPages && params.localPdfPages.length > 0) {
      try {
        const handledLocally = await tryLocalPdfFallback({
          baseMessages: params.baseMessages,
          conversationTitleSeed: params.conversationTitleSeed,
          preserveExistingTitle: params.preserveExistingTitle,
          prompt: params.prompt,
          localPdfPages: params.localPdfPages,
        });
        if (handledLocally) {
          return;
        }
      } finally {
        setStreaming(false);
        setStreamingText('');
      }
    }

    const abortController = new AbortController();
    abortControllerRef.current = abortController;
    let accumulated = '';
    const runExecutedActions: AiExecutedAction[] = [];
    const runFailedReasons: string[] = [];
    let runModelUsed: string | undefined;
    let runSwitchedModel = false;
    let runSwitchReason: string | undefined;
    let runCancelledDelete = false;
    let runSnapshotId: string | null = null;
    let hadToolCalls = false;

    const requestDeleteApproval = (items: PendingDeletionItem[]): Promise<boolean> =>
      new Promise((resolve) => {
        setPendingDeleteApproval({ items, resolve });
      });

    const requestConflictApproval = (conflicts: PendingLectureConflict[]): Promise<boolean> =>
      new Promise((resolve) => {
        setPendingConflictApproval({ conflicts, resolve });
      });

    const runValidatedToolCalls = (calls: UnifiedAiToolCall[]) =>
      executeValidatedToolCallsInternal(calls, requestDeleteApproval, requestConflictApproval);

    try {
      const workspaceContext = await unifiedAiService.buildStudentWorkspaceSnapshotAsync({
        activeSemester,
        studyPlans,
        subjects,
        lectures,
        exams,
        tasks,
        documents,
      });

      const result = await unifiedAiService.streamUnifiedChat({
        prompt: params.prompt,
        history: params.history,
        attachments: params.attachmentsPayload,
        activePageContext: params.activePageContext,
        workspaceContext,
        language: settings.language,
        signal: abortController.signal,
        onMeta: (meta) => {
          runModelUsed = meta.model;
          runSwitchedModel = meta.switchedModel;
          runSwitchReason = meta.switchReason;
        },
        onQuotaUpdate: (q) => {
          setAiQuota(q);
        },
        onDelta: (delta) => {
          accumulated += delta;
          setStreamingText(accumulated);
        },
        onReset: () => {
          accumulated = '';
          setStreamingText('');
        },
        onToolCalls: async (calls: UnifiedAiToolCall[]) => {
          hadToolCalls = true;
          const out = await runValidatedToolCalls(calls);
          if (out.cancelledDelete) runCancelledDelete = true;
          if (out.executedActions.length > 0) runExecutedActions.push(...out.executedActions);
          if (out.failedReasons.length > 0) runFailedReasons.push(...out.failedReasons);
          if (out.snapshotId) {
            runSnapshotId = out.snapshotId;
            setLastUndoSnapshotId(out.snapshotId);
          }
        },
      });

      if (!result.ok) {
        if (abortController.signal.aborted && accumulated.trim()) {
          const partialMsg: AiChatMessage = {
            id: generateUuidV7(),
            role: 'assistant',
            content: accumulated.trim(),
            executedActions: runExecutedActions.length > 0 ? runExecutedActions : undefined,
            actionFailures: runFailedReasons.length > 0 ? runFailedReasons : undefined,
            modelUsed: runModelUsed,
            switchedModel: runSwitchedModel,
            switchReason: runSwitchReason,
            canUndoLastAction: Boolean(runSnapshotId),
            createdAt: nowIsoUtc(),
          };
          const partialMessages = [...params.baseMessages, partialMsg];
          setMessages(partialMessages);
          await safeSaveConversation({
            id: conversationIdRef.current,
            title: conversation?.title || params.conversationTitleSeed,
            messages: partialMessages,
          });
          return;
        }

        if (result.quota) {
          setAiQuota(result.quota);
        }

        // Preserve user's draft inside the composer and open Bottom Sheet automatically when free quota ends
        if (result.quotaExceeded) {
          if (params.prompt && !question.trim()) {
            setQuestion(params.prompt);
          }
          setQuotaExceededReason(result.message);
          setQuotaSheetView('overview');
          setQuotaSheetOpen(true);
        }

        if (result.offline || !isOnline) setOfflineAttempted(true);
        await safeSaveConversation({
          id: conversationIdRef.current,
          title: conversation?.title || params.conversationTitleSeed,
          messages: params.baseMessages,
        });
        setFailedReply({
          prompt: params.prompt,
          history: params.history,
          attachmentsPayload: params.attachmentsPayload,
          activePageContext: params.activePageContext,
          localPdfPages: params.localPdfPages,
          errorMessage: result.message,
          diagnostics: result.diagnostics,
        });
        return;
      }

      const rawModelReply = (result.data.fullText || accumulated).trim();
      if (!rawModelReply && runExecutedActions.length === 0 && !hadToolCalls) {
        if (!abortController.signal.aborted) {
          setFailedReply({
            prompt: params.prompt,
            history: params.history,
            attachmentsPayload: params.attachmentsPayload,
            activePageContext: params.activePageContext,
            errorMessage: isAr
              ? 'لم يصل نص من Gemini. اضغط على «إعادة المحاولة».'
              : 'No reply received from Gemini. Tap Retry.',
          });
        }
        return;
      }

      // Build confirmation STRICTLY from actual aiWorkspaceExecutor results (never trust model prose for mutations)
      const sanitizedPrimaryReply = stripUnverifiedActionClaims(
        rawModelReply,
        settings.language
      ).sanitizedText;

      const verifiedReportText = hadToolCalls
        ? buildExecutionSummaryReport(runExecutedActions, runFailedReasons, settings.language)
        : '';

      const finalContent = hadToolCalls
        ? runCancelledDelete || runFailedReasons.length > 0
          ? verifiedReportText
          : sanitizedPrimaryReply
            ? `${sanitizedPrimaryReply}\n\n${verifiedReportText}`
            : verifiedReportText
        : sanitizedPrimaryReply;

      const assistantMsg: AiChatMessage = {
        id: generateUuidV7(),
        role: 'assistant',
        content: finalContent,
        executedActions: runExecutedActions.length > 0 ? runExecutedActions : undefined,
        actionFailures: runFailedReasons.length > 0 ? runFailedReasons : undefined,
        modelUsed: result.data.modelUsed || runModelUsed,
        switchedModel: Boolean(result.data.switchedModel || runSwitchedModel),
        switchReason: result.data.switchReason || runSwitchReason,
        canUndoLastAction: Boolean(runSnapshotId),
        createdAt: nowIsoUtc(),
      };
      const finalMessages = [...params.baseMessages, assistantMsg];
      setStreaming(false);
      setStreamingText('');
      setMessages(finalMessages);

      const resolveTitle = () =>
        params.preserveExistingTitle === false
          ? params.conversationTitleSeed
          : conversation?.title || params.conversationTitleSeed;

      await safeSaveConversation({
        id: conversationIdRef.current,
        title: resolveTitle(),
        messages: finalMessages,
      });
    } catch {
      if (abortController.signal.aborted && accumulated.trim()) {
        const partialMsg: AiChatMessage = {
          id: generateUuidV7(),
          role: 'assistant',
          content: accumulated.trim(),
          executedActions: runExecutedActions.length > 0 ? runExecutedActions : undefined,
          createdAt: nowIsoUtc(),
        };
        const partialMessages = [...params.baseMessages, partialMsg];
        setMessages(partialMessages);
        await safeSaveConversation({
          id: conversationIdRef.current,
          title: conversation?.title || params.conversationTitleSeed,
          messages: partialMessages,
        });
        return;
      }
      await safeSaveConversation({
        id: conversationIdRef.current,
        title: conversation?.title || params.conversationTitleSeed,
        messages: params.baseMessages,
      });
      setFailedReply({
        prompt: params.prompt,
        history: params.history,
        attachmentsPayload: params.attachmentsPayload,
        activePageContext: params.activePageContext,
        localPdfPages: params.localPdfPages,
        errorMessage: isAr
          ? 'حدث خطأ غير متوقع أثناء استقبال الرد. اضغط على «إعادة المحاولة».'
          : 'Unexpected error while streaming reply. Tap Retry.',
        diagnostics: {
          keySource: loadByokConfig() ? 'byok' : 'project_secret',
          model: loadByokConfig()?.model || 'gemini',
        },
      });
    } finally {
      abortControllerRef.current = null;
      setStreaming(false);
      setStreamingText('');
    }
  }

  function handleStartEditMessage(msg: AiChatMessage) {
    if (streaming || preparingAttachment || msg.role !== 'user') return;
    setEditingMessageId(msg.id);
    setQuestion(msg.content);
    setErrorBanner(null);
    setFailedReply(null);
    window.setTimeout(() => {
      textareaRef.current?.focus();
    }, 30);
  }

  function handleCancelEditMessage() {
    setEditingMessageId(null);
    setQuestion('');
  }

  async function loadPdfPagesAndBufferForAttachment(att: {
    contentHash?: string;
    mediaId?: string;
    documentId?: string | null;
  }): Promise<{ pdfPages: PdfPageText[]; rawBuffer?: ArrayBuffer }> {
    const linkedDoc = att.documentId ? documents.find((d) => d.id === att.documentId) : undefined;
    const hash = att.contentHash || linkedDoc?.contentHash || '';

    let rawBuffer: ArrayBuffer | undefined;
    if (att.mediaId) {
      const stored = await getMediaBlob(att.mediaId).catch(() => null);
      if (stored?.blob) {
        rawBuffer = await stored.blob.arrayBuffer();
      }
    }
    if (!rawBuffer && hash) {
      rawBuffer = (await getPdfBytes(hash).catch(() => null)) ?? undefined;
    }

    let pdfPages = hash ? pdfTextCacheRef.current.get(hash) ?? [] : [];
    if (pdfPages.length === 0 && att.documentId) {
      const localIdx = await getDocumentIndex(att.documentId).catch(() => null);
      if (localIdx && localIdx.pages.length > 0 && (!hash || localIdx.contentHash === hash)) {
        pdfPages = localIdx.pages.map((p) => ({ page: p.page, text: p.text }));
        if (hash) pdfTextCacheRef.current.set(hash, pdfPages);
      }
    }
    if (pdfPages.length === 0 && rawBuffer) {
      const loadingTask = createPdfLoadingTask(rawBuffer);
      try {
        const pdf = await loadingTask.promise;
        pdfPages = await extractTextFromProxy(pdf);
        await loadingTask.destroy();
        if (pdfPages.length > 0 && hash) {
          pdfTextCacheRef.current.set(hash, pdfPages);
        }
      } catch {
        await loadingTask.destroy().catch(() => {});
      }
    }

    return { pdfPages, rawBuffer };
  }

  async function resolveFollowUpContextFromHistoryOrReader(
    historyMsgs: AiChatMessage[],
    promptText: string
  ): Promise<{
    attachmentsPayload: StreamAttachmentPayload[];
    localPdfPages: PdfPageText[];
  }> {
    const attachmentsPayload: StreamAttachmentPayload[] = [];
    const localPdfPages: PdfPageText[] = [];

    // 1. Look backward in this conversation for the most recent user message with a PDF or image
    let recentPdfAtt: AiAttachment | null = null;
    const recentImageAtts: AiAttachment[] = [];

    for (let i = historyMsgs.length - 1; i >= 0; i--) {
      const msg = historyMsgs[i];
      if (msg.role !== 'user' || !msg.attachments || msg.attachments.length === 0) continue;
      const pdfs = msg.attachments.filter((a) => a.kind === 'pdf');
      if (pdfs.length > 0) {
        recentPdfAtt = pdfs[pdfs.length - 1];
        break;
      }
      const imgs = msg.attachments.filter((a) => a.kind === 'image');
      if (imgs.length > 0) {
        recentImageAtts.push(...imgs.slice(0, 2));
        break;
      }
    }

    if (recentPdfAtt) {
      const { pdfPages, rawBuffer } = await loadPdfPagesAndBufferForAttachment(recentPdfAtt);
      let selection: ReturnType<typeof selectRelevantPdfPages> | null = null;
      if (pdfPages.length > 0) {
        localPdfPages.push(...pdfPages);
        selection = selectRelevantPdfPages(pdfPages, promptText, {
          maxPages: 12,
          maxChars: 28000,
          focusPage: recentPdfAtt.pageNumber,
        });
      }
      const fragmentedArabic =
        Boolean(selection?.hasExtractableText) &&
        isFragmentedOrPresentationArabicText(selection?.extractedText || '');

      if (selection?.hasExtractableText && (!fragmentedArabic || !rawBuffer)) {
        attachmentsPayload.push({
          kind: 'pdf',
          name: recentPdfAtt.name,
          mimeType: 'application/pdf',
          extractedText: selection.extractedText,
          pageNumber: recentPdfAtt.pageNumber,
          pageCount: recentPdfAtt.pageCount,
        });
        return { attachmentsPayload, localPdfPages };
      }

      if (rawBuffer) {
        const total = Math.max(1, recentPdfAtt.pageCount || pdfPages.length || 1);
        const targetPages = extractExplicitPageNumbers(promptText, total, 6);
        const defaultRange = Array.from({ length: Math.min(total, 6) }, (_, idx) => idx + 1);
        const pagesToRender =
          targetPages.length > 0
            ? targetPages
            : selection && selection.selectedPages.length > 0 && !selection.usedFallbackSampling
              ? selection.selectedPages.slice(0, 6)
              : Array.from(
                  new Set([
                    Math.max(1, Math.min(total, recentPdfAtt.pageNumber || 1)),
                    ...defaultRange,
                  ])
                ).slice(0, 6);
        const renderedPages = await renderPdfPagesAsImages(rawBuffer, pagesToRender);
        if (renderedPages.length > 0) {
          setVisualPdfNotice(
            isAr
              ? `تم رصد ملف PDF مصوّر أو بنص عربي غير واضح ("${recentPdfAtt.name}") — يجري تحليله بصرياً كصور (الصفحات: ${renderedPages.map((r) => r.page).join('، ')}).`
              : `Scanned or unreadable PDF detected ("${recentPdfAtt.name}") — analyzing visually as images (pages: ${renderedPages.map((r) => r.page).join(', ')}).`
          );
        }
        for (const rp of renderedPages) {
          attachmentsPayload.push({
            kind: 'image',
            name: `${recentPdfAtt.name} (${isAr ? `صفحة ${rp.page}` : `Page ${rp.page}`})`,
            mimeType: 'image/jpeg',
            dataBase64: rp.base64,
            pageNumber: rp.page,
            pageCount: recentPdfAtt.pageCount,
          });
        }
        return { attachmentsPayload, localPdfPages };
      }
      if (recentPdfAtt.selectedPageText?.trim()) {
        attachmentsPayload.push({
          kind: 'pdf',
          name: recentPdfAtt.name,
          mimeType: 'application/pdf',
          extractedText: recentPdfAtt.selectedPageText,
          pageNumber: recentPdfAtt.pageNumber,
          pageCount: recentPdfAtt.pageCount,
        });
        return { attachmentsPayload, localPdfPages };
      }
    }

    if (recentImageAtts.length > 0) {
      for (const imgAtt of recentImageAtts) {
        let base64 = '';
        let mimeType = imgAtt.mimeType || 'image/jpeg';
        if (imgAtt.mediaId) {
          const stored = await getMediaBlob(imgAtt.mediaId).catch(() => null);
          if (stored?.blob) {
            base64 = await blobToBase64(stored.blob).catch(() => '');
            if (stored.mimeType) mimeType = stored.mimeType;
          }
        }
        if (!base64 && imgAtt.previewDataUrl?.includes(',')) {
          base64 = imgAtt.previewDataUrl.split(',')[1] || '';
        }
        if (base64) {
          attachmentsPayload.push({
            kind: 'image',
            name: imgAtt.name,
            mimeType,
            dataBase64: base64,
            extractedText: imgAtt.selectedPageText,
            pageNumber: imgAtt.pageNumber,
            pageCount: imgAtt.pageCount,
          });
        }
      }
      if (attachmentsPayload.length > 0) {
        return { attachmentsPayload, localPdfPages };
      }
    }

    // 2. Fallback: if a PDF is currently open in the Reader and prompt references schedule/plan/doc
    if (
      activePdfContext?.docId &&
      /(جدول|محاضر|مواد|تخصص|خطه|خطة|فعل|يفعل|تفعيل|سوي|اضف|استخرج|لخص|اشرح|صفح|ملف|مذكر|كتاب|schedule|plan|courses|subjects|page|pdf|file|extract)/i.test(
        promptText
      )
    ) {
      const activeDoc = documents.find((d) => d.id === activePdfContext.docId);
      if (activeDoc) {
        const { pdfPages } = await loadPdfPagesAndBufferForAttachment({
          contentHash: activeDoc.contentHash,
          documentId: activeDoc.id,
        });
        if (pdfPages.length > 0) {
          localPdfPages.push(...pdfPages);
          const selection = selectRelevantPdfPages(pdfPages, promptText, {
            maxPages: 12,
            maxChars: 28000,
            focusPage: activePdfContext.page,
          });
          if (selection.hasExtractableText) {
            attachmentsPayload.push({
              kind: 'pdf',
              name: activeDoc.name.replace(/_/g, ' '),
              mimeType: 'application/pdf',
              extractedText: selection.extractedText,
              pageNumber: activePdfContext.page,
              pageCount: activeDoc.pageCount,
            });
          }
        }
      }
    }

    return { attachmentsPayload, localPdfPages };
  }

  async function handleSend(customPromptText?: string) {
    if (streaming || preparingAttachment) return;
    const promptText = (customPromptText ?? question).trim();
    if (!promptText && pendingAttachments.length === 0) return;

    const activeEditId = customPromptText ? null : editingMessageId;
    const hasPendingLocalPdf = pendingAttachments.some(
      (item) => item.attachment.kind === 'pdf' && Array.isArray(item.pdfPages) && item.pdfPages.length > 0
    );
    const hasThreadLocalPdf =
      messages.some((m) => m.attachments?.some((a) => a.kind === 'pdf')) ||
      Boolean(activePdfContext?.docId);

    if (!isOnline && !hasPendingLocalPdf && !hasThreadLocalPdf) {
      setOfflineAttempted(true);
      return;
    }

    setErrorBanner(null);
    setVisualPdfNotice(null);
    setFailedReply(null);
    setOfflineAttempted(false);

    const needsUploadConsent =
      pendingAttachments.some((a) => a.attachment.kind === 'pdf' || a.attachment.kind === 'image') ||
      Boolean(activePdfContext?.docId);
    if (needsUploadConsent && !hasCloudUploadConsent()) {
      const agreed = await new Promise<boolean>((resolve) => {
        setPendingUploadConsent({
          resolve,
          summary: isAr
            ? 'سيُرسل محتوى ملفات PDF أو الصفحات أو الصور المرفقة بهذه الرسالة إلى خادم التطبيق ونموذج Gemini لتحليلها والإجابة عن سؤالك فقط.'
            : 'The PDF files, pages, or images attached to this message will be sent to the app server and Gemini solely to answer your question.',
        });
      });
      if (!agreed) return;
    }

    const queuedToSend = pendingAttachments.slice();
    const resolvedAttachments: AiAttachment[] = [];

    for (const item of queuedToSend) {
      let nextAtt = { ...item.attachment };
      if (
        item.attachment.kind === 'pdf' &&
        item.saveToLibrary &&
        item.rawPdfBuffer &&
        !nextAtt.savedToLibrary
      ) {
        const savedDoc = await onSavePdfToLibrary({
          buffer: item.rawPdfBuffer,
          fileName: nextAtt.name,
          pageCount: nextAtt.pageCount || 1,
          contentHash: nextAtt.contentHash || '',
        });
        if (savedDoc) {
          nextAtt = { ...nextAtt, savedToLibrary: true, documentId: savedDoc.id };
        }
      }
      resolvedAttachments.push(nextAtt);
    }

    let nextMessages: AiChatMessage[];
    let historySourceMessages: AiChatMessage[];
    let userContentForSeed: string;

    if (activeEditId) {
      const editResult = editUserMessageAndTruncate({
        messages,
        targetMessageId: activeEditId,
        nextContent: promptText,
        createdAt: nowIsoUtc(),
        nextAttachments: resolvedAttachments,
      });
      if (!editResult.ok || !editResult.editedMessage) {
        setEditingMessageId(null);
        return;
      }
      nextMessages = editResult.nextMessages;
      historySourceMessages = editResult.prefixMessages;
      userContentForSeed = editResult.editedMessage.content;
      setEditingMessageId(null);
    } else {
      if (editingMessageId) setEditingMessageId(null);
      const userMsg: AiChatMessage = {
        id: generateUuidV7(),
        role: 'user',
        content:
          promptText ||
          (resolvedAttachments[0]?.kind === 'audio'
            ? isAr
              ? 'لخّص التسجيل الصوتي المرفق'
              : 'Summarize attached audio'
            : resolvedAttachments[0]?.kind === 'image'
              ? isAr
                ? 'حلّل واشرح الصورة المرفقة'
                : 'Analyze attached image'
              : isAr
                ? 'لخّص ملف الـ PDF المرفق'
                : 'Summarize attached PDF'),
        attachments: resolvedAttachments.length > 0 ? resolvedAttachments : undefined,
        createdAt: nowIsoUtc(),
      };

      nextMessages = [...messages, userMsg];
      historySourceMessages = messages;
      userContentForSeed = userMsg.content;
    }

    const history = prepareHistoryForApi(historySourceMessages, MAX_CHAT_HISTORY_TURNS);
    const titleSeed = nextMessages[0]?.content.slice(0, 60) || userContentForSeed.slice(0, 60);

    // Persist user message / truncated edit to IndexedDB BEFORE clearing composer input
    const savedBeforeSend = await safeSaveConversation(
      {
        id: conversationIdRef.current,
        title: activeEditId && historySourceMessages.length === 0 ? titleSeed : conversation?.title || titleSeed,
        messages: nextMessages,
      },
      { restoreQuestion: customPromptText ? undefined : promptText }
    );
    if (!savedBeforeSend) {
      return;
    }

    setMessages(nextMessages);
    if (!customPromptText) setQuestion('');
    setPendingAttachments([]);

    const attachmentsPayload: StreamAttachmentPayload[] = [];
    for (const item of queuedToSend) {
      if (item.attachment.kind === 'pdf' && item.pdfPages && item.pdfPages.length > 0) {
        const useAutoRelevance = item.selectionMode === 'auto';
        const scopedPages = useAutoRelevance
          ? item.pdfPages
          : slicePdfPagesByRange(item.pdfPages, item.rangeStart, item.rangeEnd);
        const selection = selectRelevantPdfPages(scopedPages, promptText, {
          maxPages: 12,
          maxChars: 28000,
          focusPage: item.attachment.pageNumber,
        });
        const fragmentedArabic =
          selection.hasExtractableText &&
          isFragmentedOrPresentationArabicText(selection.extractedText);
        if (selection.hasExtractableText && (!fragmentedArabic || !item.rawPdfBuffer)) {
          attachmentsPayload.push({
            kind: 'pdf',
            name: item.attachment.name,
            mimeType: 'application/pdf',
            extractedText: selection.extractedText,
            pageNumber: item.attachment.pageNumber,
            pageCount: item.attachment.pageCount,
          });
          continue;
        }
        if (item.rawPdfBuffer) {
          const total = Math.max(1, item.attachment.pageCount || item.pdfPages.length || 1);
          const targetPages = extractExplicitPageNumbers(promptText, total, 6);
          const scopedNums = scopedPages.map((p) => p.page).slice(0, 6);
          const defaultRange = Array.from({ length: Math.min(total, 6) }, (_, idx) => idx + 1);
          const pagesToRender =
            targetPages.length > 0
              ? targetPages
              : item.rangeStart || item.rangeEnd
                ? scopedNums
                : selection.selectedPages.length > 0 && !selection.usedFallbackSampling
                  ? selection.selectedPages.slice(0, 6)
                  : Array.from(
                      new Set([
                        Math.max(1, Math.min(total, item.attachment.pageNumber || 1)),
                        ...defaultRange,
                      ])
                    ).slice(0, 6);
          const renderedPages = await renderPdfPagesAsImages(item.rawPdfBuffer, pagesToRender);
          if (renderedPages.length > 0) {
            setVisualPdfNotice(
              isAr
                ? `هذا الملف مصوّر ("${item.attachment.name}")، سيتم تحليله بصرياً وقد يكون أبطأ وأقل دقة (الصفحات: ${renderedPages.map((r) => r.page).join('، ')}).`
                : `This PDF is scanned ("${item.attachment.name}") — it will be analyzed visually and may be slower and less accurate (pages: ${renderedPages.map((r) => r.page).join(', ')}).`
            );
            for (const rp of renderedPages) {
              attachmentsPayload.push({
                kind: 'image',
                name: `${item.attachment.name} (${isAr ? `صفحة ${rp.page}` : `Page ${rp.page}`})`,
                mimeType: 'image/jpeg',
                dataBase64: rp.base64,
                pageNumber: rp.page,
                pageCount: item.attachment.pageCount,
              });
            }
            continue;
          }
        }
      }

      let resolvedExtractedText = item.extractedText;
      if (
        item.attachment.id.startsWith('reader_ctx_') &&
        item.attachment.documentId &&
        item.attachment.pageNumber &&
        !resolvedExtractedText?.trim()
      ) {
        const linkedDoc = documents.find((d) => d.id === item.attachment.documentId);
        if (linkedDoc) {
          const buf = await getPdfBytes(linkedDoc.contentHash).catch(() => null);
          if (buf) {
            const loadingTask = createPdfLoadingTask(buf);
            try {
              const pdf = await loadingTask.promise;
              const pageTxt = await extractPageTextFromProxy(pdf, item.attachment.pageNumber);
              if (pageTxt.trim()) {
                resolvedExtractedText = pageTxt.trim();
              }
              await loadingTask.destroy();
            } catch {
              await loadingTask.destroy().catch(() => {});
            }
          }
        }
      }

      attachmentsPayload.push({
        kind: item.attachment.kind,
        name: item.attachment.name,
        mimeType: item.attachment.mimeType,
        dataBase64: item.attachment.kind === 'pdf' ? undefined : item.dataBase64,
        extractedText: resolvedExtractedText,
        pageNumber: item.attachment.pageNumber,
        pageCount: item.attachment.pageCount,
      });
    }

    let localPdfPages = queuedToSend.flatMap((item) =>
      item.attachment.kind === 'pdf' && Array.isArray(item.pdfPages) ? item.pdfPages : []
    );

    if (queuedToSend.length === 0) {
      const followUpContext = await resolveFollowUpContextFromHistoryOrReader(
        historySourceMessages,
        promptText
      );
      if (followUpContext.attachmentsPayload.length > 0) {
        attachmentsPayload.push(...followUpContext.attachmentsPayload);
      }
      if (followUpContext.localPdfPages.length > 0) {
        localPdfPages = followUpContext.localPdfPages;
      }
    }

    const pageCtx = activePdfContext
      ? {
          docId: activePdfContext.docId,
          docName: activePdfContext.docName,
          pageNumber: activePdfContext.page,
          pageText: activePdfContext.pageText,
        }
      : null;

    await executeAssistantStream({
      baseMessages: nextMessages,
      conversationTitleSeed: titleSeed,
      preserveExistingTitle: !(activeEditId && historySourceMessages.length === 0),
      prompt: promptText,
      history,
      attachmentsPayload,
      activePageContext: pageCtx,
      localPdfPages: localPdfPages.length > 0 ? localPdfPages : undefined,
    });
  }

  async function handleRetryFailedReply() {
    if (!failedReply || streaming || preparingAttachment) return;
    const hasLocalPdfPages =
      Array.isArray(failedReply.localPdfPages) && failedReply.localPdfPages.length > 0;
    if (!isOnline && !hasLocalPdfPages) {
      setOfflineAttempted(true);
      setFailedReply((prev) =>
        prev
          ? {
              ...prev,
              errorMessage: isAr
                ? 'أنت في وضع عدم الاتصال — يلزم الإنترنت لإعادة المحاولة.'
                : 'You are offline — internet is required to retry.',
            }
          : null
      );
      return;
    }

    await executeAssistantStream({
      baseMessages: messages,
      conversationTitleSeed: messages[0]?.content.slice(0, 60) || t.navAi,
      prompt: failedReply.prompt,
      history: failedReply.history,
      attachmentsPayload: failedReply.attachmentsPayload,
      activePageContext: failedReply.activePageContext,
      localPdfPages: failedReply.localPdfPages,
    });
  }

  async function executeValidatedToolCallsInternal(
    calls: UnifiedAiToolCall[],
    requestDeleteApproval: (items: PendingDeletionItem[]) => Promise<boolean>,
    requestConflictApproval: (conflicts: PendingLectureConflict[]) => Promise<boolean>
  ): Promise<{
    executedActions: AiExecutedAction[];
    failedReasons: string[];
    snapshotId: string | null;
    cancelledDelete: boolean;
  }> {
    const executedActions: AiExecutedAction[] = [];
    const failedReasons: string[] = [];
    let snapshotId: string | null = null;
    let cancelledDelete = false;

    const todayIso = new Date().toISOString().slice(0, 10);
    const currentPlanner = await loadTasksTabPlannerState(todayIso);
    const pendingDeletions = extractPendingDeletions(calls, currentPlanner, workspaceHandlers);

    if (pendingDeletions.length > 0) {
      const approved = await requestDeleteApproval(pendingDeletions);
      if (!approved) {
        cancelledDelete = true;
        const cancelMsg = isAr
          ? 'تم إلغاء عملية الحذف بناءً على اختيارك ولم تُحذف أي بيانات.'
          : 'Deletion was cancelled by you; no data was deleted.';
        failedReasons.push(cancelMsg);
        executedActions.push({
          kind: 'plan_updated',
          op: 'fail',
          failed: true,
          count: pendingDeletions.length,
          summary: isAr ? 'أُلغيت عملية الحذف' : 'Deletion cancelled',
          targetTab: 'tasks',
          details: pendingDeletions.map((d) => d.label).slice(0, 5),
        });
        return { executedActions, failedReasons, snapshotId, cancelledDelete };
      }
    }

    const pendingConflicts = extractPendingLectureConflicts(calls, currentPlanner);
    if (pendingConflicts.length > 0) {
      const approvedConflict = await requestConflictApproval(pendingConflicts);
      if (!approvedConflict) {
        const conflictCancelMsg = isAr
          ? 'تم إلغاء إضافة/تعديل المحاضرات بسبب تعارض الأوقات بناءً على اختيارك.'
          : 'Lecture update was cancelled due to a time conflict.';
        failedReasons.push(conflictCancelMsg);
        executedActions.push({
          kind: 'plan_updated',
          op: 'fail',
          failed: true,
          count: pendingConflicts.length,
          summary: isAr ? 'أُلغيت بسبب تعارض الأوقات' : 'Cancelled due to conflict',
          targetTab: 'tasks',
          details: pendingConflicts
            .map((c) => `${c.candidateSubject} (${c.candidateDay} ${c.candidateStart}–${c.candidateEnd})`)
            .slice(0, 5),
        });
        return { executedActions, failedReasons, snapshotId, cancelledDelete };
      }
    }

    const report = await executeWorkspaceActionCallsDetailed(calls, workspaceHandlers, {
      language: settings.language,
      activePdfContext,
    });
    if (report.actions.length > 0) executedActions.push(...report.actions);
    if (report.failedReasons.length > 0) failedReasons.push(...report.failedReasons);
    if (report.hasAnyChange && report.snapshotId) {
      snapshotId = report.snapshotId;
    }
    return { executedActions, failedReasons, snapshotId, cancelledDelete };
  }

  async function handleApplyPendingAppActions(
    msgId: string,
    rawCalls: Array<{ name: string; args: Record<string, unknown> }>
  ) {
    if (!rawCalls.length || streaming) return;
    const typedCalls: UnifiedAiToolCall[] = rawCalls.map((c) => ({
      name: c.name as UnifiedAiToolName,
      args: c.args,
    }));
    const requestDeleteApproval = (items: PendingDeletionItem[]): Promise<boolean> =>
      new Promise((resolve) => setPendingDeleteApproval({ items, resolve }));
    const requestConflictApproval = (conflicts: PendingLectureConflict[]): Promise<boolean> =>
      new Promise((resolve) => setPendingConflictApproval({ conflicts, resolve }));

    const result = await executeValidatedToolCallsInternal(
      typedCalls,
      requestDeleteApproval,
      requestConflictApproval
    );
    const savedAny = result.executedActions.some((a) => !a.failed && a.op !== 'fail');
    if (result.snapshotId) {
      setLastUndoSnapshotId(result.snapshotId);
    }

    const nextMessages = messages.map((m) =>
      m.id === msgId
        ? {
            ...m,
            executedActions:
              result.executedActions.length > 0 ? result.executedActions : m.executedActions,
            actionFailures:
              result.failedReasons.length > 0 ? result.failedReasons : undefined,
            pendingAppActions: savedAny ? undefined : rawCalls,
            backupNoActionNotice: savedAny ? undefined : m.backupNoActionNotice,
            canUndoLastAction: savedAny ? Boolean(result.snapshotId) : m.canUndoLastAction,
          }
        : m
    );
    setMessages(nextMessages);
    await safeSaveConversation({
      id: conversationIdRef.current,
      title: conversation?.title || messages[0]?.content.slice(0, 60) || t.navAi,
      messages: nextMessages,
    });
    if (savedAny) {
      onNotify?.(isAr ? 'تم الحفظ فعلياً في التطبيق بنجاح.' : 'Saved directly in the app.');
    } else if (result.failedReasons.length > 0) {
      onNotify?.(result.failedReasons[0]);
    }
  }

  async function handleUndoLastAction() {
    if (!lastUndoSnapshotId || undoingAction) return;
    setUndoingAction(true);
    try {
      const res = await undoLastWorkspaceAction(lastUndoSnapshotId);
      onNotify?.(isAr ? res.messageAr : res.messageEn);
      if (res.ok) {
        setLastUndoSnapshotId(null);
        setMessages((prev) => prev.map((m) => ({ ...m, canUndoLastAction: false })));
      }
    } finally {
      setUndoingAction(false);
    }
  }

  // 4 Quick Message Actions
  async function handleCopyReply(msg: AiChatMessage) {
    const ok = await copyTextSafely(msg.content);
    if (ok) {
      setCopiedMsgId(msg.id);
      onNotify?.(isAr ? 'تم نسخ الرد إلى الحافظة' : 'Copied response to clipboard');
      window.setTimeout(() => {
        setCopiedMsgId((prev) => (prev === msg.id ? null : prev));
      }, 1800);
    } else {
      onNotify?.(isAr ? 'تعذر النسخ التلقائي' : 'Could not copy automatically');
    }
  }

  async function handleRephraseReply(msgIndex: number) {
    if (streaming || preparingAttachment) return;
    if (!isOnline) {
      setOfflineAttempted(true);
      setErrorBanner(
        isAr
          ? 'وضع عدم الاتصال: إعادة الصياغة تتطلب اتصالاً بالإنترنت.'
          : 'Offline mode: rephrasing requires an internet connection.'
      );
      return;
    }
    const targetMsg = messages[msgIndex];
    if (!targetMsg || targetMsg.role !== 'assistant') return;

    const promptText = isAr
      ? 'أعد صياغة هذا الرد بأسلوب أبسط وأكثر تنظيماً مع توضيح النقاط الأساسية.'
      : 'Rephrase this explanation more clearly and concisely with well-structured key points.';

    const userMsg: AiChatMessage = {
      id: generateUuidV7(),
      role: 'user',
      content: promptText,
      createdAt: nowIsoUtc(),
    };
    const nextMessages = [...messages, userMsg];
    setMessages(nextMessages);

    const history = prepareHistoryForApi(messages.slice(0, msgIndex + 1), MAX_CHAT_HISTORY_TURNS);

    const pageCtx = activePdfContext
      ? {
          docId: activePdfContext.docId,
          docName: activePdfContext.docName,
          pageNumber: activePdfContext.page,
          pageText: activePdfContext.pageText,
        }
      : null;

    await executeAssistantStream({
      baseMessages: nextMessages,
      conversationTitleSeed: messages[0]?.content.slice(0, 60) || promptText.slice(0, 60),
      prompt: promptText,
      history,
      attachmentsPayload: [],
      activePageContext: pageCtx,
    });
  }

  function openSaveNoteSheet(msg: AiChatMessage, msgIndex: number) {
    // Prefer any document attached earlier in this thread or activePdfContext
    let preferredDocId = activePdfContext?.docId || '';
    let preferredPage = activePdfContext?.page || 1;
    for (let i = msgIndex; i >= 0; i--) {
      const attachedDoc = messages[i]?.attachments?.find((a) => a.documentId);
      if (attachedDoc?.documentId) {
        preferredDocId = attachedDoc.documentId;
        if (attachedDoc.pageNumber) preferredPage = attachedDoc.pageNumber;
        break;
      }
    }
    const resolvedDoc =
      sortedDocuments.find((d) => d.id === preferredDocId) ?? sortedDocuments[0] ?? null;

    const firstCleanLine =
      msg.content
        .split('\n')
        .map((l) => l.replace(/^[#*\-\d.\s]+/, '').replace(/\*\*/g, '').trim())
        .find((l) => l.length > 0) || (isAr ? 'ملاحظة من المساعد الذكي' : 'AI Study Note');

    setNoteDocId(resolvedDoc?.id ?? '');
    setNotePageNum(
      resolvedDoc
        ? Math.min(Math.max(1, resolvedDoc.pageCount || 1), Math.max(1, preferredPage))
        : 1
    );
    setNoteTitle(firstCleanLine.slice(0, 60));
    setNoteSheetMsg(msg);
  }

  async function handleConfirmSaveNote() {
    if (!noteSheetMsg || !selectedNoteDoc || savingNote) return;
    setSavingNote(true);
    try {
      await onSaveNoteToLibrary({
        documentId: selectedNoteDoc.id,
        page: Math.min(Math.max(1, selectedNoteDoc.pageCount || 1), Math.max(1, notePageNum)),
        title: noteTitle.trim() || (isAr ? 'ملاحظة من المساعد الذكي' : 'AI Note'),
        body: noteSheetMsg.content,
      });
      setSavedNoteMsgIds((prev) => ({ ...prev, [noteSheetMsg.id]: true }));
      setNoteSheetMsg(null);
    } finally {
      setSavingNote(false);
    }
  }

  async function handleConvertReplyToFlashcards(msg: AiChatMessage, msgIndex: number) {
    if (convertingCardsMsgId || streaming) return;
    setConvertingCardsMsgId(msg.id);
    setErrorBanner(null);

    // Find linked document/page if any
    let linkedDocId: string | undefined = activePdfContext?.docId;
    let linkedPage = activePdfContext?.page || 1;
    for (let i = msgIndex; i >= 0; i--) {
      const attachedDoc = messages[i]?.attachments?.find((a) => a.documentId);
      if (attachedDoc?.documentId) {
        linkedDocId = attachedDoc.documentId;
        if (attachedDoc.pageNumber) linkedPage = attachedDoc.pageNumber;
        break;
      }
    }
    const linkedDoc = documents.find((d) => d.id === linkedDocId);

    try {
      let cardsToSave: Array<{ front: string; back: string }> = [];

      if (isOnline) {
        const res = await unifiedAiService.generateFlashcardsFromText({
          sourceText: msg.content,
          language: settings.language,
        });
        if (res.ok && res.data.cards.length > 0) {
          cardsToSave = res.data.cards;
        } else if (!res.ok) {
          if (res.offline) setOfflineAttempted(true);
          // Try structured markdown extraction fallback before surfacing an error
          cardsToSave = extractFallbackFlashcardsFromMarkdown(msg.content, isAr);
          if (cardsToSave.length === 0) {
            setErrorBanner(res.message);
            return;
          }
        }
      } else {
        cardsToSave = extractFallbackFlashcardsFromMarkdown(msg.content, isAr);
        if (cardsToSave.length === 0) {
          setOfflineAttempted(true);
          setErrorBanner(
            isAr
              ? 'وضع عدم الاتصال: تعذر استخراج بطاقات من هذا النص تلقائياً دون إنترنت.'
              : 'Offline mode: could not auto-extract flashcards without internet.'
          );
          return;
        }
      }

      if (cardsToSave.length === 0) {
        setErrorBanner(
          isAr
            ? 'لم يتضمن الرد معلومات كافية لتوليد بطاقات مراجعة.'
            : 'Reply did not contain enough concepts to create flashcards.'
        );
        return;
      }

      const now = new Date().toISOString();
      for (const c of cardsToSave) {
        await onSaveCard({
          front: c.front,
          back: c.back,
          documentId: linkedDocId ?? null,
          subjectId: linkedDoc?.subjectId ?? null,
          page: linkedPage,
          ease: 2.5,
          interval: 0,
          reps: 0,
          due: now,
        });
      }

      setConvertedMsgIds((prev) => ({ ...prev, [msg.id]: cardsToSave.length }));
      setGeneratedCards(
        cardsToSave.map((c) => ({
          front: c.front,
          back: c.back,
          page: linkedPage,
          docId: linkedDocId,
          added: true,
        }))
      );
      onNotify?.(
        isAr
          ? `تمت إضافة ${cardsToSave.length} بطاقات إلى تبويب المراجعة`
          : `Added ${cardsToSave.length} flashcards to Review`
      );
    } finally {
      setConvertingCardsMsgId(null);
    }
  }

  async function handleQuickFlashcards() {
    if (!activePdfContext || streaming || savingFlashcards) return;
    if (!isOnline) {
      setOfflineAttempted(true);
      setErrorBanner(
        isAr
          ? 'وضع عدم الاتصال: توليد البطاقات يتطلب اتصالاً بالإنترنت.'
          : 'Offline mode: generating flashcards requires internet.'
      );
      return;
    }
    setSavingFlashcards(true);
    setErrorBanner(null);
    try {
      const res = await unifiedAiService.assistOpenPage({
        mode: 'flashcards',
        pageNumber: activePdfContext.page,
        pageText: activePdfContext.pageText,
        docName: activePdfContext.docName,
        language: settings.language,
      });
      if (!res.ok) {
        if (res.offline) setOfflineAttempted(true);
        setErrorBanner(res.message);
        return;
      }
      const cards = (res.data.cards ?? []).map((c) => ({
        ...c,
        docId: activePdfContext.docId,
      }));
      setGeneratedCards(cards);
      if (cards.length === 0) {
        setErrorBanner(res.data.answer);
      }
    } finally {
      setSavingFlashcards(false);
    }
  }

  function handleStartNewChat() {
    if (streaming) return;
    conversationIdRef.current = undefined;
    onSelectConversation(null);
    setMessages([]);
    setGeneratedCards([]);
    setErrorBanner(null);
    setFailedReply(null);
    setPendingAttachments([]);
    setEditingMessageId(null);
    setQuestion('');
  }

  async function handleClearCurrentChat() {
    if (streaming) return;
    const targetId = conversationIdRef.current || conversation?.id;
    if (targetId) {
      await onClearConversation(targetId);
    }
    conversationIdRef.current = undefined;
    onSelectConversation(null);
    setMessages([]);
    setGeneratedCards([]);
    setErrorBanner(null);
    setFailedReply(null);
    setPendingAttachments([]);
    setEditingMessageId(null);
    setQuestion('');
  }

  if (!settings.aiEnabled) {
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-2">
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">{t.navAi}</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {isAr
            ? 'تم تعطيل المساعد الذكي من الإعدادات. يمكنك إعادة تفعيله في أي وقت.'
            : 'AI Assistant is currently disabled in Settings.'}
        </p>
      </div>
    );
  }

  return (
    <div className="relative flex flex-col min-h-[calc(100vh-11rem)] min-w-0 overflow-x-clip">
      {/* Hidden native inputs for Camera, Gallery, PDF, and Audio */}
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        multiple
        tabIndex={-1}
        aria-hidden="true"
        className="sr-only"
        onChange={(e) => {
          const picked = e.currentTarget.files ? Array.from(e.currentTarget.files) : [];
          e.currentTarget.value = '';
          if (picked.length > 0) void handleImagePicked(picked);
        }}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        tabIndex={-1}
        aria-hidden="true"
        className="sr-only"
        onChange={(e) => {
          const picked = e.currentTarget.files ? Array.from(e.currentTarget.files) : [];
          e.currentTarget.value = '';
          if (picked.length > 0) void handleImagePicked(picked);
        }}
      />
      <input
        ref={pdfInputRef}
        type="file"
        accept=".pdf,application/pdf"
        tabIndex={-1}
        aria-hidden="true"
        className="sr-only"
        onChange={(e) => {
          const picked = e.currentTarget.files ? Array.from(e.currentTarget.files) : [];
          e.currentTarget.value = '';
          if (picked.length > 0) void handleNewPdfPicked(picked);
        }}
      />
      <input
        ref={audioInputRef}
        type="file"
        accept="audio/*"
        tabIndex={-1}
        aria-hidden="true"
        className="sr-only"
        onChange={(e) => {
          const picked = e.currentTarget.files ? Array.from(e.currentTarget.files) : [];
          e.currentTarget.value = '';
          if (picked.length > 0) void handleAudioPicked(picked);
        }}
      />

      {/* Compact Gemini-Style Header */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 rounded-2xl border border-[var(--smax-border)] bg-[var(--smax-glass-bg)] backdrop-blur-md shadow-xs min-w-0">
        <div className="min-w-0 flex items-center gap-2">
          <div className="w-9 h-9 rounded-xl bg-sky-50 dark:bg-sky-950/60 border border-sky-200/70 dark:border-sky-800/60 flex items-center justify-center text-sky-600 dark:text-sky-400 shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
                {t.navAi}
              </h1>
              <button
                type="button"
                onClick={() => {
                  setQuotaExceededReason(null);
                  setQuotaSheetView(activeByok ? 'byok' : 'overview');
                  setQuotaSheetOpen(true);
                }}
                className={`min-h-7 inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-semibold transition-colors cursor-pointer ${
                  activeByok
                    ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50/90 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                    : aiQuota?.isPro
                      ? 'border-sky-200 dark:border-sky-800 bg-sky-50/90 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300'
                      : aiQuota && aiQuota.text.remaining <= 2
                        ? 'border-amber-200 dark:border-amber-800 bg-amber-50/90 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300'
                        : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                }`}
                title={
                  isAr
                    ? 'إدارة الحصة ومفاتيح الذكاء الاصطناعي'
                    : 'Manage AI quota & API keys'
                }
              >
                <KeyRound className="w-3 h-3 shrink-0" />
                <span className="tabular-nums">
                  {activeByok || aiQuota?.byokActive
                    ? isAr
                      ? `مفتاحك الخاص${activeByok?.model ? ` · ${activeByok.model}` : ''}`
                      : `Your Key${activeByok?.model ? ` · ${activeByok.model}` : ''}`
                    : aiQuota?.isPro
                      ? 'Pro'
                      : aiQuota
                        ? isAr
                          ? `متبقي ${aiQuota.text.remaining} · الوسائط والأوامر ${aiQuota.media.remaining}`
                          : `${aiQuota.text.remaining} text · ${aiQuota.media.remaining} media/actions`
                        : isAr
                          ? 'الباقة والمفاتيح'
                          : 'Quota & Keys'}
                </span>
              </button>
              {!isOnline && offlineAttempted && <OfflineAiBadge language={settings.language} />}
            </div>
            {conversation?.title && messages.length > 0 && (
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-[180px] sm:max-w-xs" dir="auto">
                {conversation.title}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {activePdfContext && (
            <button
              type="button"
              onClick={() => onOpenDocument(activePdfContext.docId, activePdfContext.page)}
              className="inline-flex min-h-9 items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50/80 dark:bg-sky-950/40 hover:bg-sky-100 dark:hover:bg-sky-950/60 text-xs font-semibold text-sky-700 dark:text-sky-300 cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5 shrink-0" />
              <span className="max-w-[90px] sm:max-w-28 truncate">{activePdfContext.docName.replace(/_/g, ' ')}</span>
              <span className="tabular-nums shrink-0">
                {isAr ? `ص ${activePdfContext.page}` : `p.${activePdfContext.page}`}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setHistorySheetOpen(true)}
            aria-label={isAr ? 'سجل المحادثات' : 'Chat Archive'}
            className="min-h-9 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <Archive className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
            <span>{isAr ? 'سجل المحادثات' : 'Archive'}</span>
            {sortedConversations.length > 0 && (
              <span className="px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] font-semibold tabular-nums text-slate-600 dark:text-slate-300">
                {sortedConversations.length}
              </span>
            )}
          </button>

          <button
            type="button"
            disabled={streaming || (messages.length === 0 && !conversation?.id)}
            onClick={() => void handleClearCurrentChat()}
            aria-label={isAr ? 'مسح المحادثة الحالية' : 'Clear current chat'}
            title={isAr ? 'مسح المحادثة الحالية' : 'Clear current chat'}
            className="min-h-9 min-w-9 inline-flex items-center justify-center px-2 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:border-rose-200 dark:hover:border-rose-800/70 disabled:opacity-40 transition-colors cursor-pointer shrink-0"
          >
            <Trash2 className="w-4 h-4 shrink-0" />
          </button>

          <button
            type="button"
            disabled={streaming || (messages.length === 0 && !conversation?.id)}
            onClick={handleStartNewChat}
            className="min-h-9 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:bg-slate-100 dark:disabled:bg-slate-800 disabled:text-slate-400 text-white text-xs font-semibold transition-colors cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>{isAr ? 'محادثة جديدة' : 'New Chat'}</span>
          </button>
        </div>
      </div>

      {/* Error Alert */}
      {errorBanner && (
        <div
          role="alert"
          className="relative z-10 mt-3.5 rounded-2xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 p-3.5 flex items-start justify-between gap-3 text-sm text-rose-800 dark:text-rose-200"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorBanner(null)}
            aria-label={isAr ? 'إخفاء' : 'Dismiss'}
            className="min-w-11 min-h-11 inline-flex items-center justify-center rounded-xl text-rose-600 dark:text-rose-300 hover:bg-rose-100/70 dark:hover:bg-rose-900/40 shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Optional Flashcard Confirmation Strip */}
      {generatedCards.length > 0 && (
        <section className="relative z-10 mt-3.5 rounded-2xl border border-emerald-200/80 dark:border-emerald-800/60 bg-white dark:bg-slate-900 p-4 space-y-3 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Layers className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                {isAr ? 'بطاقات المراجعة المولّدة' : 'Generated Flashcards'}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setGeneratedCards([])}
              className="min-h-11 px-3 inline-flex items-center rounded-xl text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              {isAr ? 'إغلاق' : 'Close'}
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {generatedCards.map((c, idx) => (
              <div
                key={`${c.page}-${idx}`}
                className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-2 min-w-0"
              >
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100" dir="auto">
                  {c.front}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400" dir="auto">
                  {c.back}
                </p>
                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-xs text-slate-500 tabular-nums">
                    {isAr ? `صفحة ${c.page}` : `Page ${c.page}`}
                  </span>
                  <button
                    type="button"
                    disabled={c.added}
                    onClick={async () => {
                      const doc = documents.find((d) => d.id === c.docId);
                      await onSaveCard({
                        front: c.front,
                        back: c.back,
                        documentId: c.docId ?? null,
                        subjectId: doc?.subjectId ?? null,
                        page: c.page,
                        ease: 2.5,
                        interval: 0,
                        reps: 0,
                        due: new Date().toISOString(),
                      });
                      setGeneratedCards((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, added: true } : item))
                      );
                    }}
                    className="min-h-11 px-3.5 py-2 rounded-xl bg-sky-600 disabled:bg-emerald-600 text-white text-xs font-medium cursor-pointer"
                  >
                    {c.added ? (isAr ? 'أُضيفت للمراجعة' : 'Added') : t.sendToReview}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Scrollable Chat Thread (clearance for Smart Chips + Floating Capsule + Bottom Nav) */}
      <div className="relative z-10 flex-1 py-3.5 pb-56 lg:pb-44 space-y-4">
        {messages.length === 0 && !streaming ? (
          <div className="py-4 sm:py-6 space-y-4">
            <div className="text-center space-y-2 max-w-md mx-auto">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-sky-50 to-indigo-50 dark:from-sky-950/70 dark:to-indigo-950/60 border border-sky-200/70 dark:border-sky-800/60 mx-auto flex items-center justify-center text-sky-600 dark:text-sky-400">
                <Sparkles className="w-5 h-5" />
              </div>
              <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100">
                {isAr ? 'كيف أساعدك اليوم؟' : 'How can I help today?'}
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-w-2xl mx-auto">
              <button
                type="button"
                onClick={() => {
                  setAttachSheetMode('menu');
                  setAttachSheetOpen(true);
                }}
                className="min-h-12 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-sky-300 dark:hover:border-sky-700 text-start transition-colors flex items-center gap-2.5 cursor-pointer"
              >
                <div className="w-9 h-9 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                  <Camera className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {isAr ? 'حل مسألة بصورة' : 'Solve from photo'}
                  </p>
                </div>
              </button>

              <button
                type="button"
                disabled={preparingAttachment || startingAudio}
                onClick={() => void startLiveAudioRecording()}
                className={`min-h-12 p-3 rounded-xl border text-start transition-colors flex items-center gap-2.5 cursor-pointer disabled:opacity-60 ${
                  recordingAudio
                    ? 'border-rose-400 dark:border-rose-700 bg-rose-50 dark:bg-rose-950/40'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-sky-300 dark:hover:border-sky-700'
                }`}
              >
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                    recordingAudio
                      ? 'bg-rose-600 text-white animate-pulse'
                      : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  {startingAudio ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : recordingAudio ? (
                    <Square className="w-4 h-4 fill-current" />
                  ) : (
                    <Mic className="w-5 h-5" />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {startingAudio
                      ? isAr
                        ? 'جاري تشغيل الميكروفون...'
                        : 'Starting microphone...'
                      : recordingAudio
                        ? isAr
                          ? `جاري التسجيل (${formatDurationSeconds(recordingSeconds)}) · اضغط للإيقاف`
                          : `Recording (${formatDurationSeconds(recordingSeconds)}) · Tap to stop`
                        : isAr
                          ? 'تسجيل صوت وتلخيصه'
                          : 'Record & summarize voice'}
                  </p>
                </div>
              </button>

              {activePdfContext && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      void handleSend(
                        isAr
                          ? `لخّص الصفحة ${activePdfContext.page} من "${activePdfContext.docName}" في نقاط واضحة`
                          : `Summarize page ${activePdfContext.page} of "${activePdfContext.docName}"`
                      )
                    }
                    className="min-h-12 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-sky-300 dark:hover:border-sky-700 text-start transition-colors flex items-center gap-2.5 cursor-pointer"
                  >
                    <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                      <FileText className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {isAr
                          ? `تلخيص ص ${activePdfContext.page}`
                          : `Summarize p.${activePdfContext.page}`}
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    disabled={savingFlashcards}
                    onClick={() => void handleQuickFlashcards()}
                    className="min-h-12 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-sky-300 dark:hover:border-sky-700 text-start transition-colors flex items-center gap-2.5 cursor-pointer"
                  >
                    <div className="w-9 h-9 rounded-xl bg-violet-50 dark:bg-violet-950/60 text-violet-600 dark:text-violet-400 flex items-center justify-center shrink-0">
                      {savingFlashcards ? (
                        <Loader2 className="w-5 h-5 animate-spin" />
                      ) : (
                        <Layers className="w-5 h-5" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {isAr ? 'توليد بطاقات' : 'Flashcards'}
                      </p>
                    </div>
                  </button>
                </>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            {messages.map((msg, msgIndex) => {
              const isUser = msg.role === 'user';
              const isCopied = copiedMsgId === msg.id;
              const isConverting = convertingCardsMsgId === msg.id;
              const convertedCount = convertedMsgIds[msg.id];
              const isNoteSaved = Boolean(savedNoteMsgIds[msg.id]);

              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                >
                  <div
                    style={isUser ? bubbleClasses.userStyle : undefined}
                    className={`max-w-[92%] sm:max-w-[84%] min-w-0 overflow-hidden px-4 py-3.5 space-y-2.5 select-text ${
                      isUser ? bubbleClasses.userClass : bubbleClasses.aiClass
                    }`}
                  >
                    {!isUser && (
                      <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-sky-600 dark:text-sky-400">
                        <span className="inline-flex items-center gap-1.5">
                          <Sparkles className="w-3.5 h-3.5 shrink-0" />
                          <span>{isAr ? 'المساعد الذكي' : 'AI Assistant'}</span>
                        </span>
                        {msg.fallbackProviderUsed && (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-900 dark:bg-amber-950/70 dark:text-amber-200 border border-amber-300/80 dark:border-amber-700/70">
                            {msg.fallbackNotice ||
                              (isAr
                                ? 'رد من مزود احتياطي، الدقة أقل'
                                : 'Backup provider reply — lower accuracy')}
                          </span>
                        )}
                        {!msg.fallbackProviderUsed && msg.switchedModel && msg.modelUsed && (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-200 border border-amber-200 dark:border-amber-800">
                            {isAr
                              ? `تم التبديل إلى: ${msg.modelUsed}${msg.switchReason ? ` — السبب: ${msg.switchReason}` : ''}`
                              : `Switched to: ${msg.modelUsed}${msg.switchReason ? ` — Reason: ${msg.switchReason}` : ''}`}
                          </span>
                        )}
                      </div>
                    )}

                    {/* Sent Attachments Inside Bubble */}
                    {msg.attachments && msg.attachments.length > 0 && (
                      <div className="space-y-2">
                        {msg.attachments.map((att) => {
                          if (att.kind === 'image') {
                            return (
                              <button
                                key={att.id}
                                type="button"
                                onClick={() => void openLightboxForAttachment(att)}
                                className="block rounded-xl overflow-hidden border border-white/25 hover:opacity-95 transition-opacity text-start cursor-pointer"
                              >
                                {att.previewDataUrl ? (
                                  <img
                                    src={att.previewDataUrl}
                                    alt={att.name}
                                    className="max-h-52 w-auto object-cover rounded-xl"
                                  />
                                ) : (
                                  <div className="px-3 py-2 flex items-center gap-2 text-xs bg-white/15">
                                    <ImageIcon className="w-4 h-4 shrink-0" />
                                    <span className="truncate">{att.name}</span>
                                  </div>
                                )}
                              </button>
                            );
                          }

                          if (att.kind === 'audio') {
                            return (
                              <AudioBubblePlayer
                                key={att.id}
                                mediaId={att.mediaId}
                                name={att.name}
                                durationSec={att.durationSec}
                                sizeBytes={att.sizeBytes}
                                isUser={isUser}
                                isAr={isAr}
                              />
                            );
                          }

                          return (
                            <div
                              key={att.id}
                              className={`flex flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs ${
                                isUser
                                  ? 'bg-white/15 text-white border border-white/20'
                                  : 'bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-800'
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0 flex-1">
                                <FileText className="w-4 h-4 shrink-0" />
                                <div className="min-w-0 flex-1">
                                  <p className="font-medium truncate" dir="auto">
                                    {att.name}
                                  </p>
                                  <p
                                    className={`text-[11px] tabular-nums ${
                                      isUser ? 'text-sky-100' : 'text-slate-500 dark:text-slate-400'
                                    }`}
                                  >
                                    {att.pageNumber
                                      ? isAr
                                        ? `صفحة ${att.pageNumber}`
                                        : `Page ${att.pageNumber}`
                                      : att.pageCount
                                        ? isAr
                                          ? `${att.pageCount} صفحات`
                                          : `${att.pageCount} pages`
                                        : 'PDF'}
                                  </p>
                                </div>
                              </div>

                              {att.documentId ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onOpenDocument(att.documentId!, att.pageNumber || undefined)
                                  }
                                  className={`min-h-11 px-3.5 py-2 rounded-xl text-xs font-medium cursor-pointer ${
                                    isUser
                                      ? 'bg-white text-sky-700 hover:bg-sky-50'
                                      : 'bg-sky-600 text-white hover:bg-sky-700'
                                  }`}
                                >
                                  {isAr ? 'فتح' : 'Open'}
                                </button>
                              ) : att.mediaId ? (
                                <button
                                  type="button"
                                  disabled={savingPdfId === att.id}
                                  onClick={() => void savePdfAttachmentToLibrary({ attachment: att })}
                                  className="min-h-11 px-3.5 py-2 rounded-xl bg-white text-sky-700 hover:bg-sky-50 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                                >
                                  {savingPdfId === att.id ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <BookmarkCheck className="w-3.5 h-3.5" />
                                  )}
                                  <span>{isAr ? 'حفظ في المكتبة' : 'Save to Library'}</span>
                                </button>
                              ) : null}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Message Body */}
                    {isUser ? (
                      <p
                        dir="auto"
                        className="text-sm whitespace-pre-wrap leading-relaxed break-words select-text"
                      >
                        {msg.content}
                      </p>
                    ) : (
                      <div className="select-text">
                        <MarkdownMathView content={msg.content} isAr={isAr} />
                      </div>
                    )}

                    {/* Interactive Confirmation Cards for Executed Workspace Actions */}
                    {!isUser && msg.executedActions && msg.executedActions.length > 0 && (
                      <div className="space-y-2 pt-1">
                        {msg.executedActions.map((act, actIdx) => {
                          const ActionIcon =
                            act.targetTab === 'library'
                              ? FolderOpen
                              : act.targetTab === 'review'
                                ? Layers
                                : Calendar;
                          const btnLabel =
                            act.targetTab === 'library'
                              ? isAr
                                ? 'عرض في المكتبة'
                                : 'View in Library'
                              : act.targetTab === 'review'
                                ? isAr
                                  ? 'عرض في المراجعة'
                                  : 'View in Review'
                                : act.kind === 'tasks_added' || act.kind === 'events_added'
                                  ? isAr
                                    ? 'عرض في قائمة المهام'
                                    : 'View in Tasks'
                                  : isAr
                                    ? 'عرض في الجدول'
                                    : 'View in Schedule';

                          const opTone =
                            act.failed || act.op === 'fail'
                              ? {
                                  box: 'border-amber-300/90 dark:border-amber-800/70 bg-amber-50/80 dark:bg-amber-950/30',
                                  icon: 'text-amber-600 dark:text-amber-400',
                                  title: 'text-amber-950 dark:text-amber-100',
                                  detail: 'text-amber-800/90 dark:text-amber-300/90',
                                  btn: 'bg-amber-600 hover:bg-amber-700',
                                  IconComp: AlertTriangle,
                                }
                              : act.op === 'delete'
                                ? {
                                    box: 'border-rose-200/90 dark:border-rose-800/70 bg-rose-50/70 dark:bg-rose-950/30',
                                    icon: 'text-rose-600 dark:text-rose-400',
                                    title: 'text-rose-950 dark:text-rose-100',
                                    detail: 'text-rose-800/80 dark:text-rose-300/80',
                                    btn: 'bg-rose-600 hover:bg-rose-700',
                                    IconComp: Trash2,
                                  }
                                : act.op === 'update'
                                  ? {
                                      box: 'border-sky-200/90 dark:border-sky-800/70 bg-sky-50/70 dark:bg-sky-950/30',
                                      icon: 'text-sky-600 dark:text-sky-400',
                                      title: 'text-sky-950 dark:text-sky-100',
                                      detail: 'text-sky-800/80 dark:text-sky-300/80',
                                      btn: 'bg-sky-600 hover:bg-sky-700',
                                      IconComp: RefreshCw,
                                    }
                                  : {
                                      box: 'border-emerald-200/90 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/30',
                                      icon: 'text-emerald-600 dark:text-emerald-400',
                                      title: 'text-emerald-950 dark:text-emerald-100',
                                      detail: 'text-emerald-800/80 dark:text-emerald-300/80',
                                      btn: 'bg-emerald-600 hover:bg-emerald-700',
                                      IconComp: CheckCircle2,
                                    };
                          const StatusIcon = opTone.IconComp;

                          return (
                            <div
                              key={`${act.kind}-${actIdx}`}
                              className={`rounded-xl border p-3 flex flex-wrap items-center justify-between gap-2.5 ${opTone.box}`}
                            >
                              <div className="flex items-start gap-2 min-w-0 flex-1">
                                <StatusIcon className={`w-4 h-4 shrink-0 mt-0.5 ${opTone.icon}`} />
                                <div className="min-w-0 space-y-1">
                                  <p className={`text-xs font-bold ${opTone.title}`}>
                                    {!act.failed && act.op !== 'fail' && act.op !== 'delete'
                                      ? isAr
                                        ? `✓ تم الحفظ فعلياً في التطبيق: ${act.summary}`
                                        : `✓ Actually saved in app: ${act.summary}`
                                      : act.summary}
                                  </p>
                                  {act.details && act.details.length > 0 && (
                                    <p className={`text-[11px] truncate ${opTone.detail}`}>
                                      {act.details.join(' · ')}
                                    </p>
                                  )}
                                </div>
                              </div>

                              {!act.failed && act.op !== 'fail' && (
                                <button
                                  type="button"
                                  onClick={() => onNavigateTab(act.targetTab)}
                                  className={`min-h-9 px-3 py-1.5 rounded-xl text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer ${opTone.btn}`}
                                >
                                  <ActionIcon className="w-3.5 h-3.5 shrink-0" />
                                  <span>{btnLabel}</span>
                                </button>
                              )}
                            </div>
                          );
                        })}

                        {msg.canUndoLastAction && lastUndoSnapshotId && (
                          <button
                            type="button"
                            disabled={undoingAction}
                            onClick={() => void handleUndoLastAction()}
                            className="min-h-9 px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 hover:bg-slate-100 dark:bg-slate-800/80 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              {isAr ? 'تراجع عن آخر عملية' : 'Undo Last Action'}
                            </span>
                          </button>
                        )}
                      </div>
                    )}

                    {/* 1-Click Apply Button for Unsaved / Cancelled Structured Actions */}
                    {!isUser && msg.pendingAppActions && msg.pendingAppActions.length > 0 && (
                      <div className="pt-1.5">
                        <button
                          type="button"
                          disabled={streaming}
                          onClick={() =>
                            void handleApplyPendingAppActions(msg.id, msg.pendingAppActions!)
                          }
                          className="min-h-11 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-2 transition-colors cursor-pointer"
                        >
                          <CheckCircle2 className="w-4 h-4 shrink-0" />
                          <span>
                            {isAr
                              ? 'تطبيق الخطة في التطبيق الآن'
                              : 'Apply plan in app now'}
                          </span>
                        </button>
                      </div>
                    )}

                    {/* Honest App Notice When Backup Provider Replied With Text Only */}
                    {!isUser && msg.backupNoActionNotice && (
                      <div
                        role="status"
                        className="mt-1.5 rounded-xl border border-amber-300/90 dark:border-amber-800/70 bg-amber-50/85 dark:bg-amber-950/35 p-3 space-y-2"
                      >
                        <div className="flex items-start gap-2">
                          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                          <div className="min-w-0 space-y-1">
                            <p className="text-xs font-bold text-amber-950 dark:text-amber-100 leading-relaxed">
                              {msg.backupNoActionNotice}
                            </p>
                            {msg.primaryFailureReason && (
                              <p className="text-[11px] text-amber-900/90 dark:text-amber-200/90 leading-relaxed">
                                {isAr
                                  ? `سبب تعثّر المزوّد الأساسي (Gemini): ${msg.primaryFailureReason}`
                                  : `Primary provider (Gemini) failure reason: ${msg.primaryFailureReason}`}
                              </p>
                            )}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setQuotaExceededReason(null);
                            setQuotaSheetView('overview');
                            setQuotaSheetOpen(true);
                          }}
                          className="min-h-11 px-3.5 py-2 rounded-xl border border-amber-400/70 dark:border-amber-700 bg-white dark:bg-slate-900 hover:bg-amber-100/70 dark:hover:bg-amber-950/60 text-amber-950 dark:text-amber-100 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <KeyRound className="w-3.5 h-3.5 shrink-0" />
                          <span>{isAr ? 'المفاتيح والباقة' : 'Keys & Plan'}</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Clean Edit Button for User Messages */}
                  {isUser && (
                    <div className="mt-1 flex items-center justify-end gap-1 pe-1">
                      <button
                        type="button"
                        disabled={streaming || preparingAttachment}
                        onClick={() => handleStartEditMessage(msg)}
                        aria-label={isAr ? 'تعديل الرسالة' : 'Edit message'}
                        className={`min-h-8 px-2.5 py-1 rounded-lg inline-flex items-center gap-1 text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-40 ${
                          editingMessageId === msg.id
                            ? 'bg-sky-100 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300'
                            : 'text-slate-400 hover:text-sky-600 dark:hover:text-sky-400 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                        }`}
                      >
                        <Pencil className="w-3 h-3 shrink-0" />
                        <span>{isAr ? 'تعديل' : 'Edit'}</span>
                      </button>
                    </div>
                  )}

                  {/* Instant One-Tap Action Buttons Below Assistant Reply */}
                  {!isUser && (() => {
                    let pinDocId = activePdfContext?.docId || '';
                    let pinPage = activePdfContext?.page || 1;
                    for (let idx = msgIndex; idx >= 0; idx--) {
                      const foundAtt = messages[idx]?.attachments?.find((a) => a.documentId);
                      if (foundAtt?.documentId) {
                        pinDocId = foundAtt.documentId;
                        if (foundAtt.pageNumber) pinPage = foundAtt.pageNumber;
                        break;
                      }
                    }
                    const pinTitle =
                      msg.content
                        .split('\n')
                        .map((l) => l.replace(/^[#*\-\d.\s]+/, '').replace(/\*\*/g, '').trim())
                        .find((l) => l.length > 0)
                        ?.slice(0, 60) ||
                      (isAr ? `ملخص AI · ص ${pinPage}` : `AI Note · p.${pinPage}`);

                    return (
                      <div
                        role="toolbar"
                        aria-label={isAr ? 'إجراءات الرد' : 'Reply actions'}
                        className="mt-1.5 flex flex-wrap items-center gap-1 ps-1"
                      >
                        {pinDocId && (
                          <button
                            type="button"
                            onClick={() =>
                              void onPinReplyToPdfPage({
                                documentId: pinDocId,
                                page: pinPage,
                                title: pinTitle,
                                body: msg.content,
                              })
                            }
                            title={isAr ? 'تثبيت كملصق في نفس صفحة الـ PDF' : 'Pin as sticker on PDF page'}
                            className="min-h-10 px-3 rounded-xl inline-flex items-center gap-1.5 text-xs font-semibold bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border border-sky-200/80 dark:border-sky-800/60 hover:bg-sky-100 dark:hover:bg-sky-950/80 transition-colors cursor-pointer"
                          >
                            <Pin className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              {isAr ? `تثبيت كملصق في الصفحة ${pinPage}` : `Pin Sticker on p.${pinPage}`}
                            </span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => void handleCopyReply(msg)}
                          title={isAr ? 'نسخ النص' : 'Copy text'}
                          className={`min-h-10 px-2.5 rounded-xl inline-flex items-center gap-1.5 text-xs font-medium transition-colors cursor-pointer ${
                            isCopied
                              ? 'text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40'
                              : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/80'
                          }`}
                        >
                          {isCopied ? (
                            <Check className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <Copy className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span>{isCopied ? (isAr ? 'تم النسخ' : 'Copied') : isAr ? 'نسخ' : 'Copy'}</span>
                        </button>

                        <button
                          type="button"
                          disabled={streaming}
                          onClick={() => void handleRephraseReply(msgIndex)}
                          title={isAr ? 'إعادة صياغة الرد' : 'Rephrase reply'}
                          className="min-h-10 px-2.5 rounded-xl inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-sky-700 dark:hover:text-sky-400 hover:bg-slate-100 dark:hover:bg-slate-800/80 disabled:opacity-40 transition-colors cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                          <span>{isAr ? 'إعادة صياغة' : 'Rephrase'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => openSaveNoteSheet(msg, msgIndex)}
                          title={isAr ? 'حفظ كملاحظة داخل المكتبة' : 'Save as note in Library'}
                          className={`min-h-10 px-2.5 rounded-xl inline-flex items-center gap-1.5 text-xs font-medium transition-colors cursor-pointer ${
                            isNoteSaved
                              ? 'text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40'
                              : 'text-slate-500 dark:text-slate-400 hover:text-amber-700 dark:hover:text-amber-400 hover:bg-slate-100 dark:hover:bg-slate-800/80'
                          }`}
                        >
                          <BookmarkPlus className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {isNoteSaved
                              ? isAr
                                ? 'حُفظت كملاحظة'
                                : 'Saved Note'
                              : isAr
                                ? 'حفظ كملاحظة'
                                : 'Save Note'}
                          </span>
                        </button>

                        <button
                          type="button"
                          disabled={Boolean(convertingCardsMsgId) || streaming}
                          onClick={() => void handleConvertReplyToFlashcards(msg, msgIndex)}
                          title={isAr ? 'تحويل الشرح إلى بطاقات مراجعة' : 'Convert to flashcards'}
                          className={`min-h-10 px-2.5 rounded-xl inline-flex items-center gap-1.5 text-xs font-medium transition-colors disabled:opacity-50 cursor-pointer ${
                            convertedCount
                              ? 'text-violet-600 dark:text-violet-400 bg-violet-50 dark:bg-violet-950/40'
                              : 'text-slate-500 dark:text-slate-400 hover:text-violet-700 dark:hover:text-violet-400 hover:bg-slate-100 dark:hover:bg-slate-800/80'
                          }`}
                        >
                          {isConverting ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                          ) : (
                            <Layers className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span>
                            {convertedCount
                              ? isAr
                                ? `${convertedCount} بطاقات`
                                : `${convertedCount} Cards`
                              : isAr
                                ? 'تحويل لبطاقات'
                                : 'Flashcards'}
                          </span>
                        </button>
                      </div>
                    );
                  })()}
                </div>
              );
            })}

            {/* Progressive Streaming Assistant Bubble with Live Markdown + Math Formatting */}
            {streaming && (
              <div className="flex justify-start">
                <div className="max-w-[92%] sm:max-w-[84%] rounded-2xl rounded-bs-sm px-4 py-3.5 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200/80 dark:border-slate-800 shadow-[0_1px_3px_rgba(15,23,42,0.04)] space-y-2.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-sky-600 dark:text-sky-400">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{isAr ? 'المساعد الذكي' : 'AI Assistant'}</span>
                  </div>
                  {streamingText ? (
                    <div className="space-y-1 select-text">
                      <MarkdownMathView content={streamingText} isAr={isAr} />
                      <span
                        aria-hidden="true"
                        className="inline-block w-1.5 h-4 align-middle rounded-full bg-sky-500 animate-pulse"
                      />
                    </div>
                  ) : (
                    <div className="flex items-center gap-2.5 text-sm text-slate-500 dark:text-slate-400">
                      <span className="inline-flex items-center gap-1" aria-hidden="true">
                        <span className="w-1.5 h-1.5 rounded-full bg-sky-500 animate-bounce [animation-delay:-0.25s]" />
                        <span className="w-1.5 h-1.5 rounded-full bg-sky-500 animate-bounce [animation-delay:-0.1s]" />
                        <span className="w-1.5 h-1.5 rounded-full bg-sky-500 animate-bounce" />
                      </span>
                      <span>
                        {isAr ? 'جارٍ التحليل وإعداد الإجابة...' : 'Analyzing & writing response...'}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Reply-Bubble Error State with Clear Arabic Message & Retry Button */}
            {!streaming && failedReply && (
              <div className="flex justify-start">
                <div
                  role="alert"
                  className="max-w-[92%] sm:max-w-[82%] rounded-2xl rounded-bs-sm px-4 py-3.5 bg-rose-50/90 dark:bg-rose-950/40 text-rose-900 dark:text-rose-100 border border-rose-200 dark:border-rose-800/80 shadow-[0_1px_3px_rgba(15,23,42,0.04)] space-y-3"
                >
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-rose-700 dark:text-rose-300">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>{isAr ? 'المساعد الذكي' : 'AI Assistant'}</span>
                  </div>
                  <p dir="auto" className="text-sm leading-relaxed break-words">
                    {failedReply.errorMessage}
                  </p>
                  {failedReply.diagnostics && (
                    <div className="rounded-xl bg-white/75 dark:bg-slate-900/60 border border-rose-200/80 dark:border-rose-800/70 px-3 py-2 space-y-1 text-[11px] leading-snug text-rose-950/85 dark:text-rose-200/90">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-semibold tabular-nums">
                        <span>
                          {isAr ? 'المصدر:' : 'Source:'}{' '}
                          {failedReply.diagnostics.keySource === 'byok'
                            ? isAr
                              ? 'مفتاحك الخاص'
                              : 'Your Key (BYOK)'
                            : isAr
                              ? 'Secrets المشروع'
                              : 'Project Secrets'}
                        </span>
                        <span className="opacity-50">·</span>
                        <span dir="ltr" className="font-mono">
                          Model: {failedReply.diagnostics.model}
                        </span>
                        {failedReply.diagnostics.httpStatus ? (
                          <>
                            <span className="opacity-50">·</span>
                            <span dir="ltr" className="font-mono">
                              HTTP {failedReply.diagnostics.httpStatus}
                            </span>
                          </>
                        ) : null}
                      </div>
                      {failedReply.diagnostics.rawErrorFirstLine && (
                        <p dir="ltr" className="font-mono text-[10px] text-slate-700 dark:text-slate-300 break-words">
                          {failedReply.diagnostics.rawErrorFirstLine}
                        </p>
                      )}
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleRetryFailedReply()}
                      className="min-h-11 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition-colors cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                      <span>{isAr ? 'إعادة المحاولة' : 'Retry'}</span>
                    </button>
                    {isOnline && (
                      <button
                        type="button"
                        onClick={() => {
                          setQuotaExceededReason(null);
                          setQuotaSheetView('overview');
                          setQuotaSheetOpen(true);
                        }}
                        className="min-h-11 inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-sky-300 dark:border-sky-700 bg-white hover:bg-sky-50 dark:bg-slate-900 dark:hover:bg-sky-950/50 text-sky-800 dark:text-sky-200 text-xs font-semibold transition-colors cursor-pointer"
                      >
                        <KeyRound className="w-3.5 h-3.5 shrink-0" />
                        <span>{isAr ? 'المفاتيح والباقة' : 'Keys & Plan'}</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
        <div ref={threadEndRef} />
      </div>

      {/* Floating Gemini-Style Bottom Stack (Smart Chips + Attachment Preview + Floating Capsule in Thumb Zone) */}
      <div className="fixed inset-x-0 bottom-[calc(5.85rem+env(safe-area-inset-bottom,0px))] lg:bottom-4 z-20 px-3 sm:px-6 pb-2 pointer-events-none">
        <div className="max-w-5xl mx-auto space-y-2 pointer-events-auto">
          {/* Active Visual Analysis Notice */}
          {visualPdfNotice && (
            <div
              role="status"
              className="rounded-2xl border border-sky-200 dark:border-sky-800 bg-sky-50/95 dark:bg-sky-950/60 px-3.5 py-2.5 flex items-start justify-between gap-2 text-xs text-sky-900 dark:text-sky-100 shadow-xs"
            >
              <div className="flex items-start gap-2 min-w-0">
                <ImageIcon className="w-4 h-4 shrink-0 mt-0.5 text-sky-600 dark:text-sky-400" />
                <span>{visualPdfNotice}</span>
              </div>
              <button
                type="button"
                onClick={() => setVisualPdfNotice(null)}
                aria-label={isAr ? 'إخفاء' : 'Dismiss'}
                className="p-1 rounded-lg text-sky-600 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900/50 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Large PDF Page-Range & Scanned PDF Notices */}
          {pendingAttachments.some((item) => item.isLargePdf || item.requiresVisualAnalysis) && (
            <div className="space-y-1.5 px-1">
              {pendingAttachments
                .filter((item) => item.isLargePdf)
                .map((item) => {
                  const total = Math.max(1, item.attachment.pageCount || item.pdfPages?.length || 1);
                  const isAuto = item.selectionMode === 'auto';
                  return (
                    <div
                      key={`large_${item.attachment.id}`}
                      role="status"
                      className="rounded-2xl border border-amber-300/90 dark:border-amber-700 bg-amber-50/95 dark:bg-amber-950/50 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900 dark:text-amber-100 shadow-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
                        <span className="truncate">
                          {isAr
                            ? `ملف كبير (${total} صفحة): "${item.attachment.name}" — اختر نطاق الصفحات أو الاختيار التلقائي:`
                            : `Large PDF (${total} pages): "${item.attachment.name}" — choose a page range or auto-relevance:`}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setPendingAttachments((prev) =>
                              prev.map((p) =>
                                p.attachment.id === item.attachment.id
                                  ? { ...p, selectionMode: isAuto ? 'range' : 'auto' }
                                  : p
                              )
                            )
                          }
                          className={`min-h-8 px-2.5 py-1 rounded-lg border text-[11px] font-medium cursor-pointer transition-colors ${
                            isAuto
                              ? 'bg-amber-600 text-white border-amber-600'
                              : 'bg-white dark:bg-slate-900 text-amber-900 dark:text-amber-100 border-amber-300 dark:border-amber-700'
                          }`}
                        >
                          {isAr
                            ? 'الصفحات الأكثر صلة بسؤالي تلقائياً'
                            : 'Most relevant pages automatically'}
                        </button>
                        {!isAuto && (
                          <>
                            <label className="inline-flex items-center gap-1">
                              <span>{isAr ? 'من' : 'From'}</span>
                              <input
                                type="number"
                                min={1}
                                max={total}
                                value={item.rangeStart ?? 1}
                                onChange={(e) => {
                                  const nextVal = Math.max(1, Math.min(total, Number(e.target.value) || 1));
                                  setPendingAttachments((prev) =>
                                    prev.map((p) =>
                                      p.attachment.id === item.attachment.id
                                        ? { ...p, rangeStart: nextVal, selectionMode: 'range' }
                                        : p
                                    )
                                  );
                                }}
                                className="w-14 px-2 py-1 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-center tabular-nums text-xs"
                              />
                            </label>
                            <label className="inline-flex items-center gap-1">
                              <span>{isAr ? 'إلى' : 'To'}</span>
                              <input
                                type="number"
                                min={1}
                                max={total}
                                value={item.rangeEnd ?? Math.min(total, 12)}
                                onChange={(e) => {
                                  const nextVal = Math.max(1, Math.min(total, Number(e.target.value) || total));
                                  setPendingAttachments((prev) =>
                                    prev.map((p) =>
                                      p.attachment.id === item.attachment.id
                                        ? { ...p, rangeEnd: nextVal, selectionMode: 'range' }
                                        : p
                                    )
                                  );
                                }}
                                className="w-14 px-2 py-1 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-center tabular-nums text-xs"
                              />
                            </label>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}

              {pendingAttachments
                .filter((item) => item.requiresVisualAnalysis)
                .map((item) => (
                  <div
                    key={`visual_${item.attachment.id}`}
                    role="status"
                    className="rounded-2xl border border-sky-200 dark:border-sky-800 bg-sky-50/95 dark:bg-sky-950/50 px-3 py-2 flex items-center gap-2 text-xs text-sky-900 dark:text-sky-100 shadow-xs"
                  >
                    <ImageIcon className="w-4 h-4 shrink-0 text-sky-600 dark:text-sky-400" />
                    <span>
                      {isAr
                        ? `هذا الملف مصوّر، سيتم تحليله بصرياً وقد يكون أبطأ وأقل دقة ("${item.attachment.name}").`
                        : `This PDF is scanned; it will be analyzed visually and may be slower and less accurate ("${item.attachment.name}").`}
                    </span>
                  </div>
                ))}
            </div>
          )}

          {/* Queued Attachment Preview Cards ABOVE the Capsule */}
          {(pendingAttachments.length > 0 || preparingAttachment) && (
            <div className="flex flex-wrap items-center gap-2 px-1">
              {pendingAttachments.map((item) => {
                const { attachment } = item;
                return (
                  <div
                    key={attachment.id}
                    className="relative flex items-center gap-2 rounded-2xl border border-slate-200/90 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md p-1.5 pe-1.5 shadow-sm max-w-full min-w-0 overflow-hidden"
                  >
                    {attachment.kind === 'image' && attachment.previewDataUrl ? (
                      <img
                        src={attachment.previewDataUrl}
                        alt={attachment.name}
                        className="w-11 h-11 rounded-xl object-cover shrink-0"
                      />
                    ) : attachment.kind === 'audio' ? (
                      <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                        <Mic className="w-4 h-4" />
                      </div>
                    ) : (
                      <div className="w-10 h-10 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                        <FileText className="w-4 h-4" />
                      </div>
                    )}

                    <div className="min-w-0 flex-1 max-w-full sm:max-w-[200px]">
                      <p
                        className="text-xs font-medium text-slate-800 dark:text-slate-100 truncate"
                        dir="auto"
                      >
                        {attachment.name}
                      </p>
                      <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                        <span>
                          {attachment.kind === 'audio'
                            ? attachment.durationSec
                              ? formatDurationSeconds(attachment.durationSec)
                              : isAr
                                ? 'صوت'
                                : 'Audio'
                            : attachment.kind === 'pdf'
                              ? attachment.pageNumber
                                ? isAr
                                  ? `ص ${attachment.pageNumber}`
                                  : `p.${attachment.pageNumber}`
                                : isAr
                                  ? `${attachment.pageCount || 1} ص`
                                  : `${attachment.pageCount || 1}p`
                              : formatMediaBytes(attachment.sizeBytes)}
                        </span>

                        {attachment.kind === 'pdf' &&
                          !attachment.savedToLibrary &&
                          item.rawPdfBuffer && (
                            <button
                              type="button"
                              onClick={() =>
                                setPendingAttachments((prev) =>
                                  prev.map((p) =>
                                    p.attachment.id === attachment.id
                                      ? { ...p, saveToLibrary: !p.saveToLibrary }
                                      : p
                                  )
                                )
                              }
                              className={`min-h-8 px-1.5 rounded-lg inline-flex items-center gap-1 font-medium cursor-pointer ${
                                item.saveToLibrary
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-sky-600 dark:text-sky-400 hover:underline'
                              }`}
                            >
                              {item.saveToLibrary && <Check className="w-3 h-3" />}
                              <span>{isAr ? 'حفظ بالمكتبة' : 'Save'}</span>
                            </button>
                          )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        setPendingAttachments((prev) =>
                          prev.filter((p) => p.attachment.id !== attachment.id)
                        )
                      }
                      aria-label={isAr ? 'إلغاء المرفق' : 'Remove attachment'}
                      className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-rose-100 hover:text-rose-700 inline-flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                );
              })}

              {preparingAttachment && (
                <div className="inline-flex items-center gap-1.5 px-3 py-2 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 text-xs text-slate-600 dark:text-slate-300 shadow-xs">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-600" />
                  <span>{isAr ? 'جارٍ التجهيز...' : 'Preparing...'}</span>
                </div>
              )}
            </div>
          )}

          {/* Live Voice Recording Banner Above Capsule */}
          {recordingAudio && (
            <div
              role="status"
              data-testid="ai-recording-bar"
              className="rounded-2xl border border-rose-200 dark:border-rose-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md shadow-md px-3.5 py-2.5 flex items-center justify-between gap-2.5"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-600 animate-pulse shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                    {isAr ? 'جاري تسجيل الصوت بالميكروفون...' : 'Recording voice audio...'}
                  </p>
                  <p className="text-[11px] font-mono tabular-nums text-rose-600 dark:text-rose-400">
                    {formatDurationSeconds(recordingSeconds)}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => void stopAndAttachLiveRecording()}
                  className="min-h-9 px-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Square className="w-3 h-3 fill-current shrink-0" />
                  <span>{isAr ? 'إيقاف وإرفاق' : 'Stop & Attach'}</span>
                </button>
                <button
                  type="button"
                  onClick={cancelLiveAudioRecording}
                  aria-label={isAr ? 'إلغاء التسجيل' : 'Cancel recording'}
                  className="min-h-9 min-w-9 inline-flex items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* Inline Microphone Error & Quick File Upload Fallback */}
          {micErrorBanner && (
            <div
              role="alert"
              data-testid="ai-mic-error"
              className="rounded-2xl border border-amber-200 dark:border-amber-800 bg-amber-50/95 dark:bg-amber-950/90 backdrop-blur-md shadow-md p-3 text-xs text-amber-900 dark:text-amber-100 space-y-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <span className="leading-relaxed">{micErrorBanner}</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setMicErrorBanner(null);
                  }}
                  aria-label={isAr ? 'إغلاق' : 'Dismiss'}
                  className="p-1 rounded-lg hover:bg-amber-100 dark:hover:bg-amber-900/50 cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void startLiveAudioRecording()}
                  className="inline-flex min-h-8 items-center gap-1.5 px-2.5 py-1 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-semibold cursor-pointer"
                >
                  <Mic className="w-3.5 h-3.5 shrink-0" />
                  <span>{isAr ? 'إعادة محاولة التسجيل' : 'Retry Recording'}</span>
                </button>
                {isEmbeddedIframeContext() && typeof window !== 'undefined' && (
                  <a
                    href={window.location.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-8 items-center gap-1.5 px-2.5 py-1 rounded-xl border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-amber-900 dark:text-amber-100 font-semibold"
                  >
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    <span>{isAr ? 'فتح في نافذة مستقلة' : 'Open in New Tab'}</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setMicErrorBanner(null);
                    audioInputRef.current?.click();
                  }}
                  className="inline-flex min-h-8 items-center gap-1.5 px-2.5 py-1 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-semibold cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5 shrink-0" />
                  <span>{isAr ? 'اختيار ملف صوتي' : 'Upload audio file'}</span>
                </button>
              </div>
            </div>
          )}

          {/* Smart Study Prompt Chips Bar Above Input Capsule */}
          {!streaming && (
            <div
              role="region"
              aria-label={isAr ? 'اختصارات الدراسة الذكية' : 'Smart study prompts'}
              className="flex items-center gap-2 overflow-x-auto pb-0.5 no-scrollbar"
            >
              {smartChips.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  disabled={preparingAttachment}
                  onClick={() => void handleSend(chip)}
                  className="min-h-10 shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-2xl border border-slate-200/90 dark:border-slate-700/80 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md hover:border-sky-400 dark:hover:border-sky-600 hover:bg-sky-50/90 dark:hover:bg-sky-950/60 text-xs font-medium text-slate-700 dark:text-slate-200 shadow-xs transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                >
                  <Sparkles className="w-3 h-3 text-sky-600 dark:text-sky-400 shrink-0" />
                  <span>{chip}</span>
                </button>
              ))}
            </div>
          )}

          {/* Floating Input Capsule */}
          <div className="rounded-[28px] border border-slate-200/90 dark:border-slate-700/80 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md shadow-[0_10px_32px_rgba(15,23,42,0.12)] p-2 space-y-2">
            {!isOnline && <OfflineAiBadge language={settings.language} variant="capsule" />}

            {editingMessageId && (
              <div
                role="status"
                className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-2xl bg-sky-50/90 dark:bg-sky-950/50 border border-sky-200/80 dark:border-sky-800/60 text-xs"
              >
                <div className="flex items-center gap-1.5 text-sky-700 dark:text-sky-300 font-semibold min-w-0">
                  <Pencil className="w-3.5 h-3.5 shrink-0" />
                  <span>{isAr ? 'تعديل الرسالة' : 'Editing message'}</span>
                </div>
                <button
                  type="button"
                  onClick={handleCancelEditMessage}
                  className="min-h-7 px-2.5 rounded-xl bg-white dark:bg-slate-900 border border-sky-200 dark:border-sky-800 text-slate-700 dark:text-slate-200 hover:text-rose-600 font-medium cursor-pointer shrink-0"
                >
                  {isAr ? 'إلغاء' : 'Cancel'}
                </button>
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSend();
              }}
              className="flex items-end gap-1.5 sm:gap-2"
            >
              <button
                type="button"
                disabled={streaming || preparingAttachment}
                onClick={() => {
                  setAttachSheetMode('menu');
                  setAttachSheetOpen(true);
                }}
                aria-label={isAr ? 'إرفاق ملف' : 'Attach file'}
                className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-sky-50 dark:hover:bg-sky-950/60 text-slate-700 dark:text-slate-200 hover:text-sky-600 inline-flex items-center justify-center shrink-0 transition-colors disabled:opacity-50 cursor-pointer"
              >
                <Plus className="w-5 h-5" />
              </button>

              <textarea
                ref={textareaRef}
                rows={1}
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSend();
                  }
                }}
                placeholder={
                  isAr
                    ? 'اسأل المساعد الذكي أو أرفق ملفاً...'
                    : 'Ask AI Assistant or attach a file...'
                }
                dir="auto"
                className="flex-1 min-w-0 max-h-32 min-h-[40px] py-2.5 px-1.5 bg-transparent text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 resize-none focus:outline-none leading-6"
              />

              {!streaming && (
                <button
                  type="button"
                  disabled={preparingAttachment || startingAudio}
                  onClick={() => void startLiveAudioRecording()}
                  aria-label={
                    recordingAudio
                      ? isAr
                        ? 'إيقاف وإرفاق التسجيل الصوتي'
                        : 'Stop and attach voice recording'
                      : isAr
                        ? 'تسجيل صوت مباشر'
                        : 'Record voice message'
                  }
                  title={
                    recordingAudio
                      ? isAr
                        ? 'إيقاف وإرفاق التسجيل'
                        : 'Stop & Attach'
                      : isAr
                        ? 'تسجيل صوت مباشر'
                        : 'Record Voice'
                  }
                  className={`w-11 h-11 min-w-[44px] min-h-[44px] rounded-full inline-flex items-center justify-center shrink-0 transition-colors disabled:opacity-50 cursor-pointer ${
                    recordingAudio
                      ? 'bg-rose-600 hover:bg-rose-700 text-white animate-pulse'
                      : 'bg-slate-100 dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 text-slate-700 dark:text-slate-200 hover:text-emerald-600'
                  }`}
                >
                  {startingAudio ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : recordingAudio ? (
                    <Square className="w-4 h-4 fill-current" />
                  ) : (
                    <Mic className="w-5 h-5" />
                  )}
                </button>
              )}

              {streaming ? (
                <button
                  type="button"
                  onClick={() => abortControllerRef.current?.abort()}
                  aria-label={isAr ? 'إيقاف التوليد' : 'Stop generation'}
                  className="h-11 min-w-[44px] min-h-[44px] px-3 sm:px-4 rounded-full bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white text-white dark:text-slate-900 inline-flex items-center justify-center gap-1.5 shrink-0 text-xs font-semibold transition-colors cursor-pointer"
                >
                  <Square className="w-3.5 h-3.5 fill-current shrink-0" />
                  <span className="hidden sm:inline">{isAr ? 'إيقاف التوليد' : 'Stop'}</span>
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={
                    preparingAttachment || (!question.trim() && pendingAttachments.length === 0)
                  }
                  aria-label={isAr ? 'إرسال' : 'Send'}
                  className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-full bg-sky-600 hover:bg-sky-700 disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-400 text-white inline-flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                </button>
              )}
            </form>
          </div>
        </div>
      </div>

      {/* Attachment Bottom Sheet: 5 Clean Options + Library Document Picker */}
      <BottomSheet
        open={attachSheetOpen}
        onClose={() => {
          setAttachSheetOpen(false);
          setAttachSheetMode('menu');
        }}
        title={
          attachSheetMode === 'library'
            ? isAr
              ? 'اختيار ملزمة من مكتبتي'
              : 'Choose from My Library'
            : isAr
              ? 'إرفاق للمساعد الذكي'
              : 'Attach to AI Assistant'
        }
        subtitle={
          attachSheetMode === 'library'
            ? isAr
              ? 'اختر ملف PDF أو صفحة محددة لإرفاقها في المحادثة'
              : 'Pick a saved PDF or specific page to analyze'
            : isAr
              ? 'اختر نوع المرفق لتحليله مع سؤالك'
              : 'Choose an attachment type to analyze'
        }
      >
        {attachSheetMode === 'menu' ? (
          <div className="space-y-2">
            {/* 1. تصوير بالكاميرا */}
            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
              className="w-full min-h-12 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-sky-300 dark:hover:border-sky-700 flex items-center gap-2.5 text-start transition-colors cursor-pointer"
            >
              <div className="w-9 h-9 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                <Camera className="w-5 h-5" />
              </div>
              <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {isAr ? 'تصوير بالكاميرا' : 'Take Photo'}
              </span>
            </button>

            {/* 2. اختيار صورة من الاستوديو */}
            <button
              type="button"
              onClick={() => galleryInputRef.current?.click()}
              className="w-full min-h-12 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-sky-300 dark:hover:border-sky-700 flex items-center gap-2.5 text-start transition-colors cursor-pointer"
            >
              <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                <ImageIcon className="w-5 h-5" />
              </div>
              <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {isAr ? 'صورة من الاستوديو' : 'Photo Gallery'}
              </span>
            </button>

            {/* 3. رفع ملف PDF */}
            <button
              type="button"
              onClick={() => pdfInputRef.current?.click()}
              className="w-full min-h-12 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-sky-300 dark:hover:border-sky-700 flex items-center gap-2.5 text-start transition-colors cursor-pointer"
            >
              <div className="w-9 h-9 rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                <Upload className="w-5 h-5" />
              </div>
              <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {isAr ? 'رفع ملف PDF' : 'Upload PDF'}
              </span>
            </button>

            {/* 4. تسجيل صوت مباشر بالميكروفون */}
            <button
              type="button"
              disabled={preparingAttachment || startingAudio}
              onClick={() => void startLiveAudioRecording()}
              className="w-full min-h-12 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-emerald-300 dark:hover:border-emerald-700 flex items-center gap-2.5 text-start transition-colors cursor-pointer disabled:opacity-60"
            >
              <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                {startingAudio ? <Loader2 className="w-5 h-5 animate-spin" /> : <Mic className="w-5 h-5" />}
              </div>
              <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {isAr ? 'تسجيل صوت مباشر بالميكروفون' : 'Record Voice with Microphone'}
              </span>
            </button>

            {/* 5. اختيار ملف صوتي */}
            <button
              type="button"
              onClick={() => audioInputRef.current?.click()}
              className="w-full min-h-12 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-sky-300 dark:hover:border-sky-700 flex items-center gap-2.5 text-start transition-colors cursor-pointer"
            >
              <div className="w-9 h-9 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-teal-600 dark:text-teal-400 flex items-center justify-center shrink-0">
                <Upload className="w-5 h-5" />
              </div>
              <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {isAr ? 'اختيار ملف صوتي من الجهاز' : 'Audio File from Device'}
              </span>
            </button>

            {/* 5. اختيار ملزمة من مكتبتي */}
            <button
              type="button"
              onClick={() => setAttachSheetMode('library')}
              className="w-full min-h-12 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-sky-300 dark:hover:border-sky-700 flex items-center gap-2.5 text-start transition-colors cursor-pointer"
            >
              <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                <FolderOpen className="w-5 h-5" />
              </div>
              <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {isAr ? 'اختيار من مكتبتي' : 'From My Library'}
              </span>
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <button
              type="button"
              onClick={() => setAttachSheetMode('menu')}
              className="min-h-11 px-2 inline-flex items-center gap-1.5 rounded-xl text-xs font-medium text-sky-600 dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/40 cursor-pointer"
            >
              {isAr ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
              <span>{isAr ? 'العودة لقائمة الإرفاق' : 'Back to attachment options'}</span>
            </button>

            {sortedDocuments.length === 0 ? (
              <div className="p-6 text-center rounded-2xl border border-slate-200 dark:border-slate-800 text-sm text-slate-500 dark:text-slate-400">
                {isAr
                  ? 'لا توجد ملفات PDF محفوظة في مكتبة هذا الفصل حالياً.'
                  : 'No saved PDFs in this semester library yet.'}
              </div>
            ) : (
              <>
                <div className="space-y-2 max-h-52 overflow-y-auto">
                  {sortedDocuments.map((doc) => {
                    const selected = selectedLibraryDoc?.id === doc.id;
                    return (
                      <button
                        key={doc.id}
                        type="button"
                        onClick={() => setLibraryDocId(doc.id)}
                        className={`w-full min-h-12 p-3 rounded-xl border text-start flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                          selected
                            ? 'border-sky-500 bg-sky-50/70 dark:bg-sky-950/40'
                            : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <FileText className="w-4 h-4 text-sky-600 shrink-0" />
                          <div className="min-w-0">
                            <p
                              className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate"
                              dir="auto"
                            >
                              {doc.name.replace(/_/g, ' ')}
                            </p>
                            <p className="text-xs text-slate-500 tabular-nums">
                              {isAr ? `${doc.pageCount} صفحات` : `${doc.pageCount} pages`}
                            </p>
                          </div>
                        </div>
                        {selected && <Check className="w-4 h-4 text-sky-600 shrink-0" />}
                      </button>
                    );
                  })}
                </div>

                {selectedLibraryDoc && (
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5 space-y-3">
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setLibraryScope('page')}
                        className={`min-h-11 px-3 py-2 rounded-xl text-xs font-medium border cursor-pointer ${
                          libraryScope === 'page'
                            ? 'border-sky-600 bg-sky-600 text-white'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        {isAr ? 'صفحة محددة' : 'Specific Page'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setLibraryScope('summary')}
                        className={`min-h-11 px-3 py-2 rounded-xl text-xs font-medium border cursor-pointer ${
                          libraryScope === 'summary'
                            ? 'border-sky-600 bg-sky-600 text-white'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        {isAr ? 'نطاق صفحات (حتى 6)' : 'Page Range (up to 6)'}
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                        {libraryScope === 'page'
                          ? isAr
                            ? 'رقم الصفحة:'
                            : 'Page number:'
                          : isAr
                            ? 'يبدأ من صفحة:'
                            : 'Start from page:'}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setLibraryPageNum((p) => Math.max(1, p - 1))}
                          className="w-11 h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 inline-flex items-center justify-center cursor-pointer"
                        >
                          -
                        </button>
                        <input
                          type="number"
                          min={1}
                          max={Math.max(1, selectedLibraryDoc.pageCount)}
                          value={libraryPageNum}
                          onChange={(e) =>
                            setLibraryPageNum(
                              Math.min(
                                Math.max(1, selectedLibraryDoc.pageCount),
                                Math.max(1, Number(e.target.value) || 1)
                              )
                            )
                          }
                          className="w-16 h-11 text-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm tabular-nums"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setLibraryPageNum((p) =>
                              Math.min(Math.max(1, selectedLibraryDoc.pageCount), p + 1)
                            )
                          }
                          className="w-11 h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 inline-flex items-center justify-center cursor-pointer"
                        >
                          +
                        </button>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={preparingAttachment}
                      onClick={() => void handleAttachFromLibrary()}
                      className="w-full min-h-11 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      {preparingAttachment ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Check className="w-4 h-4" />
                      )}
                      <span>{isAr ? 'إرفاق في المحادثة' : 'Attach to Chat'}</span>
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </BottomSheet>

      {/* Save Reply as Library Note Bottom Sheet */}
      <BottomSheet
        open={Boolean(noteSheetMsg)}
        onClose={() => setNoteSheetMsg(null)}
        title={isAr ? 'حفظ كملاحظة داخل المكتبة' : 'Save Reply as Library Note'}
        subtitle={
          isAr
            ? 'احفظ هذا الشرح كملصق/ملاحظة داخل إحدى ملازمك للرجوع إليه أثناء القراءة'
            : 'Save this response as a note inside one of your PDFs'
        }
      >
        {sortedDocuments.length === 0 ? (
          <div className="p-6 text-center rounded-2xl border border-slate-200 dark:border-slate-800 space-y-2">
            <p className="text-sm font-medium text-slate-800 dark:text-slate-100">
              {isAr ? 'مكتبتك فارغة حالياً' : 'Your library has no PDFs yet'}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isAr
                ? 'ارفع ملف PDF في المكتبة أولاً لتتمكن من تثبيت الملاحظات داخله، أو حوّل الرد إلى بطاقات مراجعة.'
                : 'Upload a PDF to your Library first to attach notes, or convert this reply into flashcards.'}
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                {isAr ? 'عنوان الملاحظة' : 'Note Title'}
              </label>
              <input
                type="text"
                value={noteTitle}
                onChange={(e) => setNoteTitle(e.target.value)}
                dir="auto"
                className="w-full h-11 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
              />
            </div>

            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                {isAr ? 'اختر الملف من المكتبة' : 'Target Library Document'}
              </span>
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {sortedDocuments.map((doc) => {
                  const selected = selectedNoteDoc?.id === doc.id;
                  return (
                    <button
                      key={doc.id}
                      type="button"
                      onClick={() => {
                        setNoteDocId(doc.id);
                        setNotePageNum((p) =>
                          Math.min(Math.max(1, doc.pageCount || 1), Math.max(1, p))
                        );
                      }}
                      className={`w-full min-h-12 p-3 rounded-xl border text-start flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                        selected
                          ? 'border-sky-500 bg-sky-50/70 dark:bg-sky-950/40'
                          : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <FileText className="w-4 h-4 text-sky-600 shrink-0" />
                        <div className="min-w-0">
                          <p
                            className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate"
                            dir="auto"
                          >
                            {doc.name.replace(/_/g, ' ')}
                          </p>
                          <p className="text-xs text-slate-500 tabular-nums">
                            {isAr ? `${doc.pageCount} صفحات` : `${doc.pageCount} pages`}
                          </p>
                        </div>
                      </div>
                      {selected && <Check className="w-4 h-4 text-sky-600 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>

            {selectedNoteDoc && (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  {isAr ? 'تثبيت في الصفحة:' : 'Pin to page:'}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setNotePageNum((p) => Math.max(1, p - 1))}
                    className="w-10 h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 inline-flex items-center justify-center cursor-pointer"
                  >
                    -
                  </button>
                  <input
                    type="number"
                    min={1}
                    max={Math.max(1, selectedNoteDoc.pageCount)}
                    value={notePageNum}
                    onChange={(e) =>
                      setNotePageNum(
                        Math.min(
                          Math.max(1, selectedNoteDoc.pageCount),
                          Math.max(1, Number(e.target.value) || 1)
                        )
                      )
                    }
                    className="w-14 h-10 text-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setNotePageNum((p) =>
                        Math.min(Math.max(1, selectedNoteDoc.pageCount), p + 1)
                      )
                    }
                    className="w-10 h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 inline-flex items-center justify-center cursor-pointer"
                  >
                    +
                  </button>
                </div>
              </div>
            )}

            <button
              type="button"
              disabled={!selectedNoteDoc || savingNote}
              onClick={() => void handleConfirmSaveNote()}
              className="w-full min-h-11 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              {savingNote ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <BookmarkCheck className="w-4 h-4" />
              )}
              <span>{isAr ? 'حفظ الملاحظة في المكتبة' : 'Save Note to Library'}</span>
            </button>
          </div>
        )}
      </BottomSheet>

      {/* Conversation History Bottom Sheet (IndexedDB Persisted) */}
      <BottomSheet
        open={historySheetOpen}
        onClose={() => setHistorySheetOpen(false)}
        title={isAr ? 'سجل المحادثات' : 'Conversation History'}
        subtitle={
          isAr
            ? 'جميع محادثاتك السابقة محفوظة محلياً على جهازك'
            : 'All your previous chats are saved locally on your device'
        }
      >
        <div className="space-y-3">
          <button
            type="button"
            disabled={streaming}
            onClick={() => {
              setHistorySheetOpen(false);
              handleStartNewChat();
            }}
            className="w-full min-h-11 px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{isAr ? 'بدء محادثة جديدة' : 'Start New Chat'}</span>
          </button>

          {sortedConversations.length === 0 ? (
            <div className="p-6 text-center rounded-2xl border border-slate-200 dark:border-slate-800 text-sm text-slate-500 dark:text-slate-400">
              {isAr
                ? 'لا توجد محادثات محفوظة بعد. ابدأ بسؤال المساعد الذكي!'
                : 'No saved conversations yet. Start by asking a question!'}
            </div>
          ) : (
            <div className="space-y-2 max-h-80 overflow-y-auto">
              {sortedConversations.map((conv) => {
                const isActive = conversation?.id === conv.id;
                const timeStr = formatConversationTime(conv.updatedAt, isAr);
                return (
                  <div
                    key={conv.id}
                    className={`rounded-2xl border p-2.5 flex items-center gap-2 transition-colors ${
                      isActive
                        ? 'border-sky-500 bg-sky-50/70 dark:bg-sky-950/40'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <button
                      type="button"
                      disabled={streaming}
                      onClick={() => {
                        onSelectConversation(conv.id);
                        setHistorySheetOpen(false);
                      }}
                      className="flex-1 min-w-0 text-start px-1.5 py-1 cursor-pointer"
                    >
                      <p
                        className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate"
                        dir="auto"
                      >
                        {conv.title || (isAr ? 'محادثة بدون عنوان' : 'Untitled chat')}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                        {isAr
                          ? `${conv.messages.length} رسائل`
                          : `${conv.messages.length} messages`}
                        {timeStr ? ` · ${timeStr}` : ''}
                      </p>
                    </button>

                    <button
                      type="button"
                      disabled={streaming}
                      onClick={() => void onClearConversation(conv.id)}
                      aria-label={isAr ? 'حذف المحادثة' : 'Delete conversation'}
                      className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 inline-flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </BottomSheet>

      {/* Fullscreen Image Lightbox */}
      {lightboxImageUrl && typeof document !== 'undefined' && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => {
            revokeScopedMediaUrl(lightboxImageUrl);
            setLightboxImageUrl(null);
          }}
          className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <button
            type="button"
            onClick={() => {
              revokeScopedMediaUrl(lightboxImageUrl);
              setLightboxImageUrl(null);
            }}
            aria-label={isAr ? 'إغلاق' : 'Close'}
            className="fixed top-4 end-4 w-11 h-11 rounded-full bg-white/15 text-white inline-flex items-center justify-center hover:bg-white/25 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={lightboxImageUrl}
            alt="Preview"
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[85vh] rounded-2xl object-contain shadow-2xl"
          />
        </div>,
        document.body
      )}
      {/* Delete Confirmation Dialog (Delete Safety) */}
      {pendingDeleteApproval && typeof document !== 'undefined' && createPortal(
        <div
          role="alertdialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800/70 shadow-2xl p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-100 dark:bg-rose-950/70 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div className="space-y-1 min-w-0">
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {isAr ? 'تأكيد حذف البيانات' : 'Confirm Deletion'}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {isAr
                    ? 'ستؤدي هذه العملية إلى حذف العناصر التالية. يمكنك التراجع عنها لاحقاً بعد التنفيذ.'
                    : 'This action will delete the following items. You can undo it right after execution.'}
                </p>
              </div>
            </div>

            <ul className="max-h-56 overflow-y-auto rounded-xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200/80 dark:border-rose-800/60 p-3 space-y-1.5 text-xs text-rose-950 dark:text-rose-100">
              {pendingDeleteApproval.items.map((item, idx) => (
                <li key={`${item.kind}-${idx}`} className="flex flex-col gap-0.5">
                  <span className="font-semibold">{item.label}</span>
                  {item.detail && (
                    <span className="text-[11px] text-rose-800/80 dark:text-rose-300/80">
                      {item.detail}
                    </span>
                  )}
                </li>
              ))}
            </ul>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  const resolver = pendingDeleteApproval.resolve;
                  setPendingDeleteApproval(null);
                  resolver(false);
                }}
                className="min-h-11 px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                {isAr ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => {
                  const resolver = pendingDeleteApproval.resolve;
                  setPendingDeleteApproval(null);
                  resolver(true);
                }}
                className="min-h-11 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                {isAr ? 'تأكيد الحذف' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
      {/* Lecture Time Conflict Confirmation Dialog */}
      {pendingConflictApproval && typeof document !== 'undefined' && createPortal(
        <div
          role="alertdialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700/70 shadow-2xl p-5 space-y-4">
            <div className="space-y-1">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {isAr ? 'تنبيه: تعارض في أوقات المحاضرات' : 'Warning: Lecture Time Conflict'}
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {isAr
                  ? 'المحاضرات التالية تتداخل مع محاضرات موجودة في نفس اليوم والخطة. هل تريد حفظها رغم التعارض؟'
                  : 'The following lectures overlap with existing ones on the same day and plan. Save anyway?'}
              </p>
            </div>
            <ul className="max-h-56 overflow-y-auto rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 p-3 space-y-2 text-xs text-amber-950 dark:text-amber-100">
              {pendingConflictApproval.conflicts.map((c, idx) => (
                <li key={`${c.candidateSubject}-${idx}`} className="space-y-0.5">
                  <div className="font-bold">
                    {c.candidateSubject}
                    {c.candidateGroup ? ` (${c.candidateGroup})` : ''} — {c.candidateDay} ({c.candidateStart}–{c.candidateEnd})
                  </div>
                  <div className="text-[11px] text-amber-800 dark:text-amber-300">
                    {isAr ? 'يتعارض مع: ' : 'Conflicts with: '}
                    {c.conflictsWith
                      .map((h) => `${h.subjectName}${h.group ? ` (${h.group})` : ''} (${h.startTime}–${h.endTime})`)
                      .join(isAr ? '، ' : ', ')}
                  </div>
                </li>
              ))}
            </ul>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  const resolver = pendingConflictApproval.resolve;
                  setPendingConflictApproval(null);
                  resolver(false);
                }}
                className="min-h-11 px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                {isAr ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => {
                  const resolver = pendingConflictApproval.resolve;
                  setPendingConflictApproval(null);
                  resolver(true);
                }}
                className="min-h-11 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold cursor-pointer"
              >
                {isAr ? 'حفظ رغم التعارض' : 'Save Anyway'}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      <CloudConsentModal
        open={Boolean(pendingUploadConsent)}
        language={settings.language}
        summary={pendingUploadConsent?.summary}
        onAccept={() => {
          const resolver = pendingUploadConsent?.resolve;
          setPendingUploadConsent(null);
          resolver?.(true);
        }}
        onDecline={() => {
          const resolver = pendingUploadConsent?.resolve;
          setPendingUploadConsent(null);
          resolver?.(false);
        }}
      />

      <AiQuotaAndKeySheet
        open={quotaSheetOpen}
        initialView={quotaSheetView}
        language={settings.language}
        quota={aiQuota}
        quotaExceededReason={quotaExceededReason}
        onClose={() => setQuotaSheetOpen(false)}
        onNotify={onNotify}
        onByokChanged={(cfg) => {
          setActiveByok(cfg);
          setQuotaExceededReason(null);
          if (isOnline) {
            void unifiedAiService.fetchQuotaStatus().then((q) => {
              if (q) setAiQuota(q);
            });
          }
        }}
      />
    </div>
  );
};
