import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildNormalizedPageEntries,
  searchAcrossDocuments,
  searchIndexedPages,
  selectRelevantPagesFromRecord,
  type DocumentTextIndexRecord,
} from '../../core/localPdfIndex.ts';

test('Local PDF Index: normalizes Arabic diacritics (tashkeel), alef/hamza, taa marbuta, and alef maksura', () => {
  const entries = buildNormalizedPageEntries([
    {
      page: 1,
      text: 'مُقَدِّمَةٌ فِي المِيكَانِيكَا الإِحْصَائِيَّةِ وَقَوَانِينِ الحَرَكَةِ.',
    },
    {
      page: 2,
      text: 'تطبيقات الأَشِعَّة الكهرومغناطيسية وإعادة التوازن الحراري على المستوي الأعلى.',
    },
    {
      page: 3,
      text: 'مراجع إضافية باللغة الإنجليزية.',
    },
  ]);

  // Search without diacritics and with different alef/haa forms
  const hits1 = searchIndexedPages(entries, 'مقدمه في الميكانيكا الاحصائيه');
  assert.ok(hits1.length >= 1, 'Expected match on page 1 despite diacritics & taa marbuta');
  assert.equal(hits1[0].page, 1);

  // Search with hamza variation
  const hits2 = searchIndexedPages(entries, 'الاشعه اعاده اعلي');
  assert.ok(hits2.length >= 1, 'Expected match on page 2 despite hamza/alef-maksura differences');
  assert.equal(hits2[0].page, 2);

  // Non-existent term returns no results
  const hitsNone = searchIndexedPages(entries, 'كيمياء عضوية غير موجودة');
  assert.equal(hitsNone.length, 0);
});

test('Local PDF Index: searches across multiple documents and ranks by relevance with snippets', () => {
  const docs: DocumentTextIndexRecord[] = [
    {
      docId: 'doc-physics',
      docName: 'فيزياء_عامة.pdf',
      contentHash: 'h1',
      pageCount: 2,
      indexedAt: new Date().toISOString(),
      pages: buildNormalizedPageEntries([
        { page: 1, text: 'مقدمة عن الوحدات والقياسات الفيزيائية.' },
        {
          page: 2,
          text: 'قانون نيوتن الثاني: القوة تساوي الكتلة ضرب التسارع. تطبيقات قانون نيوتن في الحركة.',
        },
      ]),
    },
    {
      docId: 'doc-math',
      docName: 'تفاضل_وتكامل.pdf',
      contentHash: 'h2',
      pageCount: 2,
      indexedAt: new Date().toISOString(),
      pages: buildNormalizedPageEntries([
        { page: 1, text: 'النهايات والاتصال والمشتقات.' },
        { page: 2, text: 'ذكر بسيط لعلاقة التسارع بالمشتقة الثانية للموضع.' },
      ]),
    },
  ];

  const hits = searchAcrossDocuments(docs, 'قانون نيوتن التسارع');
  assert.ok(hits.length >= 2, 'Expected hits from both documents');
  assert.equal(hits[0].docId, 'doc-physics', 'Exact multi-term match must rank first');
  assert.equal(hits[0].page, 2);
  assert.match(hits[0].snippet, /نيوتن/);
});

test('Local PDF Index: integrates with selectRelevantPdfPages for AI Assistant context selection', () => {
  const record: DocumentTextIndexRecord = {
    docId: 'doc-thermo',
    docName: 'الديناميكا_الحرارية.pdf',
    contentHash: 'h3',
    pageCount: 4,
    indexedAt: new Date().toISOString(),
    pages: buildNormalizedPageEntries([
      { page: 1, text: 'فهرس الكتاب ومقدمة عامة.' },
      { page: 2, text: 'القانون الأول للديناميكا الحرارية وحفظ الطاقة.' },
      { page: 3, text: 'تمارين محلولة على الإنتروبي ودورة كارنو الحرارية.' },
      { page: 4, text: 'قائمة الثوابت والوحدات.' },
    ]),
  };

  const selection = selectRelevantPagesFromRecord(record, 'اشرح دورة كارنو والإنتروبي', {
    maxPages: 2,
  });
  assert.equal(selection.hasExtractableText, true);
  assert.ok(
    selection.selectedPages.includes(3),
    'Relevant page 3 should be chosen by local index'
  );
  assert.match(selection.extractedText, /صفحة 3|Page 3|3/);
});
