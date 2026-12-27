import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBatchTranslationPromptText,
  chunkBlocksForBatchTranslation,
  coalesceRegionBlocksForTranslation,
  computeRegionStickerPosition,
  filterPdfTextBlocksInRect,
  filterRawPdfTextItemsInRect,
  groupPdfTextItemsIntoBlocks,
  isLikelyScannedPage,
  mapBatchTranslationToBlocks,
  mapVisionBlocksToLensOverlays,
  resolveVerticalBlockOverlaps,
} from '../../core/pdfLensLayout.ts';
import {
  safeParseVisionPageBlocksJson,
  safeParseVisionRegionJson,
} from '../../../server/geminiProvider.ts';
import {
  protectFormulasAndUnits,
  refineScientificTranslation,
  restoreFormulasAndUnits,
} from '../../core/scientificTermGuard.ts';
import { annotationToPdfPin, pdfPinToAnnotationInput } from '../../core/annotationSync.ts';
import type { Annotation } from '../types.ts';

test('groupPdfTextItemsIntoBlocks groups fragments on the same horizontal line into reading-order blocks', () => {
  const viewport = {
    width: 600,
    height: 800,
    transform: [1, 0, 0, -1, 0, 800],
  };

  const blocks = groupPdfTextItemsIntoBlocks(
    [
      { str: 'Newton', transform: [14, 0, 0, 14, 60, 700], width: 55, height: 14 },
      { str: 'second law', transform: [14, 0, 0, 14, 122, 700], width: 80, height: 14 },
      { str: 'Force equals mass', transform: [12, 0, 0, 12, 60, 660], width: 120, height: 12 },
    ],
    viewport
  );

  assert.equal(blocks.length, 2);
  assert.equal(blocks[0].text, 'Newton second law');
  assert.equal(blocks[1].text, 'Force equals mass');
  assert.ok(blocks[0].yPct < blocks[1].yPct);
});

test('groupPdfTextItemsIntoBlocks merges tight same-column paragraph lines for better scientific context', () => {
  const viewport = {
    width: 600,
    height: 800,
    transform: [1, 0, 0, -1, 0, 800],
  };

  const blocks = groupPdfTextItemsIntoBlocks(
    [
      { str: 'The net force acting on a particle', transform: [11, 0, 0, 11, 50, 700], width: 220, height: 11 },
      { str: 'equals the rate of change of momentum.', transform: [11, 0, 0, 11, 50, 686], width: 230, height: 11 },
      { str: 'Second separate paragraph here.', transform: [11, 0, 0, 11, 50, 620], width: 190, height: 11 },
    ],
    viewport,
    { mergeParagraphs: true }
  );

  assert.equal(blocks.length, 2);
  assert.match(blocks[0].text, /net force.*momentum\./);
  assert.equal(blocks[1].text, 'Second separate paragraph here.');
});

test('resolveVerticalBlockOverlaps guarantees zero vertical collision on tight lines', () => {
  const fixed = resolveVerticalBlockOverlaps([
    { xPct: 10, yPct: 10, wPct: 40, hPct: 5, fontSizePct: 1.5, text: 'Line 1' },
    { xPct: 10, yPct: 12, wPct: 40, hPct: 5, fontSizePct: 1.5, text: 'Line 2' },
  ]);
  assert.ok(fixed[0].yPct + fixed[0].hPct <= fixed[1].yPct + 0.001);
});

test('filterRawPdfTextItemsInRect strictly excludes neighbor lines and slices crossed lines cleanly', () => {
  const viewport = {
    width: 600,
    height: 800,
    transform: [1, 0, 0, -1, 0, 800],
  };

  const items = [
    { str: 'Top neighbor outside', transform: [12, 0, 0, 12, 60, 740], width: 140, height: 12 },
    { str: 'KEEP_ONLY_THIS', transform: [12, 0, 0, 12, 60, 700], width: 120, height: 12 },
    { str: 'Bottom neighbor outside', transform: [12, 0, 0, 12, 60, 660], width: 160, height: 12 },
  ];

  // Rect tightly surrounds only y=700 line (in top-down px: y≈90..108 => ~11.2%..13.5%)
  const filtered = filterRawPdfTextItemsInRect(items, viewport, {
    x1: 9,
    y1: 10.5,
    x2: 32,
    y2: 14.2,
  });

  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].str, 'KEEP_ONLY_THIS');
});

