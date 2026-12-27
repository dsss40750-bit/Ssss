import { normalizeArabic } from '../contract/arabic.ts';
import type { Flashcard } from '../contract/types.ts';

export type SelfQuizQuestionType = 'mcq' | 'true_false' | 'fill_blank' | 'short_answer';

export interface SelfQuizQuestion {
  id: string;
  type: SelfQuizQuestionType;
  question: string;
  options?: string[];
  correctOptionIndex?: number;
  correctAnswer: string;
  explanation: string;
  topic: string;
  sourcePage?: number | null;
  sourceQuote?: string;
}

export interface SelfQuizAnswerResult {
  questionId: string;
  userAnswer: string;
  correct: boolean;
}

export interface SelfQuizAttemptRecord {
  id: string;
  subjectId: string | null;
  subjectName: string;
  docId?: string | null;
  score: number;
  total: number;
  percent: number;
  weakTopics: string[];
  source: 'ai' | 'offline_cards';
  createdAt: string;
}

export interface SubjectQuizTrend {
  attempts: number;
  latestPercent: number;
  previousPercent: number | null;
  direction: 'up' | 'down' | 'flat' | 'none';
}

export const SELF_QUIZ_HISTORY_KEY = 'smax_self_quiz_history_v1';
export const MIN_QUIZ_SOURCE_CHARS = 80;

function normalizeTrueFalse(raw: string): 'true' | 'false' | null {
  const norm = normalizeArabic(raw);
  if (['صح', 'صحيح', 'صواب', 'true', 'yes', 'نعم', 't'].includes(norm)) return 'true';
  if (['خطا', 'خطأ', 'false', 'no', 'لا', 'f'].includes(norm)) return 'false';
  return null;
}

/**
 * Strictly validates structured quiz JSON from AI and rejects any malformed
 * or answerless question.
 */
export function validateAndNormalizeQuizQuestions(
  raw: unknown,
  options?: { allowedPages?: Set<number>; maxQuestions?: number }
): {
  valid: SelfQuizQuestion[];
  rejectedCount: number;
} {
  const list = Array.isArray(raw) ? raw : [];
  const maxQ = Math.max(1, Math.min(15, options?.maxQuestions ?? 15));
  const valid: SelfQuizQuestion[] = [];
  let rejectedCount = 0;

  for (let i = 0; i < list.length && valid.length < maxQ; i += 1) {
    const item = list[i];
    if (!item || typeof item !== 'object') {
      rejectedCount += 1;
      continue;
    }
    const r = item as Record<string, unknown>;
    const rawType = typeof r.type === 'string' ? r.type.trim().toLowerCase() : '';
    const type: SelfQuizQuestionType | null =
      rawType === 'mcq' ||
      rawType === 'true_false' ||
      rawType === 'fill_blank' ||
      rawType === 'short_answer'
        ? rawType
        : null;

    const question = typeof r.question === 'string' ? r.question.trim() : '';
    const explanation =
      typeof r.explanation === 'string' && r.explanation.trim()
        ? r.explanation.trim().slice(0, 600)
        : '';
    const topic =
      typeof r.topic === 'string' && r.topic.trim() ? r.topic.trim().slice(0, 80) : 'عام';
    const rawAnswer = typeof r.correctAnswer === 'string' ? r.correctAnswer.trim() : '';

    if (!type || question.length < 5) {
      rejectedCount += 1;
      continue;
    }

    let sourcePage: number | null = null;
    if (typeof r.sourcePage === 'number' && Number.isFinite(r.sourcePage) && r.sourcePage >= 1) {
      const p = Math.round(r.sourcePage);
      if (!options?.allowedPages || options.allowedPages.size === 0 || options.allowedPages.has(p)) {
        sourcePage = p;
      }
    }
    const sourceQuote =
      typeof r.sourceQuote === 'string' && r.sourceQuote.trim()
        ? r.sourceQuote.trim().slice(0, 260)
        : undefined;

    if (type === 'mcq') {
      const opts = Array.isArray(r.options)
        ? r.options
            .map((x) => (typeof x === 'string' ? x.trim() : ''))
            .filter((x) => x.length > 0)
            .slice(0, 6)
        : [];
      let correctIdx =
        typeof r.correctOptionIndex === 'number' && Number.isInteger(r.correctOptionIndex)
          ? r.correctOptionIndex
          : -1;
      if (correctIdx < 0 || correctIdx >= opts.length) {
        // Fallback match by text if exact option string matches correctAnswer
        if (rawAnswer) {
          correctIdx = opts.findIndex(
            (o) => normalizeArabic(o) === normalizeArabic(rawAnswer)
          );
        }
      }
      if (opts.length < 2 || correctIdx < 0 || correctIdx >= opts.length) {
        rejectedCount += 1;
        continue;
      }
      valid.push({
        id: `sq_${i}_${valid.length}`,
        type,
        question: question.slice(0, 600),
        options: opts,
        correctOptionIndex: correctIdx,
        correctAnswer: opts[correctIdx],
        explanation: explanation || opts[correctIdx],
        topic,
        sourcePage,
        sourceQuote,
      });
      continue;
    }

    if (type === 'true_false') {
      const tf = normalizeTrueFalse(rawAnswer);
      if (!tf) {
        rejectedCount += 1;
        continue;
      }
      valid.push({
        id: `sq_${i}_${valid.length}`,
        type,
        question: question.slice(0, 600),
        options: ['صح', 'خطأ'],
        correctOptionIndex: tf === 'true' ? 0 : 1,
        correctAnswer: tf === 'true' ? 'صح' : 'خطأ',
        explanation: explanation || (tf === 'true' ? 'صح' : 'خطأ'),
        topic,
        sourcePage,
        sourceQuote,
      });
      continue;
    }

    // fill_blank or short_answer
    if (!rawAnswer || rawAnswer.length < 1) {
      rejectedCount += 1;
      continue;
    }
    valid.push({
      id: `sq_${i}_${valid.length}`,
      type,
      question: question.slice(0, 600),
      correctAnswer: rawAnswer.slice(0, 400),
      explanation: explanation || rawAnswer.slice(0, 400),
      topic,
      sourcePage,
      sourceQuote,
    });
  }

  return { valid, rejectedCount };
}

