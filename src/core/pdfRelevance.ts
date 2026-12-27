import { normalizeArabic } from '../contract/arabic.ts';

export interface PdfPageText {
  page: number;
  text: string;
}

export interface PdfTextLikeItem {
  str?: string;
  hasEOL?: boolean;
  transform?: number[];
}

export function formatPdfTextItemsToLines(items: ReadonlyArray<PdfTextLikeItem>): string {
  const lines: string[] = [];
  let currentParts: string[] = [];
  let lastY: number | null = null;

  const flushLine = () => {
    const joined = currentParts.join(' ').replace(/\s+/g, ' ').trim();
    if (joined) {
      lines.push(joined);
    }
    currentParts = [];
  };

  for (const item of items) {
    const str = typeof item.str === 'string' ? item.str : '';
    const y =
      Array.isArray(item.transform) && item.transform.length >= 6 && Number.isFinite(item.transform[5])
        ? item.transform[5]
        : null;

    if (lastY !== null && y !== null && Math.abs(y - lastY) > 2.5) {
      flushLine();
    }

    const cleaned = str.replace(/\s+/g, ' ').trim();
    if (cleaned) {
      currentParts.push(cleaned);
    }

    if (y !== null) {
      lastY = y;
    }

    if (item.hasEOL) {
      flushLine();
    }
  }

  flushLine();
  return lines.join('\n').trim();
}

export interface SelectRelevantPdfPagesOptions {
  maxPages?: number;
  maxChars?: number;
  focusPage?: number | null;
}

export interface SelectRelevantPdfPagesResult {
  extractedText: string;
  selectedPages: number[];
  totalPages: number;
  hasExtractableText: boolean;
  usedFallbackSampling: boolean;
}

const STOP_WORDS = new Set<string>([
  'في',
  'من',
  'علي',
  'الي',
  'عن',
  'مع',
  'هل',
  'ما',
  'ماذا',
  'كيف',
  'لماذا',
  'متي',
  'اين',
  'اشرح',
  'لخص',
  'ملخص',
  'تلخيص',
  'شرح',
  'اعطني',
  'اريد',
  'اذكر',
  'هات',
  'وضح',
  'بسط',
  'ترجم',
  'اصنع',
  'استخرج',
  'هذا',
  'هذه',
  'تلك',
  'ذلك',
  'التي',
  'الذي',
  'الذين',
  'المرفق',
  'ملف',
  'كتاب',
  'مذكره',
  'محاضره',
  'محاضرات',
  'صفحه',
  'صفحات',
  'نقاط',
  'اهم',
  'باسلوب',
  'مبسط',
  'اسئله',
  'اختبار',
  'حق',
  'بس',
  'فقط',
  'بدون',
  'دون',
  'غير',
  'باستثناء',
  'يفعل',
  'فعل',
  'تفعل',
  'تفعيل',
  'سو',
  'سوي',
  'اسوي',
  'اعمل',
  'انشئ',
  'اشتي',
  'ابغي',
  'عندي',
  'تبع',
  'خاص',
  'خاصه',
  'خطه',
  'خطتي',
  'الخطه',
  'جدول',
  'الجدول',
  'مواد',
  'المواد',
  'ماده',
  'الماده',
  'مقررات',
  'المقررات',
  'كامل',
  'كل',
  'جميع',
  'الموجوده',
  'منفصله',
  'ممكن',
  'لو',
  'سمحت',
  'اضف',
  'الاضافه',
  'شعب',
  'شعبه',
  'مستوي',
  'المستوي',
  'تخصص',
  'التخصص',
  'قسم',
  'القسم',
  'the',
  'and',
  'for',
  'are',
  'but',
  'not',
  'you',
  'all',
  'can',
  'had',
  'her',
  'was',
  'one',
  'our',
  'out',
  'with',
  'this',
  'that',
  'from',
  'what',
  'how',
  'why',
  'when',
  'where',
  'explain',
  'summarize',
  'summary',
  'overview',
  'about',
  'page',
  'pages',
  'pdf',
  'file',
  'document',
  'please',
  'key',
  'points',
  'simply',
  'step',
  'create',
  'quiz',
  'questions',
  'extract',
  'only',
  'just',
  'without',
  'except',
  'plan',
  'activate',
  'enable',
  'schedule',
  'timetable',
  'subjects',
  'courses',
]);

const ARABIC_DIGITS_MAP: Record<string, string> = {
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
  '۰': '0',
  '۱': '1',
  '۲': '2',
  '۳': '3',
  '۴': '4',
  '۵': '5',
  '۶': '6',
  '۷': '7',
  '۸': '8',
  '۹': '9',
};

