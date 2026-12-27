import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { Annotation } from '../contract/types.ts';
import { formatPdfTextItemsToLines, type PdfTextLikeItem } from './pdfRelevance.ts';

export { formatPdfTextItemsToLines };

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface PdfInspectionResult {
  valid: boolean;
  isPasswordProtected: boolean;
  pageCount: number;
  pagesText: Array<{ page: number; text: string }>;
  error?: string;
}

/**
 * Reads a File into a real ArrayBuffer with FileReader fallback for mobile browsers/WebViews.
 */
export async function readFileAsArrayBuffer(file: File): Promise<ArrayBuffer> {
  if (typeof file.arrayBuffer === 'function') {
    try {
      return await file.arrayBuffer();
    } catch {
      // Fallback to FileReader for mobile content:// URIs or restricted WebViews
    }
  }
  return new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        resolve(reader.result);
      } else {
        reject(new Error('Invalid ArrayBuffer result'));
      }
    };
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read file'));
    reader.readAsArrayBuffer(file);
  });
}

/**
 * Finds the %PDF- header offset within the first 2048 bytes (ISO 32000-1 §7.5.2).
 */
export function findPdfHeaderOffset(buffer: ArrayBuffer): number {
  const maxScan = Math.min(2048, buffer.byteLength);
  if (maxScan < 5) return -1;
  const bytes = new Uint8Array(buffer, 0, maxScan);
  for (let i = 0; i <= maxScan - 5; i++) {
    if (
      bytes[i] === 0x25 &&
      bytes[i + 1] === 0x50 &&
      bytes[i + 2] === 0x44 &&
      bytes[i + 3] === 0x46 &&
      bytes[i + 4] === 0x2d
    ) {
      return i;
    }
  }
  return -1;
}

/**
 * Verifies the %PDF magic header (SH-04).
 */
export function verifyPdfMagicHeader(buffer: ArrayBuffer): boolean {
  return findPdfHeaderOffset(buffer) >= 0;
}

/**
 * Returns a clean Uint8Array starting directly at %PDF- so pdf.js handles files with leading BOM/whitespace.
 */
function toPdfDataBytes(buffer: ArrayBuffer): Uint8Array {
  const offset = findPdfHeaderOffset(buffer);
  const cleanSlice = offset > 0 ? buffer.slice(offset) : buffer.slice(0);
  return new Uint8Array(cleanSlice);
}

function buildDocumentInit(buffer: ArrayBuffer) {
  return {
    data: toPdfDataBytes(buffer),
    cMapUrl: '/pdfjs/cmaps/',
    cMapPacked: true,
    standardFontDataUrl: '/pdfjs/standard_fonts/',
    wasmUrl: '/pdfjs/wasm/',
    useSystemFonts: false,
  };
}

/**
 * Computes lowercase SHA-256 hex digest of file bytes (Contract §1.3),
 * with a deterministic fingerprint fallback when crypto.subtle is unavailable.
 */