export function gradeSelfQuizAnswer(
  question: SelfQuizQuestion,
  userAnswer: string | number
): boolean {
  if (question.type === 'mcq' || question.type === 'true_false') {
    if (typeof userAnswer === 'number') {
      return userAnswer === question.correctOptionIndex;
    }
    const raw = String(userAnswer || '').trim();
    if (question.type === 'true_false') {
      const u = normalizeTrueFalse(raw);
      const c = normalizeTrueFalse(question.correctAnswer);
      return Boolean(u && c && u === c);
    }
    return normalizeArabic(raw) === normalizeArabic(question.correctAnswer);
  }

  const uNorm = normalizeArabic(String(userAnswer || ''));
  const cNorm = normalizeArabic(question.correctAnswer);
  if (!uNorm || !cNorm) return false;
  if (uNorm === cNorm) return true;
  if (uNorm.length >= 3 && (cNorm.includes(uNorm) || uNorm.includes(cNorm))) {
    return true;
  }
  // Word overlap >= 60% for short_answer
  if (question.type === 'short_answer') {
    const cTokens = cNorm.split(/\s+/).filter((w) => w.length >= 2);
    if (cTokens.length >= 2) {
      const uSet = new Set(uNorm.split(/\s+/).filter((w) => w.length >= 2));
      const matched = cTokens.filter((w) => uSet.has(w)).length;
      return matched / cTokens.length >= 0.6;
    }
  }
  return false;
}