function toAsciiDigits(input: string): string {
  return input.replace(/[٠-٩۰-۹]/g, (ch) => ARABIC_DIGITS_MAP[ch] ?? ch);
}

/**
 * Extracts explicit page numbers or ranges mentioned in the user's prompt
 * (e.g. "صفحة 12", "ص 10-13", "page 5", "pages 12 to 15").
 */
export function extractExplicitPageNumbers(
  query: string,
  totalPages: number,
  maxExplicit = 8
): number[] {
  if (!query || totalPages < 1) return [];
  const ascii = toAsciiDigits(query);
  const pages = new Set<number>();

  const addPage = (n: number) => {
    if (Number.isInteger(n) && n >= 1 && n <= totalPages && pages.size < maxExplicit) {
      pages.add(n);
    }
  };

  // Match ranges like "صفحة 12-15", "ص 12 إلى 14", "pages 12 to 15"
  const rangeRegex =
    /(?:صفح[هة]|صفحات|ص\.?|pages?|pp\.?|p\.?)\s*(\d{1,4})\s*(?:-|–|—|الى|إلى|حتى|to)\s*(\d{1,4})/gi;
  for (const match of ascii.matchAll(rangeRegex)) {
    const start = Number(match[1]);
    const end = Number(match[2]);
    if (Number.isInteger(start) && Number.isInteger(end) && end >= start && end - start <= 20) {
      for (let p = start; p <= end && pages.size < maxExplicit; p++) {
        addPage(p);
      }
    }
  }

  // Match lists or single pages like "صفحة 12" or "صفحات 3 و 7 و 12" or "p. 12, 14"
  const listRegex = /(?:صفح[هة]|صفحات|ص\.?|pages?|pp\.?|p\.?)\s*((?:\d{1,4}(?:\s*(?:,|،|و|and)\s*\d{1,4})*))/gi;
  for (const match of ascii.matchAll(listRegex)) {
    const nums = match[1].match(/\d{1,4}/g) ?? [];
    for (const raw of nums) {
      addPage(Number(raw));
    }
  }

  return Array.from(pages).sort((a, b) => a - b);
}

const ORDINAL_SYNONYM_GROUPS: string[][] = [
  ['اول', 'الاول', 'اولي', '1'],
  ['ثاني', 'الثاني', 'ثانيه', 'الثانيه', '2'],
  ['ثالث', 'الثالث', 'ثالثه', 'الثالثه', '3'],
  ['رابع', 'الرابع', 'رابعه', 'الرابعه', '4'],
  ['خامس', 'الخامس', 'خامسه', 'الخامسه', '5'],
  ['سادس', 'السادس', 'سادسه', 'السادسه', '6'],
  ['عملي', 'عمليه', 'معمل', 'معامل', 'مختبر', 'مختبرات', 'ورشه', 'ورش', 'تطبيقات', 'lab', 'practical'],
  ['نظري', 'نظريه', 'theory'],
  ['ميكانيك', 'ميكانيكا', 'ميكانيكي', 'ميكانيكيه', 'mechanical'],
  ['مدني', 'مدنيه', 'civil'],
  ['كهربا', 'كهرباء', 'كهربائي', 'كهربائيه', 'electrical'],
  ['حاسوب', 'حاسب', 'برمجه', 'computer'],
];

const SYNONYM_LOOKUP = new Map<string, string[]>();
for (const group of ORDINAL_SYNONYM_GROUPS) {
  const normGroup = group.map((g) => normalizeArabic(g));
  for (const term of normGroup) {
    SYNONYM_LOOKUP.set(term, normGroup);
  }
}