test('protectFormulasAndUnits and refineScientificTranslation preserve formulas and fix known scientific errors', () => {
  const source = 'When net force acts on H₂O at 9.8 m/s², energy cannot be created or destroyed.';
  const { masked, tokens } = protectFormulasAndUnits(source);
  assert.ok(masked.includes('[[F0]]'));
  assert.ok(!masked.includes('H₂O'));

  const restored = restoreFormulasAndUnits(`عندما تؤثر القوة الصافية على ${masked}`, tokens);
  assert.ok(restored.includes('H₂O'));
  assert.ok(restored.includes('9.8 m/s²'));

  const refinedEnAr = refineScientificTranslation(
    'The net force acting on it means energy cannot be created or destroyed.',
    'القوة الصافية التي تعمل عليه تعني أنه لا يمكن خلق الطاقة أو تدميرها.',
    'ar'
  );
  assert.ok(refinedEnAr.text.includes('القوة المحصلة'));
  assert.ok(refinedEnAr.text.includes('المؤثرة فيه'));
  assert.ok(refinedEnAr.glossaryTerms.some((t) => t.src.toLowerCase() === 'net force'));

  const refinedArEn = refineScientificTranslation(
    'القوة المحصلة تعني أن الطاقة لا تفنى ولا تستحدث من عدم',
    'The force of the result means energy is neither anniment nor created.',
    'en'
  );
  assert.ok(refinedArEn.text.includes('net force'));
  assert.ok(refinedArEn.text.includes('destroyed'));
});

test('batch prompt & marker mapping preserves block-to-overlay alignment', () => {
  const blocks = [
    { xPct: 10, yPct: 10, wPct: 40, hPct: 3, fontSizePct: 2, text: 'Line one' },
    { xPct: 10, yPct: 16, wPct: 40, hPct: 3, fontSizePct: 2, text: 'Line two' },
  ];

  const prompt = buildBatchTranslationPromptText(blocks);
  assert.equal(prompt, '[[1]] Line one\n[[2]] Line two');

  const mapped = mapBatchTranslationToBlocks(
    blocks,
    '[[1]] السطر الأول\n[[2]] السطر الثاني',
    'ar'
  );
  assert.equal(mapped.length, 2);
  assert.equal(mapped[0].translated, 'السطر الأول');
  assert.equal(mapped[0].dir, 'rtl');
  assert.equal(mapped[1].translated, 'السطر الثاني');
  assert.equal(mapped[1].yPct, 16);
});

test('filterPdfTextBlocksInRect ignores blocks merely grazed at the border', () => {
  const blocks = [
    { xPct: 10, yPct: 10, wPct: 30, hPct: 4, fontSizePct: 2, text: 'Inside' },
    { xPct: 10, yPct: 24.5, wPct: 30, hPct: 4, fontSizePct: 2, text: 'Barely grazed' },
    { xPct: 10, yPct: 75, wPct: 30, hPct: 4, fontSizePct: 2, text: 'Outside' },
  ];
  const filtered = filterPdfTextBlocksInRect(blocks, { x1: 5, y1: 5, x2: 50, y2: 25 });
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].text, 'Inside');
});

test('annotationSync round-trips permanent lensData on translation stickers', () => {
  const lensData = {
    scope: 'region' as const,
    rectPct: { x1: 10, y1: 20, x2: 60, y2: 40 },
    blocks: [
      {
        xPct: 10,
        yPct: 20,
        wPct: 50,
        hPct: 5,
        fontSizePct: 2.1,
        original: 'Gravity',
        translated: 'الجاذبية',
        dir: 'rtl' as const,
        glossaryTerms: [{ src: 'gravity', dst: 'الجاذبية' }],
      },
    ],
    targetLang: 'ar' as const,
    engine: 'offline' as const,
    provider: 'Bergamot',
  };

  const pos = computeRegionStickerPosition(lensData.rectPct);
  const input = pdfPinToAnnotationInput(
    {
      id: 'pin-lens-1',
      pageNumber: 3,
      xPct: pos.xPct,
      yPct: pos.yPct,
      kind: 'translation',
      label: 'ترجمة جزء - ص 3',
      content: 'الجاذبية',
      lensData,
      createdAt: 1700000000000,
    },
    'doc-1'
  );

  const ann: Annotation = {
    ...input,
    createdAt: new Date(1700000000000).toISOString(),
    updatedAt: new Date(1700000000000).toISOString(),
    deviceId: 'dev-1',
    rev: 1,
    deletedAt: null,
  };

  const roundTripped = annotationToPdfPin(ann);
  assert.equal(roundTripped.kind, 'translation');
  assert.deepEqual(roundTripped.lensData, lensData);
});