export function buildOfflineQuizFromFlashcards(
  cards: Flashcard[],
  maxQuestions = 10
): SelfQuizQuestion[] {
  const usable = cards.filter((c) => !c.deletedAt && c.front?.trim() && c.back?.trim());
  if (usable.length === 0) return [];
  const chosen = usable.slice(0, Math.max(1, Math.min(15, maxQuestions)));

  return chosen.map((card, idx) => {
    const topic = card.topic?.trim() || 'مراجعة البطاقات';
    if (card.cardType === 'mcq' && Array.isArray(card.options) && card.options.length >= 2) {
      const correctIdx =
        typeof card.correctOptionIndex === 'number' &&
        card.correctOptionIndex >= 0 &&
        card.correctOptionIndex < card.options.length
          ? card.correctOptionIndex
          : 0;
      return {
        id: `off_${card.id}_${idx}`,
        type: 'mcq',
        question: card.front.trim(),
        options: card.options,
        correctOptionIndex: correctIdx,
        correctAnswer: card.options[correctIdx],
        explanation: card.back.trim(),
        topic,
        sourcePage: card.page ?? null,
      };
    }

    if (card.cardType === 'true_false') {
      const tf = normalizeTrueFalse(card.back) ?? 'true';
      return {
        id: `off_${card.id}_${idx}`,
        type: 'true_false',
        question: card.front.trim(),
        options: ['صح', 'خطأ'],
        correctOptionIndex: tf === 'true' ? 0 : 1,
        correctAnswer: tf === 'true' ? 'صح' : 'خطأ',
        explanation: card.back.trim(),
        topic,
        sourcePage: card.page ?? null,
      };
    }

    // Build MCQ distractors from other cards if enough exist; else short answer
    if (usable.length >= 4 && idx % 2 === 0) {
      const distractors = usable
        .filter((other) => other.id !== card.id && normalizeArabic(other.back) !== normalizeArabic(card.back))
        .slice(0, 3)
        .map((other) => other.back.trim().slice(0, 120));
      if (distractors.length >= 2) {
        const correctOpt = card.back.trim().slice(0, 120);
        const options = [...distractors, correctOpt];
        const rotate = idx % options.length;
        const rotated = [...options.slice(rotate), ...options.slice(0, rotate)];
        const correctIdx = rotated.indexOf(correctOpt);
        return {
          id: `off_${card.id}_${idx}`,
          type: 'mcq',
          question: card.front.trim(),
          options: rotated,
          correctOptionIndex: correctIdx,
          correctAnswer: correctOpt,
          explanation: card.back.trim(),
          topic,
          sourcePage: card.page ?? null,
        };
      }
    }

    return {
      id: `off_${card.id}_${idx}`,
      type: card.cardType === 'cloze' ? 'fill_blank' : 'short_answer',
      question: card.front.trim(),
      correctAnswer: card.back.trim(),
      explanation: card.back.trim(),
      topic,
      sourcePage: card.page ?? null,
    };
  });
}

export function computeWeakTopicsFromQuiz(
  questions: SelfQuizQuestion[],
  results: SelfQuizAnswerResult[]
): string[] {
  const resultMap = new Map(results.map((r) => [r.questionId, r]));
  const counts = new Map<string, number>();
  for (const q of questions) {
    const res = resultMap.get(q.id);
    if (res && !res.correct) {
      const t = q.topic?.trim() || 'عام';
      counts.set(t, (counts.get(t) ?? 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([topic]) => topic);
}

export function loadSelfQuizHistory(): SelfQuizAttemptRecord[] {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(SELF_QUIZ_HISTORY_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as SelfQuizAttemptRecord[]) : [];
    }
  } catch {
    // ignore storage errors
  }
  return [];
}

export function saveSelfQuizAttempt(record: SelfQuizAttemptRecord): SelfQuizAttemptRecord[] {
  const next = [record, ...loadSelfQuizHistory()].slice(0, 100);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(SELF_QUIZ_HISTORY_KEY, JSON.stringify(next));
    }
  } catch {
    // ignore storage errors
  }
  return next;
}

export function computeSubjectQuizTrend(
  history: SelfQuizAttemptRecord[],
  subjectId: string | null
): SubjectQuizTrend {
  const filtered = history
    .filter((h) => (subjectId ? h.subjectId === subjectId : true))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  if (filtered.length === 0) {
    return { attempts: 0, latestPercent: 0, previousPercent: null, direction: 'none' };
  }
  const latestPercent = filtered[0].percent;
  const previousPercent = filtered.length >= 2 ? filtered[1].percent : null;
  let direction: SubjectQuizTrend['direction'] = 'flat';
  if (previousPercent === null) direction = 'flat';
  else if (latestPercent > previousPercent) direction = 'up';
  else if (latestPercent < previousPercent) direction = 'down';

  return {
    attempts: filtered.length,
    latestPercent,
    previousPercent,
    direction,
  };
}
