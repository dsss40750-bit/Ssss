import { PDFDocument, degrees, rgb } from 'pdf-lib';

export type StrokeToolKind = 'highlighter' | 'pen' | 'line' | 'rect' | 'arrow' | 'eraser';

export interface PdfStrokeLike {
  id: string;
  tool?: Exclude<StrokeToolKind, 'eraser'>;
  color: string;
  width: number;
  opacity: number;
  points: { x: number; y: number }[]; // percentages 0..100
}

export interface PdfOutlineItem {
  id: string;
  title: string;
  page: number;
  level: number;
}

export interface PdfMetadataSummary {
  title?: string;
  author?: string;
  subject?: string;
  creator?: string;
  producer?: string;
  creationDate?: string;
  pageCount: number;
  fileSizeBytes?: number;
}

export interface EmbeddedImagePin {
  pageNumber: number;
  xPct: number;
  yPct: number;
  widthPct?: number;
  bytes: Uint8Array;
  mimeType: string;
}

export function parseHexRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((ch) => ch + ch)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = Number.parseInt(full, 16);
  if (!Number.isFinite(num)) return { r: 0.15, g: 0.39, b: 0.92 };
  return {
    r: ((num >> 16) & 255) / 255,
    g: ((num >> 8) & 255) / 255,
    b: (num & 255) / 255,
  };
}

/**
 * Parses a human-friendly page range string such as "1-3, 5, 8-10" into sorted unique 1-based page numbers.
 */
export function parsePageRangeInput(input: string, maxPages: number): number[] {
  const safeMax = Math.max(0, Math.floor(maxPages));
  if (!safeMax || !input.trim()) return [];
  const result = new Set<number>();
  const normalized = input
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[،؛;]+/g, ',')
    .replace(/[–—−]/g, '-');

  for (const rawPart of normalized.split(',')) {
    const part = rawPart.trim();
    if (!part) continue;
    const rangeMatch = /^(\d+)\s*-\s*(\d+)$/.exec(part);
    if (rangeMatch) {
      const a = Math.max(1, Math.min(safeMax, Number(rangeMatch[1])));
      const b = Math.max(1, Math.min(safeMax, Number(rangeMatch[2])));
      const start = Math.min(a, b);
      const end = Math.max(a, b);
      for (let p = start; p <= end; p += 1) result.add(p);
    } else if (/^\d+$/.test(part)) {
      const p = Number(part);
      if (p >= 1 && p <= safeMax) result.add(p);
    }
  }
  return Array.from(result).sort((a, b) => a - b);
}

/**
 * Converts a normalized visual point (xPct, yPct in 0..100 as displayed on screen with extra rotation)
 * to raw PDF page coordinates (origin bottom-left).
 */
function pctToPdfPoint(
  xPct: number,
  yPct: number,
  pageWidth: number,
  pageHeight: number,
  addedRotationDeg: number
): { x: number; y: number } {
  const u = Math.max(0, Math.min(1, xPct / 100));
  const v = Math.max(0, Math.min(1, yPct / 100));
  const rot = ((addedRotationDeg % 360) + 360) % 360;

  if (rot === 90) {
    return { x: v * pageWidth, y: u * pageHeight };
  }
  if (rot === 180) {
    return { x: (1 - u) * pageWidth, y: v * pageHeight };
  }
  if (rot === 270) {
    return { x: (1 - v) * pageWidth, y: (1 - u) * pageHeight };
  }
  return { x: u * pageWidth, y: (1 - v) * pageHeight };
}

/**
 * Exports a real PDF containing vector annotations (highlighter, pen, lines, rectangles, arrows),
 * optional page rotations, and embedded PNG/JPEG signature/image pins.
 */
async function loadPdfDocumentChecked(rawBytes: Uint8Array): Promise<PDFDocument> {
  try {
    return await PDFDocument.load(rawBytes, { ignoreEncryption: false });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err || '');
    if (/encrypt|password/i.test(msg)) {
      throw new Error('هذا الملف مشفّر أو محمي بكلمة مرور ولا يمكن تعديله أو تصديره مباشرة.');
    }
    throw new Error('تعذّر قراءة بنية ملف الـ PDF للتعديل.');
  }
}