test('groupPdfTextItemsIntoBlocks keeps 14pt numbered headings and column titles separate from body paragraphs', () => {
  const viewport = {
    width: 600,
    height: 800,
    transform: [1, 0, 0, -1, 0, 800],
  };

  const blocks = groupPdfTextItemsIntoBlocks(
    [
      { str: '4.1 Net Force and Acceleration', transform: [14, 0, 0, 14, 50, 700], width: 220, height: 14 },
      { str: 'When net force acts on an object it accelerates.', transform: [11.5, 0, 0, 11.5, 50, 682], width: 260, height: 11.5 },
      { str: 'The rate of change of momentum equals net force.', transform: [11.5, 0, 0, 11.5, 50, 667], width: 265, height: 11.5 },
      { str: 'Left Column: Thermodynamics', transform: [11.5, 0, 0, 11.5, 50, 580], width: 170, height: 11.5 },
      { str: 'Heat flows from hot to cold bodies.', transform: [11.5, 0, 0, 11.5, 50, 565], width: 190, height: 11.5 },
    ],
    viewport,
    { mergeParagraphs: true }
  );

  assert.equal(blocks.length, 4);
  assert.equal(blocks[0].text, '4.1 Net Force and Acceleration');
  assert.match(blocks[1].text, /When net force.*momentum equals net force\./);
  assert.equal(blocks[2].text, 'Left Column: Thermodynamics');
  assert.equal(blocks[3].text, 'Heat flows from hot to cold bodies.');
});

test('mapBatchTranslationToBlocks normalizes Arabic-Indic digits and single-bracket fallbacks', () => {
  const blocks = [
    { xPct: 10, yPct: 10, wPct: 40, hPct: 3, fontSizePct: 2, text: 'First' },
    { xPct: 10, yPct: 16, wPct: 40, hPct: 3, fontSizePct: 2, text: 'Second' },
    { xPct: 10, yPct: 22, wPct: 40, hPct: 3, fontSizePct: 2, text: 'Third' },
  ];

  const mappedArabicDigits = mapBatchTranslationToBlocks(
    blocks,
    '[[١]] الأول\n[[٢]] الثاني\n[[٣]] الثالث',
    'ar'
  );
  assert.equal(mappedArabicDigits.length, 3);
  assert.equal(mappedArabicDigits[0].translated, 'الأول');
  assert.equal(mappedArabicDigits[2].translated, 'الثالث');

  const mappedSingleBracket = mapBatchTranslationToBlocks(
    blocks,
    '[1] الأول\n[2] الثاني\n[3] الثالث',
    'ar'
  );
  assert.equal(mappedSingleBracket.length, 3);
  assert.equal(mappedSingleBracket[1].translated, 'الثاني');

  const mappedSingleBlock = mapBatchTranslationToBlocks(
    [blocks[0]],
    '[[1]] سطر واحد فقط',
    'ar'
  );
  assert.equal(mappedSingleBlock.length, 1);
  assert.equal(mappedSingleBlock[0].translated, 'سطر واحد فقط');
});

test('chunkBlocksForBatchTranslation splits dense pages by whole blocks without cutting markers', () => {
  const blocks = Array.from({ length: 10 }, (_, idx) => ({
    xPct: 5,
    yPct: idx * 8 + 5,
    wPct: 90,
    hPct: 5,
    fontSizePct: 1.5,
    text: `Block ${idx + 1} ` + 'word '.repeat(25),
  }));

  const chunks = chunkBlocksForBatchTranslation(blocks, 450);
  assert.ok(chunks.length >= 3);
  const flattened = chunks.flat();
  assert.equal(flattened.length, blocks.length);
  for (const ch of chunks) {
    assert.ok(ch.length >= 1);
    const prompt = buildBatchTranslationPromptText(ch);
    assert.ok(prompt.length <= 460);
  }
});

