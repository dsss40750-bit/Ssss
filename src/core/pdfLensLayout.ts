import type { ScientificTermChip } from './scientificTermGuard.ts';

export interface LensOverlayBlock {
  xPct: number; // 0..100
  yPct: number; // 0..100
  wPct: number; // 0..100
  hPct: number; // 0..100
  fontSizePct?: number; // font height as % of page height
  original: string;
  translated: string;
  dir?: 'rtl' | 'ltr';
  glossaryTerms?: ScientificTermChip[];
}

export interface LensRectPct {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface LensTranslationData {
  scope: 'page' | 'region';
  rectPct?: LensRectPct;
  blocks: LensOverlayBlock[];
  targetLang: 'ar' | 'en';
  engine: 'online' | 'offline';
  provider: string;
  fullText?: string;
  translatedText?: string;
}

export interface RawPdfTextItem {
  str?: string;
  transform?: number[];
  width?: number;
  height?: number;
  hasEOL?: boolean;
}

export interface PdfViewportLike {
  width: number;
  height: number;
  transform: number[];
}

export interface PdfLayoutLineBlock {
  xPct: number;
  yPct: number;
  wPct: number;
  hPct: number;
  fontSizePct: number;
  text: string;
}

export const TRANSLATION_STICKER_CORNER = {
  xPct: 92,
  yPct: 4.5,
} as const;

export const TRANSLATE_ENGINE_PREF_KEY = 'smax_translate_engine_v1';
export const TRANSLATE_LANG_PREF_KEY = 'smax_translate_target_lang_v1';
export const TRANSLATE_PREFS_EVENT = 'smax-translate-prefs-updated';

export type TranslateEnginePref = 'ai' | 'offline';

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

export function multiplyAffine(m1: number[], m2: number[]): number[] {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
  ];
}

export function readTranslateEnginePref(): TranslateEnginePref {
  try {
    if (typeof localStorage === 'undefined') return 'ai';
    return localStorage.getItem(TRANSLATE_ENGINE_PREF_KEY) === 'offline' ? 'offline' : 'ai';
  } catch {
    return 'ai';
  }
}

export function writeTranslateEnginePref(engine: TranslateEnginePref): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(TRANSLATE_ENGINE_PREF_KEY, engine);
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event(TRANSLATE_PREFS_EVENT));
    }
  } catch {
    // ignore storage quota errors
  }
}

export function readTranslateTargetLangPref(): 'ar' | 'en' {
  try {
    if (typeof localStorage === 'undefined') return 'ar';
    return localStorage.getItem(TRANSLATE_LANG_PREF_KEY) === 'en' ? 'en' : 'ar';
  } catch {
    return 'ar';
  }
}

export function writeTranslateTargetLangPref(lang: 'ar' | 'en'): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(TRANSLATE_LANG_PREF_KEY, lang);
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event(TRANSLATE_PREFS_EVENT));
    }
  } catch {
    // ignore storage quota errors
  }
}

interface ProjectedFragment {
  left: number;
  right: number;
  top: number;
  bottom: number;
  midY: number;
  fontSize: number;
  text: string;
}

function projectRawItem(
  item: RawPdfTextItem,
  vw: number,
  vh: number,
  vt: number[]
): ProjectedFragment | null {
  const raw = typeof item?.str === 'string' ? item.str : '';
  const text = raw.replace(/\s+/g, ' ').trim();
  if (!text) return null;
  if (!Array.isArray(item.transform) || item.transform.length < 6) return null;

  const tx = multiplyAffine(vt, item.transform);
  // Baseline direction unit vector along (tx[0], tx[1]) and ascent unit vector along (tx[2], tx[3])
  const xBasisLen = Math.hypot(tx[0], tx[1]);
  const yBasisLen = Math.hypot(tx[2], tx[3]);
  const fontHeight = Math.max(5, yBasisLen || xBasisLen || item.height || 10);
  const rawItemWidth = Math.abs((item.width || 0) * Math.hypot(vt[0], vt[1]));
  const itemWidth = Math.max(
    fontHeight * Math.min(0.45, 0.35 * text.length),
    rawItemWidth || 0
  );

  const bx = xBasisLen > 1e-4 ? tx[0] / xBasisLen : 1;
  const by = xBasisLen > 1e-4 ? tx[1] / xBasisLen : 0;
  const ax = yBasisLen > 1e-4 ? tx[2] / yBasisLen : 0;
  const ay = yBasisLen > 1e-4 ? tx[3] / yBasisLen : -1;

  // True 4-corner affine projection handles 0°, 90°, 180°, 270°, and skewed text accurately
  const baseX = tx[4];
  const baseY = tx[5];
  const ascent = fontHeight * 0.85;
  const descent = -fontHeight * 0.18;
  const corners = [
    [baseX + ax * descent, baseY + ay * descent],
    [baseX + bx * itemWidth + ax * descent, baseY + by * itemWidth + ay * descent],
    [baseX + ax * ascent, baseY + ay * ascent],
    [baseX + bx * itemWidth + ax * ascent, baseY + by * itemWidth + ay * ascent],
  ];

  const minCornerX = Math.min(...corners.map((c) => c[0]));
  const maxCornerX = Math.max(...corners.map((c) => c[0]));
  const minCornerY = Math.min(...corners.map((c) => c[1]));
  const maxCornerY = Math.max(...corners.map((c) => c[1]));

  const left = clamp(minCornerX, 0, vw);
  const right = clamp(Math.max(left + 2, maxCornerX), 0, vw);
  const top = clamp(minCornerY, 0, vh);
  const bottom = clamp(Math.max(top + 2, maxCornerY), 0, vh);

  return {
    left,
    right,
    top,
    bottom,
    midY: (top + bottom) / 2,
    fontSize: fontHeight,
    text,
  };
}

