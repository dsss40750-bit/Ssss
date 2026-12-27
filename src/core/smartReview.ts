import { isCardDue } from '../contract/sm2.ts';
import type { Flashcard, FlashcardType, Subject } from '../contract/types.ts';

export interface DraftFlashcard {
  tempId: string;
  front: string;
  back: string;
  cardType: FlashcardType;
  options?: string[];
  correctOptionIndex?: number;
  documentId?: string | null;
  page?: number | null;
  subjectId?: string | null;
  topic?: string | null;
  selected: boolean;
}

export interface QuizQuestion {
  cardId: string;
  subjectId: string | null;
  prompt: string;
  cardType: FlashcardType;
  options?: string[];
  correctOptionIndex?: number;
  expectedAnswer: string;
  page?: number | null;
  documentId?: string | null;
}

export interface QuizResultRecord {
  id: string;
  createdAt: string;
  subjectIds: string[];
  score: number;
  total: number;
  percent: number;
}

export interface WeakTopicEntry {
  key: string;
  label: string;
  subjectId: string | null;
  subjectName: string;
  cardCount: number;
  attempts: number;
  lapses: number;
  avgEase: number;
  weaknessScore: number;
}

export const QUIZ_HISTORY_KEY = 'smax_quiz_history_v1';

export function getCardType(card: Pick<Flashcard, 'cardType'>): FlashcardType {
  if (
    card.cardType === 'mcq' ||
    card.cardType === 'true_false' ||
    card.cardType === 'cloze'
  ) {
    return card.cardType;
  }
  return 'qa';
}

/**
 * Generates reviewable draft flashcards locally from selected PDF page texts.
 * Zero network calls required; user reviews and edits before saving.
 */
export function generateDraftCardsFromPages(params: {
  pages: Array<{ page: number; text: string }>;
  docId?: string | null;
  docName?: string;
  subjectId?: string | null;
  maxCards?: number;
}): DraftFlashcard[] {
  const { pages, docId = null, docName = '', subjectId = null, maxCards = 12 } = params;
  const drafts: DraftFlashcard[] = [];
  const seen = new Set<string>();

  for (const p of pages) {
    if (drafts.length >= maxCards) break;
    const rawLines = (p.text || '')
      .split(/[\n\r]+|(?<=[.؟!])\s+/)
      .map((l) => l.replace(/\s+/g, ' ').trim())
      .filter((l) => l.length >= 22 && l.length <= 280);

    for (const line of rawLines) {
      if (drafts.length >= maxCards) break;
      const key = line.slice(0, 50);
      if (seen.has(key)) continue;

      // Pattern 1: "term : definition" or "term - definition"
      const defMatch = line.match(/^([^:：\-–—]{3,55})[:：\-–—]\s*(.{12,200})$/);
      if (defMatch) {
        const term = defMatch[1].trim();
        const def = defMatch[2].trim();
        seen.add(key);
        drafts.push({
          tempId: `draft_${p.page}_${drafts.length}`,
          front: `ما المقصود بـ «${term}»؟`,
          back: def,
          cardType: 'qa',
          documentId: docId,
          page: p.page,
          subjectId,
          topic: term.slice(0, 40) || docName || null,
          selected: true,
        });
        continue;
      }

      // Pattern 2: Cloze card from an informative sentence with >= 6 words
      const words = line.split(/\s+/);
      if (words.length >= 6 && /(هو|هي|تساوي|يعرف|يُعرَّف|يستخدم|يتكون|تعتمد|is|are|equals|means)/i.test(line)) {
        const pivotIdx = Math.min(words.length - 1, Math.max(2, Math.floor(words.length * 0.6)));
        const hidden = words[pivotIdx].replace(/[.,،؛:()]/g, '');
        if (hidden.length >= 3) {
          const masked = words.map((w, i) => (i === pivotIdx ? '______' : w)).join(' ');
          seen.add(key);
          drafts.push({
            tempId: `draft_${p.page}_${drafts.length}`,
            front: `أكمل الفراغ: ${masked}`,
            back: hidden,
            cardType: 'cloze',
            documentId: docId,
            page: p.page,
            subjectId,
            topic: docName ? docName.replace(/\.pdf$/i, '').replace(/_/g, ' ').slice(0, 40) : null,
            selected: true,
          });
        }
      }
    }
  }

  return drafts;
}

