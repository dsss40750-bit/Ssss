import assert from 'node:assert/strict';
import test from 'node:test';
import type { DocumentMeta, Flashcard, Subject } from '../types.ts';
import {
  GENERAL_SUBJECT_KEY,
  GENERAL_TOPIC_KEY,
  NO_DOCUMENT_KEY,
  buildFlashcardFolderTree,
  formatFlashcardFolderPath,
  getTopicsForDocument,
  searchFlashcards,
} from '../../core/flashcardFolders.ts';
import {
  buildSmartFlashcardsPrompt,
  parseGeneratedFlashcardsJson,
} from '../../../server/geminiProvider.ts';

const baseMeta = {
  createdAt: '2026-09-01T00:00:00.000Z',
  updatedAt: '2026-09-01T00:00:00.000Z',
  deviceId: 'dev-1',
  rev: 1,
};

function makeCard(overrides: Partial<Flashcard> & { id: string; front: string; back: string }): Flashcard {
  return {
    ...baseMeta,
    ease: 2.5,
    interval: 0,
    reps: 0,
    due: '2026-09-01T00:00:00.000Z',
    ...overrides,
  };
}

test('buildFlashcardFolderTree organizes cards into Subject -> PDF Document -> Topic -> Cards with accurate counts', () => {
  const subjects: Subject[] = [
    { ...baseMeta, id: 'sub-phys', name: 'الفيزياء', color: '#0284c7', semester: '', instructor: '', university: '', progress: 0 },
    { ...baseMeta, id: 'sub-math', name: 'الرياضيات', color: '#10b981', semester: '', instructor: '', university: '', progress: 0 },
  ];
  const documents: DocumentMeta[] = [
    { ...baseMeta, id: 'doc-mech', name: 'مذكرة_الميكانيك.pdf', size: 100, contentHash: 'h1', pageCount: 20, subjectId: 'sub-phys' },
    { ...baseMeta, id: 'doc-calc', name: 'تفاضل_وتكامل.pdf', size: 100, contentHash: 'h2', pageCount: 30, subjectId: 'sub-math' },
  ];

  const now = new Date('2026-10-01T00:00:00.000Z');
  const cards: Flashcard[] = [
    // Subject inferred from documentId
    makeCard({ id: 'c1', front: 'قانون نيوتن الأول', back: 'القصور الذاتي', documentId: 'doc-mech', topic: 'قوانين نيوتن', due: '2026-09-20T00:00:00.000Z' }),
    // Same topic with extra spaces & hamza variant -> merged into same topic folder!
    makeCard({ id: 'c2', front: 'قانون نيوتن الثاني', back: 'F = ma', subjectId: 'sub-phys', documentId: 'doc-mech', topic: '  قوانين  نيوتن ', due: '2026-12-01T00:00:00.000Z' }),
    // Different topic inside same PDF
    makeCard({ id: 'c3', front: 'تعريف الشغل', back: 'W = F·d', subjectId: 'sub-phys', documentId: 'doc-mech', topic: 'الشغل والطاقة', due: '2026-09-25T00:00:00.000Z' }),
    // Legacy card inside PDF without topic -> general topic bucket
    makeCard({ id: 'c4', front: 'وحدة القوة', back: 'النيوتن', subjectId: 'sub-phys', documentId: 'doc-mech' }),
    // Legacy card inside subject without PDF -> NO_DOCUMENT_KEY
    makeCard({ id: 'c5', front: 'سؤال عام بالرياضيات', back: 'جواب', subjectId: 'sub-math' }),
    // Completely uncategorized legacy card -> GENERAL_SUBJECT_KEY
    makeCard({ id: 'c6', front: 'بطاقة قديمة', back: 'إجابة قديمة' }),
    // Deleted card -> ignored completely
    makeCard({ id: 'c7', front: 'محذوفة', back: 'لا تظهر', subjectId: 'sub-phys', documentId: 'doc-mech', deletedAt: '2026-09-10T00:00:00.000Z' }),
  ];

  const tree = buildFlashcardFolderTree({ flashcards: cards, subjects, documents, language: 'ar', now });
  assert.equal(tree.length, 3);

  // General bucket sorted last
  assert.equal(tree[tree.length - 1].key, GENERAL_SUBJECT_KEY);
  assert.equal(tree[tree.length - 1].cardCount, 1);

  const phys = tree.find((s) => s.subjectId === 'sub-phys');
  assert.ok(phys);
  assert.equal(phys.cardCount, 4);
  assert.equal(phys.dueCount, 3); // c1, c3, c4 due; c2 not due
  assert.equal(phys.documentCount, 1);

  const mechDoc = phys.documents[0];
  assert.equal(mechDoc.label, 'مذكرة الميكانيك');
  assert.equal(mechDoc.topicCount, 3); // الشغل والطاقة, قوانين نيوتن, general

  const newtonTopic = mechDoc.topics.find((t) => t.label === 'قوانين نيوتن');
  assert.ok(newtonTopic);
  assert.equal(newtonTopic.cardCount, 2);
  assert.equal(newtonTopic.dueCount, 1);

  const generalTopic = mechDoc.topics.find((t) => t.key === GENERAL_TOPIC_KEY);
  assert.ok(generalTopic);
  assert.equal(generalTopic.cardCount, 1);

  const math = tree.find((s) => s.subjectId === 'sub-math');
  assert.ok(math);
  assert.equal(math.documents[0].key, NO_DOCUMENT_KEY);
});