/**
 * Strictly filter RAW PDF.js text items to ONLY the text actually inside the user's
 * drawn selection rectangle (zero padding, proportional character slicing for wide items).
 * Prevents grabbing adjacent lines or words slightly outside the borders.
 */
export function filterRawPdfTextItemsInRect(
  items: RawPdfTextItem[],
  viewport: PdfViewportLike,
  rectPct: LensRectPct
): RawPdfTextItem[] {
  const vw = Math.max(1, viewport.width || 1);
  const vh = Math.max(1, viewport.height || 1);
  const vt =
    Array.isArray(viewport.transform) && viewport.transform.length >= 6
      ? viewport.transform
      : [1, 0, 0, -1, 0, vh];

  const minX = (Math.min(rectPct.x1, rectPct.x2) / 100) * vw;
  const maxX = (Math.max(rectPct.x1, rectPct.x2) / 100) * vw;
  const minY = (Math.min(rectPct.y1, rectPct.y2) / 100) * vh;
  const maxY = (Math.max(rectPct.y1, rectPct.y2) / 100) * vh;

  const out: RawPdfTextItem[] = [];

  for (const item of items) {
    const frag = projectRawItem(item, vw, vh, vt);
    if (!frag) continue;

    // Vertical containment with gentle font-scaled tolerance so top/bottom lines inside the drawn box aren't dropped
    const vPad = Math.min(4, frag.fontSize * 0.22);
    if (frag.midY < minY - vPad || frag.midY > maxY + vPad) continue;

    const fragWidth = Math.max(1, frag.right - frag.left);
    const overlapLeft = Math.max(frag.left, minX);
    const overlapRight = Math.min(frag.right, maxX);
    const overlapWidth = overlapRight - overlapLeft;

    if (overlapWidth <= 0) continue;

    const rawStr = typeof item.str === 'string' ? item.str : '';
    const wordCount = rawStr.trim().split(/\s+/).filter(Boolean).length;

    // Keep whole tokens intact when substantially inside (prevents proportional-font slicing from chopping off words)
    if (
      overlapWidth >= fragWidth * 0.72 ||
      (wordCount <= 2 && overlapWidth >= fragWidth * 0.45)
    ) {
      out.push(item);
      continue;
    }

    // Partially crossed by box left/right border: slice ONLY the words/chars inside the box
    const str = rawStr;
    const chars = str.length;
    if (chars < 2) {
      if ((frag.left + frag.right) / 2 >= minX && (frag.left + frag.right) / 2 <= maxX) {
        out.push(item);
      }
      continue;
    }

    // Guard RTL strings (Arabic/Hebrew) from being sliced at the wrong visual end
    const hasRtl = /[\u0590-\u08FF]/.test(str);
    if (hasRtl) {
      if (overlapWidth >= fragWidth * 0.4) {
        out.push(item);
      }
      continue;
    }

    const startRatio = clamp((overlapLeft - frag.left) / fragWidth, 0, 1);
    const endRatio = clamp((overlapRight - frag.left) / fragWidth, 0, 1);

    let rawStart = Math.floor(startRatio * chars);
    let rawEnd = Math.ceil(endRatio * chars);

    // Snap slice boundaries to word boundaries so words aren't chopped mid-letter
    if (rawStart > 0 && rawStart < chars && !/\s/.test(str[rawStart]) && !/\s/.test(str[rawStart - 1])) {
      const prevSpace = str.lastIndexOf(' ', rawStart - 1);
      const nextSpace = str.indexOf(' ', rawStart);
      if (prevSpace !== -1 && rawStart - prevSpace <= 3) {
        rawStart = prevSpace + 1;
      } else if (nextSpace !== -1 && nextSpace < rawEnd) {
        rawStart = nextSpace + 1;
      }
    }
    if (rawEnd > 0 && rawEnd < chars && !/\s/.test(str[rawEnd]) && !/\s/.test(str[rawEnd - 1])) {
      const nextSpace = str.indexOf(' ', rawEnd);
      const prevSpace = str.lastIndexOf(' ', rawEnd - 1);
      if (nextSpace !== -1 && nextSpace - rawEnd <= 3) {
        rawEnd = nextSpace;
      } else if (prevSpace !== -1 && prevSpace > rawStart) {
        rawEnd = prevSpace;
      }
    }

    const sliced = str.slice(rawStart, rawEnd).trim();
    if (!sliced || !/[\p{L}\p{N}]/u.test(sliced)) continue;

    // Estimate new transform origin shifted cleanly to the snapped start character
    const tx = multiplyAffine(vt, item.transform!);
    const snappedDx = (rawStart / chars) * fragWidth;
    const snappedWidth = Math.max(2, ((rawEnd - rawStart) / chars) * fragWidth);
    const scaleX = Math.hypot(vt[0], vt[1]) || 1;
    const newTransform = [...item.transform!];
    // Adjust only for standard unrotated horizontal PDF transform
    if (Math.abs(tx[1]) < 0.05 && tx[0] > 0) {
      newTransform[4] = item.transform![4] + snappedDx / scaleX;
    }

    out.push({
      ...item,
      str: sliced,
      width: Math.max(2, snappedWidth / scaleX),
      transform: newTransform,
    });
  }

  return out;
}

