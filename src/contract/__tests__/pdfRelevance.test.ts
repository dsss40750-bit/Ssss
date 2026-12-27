import assert from 'node:assert/strict';
import test from 'node:test';
import {
  analyzePdfAttachmentHints,
  extractExplicitPageNumbers,
  isFragmentedOrPresentationArabicText,
  selectRelevantPdfPages,
  slicePdfPagesByRange,
  type PdfPageText,
} from '../../core/pdfRelevance.ts';
import {
  GEMINI_SEED,
  PRIMARY_GEMINI_MODEL,
  detectSafetyDisclaimers,
  generationConfigForModel,
  isGeminiServerKeyConfigured,
  isReadOnlyWorkspaceQuery,
  mapGeminiErrorToArabic,
  resetModelCooldownsForTests,
  resolveEnvGeminiApiKey,
  streamAssistantChatAi,
  summarizeModelSwitchReason,
} from '../../../server/geminiProvider.ts';

function make48PagePdf(): PdfPageText[] {
  return Array.from({ length: 48 }, (_, idx) => {
    const page = idx + 1;
    if (page === 1) {
      return {
        page,
        text: 'فهرس المقرر: الفصل الأول مقدمة في الفيزياء الحديثة، الفصل الثاني الديناميكا الحرارية.',
      };
    }
    if (page === 14) {
      return {
        page,
        text: 'القانون الثاني للديناميكا الحرارية ينص على ازدياد الإنتروبي في الأنظمة المعزولة.',
      };
    }
    if (page === 31) {
      return {
        page,
        text: 'تطبيقات الإنتروبي وكفاءة دورة كارنو الحرارية في المحركات.',
      };
    }
    if (page === 42) {
      return {
        page,
        text: 'معادلة برنولي لحفظ الطاقة في الموائع المتحركة غير اللزجة.',
      };
    }
    return {
      page,
      text: `محتوى دراسي عام للصفحة رقم ${page} حول أساسيات العلوم الهندسية والرياضية.`,
    };
  });
}

test('extractExplicitPageNumbers handles Arabic numerals, ranges, and English references', () => {
  assert.deepEqual(extractExplicitPageNumbers('اشرح لي صفحة ١٢', 48), [12]);
  assert.deepEqual(extractExplicitPageNumbers('لخص ص 10-13 من الملف', 48), [10, 11, 12, 13]);
  assert.deepEqual(extractExplicitPageNumbers('Explain pages 5, 8 and p. 48', 48), [5, 8, 48]);
  assert.deepEqual(extractExplicitPageNumbers('صفحة 99', 48), []);
});

test('selectRelevantPdfPages picks only matching pages from a 48-page Arabic PDF', () => {
  const pages = make48PagePdf();
  const result = selectRelevantPdfPages(pages, 'اشرح الانتروبي ودورة كارنو', {
    maxPages: 5,
    maxChars: 12000,
  });

  assert.equal(result.hasExtractableText, true);
  assert.equal(result.totalPages, 48);
  assert.equal(result.usedFallbackSampling, false);
  assert.ok(result.selectedPages.includes(14));
  assert.ok(result.selectedPages.includes(31));
  assert.ok(result.selectedPages.length <= 5);
  assert.ok(result.extractedText.length <= 12000);
  assert.match(result.extractedText, /\[صفحة 14 من 48\]/);
  assert.match(result.extractedText, /\[صفحة 31 من 48\]/);
});

test('selectRelevantPdfPages prioritizes explicit page numbers from user prompt', () => {
  const pages = make48PagePdf();
  const result = selectRelevantPdfPages(pages, 'لخص صفحة 42 لو سمحت', {
    maxPages: 4,
    maxChars: 10000,
  });

  assert.equal(result.hasExtractableText, true);
  assert.ok(result.selectedPages.includes(42));
  assert.match(result.extractedText, /برنولي/);
});

test('selectRelevantPdfPages samples representative pages for general summary queries without exceeding budget', () => {
  const pages = make48PagePdf();
  const result = selectRelevantPdfPages(pages, 'لخّص بأهم النقاط', {
    maxPages: 6,
    maxChars: 8000,
  });

  assert.equal(result.hasExtractableText, true);
  assert.equal(result.usedFallbackSampling, true);
  assert.equal(result.selectedPages.length, 6);
  assert.equal(result.selectedPages[0], 1);
  assert.equal(result.selectedPages[result.selectedPages.length - 1], 48);
  assert.ok(result.extractedText.length <= 8000);
});

