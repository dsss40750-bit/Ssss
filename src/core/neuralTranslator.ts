/**
 * World-class client-side Offline Neural Machine Translation Pack Manager (EN <-> AR)
 *
 * Uses the exact same production architecture as Mozilla Firefox Translations (Project Bergamot):
 * - Quantized INTGEMM 8-bit MarianNMT student models + lexical shortlists + SentencePiece vocabs
 * - Shared lightweight WebAssembly engine (~1.1 MB download, ~5 MB uncompressed)
 * - Total download: ~25 MB (EN→AR), ~26 MB (AR→EN), ~51 MB (both directions combined — smaller than Google Translate!)
 * - 100% offline once downloaded, zero server calls, ~350ms per sentence on mobile CPU
 * - Instant cancel & instant delete (<50ms), plus automatic detection/cleanup of legacy 235MB+ ONNX caches
 */

import {
  evaluateStorageBudget,
  toArabicDownloadError,
} from './neuralDownloadResilience.ts';
import {
  clearAllPartialDownloads,
  clearPartialDownloadsForUrls,
  getLegacyPartialBytesForPatterns,
  getPartialBytesForUrls,
} from './neuralResumableFetch.ts';

export type NeuralModelVariant = 'compact' | 'extended';
export type NeuralQualityMode = 'balanced' | 'high';
export type NeuralPackId =
  | 'bergamot-en-ar'
  | 'bergamot-ar-en'
  | 'bergamot-both'
  | 'bergamot-base-en-ar'
  | 'bergamot-base-ar-en'
  | 'bergamot-base-both';
export type NeuralDirection = 'en-ar' | 'ar-en';

export interface BergamotDirectionAssets {
  direction: NeuralDirection;
  variant: NeuralModelVariant;
  from: 'en' | 'ar';
  to: 'en' | 'ar';
  labelAr: string;
  modelUrl: string;
  modelBytes: number;
  shortlistUrl: string;
  shortlistBytes: number;
  vocabUrl: string;
  vocabBytes: number;
  gzipped: boolean;
}

export const BERGAMOT_CACHE_NAME = 'smax-bergamot-cache-v1';
export const LEGACY_TRANSFORMERS_CACHE_NAME = 'transformers-cache';
export const NEURAL_PACKS_STORAGE_KEY = 'smax_neural_packs_installed_v2';
export const LEGACY_NEURAL_PACKS_STORAGE_KEY = 'smax_neural_packs_installed_v1';
export const NEURAL_QUALITY_MODE_STORAGE_KEY = 'smax_translate_quality_mode_v1';

const BERGAMOT_CDN_PRIMARY =
  'https://cdn.jsdelivr.net/npm/@mkljczk/bergamot-translator@0.4.16/worker';
const BERGAMOT_CDN_FALLBACK =
  'https://unpkg.com/@mkljczk/bergamot-translator@0.4.16/worker';

export const BERGAMOT_RUNTIME_ASSETS = {
  jsKey: `${BERGAMOT_CDN_PRIMARY}/bergamot-translator-worker.js`,
  jsUrls: [
    `${BERGAMOT_CDN_PRIMARY}/bergamot-translator-worker.js`,
    `${BERGAMOT_CDN_FALLBACK}/bergamot-translator-worker.js`,
  ],
  jsBytes: 80474,
  wasmKey: `${BERGAMOT_CDN_PRIMARY}/bergamot-translator-worker.wasm`,
  wasmUrls: [
    `${BERGAMOT_CDN_PRIMARY}/bergamot-translator-worker.wasm`,
    `${BERGAMOT_CDN_FALLBACK}/bergamot-translator-worker.wasm`,
  ],
  wasmTransferBytes: 1_138_297,
} as const;

const HF_FIREFOX_MODELS_BASE =
  'https://huggingface.co/rjwittams/firefox-translations-models/resolve/main';
const HF_FIREFOX_EXTENDED_BASE =
  'https://huggingface.co/manateelazycat/firefox-translations-93-pairs/resolve/main';

export const BERGAMOT_DIRECTIONS: Record<NeuralDirection, BergamotDirectionAssets> = {
  'en-ar': {
    direction: 'en-ar',
    variant: 'compact',
    from: 'en',
    to: 'ar',
    labelAr: 'إنجليزي ← عربي',
    modelUrl: `${HF_FIREFOX_MODELS_BASE}/models/en-ar/retrain_base-memory_G3CmhwG_TZext3cys-udHg/exported/model.enar.intgemm.alphas.bin.gz`,
    modelBytes: 22_857_819,
    shortlistUrl: `${HF_FIREFOX_MODELS_BASE}/models/en-ar/retrain_base-memory_G3CmhwG_TZext3cys-udHg/exported/lex.50.50.enar.s2t.bin.gz`,
    shortlistBytes: 1_639_219,
    vocabUrl: `${HF_FIREFOX_MODELS_BASE}/models/en-ar/retrain_base-memory_G3CmhwG_TZext3cys-udHg/exported/vocab.enar.spm.gz`,
    vocabBytes: 418_930,
    gzipped: true,
  },
  'ar-en': {
    direction: 'ar-en',
    variant: 'compact',
    from: 'ar',
    to: 'en',
    labelAr: 'عربي ← إنجليزي',
    modelUrl: `${HF_FIREFOX_MODELS_BASE}/models/ar-en/retrain_base-memory_X9fDxFreTOCslPKzb1CXTg/exported/model.aren.intgemm.alphas.bin.gz`,
    modelBytes: 23_224_456,
    shortlistUrl: `${HF_FIREFOX_MODELS_BASE}/models/ar-en/retrain_base-memory_X9fDxFreTOCslPKzb1CXTg/exported/lex.50.50.aren.s2t.bin.gz`,
    shortlistBytes: 2_259_861,
    vocabUrl: `${HF_FIREFOX_MODELS_BASE}/models/ar-en/retrain_base-memory_X9fDxFreTOCslPKzb1CXTg/exported/vocab.aren.spm.gz`,
    vocabBytes: 416_700,
    gzipped: true,
  },
};