export async function exportAnnotatedPdfBytes(params: {
  rawBytes: Uint8Array;
  strokesByPage: Record<number, PdfStrokeLike[]>;
  globalRotation?: number;
  perPageRotations?: Record<number, number>;
  embeddedImages?: EmbeddedImagePin[];
  onSkippedImage?: (pin: EmbeddedImagePin, reason: string) => void;
}): Promise<Uint8Array> {
  const doc = await loadPdfDocumentChecked(params.rawBytes);
  const pages = doc.getPages();
  const globalRot = params.globalRotation ?? 0;

  for (let i = 0; i < pages.length; i += 1) {
    const pageNum = i + 1;
    const page = pages[i];
    const baseRot = page.getRotation().angle || 0;
    const addedRot = (((params.perPageRotations?.[pageNum] ?? 0) + globalRot) % 360 + 360) % 360;
    const totalRot = (baseRot + addedRot) % 360;
    const { width, height } = page.getSize();

    const strokes = params.strokesByPage[pageNum] || [];
    for (const st of strokes) {
      if (!st.points || st.points.length < 2) continue;
      const { r, g, b } = parseHexRgb(st.color);
      const color = rgb(r, g, b);
      const thickness = Math.max(0.8, (st.width / 4) * (Math.min(width, height) / 100) * 0.9);
      const opacity = Math.max(0.1, Math.min(1, st.opacity ?? 1));
      const tool = st.tool ?? (opacity < 0.7 ? 'highlighter' : 'pen');

      if (tool === 'rect') {
        const p1 = pctToPdfPoint(st.points[0].x, st.points[0].y, width, height, totalRot);
        const last = st.points[st.points.length - 1];
        const p2 = pctToPdfPoint(last.x, last.y, width, height, totalRot);
        const rx = Math.min(p1.x, p2.x);
        const ry = Math.min(p1.y, p2.y);
        const rw = Math.abs(p2.x - p1.x);
        const rh = Math.abs(p2.y - p1.y);
        if (rw > 0.5 && rh > 0.5) {
          page.drawRectangle({
            x: rx,
            y: ry,
            width: rw,
            height: rh,
            borderColor: color,
            borderWidth: Math.max(1, thickness),
            borderOpacity: opacity,
          });
        }
        continue;
      }

      if (tool === 'line' || tool === 'arrow') {
        const start = pctToPdfPoint(st.points[0].x, st.points[0].y, width, height, totalRot);
        const last = st.points[st.points.length - 1];
        const end = pctToPdfPoint(last.x, last.y, width, height, totalRot);
        page.drawLine({
          start,
          end,
          color,
          thickness,
          opacity,
        });
        if (tool === 'arrow') {
          const angle = Math.atan2(end.y - start.y, end.x - start.x);
          const headLen = Math.max(8, thickness * 4.5);
          const a1 = {
            x: end.x - headLen * Math.cos(angle - Math.PI / 6),
            y: end.y - headLen * Math.sin(angle - Math.PI / 6),
          };
          const a2 = {
            x: end.x - headLen * Math.cos(angle + Math.PI / 6),
            y: end.y - headLen * Math.sin(angle + Math.PI / 6),
          };
          page.drawLine({ start: end, end: a1, color, thickness, opacity });
          page.drawLine({ start: end, end: a2, color, thickness, opacity });
        }
        continue;
      }

      // Freehand polyline (highlighter or pen)
      for (let k = 0; k < st.points.length - 1; k += 1) {
        const pStart = pctToPdfPoint(st.points[k].x, st.points[k].y, width, height, totalRot);
        const pEnd = pctToPdfPoint(st.points[k + 1].x, st.points[k + 1].y, width, height, totalRot);
        page.drawLine({
          start: pStart,
          end: pEnd,
          color,
          thickness,
          opacity,
        });
      }
    }

    if (addedRot !== 0) {
      page.setRotation(degrees(totalRot));
    }
  }

  // Embed signature/image stamps
  if (params.embeddedImages && params.embeddedImages.length > 0) {
    for (const imgPin of params.embeddedImages) {
      const idx = imgPin.pageNumber - 1;
      if (idx < 0 || idx >= pages.length) continue;
      const page = pages[idx];
      const { width, height } = page.getSize();
      const totalRot = (((page.getRotation().angle || 0) % 360) + 360) % 360;
      try {
        const isPng = imgPin.mimeType.includes('png');
        const embedded = isPng
          ? await doc.embedPng(imgPin.bytes)
          : await doc.embedJpg(imgPin.bytes);
        const isQuarterTurn = totalRot === 90 || totalRot === 270;
        const refSpan = isQuarterTurn ? height : width;
        const drawW = refSpan * ((imgPin.widthPct ?? 24) / 100);
        const drawH = drawW * (embedded.height / Math.max(1, embedded.width));
        const center = pctToPdfPoint(imgPin.xPct, imgPin.yPct, width, height, totalRot);
        const drawOpts =
          totalRot === 90
            ? { x: center.x + drawH / 2, y: center.y - drawW / 2, rotate: degrees(90) }
            : totalRot === 180
              ? { x: center.x + drawW / 2, y: center.y + drawH / 2, rotate: degrees(180) }
              : totalRot === 270
                ? { x: center.x - drawH / 2, y: center.y + drawW / 2, rotate: degrees(270) }
                : {
                    x: Math.max(4, Math.min(width - drawW - 4, center.x - drawW / 2)),
                    y: Math.max(4, Math.min(height - drawH - 4, center.y - drawH / 2)),
                  };
        page.drawImage(embedded, {
          ...drawOpts,
          width: drawW,
          height: drawH,
        });
      } catch (err) {
        const reason = err instanceof Error ? err.message : 'صيغة صورة غير مدعومة';
        params.onSkippedImage?.(imgPin, reason);
      }
    }
  }

  return await doc.save();
}