test('selectRelevantPdfPages detects scanned PDFs with no extractable text', () => {
  const emptyPages: PdfPageText[] = Array.from({ length: 48 }, (_, idx) => ({
    page: idx + 1,
    text: '   ',
  }));
  const result = selectRelevantPdfPages(emptyPages, 'اشرح صفحة 5');
  assert.equal(result.hasExtractableText, false);
  assert.deepEqual(result.selectedPages, []);
  assert.equal(result.extractedText, '');
});

test('Gemini provider uses gemini-helium primary, supports GEMINI_API_KEY and API_KEY, and never prompts for user API keys', () => {
  assert.equal(PRIMARY_GEMINI_MODEL, process.env.GEMINI_MODEL?.trim() || 'gemini-helium');

  const prevGemini = process.env.GEMINI_API_KEY;
  const prevApi = process.env.API_KEY;
  try {
    process.env.GEMINI_API_KEY = 'MY_GEMINI_API_KEY';
    process.env.API_KEY = 'test-env-api-key-value';
    assert.equal(resolveEnvGeminiApiKey(), 'test-env-api-key-value');
    assert.equal(isGeminiServerKeyConfigured(), true);

    process.env.GEMINI_API_KEY = 'primary-gemini-key';
    assert.equal(resolveEnvGeminiApiKey(), 'primary-gemini-key');

    delete process.env.GEMINI_API_KEY;
    delete process.env.API_KEY;
    assert.equal(resolveEnvGeminiApiKey(), '');
    assert.equal(isGeminiServerKeyConfigured(), false);
  } finally {
    if (prevGemini === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevGemini;
    if (prevApi === undefined) delete process.env.API_KEY;
    else process.env.API_KEY = prevApi;
  }

  const errMissing = mapGeminiErrorToArabic(new Error('GEMINI_API_KEY_MISSING'));
  assert.equal(errMissing.status, 503);
  assert.equal(errMissing.message.includes('الإعدادات'), false);

  const errQuota = mapGeminiErrorToArabic(new Error('429 RESOURCE_EXHAUSTED'));
  assert.equal(errQuota.status, 429);
});

test('streamAssistantChatAi resets partial output on mid-stream error or missing completion and delivers complete reply', async () => {
  resetModelCooldownsForTests();
  let callCount = 0;

  const mockAi = {
    interactions: {
      create: async () => {
        callCount += 1;
        if (callCount === 1) {
          // Attempt 1: emits partial broken text then hits mid-stream service_unavailable error
          return (async function* () {
            yield { event_type: 'step.delta', index: 0, delta: { type: 'text', text: 'نص ناقص ومبتو' } };
            yield { event_type: 'error', error: { code: 'service_unavailable', message: 'high demand' } };
          })();
        }
        if (callCount === 2) {
          // Attempt 2: ends silently WITHOUT interaction.completed
          return (async function* () {
            yield { event_type: 'step.delta', index: 0, delta: { type: 'text', text: 'بداية ثانية غير مكتملة' } };
          })();
        }
        // Attempt 3: succeeds completely with interaction.completed
        return (async function* () {
          yield { event_type: 'step.delta', index: 0, delta: { type: 'text', text: 'الإجابة الكاملة والدقيقة ' } };
          yield { event_type: 'step.delta', index: 0, delta: { type: 'text', text: 'مع المعادلة $E = mc^2$.' } };
          yield { event_type: 'interaction.completed', interaction: { status: 'completed' } };
        })();
      },
    },
  };

  let visibleText = '';
  let resetCount = 0;
  for await (const evt of streamAssistantChatAi({
    prompt: 'اشرح تكافؤ الكتلة والطاقة',
    language: 'ar',
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    clientOverride: mockAi as any,
  })) {
    if (evt.type === 'reset') {
      resetCount += 1;
      visibleText = '';
    } else if (evt.type === 'delta') {
      visibleText += evt.text;
    }
  }

  assert.equal(callCount, 3);
  assert.equal(resetCount, 2);
  assert.equal(visibleText, 'الإجابة الكاملة والدقيقة مع المعادلة $E = mc^2$.');
});

test('streamAssistantChatAi falls back to models.generateContentStream when interactions API is unavailable', async () => {
  resetModelCooldownsForTests();
  let interactionCalls = 0;
  let modelsFallbackCalled = false;

  const mockAi = {
    interactions: {
      create: async () => {
        interactionCalls += 1;
        throw new Error('503 service_unavailable');
      },
    },
    models: {
      generateContentStream: async () => {
        modelsFallbackCalled = true;
        return (async function* () {
          yield { text: 'رد مكتمل من نموذج احتياطي دقيق.', candidates: [{ finishReason: 'STOP' }] };
        })();
      },
    },
  };

  let visibleText = '';
  for await (const evt of streamAssistantChatAi({
    prompt: 'ما هو قانون أوم؟',
    language: 'ar',
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    clientOverride: mockAi as any,
  })) {
    if (evt.type === 'delta') visibleText += evt.text;
  }

  assert.ok(interactionCalls >= 3);
  assert.equal(modelsFallbackCalled, true);
  assert.equal(visibleText, 'رد مكتمل من نموذج احتياطي دقيق.');
});

test('selectRelevantPdfPages guarantees balanced multi-department page coverage even with dialect filler words', () => {
  const pages: PdfPageText[] = Array.from({ length: 20 }, (_, idx) => {
    const page = idx + 1;
    if (page >= 2 && page <= 7) {
      return {
        page,
        text: `قسم الهندسة الميكانيكية - جدول الميكانيك صفحة ${page}\nميكانيك ميكانيك ميكانيك\nالأحد 08:00 - 10:00 ديناميكا حرارية`,
      };
    }
    if (page === 15) {
      return {
        page,
        text: 'قسم الهندسة المدنية - جدول المدني\nالسبت 08:00 - 10:00 خرسانة مسلحة نظري\nالاثنين 10:00 - 12:00 مختبر ميكانيكا التربة عملي',
      };
    }
    return {
      page,
      text: `قسم الهندسة الكهربائية صفحة ${page}\nحق الخطة الجدول فقط بدون تفعيل`,
    };
  });

  const rel = selectRelevantPdfPages(pages, 'يفعل الخطه حق الميكانيك وعملي المواد حق المدني بس', {
    maxPages: 4,
    maxChars: 12000,
  });

  assert.equal(rel.hasExtractableText, true);
  assert.ok(rel.selectedPages.some((p) => p >= 2 && p <= 7));
  assert.ok(rel.selectedPages.includes(15));
});

test('streamAssistantChatAi preserves thinking_level (minimal/low/medium/high) without temperature/top_p on gemini-helium and clamps minimal on gemini-4-hydrogen', async () => {
  resetModelCooldownsForTests();
  const capturedConfigs: Array<Record<string, unknown> | undefined> = [];

  const mockAi = {
    interactions: {
      create: async (req: { generation_config?: Record<string, unknown> }) => {
        capturedConfigs.push(req.generation_config);
        return (async function* () {
          yield { event_type: 'interaction.created' };
          yield { event_type: 'step.delta', index: 0, delta: { type: 'text', text: 'تم.' } };
          yield { event_type: 'interaction.completed', interaction: { status: 'completed' } };
        })();
      },
    },
  };

  for await (const _evt of streamAssistantChatAi({
    prompt: 'مرحبا',
    language: 'ar',
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    clientOverride: mockAi as any,
  })) {
    // consume
  }

  for await (const _evt of streamAssistantChatAi({
    prompt: 'ما هي وحدة القوة؟',
    language: 'ar',
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    clientOverride: mockAi as any,
  })) {
    // consume
  }

  for await (const _evt of streamAssistantChatAi({
    prompt: 'يفعل الخطه حق الميكانيك وعملي المواد حق المدني بس',
    language: 'ar',
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    clientOverride: mockAi as any,
  })) {
    // consume
  }

  for await (const _evt of streamAssistantChatAi({
    prompt: 'استخرج جدول المحاضرات وأضف المواد للخطة',
    attachments: [
      {
        kind: 'pdf',
        name: 'schedule.pdf',
        mimeType: 'application/pdf',
        extractedText: 'الأحد 08:00 فيزياء',
      },
    ],
    language: 'ar',
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    clientOverride: mockAi as any,
  })) {
    // consume
  }

  const baseSampling = {
    seed: GEMINI_SEED,
  };
  assert.deepEqual(capturedConfigs[0], { ...baseSampling, thinking_level: 'minimal' });
  assert.deepEqual(capturedConfigs[1], { ...baseSampling, thinking_level: 'low' });
  assert.deepEqual(capturedConfigs[2], { ...baseSampling, thinking_level: 'medium' });
  assert.deepEqual(capturedConfigs[3], { ...baseSampling, thinking_level: 'high' });

  // Direct unit check on generationConfigForModel (no temperature/top_p on gemini-helium/gemini-4-*)
  assert.deepEqual(generationConfigForModel(PRIMARY_GEMINI_MODEL, 'minimal'), {
    ...baseSampling,
    thinking_level: 'minimal',
  });
  assert.deepEqual(generationConfigForModel(PRIMARY_GEMINI_MODEL, 'medium'), {
    ...baseSampling,
    thinking_level: 'medium',
  });
  assert.deepEqual(generationConfigForModel(PRIMARY_GEMINI_MODEL, 'high'), {
    ...baseSampling,
    thinking_level: 'high',
  });
  // gemini-4-hydrogen rejects thinking_level: 'minimal' (HTTP 400), so it must clamp to 'low'
  assert.deepEqual(generationConfigForModel('gemini-4-hydrogen', 'minimal'), {
    ...baseSampling,
    thinking_level: 'low',
  });
  assert.equal('temperature' in generationConfigForModel('gemini-helium', 'low'), false);
  assert.equal('top_p' in generationConfigForModel('gemini-helium', 'low'), false);
});

test('streamAssistantChatAi executes multi-round tool calls across Turn 1 and Turn 2 before streaming final summary', async () => {
  resetModelCooldownsForTests();
  let turnCount = 0;

  const mockAi = {
    interactions: {
      create: async (req: { input?: Array<{ type?: string; name?: string }> }) => {
        turnCount += 1;
        if (turnCount === 1) {
          return (async function* () {
            yield { event_type: 'interaction.created' };
            yield { event_type: 'step.start', index: 0, step: { type: 'thought' } };
            yield {
              event_type: 'step.delta',
              index: 0,
              delta: { type: 'thought_signature', signature: 'sig_1' },
            };
            yield {
              event_type: 'step.start',
              index: 1,
              step: { type: 'function_call', id: 'call_plan_1', name: 'manage_study_plan', arguments: {} },
            };
            yield {
              event_type: 'step.delta',
              index: 1,
              delta: { type: 'arguments_delta', arguments: '{"op":"switch","title":"خطة الميكانيك"}' },
            };
            yield { event_type: 'interaction.completed', interaction: { status: 'requires_action' } };
          })();
        }
        if (turnCount === 2) {
          const hasPlanResult = (req.input ?? []).some(
            (item) => item.type === 'function_result' && item.name === 'manage_study_plan'
          );
          assert.equal(hasPlanResult, true);
          return (async function* () {
            yield { event_type: 'interaction.created' };
            yield {
              event_type: 'step.start',
              index: 0,
              step: { type: 'function_call', id: 'call_lec_2', name: 'manage_lectures', arguments: {} },
            };
            yield {
              event_type: 'step.delta',
              index: 0,
              delta: {
                type: 'arguments_delta',
                arguments: '{"operations":[{"op":"add","subjectName":"ديناميكا حرارية","dayNameAr":"الأحد","startTime":"08:00","endTime":"10:00"}]}',
              },
            };
            yield { event_type: 'interaction.completed', interaction: { status: 'requires_action' } };
          })();
        }
        const hasLectureResult = (req.input ?? []).some(
          (item) => item.type === 'function_result' && item.name === 'manage_lectures'
        );
        assert.equal(hasLectureResult, true);
        return (async function* () {
          yield { event_type: 'interaction.created' };
          yield {
            event_type: 'step.delta',
            index: 0,
            delta: { type: 'text', text: 'تم تفعيل خطة الميكانيك وإضافة محاضرة الديناميكا الحرارية بنجاح.' },
          };
          yield { event_type: 'interaction.completed', interaction: { status: 'completed' } };
        })();
      },
    },
  };

  const emittedTools: string[] = [];
  let visibleText = '';
  for await (const evt of streamAssistantChatAi({
    prompt: 'فعّل خطة الميكانيك ثم أضف محاضرة ديناميكا حرارية الأحد',
    language: 'ar',
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    clientOverride: mockAi as any,
  })) {
    if (evt.type === 'tool_calls') {
      emittedTools.push(...evt.calls.map((c) => c.name));
    } else if (evt.type === 'delta') {
      visibleText += evt.text;
    }
  }

  assert.equal(turnCount, 3);
  assert.deepEqual(emittedTools, ['manage_study_plan', 'manage_lectures']);
  assert.equal(visibleText, 'تم تفعيل خطة الميكانيك وإضافة محاضرة الديناميكا الحرارية بنجاح.');
});

test('isFragmentedOrPresentationArabicText detects visual reversed/isolated Arabic PDF layers cleanly', () => {
  assert.equal(
    isFragmentedOrPresentationArabicText('ﺔ ﻴ ﻧ ﺪ ﻤ ﻟ ا   ﺔ ﺳ ﺪ ﻨ ﻬ ﻟ ا   ﻢ ﺴ ﻗ   ول ﺪ ﺟ'),
    true
  );
  assert.equal(
    isFragmentedOrPresentationArabicText('جدول قسم الهندسة المدنية - معمل مقاومة مواد عملي الأحد'),
    false
  );
});

test('isReadOnlyWorkspaceQuery blocks mutation tools for view-only schedule queries while allowing explicit mutations', () => {
  assert.equal(isReadOnlyWorkspaceQuery('اعرض الجدول'), true);
  assert.equal(isReadOnlyWorkspaceQuery('وريني جدول المحاضرات حقي'), true);
  assert.equal(isReadOnlyWorkspaceQuery('ما هي محاضراتي يوم الأحد؟'), true);
  assert.equal(isReadOnlyWorkspaceQuery('show my schedule'), true);

  assert.equal(isReadOnlyWorkspaceQuery('اعرض الجدول وأضف فيزياء الأحد'), false);
  assert.equal(isReadOnlyWorkspaceQuery('احذف محاضرة الكيمياء'), false);
  assert.equal(isReadOnlyWorkspaceQuery('يفعل خطة الميكانيك'), false);
  assert.equal(isReadOnlyWorkspaceQuery('اعرض الجدول', true), false);
});

test('analyzePdfAttachmentHints and slicePdfPagesByRange detect large/scanned PDFs and clamp page ranges', () => {
  const bigPages = Array.from({ length: 20 }, (_, i) => ({
    page: i + 1,
    text: `محتوى الصفحة ${i + 1}`,
  }));
  const largeHints = analyzePdfAttachmentHints(bigPages, 20, 'محتوى الصفحة 1', true);
  assert.equal(largeHints.isLargePdf, true);
  assert.equal(largeHints.requiresVisualAnalysis, false);

  const scannedHints = analyzePdfAttachmentHints([{ page: 1, text: '' }], 4, '', false);
  assert.equal(scannedHints.isLargePdf, false);
  assert.equal(scannedHints.requiresVisualAnalysis, true);

  const sliced = slicePdfPagesByRange(bigPages, 5, 8);
  assert.deepEqual(
    sliced.map((p) => p.page),
    [5, 6, 7, 8]
  );
  const reversed = slicePdfPagesByRange(bigPages, 9, 7);
  assert.deepEqual(
    reversed.map((p) => p.page),
    [7, 8, 9]
  );
});

test('summarizeModelSwitchReason produces clear Arabic/English reasons for model fallback', () => {
  assert.match(summarizeModelSwitchReason(new Error('503 service_unavailable'), 'ar'), /503/);
  assert.match(summarizeModelSwitchReason(new Error('429 RESOURCE_EXHAUSTED'), 'ar'), /429/);
  assert.match(summarizeModelSwitchReason(new Error('MODEL_TIMEOUT_gemini'), 'en'), /timed out/i);
});

test('detectSafetyDisclaimers ignores scientific laws and natural terms while flagging legal/medical content', () => {
  assert.deepEqual(
    detectSafetyDisclaimers('اشرح قانون نيوتن الثاني', 'يصف القانون حركة الأجسام في الطبيعة والظواهر الطبيعية وعقدة الموجة.'),
    []
  );
  assert.deepEqual(
    detectSafetyDisclaimers('Explain Ohm\'s law and law of conservation', 'No flaw in the circuit node.'),
    []
  );
  const legal = detectSafetyDisclaimers('ما شروط العقد القانوني؟', 'يخضع هذا العقد لأحكام المحكمة.');
  assert.equal(legal.length, 1);
  assert.match(legal[0], /القانونية/);

  const medical = detectSafetyDisclaimers('ما جرعة الدواء؟', 'تُحدد حسب التشخيص الطبي للمرض.');
  assert.equal(medical.length, 1);
  assert.match(medical[0], /الطبية/);
});