/**
 * Prevent any two horizontally-overlapping blocks from colliding vertically.
 */
export function resolveVerticalBlockOverlaps(blocks: PdfLayoutLineBlock[]): PdfLayoutLineBlock[] {
  if (blocks.length <= 1) return blocks;
  const sorted = blocks
    .map((b) => ({ ...b }))
    .sort((a, b) => (Math.abs(a.yPct - b.yPct) > 0.3 ? a.yPct - b.yPct : a.xPct - b.xPct));

  const minGapPct = 0.25;
  for (let i = 0; i < sorted.length; i += 1) {
    const curr = sorted[i];
    for (let j = i + 1; j < sorted.length; j += 1) {
      const next = sorted[j];
      const horizOverlap =
        Math.min(curr.xPct + curr.wPct, next.xPct + next.wPct) - Math.max(curr.xPct, next.xPct);
      if (horizOverlap <= 1.2) continue;

      const currBottom = curr.yPct + curr.hPct;
      if (currBottom + minGapPct > next.yPct && next.yPct > curr.yPct) {
        const maxCurrH = Math.max(1.1, next.yPct - curr.yPct - minGapPct);
        curr.hPct = Math.min(curr.hPct, maxCurrH);
      }
    }
  }
  return sorted;
}

function looksLikeSectionHeadingLine(text: string): boolean {
  const t = text.trim();
  if (!t || t.length > 88) return false;
  if (/^(?:Figure|Fig\.|Table|Eq\.|Chapter|Section|Appendix|Part|الفصل|المبحث|الشكل|الجدول|الملحق)\s*\d/i.test(t)) {
    return true;
  }
  // Numbered subsections like "4.1 Net Force and Acceleration" or "2.3.1 Overview"
  if (/^\d+(?:\.\d+)+\.?\s+[^.!?؟۔]+$/.test(t) && t.length <= 78) {
    return true;
  }
  // Short column or topic labels without sentence-ending punctuation
  if (/^(?:Left|Right)\s+Column\s*:/i.test(t) && !/[.!?؟۔]$/.test(t) && t.length <= 68) {
    return true;
  }
  return false;
}

/**
 * Merge consecutive tight same-column lines belonging to the same paragraph.
 * This yields FULL sentences for far better scientific translation quality AND
 * dramatically reduces box overlap on dense/small-font PDFs.
 */