export async function extractPagesPdfBytes(
  rawBytes: Uint8Array,
  pageNumbers1Based: number[]
): Promise<Uint8Array> {
  const src = await loadPdfDocumentChecked(rawBytes);
  const total = src.getPageCount();
  const validIndices = pageNumbers1Based
    .map((n) => Math.floor(n) - 1)
    .filter((i) => i >= 0 && i < total);
  if (validIndices.length === 0) {
    throw new Error('لا توجد صفحات صالحة للاستخراج.');
  }
  const dest = await PDFDocument.create();
  const copied = await dest.copyPages(src, validIndices);
  for (const p of copied) dest.addPage(p);
  return await dest.save();
}

export async function mergePdfBytes(
  primaryBytes: Uint8Array,
  secondaryBytes: Uint8Array
): Promise<{ bytes: Uint8Array; totalPages: number }> {
  const merged = await loadPdfDocumentChecked(primaryBytes);
  const second = await loadPdfDocumentChecked(secondaryBytes);
  const indices = second.getPageIndices();
  const copied = await merged.copyPages(second, indices);
  for (const p of copied) merged.addPage(p);
  return {
    bytes: await merged.save(),
    totalPages: merged.getPageCount(),
  };
}

/**
 * Resolves the real PDF outline (Table of Contents) using pdf.js.
 */
export async function loadPdfOutlineItems(pdfDoc: any): Promise<PdfOutlineItem[]> {
  if (!pdfDoc || typeof pdfDoc.getOutline !== 'function') return [];
  try {
    const rawOutline = await pdfDoc.getOutline();
    if (!Array.isArray(rawOutline) || rawOutline.length === 0) return [];
    const items: PdfOutlineItem[] = [];
    let counter = 0;

    const walk = async (nodes: any[], level: number) => {
      for (const node of nodes) {
        if (!node || counter >= 250) break;
        const title = typeof node.title === 'string' ? node.title.trim() : '';
        let pageNum = 1;
        try {
          let dest = node.dest;
          if (typeof dest === 'string') {
            dest = await pdfDoc.getDestination(dest);
          }
          if (Array.isArray(dest) && dest[0]) {
            const pageIdx = await pdfDoc.getPageIndex(dest[0]);
            if (typeof pageIdx === 'number' && pageIdx >= 0) {
              pageNum = pageIdx + 1;
            }
          }
        } catch {
          pageNum = 1;
        }
        if (title) {
          counter += 1;
          items.push({
            id: `out-${counter}-${pageNum}`,
            title,
            page: pageNum,
            level: Math.min(3, level),
          });
        }
        if (Array.isArray(node.items) && node.items.length > 0) {
          await walk(node.items, level + 1);
        }
      }
    };

    await walk(rawOutline, 0);
    return items;
  } catch {
    return [];
  }
}

