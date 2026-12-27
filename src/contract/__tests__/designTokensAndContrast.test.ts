import assert from 'node:assert/strict';
import test from 'node:test';
import { auditDesignPalette, contrastRatio } from '../../core/contrastCheck.ts';
import {
  DARK_PALETTE,
  SUBJECT_COLOR_PALETTE,
  formatLocaleNumber,
  getAccessibleSubjectColor,
} from '../../core/designTokens.ts';

test('WCAG 2.2 AA: all light/dark palette pairs and all 5 accents meet contrast minimums', () => {
  const results = auditDesignPalette();
  const failures = results.filter((r) => !r.pass);
  assert.equal(
    failures.length,
    0,
    `WCAG AA contrast failures:\n${failures
      .map((f) => `  [${f.mode}] ${f.name}: ${f.fg} on ${f.bg} = ${f.ratio}:1 (min ${f.minRequired}:1)`)
      .join('\n')}`
  );
});

test('dark theme uses comfortable slate (never pure black #000000)', () => {
  assert.notEqual(DARK_PALETTE.bg.toLowerCase(), '#000000');
  assert.notEqual(DARK_PALETTE.surface.toLowerCase(), '#000000');
  assert.ok(contrastRatio('#FFFFFF', '#000000') === 21);
});

test('colorblind-safe subject palette is deterministic and bounded', () => {
  const c1 = getAccessibleSubjectColor('الفيزياء');
  const c2 = getAccessibleSubjectColor('الفيزياء');
  const cEmpty = getAccessibleSubjectColor('');
  assert.equal(c1, c2);
  assert.ok((SUBJECT_COLOR_PALETTE as readonly string[]).includes(c1));
  assert.equal(cEmpty, SUBJECT_COLOR_PALETTE[0]);
});

test('formatLocaleNumber supports Western and Arabic-Indic numerals cleanly', () => {
  assert.equal(formatLocaleNumber(42, 'ar', 'western'), '42');
  assert.equal(formatLocaleNumber(42, 'ar', 'arabic_indic'), '٤٢');
  assert.equal(formatLocaleNumber('10:05', 'ar', 'arabic_indic'), '١٠:٠٥');
  assert.equal(formatLocaleNumber(42, 'en', 'arabic_indic'), '42');
});