function mergeLinesIntoParagraphBlocks(lines: PdfLayoutLineBlock[]): PdfLayoutLineBlock[] {
  if (lines.length <= 1) return lines;

  const paragraphs: PdfLayoutLineBlock[] = [];
  const used = new Array<boolean>(lines.length).fill(false);

  for (let i = 0; i < lines.length; i += 1) {
    if (used[i]) continue;
    used[i] = true;
    let curr: PdfLayoutLineBlock = { ...lines[i] };

    // Never merge a standalone heading/section title line with the body paragraph below it
    if (looksLikeSectionHeadingLine(curr.text)) {
      paragraphs.push(curr);
      continue;
    }

    for (let j = i + 1; j < lines.length; j += 1) {
      if (used[j]) continue;
      const cand = lines[j];
      const gapY = cand.yPct - (curr.yPct + curr.hPct);
      if (gapY < -curr.hPct * 0.4) continue;
      // Stop extending once vertical gap clearly starts a new paragraph (never jump across blank gaps or headings)
      const maxParaGap = Math.max(1.25, curr.fontSizePct * 1.45);
      if (gapY > maxParaGap) {
        // Check horizontal overlap: if candidate is directly below in same column, stop scanning this paragraph
        const colOverlap =
          Math.min(curr.xPct + curr.wPct, cand.xPct + cand.wPct) - Math.max(curr.xPct, cand.xPct);
        if (colOverlap > Math.min(curr.wPct, cand.wPct) * 0.35) {
          break;
        }
        continue;
      }

      // Similar font size (allow small inline bold/math height differences up to 1.24x)
      const fontRatio =
        Math.max(curr.fontSizePct, cand.fontSizePct) /
        Math.max(0.1, Math.min(curr.fontSizePct, cand.fontSizePct));
      if (fontRatio > 1.24) continue;

      // Same column check: must overlap horizontally or share left/right margin (tolerating first-line indents)
      const horizOverlap =
        Math.min(curr.xPct + curr.wPct, cand.xPct + cand.wPct) - Math.max(curr.xPct, cand.xPct);
      const minW = Math.min(curr.wPct, cand.wPct);
      const alignedLeft = Math.abs(curr.xPct - cand.xPct) <= 7.0;
      const alignedRight = Math.abs(curr.xPct + curr.wPct - (cand.xPct + cand.wPct)) <= 7.0;
      if (horizOverlap < minW * 0.4 && !alignedLeft && !alignedRight) continue;

      // Avoid giant runaway paragraph blocks (> 52% of page height)
      const nextBottom = Math.max(curr.yPct + curr.hPct, cand.yPct + cand.hPct);
      if (nextBottom - curr.yPct > 52) continue;

      // Don't merge standalone short heading/bullet labels
      if (looksLikeSectionHeadingLine(cand.text)) break;

      used[j] = true;
      const nextLeft = Math.min(curr.xPct, cand.xPct);
      const nextRight = Math.max(curr.xPct + curr.wPct, cand.xPct + cand.wPct);
      const joinText =
        /[A-Za-z]-$/.test(curr.text) && /^[a-z]/.test(cand.text)
          ? `${curr.text.slice(0, -1)}${cand.text}`
          : `${curr.text} ${cand.text}`;

      curr = {
        xPct: nextLeft,
        yPct: Math.min(curr.yPct, cand.yPct),
        wPct: nextRight - nextLeft,
        hPct: nextBottom - Math.min(curr.yPct, cand.yPct),
        fontSizePct: Math.min(curr.fontSizePct, cand.fontSizePct),
        text: joinText.replace(/\s{2,}/g, ' ').trim(),
      };
    }

    paragraphs.push(curr);
  }

  return paragraphs;
}

/**
 * When a user draws a region box around a single-column passage containing multiple wrapped
 * lines/sentences, coalesce them into ONE unified block so both AI and offline neural models
 * translate with full multi-sentence context and the overlay renders comfortably without clipping.
 * Leaves multi-column selections and distinct heading+body layouts intact.
 */
export function coalesceRegionBlocksForTranslation(
  blocks: PdfLayoutLineBlock[]
): PdfLayoutLineBlock[] {
  if (blocks.length <= 1) return blocks;

  // Detect genuine multi-column side-by-side blocks (overlapping vertically, separated horizontally)
  for (let i = 0; i < blocks.length; i += 1) {
    for (let j = i + 1; j < blocks.length; j += 1) {
      const a = blocks[i];
      const b = blocks[j];
      const vOverlap =
        Math.min(a.yPct + a.hPct, b.yPct + b.hPct) - Math.max(a.yPct, b.yPct);
      const hOverlap =
        Math.min(a.xPct + a.wPct, b.xPct + b.wPct) - Math.max(a.xPct, b.xPct);
      if (vOverlap > Math.min(a.hPct, b.hPct) * 0.45 && hOverlap <= 0.5) {
        return blocks;
      }
    }
  }

  // Keep standalone headings separate only if there are 2 blocks and the first is a clear heading
  if (looksLikeSectionHeadingLine(blocks[0].text) && blocks.length === 2) {
    return blocks;
  }

  const ordered = [...blocks].sort((a, b) =>
    Math.abs(a.yPct - b.yPct) > 0.7 ? a.yPct - b.yPct : a.xPct - b.xPct
  );

  // Build paragraph-aware text preserving real gaps (\n\n) between separated paragraphs
  const parts: string[] = [];
  for (let i = 0; i < ordered.length; i += 1) {
    const curr = ordered[i];
    const txt = curr.text.trim();
    if (!txt) continue;
    if (i === 0) {
      parts.push(txt);
      continue;
    }
    const prev = ordered[i - 1];
    const gapY = curr.yPct - (prev.yPct + prev.hPct);
    const prevEndsSentence = /[.!?؟۔:؛]$/.test(prev.text.trim());
    const looksSeparatePara =
      gapY > Math.max(1.5, prev.fontSizePct * 1.6) ||
      looksLikeSectionHeadingLine(prev.text) ||
      looksLikeSectionHeadingLine(txt);
    if (looksSeparatePara && (prevEndsSentence || looksLikeSectionHeadingLine(prev.text) || looksLikeSectionHeadingLine(txt))) {
      parts.push(`\n\n${txt}`);
    } else if (/[A-Za-z]-$/.test(parts[parts.length - 1]) && /^[a-z]/.test(txt)) {
      parts[parts.length - 1] = `${parts[parts.length - 1].slice(0, -1)}${txt}`;
    } else {
      parts.push(` ${txt}`);
    }
  }

  const minX = Math.min(...ordered.map((b) => b.xPct));
  const minY = Math.min(...ordered.map((b) => b.yPct));
  const maxX = Math.max(...ordered.map((b) => b.xPct + b.wPct));
  const maxY = Math.max(...ordered.map((b) => b.yPct + b.hPct));
  const bodyFont = Math.min(...ordered.map((b) => b.fontSizePct));

  return [
    {
      xPct: minX,
      yPct: minY,
      wPct: clamp(maxX - minX, 4, 99),
      hPct: clamp(maxY - minY, 2, 96),
      fontSizePct: bodyFont,
      text: parts.join('').replace(/[ \t]{2,}/g, ' ').trim(),
    },
  ];
}

