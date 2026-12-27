import assert from 'node:assert/strict';
import test from 'node:test';
import type { AiChatMessage } from '../types.ts';
import {
  MAX_CHAT_HISTORY_TURNS,
  buildAlternatingGeminiHistory,
  editUserMessageAndTruncate,
  formatWorkspaceSummaryForSystemPrompt,
  prepareHistoryForApi,
} from '../../core/aiChatMemory.ts';

function makeMsg(
  id: string,
  role: 'user' | 'assistant',
  content: string,
  executedActions?: AiChatMessage['executedActions']
): AiChatMessage {
  return {
    id,
    role,
    content,
    executedActions,
    createdAt: '2026-03-01T10:00:00.000Z',
  };
}

test('prepareHistoryForApi keeps up to 20 messages and includes executedActions summary', () => {
  const msgs: AiChatMessage[] = [];
  for (let i = 1; i <= 24; i++) {
    const role = i % 2 === 1 ? 'user' : 'assistant';
    msgs.push(
      makeMsg(
        `m${i}`,
        role,
        `رسالة رقم ${i}`,
        i === 24
          ? [
              {
                kind: 'events_added',
                op: 'add',
                count: 2,
                summary: 'تمت إضافة مناسبتين في التقويم',
                details: ['عيد الفطر', 'عيد الأضحى'],
                targetTab: 'tasks',
              },
            ]
          : undefined
      )
    );
  }

  const prepared = prepareHistoryForApi(msgs);
  assert.equal(prepared.length, MAX_CHAT_HISTORY_TURNS);
  assert.equal(prepared[0].content, 'رسالة رقم 5');
  assert.match(prepared[prepared.length - 1].content, /تمت إضافة مناسبتين في التقويم/);
  assert.match(prepared[prepared.length - 1].content, /عيد الفطر/);
});

test('buildAlternatingGeminiHistory enforces strict user/model alternation and caps at 20 turns', () => {
  const raw = [
    { role: 'assistant' as const, content: 'ترحيب مبكر يجب حذفه' },
    { role: 'user' as const, content: 'أضف إجازة عيد الفطر' },
    { role: 'user' as const, content: 'وأضف عيد الأضحى أيضاً' },
    { role: 'assistant' as const, content: 'تمت إضافة العيدين.' },
    { role: 'assistant' as const, content: 'هل تريد إضافة إجازات أخرى؟' },
  ];

  const alternating = buildAlternatingGeminiHistory(raw);
  assert.equal(alternating.length, 2);
  assert.equal(alternating[0].role, 'user');
  assert.match(alternating[0].text, /أضف إجازة عيد الفطر/);
  assert.match(alternating[0].text, /وأضف عيد الأضحى أيضاً/);
  assert.equal(alternating[1].role, 'model');
  assert.match(alternating[1].text, /تمت إضافة العيدين/);
});

test('editUserMessageAndTruncate updates target user message and drops all subsequent messages', () => {
  const msgs: AiChatMessage[] = [
    makeMsg('u1', 'user', 'أضف مادة الفيزياء'),
    makeMsg('a1', 'assistant', 'تمت إضافة الفيزياء'),
    makeMsg('u2', 'user', 'أضف اختبار الفيزياء يوم الاثنين'),
    makeMsg('a2', 'assistant', 'تمت إضافة الاختبار'),
    makeMsg('u3', 'user', 'كمّل الباقي'),
  ];

  const result = editUserMessageAndTruncate({
    messages: msgs,
    targetMessageId: 'u2',
    nextContent: 'أضف اختبار الكيمياء يوم الثلاثاء',
    createdAt: '2026-03-02T12:00:00.000Z',
  });

  assert.equal(result.ok, true);
  assert.equal(result.prefixMessages.length, 2);
  assert.deepEqual(
    result.prefixMessages.map((m) => m.id),
    ['u1', 'a1']
  );
  assert.equal(result.nextMessages.length, 3);
  assert.equal(result.nextMessages[2].id, 'u2');
  assert.equal(result.nextMessages[2].content, 'أضف اختبار الكيمياء يوم الثلاثاء');
});

test('formatWorkspaceSummaryForSystemPrompt includes live subjects, lectures, and recent holidays/events', () => {
  const summary = formatWorkspaceSummaryForSystemPrompt(
    {
      todayDate: '2026-03-01',
      todayHijri: '11 رمضان 1447',
      todayWeekdayAr: 'الأحد',
      activeStudyPlan: {
        id: 'p1',
        name: 'خطة الفصل الثاني',
        startDate: '2026-02-01',
        endDate: '2026-06-01',
        weeklyOffDays: [5, 6],
      },
      subjects: [{ id: 's1', name: 'الفيزياء الحديثة' }, { id: 's2', name: 'التفاضل والتكامل' }],
      lectures: [
        {
          id: 'l1',
          subjectName: 'الفيزياء الحديثة',
          dayOfWeek: 0,
          dayNameAr: 'الأحد',
          startTime: '08:00',
          endTime: '09:30',
        },
      ],
      calendarEvents: [
        {
          id: 'ev_eid',
          type: 'occasion',
          title: 'إجازة عيد الفطر',
          startDate: '2026-03-20',
          endDate: '2026-03-23',
          bgStyle: 'holiday',
        },
      ],
      exams: [
        {
          id: 'ex1',
          subjectName: 'الفيزياء الحديثة',
          examDate: '2026-04-10',
          examTime: '09:00',
        },
      ],
      tasks: [{ id: 't1', title: 'حل تمارين الفصل الأول', dueDate: '2026-03-05', completed: false }],
      documents: [
        { id: 'doc_1', name: 'ملخص_الفيزياء_الحديثة.pdf', pageCount: 24, subjectName: 'الفيزياء الحديثة' },
      ],
    },
    'ar'
  );

  assert.match(summary, /الفيزياء الحديثة/);
  assert.match(summary, /التفاضل والتكامل/);
  assert.match(summary, /إجازة عيد الفطر/);
  assert.match(summary, /ev_eid/);
  assert.match(summary, /حل تمارين الفصل الأول/);
  assert.match(summary, /ملخص الفيزياء الحديثة\.pdf/);
  assert.match(summary, /24 ص/);
  assert.match(summary, /doc_1/);
});