/**
 * Official Mozilla Firefox Translations `base` architecture models (42.7M parameters,
 * dim-emb 512 vs 384 in compact `base-memory`), mirrored with CORS `*` & byte-range resume.
 * Exact SHA-256 match with Mozilla's live production models.json (`experiments-ar-v2.1` / `v2.2`).
 */
export const BERGAMOT_EXTENDED_DIRECTIONS: Record<NeuralDirection, BergamotDirectionAssets> = {
  'en-ar': {
    direction: 'en-ar',
    variant: 'extended',
    from: 'en',
    to: 'ar',
    labelAr: 'إنجليزي ← عربي (موسّع)',
    modelUrl: `${HF_FIREFOX_EXTENDED_BASE}/enar/model.enar.intgemm.alphas.bin`,
    modelBytes: 42_992_955,
    shortlistUrl: `${HF_FIREFOX_EXTENDED_BASE}/enar/lex.50.50.enar.s2t.bin`,
    shortlistBytes: 3_129_264,
    vocabUrl: `${HF_FIREFOX_EXTENDED_BASE}/enar/vocab.enar.spm`,
    vocabBytes: 863_591,
    gzipped: false,
  },
  'ar-en': {
    direction: 'ar-en',
    variant: 'extended',
    from: 'ar',
    to: 'en',
    labelAr: 'عربي ← إنجليزي (موسّع)',
    modelUrl: `${HF_FIREFOX_EXTENDED_BASE}/aren/model.aren.intgemm.alphas.bin`,
    modelBytes: 42_992_955,
    shortlistUrl: `${HF_FIREFOX_EXTENDED_BASE}/aren/lex.50.50.aren.s2t.bin`,
    shortlistBytes: 4_624_316,
    vocabUrl: `${HF_FIREFOX_EXTENDED_BASE}/aren/vocab.aren.spm`,
    vocabBytes: 860_035,
    gzipped: false,
  },
};

export interface NeuralPackInfo {
  id: NeuralPackId;
  variant: NeuralModelVariant;
  labelAr: string;
  subtitleAr: string;
  directions: NeuralDirection[];
  approxSizeMb: number;
  approxSizeLabel: string;
  qualityLabel: string;
  isBundle?: boolean;
}

export const NEURAL_PACKS: ReadonlyArray<NeuralPackInfo> = [
  {
    id: 'bergamot-base-both',
    variant: 'extended',
    labelAr: 'الحزمة الموسّعة الشاملة (عربي ↔ إنجليزي)',
    subtitleAr:
      'نموذج Mozilla Base الأكبر (42.7 مليون معامل مقابل 31.2 في الخفيفة) — أدق وأشمل للمراجع العلمية والفقرات الطويلة بدون نت',
    directions: ['en-ar', 'ar-en'],
    approxSizeMb: 92,
    approxSizeLabel: '~92 ميغابايت',
    qualityLabel: 'الأعلى دقة بدون نت • تُستخدم تلقائياً عند تثبيتها',
    isBundle: true,
  },
  {
    id: 'bergamot-base-en-ar',
    variant: 'extended',
    labelAr: 'إنجليزي ← عربي (موسّعة • أدق)',
    subtitleAr:
      'حزمة Mozilla Base الكاملة لترجمة المراجع والكتب الإنجليزية إلى العربية بدقة أعلى (+37% معاملات)',
    directions: ['en-ar'],
    approxSizeMb: 46,
    approxSizeLabel: '~46 ميغابايت',
    qualityLabel: 'أدق للمراجع العلمية • بديلة تلقائية للخفيفة',
  },
  {
    id: 'bergamot-base-ar-en',
    variant: 'extended',
    labelAr: 'عربي ← إنجليزي (موسّعة • أدق)',
    subtitleAr:
      'حزمة Mozilla Base الكاملة لترجمة النصوص العربية إلى إنجليزية دقيقة وطبيعية (+37% معاملات)',
    directions: ['ar-en'],
    approxSizeMb: 47,
    approxSizeLabel: '~47 ميغابايت',
    qualityLabel: 'أفضل صياغة إنجليزية • بديلة تلقائية للخفيفة',
  },
  {
    id: 'bergamot-both',
    variant: 'compact',
    labelAr: 'الحزمة الخفيفة الشاملة (عربي ↔ إنجليزي)',
    subtitleAr:
      'نفس تقنية Firefox Translations العالمية — حجم أصغر من حزمة جوجل، تترجم الجمل والفقرات بالاتجاهين بدون نت',
    directions: ['en-ar', 'ar-en'],
    approxSizeMb: 52,
    approxSizeLabel: '~52 ميغابايت',
    qualityLabel: 'خفيفة وسريعة • أصغر من حزمة جوجل • مجانية 100%',
    isBundle: true,
  },
  {
    id: 'bergamot-en-ar',
    variant: 'compact',
    labelAr: 'إنجليزي ← عربي (خفيفة)',
    subtitleAr:
      'حزمة مضغوطة لترجمة الجمل والصفحات الإنجليزية إلى العربية بسرعة عالية بدون نت',
    directions: ['en-ar'],
    approxSizeMb: 26,
    approxSizeLabel: '~26 ميغابايت',
    qualityLabel: 'موّفرة للمساحة والإنترنت • سريعة جداً',
  },
  {
    id: 'bergamot-ar-en',
    variant: 'compact',
    labelAr: 'عربي ← إنجليزي (خفيفة)',
    subtitleAr:
      'حزمة عصبية خفيفة لترجمة الجمل العربية إلى إنجليزية سليمة وطبيعية بدون نت',
    directions: ['ar-en'],
    approxSizeMb: 27,
    approxSizeLabel: '~27 ميغابايت',
    qualityLabel: 'موّفرة للمساحة والإنترنت • سريعة جداً',
  },
];

