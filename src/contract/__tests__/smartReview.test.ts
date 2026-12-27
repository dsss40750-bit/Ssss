import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateSm2 } from '../sm2.ts';
import type { Flashcard, Subject } from '../types.ts';
import {
  buildComprehensiveQuiz,
  buildDailySuggestedSession,
  computeWeakTopics,
  generateDraftCardsFromPages,
  getCardType,
} from '../../core/smartReview.ts';

function makeCard(overrides: Partial<Flashcard> = {}): Flashcard {
  const now = new Date('2026-01-01T00:00:00.000Z').toISOString();
  return {
    id: overrides.id ?? 'c1',
    createdAt: now,
    updatedAt: now,
    deviceId: 'dev',
    rev: 1,
    front: 'سؤال',
    back: 'جواب',
    ease: 2.5,
    interval: 0,
    reps: 0,
    due: now,
    ...overrides,
  };
}

test('Smart Review: old cards default cleanly to qa and SM-2 results stay unchanged', () => {
  const legacyCard = makeCard({ cardType: undefined });
  assert.equal(getCardType(legacyCard), 'qa');

  const now = new Date('2026-01-01T00:00:00.000Z');
  const res = calculateSm2(legacyCard, 4, now);
  assert.equal(res.reps, 1);
  assert.equal(res.interval, 1);
  assert.equal(res.ease, 2.5);
});

test('Smart Review: generates draft flashcards locally from selected PDF pages', () => {
  const drafts = generateDraftCardsFromPages({
    docId: 'doc-1',
    docName: 'فيزياء.pdf',
    subjectId: 'sub-1',
    pages: [
      {
        page: 4,
        text: 'الطاقة الحركية: هي الطاقة التي يمتلكها الجسم بسبب حركته.\nالكتلة هي مقدار ما يحتويه الجسم من مادة وتقاس بالكيلوجرام.',
      },
    ],
  });
  assert.ok(drafts.length >= 1, 'Expected at least 1 generated draft card');
  assert.equal(drafts[0].page, 4);
  assert.equal(drafts[0].documentId, 'doc-1');
  assert.equal(drafts[0].selected, true);
});

test('Smart Review: weak topics, comprehensive quiz, and daily 10-card session prioritize lapses', () => {
  const subjects: Subject[] = [
    {
      id: 'sub-phys',
      name: 'الفيزياء',
      color: '#0284c7',
      semester: '1',
      instructor: '',
      university: '',
      progress: 0,
      createdAt: '',
      updatedAt: '',
      deviceId: 'dev',
      rev: 1,
    },
    {
      id: 'sub-math',
      name: 'الرياضيات',
      color: '#10b981',
      semester: '1',
      instructor: '',
      university: '',
      progress: 0,
      createdAt: '',
      updatedAt: '',
      deviceId: 'dev',
      rev: 1,
    },
  ];
  const cards: Flashcard[] = [
    makeCard({
      id: 'c1',
      subjectId: 'sub-phys',
      topic: 'الديناميكا',
      front: 'قانون نيوتن',
      back: 'F=ma',
      reviewAttempts: 4,
      reviewLapses: 3,
      ease: 1.7,
    }),
    makeCard({
      id: 'c2',
      subjectId: 'sub-math',
      front: 'مشتقة x^2',
      back: '2x',
      reviewAttempts: 3,
      reviewLapses: 0,
      ease: 2.6,
    }),
    makeCard({
      id: 'c3',
      subjectId: 'sub-phys',
      cardType: 'true_false',
      front: 'الشغل كمية قياسية',
      back: 'صح',
    }),
  ];

  const weak = computeWeakTopics({ flashcards: cards, subjects });
  assert.ok(weak.length >= 1);
  assert.equal(weak[0].subjectId, 'sub-phys');

  const quiz = buildComprehensiveQuiz({
    flashcards: cards,
    selectedSubjectIds: ['sub-phys'],
    maxQuestions: 5,
  });
  assert.equal(quiz.length, 2);
  assert.ok(quiz.some((q) => q.cardType === 'true_false'));

  const daily = buildDailySuggestedSession({
    flashcards: cards,
    subjects,
    maxCards: 10,
    now: new Date('2026-01-02T00:00:00.000Z'),
  });
  assert.equal(daily[0].id, 'c1');
});