test('getTopicsForDocument, formatFlashcardFolderPath, and searchFlashcards work cleanly', () => {
  const cards: Flashcard[] = [
    makeCard({ id: '1', front: 'ما هو التسارع؟', back: 'معدل تغير السرعة', documentId: 'doc-1', topic: 'الحركة الخطية' }),
    makeCard({ id: '2', front: 'قانون أوم', back: 'V = IR', documentId: 'doc-1', topic: 'الكهرباء' }),
    makeCard({ id: '3', front: 'بطاقة أخرى', back: 'نص', documentId: 'doc-1', topic: 'الحركة الخطية' }),
    makeCard({ id: '4', front: 'من ملف آخر', back: 'نص', documentId: 'doc-2', topic: 'موضوع آخر' }),
  ];

  assert.deepEqual(getTopicsForDocument(cards, 'doc-1'), ['الحركة الخطية', 'الكهرباء']);
  assert.equal(
    formatFlashcardFolderPath({
      subjectName: 'الفيزياء',
      documentName: 'ملخص_الفصل_1.pdf',
      topic: 'الحركة الخطية',
      language: 'ar',
    }),
    'الفيزياء ‹ ملخص الفصل 1 ‹ الحركة الخطية'
  );
  assert.equal(searchFlashcards(cards, 'أوم').length, 1);
  assert.equal(searchFlashcards(cards, 'الحركة الخطيه').length, 2);
});

test('buildSmartFlashcardsPrompt includes user topic, custom instructions, style, and count', () => {
  const built = buildSmartFlashcardsPrompt({
    sourceText: '',
    pages: [{ page: 4, text: 'قانون نيوتن الثاني: F = m * a' }],
    topic: 'قوانين نيوتن',
    instructions: 'ركز على القوانين والمسائل المتوقعة',
    count: 8,
    cardStyle: 'mcq',
    subjectName: 'الفيزياء',
    documentName: 'مذكرة الميكانيك.pdf',
    language: 'ar',
  });

  assert.equal(built.count, 8);
  assert.match(built.systemInstruction, /عالية القيمة الامتحانية/);
  assert.match(built.userPrompt, /قوانين نيوتن/);
  assert.match(built.userPrompt, /ركز على القوانين والمسائل المتوقعة/);
  assert.match(built.userPrompt, /\[PAGE 4\]/);
  assert.match(built.userPrompt, /8 بطاقات/);
  assert.match(built.userPrompt, /mcq/);
});

test('parseGeneratedFlashcardsJson parses markdown-fenced JSON, clamps MCQ indices, and enforces topic', () => {
  const raw = `\`\`\`json
  [
    {
      "front": "ما وحدة قياس القوة؟",
      "back": "",
      "cardType": "mcq",
      "options": ["نيوتن", "جول", "واط", "باسكال"],
      "correctOptionIndex": 9,
      "topic": "مقترح مختلف",
      "page": 5
    },
    {
      "front": "تزداد المقاومة بزيادة الطول",
      "back": "صح",
      "cardType": "true_false"
    },
    {
      "front": "بطاقة ناقصة بدون خيارات كافية",
      "back": "إجابة صالحة",
      "cardType": "mcq",
      "options": ["خيار واحد فقط"]
    },
    {
      "front": "",
      "back": "يجب تجاهلها"
    }
  ]
  \`\`\``;

  const parsed = parseGeneratedFlashcardsJson(raw, {
    forcedTopic: 'القوة والحركة',
    maxCards: 10,
    defaultPage: 2,
  });

  assert.equal(parsed.length, 3);
  assert.equal(parsed[0].cardType, 'mcq');
  assert.equal(parsed[0].correctOptionIndex, 3); // clamped from 9 to last option
  assert.equal(parsed[0].back, 'باسكال'); // filled from clamped option
  assert.equal(parsed[0].topic, 'القوة والحركة'); // forced topic overrides model suggestion
  assert.equal(parsed[0].page, 5);
  assert.equal(parsed[1].cardType, 'true_false');
  assert.equal(parsed[1].page, 2); // falls back to defaultPage
  assert.equal(parsed[2].cardType, 'qa'); // invalid MCQ gracefully downgraded to qa
});