export async function computeContentHash(buffer: ArrayBuffer): Promise<string> {
  if (typeof globalThis.crypto?.subtle?.digest === 'function') {
    try {
      const digest = await globalThis.crypto.subtle.digest('SHA-256', buffer);
      const bytes = new Uint8Array(digest);
      return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    } catch {
      // Fallback to deterministic fingerprint if subtle.digest throws
    }
  }
  const bytes = new Uint8Array(buffer);
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < bytes.length; i++) {
    h1 ^= bytes[i];
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= bytes[i] ^ (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return `fp1:${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}-${bytes.byteLength.toString(16)}`;
}

/**
 * Fast inspection on upload: verifies %PDF- header, detects password protection, and reads numPages
 * without blocking on extracting text from all pages.
 */
export async function inspectPdfQuick(buffer: ArrayBuffer): Promise<{
  valid: boolean;
  isPasswordProtected: boolean;
  pageCount: number;
  error?: string;
}> {
  if (!verifyPdfMagicHeader(buffer)) {
    return {
      valid: false,
      isPasswordProtected: false,
      pageCount: 0,
      error: 'الملف لا يحمل توقيع %PDF- الصالح.',
    };
  }

  let loadingTask: ReturnType<typeof pdfjsLib.getDocument> | null = null;
  try {
    loadingTask = pdfjsLib.getDocument(buildDocumentInit(buffer));
    const pdf = await loadingTask.promise;
    const pageCount = pdf.numPages || 1;
    await loadingTask.destroy();
    return { valid: true, isPasswordProtected: false, pageCount };
  } catch (err) {
    if (loadingTask) {
      void loadingTask.destroy().catch(() => {});
    }
    const name =
      err && typeof err === 'object' && 'name' in err ? String((err as { name: string }).name) : '';
    if (name === 'PasswordException') {
      return {
        valid: true,
        isPasswordProtected: true,
        pageCount: 0,
        error: 'المستند محمي بكلمة مرور.',
      };
    }
    return {
      valid: false,
      isPasswordProtected: false,
      pageCount: 0,
      error: 'تعذر تحليل بنية ملف PDF.',
    };
  }
}

/**
 * Extracts text from a single 1-based page on an already-loaded PDFDocumentProxy.
 */
export async function extractPageTextFromProxy(
  pdf: PDFDocumentProxy,
  pageNumber: number
): Promise<string> {
  const clamped = Math.max(1, Math.min(pdf.numPages || 1, pageNumber));
  const page = await pdf.getPage(clamped);
  const content = await page.getTextContent();
  return formatPdfTextItemsToLines(content.items as ReadonlyArray<PdfTextLikeItem>);
}

/**
 * Extracts text from a single 1-based page directly from local PDF bytes.
 */
export async function extractSinglePageTextFromBuffer(
  buffer: ArrayBuffer,
  pageNumber: number
): Promise<{ pageCount: number; text: string }> {
  const loadingTask = createPdfLoadingTask(buffer);
  try {
    const pdf = await loadingTask.promise;
    const text = await extractPageTextFromProxy(pdf, pageNumber);
    const pageCount = pdf.numPages || 1;
    await loadingTask.destroy();
    return { pageCount, text };
  } catch (err) {
    await loadingTask.destroy().catch(() => {});
    throw err;
  }
}

/**
 * Extracts 1-based page text from an already-loaded PDFDocumentProxy.
 */
export async function extractTextFromProxy(
  pdf: PDFDocumentProxy,
  shouldCancel?: () => boolean
): Promise<Array<{ page: number; text: string }>> {
  const pagesText: Array<{ page: number; text: string }> = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    if (shouldCancel?.()) break;
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    pagesText.push({
      page: i,
      text: formatPdfTextItemsToLines(content.items as ReadonlyArray<PdfTextLikeItem>),
    });
  }
  return pagesText;
}

/**
 * Loads a PDF with pdfjs-dist, detects password protection, and extracts 1-based page texts.
 */
export async function inspectPdfDocument(buffer: ArrayBuffer): Promise<PdfInspectionResult> {
  if (!verifyPdfMagicHeader(buffer)) {
    return {
      valid: false,
      isPasswordProtected: false,
      pageCount: 0,
      pagesText: [],
      error: 'الملف لا يحمل توقيع %PDF- الصالح.',
    };
  }

  try {
    const loadingTask = pdfjsLib.getDocument(buildDocumentInit(buffer));
    const pdf = await loadingTask.promise;
    const pagesText = await extractTextFromProxy(pdf);
    await loadingTask.destroy();
    return {
      valid: true,
      isPasswordProtected: false,
      pageCount: pagesText.length,
      pagesText,
    };
  } catch (err) {
    const name =
      err && typeof err === 'object' && 'name' in err ? String((err as { name: string }).name) : '';
    if (name === 'PasswordException') {
      return {
        valid: true,
        isPasswordProtected: true,
        pageCount: 0,
        pagesText: [],
        error: 'المستند محمي بكلمة مرور.',
      };
    }
    return {
      valid: false,
      isPasswordProtected: false,
      pageCount: 0,
      pagesText: [],
      error: 'تعذر تحليل بنية ملف PDF.',
    };
  }
}

export function createPdfLoadingTask(buffer: ArrayBuffer) {
  return pdfjsLib.getDocument(buildDocumentInit(buffer));
}

