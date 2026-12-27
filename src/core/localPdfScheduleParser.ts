import { normalizeArabic } from '../contract/arabic.ts';
import type { UnifiedAiToolCall } from './aiWorkspaceExecutor.ts';
import {
  selectRelevantPdfPages,
  tokenizeSearchQuery,
  type PdfPageText,
} from './pdfRelevance.ts';

export interface ParsedLocalLecture {
  subjectName: string;
  dayNameAr: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  room?: string;
  instructor?: string;
}

export interface LocalPdfScheduleExtractionResult {
  foundSchedule: boolean;
  selectedPages: number[];
  planTitle?: string;
  subjects: Array<{ name: string; instructor?: string }>;
  lectures: ParsedLocalLecture[];
  toolCalls: UnifiedAiToolCall[];
  markdownSummary: string;
  fallbackExcerptSummary: string;
}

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

interface DayDefinition {
  dayOfWeek: number;
  dayNameAr: string;
  pattern: RegExp;
}

const DAY_DEFINITIONS: DayDefinition[] = [
  {
    dayOfWeek: 6,
    dayNameAr: 'السبت',
    pattern: /(?:^|[\s|,؛:\-(/])(السبت|سبت|saturday|sat\.?)(?=$|[\s|,؛:\-)/])/i,
  },
  {
    dayOfWeek: 0,
    dayNameAr: 'الأحد',
    pattern: /(?:^|[\s|,؛:\-(/])(الأحد|الاحد|أحد|احد|sunday|sun\.?)(?=$|[\s|,؛:\-)/])/i,
  },
  {
    dayOfWeek: 1,
    dayNameAr: 'الاثنين',
    pattern: /(?:^|[\s|,؛:\-(/])(الإثنين|الاثنين|إثنين|اثنين|monday|mon\.?)(?=$|[\s|,؛:\-)/])/i,
  },
  {
    dayOfWeek: 2,
    dayNameAr: 'الثلاثاء',
    pattern: /(?:^|[\s|,؛:\-(/])(الثلاثاء|ثلاثاء|tuesday|tues?\.?)(?=$|[\s|,؛:\-)/])/i,
  },
  {
    dayOfWeek: 3,
    dayNameAr: 'الأربعاء',
    pattern: /(?:^|[\s|,؛:\-(/])(الأربعاء|الاربعاء|أربعاء|اربعاء|wednesday|wed\.?)(?=$|[\s|,؛:\-)/])/i,
  },
  {
    dayOfWeek: 4,
    dayNameAr: 'الخميس',
    pattern: /(?:^|[\s|,؛:\-(/])(الخميس|خميس|thursday|thurs?\.?)(?=$|[\s|,؛:\-)/])/i,
  },
  {
    dayOfWeek: 5,
    dayNameAr: 'الجمعة',
    pattern: /(?:^|[\s|,؛:\-(/])(الجمعة|الجمعه|جمعة|جمعه|friday|fri\.?)(?=$|[\s|,؛:\-)/])/i,
  },
];

function findDayInLine(line: string): { dayOfWeek: number; dayNameAr: string; matchText: string } | null {
  for (const def of DAY_DEFINITIONS) {
    const m = line.match(def.pattern);
    if (m && m[1]) {
      return {
        dayOfWeek: def.dayOfWeek,
        dayNameAr: def.dayNameAr,
        matchText: m[1],
      };
    }
  }
  return null;
}

