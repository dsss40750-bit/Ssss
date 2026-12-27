import type { Annotation, AnnotationKind } from '../contract/types.ts';
import type { LensTranslationData } from './pdfLensLayout.ts';

export type UnifiedPdfPinKind =
  | 'stamp'
  | 'note'
  | 'voice'
  | 'image'
  | 'video'
  | 'file'
  | 'translation'
  | 'ai'
  | 'calc';

export interface UnifiedPdfPinItem {
  id: string;
  pageNumber: number;
  xPct: number; // 0..100
  yPct: number; // 0..100
  kind: UnifiedPdfPinKind;
  label: string;
  content?: string;
  mediaId?: string;
  fileName?: string;
  fileMime?: string;
  sizeBytes?: number;
  durationSec?: number;
  width?: number;
  height?: number;
  fileDataUrl?: string;
  lensData?: LensTranslationData;
  createdAt: number;
}

const VALID_PIN_KINDS: ReadonlySet<string> = new Set([
  'stamp',
  'note',
  'voice',
  'image',
  'video',
  'file',
  'translation',
  'ai',
  'calc',
]);

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

export function pinKindToAnnotationKind(kind: UnifiedPdfPinKind): AnnotationKind {
  switch (kind) {
    case 'calc':
      return 'calc';
    case 'voice':
      return 'audio';
    case 'image':
      return 'image';
    case 'video':
      return 'video';
    case 'file':
      return 'file';
    case 'translation':
      return 'translation';
    case 'stamp':
    case 'ai':
    case 'note':
    default:
      return 'note';
  }
}

export function annotationKindToPinKind(
  kind: AnnotationKind,
  payloadPinKind?: unknown
): UnifiedPdfPinKind {
  if (typeof payloadPinKind === 'string' && VALID_PIN_KINDS.has(payloadPinKind)) {
    return payloadPinKind as UnifiedPdfPinKind;
  }
  switch (kind) {
    case 'calc':
    case 'formula':
      return 'calc';
    case 'audio':
      return 'voice';
    case 'image':
      return 'image';
    case 'video':
      return 'video';
    case 'file':
      return 'file';
    case 'translation':
      return 'translation';
    case 'question':
      return 'stamp';
    default:
      return 'note';
  }
}

export function annotationToPdfPin(ann: Annotation): UnifiedPdfPinItem {
  const payload = ann.payload && typeof ann.payload === 'object' ? ann.payload : {};
  const kind = annotationKindToPinKind(ann.kind, payload.pinKind);
  const createdMs = Date.parse(ann.createdAt);
  const rawXPct = Number.isFinite(ann.x) ? ann.x * 100 : 50;
  const rawYPct = Number.isFinite(ann.y) ? ann.y * 100 : 45;

  const pin: UnifiedPdfPinItem = {
    id: ann.id,
    pageNumber: Math.max(1, Math.round(ann.page || 1)),
    xPct: clamp(rawXPct, 0, 100),
    yPct: clamp(rawYPct, 0, 100),
    kind,
    label: (ann.title || '').trim() || (kind === 'calc' ? 'حساب' : 'ملاحظة'),
    content: ann.body || undefined,
    createdAt: Number.isFinite(createdMs) ? createdMs : Date.now(),
  };

  if (typeof payload.mediaId === 'string' && payload.mediaId) pin.mediaId = payload.mediaId;
  if (typeof payload.fileName === 'string' && payload.fileName) pin.fileName = payload.fileName;
  if (typeof payload.fileMime === 'string' && payload.fileMime) pin.fileMime = payload.fileMime;
  if (typeof payload.sizeBytes === 'number' && Number.isFinite(payload.sizeBytes)) {
    pin.sizeBytes = payload.sizeBytes;
  }
  if (typeof payload.durationSec === 'number' && Number.isFinite(payload.durationSec)) {
    pin.durationSec = payload.durationSec;
  }
  if (typeof payload.width === 'number' && Number.isFinite(payload.width)) {
    pin.width = payload.width;
  }
  if (typeof payload.height === 'number' && Number.isFinite(payload.height)) {
    pin.height = payload.height;
  }
  if (typeof payload.fileDataUrl === 'string' && payload.fileDataUrl) {
    pin.fileDataUrl = payload.fileDataUrl;
  }
  if (
    payload.lensData &&
    typeof payload.lensData === 'object' &&
    Array.isArray((payload.lensData as LensTranslationData).blocks)
  ) {
    pin.lensData = payload.lensData as LensTranslationData;
  }

  return pin;
}