test('filterRawPdfTextItemsInRect snaps horizontal slices to word boundaries and guards RTL strings', () => {
  const viewport = {
    width: 600,
    height: 800,
    transform: [1, 0, 0, -1, 0, 800],
  };

  // LTR item spanning x=100..300 (16.6%..50%), rect crosses inside "quick" / "brown"
  const ltrOut = filterRawPdfTextItemsInRect(
    [{ str: 'alpha beta gamma delta', transform: [12, 0, 0, 12, 100, 700], width: 200, height: 12 }],
    viewport,
    { x1: 24, y1: 10, x2: 43, y2: 15 }
  );
  assert.equal(ltrOut.length, 1);
  assert.ok(!ltrOut[0].str?.startsWith('lpha'));
  assert.ok(!ltrOut[0].str?.endsWith('delt'));

  // Arabic RTL item with >= 40% horizontal overlap should stay intact (never sliced from wrong end)
  const rtlText = 'القوة المحصلة تساوي الكتلة';
  const rtlOut = filterRawPdfTextItemsInRect(
    [{ str: rtlText, transform: [12, 0, 0, 12, 100, 700], width: 200, height: 12 }],
    viewport,
    { x1: 16, y1: 10, x2: 36, y2: 15 }
  );
  assert.equal(rtlOut.length, 1);
  assert.equal(rtlOut[0].str, rtlText);
});

test('isLikelyScannedPage detects empty pages, watermarks, and sparse text on large raster images', () => {
  assert.equal(isLikelyScannedPage([]), true);
  assert.equal(isLikelyScannedPage([{ text: 'Page 1 - Scanned by CamScanner' }]), true);
  assert.equal(isLikelyScannedPage([{ text: '12' }]), true);
  assert.equal(
    isLikelyScannedPage([{ text: 'Header note only' }], { hasLargeImage: true }),
    true
  );
  assert.equal(
    isLikelyScannedPage([{ text: 'Chapter 1: Introduction to Thermodynamics' }], {
      hasLargeImage: false,
    }),
    false
  );
  assert.equal(
    isLikelyScannedPage(
      [
        {
          text: 'Newton second law states that force equals mass times acceleration F = ma near Earth surface.',
        },
      ],
      { hasLargeImage: true }
    ),
    false
  );
});

test('groupPdfTextItemsIntoBlocks orders split Arabic fragments right-to-left and projects rotated text accurately', () => {
  const viewport = {
    width: 600,
    height: 800,
    transform: [1, 0, 0, -1, 0, 800],
  };

  // Arabic line split into two fragments visually arranged RTL: "قانون" on right, "نيوتن" on left
  const arBlocks = groupPdfTextItemsIntoBlocks(
    [
      { str: 'نيوتن', transform: [14, 0, 0, 14, 220, 700], width: 55, height: 14 },
      { str: 'قانون', transform: [14, 0, 0, 14, 285, 700], width: 55, height: 14 },
    ],
    viewport
  );
  assert.equal(arBlocks.length, 1);
  assert.equal(arBlocks[0].text, 'قانون نيوتن');

  // 180-degree rotated text (inverted transform [-12, 0, 0, -12, 300, 400])
  const rot180 = groupPdfTextItemsIntoBlocks(
    [{ str: 'Inverted', transform: [-12, 0, 0, -12, 300, 400], width: 60, height: 12 }],
    viewport
  );
  assert.equal(rot180.length, 1);
  assert.ok(rot180[0].wPct > 5 && rot180[0].hPct > 1);
  assert.ok(rot180[0].xPct < 50 && rot180[0].xPct + rot180[0].wPct <= 52);

  // 90-degree rotated viewport (matches pdf.js getViewport({ scale: 1, rotation: 90 }))
  const rot90Viewport = {
    width: 800,
    height: 600,
    transform: [0, 1, 1, 0, 0, 0],
  };
  const rot90 = groupPdfTextItemsIntoBlocks(
    [{ str: 'Snell law', transform: [14, 0, 0, 14, 100, 700], width: 80, height: 14 }],
    rot90Viewport
  );
  assert.equal(rot90.length, 1);
  assert.ok(rot90[0].wPct > 1 && rot90[0].hPct > 1);
});