function to24Hour(hourRaw: number, minuteRaw: number, mer?: string): string {
  let hh = Math.max(0, Math.min(23, hourRaw));
  const mm = Math.max(0, Math.min(59, minuteRaw));
  const marker = (mer ?? '').trim().toLowerCase();
  if (marker === 'pm' || marker === 'p.m' || marker === 'م' || marker.includes('مساء')) {
    if (hh >= 1 && hh <= 11) hh += 12;
  } else if (marker === 'am' || marker === 'a.m' || marker === 'ص' || marker.includes('صباح')) {
    if (hh === 12) hh = 0;
  } else if (hh >= 1 && hh <= 6) {
    // University classes starting 1:00..6:59 without explicit AM/PM are afternoon classes
    hh += 12;
  }
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function addMinutesToTime(hhmm: string, deltaMinutes: number): string {
  const [hStr, mStr] = hhmm.split(':');
  const total = Number(hStr) * 60 + Number(mStr) + deltaMinutes;
  const clamped = ((total % (24 * 60)) + 24 * 60) % (24 * 60);
  const hh = Math.floor(clamped / 60);
  const mm = clamped % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function extractTimeRangeFromLine(line: string): {
  startTime: string;
  endTime: string;
  matchedSlice: string;
} | null {
  const ascii = toAsciiDigits(line);

  // Explicit range: 08:00 - 10:00 | من 8:30 إلى 10:00 | 1:00 م - 3:00 م
  const rangeRegex =
    /(?:من\s+)?(\d{1,2})\s*:\s*(\d{2})(?:\s*(ص|صباحاً|صباحا|م|مساءً|مساء|am|pm)(?=$|[\s|,،.\-/)–—]))?\s*(?:-|–|—|to|الى|إلى|حتى)\s*(\d{1,2})\s*:\s*(\d{2})(?:\s*(ص|صباحاً|صباحا|م|مساءً|مساء|am|pm)(?=$|[\s|,،.\-/)]))?/i;
  const rangeMatch = ascii.match(rangeRegex);
  if (rangeMatch) {
    const startMer = rangeMatch[3] || rangeMatch[6];
    const endMer = rangeMatch[6] || rangeMatch[3];
    const startTime = to24Hour(Number(rangeMatch[1]), Number(rangeMatch[2]), startMer);
    let endTime = to24Hour(Number(rangeMatch[4]), Number(rangeMatch[5]), endMer);
    if (endTime <= startTime && Number(rangeMatch[4]) < 12) {
      endTime = to24Hour(Number(rangeMatch[4]) + 12, Number(rangeMatch[5]), 'pm');
    }
    return {
      startTime,
      endTime,
      matchedSlice: rangeMatch[0],
    };
  }

  // Single start time fallback (defaults to 90 minutes lecture)
  const singleRegex =
    /(\d{1,2})\s*:\s*(\d{2})(?:\s*(ص|صباحاً|صباحا|م|مساءً|مساء|am|pm)(?=$|[\s|,،.\-/)]))?/i;
  const singleMatch = ascii.match(singleRegex);
  if (singleMatch) {
    const startTime = to24Hour(Number(singleMatch[1]), Number(singleMatch[2]), singleMatch[3]);
    return {
      startTime,
      endTime: addMinutesToTime(startTime, 90),
      matchedSlice: singleMatch[0],
    };
  }

  return null;
}