export async function loadPdfProxyWithCleanup(buffer: ArrayBuffer): Promise<{
  pdf: Awaited<ReturnType<typeof createPdfLoadingTask>['promise']>;
  destroy: () => Promise<void>;
}> {
  const loadingTask = createPdfLoadingTask(buffer);
  const pdf = await loadingTask.promise;
  return {
    pdf,
    destroy: async () => {
      try {
        await loadingTask.destroy();
      } catch {
        // ignore cleanup error
      }
    },
  };
}

export async function loadPdfProxy(buffer: ArrayBuffer) {
  const loadingTask = createPdfLoadingTask(buffer);
  return loadingTask.promise;
}

const coverThumbnailCache = new Map<string, string>();

/**
 * Renders page 1 of a PDF buffer into a compact JPEG data URL for book-cover thumbnails.
 */
export async function renderPdfCoverThumbnail(
  contentHash: string,
  buffer: ArrayBuffer,
  targetWidth = 220
): Promise<string | null> {
  const cached = coverThumbnailCache.get(contentHash);
  if (cached) return cached;

  let loadingTask: ReturnType<typeof pdfjsLib.getDocument> | null = null;
  try {
    loadingTask = createPdfLoadingTask(buffer);
    const pdf = await loadingTask.promise;
    const page = await pdf.getPage(1);
    const baseViewport = page.getViewport({ scale: 1 });
    const scale = Math.max(0.25, Math.min(2, targetWidth / Math.max(1, baseViewport.width)));
    const viewport = page.getViewport({ scale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      await loadingTask.destroy();
      return null;
    }

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport, canvas }).promise;

    const dataUrl = canvas.toDataURL('image/jpeg', 0.84);
    coverThumbnailCache.set(contentHash, dataUrl);
    await loadingTask.destroy();
    return dataUrl;
  } catch {
    if (loadingTask) {
      void loadingTask.destroy().catch(() => {});
    }
    return null;
  }
}

/**
 * Exports a copy of the PDF with normalized annotations drawn onto pages (RD-15).
 */
export async function exportAnnotatedPdf(
  originalBytes: ArrayBuffer,
  annotations: Annotation[]
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(originalBytes);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pages = doc.getPages();

  for (const ann of annotations) {
    if (ann.deletedAt) continue;
    const pageIdx = ann.page - 1;
    if (pageIdx < 0 || pageIdx >= pages.length) continue;
    const page = pages[pageIdx];
    const { width, height } = page.getSize();

    // Draw rects if present (highlights / underlines / strikes)
    if (ann.rects && ann.rects.length > 0) {
      for (const r of ann.rects) {
        const rx = r.x * width;
        const rw = r.w * width;
        const rh = r.h * height;
        const ry = height - (r.y * height + rh);

        if (ann.kind === 'underline') {
          page.drawLine({
            start: { x: rx, y: ry },
            end: { x: rx + rw, y: ry },
            thickness: 1.5,
            color: rgb(0.05, 0.45, 0.85),
          });
        } else if (ann.kind === 'strike') {
          page.drawLine({
            start: { x: rx, y: ry + rh / 2 },
            end: { x: rx + rw, y: ry + rh / 2 },
            thickness: 1.5,
            color: rgb(0.85, 0.15, 0.2),
          });
        } else {
          page.drawRectangle({
            x: rx,
            y: ry,
            width: rw,
            height: rh,
            color: rgb(0.98, 0.85, 0.25),
            opacity: 0.35,
          });
        }
      }
    } else {
      const px = Math.max(20, Math.min(width - 140, ann.x * width));
      const py = Math.max(24, Math.min(height - 30, height - ann.y * height));
      page.drawRectangle({
        x: px - 4,
        y: py - 14,
        width: 132,
        height: 20,
        color: rgb(0.95, 0.97, 1),
        borderColor: rgb(0.1, 0.45, 0.85),
        borderWidth: 0.8,
      });
      const safeLabel = (ann.title || ann.kind).replace(/[^\x20-\x7E]/g, '').slice(0, 22) || ann.kind;
      page.drawText(`[${ann.kind}] ${safeLabel}`, {
        x: px,
        y: py - 8,
        size: 8.5,
        font,
        color: rgb(0.08, 0.2, 0.4),
      });
    }
  }

  return doc.save();
}