export function buildComprehensiveQuiz(params: {
  flashcards: Flashcard[];
  selectedSubjectIds: string[];
  maxQuestions?: number;
}): QuizQuestion[] {
  const { flashcards, selectedSubjectIds, maxQuestions = 10 } = params;
  const active = flashcards.filter((c) => !c.deletedAt);
  const subSet = new Set(selectedSubjectIds);
  const pool =
    subSet.size > 0
      ? active.filter((c) => c.subjectId && subSet.has(c.subjectId))
      : active;
  if (pool.length === 0) return [];

  // Prefer cards with more lapses or lower ease
  const ordered = [...pool].sort(
    (a, b) =>
      (b.reviewLapses ?? 0) - (a.reviewLapses ?? 0) ||
      (a.ease || 2.5) - (b.ease || 2.5)
  );

  const selected = ordered.slice(0, Math.max(1, maxQuestions));
  return selected.map((card, idx) => {
    const type = getCardType(card);
    if (type === 'mcq' && Array.isArray(card.options) && card.options.length >= 2) {
      return {
        cardId: card.id,
        subjectId: card.subjectId ?? null,
        prompt: card.front,
        cardType: 'mcq',
        options: card.options,
        correctOptionIndex: card.correctOptionIndex ?? 0,
        expectedAnswer: card.options[card.correctOptionIndex ?? 0] ?? card.back,
        page: card.page ?? null,
        documentId: card.documentId ?? null,
      };
    }

    if (type === 'true_false') {
      const lower = card.back.trim().toLowerCase();
      const isTrue = /^(صح|صحيح|نعم|true|yes)/i.test(lower);
      return {
        cardId: card.id,
        subjectId: card.subjectId ?? null,
        prompt: card.front,
        cardType: 'true_false',
        options: ['صح', 'خطأ'],
        correctOptionIndex: isTrue ? 0 : 1,
        expectedAnswer: isTrue ? 'صح' : 'خطأ',
        page: card.page ?? null,
        documentId: card.documentId ?? null,
      };
    }

    // Turn qa / cloze into MCQ when we have enough distractor answers in pool
    const distractors = active
      .filter((other) => other.id !== card.id && other.back.trim() !== card.back.trim())
      .map((other) => other.back.trim())
      .slice(0, 20);
    const uniqueDistractors = Array.from(new Set(distractors)).slice(0, 3);
    if (uniqueDistractors.length >= 2) {
      const correctIdx = idx % (uniqueDistractors.length + 1);
      const options = [...uniqueDistractors];
      options.splice(correctIdx, 0, card.back.trim());
      return {
        cardId: card.id,
        subjectId: card.subjectId ?? null,
        prompt: card.front,
        cardType: 'mcq',
        options,
        correctOptionIndex: correctIdx,
        expectedAnswer: card.back.trim(),
        page: card.page ?? null,
        documentId: card.documentId ?? null,
      };
    }

    return {
      cardId: card.id,
      subjectId: card.subjectId ?? null,
      prompt: card.front,
      cardType: type,
      expectedAnswer: card.back,
      page: card.page ?? null,
      documentId: card.documentId ?? null,
    };
  });
}