/**
 * Group raw PDF.js textContent items into clean horizontal reading-order
 * line or paragraph blocks in page percentages so Lens overlays sit cleanly
 * over original text without colliding or spilling outside drawn borders.
 */
export function groupPdfTextItemsIntoBlocks(
  items: RawPdfTextItem[],
  viewport: PdfViewportLike,
  options?: { maxBlocks?: number; mergeParagraphs?: boolean; clampToRect?: LensRectPct }
): PdfLayoutLineBlock[] {
  const vw = Math.max(1, viewport.width || 1);
  const vh = Math.max(1, viewport.height || 1);
  const vt =
    Array.isArray(viewport.transform) && viewport.transform.length >= 6
      ? viewport.transform
      : [1, 0, 0, -1, 0, vh];

  const fragments: ProjectedFragment[] = [];
  for (const item of items) {
    const f = projectRawItem(item, vw, vh, vt);
    if (f) fragments.push(f);
  }

  if (fragments.length === 0) return [];

  // Sort top-to-bottom, then left-to-right
  fragments.sort((a, b) => {
    const tol = Math.min(a.fontSize, b.fontSize) * 0.5;
    if (Math.abs(a.midY - b.midY) > tol) return a.midY - b.midY;
    return a.left - b.left;
  });

  // Merge fragments on the same horizontal visual line (splitting multi-column gaps cleanly)
  const lines: ProjectedFragment[][] = [];
  for (const frag of fragments) {
    let matched: ProjectedFragment[] | null = null;
    for (let i = lines.length - 1; i >= Math.max(0, lines.length - 6); i--) {
      const line = lines[i];
      const last = line[line.length - 1];
      const avgFont = line.reduce((s, f) => s + f.fontSize, 0) / line.length;
      const lineMidY = line.reduce((s, f) => s + f.midY, 0) / line.length;
      const yClose = Math.abs(frag.midY - lineMidY) <= Math.max(avgFont, frag.fontSize) * 0.48;
      const gap = frag.left - last.right;
      const xClose = gap <= Math.max(avgFont * 3.0, vw * 0.055) && gap >= -avgFont * 1.2;
      if (yClose && xClose) {
        matched = line;
        break;
      }
    }
    if (matched) {
      matched.push(frag);
    } else {
      lines.push([frag]);
    }
  }

  let blocks: PdfLayoutLineBlock[] = lines
    .map((line) => {
      line.sort((a, b) => a.left - b.left);
      const minLeft = Math.min(...line.map((f) => f.left));
      const maxRight = Math.max(...line.map((f) => f.right));
      const minTop = Math.min(...line.map((f) => f.top));
      const maxBottom = Math.max(...line.map((f) => f.bottom));
      const maxFont = Math.max(...line.map((f) => f.fontSize));
      const joinedSample = line.map((f) => f.text).join('');
      const arabicCount = (joinedSample.match(/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/g) || []).length;
      const latinCount = (joinedSample.match(/[A-Za-z]/g) || []).length;
      const orderedLine =
        arabicCount > latinCount && line.length > 1
          ? [...line].sort((a, b) => b.right - a.right)
          : line;
      const text = orderedLine.map((f) => f.text).join(' ').replace(/\s{2,}/g, ' ').trim();
      const padX = Math.max(1.2, maxFont * 0.08);
      const padY = Math.max(0.5, maxFont * 0.04);
      return {
        xPct: clamp(((minLeft - padX) / vw) * 100, 0.4, 98.5),
        yPct: clamp(((minTop - padY) / vh) * 100, 0.4, 98.5),
        wPct: clamp(((maxRight - minLeft + padX * 2) / vw) * 100, 2, 99),
        hPct: clamp(((maxBottom - minTop + padY * 2) / vh) * 100, 1.1, 45),
        fontSizePct: clamp((maxFont / vh) * 100, 0.55, 7),
        text,
      };
    })
    .filter((b) => b.text.length > 0 && /[\p{L}\p{N}]/u.test(b.text));

  blocks.sort((a, b) => (Math.abs(a.yPct - b.yPct) > 0.7 ? a.yPct - b.yPct : a.xPct - b.xPct));

  if (options?.mergeParagraphs) {
    blocks = mergeLinesIntoParagraphBlocks(blocks);
  }

  if (options?.clampToRect) {
    const minX = clamp(Math.min(options.clampToRect.x1, options.clampToRect.x2), 0.2, 98);
    const maxX = clamp(Math.max(options.clampToRect.x1, options.clampToRect.x2), minX + 1, 99.8);
    const minY = clamp(Math.min(options.clampToRect.y1, options.clampToRect.y2), 0.2, 98);
    const maxY = clamp(Math.max(options.clampToRect.y1, options.clampToRect.y2), minY + 1, 99.8);
    blocks = blocks.map((b) => {
      const clampedX = Math.max(minX, b.xPct);
      const clampedY = Math.max(minY, b.yPct);
      const clampedRight = Math.min(maxX, b.xPct + b.wPct);
      const clampedBottom = Math.min(maxY, b.yPct + b.hPct);
      return {
        ...b,
        xPct: clampedX,
        yPct: clampedY,
        wPct: Math.max(2, clampedRight - clampedX),
        hPct: Math.max(1.1, clampedBottom - clampedY),
      };
    });
  }

  blocks = resolveVerticalBlockOverlaps(blocks);

  const maxBlocks = options?.maxBlocks ?? 80;
  return blocks.slice(0, maxBlocks);
}