function extractRoom(line: string): { room?: string; cleanedLine: string } {
  const ascii = toAsciiDigits(line);
  const codedRoomRegex =
    /(?:^|[\s|,،:()\-])((?:قاعة|قاعه|مدرج|معمل|مختبر|ورشة|ورشه|مبنى|مبني|room|rm|hall|lab)\s*[:\-]?\s*(?:[a-zA-Z]{0,3}\d+[a-zA-Z0-9\-]*|\d+[a-zA-Z]{1,4}))(?=$|[\s|,،:()\-])/i;
  const codedMatch = ascii.match(codedRoomRegex);
  if (codedMatch && codedMatch[1]) {
    const rawRoom = codedMatch[1].trim();
    const roomVal = rawRoom.replace(/[:\-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 32);
    const cleanedLine = ascii.replace(rawRoom, ' ');
    return { room: roomVal, cleanedLine };
  }

  const roomRegex =
    /(?:^|[\s|,،:()\-])((?:قاعة|قاعه|مدرج|مبنى|مبني|room|rm|hall)(?:\s*[:\-]?\s*[^\s|،,()\-]{1,14}(?:\s+[a-z0-9]{1,8})?)?)/i;
  const m = ascii.match(roomRegex);
  if (!m || !m[1]) return { cleanedLine: ascii };
  const rawRoom = m[1].trim();
  const roomVal = rawRoom.replace(/[:\-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 32);
  const cleanedLine = ascii.replace(rawRoom, ' ');
  return { room: roomVal, cleanedLine };
}

function extractInstructor(line: string): { instructor?: string; cleanedLine: string } {
  const instrRegex =
    /(?:^|[\s|,،:()\-])((?:أ\.?\s*د\.?|د\.|م\.|أ\.|الدكتور|الدكتورة|الأستاذ|المهندس|Dr\.?|Prof\.?|Eng\.?)\s*[\p{L}][\p{L}\s.]{1,28})/u;
  const m = line.match(instrRegex);
  if (!m || !m[1]) return { cleanedLine: line };
  // Stop instructor name before schedule noise or punctuation
  const rawFull = m[1]
    .split(/[|،,;()\-/\d]/)[0]
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 42);
  const cleanedLine = line.replace(rawFull, ' ');
  return { instructor: rawFull || undefined, cleanedLine };
}

function isLikelyHeaderOnlyLine(normLine: string): boolean {
  return /^(?:الجدول|جدول|اليوم|الوقت|الساعة|الساعه|المادة|الماده|المقرر|القاعة|القاعه|المحاضر|الاستاذ|الأستاذ|التخصص|المستوى|القسم|يوم)(?=$|\s)/.test(
    normLine
  );
}

function isSectionBoundaryLine(line: string): boolean {
  const norm = normalizeArabic(toAsciiDigits(line));
  if (
    /(?:^|\s)(?:تخصص|قسم|المستوى|مستوى|الفرقة|فرقة|الشعبة|شعبة|كلية|department|level|major)(?=$|[\s|,،:()\-])/i.test(
      norm
    )
  ) {
    return true;
  }
  // Standalone major header without a clock time (e.g., "الهندسة الميكانيكية" or "الهندسة المدنية - جدول المحاضرات")
  if (
    !/\d{1,2}:\d{2}/.test(line) &&
    line.length <= 75 &&
    /(?:^|\s)(?:الهندسة|هندسة|الميكانيك|الميكانيكا|الميكانيكية|المدني|المدنية|الكهرباء|الكهربائية|الحاسوب|علوم الحاسب|الطب|الصيدلة|الادارة)(?=$|[\s|,،:()\-])/.test(
      norm
    )
  ) {
    return true;
  }
  return false;
}

interface ScheduleFilterClause {
  raw: string;
  specificTokens: string[];
  practicalOnly: boolean;
  theoryOnly: boolean;
}

const CLAUSE_NOISE_TOKENS = new Set<string>([
  'جدول',
  'الجدول',
  'مستوي',
  'المستوي',
  'تخصص',
  'التخصص',
  'قسم',
  'القسم',
  'فرقه',
  'الفرقه',
  'شعبه',
  'الشعبه',
  'مواد',
  'المواد',
  'ماده',
  'الماده',
  'محاضرات',
  'محاضره',
  'عملي',
  'عمليه',
  'معمل',
  'معامل',
  'مختبر',
  'مختبرات',
  'ورشه',
  'ورش',
  'تطبيقات',
  'نظري',
  'نظريه',
  'lab',
  'labs',
  'practical',
  'theory',
  'schedule',
  'timetable',
  'level',
  'department',
  'major',
  'courses',
  'subjects',
]);

function extractRequestedPlanTitle(query: string): string | undefined {
  const clean = query.replace(/\s+/g, ' ').trim();
  if (!/(?:يفعل|فعل|تفعل|تفعيل|انشئ|سو|سوي|اعتمد|جهز|خطه|خطة|plan|activate|enable|create)/i.test(clean)) {
    return undefined;
  }
  const m = clean.match(
    /(?:ال)?خط[هة]\s+(?:ال)?(?:حق|تبع|لـ?)?\s*([\p{L}\p{N}]+(?:\s+[\p{L}\p{N}]+){0,2})/u
  );
  if (m && m[1]) {
    const candidate = m[1]
      .replace(/^(?:حق|تبع|الخاصه\s+ب|باسم)\s+/i, '')
      .replace(/\s+(?:و|بس|فقط|مع).*$/u, '')
      .trim();
    if (candidate && candidate.length >= 2) {
      return candidate.startsWith('خطة') ? candidate : `خطة ${candidate}`;
    }
  }
  return undefined;
}

function parseScheduleFilterClauses(query: string): ScheduleFilterClause[] {
  const norm = normalizeArabic(toAsciiDigits(query));
  if (!norm) return [];

  const segments = norm
    .split(/\s*(?:،|,|\+|\n|\band\b|\bثم\b)\s*|\s+و\s+|\s+(?=و(?:عملي|نظري|معمل|مختبر|ورشه|مواد|المواد|كل|جميع|تخصص|قسم|خطه|الخطه))/u)
    .map((s) => s.trim())
    .filter(Boolean);

  const clauses: ScheduleFilterClause[] = [];

  for (const seg of segments) {
    const hasPractical = /(?:^|\s|و|ب)(?:عملي|عمليه|معمل|معامل|مختبر|مختبرات|ورشه|ورش|تطبيقات|practical|lab|labs)(?=$|\s)/.test(
      seg
    );
    const hasTheory = /(?:^|\s|و|ب)(?:نظري|نظريه|theory)(?=$|\s)/.test(seg);
    const practicalOnly = hasPractical && !hasTheory;
    const theoryOnly = hasTheory && !hasPractical;

    const tokens = tokenizeSearchQuery(seg).filter(
      (tok) => !/^\d+$/.test(tok) && !CLAUSE_NOISE_TOKENS.has(normalizeArabic(tok))
    );

    if (tokens.length > 0 || practicalOnly || theoryOnly) {
      clauses.push({
        raw: seg,
        specificTokens: tokens,
        practicalOnly,
        theoryOnly,
      });
    }
  }

  return clauses;
}

interface FilteredCandidateLine {
  line: string;
  practicalOnly: boolean;
  theoryOnly: boolean;
}

function isPracticalLineText(line: string): boolean {
  const norm = normalizeArabic(toAsciiDigits(line));
  return /(?:^|[\s|،,()\-/])(?:عملي|عمليه|معمل|مختبر|ورشه|تطبيقات|lab|labs|practical)(?=$|[\s|،,()\-/])/i.test(
    norm
  );
}

function isTheoryLineText(line: string): boolean {
  const norm = normalizeArabic(toAsciiDigits(line));
  return /(?:^|[\s|،,()\-/])(?:نظري|نظريه|theory)(?=$|[\s|،,()\-/])/i.test(norm);
}

function filterPageLinesByClauses(
  rawText: string,
  clauses: ScheduleFilterClause[]
): FilteredCandidateLine[] {
  const rawLines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (rawLines.length === 0) return [];
  if (clauses.length === 0) {
    return rawLines.map((line) => ({ line, practicalOnly: false, theoryOnly: false }));
  }

  const sections: Array<{ heading: string; lines: string[] }> = [];
  let currentSection: { heading: string; lines: string[] } = { heading: '', lines: [] };

  for (const line of rawLines) {
    if (isSectionBoundaryLine(line) && currentSection.lines.length > 0) {
      sections.push(currentSection);
      currentSection = { heading: line, lines: [line] };
    } else {
      if (isSectionBoundaryLine(line) && !currentSection.heading) {
        currentSection.heading = line;
      }
      currentSection.lines.push(line);
    }
  }
  sections.push(currentSection);

  const scoreAgainstClause = (text: string, clause: ScheduleFilterClause): number => {
    const norm = normalizeArabic(toAsciiDigits(text));
    let s = 0;
    for (const tok of clause.specificTokens) {
      if (tok.length >= 2 && norm.includes(tok)) {
        s += 2;
      }
    }
    return s;
  };

  const specificClauses = clauses.filter((c) => c.specificTokens.length > 0);
  const globalPracticalOnly = clauses.length === 1 && clauses[0].practicalOnly;
  const globalTheoryOnly = clauses.length === 1 && clauses[0].theoryOnly;

  if (sections.length <= 1) {
    // Single-section page: check which clause(s) match this page's text
    const fullText = rawLines.join('\n');
    const matchedClauses = specificClauses.filter((c) => scoreAgainstClause(fullText, c) > 0);
    if (specificClauses.length > 0 && matchedClauses.length === 0) {
      return [];
    }
    const activeClause = matchedClauses.length === 1 ? matchedClauses[0] : null;
    return rawLines.map((line) => ({
      line,
      practicalOnly: activeClause ? activeClause.practicalOnly : globalPracticalOnly,
      theoryOnly: activeClause ? activeClause.theoryOnly : globalTheoryOnly,
    }));
  }

  const selected: FilteredCandidateLine[] = [];
  let anySectionMatched = false;

  for (const sec of sections) {
    const headerOrBody = sec.heading || sec.lines.slice(0, 2).join(' ');
    let bestClause: ScheduleFilterClause | null = null;
    let bestScore = 0;
    for (const c of specificClauses) {
      const sc = scoreAgainstClause(headerOrBody, c);
      if (sc > bestScore) {
        bestScore = sc;
        bestClause = c;
      }
    }
    if (bestScore > 0 && bestClause) {
      anySectionMatched = true;
      for (const line of sec.lines) {
        selected.push({
          line,
          practicalOnly: bestClause.practicalOnly,
          theoryOnly: bestClause.theoryOnly,
        });
      }
    }
  }

  if (anySectionMatched) {
    return selected;
  }

  // Fallback if headings didn't name the department directly
  return rawLines.map((line) => ({
    line,
    practicalOnly: globalPracticalOnly,
    theoryOnly: globalTheoryOnly,
  }));
}

function cleanSubjectCandidate(raw: string, dayMatchText?: string, timeSlice?: string): string {
  let working = toAsciiDigits(raw);
  if (dayMatchText) {
    working = working.replace(dayMatchText, ' ');
  }
  if (timeSlice) {
    working = working.replace(timeSlice, ' ');
  }

  working = working
    .replace(/(?:^|\s)(?:يوم|الساعة|الساعه|من|إلى|الى|حتى|المادة|الماده|المقرر|محاضرة|محاضره)(?=$|\s)/gi, ' ')
    .replace(/[|،,;()[\]{}–—_]+/g, ' ')
    .replace(/(?:^|\s)[-/:]+(?:\s|$)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Strip stray single leading/trailing punctuation or pure digits
  working = working.replace(/^[\d.\-:\s]+(?=\p{L})/u, '').trim();

  const norm = normalizeArabic(working);
  if (!working || working.length < 2 || isLikelyHeaderOnlyLine(norm)) {
    return '';
  }
  return working.slice(0, 80);
}

export function shouldTryLocalScheduleFallback(query: string, pages?: PdfPageText[]): boolean {
  if (!pages || pages.length === 0) return false;
  const normQ = normalizeArabic(query);
  if (
    /(جدول|محاضر|مواد|تخصص|مستوى|ميكانيك|هندسه|كهربا|مدني|حاسوب|طب|صيدل|اداره|مقررات|ساعات|مواعيد|اضف|استخرج|schedule|timetable|level|major|department|courses)/.test(
      normQ
    )
  ) {
    return true;
  }
  // Check if the PDF itself looks like a schedule (weekdays + clock times)
  const sample = pages
    .slice(0, 6)
    .map((p) => p.text)
    .join('\n');
  return /(الأحد|الاحد|الاثنين|الثلاثاء|الأربعاء|الخميس|السبت)/.test(sample) && /\d{1,2}:\d{2}/.test(sample);
}

/**
 * Pure local browser-side parser: locates specialization/level pages inside pdf.js page texts,
 * parses subjects and weekly lecture slots without any external server, and generates tool calls
 * ready to persist into IndexedDB (TasksTab & Library/Schedule).
 */
export function extractLocalScheduleFromPdfPages(
  pages: PdfPageText[],
  query: string,
  language: 'ar' | 'en' = 'ar'
): LocalPdfScheduleExtractionResult {
  const relevance = selectRelevantPdfPages(pages, query, {
    maxPages: 12,
    maxChars: 28000,
  });

  if (!relevance.hasExtractableText || relevance.selectedPages.length === 0) {
    return {
      foundSchedule: false,
      selectedPages: [],
      subjects: [],
      lectures: [],
      toolCalls: [],
      markdownSummary: '',
      fallbackExcerptSummary: '',
    };
  }

  const pageMap = new Map(pages.map((p) => [p.page, p.text]));
  const clauses = parseScheduleFilterClauses(query);
  const specificClauses = clauses.filter((c) => c.specificTokens.length > 0);
  const requestedPlanTitle = extractRequestedPlanTitle(query);

  // Include ALL pages matching at least one requested clause/topic (e.g. both Mechanical AND Civil)
  const matchingPages = relevance.selectedPages.filter((pageNum) => {
    if (specificClauses.length === 0) return true;
    const raw = normalizeArabic(toAsciiDigits(pageMap.get(pageNum) || ''));
    return specificClauses.some((c) =>
      c.specificTokens.some((tok) => tok.length >= 2 && raw.includes(tok))
    );
  });

  const targetPages = matchingPages.length > 0 ? matchingPages : relevance.selectedPages;

  const lectures: ParsedLocalLecture[] = [];
  const seenLectureKeys = new Set<string>();
  const subjectMap = new Map<string, { name: string; instructor?: string }>();

  for (const pageNum of targetPages) {
    const rawPageText = pageMap.get(pageNum) || '';
    const candidateLines = filterPageLinesByClauses(rawPageText, clauses);

    let activeDay: { dayOfWeek: number; dayNameAr: string } | null = null;

    for (const { line, practicalOnly, theoryOnly } of candidateLines) {
      const dayFound = findDayInLine(line);
      const timeFound = extractTimeRangeFromLine(line);

      if (dayFound && !timeFound) {
        // Standalone day heading (e.g. "يوم الأحد")
        activeDay = { dayOfWeek: dayFound.dayOfWeek, dayNameAr: dayFound.dayNameAr };
        continue;
      }

      if (!timeFound) {
        continue;
      }

      const isPractical = isPracticalLineText(line);
      const isTheory = isTheoryLineText(line);

      if (practicalOnly && (!isPractical || (isTheory && !isPractical))) {
        continue;
      }
      if (theoryOnly && isPractical && !isTheory) {
        continue;
      }

      const effectiveDay = dayFound
        ? { dayOfWeek: dayFound.dayOfWeek, dayNameAr: dayFound.dayNameAr }
        : activeDay;

      if (!effectiveDay) {
        continue;
      }

      const roomRes = extractRoom(line);
      const instrRes = extractInstructor(roomRes.cleanedLine);
      const subjectName = cleanSubjectCandidate(
        instrRes.cleanedLine,
        dayFound?.matchText,
        timeFound.matchedSlice
      );

      if (!subjectName) {
        continue;
      }

      const normSubjectKey = normalizeArabic(subjectName);
      const dedupeKey = `${effectiveDay.dayOfWeek}|${timeFound.startTime}|${normSubjectKey}`;
      if (seenLectureKeys.has(dedupeKey)) {
        continue;
      }
      seenLectureKeys.add(dedupeKey);

      if (!subjectMap.has(normSubjectKey)) {
        subjectMap.set(normSubjectKey, {
          name: subjectName,
          instructor: instrRes.instructor,
        });
      } else if (instrRes.instructor && !subjectMap.get(normSubjectKey)?.instructor) {
        subjectMap.get(normSubjectKey)!.instructor = instrRes.instructor;
      }

      lectures.push({
        subjectName: subjectMap.get(normSubjectKey)!.name,
        dayNameAr: effectiveDay.dayNameAr,
        dayOfWeek: effectiveDay.dayOfWeek,
        startTime: timeFound.startTime,
        endTime: timeFound.endTime,
        room: roomRes.room,
        instructor: instrRes.instructor,
      });
    }
  }

  const subjects = Array.from(subjectMap.values());
  const pagesListText = relevance.selectedPages.join('، ');
  const targetPagesListText = targetPages.join('، ');

  if (lectures.length === 0) {
    return {
      foundSchedule: false,
      selectedPages: relevance.selectedPages,
      planTitle: requestedPlanTitle,
      subjects: [],
      lectures: [],
      toolCalls: [],
      markdownSummary: '',
      fallbackExcerptSummary:
        language === 'ar'
          ? [
              `تم البحث محلياً داخل صفحات الـ PDF والعثور على المحتوى ذي الصلة في الصفحات (${pagesListText}) من أصل ${relevance.totalPages} صفحة:`,
              '',
              relevance.extractedText,
            ].join('\n')
          : [
              `Searched the PDF locally and matched relevant pages (${pagesListText}) of ${relevance.totalPages}:`,
              '',
              relevance.extractedText,
            ].join('\n'),
    };
  }

  const toolCalls: UnifiedAiToolCall[] = [];
  if (requestedPlanTitle) {
    toolCalls.push({
      name: 'manage_study_plan',
      args: {
        op: 'switch',
        title: requestedPlanTitle,
        clearLectures: true,
      },
    });
  }
  toolCalls.push(
    {
      name: 'manage_subjects',
      args: {
        operations: subjects.map((s) => ({
          op: 'add',
          name: s.name,
          ...(s.instructor ? { instructor: s.instructor } : {}),
        })),
      },
    },
    {
      name: 'manage_lectures',
      args: {
        operations: lectures.map((l) => ({
          op: 'add',
          subjectName: l.subjectName,
          dayOfWeek: l.dayOfWeek,
          dayNameAr: l.dayNameAr,
          startTime: l.startTime,
          endTime: l.endTime,
          ...(l.room ? { room: l.room } : {}),
          ...(l.instructor ? { instructor: l.instructor } : {}),
        })),
      },
    }
  );

  const tableRows = lectures
    .map(
      (l) =>
        `| ${l.subjectName} | ${l.dayNameAr} | ${l.startTime} - ${l.endTime} | ${l.room || '—'} |`
    )
    .join('\n');

  const planBannerAr = requestedPlanTitle ? `وتفعيل **${requestedPlanTitle}** ` : '';
  const planBannerEn = requestedPlanTitle ? `and activated **${requestedPlanTitle}** ` : '';

  const markdownSummary =
    language === 'ar'
      ? [
          `تم البحث محلياً في ملف الـ PDF (الصفحات المطابقة: **${targetPagesListText}** من أصل ${relevance.totalPages} صفحة) ${planBannerAr}واستخراج **${subjects.length} مواد** و**${lectures.length} محاضرات** وحفظها مباشرة في تبويب المهام والجدول:`,
          '',
          '| المادة | اليوم | الوقت | القاعة |',
          '| --- | --- | --- | --- |',
          tableRows,
        ].join('\n')
      : [
          `Locally matched PDF pages **${targetPagesListText}** (of ${relevance.totalPages}) ${planBannerEn}and added **${subjects.length} subjects** and **${lectures.length} lectures** directly to your Tasks & Schedule:`,
          '',
          '| Subject | Day | Time | Room |',
          '| --- | --- | --- | --- |',
          tableRows,
        ].join('\n');

  return {
    foundSchedule: true,
    selectedPages: targetPages,
    planTitle: requestedPlanTitle,
    subjects,
    lectures,
    toolCalls,
    markdownSummary,
    fallbackExcerptSummary: relevance.extractedText,
  };
}