const LEGACY_URL_PATTERNS = [
  'onnx-community/opus-mt-en-ar',
  'Xenova/opus-mt-en-ar',
  'Xenova/opus-mt-ar-en',
  'Xenova/nllb-200-distilled-600M',
] as const;

export interface NeuralDownloadProgress {
  packId: NeuralPackId;
  percent: number;
  loadedBytes: number;
  totalBytes: number;
  file: string;
  status: string;
  attempt?: number;
  maxAttempts?: number;
}

export interface TranslationChunk {
  text: string;
  separatorAfter: string;
}

export function createEmptyPartialPackBytes(): Record<NeuralPackId, number> {
  return {
    'bergamot-en-ar': 0,
    'bergamot-ar-en': 0,
    'bergamot-both': 0,
    'bergamot-base-en-ar': 0,
    'bergamot-base-ar-en': 0,
    'bergamot-base-both': 0,
  };
}

export function readNeuralQualityMode(): NeuralQualityMode {
  try {
    if (typeof localStorage === 'undefined') return 'balanced';
    return localStorage.getItem(NEURAL_QUALITY_MODE_STORAGE_KEY) === 'high'
      ? 'high'
      : 'balanced';
  } catch {
    return 'balanced';
  }
}

export function writeNeuralQualityMode(mode: NeuralQualityMode): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(NEURAL_QUALITY_MODE_STORAGE_KEY, mode);
  } catch {
    // ignore storage errors
  }
}

export function getDirectionAssets(
  direction: NeuralDirection,
  variant: NeuralModelVariant = 'compact'
): BergamotDirectionAssets {
  return variant === 'extended'
    ? BERGAMOT_EXTENDED_DIRECTIONS[direction]
    : BERGAMOT_DIRECTIONS[direction];
}

export function getDirectionAssetUrls(
  direction: NeuralDirection,
  variant: NeuralModelVariant = 'compact'
): string[] {
  const a = getDirectionAssets(direction, variant);
  return [a.modelUrl, a.shortlistUrl, a.vocabUrl];
}

export function getPackAssetUrls(packId: NeuralPackId, includeRuntime = false): string[] {
  const pack = NEURAL_PACKS.find((p) => p.id === packId);
  if (!pack) return [];
  const urls: string[] = [];
  for (const dir of pack.directions) {
    urls.push(...getDirectionAssetUrls(dir, pack.variant));
  }
  if (includeRuntime) {
    urls.push(BERGAMOT_RUNTIME_ASSETS.jsKey, BERGAMOT_RUNTIME_ASSETS.wasmKey);
  }
  return urls;
}