/**
 * Strictly filter pre-built blocks to those genuinely contained inside rectPct
 * (center inside rect AND meaningful overlap — never grabs neighbor lines from a graze).
 */
export function filterPdfTextBlocksInRect(
  blocks: PdfLayoutLineBlock[],
  rectPct: LensRectPct,
  padPct = 0
): PdfLayoutLineBlock[] {
  const minX = Math.min(rectPct.x1, rectPct.x2) - padPct;
  const maxX = Math.max(rectPct.x1, rectPct.x2) + padPct;
  const minY = Math.min(rectPct.y1, rectPct.y2) - padPct;
  const maxY = Math.max(rectPct.y1, rectPct.y2) + padPct;

  return blocks.filter((b) => {
    const cx = b.xPct + b.wPct / 2;
    const cy = b.yPct + b.hPct / 2;
    const centerInside = cx >= minX && cx <= maxX && cy >= minY && cy <= maxY;
    if (centerInside) return true;

    const overlapW = Math.max(0, Math.min(b.xPct + b.wPct, maxX) - Math.max(b.xPct, minX));
    const overlapH = Math.max(0, Math.min(b.yPct + b.hPct, maxY) - Math.max(b.yPct, minY));
    const blockArea = Math.max(0.01, b.wPct * b.hPct);
    return (overlapW * overlapH) / blockArea >= 0.5;
  });
}