export async function loadPdfMetadataSummary(
  pdfDoc: any,
  pageCount: number,
  fileSizeBytes?: number
): Promise<PdfMetadataSummary> {
  const base: PdfMetadataSummary = { pageCount, fileSizeBytes };
  if (!pdfDoc || typeof pdfDoc.getMetadata !== 'function') return base;
  try {
    const meta = await pdfDoc.getMetadata();
    const info = (meta?.info || {}) as Record<string, unknown>;
    return {
      ...base,
      title: typeof info.Title === 'string' && info.Title.trim() ? info.Title.trim() : undefined,
      author: typeof info.Author === 'string' && info.Author.trim() ? info.Author.trim() : undefined,
      subject: typeof info.Subject === 'string' && info.Subject.trim() ? info.Subject.trim() : undefined,
      creator: typeof info.Creator === 'string' && info.Creator.trim() ? info.Creator.trim() : undefined,
      producer: typeof info.Producer === 'string' && info.Producer.trim() ? info.Producer.trim() : undefined,
      creationDate:
        typeof info.CreationDate === 'string' && info.CreationDate.trim()
          ? info.CreationDate.replace(/^D:/, '').slice(0, 8)
          : undefined,
    };
  } catch {
    return base;
  }
}

/**
 * Extracts text across multiple pages for full-document Word / TXT export.
 */
export async function extractFullDocumentText(
  pdfDoc: any,
  numPages: number,
  maxPages = 120
): Promise<Array<{ page: number; text: string }>> {
  if (!pdfDoc || numPages <= 0) return [];
  const limit = Math.min(numPages, maxPages);
  const pages: Array<{ page: number; text: string }> = [];
  for (let p = 1; p <= limit; p += 1) {
    try {
      const page = await pdfDoc.getPage(p);
      const textContent = await page.getTextContent();
      let out = '';
      for (const item of textContent.items as any[]) {
        if (!item?.str) continue;
        out += item.str;
        out += item.hasEOL ? '\n' : ' ';
      }
      const cleaned = out.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
      pages.push({ page: p, text: cleaned });
    } catch {
      pages.push({ page: p, text: '' });
    }
  }
  return pages;
}

/**
 * Computes minimum distance from point (px, py) to segment (ax, ay)-(bx, by).
 */
export function distanceToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

export function hitTestStroke(
  stroke: PdfStrokeLike,
  px: number,
  py: number,
  tolerancePct = 3.2
): boolean {
  const pts = stroke.points;
  if (!pts || pts.length === 0) return false;
  if (pts.length === 1) {
    return Math.hypot(px - pts[0].x, py - pts[0].y) <= tolerancePct;
  }
  const tol = Math.max(tolerancePct, stroke.width / 4);
  if (stroke.tool === 'rect') {
    const p1 = pts[0];
    const p2 = pts[pts.length - 1];
    const x1 = Math.min(p1.x, p2.x);
    const x2 = Math.max(p1.x, p2.x);
    const y1 = Math.min(p1.y, p2.y);
    const y2 = Math.max(p1.y, p2.y);
    return (
      distanceToSegment(px, py, x1, y1, x2, y1) <= tol ||
      distanceToSegment(px, py, x2, y1, x2, y2) <= tol ||
      distanceToSegment(px, py, x2, y2, x1, y2) <= tol ||
      distanceToSegment(px, py, x1, y2, x1, y1) <= tol
    );
  }
  if (stroke.tool === 'line' || stroke.tool === 'arrow') {
    return distanceToSegment(px, py, pts[0].x, pts[0].y, pts[pts.length - 1].x, pts[pts.length - 1].y) <= tol;
  }
  for (let i = 0; i < pts.length - 1; i += 1) {
    if (distanceToSegment(px, py, pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y) <= tol) {
      return true;
    }
  }
  return false;
}