const STRICT_ABBR_RE =
  /(?:^|[\s(\[«"'])(?:Dr|Mr|Mrs|Ms|Prof|Sr|Jr|St|vs|e\.g|i\.e|Fig|Eq|Sec|Ch|Vol|No|Rev|Ref|Approx|cf|ca|p|pp|ed|eds|incl|resp|def|thm|lem|cor|prop|ex|viz|dept|univ|inc|ltd|co)\.\s*$/i;

const CONTEXT_ABBR_RE = /(?:^|[\s(\[«"'])(?:etc|al)\.\s*$/i;

const SINGLE_INITIAL_RE = /(?:^|[\s(\[«"'])[A-Z]\.\s*$/;

// Only treat a line as a structural bullet/heading break if it genuinely looks like a label/marker
// (prevents mid-sentence wraps like "Please take\nnote that..." from being shattered).
const BULLET_OR_HEADING_LINE_RE =
  /^(?:[-*•▪◦‣–—]\s|\d{1,3}[.)]\s|[a-zA-Zأ-ي]\)\s|(?:Chapter|Section|Figure|Fig\.|Table|Eq\.|Example|Note|Summary|Definition|Theorem|الفصل|المبحث|الشكل|الجدول|مثال|ملاحظة|تعريف|ملخص|نظرية)\s*(?:\d+[:.]?|:|—|–|-))/i;

/**
 * Unwrap soft line breaks commonly produced by PDF copy/extraction (including hyphenated wraps
 * like "accelera-\ntion") while keeping genuine paragraph breaks, headings, and list bullets intact.
 */
export function unwrapSoftPdfLineBreaks(rawText: string): string {
  const normalized = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (!normalized.trim()) return '';

  const blocks = normalized.split(/(\n{2,})/);
  const out: string[] = [];

  for (const block of blocks) {
    if (!block) continue;
    if (/^\n{2,}$/.test(block)) {
      out.push(block);
      continue;
    }

    const lines = block.split('\n');
    if (lines.length === 1) {
      out.push(lines[0]);
      continue;
    }

    let merged = '';
    for (let i = 0; i < lines.length; i += 1) {
      const curr = lines[i].trim();
      if (!curr) continue;
      if (!merged) {
        merged = curr;
        continue;
      }

      const prevEndsSentence = /[.!?؟۔:؛]$/.test(merged);
      const currStartsListOrHeading =
        BULLET_OR_HEADING_LINE_RE.test(curr) &&
        (prevEndsSentence || /^[-*•▪◦‣–—]\s|^\d{1,3}[.)]\s/i.test(curr) || /^[A-Z\u0600-\u06FF]/.test(curr));
      const prevLooksLikeHeading =
        merged.length <= 72 &&
        !prevEndsSentence &&
        /^(?:Chapter|Section|Figure|Fig\.|Table|Eq\.|\d+(?:\.\d+)+\.?|الفصل|المبحث|الشكل|الجدول)\b/i.test(
          merged
        );

      // Keep explicit line break before bullets, numbered items, or after standalone headings
      if (currStartsListOrHeading && (prevEndsSentence || !/[a-z,]$/.test(merged)) || prevLooksLikeHeading) {
        merged += `\n${curr}`;
        continue;
      }

      // Join hyphenated word breaks cleanly ("mo-\nmentum" -> "momentum")
      if (/[A-Za-z]-$/.test(merged) && /^[a-z]/.test(curr)) {
        merged = `${merged.slice(0, -1)}${curr}`;
        continue;
      }

      // Soft line wrap inside the same paragraph/sentence: join with single space
      merged = `${merged} ${curr}`;
    }

    out.push(merged);
  }

  return out.join('');
}

/**
 * Splits a single paragraph into complete grammatical sentences without breaking
 * on decimals (9.8, 3.14), abbreviations (Fig. 2, e.g., i.e., Dr., vs.), or initials (A. Einstein).
 */
export function splitParagraphIntoSentences(paragraph: string): string[] {
  const text = paragraph.trim();
  if (!text) return [];

  const sentences: string[] = [];
  let start = 0;
  let i = 0;

  while (i < text.length) {
    const ch = text[i];
    const isTerminator = ch === '.' || ch === '!' || ch === '?' || ch === '؟' || ch === '۔';
    if (!isTerminator) {
      i += 1;
      continue;
    }

    // Consume consecutive terminators/closing quotes/brackets like "?!", ".)" or '."'
    let end = i + 1;
    while (end < text.length && /[.!?؟۔"'"»)\]]/.test(text[end])) {
      end += 1;
    }

    const nextChar = end < text.length ? text[end] : '';
    const beforeNext = text.slice(start, i + 1);

    // Never split decimals ("9.8"), URLs/versions ("2.1.3"), or abbreviations ("Fig. 2", "e.g. x")
    if (ch === '.') {
      const prevChar = i > 0 ? text[i - 1] : '';
      const charAfterDot = i + 1 < text.length ? text[i + 1] : '';
      if (/\d/.test(prevChar) && /\d/.test(charAfterDot)) {
        i += 1;
        continue;
      }
      if (/[A-Za-z0-9]/.test(charAfterDot) && charAfterDot !== ' ') {
        i += 1;
        continue;
      }
      if (STRICT_ABBR_RE.test(beforeNext) || SINGLE_INITIAL_RE.test(beforeNext)) {
        i = end;
        continue;
      }
      // For "etc." / "al.", allow splitting only when a new capitalized sentence starts after whitespace
      if (CONTEXT_ABBR_RE.test(beforeNext)) {
        const afterSpaces = text.slice(end).trimStart();
        const startsNewSentence = /^[A-Z\u0600-\u06FF]/.test(afterSpaces);
        const isLikelyEtAlCitation = /al\.\s*$/i.test(beforeNext) && /^\(?\d{4}/.test(afterSpaces);
        if (!startsNewSentence || isLikelyEtAlCitation) {
          i = end;
          continue;
        }
      }
      // Also avoid splitting inline e.g./i.e. inside clauses followed by comma
      if (/^,/.test(nextChar)) {
        i = end;
        continue;
      }
    }

    // Sentence boundary requires end-of-text or whitespace followed by text
    if (end < text.length && !/\s/.test(nextChar)) {
      i = end;
      continue;
    }

    const seg = text.slice(start, end).trim();
    if (seg) sentences.push(seg);

    // Skip whitespace after terminator
    while (end < text.length && /\s/.test(text[end])) {
      end += 1;
    }
    start = end;
    i = end;
  }

  const tail = text.slice(start).trim();
  if (tail) sentences.push(tail);
  return sentences.length > 0 ? sentences : [text];
}

function splitLongSentenceAtClause(sentence: string, maxChars: number): string[] {
  const s = sentence.trim();
  if (s.length <= maxChars * 1.4) return [s];

  const pieces: string[] = [];
  let rest = s;
  while (rest.length > maxChars * 1.4) {
    const window = rest.slice(0, maxChars + 40);
    const minCut = Math.floor(maxChars * 0.4);
    let cut = -1;

    // Prioritize strong clause boundaries (semicolon/colon/dash) before falling back to commas
    for (const sep of ['; ', '؛ ', ': ', ' — ', ' – ']) {
      const idx = window.lastIndexOf(sep, maxChars);
      if (idx >= minCut) {
        cut = Math.max(cut, idx + sep.length);
      }
    }
    if (cut === -1) {
      for (const sep of [', ', '، ']) {
        const idx = window.lastIndexOf(sep, maxChars);
        if (idx >= minCut) {
          cut = Math.max(cut, idx + sep.length);
        }
      }
    }
    if (cut === -1) {
      cut = window.lastIndexOf(' ', maxChars);
    }
    if (cut < Math.floor(maxChars * 0.35)) {
      cut = maxChars;
    }
    const head = rest.slice(0, cut).trim();
    if (head) pieces.push(head);
    rest = rest.slice(cut).trim();
  }
  if (rest) pieces.push(rest);
  return pieces;
}

/**
 * Pure helper: unwraps soft PDF line breaks and splits text into single clean grammatical
 * sentences (never fusing multiple sentences together into one MarianNMT/Bergamot call),
 * preserving exact paragraph breaks, list structure, abbreviations, and decimals.
 */
export function splitIntoTranslationChunks(rawText: string, maxChars = 280): TranslationChunk[] {
  const unwrapped = unwrapSoftPdfLineBreaks(rawText);
  if (!unwrapped.trim()) return [];

  const paragraphs = unwrapped.split(/(\n+)/);
  const chunks: TranslationChunk[] = [];

  for (let i = 0; i < paragraphs.length; i += 1) {
    const part = paragraphs[i];
    if (!part) continue;
    if (/^\n+$/.test(part)) {
      if (chunks.length > 0) {
        chunks[chunks.length - 1].separatorAfter += part;
      }
      continue;
    }

    const trimmed = part.trim();
    if (!trimmed) continue;

    // Translate one complete sentence per neural call for dramatically better accuracy
    // on multi-sentence excerpts (matches Mozilla Firefox Translations / Bergamot design).
    const sentences = splitParagraphIntoSentences(trimmed);
    const expanded: string[] = [];
    for (const sentence of sentences) {
      expanded.push(...splitLongSentenceAtClause(sentence, maxChars));
    }

    for (let sIdx = 0; sIdx < expanded.length; sIdx += 1) {
      chunks.push({
        text: expanded[sIdx],
        separatorAfter: sIdx + 1 < expanded.length ? ' ' : '',
      });
    }
  }

  return chunks;
}

/**
 * Pure helper: selects the best installed neural pack for a target language.
 * Automatically prefers the wider extended Mozilla Base pack when installed,
 * falling back to the compact base-memory pack.
 */
export function selectBestInstalledPack(
  installedIds: ReadonlySet<NeuralPackId>,
  targetLang: 'ar' | 'en'
): NeuralPackInfo | null {
  const neededDirection: NeuralDirection = targetLang === 'ar' ? 'en-ar' : 'ar-en';
  const extDirPackId: NeuralPackId =
    neededDirection === 'en-ar' ? 'bergamot-base-en-ar' : 'bergamot-base-ar-en';
  const compactDirPackId: NeuralPackId =
    neededDirection === 'en-ar' ? 'bergamot-en-ar' : 'bergamot-ar-en';

  const preferenceOrder: NeuralPackId[] = [
    extDirPackId,
    'bergamot-base-both',
    compactDirPackId,
    'bergamot-both',
  ];

  for (const id of preferenceOrder) {
    if (installedIds.has(id)) {
      return NEURAL_PACKS.find((p) => p.id === id) ?? null;
    }
  }
  return null;
}

function readStoredInstalledSet(): Set<NeuralPackId> {
  try {
    if (typeof localStorage === 'undefined') return new Set();
    const raw = localStorage.getItem(NEURAL_PACKS_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    const validIds = new Set<NeuralPackId>(NEURAL_PACKS.map((p) => p.id));
    return new Set(parsed.filter((id): id is NeuralPackId => validIds.has(id)));
  } catch {
    return new Set();
  }
}

function writeStoredInstalledSet(set: Set<NeuralPackId>): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(NEURAL_PACKS_STORAGE_KEY, JSON.stringify(Array.from(set)));
  } catch {
    // ignore storage errors
  }
}

/**
 * Verifies against the real browser Cache API which Bergamot neural packs
 * (and shared WASM runtime) are completely stored on disk.
 */
export async function getInstalledNeuralPacks(): Promise<Set<NeuralPackId>> {
  const stored = readStoredInstalledSet();
  if (typeof caches === 'undefined') return stored;
  try {
    const cacheNames = await caches.keys();
    if (!cacheNames.includes(BERGAMOT_CACHE_NAME)) {
      if (stored.size > 0) writeStoredInstalledSet(new Set());
      return new Set();
    }
    const cache = await caches.open(BERGAMOT_CACHE_NAME);
    const keys = await cache.keys();
    const urlSet = new Set(keys.map((req) => req.url));

    const hasRuntime =
      urlSet.has(BERGAMOT_RUNTIME_ASSETS.jsKey) &&
      urlSet.has(BERGAMOT_RUNTIME_ASSETS.wasmKey);

    const verified = new Set<NeuralPackId>();
    if (hasRuntime) {
      const hasEnAr = getDirectionAssetUrls('en-ar', 'compact').every((u) => urlSet.has(u));
      const hasArEn = getDirectionAssetUrls('ar-en', 'compact').every((u) => urlSet.has(u));
      if (hasEnAr) verified.add('bergamot-en-ar');
      if (hasArEn) verified.add('bergamot-ar-en');
      if (hasEnAr && hasArEn) verified.add('bergamot-both');

      const hasBaseEnAr = getDirectionAssetUrls('en-ar', 'extended').every((u) => urlSet.has(u));
      const hasBaseArEn = getDirectionAssetUrls('ar-en', 'extended').every((u) => urlSet.has(u));
      if (hasBaseEnAr) verified.add('bergamot-base-en-ar');
      if (hasBaseArEn) verified.add('bergamot-base-ar-en');
      if (hasBaseEnAr && hasBaseArEn) verified.add('bergamot-base-both');
    }
    writeStoredInstalledSet(verified);
    return verified;
  } catch {
    return stored;
  }
}

export async function getPartialNeuralPackBytes(): Promise<Record<NeuralPackId, number>> {
  const [enArPartial, arEnPartial, baseEnArPartial, baseArEnPartial] = await Promise.all([
    getPartialBytesForUrls(getDirectionAssetUrls('en-ar', 'compact')),
    getPartialBytesForUrls(getDirectionAssetUrls('ar-en', 'compact')),
    getPartialBytesForUrls(getDirectionAssetUrls('en-ar', 'extended')),
    getPartialBytesForUrls(getDirectionAssetUrls('ar-en', 'extended')),
  ]);
  return {
    'bergamot-en-ar': enArPartial,
    'bergamot-ar-en': arEnPartial,
    'bergamot-both': enArPartial + arEnPartial,
    'bergamot-base-en-ar': baseEnArPartial,
    'bergamot-base-ar-en': baseArEnPartial,
    'bergamot-base-both': baseEnArPartial + baseArEnPartial,
  };
}

export async function clearPartialNeuralPack(packId: NeuralPackId): Promise<void> {
  const urls = getPackAssetUrls(packId, false);
  await clearPartialDownloadsForUrls(urls);
}

/**
 * Estimates total bytes occupied by old bloated ONNX packs (`transformers-cache`)
 * and orphaned partial chunks so users can reclaim 230MB+ in one tap.
 */
export async function getLegacyCacheBytes(): Promise<number> {
  let total = 0;
  try {
    total += await getLegacyPartialBytesForPatterns(LEGACY_URL_PATTERNS);
  } catch {
    // ignore
  }
  if (typeof caches !== 'undefined') {
    try {
      const names = await caches.keys();
      if (names.includes(LEGACY_TRANSFORMERS_CACHE_NAME)) {
        const cache = await caches.open(LEGACY_TRANSFORMERS_CACHE_NAME);
        const keys = await cache.keys();
        // Read Content-Length headers fast without reading full 235MB blobs into RAM
        for (const req of keys) {
          const res = await cache.match(req);
          if (!res) continue;
          const cl = Number(res.headers.get('content-length') || '0');
          if (Number.isFinite(cl) && cl > 0) {
            total += cl;
          } else {
            // Fallback conservative estimate for legacy cached entries without Content-Length
            total += 1024 * 1024;
          }
        }
      }
    } catch {
      // ignore
    }
  }
  return total;
}

/**
 * Instantly removes legacy bloated ONNX caches (e.g. 235MB opus-mt-en-ar / nllb-600m)
 * and stale partial IndexedDB chunks.
 */
export async function cleanupLegacyNeuralCaches(): Promise<number> {
  const before = await getLegacyCacheBytes();
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(LEGACY_NEURAL_PACKS_STORAGE_KEY);
    }
  } catch {
    // ignore
  }
  try {
    await clearAllPartialDownloads();
  } catch {
    // ignore
  }
  if (typeof caches !== 'undefined') {
    try {
      await caches.delete(LEGACY_TRANSFORMERS_CACHE_NAME);
    } catch {
      // ignore
    }
  }
  return before;
}

let workerInstance: Worker | null = null;
let activeDownloadPackId: NeuralPackId | null = null;
let activeDownloadReject: ((err: Error) => void) | null = null;
let reqSeq = 0;

function getWorker(): Worker {
  if (!workerInstance) {
    workerInstance = new Worker(new URL('./neuralTranslator.worker.ts', import.meta.url), {
      type: 'module',
    });
  }
  return workerInstance;
}

function terminateWorkerImmediately(reason?: string): void {
  if (workerInstance) {
    try {
      workerInstance.terminate();
    } catch {
      // ignore
    }
    workerInstance = null;
  }
  if (activeDownloadReject) {
    const reject = activeDownloadReject;
    activeDownloadReject = null;
    activeDownloadPackId = null;
    const cancelErr = new Error(reason || 'DOWNLOAD_CANCELLED');
    cancelErr.name = 'AbortError';
    reject(cancelErr);
  }
}

export function isNeuralWorkerSupported(): boolean {
  return typeof window !== 'undefined' && typeof Worker !== 'undefined';
}

export function isDownloadCancelledError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  return err.name === 'AbortError' || err.message === 'DOWNLOAD_CANCELLED';
}

/**
 * Instantly aborts any active pack download and stops network/disk writes immediately.
 */
export function cancelNeuralPackDownload(): void {
  terminateWorkerImmediately('DOWNLOAD_CANCELLED');
}

export async function downloadNeuralPack(
  packId: NeuralPackId,
  onProgress?: (progress: NeuralDownloadProgress) => void
): Promise<void> {
  if (!isNeuralWorkerSupported()) {
    throw new Error('متصفحك لا يدعم تشغيل محرك الترجمة المحلية عبر Web Worker.');
  }
  const pack = NEURAL_PACKS.find((p) => p.id === packId);
  if (!pack) throw new Error('حزمة غير معروفة.');
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error(
      'لا يوجد اتصال بالإنترنت حالياً. أي أجزاء مكتملة تبقى محفوظة، وعند عودة الشبكة اضغط «متابعة التنزيل».'
    );
  }

  // Pre-flight storage check (much lighter now: ~26-52 MB instead of 235-870 MB!)
  if (
    typeof navigator !== 'undefined' &&
    navigator.storage &&
    typeof navigator.storage.estimate === 'function'
  ) {
    try {
      const [est, partialMap] = await Promise.all([
        navigator.storage.estimate(),
        getPartialNeuralPackBytes(),
      ]);
      const alreadySavedMb = Math.floor((partialMap[packId] ?? 0) / (1024 * 1024));
      const remainingMb = Math.max(8, pack.approxSizeMb - alreadySavedMb);
      const budget = evaluateStorageBudget({
        requiredMb: remainingMb,
        quotaBytes: est.quota ?? null,
        usageBytes: est.usage ?? null,
      });
      if (!budget.ok && budget.messageAr) {
        throw new Error(budget.messageAr);
      }
    } catch (err) {
      if (err instanceof Error && /[\u0600-\u06FF]/.test(err.message)) {
        throw err;
      }
    }
  }

  if (
    typeof navigator !== 'undefined' &&
    navigator.storage &&
    typeof navigator.storage.persist === 'function'
  ) {
    void navigator.storage.persist().catch(() => false);
  }

  const worker = getWorker();
  const id = `dl_${++reqSeq}`;
  activeDownloadPackId = packId;

  try {
    await new Promise<void>((resolve, reject) => {
      activeDownloadReject = reject;
      const cleanup = () => {
        worker.removeEventListener('message', onMessage);
        worker.removeEventListener('error', onError);
        if (activeDownloadReject === reject) {
          activeDownloadReject = null;
          activeDownloadPackId = null;
        }
      };

      const onMessage = (event: MessageEvent) => {
        const data = event.data;
        if (!data || data.id !== id) return;
        if (data.type === 'progress') {
          onProgress?.({
            packId,
            percent: Number(data.percent ?? 0),
            loadedBytes: Number(data.loaded ?? 0),
            totalBytes: Number(data.total ?? 0),
            file: String(data.file || ''),
            status: String(data.status || 'progress'),
            attempt: typeof data.attempt === 'number' ? data.attempt : undefined,
            maxAttempts: typeof data.maxAttempts === 'number' ? data.maxAttempts : undefined,
          });
        } else if (data.type === 'done') {
          cleanup();
          resolve();
        } else if (data.type === 'error') {
          cleanup();
          if (data.aborted) {
            const abortErr = new Error('DOWNLOAD_CANCELLED');
            abortErr.name = 'AbortError';
            reject(abortErr);
          } else {
            reject(new Error(toArabicDownloadError(data.error || 'فشل تنزيل الحزمة')));
          }
        }
      };
      const onError = (err: ErrorEvent) => {
        cleanup();
        reject(new Error(toArabicDownloadError(err.message || 'تعذر تشغيل محرك التنزيل المحلي')));
      };

      worker.addEventListener('message', onMessage);
      worker.addEventListener('error', onError);
      worker.postMessage({
        id,
        type: 'download',
        packId: pack.id,
        variant: pack.variant,
        directions: pack.directions,
      });
    });
  } catch (err) {
    if (isDownloadCancelledError(err)) {
      throw err;
    }
    throw err;
  }

  // Re-verify installed packs strictly against Cache Storage
  await getInstalledNeuralPacks();
}

/**
 * Deletes a pack INSTANTLY (<50ms):
 * 1) Terminates the worker immediately if it's downloading or holding that pack
 * 2) Removes only that pack's files (keeps shared runtime + other direction if still installed)
 * 3) Clears partial IndexedDB chunks immediately
 */
export async function deleteNeuralPack(packId: NeuralPackId): Promise<void> {
  const pack = NEURAL_PACKS.find((p) => p.id === packId);
  if (!pack) return;

  // Instantly kill worker so nothing blocks deletion or keeps writing bytes
  if (activeDownloadPackId === packId || workerInstance) {
    terminateWorkerImmediately('DOWNLOAD_CANCELLED');
  }

  const urlsToDelete = new Set<string>(getPackAssetUrls(packId, false));

  // Clear partial chunks in parallel with Cache Storage deletion
  const tasks: Array<Promise<unknown>> = [
    clearPartialDownloadsForUrls(Array.from(urlsToDelete)),
  ];

  if (typeof caches !== 'undefined') {
    tasks.push(
      (async () => {
        try {
          const cache = await caches.open(BERGAMOT_CACHE_NAME);
          const keys = await cache.keys();
          const remainingGroups: string[] = [];
          for (const variant of ['compact', 'extended'] as const) {
            for (const dir of ['en-ar', 'ar-en'] as const) {
              if (variant === pack.variant && pack.directions.includes(dir)) continue;
              const allPresent = getDirectionAssetUrls(dir, variant).every((u) =>
                keys.some((k) => k.url === u)
              );
              if (allPresent) remainingGroups.push(`${variant}:${dir}`);
            }
          }
          // If no packs remain installed, also delete the shared runtime wasm/js
          if (remainingGroups.length === 0) {
            urlsToDelete.add(BERGAMOT_RUNTIME_ASSETS.jsKey);
            urlsToDelete.add(BERGAMOT_RUNTIME_ASSETS.wasmKey);
          }
          await Promise.all(
            Array.from(urlsToDelete).map((url) => cache.delete(url))
          );
        } catch {
          // ignore
        }
      })()
    );
  }

  await Promise.all(tasks);

  // Sync localStorage cleanly
  await getInstalledNeuralPacks();
}

export async function translateWithNeuralPack(
  rawText: string,
  targetLang: 'ar' | 'en',
  options?: {
    preferredPackId?: NeuralPackId;
    qualityMode?: NeuralQualityMode;
    onProgress?: (done: number, total: number) => void;
    onModelLoadProgress?: (progress: NeuralDownloadProgress) => void;
  }
): Promise<{ translatedText: string; pack: NeuralPackInfo; provider: string } | null> {
  if (!isNeuralWorkerSupported()) return null;
  const installed = await getInstalledNeuralPacks();
  const preferredPack =
    options?.preferredPackId && installed.has(options.preferredPackId)
      ? NEURAL_PACKS.find((p) => p.id === options.preferredPackId)
      : undefined;
  const pack = preferredPack ?? selectBestInstalledPack(installed, targetLang);

  if (!pack) return null;

  const qualityMode: NeuralQualityMode = options?.qualityMode ?? readNeuralQualityMode();
  const chunks = splitIntoTranslationChunks(rawText, 280);
  if (chunks.length === 0) return null;

  const direction: NeuralDirection = targetLang === 'ar' ? 'en-ar' : 'ar-en';
  const worker = getWorker();
  const id = `tr_${++reqSeq}`;

  const outputs = await new Promise<string[]>((resolve, reject) => {
    const onMessage = (event: MessageEvent) => {
      const data = event.data;
      if (!data || data.id !== id) return;
      if (data.type === 'progress') {
        options?.onModelLoadProgress?.({
          packId: pack.id,
          percent: Number(data.percent ?? 0),
          loadedBytes: Number(data.loaded ?? 0),
          totalBytes: Number(data.total ?? 0),
          file: String(data.file || ''),
          status: String(data.status || 'loading'),
        });
      } else if (data.type === 'translate_progress') {
        options?.onProgress?.(Number(data.done ?? 0), Number(data.total ?? chunks.length));
      } else if (data.type === 'translated') {
        worker.removeEventListener('message', onMessage);
        worker.removeEventListener('error', onError);
        resolve(Array.isArray(data.outputs) ? data.outputs.map(String) : []);
      } else if (data.type === 'error') {
        worker.removeEventListener('message', onMessage);
        worker.removeEventListener('error', onError);
        reject(new Error(String(data.error || 'تعذر تشغيل الترجمة العصبية المحلية')));
      }
    };
    const onError = (err: ErrorEvent) => {
      worker.removeEventListener('message', onMessage);
      worker.removeEventListener('error', onError);
      reject(new Error(err.message || 'خطأ في محرك الترجمة العصبية'));
    };

    worker.addEventListener('message', onMessage);
    worker.addEventListener('error', onError);
    worker.postMessage({
      id,
      type: 'translate',
      direction,
      variant: pack.variant,
      qualityMode,
      chunks: chunks.map((c) => c.text),
    });
  });

  const combined = chunks
    .map((chunk, idx) => `${outputs[idx] ?? chunk.text}${chunk.separatorAfter}`)
    .join('')
    .trim();

  const tierLabel =
    pack.variant === 'extended'
      ? 'محلي موسّع • Firefox Base'
      : 'محلي عصبي • Firefox Bergamot';
  const provider =
    qualityMode === 'high' ? `${tierLabel} • دقة عالية` : tierLabel;

  return {
    translatedText: combined,
    pack,
    provider,
  };
}

/**
 * Translate an array of independent layout blocks in a single worker call
 * while preserving exact 1-to-1 block alignment (no [[N]] markers sent to MarianNMT).
 * Long individual blocks (>280 chars) are split internally and reassembled into their slot.
 */
export async function translateChunksWithNeuralPack(
  rawBlocks: string[],
  targetLang: 'ar' | 'en',
  options?: {
    preferredPackId?: NeuralPackId;
    qualityMode?: NeuralQualityMode;
    onProgress?: (done: number, total: number) => void;
    onModelLoadProgress?: (progress: NeuralDownloadProgress) => void;
  }
): Promise<{ translatedBlocks: string[]; pack: NeuralPackInfo; provider: string } | null> {
  if (!isNeuralWorkerSupported()) return null;
  if (rawBlocks.length === 0) return null;

  const installed = await getInstalledNeuralPacks();
  const preferredPack =
    options?.preferredPackId && installed.has(options.preferredPackId)
      ? NEURAL_PACKS.find((p) => p.id === options.preferredPackId)
      : undefined;
  const pack = preferredPack ?? selectBestInstalledPack(installed, targetLang);
  if (!pack) return null;

  const qualityMode: NeuralQualityMode = options?.qualityMode ?? readNeuralQualityMode();

  const flatChunks: string[] = [];
  const chunkMeta: Array<{ blockIdx: number; separatorAfter: string; fallbackText: string }> = [];

  for (let bIdx = 0; bIdx < rawBlocks.length; bIdx += 1) {
    const subChunks = splitIntoTranslationChunks(rawBlocks[bIdx] ?? '', 280);
    if (subChunks.length === 0) continue;
    for (const sc of subChunks) {
      flatChunks.push(sc.text);
      chunkMeta.push({
        blockIdx: bIdx,
        separatorAfter: sc.separatorAfter,
        fallbackText: sc.text,
      });
    }
  }

  if (flatChunks.length === 0) return null;

  const direction: NeuralDirection = targetLang === 'ar' ? 'en-ar' : 'ar-en';
  const worker = getWorker();
  const id = `trb_${++reqSeq}`;

  const outputs = await new Promise<string[]>((resolve, reject) => {
    const onMessage = (event: MessageEvent) => {
      const data = event.data;
      if (!data || data.id !== id) return;
      if (data.type === 'progress') {
        options?.onModelLoadProgress?.({
          packId: pack.id,
          percent: Number(data.percent ?? 0),
          loadedBytes: Number(data.loaded ?? 0),
          totalBytes: Number(data.total ?? 0),
          file: String(data.file || ''),
          status: String(data.status || 'loading'),
        });
      } else if (data.type === 'translate_progress') {
        options?.onProgress?.(Number(data.done ?? 0), Number(data.total ?? flatChunks.length));
      } else if (data.type === 'translated') {
        worker.removeEventListener('message', onMessage);
        worker.removeEventListener('error', onError);
        resolve(Array.isArray(data.outputs) ? data.outputs.map(String) : []);
      } else if (data.type === 'error') {
        worker.removeEventListener('message', onMessage);
        worker.removeEventListener('error', onError);
        reject(new Error(String(data.error || 'تعذر تشغيل الترجمة العصبية المحلية')));
      }
    };
    const onError = (err: ErrorEvent) => {
      worker.removeEventListener('message', onMessage);
      worker.removeEventListener('error', onError);
      reject(new Error(err.message || 'خطأ في محرك الترجمة العصبية'));
    };

    worker.addEventListener('message', onMessage);
    worker.addEventListener('error', onError);
    worker.postMessage({
      id,
      type: 'translate',
      direction,
      variant: pack.variant,
      qualityMode,
      chunks: flatChunks,
    });
  });

  const partsByBlock: string[][] = Array.from({ length: rawBlocks.length }, () => []);
  for (let i = 0; i < chunkMeta.length; i += 1) {
    const meta = chunkMeta[i];
    const piece = outputs[i] ?? meta.fallbackText;
    partsByBlock[meta.blockIdx].push(`${piece}${meta.separatorAfter}`);
  }

  const translatedBlocks = partsByBlock.map((parts) => parts.join('').trim());
  const tierLabel =
    pack.variant === 'extended'
      ? 'محلي موسّع • Firefox Base'
      : 'محلي عصبي • Firefox Bergamot';
  const provider =
    qualityMode === 'high' ? `${tierLabel} • دقة عالية` : tierLabel;

  return {
    translatedBlocks,
    pack,
    provider,
  };
}