export function computeWeakTopics(params: {
  flashcards: Flashcard[];
  subjects: Subject[];
  limit?: number;
}): WeakTopicEntry[] {
  const { flashcards, subjects, limit = 5 } = params;
  const active = flashcards.filter((c) => !c.deletedAt);
  const subjectMap = new Map(subjects.map((s) => [s.id, s.name]));
  const buckets = new Map<
    string,
    { subjectId: string | null; subjectName: string; topic: string; cards: Flashcard[] }
  >();

  for (const card of active) {
    const subId = card.subjectId ?? null;
    const subName = subId ? subjectMap.get(subId) ?? 'مادة أخرى' : 'عام';
    const topicLabel = (card.topic || '').trim();
    const key = `${subId || 'general'}::${topicLabel || 'all'}`;
    const existing = buckets.get(key);
    if (existing) {
      existing.cards.push(card);
    } else {
      buckets.set(key, {
        subjectId: subId,
        subjectName: subName,
        topic: topicLabel,
        cards: [card],
      });
    }
  }

  const entries: WeakTopicEntry[] = [];
  for (const [key, b] of buckets.entries()) {
    const attempts = b.cards.reduce((s, c) => s + (c.reviewAttempts ?? 0), 0);
    const lapses = b.cards.reduce((s, c) => s + (c.reviewLapses ?? 0), 0);
    const avgEase =
      b.cards.reduce((s, c) => s + (c.ease || 2.5), 0) / Math.max(1, b.cards.length);
    const lapseRate = attempts > 0 ? lapses / attempts : 0;
    const easePenalty = Math.max(0, 2.5 - avgEase);
    const weaknessScore = Math.round((lapseRate * 70 + easePenalty * 40 + lapses * 5) * 10) / 10;

    if (weaknessScore > 0 || lapses > 0 || avgEase < 2.4) {
      entries.push({
        key,
        label: b.topic ? `${b.subjectName} · ${b.topic}` : b.subjectName,
        subjectId: b.subjectId,
        subjectName: b.subjectName,
        cardCount: b.cards.length,
        attempts,
        lapses,
        avgEase: Math.round(avgEase * 100) / 100,
        weaknessScore,
      });
    }
  }

  return entries.sort((a, b) => b.weaknessScore - a.weaknessScore).slice(0, limit);
}

export function buildDailySuggestedSession(params: {
  flashcards: Flashcard[];
  subjects: Subject[];
  maxCards?: number;
  now?: Date;
}): Flashcard[] {
  const { flashcards, subjects, maxCards = 10, now = new Date() } = params;
  const active = flashcards.filter((c) => !c.deletedAt);
  if (active.length === 0) return [];

  const weakIds = new Set(
    computeWeakTopics({ flashcards: active, subjects, limit: 5 })
      .map((w) => w.subjectId)
      .filter((id): id is string => Boolean(id))
  );

  const scored = active.map((card) => {
    const due = isCardDue(card, now);
    const isWeak = card.subjectId ? weakIds.has(card.subjectId) : false;
    const lapseBonus = (card.reviewLapses ?? 0) * 10;
    const easeBonus = Math.max(0, (2.5 - (card.ease || 2.5)) * 20);
    const score = (due ? 100 : 0) + (isWeak ? 35 : 0) + lapseBonus + easeBonus;
    return { card, score, due };
  });

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.max(1, maxCards))
    .map((x) => x.card);
}

export function loadQuizHistory(): QuizResultRecord[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(QUIZ_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as QuizResultRecord[]).slice(0, 30) : [];
  } catch {
    return [];
  }
}

export function saveQuizResult(record: Omit<QuizResultRecord, 'id' | 'createdAt' | 'percent'>): QuizResultRecord {
  const percent = record.total > 0 ? Math.round((record.score / record.total) * 100) : 0;
  const entry: QuizResultRecord = {
    id: `quiz_${Date.now().toString(36)}`,
    createdAt: new Date().toISOString(),
    subjectIds: record.subjectIds,
    score: record.score,
    total: record.total,
    percent,
  };
  try {
    if (typeof localStorage !== 'undefined') {
      const next = [entry, ...loadQuizHistory()].slice(0, 30);
      localStorage.setItem(QUIZ_HISTORY_KEY, JSON.stringify(next));
    }
  } catch {
    // ignore storage errors
  }
  return entry;
}
