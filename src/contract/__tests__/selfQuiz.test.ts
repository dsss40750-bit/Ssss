import test from 'node:test';
import assert from 'node:assert/strict';
import type { Flashcard } from '../types.ts';
import {
  buildOfflineQuizFromFlashcards,
  computeSubjectQuizTrend,
  computeWeakTopicsFromQuiz,
  gradeSelfQuizAnswer,
  validateAndNormalizeQuizQuestions,
} from '../../core/selfQuiz.ts';

test('selfQuiz validates all 4 question types and rejects malformed/answerless items', () => {
  const raw = [
    {
      type: 'mcq',
      question: 'ما هي وحدة قياس القوة؟',
      options: ['نيوتن', 'جول', 'واط', 'باسكال'],
      correctOptionIndex: 0,
      explanation: 'وحدة القوة هي النيوتن.',
      topic: 'الميكانيكا',
      sourcePage: 5,
    },
    {
      type: 'true_false',
      question: 'الماء يغلي عند 100 درجة مئوية عند الضغط الجوي القياسي.',
      correctAnswer: 'صح',
      explanation: 'صحيح عند ضغط 1 جو.',
      topic: 'الحرارة',
      sourcePage: 12,
    },
    {
      type: 'fill_blank',
      question: 'عاصمة المملكة العربية السعودية هي ____.',
      correctAnswer: 'الرياض',
      explanation: 'الرياض هي العاصمة.',
      topic: 'الجغرافيا',
      sourcePage: 99,
    },
    {
      type: 'short_answer',
      question: 'اشرح قانون أوم باختصار.',
      correctAnswer: 'الجهد يساوي التيار مضروبا في المقاومة',
      explanation: 'V = I * R',
      topic: 'الكهرباء',
    },
    {
      type: 'mcq',
      question: 'سؤال بدون خيارات كافية',
      options: ['خيار واحد'],
      correctOptionIndex: 0,
    },
    {
      type: 'mcq',
      question: 'سؤال بمؤشر إجابة خاطئ',
      options: ['أ', 'ب'],
      correctOptionIndex: 5,
      correctAnswer: 'غير موجود',
    },
    {
      type: 'true_false',
      question: 'سؤال صح وخطأ بلا إجابة واضحة',
      correctAnswer: 'ربما',
    },
    {
      type: 'short_answer',
      question: 'سؤال بلا إجابة صحيحة',
      correctAnswer: '   ',
    },
    {
      type: 'unknown_type',
      question: 'نوع غير مدعوم',
      correctAnswer: 'نعم',
    },
    null,
  ];

  const { valid, rejectedCount } = validateAndNormalizeQuizQuestions(raw, {
    allowedPages: new Set([5, 12]),
  });

  assert.equal(valid.length, 4);
  assert.equal(rejectedCount, 6);
  assert.equal(valid[0].sourcePage, 5);
  assert.equal(valid[1].correctOptionIndex, 0);
  assert.equal(valid[2].sourcePage, null);
  assert.equal(valid[3].type, 'short_answer');
});

test('selfQuiz grades Arabic answers accurately across diacritics and hamzas', () => {
  const { valid } = validateAndNormalizeQuizQuestions([
    {
      type: 'mcq',
      question: 'اختر الناتج الصحيح',
      options: ['الإجابة الأولى', 'الثانية'],
      correctOptionIndex: 0,
    },
    {
      type: 'true_false',
      question: 'الأرض كروية',
      correctAnswer: 'true',
    },
    {
      type: 'fill_blank',
      question: 'العملية ____ تحول الضوء إلى طاقة.',
      correctAnswer: 'البناء الضوئي',
    },
    {
      type: 'short_answer',
      question: 'ما هو قانون أوم؟',
      correctAnswer: 'الجهد يساوي التيار في المقاومة',
    },
  ]);

  assert.equal(gradeSelfQuizAnswer(valid[0], 0), true);
  assert.equal(gradeSelfQuizAnswer(valid[0], 1), false);
  assert.equal(gradeSelfQuizAnswer(valid[1], 'صحيح'), true);
  assert.equal(gradeSelfQuizAnswer(valid[1], 'خطأ'), false);
  assert.equal(gradeSelfQuizAnswer(valid[2], 'البناء الضوئى'), true);
  assert.equal(gradeSelfQuizAnswer(valid[3], 'الجهد يساوي التيار في المقاومة'), true);
  assert.equal(gradeSelfQuizAnswer(valid[3], 'السرعة تساوي المسافة على الزمن'), false);
});

test('selfQuiz offline flashcard fallback, weak topics, and trend direction work', () => {
  const mkCard = (id: string, front: string, back: string, topic: string): Flashcard => ({
    id,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    deviceId: 'dev1',
    rev: 1,
    front,
    back,
    topic,
    cardType: 'qa',
    reviewAttempts: 0,
    reviewLapses: 0,
    ease: 2.5,
    interval: 0,
    reps: 0,
    due: '2026-01-01T00:00:00.000Z',
  });

  const cards = [
    mkCard('c1', 'س1', 'ج1', 'الباب الأول'),
    mkCard('c2', 'س2', 'ج2', 'الباب الثاني'),
    mkCard('c3', 'س3', 'ج3', 'الباب الأول'),
    mkCard('c4', 'س4', 'ج4', 'الباب الثالث'),
  ];

  const offlineQs = buildOfflineQuizFromFlashcards(cards, 4);
  assert.equal(offlineQs.length, 4);
  assert.equal(offlineQs[0].type, 'mcq');
  assert.ok(offlineQs[0].options && offlineQs[0].options.length === 4);

  const weak = computeWeakTopicsFromQuiz(offlineQs, [
    { questionId: offlineQs[0].id, userAnswer: 'wrong', correct: false },
    { questionId: offlineQs[1].id, userAnswer: 'right', correct: true },
    { questionId: offlineQs[2].id, userAnswer: 'wrong', correct: false },
    { questionId: offlineQs[3].id, userAnswer: 'wrong', correct: false },
  ]);
  assert.equal(weak[0], 'الباب الأول');
  assert.ok(weak.includes('الباب الثالث'));
  assert.ok(!weak.includes('الباب الثاني'));

  const trendUp = computeSubjectQuizTrend(
    [
      {
        id: 'h2',
        subjectId: 'sub1',
        subjectName: 'فيزياء',
        score: 8,
        total: 10,
        percent: 80,
        weakTopics: [],
        source: 'ai',
        createdAt: '2026-01-03T00:00:00.000Z',
      },
      {
        id: 'h1',
        subjectId: 'sub1',
        subjectName: 'فيزياء',
        score: 5,
        total: 10,
        percent: 50,
        weakTopics: ['الحرارة'],
        source: 'offline_cards',
        createdAt: '2026-01-01T00:00:00.000Z',
      },
    ],
    'sub1'
  );
  assert.equal(trendUp.direction, 'up');
  assert.equal(trendUp.latestPercent, 80);
  assert.equal(trendUp.previousPercent, 50);
  assert.equal(trendUp.attempts, 2);
});