function expandTokenToVariants(token: string): string[] {
  const out = new Set<string>();
  const addVariants = (tok: string) => {
    if (STOP_WORDS.has(tok)) return;
    if (tok.length < 2 && !/^\d+$/.test(tok)) return;
    out.add(tok);

    const synonyms = SYNONYM_LOOKUP.get(tok);
    if (synonyms) {
      for (const syn of synonyms) {
        if ((syn.length >= 2 || /^\d+$/.test(syn)) && !STOP_WORDS.has(syn)) {
          out.add(syn);
        }
      }
    }

    if (tok.length >= 6 && /(?:يه|ات|ون|ين)$/.test(tok)) {
      const stem = tok.slice(0, -2);
      if (stem.length >= 4 && !STOP_WORDS.has(stem)) {
        out.add(stem);
        const stemSynonyms = SYNONYM_LOOKUP.get(stem);
        if (stemSynonyms) {
          for (const syn of stemSynonyms) out.add(syn);
        }
      }
    }
    if (tok.length >= 5 && /يه$/.test(tok)) {
      const stemY = tok.slice(0, -1);
      if (stemY.length >= 4 && !STOP_WORDS.has(stemY)) {
        out.add(stemY);
        const stemYSynonyms = SYNONYM_LOOKUP.get(stemY);
        if (stemYSynonyms) {
          for (const syn of stemYSynonyms) out.add(syn);
        }
      }
    }
    if (tok.length >= 7 && /(?:ا|ه)$/.test(tok)) {
      const stem = tok.slice(0, -1);
      if (stem.length >= 5 && !STOP_WORDS.has(stem)) {
        out.add(stem);
        const stemSynonyms = SYNONYM_LOOKUP.get(stem);
        if (stemSynonyms) {
          for (const syn of stemSynonyms) out.add(syn);
        }
      }
    }
  };

  if (STOP_WORDS.has(token)) return [];
  if (token.length < 2 && !/^\d+$/.test(token)) return [];
  addVariants(token);

  if (token.startsWith('ال') && token.length >= 5) {
    addVariants(token.slice(2));
  }
  if ((token.startsWith('و') || token.startsWith('ب') || token.startsWith('ل')) && token.length >= 5) {
    const inner = token.slice(1);
    addVariants(inner);
    if (inner.startsWith('ال') && inner.length >= 5) {
      addVariants(inner.slice(2));
    }
  }

  return Array.from(out);
}

export function extractQueryTopicFacets(query: string): string[][] {
  const asciiQuery = toAsciiDigits(query);
  const norm = normalizeArabic(asciiQuery);
  if (!norm) return [];
  const rawTokens = norm.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const facets: string[][] = [];
  const seenKeys = new Set<string>();

  for (const token of rawTokens) {
    const variants = expandTokenToVariants(token);
    if (variants.length === 0) continue;
    const key = variants.slice().sort().join('|');
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      facets.push(variants);
    }
  }
  return facets;
}

export function tokenizeSearchQuery(query: string): string[] {
  const result = new Set<string>();
  for (const facet of extractQueryTopicFacets(query)) {
    for (const v of facet) {
      result.add(v);
    }
  }
  return Array.from(result);
}

function countOccurrences(haystack: string, needle: string): number {
  if (!needle) return 0;
  let count = 0;
  let pos = 0;
  while (count < 8) {
    const idx = haystack.indexOf(needle, pos);
    if (idx === -1) break;
    count++;
    pos = idx + needle.length;
  }
  return count;
}

function scorePageText(rawText: string, tokens: string[], normalizedQueryPhrase: string): number {
  const normText = normalizeArabic(toAsciiDigits(rawText));
  if (!normText) return 0;

  let score = 0;
  if (normalizedQueryPhrase.length >= 6 && normText.includes(normalizedQueryPhrase)) {
    score += 40;
  }

  const headSlice = normText.slice(0, 320);
  let matchedDistinct = 0;

  for (const token of tokens) {
    const isDigit = /^\d+$/.test(token);
    const hits = isDigit
      ? (normText.match(new RegExp(`(?:^|[^\\d])${token}(?:[^\\d]|$)`, 'g'))?.length ?? 0)
      : countOccurrences(normText, token);
    if (hits > 0) {
      matchedDistinct++;
      score += (isDigit ? 6 : 12) + Math.min(5, hits) * 2;
      if (headSlice.includes(token)) {
        score += 4;
      }
    }
  }

  if (matchedDistinct > 1) {
    score += matchedDistinct * 6;
  }

  return score;
}

function trimPageToBudget(rawText: string, tokens: string[], maxLen: number): string {
  const clean = rawText
    .replace(/\r\n/g, '\n')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (clean.length <= maxLen) return clean;
  if (maxLen <= 80) return clean.slice(0, maxLen);

  // Try to center around the first matched keyword in the raw text if possible
  const lowerClean = clean.toLowerCase();
  let matchIdx = -1;
  for (const tok of tokens) {
    if (tok.length >= 3) {
      const idx = lowerClean.indexOf(tok.toLowerCase());
      if (idx >= 0) {
        matchIdx = idx;
        break;
      }
    }
  }

  if (matchIdx > maxLen * 0.45) {
    const start = Math.max(0, matchIdx - Math.floor(maxLen * 0.35));
    const slice = clean.slice(start, start + maxLen - 6).trim();
    return `${start > 0 ? '... ' : ''}${slice}...`;
  }

  return `${clean.slice(0, maxLen - 3).trim()}...`;
}

/**
 * Selects only the pages relevant to the user's query from locally extracted pdf.js page texts,
 * preventing full-PDF uploads and keeping token usage safely within Gemini free-tier limits.
 */