function normalizeMarkerDigits(input: string): string {
  return input
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

function parseMarkerMap(cleaned: string, regex: RegExp, blockCount: number): Map<number, string> {
  const map = new Map<number, string>();
  const matches = [...cleaned.matchAll(regex)];
  for (let i = 0; i < matches.length; i++) {
    const m = matches[i];
    const idx = Number.parseInt(normalizeMarkerDigits(m[1]), 10) - 1;
    const start = (m.index ?? 0) + m[0].length;
    const end = i + 1 < matches.length ? (matches[i + 1].index ?? cleaned.length) : cleaned.length;
    const seg = cleaned.slice(start, end).trim();
    if (idx >= 0 && idx < blockCount && seg) {
      map.set(idx, seg);
    }
  }
  return map;
}

/**
 * Split blocks into whole-block chunks so no [[N]] marker is ever cut off
 * and very dense pages stay safely under the server character limit.
 */
export function chunkBlocksForBatchTranslation(
  blocks: PdfLayoutLineBlock[],
  maxChars = 4200
): PdfLayoutLineBlock[][] {
  if (blocks.length === 0) return [];
  const chunks: PdfLayoutLineBlock[][] = [];
  let current: PdfLayoutLineBlock[] = [];
  let currentLen = 0;

  for (const block of blocks) {
    // Account for "[[NN]] " + newline overhead
    const entryLen = block.text.length + 10;
    if (current.length > 0 && currentLen + entryLen > maxChars) {
      chunks.push(current);
      current = [];
      currentLen = 0;
    }
    current.push(block);
    currentLen += entryLen;
  }
  if (current.length > 0) chunks.push(current);
  return chunks;
}

/**
 * Format blocks with a numbered line marker so a single fast translation call
 * preserves exact block alignment for Google Lens overlay rendering.
 */
export function buildBatchTranslationPromptText(blocks: PdfLayoutLineBlock[]): string {
  if (blocks.length === 1) return blocks[0].text;
  return blocks.map((b, idx) => `[[${idx + 1}]] ${b.text}`).join('\n');
}

/**
 * Split a translated batch string back onto the original line/paragraph blocks.
 */
export function mapBatchTranslationToBlocks(
  blocks: PdfLayoutLineBlock[],
  rawTranslated: string,
  targetLang: 'ar' | 'en'
): LensOverlayBlock[] {
  const dir: 'rtl' | 'ltr' = targetLang === 'ar' ? 'rtl' : 'ltr';
  const cleaned = (rawTranslated || '').trim();
  if (blocks.length === 0) return [];
  if (blocks.length === 1) {
    const single = cleaned.replace(/^(?:\[\[\s*[0-9٠-٩۰-۹]+\s*\]\]|\[\s*[0-9٠-٩۰-۹]+\s*\])\s*/, '').trim();
    if (!single) return [];
    return [
      {
        xPct: blocks[0].xPct,
        yPct: blocks[0].yPct,
        wPct: blocks[0].wPct,
        hPct: blocks[0].hPct,
        fontSizePct: blocks[0].fontSizePct,
        original: blocks[0].text,
        translated: single,
        dir,
      },
    ];
  }

  const minExpected = Math.max(2, Math.floor(blocks.length * 0.5));
  const doubleBracketRegex = /(?:\[\[|［［|【)\s*([0-9٠-٩۰-۹]+)\s*(?:\]\]|］］|】)/g;
  let markerMap = parseMarkerMap(cleaned, doubleBracketRegex, blocks.length);

  // Secondary fallback: single-bracket [N] markers at start of line if [[N]] was simplified by a model
  if (markerMap.size < minExpected) {
    const singleBracketRegex = /(?:^|\n)\s*\[\s*([0-9٠-٩۰-۹]+)\s*\]\s*/g;
    const altMap = parseMarkerMap(cleaned, singleBracketRegex, blocks.length);
    if (altMap.size > markerMap.size) {
      markerMap = altMap;
    }
  }

  if (markerMap.size === blocks.length || (blocks.length > 3 && markerMap.size >= minExpected)) {
    return blocks
      .map((b, idx) => ({
        xPct: b.xPct,
        yPct: b.yPct,
        wPct: b.wPct,
        hPct: b.hPct,
        fontSizePct: b.fontSizePct,
        original: b.text,
        translated: markerMap.get(idx) || '',
        dir,
      }))
      .filter((b) => b.translated.trim().length > 0);
  }

  const lines = cleaned
    .split(/\r?\n/)
    .map((l) => l.replace(/^(?:\[\[\s*[0-9٠-٩۰-۹]+\s*\]\]|\[\s*[0-9٠-٩۰-۹]+\s*\])\s*/, '').trim())
    .filter(Boolean);

  if (lines.length === blocks.length) {
    return blocks.map((b, idx) => ({
      xPct: b.xPct,
      yPct: b.yPct,
      wPct: b.wPct,
      hPct: b.hPct,
      fontSizePct: b.fontSizePct,
      original: b.text,
      translated: lines[idx],
      dir,
    }));
  }

  const joined = lines.join('\n') || cleaned;
  if (!joined) return [];

  const minX = Math.min(...blocks.map((b) => b.xPct));
  const minY = Math.min(...blocks.map((b) => b.yPct));
  const maxX = Math.max(...blocks.map((b) => b.xPct + b.wPct));
  const maxY = Math.max(...blocks.map((b) => b.yPct + b.hPct));
  return [
    {
      xPct: minX,
      yPct: minY,
      wPct: clamp(maxX - minX, 12, 96),
      hPct: clamp(maxY - minY, 6, 92),
      fontSizePct: blocks[0].fontSizePct,
      original: blocks.map((b) => b.text).join('\n'),
      translated: joined,
      dir,
    },
  ];
}

export function buildLensRegionFallbackBlock(
  rectPct: LensRectPct,
  original: string,
  translated: string,
  targetLang: 'ar' | 'en'
): LensOverlayBlock {
  const x1 = clamp(Math.min(rectPct.x1, rectPct.x2), 0.5, 98);
  const y1 = clamp(Math.min(rectPct.y1, rectPct.y2), 0.5, 98);
  const x2 = clamp(Math.max(rectPct.x1, rectPct.x2), x1 + 4, 99.5);
  const y2 = clamp(Math.max(rectPct.y1, rectPct.y2), y1 + 3, 99.5);
  return {
    xPct: x1,
    yPct: y1,
    wPct: x2 - x1,
    hPct: y2 - y1,
    original,
    translated: translated.trim(),
    dir: targetLang === 'ar' ? 'rtl' : 'ltr',
  };
}

export function computeRegionStickerPosition(rectPct: LensRectPct): { xPct: number; yPct: number } {
  const right = Math.max(rectPct.x1, rectPct.x2);
  const top = Math.min(rectPct.y1, rectPct.y2);
  return {
    xPct: clamp(right, 8, 94),
    yPct: clamp(top, 5, 94),
  };
}

const SCANNED_WATERMARK_RE =
  /^(?:page\s*\d+(?:\s*(?:of|\/)\s*\d+)?|scanned\s+(?:by|with)\s+.+|camscanner|adobe\s+scan|tapscanner|microsoft\s+lens|genius\s+scan|ilove\s*pdf|www\.\S+|\d{1,4})$/i;

/**
 * Detects scanned/image-only PDF pages even when they contain a stray watermark
 * or page number text layer (e.g. "Page 1 - Scanned by CamScanner").
 */
export function isLikelyScannedPage(
  blocks: ReadonlyArray<Pick<PdfLayoutLineBlock, 'text'>>,
  options?: { hasLargeImage?: boolean }
): boolean {
  if (blocks.length === 0) return true;
  const joined = blocks
    .map((b) => (b.text || '').replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join(' ');
  const alnumLen = (joined.match(/[\p{L}\p{N}]/gu) || []).length;
  if (alnumLen === 0) return true;

  const isAllWatermarks = blocks.every((b) => {
    const clean = (b.text || '').replace(/\s+/g, ' ').trim();
    if (!clean) return true;
    const parts = clean.split(/\s*[-|•–—]\s*/).map((p) => p.trim()).filter(Boolean);
    return parts.length > 0 && parts.every((p) => SCANNED_WATERMARK_RE.test(p) || p.length <= 3);
  });
  if (isAllWatermarks && alnumLen < 80) return true;

  // If the page carries a large embedded raster image and almost no digital text,
  // treat it as scanned so Vision OCR translates the actual image content.
  if (options?.hasLargeImage && (alnumLen < 45 || (blocks.length <= 2 && alnumLen < 70))) {
    return true;
  }

  return false;
}

export interface VisionTranslatedBlockInput {
  box_2d: [number, number, number, number];
  original: string;
  translated: string;
}

/**
 * Convert normalized Vision OCR bounding boxes ([ymin, xmin, ymax, xmax] in 0..1000)
 * into clean Google Lens overlay blocks in page percentages (0..100).
 */
export function mapVisionBlocksToLensOverlays(
  rawBlocks: ReadonlyArray<VisionTranslatedBlockInput>,
  targetLang: 'ar' | 'en'
): LensOverlayBlock[] {
  const dir: 'rtl' | 'ltr' = targetLang === 'ar' ? 'rtl' : 'ltr';
  const out: LensOverlayBlock[] = [];

  for (const b of rawBlocks) {
    const translated = (b.translated || '').trim();
    if (!translated) continue;
    const [yminRaw, xminRaw, ymaxRaw, xmaxRaw] = b.box_2d;
    if ([yminRaw, xminRaw, ymaxRaw, xmaxRaw].some((n) => !Number.isFinite(n))) continue;

    // Auto-handle if a model returned 0..1 floats instead of 0..1000 integers
    const scale =
      Math.max(Math.abs(yminRaw), Math.abs(xminRaw), Math.abs(ymaxRaw), Math.abs(xmaxRaw)) <= 1.2
        ? 100
        : 0.1;

    const yPad = 0.45;
    const xPad = 0.6;
    const y1 = clamp(Math.min(yminRaw, ymaxRaw) * scale - yPad, 0.2, 98.0);
    const y2 = clamp(Math.max(yminRaw, ymaxRaw) * scale + yPad, y1 + 2.2, 99.8);
    const x1 = clamp(Math.min(xminRaw, xmaxRaw) * scale - xPad, 0.2, 98.0);
    const x2 = clamp(Math.max(xminRaw, xmaxRaw) * scale + xPad, x1 + 3.5, 99.8);

    const wPct = x2 - x1;
    const hPct = y2 - y1;
    const estLines = Math.max(1, (b.original || translated).split(/\r?\n/).length);
    const fontSizePct = clamp((hPct / estLines) * 0.72, 0.9, 4.2);

    out.push({
      xPct: x1,
      yPct: y1,
      wPct,
      hPct,
      fontSizePct,
      original: (b.original || '').trim(),
      translated,
      dir,
    });
  }

  return out;
}
