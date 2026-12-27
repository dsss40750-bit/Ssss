import assert from 'node:assert/strict';
import test from 'node:test';
import {
  NEURAL_PACKS,
  selectBestInstalledPack,
  splitIntoTranslationChunks,
  splitParagraphIntoSentences,
  unwrapSoftPdfLineBreaks,
  type NeuralPackId,
} from '../../core/neuralTranslator.ts';

test('splitIntoTranslationChunks preserves paragraphs and splits long passages on sentences', () => {
  const input =
    'First sentence explains Ohm law clearly. Second sentence covers power dissipation in resistors. Third sentence adds series and parallel rules. Fourth sentence completes the derivation for students reading offline.\n\nNew paragraph starts right here.';
  const chunks = splitIntoTranslationChunks(input, 120);
  assert.ok(chunks.length >= 3);
  const reconstructed = chunks.map((c) => c.text + c.separatorAfter).join('');
  assert.ok(reconstructed.includes('\n\n'));
  assert.ok(reconstructed.includes('New paragraph starts right here.'));
  assert.ok(chunks.every((c) => c.text.length <= 180));
});

test('splitIntoTranslationChunks unwraps soft PDF line breaks and hyphenated words before splitting', () => {
  const pdfExcerpt = [
    'The net force acting on an object is equal',
    'to the rate of change of its mo-',
    'mentum over time. When mass is constant,',
    'we obtain F = ma (see Fig. 2.1).',
    'In addition, acceleration due to gravity',
    'is about 9.8 m/s² near Earth surface.',
  ].join('\n');

  const unwrapped = unwrapSoftPdfLineBreaks(pdfExcerpt);
  assert.ok(unwrapped.includes('momentum over time.'));
  assert.ok(!unwrapped.includes('\n'));

  const chunks = splitIntoTranslationChunks(pdfExcerpt, 280);
  assert.equal(chunks.length, 3);
  assert.match(chunks[0].text, /momentum over time\.$/);
  assert.match(chunks[1].text, /Fig\. 2\.1\)\.$/);
  assert.match(chunks[2].text, /9\.8 m\/s² near Earth surface\.$/);
});

test('splitParagraphIntoSentences protects abbreviations, initials, and decimals', () => {
  const text =
    'Dr. A. Einstein showed (e.g., for v = 3.14 m/s) that Eq. 1.2 holds. See Fig. 4 vs. Table 2 for details! Is it exact?';
  const sentences = splitParagraphIntoSentences(text);
  assert.equal(sentences.length, 3);
  assert.ok(sentences[0].includes('Dr. A. Einstein'));
  assert.ok(sentences[0].includes('Eq. 1.2'));
  assert.ok(sentences[1].includes('Fig. 4 vs. Table 2'));
  assert.equal(sentences[2], 'Is it exact?');
});

test('unwrapSoftPdfLineBreaks keeps mid-sentence wraps and contextual abbreviations safe', () => {
  const wrappedNote = 'Please take\nnote that velocity is constant.';
  assert.equal(unwrapSoftPdfLineBreaks(wrappedNote), 'Please take note that velocity is constant.');

  const etAlText = 'Smith et al. (2020) confirmed the law. Jones et al. The results show clear agreement.';
  const sentences = splitParagraphIntoSentences(etAlText);
  assert.deepEqual(sentences, [
    'Smith et al. (2020) confirmed the law.',
    'Jones et al.',
    'The results show clear agreement.',
  ]);
});

test('splitIntoTranslationChunks returns empty array for blank input', () => {
  assert.deepEqual(splitIntoTranslationChunks('   \n\n  '), []);
});

test('selectBestInstalledPack selects extended Mozilla Base over compact when installed', () => {
  assert.equal(selectBestInstalledPack(new Set<NeuralPackId>(), 'ar'), null);
  assert.equal(
    selectBestInstalledPack(new Set<NeuralPackId>(['bergamot-en-ar']), 'ar')?.id,
    'bergamot-en-ar'
  );
  assert.equal(selectBestInstalledPack(new Set<NeuralPackId>(['bergamot-en-ar']), 'en'), null);
  assert.equal(
    selectBestInstalledPack(new Set<NeuralPackId>(['bergamot-ar-en']), 'en')?.id,
    'bergamot-ar-en'
  );
  assert.equal(
    selectBestInstalledPack(new Set<NeuralPackId>(['bergamot-both']), 'ar')?.id,
    'bergamot-both'
  );
  assert.equal(
    selectBestInstalledPack(new Set<NeuralPackId>(['bergamot-both']), 'en')?.id,
    'bergamot-both'
  );
  assert.equal(
    selectBestInstalledPack(new Set<NeuralPackId>(['bergamot-both', 'bergamot-base-en-ar']), 'ar')?.id,
    'bergamot-base-en-ar'
  );
  assert.equal(
    selectBestInstalledPack(new Set<NeuralPackId>(['bergamot-both', 'bergamot-base-both']), 'en')?.id,
    'bergamot-base-both'
  );
});

test('NEURAL_PACKS stay within size budgets for compact and extended tiers', () => {
  for (const pack of NEURAL_PACKS) {
    const maxMb = pack.variant === 'extended' ? 100 : 60;
    assert.ok(
      pack.approxSizeMb <= maxMb,
      `Expected ${pack.variant} pack ${pack.id} to be <= ${maxMb}MB, got ${pack.approxSizeMb}MB`
    );
  }
});