export function pdfPinToAnnotationInput(
  pin: UnifiedPdfPinItem,
  documentId: string,
  options?: { markAsLegacyId?: string }
): Omit<Annotation, 'createdAt' | 'updatedAt' | 'deviceId' | 'rev' | 'deletedAt'> {
  const payload: Record<string, unknown> = {
    source: 'pdf_reader',
    pinKind: pin.kind,
  };
  if (options?.markAsLegacyId) payload.legacyPinId = options.markAsLegacyId;
  if (pin.mediaId) payload.mediaId = pin.mediaId;
  if (pin.fileName) payload.fileName = pin.fileName;
  if (pin.fileMime) payload.fileMime = pin.fileMime;
  if (typeof pin.sizeBytes === 'number') payload.sizeBytes = pin.sizeBytes;
  if (typeof pin.durationSec === 'number') payload.durationSec = pin.durationSec;
  if (typeof pin.width === 'number') payload.width = pin.width;
  if (typeof pin.height === 'number') payload.height = pin.height;
  if (pin.fileDataUrl) payload.fileDataUrl = pin.fileDataUrl;
  if (pin.lensData) payload.lensData = pin.lensData;

  const colorByKind: Record<UnifiedPdfPinKind, string> = {
    stamp: '#d97706',
    note: '#0284c7',
    voice: '#059669',
    image: '#7c3aed',
    video: '#dc2626',
    file: '#475569',
    translation: '#0d9488',
    ai: '#2563eb',
    calc: '#0284c7',
  };

  return {
    id: pin.id,
    documentId,
    page: Math.max(1, Math.round(pin.pageNumber || 1)),
    kind: pinKindToAnnotationKind(pin.kind),
    x: clamp(pin.xPct / 100, 0, 1),
    y: clamp(pin.yPct / 100, 0, 1),
    w: 0.05,
    h: 0.05,
    rects: [],
    color: colorByKind[pin.kind] || '#0284c7',
    title: pin.label || '',
    body: pin.content || '',
    locked: false,
    payload,
  };
}

/**
 * Compute legacy PDF pins that do not yet exist in smax_local_db annotations
 * (checking both active and soft-deleted records so deleted pins are never resurrected).
 */
export function findUnmigratedLegacyPins(
  legacyPins: UnifiedPdfPinItem[],
  existingAllAnnotationsForDoc: Annotation[]
): UnifiedPdfPinItem[] {
  const existingIds = new Set<string>();
  const existingLegacyIds = new Set<string>();

  for (const ann of existingAllAnnotationsForDoc) {
    existingIds.add(ann.id);
    const legacyId = ann.payload?.legacyPinId;
    if (typeof legacyId === 'string' && legacyId) {
      existingLegacyIds.add(legacyId);
    }
  }

  return legacyPins.filter((pin) => {
    if (!pin || typeof pin.id !== 'string' || !pin.id.trim()) return false;
    return !existingIds.has(pin.id) && !existingLegacyIds.has(pin.id);
  });
}

export function sortPdfPins(pins: UnifiedPdfPinItem[]): UnifiedPdfPinItem[] {
  return [...pins].sort((a, b) => {
    if (a.pageNumber !== b.pageNumber) return a.pageNumber - b.pageNumber;
    return (a.createdAt || 0) - (b.createdAt || 0);
  });
}
