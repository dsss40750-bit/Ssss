import { isCardDue } from '../contract/sm2.ts';
import type { DocumentMeta, Flashcard, Subject } from '../contract/types.ts';

export const GENERAL_SUBJECT_KEY = '__general_subject__';
export const NO_DOCUMENT_KEY = '__no_document__';
export const GENERAL_TOPIC_KEY = '__general_topic__';

export interface FlashcardTopicFolder {
  key: string;
  label: string;
  isGeneral: boolean;
  cardCount: number;
  dueCount: number;
  cards: Flashcard[];
}

export interface FlashcardDocumentFolder {
  key: string;
  documentId: string | null;
  label: string;
  isFallback: boolean;
  topicCount: number;
  cardCount: number;
  dueCount: number;
  topics: FlashcardTopicFolder[];
  cards: Flashcard[];
}

export interface FlashcardSubjectFolder {
  key: string;
  subjectId: string | null;
  label: string;
  color: string;
  isGeneral: boolean;
  documentCount: number;
  cardCount: number;
  dueCount: number;
  documents: FlashcardDocumentFolder[];
  cards: Flashcard[];
}

export function cleanDocumentDisplayName(name?: string | null): string {
  if (!name) return '';
  return name.replace(/\.pdf$/i, '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
}

function normalizeFolderKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/\s+/g, ' ');
}

/**
 * Organizes active flashcards automatically into a clean 3-level hierarchy:
 * Subject Folder -> PDF Document Folder -> Topic/Lesson Folder -> Cards.
 * Legacy flashcards missing subjectId, documentId, or topic are placed cleanly
 * in fallback folders so zero cards are ever hidden or lost.
 */
export function buildFlashcardFolderTree(params: {
  flashcards: Flashcard[];
  subjects: Subject[];
  documents: DocumentMeta[];
  language?: 'ar' | 'en';
  now?: Date;
}): FlashcardSubjectFolder[] {
  const { flashcards, subjects, documents, language = 'ar', now = new Date() } = params;
  const isAr = language === 'ar';

  const subjectMap = new Map(subjects.filter((s) => !s.deletedAt).map((s) => [s.id, s]));
  const docMap = new Map(documents.filter((d) => !d.deletedAt).map((d) => [d.id, d]));

  interface TopicBucket {
    key: string;
    label: string;
    isGeneral: boolean;
    cards: Flashcard[];
    dueCount: number;
  }
  interface DocBucket {
    key: string;
    documentId: string | null;
    label: string;
    isFallback: boolean;
    topics: Map<string, TopicBucket>;
    cards: Flashcard[];
    dueCount: number;
  }
  interface SubBucket {
    key: string;
    subjectId: string | null;
    label: string;
    color: string;
    isGeneral: boolean;
    docs: Map<string, DocBucket>;
    cards: Flashcard[];
    dueCount: number;
  }

  const subBuckets = new Map<string, SubBucket>();

  for (const card of flashcards) {
    if (!card || card.deletedAt) continue;
    const due = isCardDue(card, now);

    // Infer subject from linked document if card itself is missing subjectId
    const linkedDoc = card.documentId ? docMap.get(card.documentId) : undefined;
    const resolvedSubId =
      card.subjectId && subjectMap.has(card.subjectId)
        ? card.subjectId
        : linkedDoc?.subjectId && subjectMap.has(linkedDoc.subjectId)
          ? linkedDoc.subjectId
          : null;
    const subjectObj = resolvedSubId ? subjectMap.get(resolvedSubId) : undefined;

    const subKey = subjectObj ? subjectObj.id : GENERAL_SUBJECT_KEY;
    let subBucket = subBuckets.get(subKey);
    if (!subBucket) {
      subBucket = {
        key: subKey,
        subjectId: subjectObj ? subjectObj.id : null,
        label: subjectObj ? subjectObj.name : isAr ? 'عام (بدون مادة)' : 'General',
        color: subjectObj?.color || '#64748b',
        isGeneral: !subjectObj,
        docs: new Map(),
        cards: [],
        dueCount: 0,
      };
      subBuckets.set(subKey, subBucket);
    }
    subBucket.cards.push(card);
    if (due) subBucket.dueCount += 1;

    const docKey = linkedDoc ? linkedDoc.id : NO_DOCUMENT_KEY;
    let docBucket = subBucket.docs.get(docKey);
    if (!docBucket) {
      docBucket = {
        key: docKey,
        documentId: linkedDoc ? linkedDoc.id : null,
        label: linkedDoc
          ? cleanDocumentDisplayName(linkedDoc.name) || (isAr ? 'مستند PDF' : 'PDF Document')
          : isAr
            ? 'بطاقات عامة (بدون ملف)'
            : 'General Cards',
        isFallback: !linkedDoc,
        topics: new Map(),
        cards: [],
        dueCount: 0,
      };
      subBucket.docs.set(docKey, docBucket);
    }
    docBucket.cards.push(card);
    if (due) docBucket.dueCount += 1;

    const rawTopic = typeof card.topic === 'string' ? card.topic.trim() : '';
    const topicKey = rawTopic ? `topic:${normalizeFolderKey(rawTopic)}` : GENERAL_TOPIC_KEY;
    let topicBucket = docBucket.topics.get(topicKey);
    if (!topicBucket) {
      topicBucket = {
        key: topicKey,
        label: rawTopic || (isAr ? 'بطاقات عامة' : 'General'),
        isGeneral: !rawTopic,
        cards: [],
        dueCount: 0,
      };
      docBucket.topics.set(topicKey, topicBucket);
    }
    topicBucket.cards.push(card);
    if (due) topicBucket.dueCount += 1;
  }

  const folders: FlashcardSubjectFolder[] = [];
  for (const sub of subBuckets.values()) {
    const docFolders: FlashcardDocumentFolder[] = [];
    for (const doc of sub.docs.values()) {
      const topicFolders: FlashcardTopicFolder[] = Array.from(doc.topics.values())
        .map((t) => ({
          key: t.key,
          label: t.label,
          isGeneral: t.isGeneral,
          cardCount: t.cards.length,
          dueCount: t.dueCount,
          cards: t.cards,
        }))
        .sort((a, b) => {
          if (a.isGeneral !== b.isGeneral) return a.isGeneral ? 1 : -1;
          return a.label.localeCompare(b.label, isAr ? 'ar' : 'en');
        });

      docFolders.push({
        key: doc.key,
        documentId: doc.documentId,
        label: doc.label,
        isFallback: doc.isFallback,
        topicCount: topicFolders.length,
        cardCount: doc.cards.length,
        dueCount: doc.dueCount,
        topics: topicFolders,
        cards: doc.cards,
      });
    }

    docFolders.sort((a, b) => {
      if (a.isFallback !== b.isFallback) return a.isFallback ? 1 : -1;
      return b.dueCount - a.dueCount || a.label.localeCompare(b.label, isAr ? 'ar' : 'en');
    });

    folders.push({
      key: sub.key,
      subjectId: sub.subjectId,
      label: sub.label,
      color: sub.color,
      isGeneral: sub.isGeneral,
      documentCount: docFolders.length,
      cardCount: sub.cards.length,
      dueCount: sub.dueCount,
      documents: docFolders,
      cards: sub.cards,
    });
  }

  return folders.sort((a, b) => {
    if (a.isGeneral !== b.isGeneral) return a.isGeneral ? 1 : -1;
    return b.dueCount - a.dueCount || a.label.localeCompare(b.label, isAr ? 'ar' : 'en');
  });
}