export function selectRelevantPdfPages(
  pages: PdfPageText[],
  query: string,
  options: SelectRelevantPdfPagesOptions = {}
): SelectRelevantPdfPagesResult {
  const totalPages = pages.length > 0 ? Math.max(...pages.map((p) => p.page), pages.length) : 0;
  const nonEmptyPages = pages
    .map((p) => ({ page: p.page, text: (p.text || '').trim() }))
    .filter((p) => p.text.length > 0);

  if (nonEmptyPages.length === 0) {
    return {
      extractedText: '',
      selectedPages: [],
      totalPages,
      hasExtractableText: false,
      usedFallbackSampling: false,
    };
  }

  const maxPages = Math.max(1, options.maxPages ?? 6);
  const maxChars = Math.max(1500, options.maxChars ?? 14000);
  const pageByNum = new Map(nonEmptyPages.map((p) => [p.page, p]));

  const explicitPages = extractExplicitPageNumbers(query, totalPages, Math.max(maxPages, 8));
  const facets = extractQueryTopicFacets(query);
  const tokens = Array.from(new Set(facets.flat()));
  const normalizedPhrase = tokens.length >= 2 ? tokens.join(' ') : '';

  const selectedSet = new Set<number>();

  // 1. Always prioritize explicit pages requested by the user
  for (const pNum of explicitPages) {
    if (pageByNum.has(pNum)) {
      selectedSet.add(pNum);
    }
  }

  // 2. Include focusPage if explicitly scoped (and room remains)
  if (
    options.focusPage &&
    pageByNum.has(options.focusPage) &&
    selectedSet.size < maxPages
  ) {
    selectedSet.add(options.focusPage);
  }

  // 3. Score all pages against query keywords
  const scored = nonEmptyPages
    .map((p) => ({
      page: p.page,
      text: p.text,
      score: tokens.length > 0 ? scorePageText(p.text, tokens, normalizedPhrase) : 0,
    }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || a.page - b.page);

  // 3a. Guarantee balanced round-robin coverage across each distinct topic facet
  // (e.g., querying both Mechanical AND Civil guarantees top pages for each department).
  const nonNumericFacets = facets.filter((f) => f.some((v) => !/^\d+$/.test(v)));
  if (nonNumericFacets.length >= 2 && scored.length > 0) {
    const facetRankings = nonNumericFacets
      .map((facetVariants) =>
        nonEmptyPages
          .map((p) => ({
            page: p.page,
            facetScore: scorePageText(p.text, facetVariants, ''),
          }))
          .filter((item) => item.facetScore > 0)
          .sort((a, b) => b.facetScore - a.facetScore || a.page - b.page)
      )
      .filter((list) => list.length > 0);

    let round = 0;
    let addedInRound = true;
    while (addedInRound && selectedSet.size < maxPages) {
      addedInRound = false;
      for (const ranking of facetRankings) {
        if (selectedSet.size >= maxPages) break;
        // Skip pages already selected until we find the next best page for this facet
        let candidateIdx = round;
        while (candidateIdx < ranking.length && selectedSet.has(ranking[candidateIdx].page)) {
          candidateIdx++;
        }
        if (candidateIdx < ranking.length) {
          selectedSet.add(ranking[candidateIdx].page);
          addedInRound = true;
        }
      }
      round++;
    }
  }

  for (const item of scored) {
    if (selectedSet.size >= maxPages) break;
    selectedSet.add(item.page);
  }

  let usedFallbackSampling = false;

  // 4. For general overview/summary requests with no lexical match or explicit page,
  // sample evenly distributed representative pages across the document.
  if (selectedSet.size === 0) {
    usedFallbackSampling = true;
    const sampleCount = Math.min(maxPages, nonEmptyPages.length);
    if (sampleCount === nonEmptyPages.length) {
      for (const p of nonEmptyPages) selectedSet.add(p.page);
    } else {
      selectedSet.add(nonEmptyPages[0].page);
      for (let i = 1; i < sampleCount; i++) {
        const idx = Math.min(
          nonEmptyPages.length - 1,
          Math.round((i * (nonEmptyPages.length - 1)) / Math.max(1, sampleCount - 1))
        );
        selectedSet.add(nonEmptyPages[idx].page);
      }
      // Fill any duplicates if rounding collided
      for (const p of nonEmptyPages) {
        if (selectedSet.size >= sampleCount) break;
        selectedSet.add(p.page);
      }
    }
  }

  const orderedSelected = Array.from(selectedSet)
    .sort((a, b) => a - b)
    .map((pNum) => pageByNum.get(pNum)!)
    .filter(Boolean);

  const header = `[الصفحات المستخرجة محلياً ذات الصلة (${orderedSelected.length} من أصل ${totalPages} صفحة): ${orderedSelected
    .map((p) => p.page)
    .join('، ')}]`;

  const perPageSoftCap = Math.max(1400, Math.floor((maxChars - header.length) / Math.max(1, orderedSelected.length)));
  let remainingBudget = maxChars - header.length - 20;
  const blocks: string[] = [header];
  const finalPages: number[] = [];

  for (let i = 0; i < orderedSelected.length; i++) {
    const item = orderedSelected[i];
    if (remainingBudget < 200) break;

    const label = `--- [صفحة ${item.page} من ${totalPages}] ---`;
    const availableForBody = Math.min(
      remainingBudget - label.length - 4,
      i === orderedSelected.length - 1 ? remainingBudget : Math.max(perPageSoftCap, 2100)
    );
    if (availableForBody < 120) break;

    const body = trimPageToBudget(item.text, tokens, availableForBody);
    const block = `${label}\n${body}`;
    blocks.push(block);
    finalPages.push(item.page);
    remainingBudget -= block.length + 2;
  }

  return {
    extractedText: blocks.join('\n\n'),
    selectedPages: finalPages,
    totalPages,
    hasExtractableText: true,
    usedFallbackSampling,
  };
}

/**
 * Detects broken Arabic PDF text extraction (isolated single letters separated by spaces
 * or Arabic Presentation Forms U+FB50..U+FEFF emitted in visual reverse order by PDF printers).
 */
export function isFragmentedOrPresentationArabicText(text: string): boolean {
  const clean = text.trim();
  if (!clean) return false;
  const presentationChars = (clean.match(/[\uFB50-\uFDFF\uFE70-\uFEFF]/g) ?? []).length;
  const arabicChars = (clean.match(/[\u0621-\u064A\uFB50-\uFDFF\uFE70-\uFEFF]/g) ?? []).length;
  if (arabicChars >= 12 && presentationChars / arabicChars >= 0.25) {
    return true;
  }
  const isolatedSequences = clean.match(
    /(?:^|\s)[\u0621-\u064A\uFB50-\uFEFF](?:\s+[\u0621-\u064A\uFB50-\uFEFF]){3,}(?=\s|$)/g
  );
  return Boolean(isolatedSequences && isolatedSequences.length >= 2);
}

export const LARGE_PDF_PAGE_THRESHOLD = 12;
export const LARGE_PDF_CHAR_THRESHOLD = 28000;

export interface PdfAttachmentHints {
  isLargePdf: boolean;
  requiresVisualAnalysis: boolean;
  totalChars: number;
  pageCount: number;
}

export function analyzePdfAttachmentHints(
  pages: PdfPageText[],
  pageCountHint: number | null | undefined,
  extractedTextSample: string,
  hasExtractableText: boolean
): PdfAttachmentHints {
  const totalChars = pages.reduce((sum, p) => sum + (p.text?.trim().length ?? 0), 0);
  const pageCount = Math.max(
    1,
    Math.round(Number(pageCountHint) || 0),
    pages.length
  );
  const isLargePdf =
    pageCount > LARGE_PDF_PAGE_THRESHOLD || totalChars > LARGE_PDF_CHAR_THRESHOLD;
  const fragmentedArabic =
    hasExtractableText && isFragmentedOrPresentationArabicText(extractedTextSample || '');
  const requiresVisualAnalysis = !hasExtractableText || fragmentedArabic;
  return {
    isLargePdf,
    requiresVisualAnalysis,
    totalChars,
    pageCount,
  };
}

export function slicePdfPagesByRange(
  pages: PdfPageText[],
  rangeStart?: number | null,
  rangeEnd?: number | null
): PdfPageText[] {
  if (!Array.isArray(pages) || pages.length === 0) return [];
  const hasStart = typeof rangeStart === 'number' && Number.isFinite(rangeStart) && rangeStart > 0;
  const hasEnd = typeof rangeEnd === 'number' && Number.isFinite(rangeEnd) && rangeEnd > 0;
  if (!hasStart && !hasEnd) return pages;

  const minPage = hasStart ? Math.floor(rangeStart as number) : 1;
  const maxPage = hasEnd ? Math.floor(rangeEnd as number) : Number.MAX_SAFE_INTEGER;
  const lo = Math.min(minPage, maxPage);
  const hi = Math.max(minPage, maxPage);
  const filtered = pages.filter((p) => p.page >= lo && p.page <= hi);
  return filtered.length > 0 ? filtered : pages;
}