test('mapVisionBlocksToLensOverlays normalizes 0-1000 and 0-1 coords safely', () => {
  const mapped = mapVisionBlocksToLensOverlays(
    [
      { box_2d: [100, 80, 180, 720], original: 'Chapter 1', translated: 'الفصل الأول' },
      { box_2d: [0.3, 0.1, 0.45, 0.8], original: 'Law', translated: 'القانون' },
      { box_2d: [500, 100, 560, 400], original: 'Empty', translated: '   ' },
    ],
    'ar'
  );
  assert.equal(mapped.length, 2);
  assert.equal(mapped[0].dir, 'rtl');
  assert.ok(Math.abs(mapped[0].xPct - 7.4) < 0.15);
  assert.ok(Math.abs(mapped[0].yPct - 9.55) < 0.15);
  assert.ok(Math.abs(mapped[0].wPct - 65.2) < 0.15);
  assert.ok(Math.abs(mapped[1].yPct - 29.55) < 0.15);
});

test('safeParseVisionRegionJson and safeParseVisionPageBlocksJson repair LaTeX backslashes and never leak raw JSON', () => {
  const withLatex = '{"extractedText":"\\frac{1}{2} mv^2","translatedText":"الطاقة \\frac{1}{2} mv^2"}';
  const region = safeParseVisionRegionJson(withLatex);
  assert.equal(region.extractedText, '\\frac{1}{2} mv^2');
  assert.equal(region.translatedText, 'الطاقة \\frac{1}{2} mv^2');

  const brokenWrapper = '{"extractedText":"Hello","translatedText":';
  assert.equal(safeParseVisionRegionJson(brokenWrapper).translatedText, '');

  const bareArray = JSON.stringify([
    { box_2d: [90, 100, 140, 800], original: 'A', translated: 'أ' },
  ]);
  const parsedBlocks = safeParseVisionPageBlocksJson(bareArray);
  assert.equal(parsedBlocks.length, 1);
  assert.equal(parsedBlocks[0].translated, 'أ');
});

test('coalesceRegionBlocksForTranslation merges single-column wrapped prose and preserves multi-column layout', () => {
  const singleCol = coalesceRegionBlocksForTranslation([
    { xPct: 10, yPct: 20, wPct: 75, hPct: 3, fontSizePct: 1.8, text: 'The total energy of an isolated' },
    { xPct: 10, yPct: 24, wPct: 72, hPct: 3, fontSizePct: 1.8, text: 'system remains constant over time.' },
    { xPct: 10, yPct: 28, wPct: 76, hPct: 3, fontSizePct: 1.8, text: 'This allows us to compute velocity.' },
  ]);
  assert.equal(singleCol.length, 1);
  assert.equal(
    singleCol[0].text,
    'The total energy of an isolated system remains constant over time. This allows us to compute velocity.'
  );

  const twoCol = coalesceRegionBlocksForTranslation([
    { xPct: 6, yPct: 20, wPct: 40, hPct: 8, fontSizePct: 1.6, text: 'Left column text.' },
    { xPct: 54, yPct: 20, wPct: 40, hPct: 8, fontSizePct: 1.6, text: 'Right column text.' },
  ]);
  assert.equal(twoCol.length, 2);
});

test('restoreFormulasAndUnits handles mutated neural placeholders and mapBatchTranslationToBlocks avoids dropping small blocks', () => {
  const tokens = ['H₂O', '9.8 m/s²'];
  const mutated = 'يتكون الماء من [[ف٠]] ويسقط بتسارع 【F1】.';
  const restored = restoreFormulasAndUnits(mutated, tokens);
  assert.equal(restored, 'يتكون الماء من H₂O ويسقط بتسارع 9.8 m/s².');

  const smallBlocks = [
    { xPct: 10, yPct: 10, wPct: 70, hPct: 4, fontSizePct: 1.8, text: 'Sentence one.' },
    { xPct: 10, yPct: 16, wPct: 70, hPct: 4, fontSizePct: 1.8, text: 'Sentence two.' },
  ];
  // When AI drops [[2]] marker and combines output under [[1]], fall back to a single combined overlay instead of silently dropping block 2
  const mapped = mapBatchTranslationToBlocks(smallBlocks, '[[1]] الجملة الأولى والجملة الثانية.', 'ar');
  assert.equal(mapped.length, 1);
  assert.ok(mapped[0].translated.includes('الجملة الثانية'));
});

test('restoreFormulasAndUnits preserves lowercase math expressions and dollar-sign tokens', () => {
  const tokens = ['$100', 'H₂O'];
  const text = 'قيمة الدالة (f0) تساوي [[F0]] في {{F1}} أو «F1».';
  const restored = restoreFormulasAndUnits(text, tokens);
  assert.equal(restored, 'قيمة الدالة (f0) تساوي $100 في H₂O أو H₂O.');
});