/**
 * Returns unique existing topic folder names already used in a given PDF document
 * so the reader modal can offer quick one-tap reuse chips.
 */
export function getTopicsForDocument(
  flashcards: Flashcard[],
  documentId?: string | null
): string[] {
  if (!documentId) return [];
  const seen = new Map<string, string>();
  for (const card of flashcards) {
    if (!card || card.deletedAt || card.documentId !== documentId) continue;
    const raw = typeof card.topic === 'string' ? card.topic.trim() : '';
    if (!raw) continue;
    const key = normalizeFolderKey(raw);
    if (!seen.has(key)) seen.set(key, raw);
  }
  return Array.from(seen.values()).slice(0, 12);
}

/**
 * Formats the automatic folder path shown to the user inside the PDF reader and toasts.
 */
export function formatFlashcardFolderPath(params: {
  subjectName?: string | null;
  documentName?: string | null;
  topic?: string | null;
  language?: 'ar' | 'en';
}): string {
  const isAr = (params.language ?? 'ar') === 'ar';
  const sub = params.subjectName?.trim() || (isAr ? 'عام' : 'General');
  const doc = cleanDocumentDisplayName(params.documentName) || (isAr ? 'ملف PDF' : 'PDF');
  const topic = params.topic?.trim() || (isAr ? 'بطاقات عامة' : 'General');
  return isAr ? `${sub} ‹ ${doc} ‹ ${topic}` : `${sub} › ${doc} › ${topic}`;
}

/**
 * Filters flashcards by a free-text search across question, answer, and topic.
 */
export function searchFlashcards(flashcards: Flashcard[], query: string): Flashcard[] {
  const q = normalizeFolderKey(query);
  if (!q) return [];
  return flashcards.filter((c) => {
    if (!c || c.deletedAt) return false;
    return (
      normalizeFolderKey(c.front || '').includes(q) ||
      normalizeFolderKey(c.back || '').includes(q) ||
      normalizeFolderKey(c.topic || '').includes(q)
    );
  });
}
