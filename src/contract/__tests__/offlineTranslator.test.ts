import assert from 'node:assert/strict';
import {
  TRANSLATION_MEMORY_STORAGE_KEY,
  lookupTranslationMemory,
  saveTranslationMemory,
  translateOfflineLocal,
} from '../../core/offlineTranslator.ts';

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`✓ ${name}`);
}

function withMockLocalStorage(fn: () => void) {
  const prevWindow = (globalThis as { window?: unknown }).window;
  const store = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, String(v));
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => {
      store.clear();
    },
  };
  (globalThis as { window?: unknown }).window = { localStorage: mockStorage };
  try {
    fn();
  } finally {
    if (prevWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  }
}

test('Offline translator: EN -> AR translates phrases and stems words locally', () => {
  const res = translateOfflineLocal('Calculate the voltage divider in parallel', 'ar');
  assert.equal(res.source, 'dictionary');
  assert.ok(res.matchedRatio >= 0.8, `Expected high matched ratio, got ${res.matchedRatio}`);
  assert.ok(res.translatedText.includes('احسب'));
  assert.ok(res.translatedText.includes('مقسم جهد'));
  assert.ok(res.translatedText.includes('على التوازي'));

  const stemmed = translateOfflineLocal('Two resistors connected in series', 'ar');
  assert.ok(stemmed.translatedText.includes('مقاومات'));
  assert.ok(stemmed.translatedText.includes('متصل'));
});

test('Offline translator: AR -> EN normalizes hamza, tashkeel, taa marbuta and prefixes', () => {
  const res = translateOfflineLocal('الْمُقَاوَمَةُ وَالْجَهْدُ فِي الدائرة', 'en');
  assert.equal(res.source, 'dictionary');
  assert.ok(res.matchedRatio >= 0.75, `Expected high matched ratio, got ${res.matchedRatio}`);
  assert.ok(res.translatedText.toLowerCase().includes('resistance'));
  assert.ok(res.translatedText.toLowerCase().includes('voltage'));
  assert.ok(res.translatedText.toLowerCase().includes('circuit'));
});

test('Offline translator: preserves numbers, equations, and line breaks', () => {
  const input = 'Calculate the voltage\nV = I * R = 12.5';
  const res = translateOfflineLocal(input, 'ar');
  const lines = res.translatedText.split('\n');
  assert.equal(lines.length, 2);
  assert.ok(lines[0].includes('احسب'));
  assert.ok(lines[0].includes('جهد'));
  assert.ok(lines[1].includes('12.5'));
  assert.ok(lines[1].includes('='));
});

test('Offline translator: Translation Memory takes priority over dictionary', () => {
  withMockLocalStorage(() => {
    const src = 'Forward bias diode drop is 0.7 V';
    saveTranslationMemory(src, 'ar', 'هبوط جهد الدايود في الانحياز الأمامي يساوي 0.7 فولت');
    assert.equal(
      lookupTranslationMemory('forward bias diode drop is 0.7 v', 'ar'),
      'هبوط جهد الدايود في الانحياز الأمامي يساوي 0.7 فولت'
    );
    const res = translateOfflineLocal(src, 'ar');
    assert.equal(res.source, 'memory');
    assert.equal(res.matchedRatio, 1);
    assert.equal(res.translatedText, 'هبوط جهد الدايود في الانحياز الأمامي يساوي 0.7 فولت');

    const raw = (globalThis as { window: { localStorage: Storage } }).window.localStorage.getItem(
      TRANSLATION_MEMORY_STORAGE_KEY
    );
    assert.ok(raw && raw.includes('0.7'));
  });
});

test('Offline translator: handles empty text safely without throwing', () => {
  const res = translateOfflineLocal('   ', 'ar');
  assert.equal(res.translatedText, '');
  assert.equal(res.matchedRatio, 0);
});

test('Offline translator: AR -> EN keeps unmatched Arabic words intact and never turns letters into fragments', () => {
  const input = 'المدرسة الجديدة في المدينة الجميلة و المقاومة الكهربائية';
  const res = translateOfflineLocal(input, 'en');
  assert.ok(res.translatedText.includes('المدرسة'), `Expected original word المدرسة in: ${res.translatedText}`);
  assert.ok(res.translatedText.includes('الجديدة'), `Expected original word الجديدة in: ${res.translatedText}`);
  assert.ok(res.translatedText.includes('المدينة'), `Expected original word المدينة in: ${res.translatedText}`);
  assert.ok(res.translatedText.includes('الجميلة'), `Expected original word الجميلة in: ${res.translatedText}`);
  assert.ok(res.translatedText.includes('resistance'), `Expected translated word resistance in: ${res.translatedText}`);
  assert.ok(!res.translatedText.includes('and '), `Standalone و must not turn sentence into fragmented 'and ': ${res.translatedText}`);
});

console.log(`All ${passed} offlineTranslator tests passed.`);
