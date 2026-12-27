const ARABIC_DIACRITICS_REGEX = /[\u064B-\u065F\u0670\u06D6-\u06ED]/g;
const TATWEEL_REGEX = /\u0640/g;

const DIGIT_MAP: Record<string, string> = {
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
  '۰': '0',
  '۱': '1',
  '۲': '2',
  '۳': '3',
  '۴': '4',
  '۵': '5',
  '۶': '6',
  '۷': '7',
  '۸': '8',
  '۹': '9',
};

/**
 * Normalizes Arabic and mixed text for search (SH-04, RD-05, CLOUD §4.3):
 * - Removes Arabic diacritics (tashkeel) and tatweel
 * - Unifies alef forms (أ إ آ ٱ -> ا)
 * - Normalizes alef maksura (ى -> ي)
 * - Normalizes taa marbuta (ة -> ه) for search matching
 * - Converts Arabic-Indic and Eastern Arabic numerals to ASCII 0-9
 */
export function normalizeArabic(input: string, options: { unifyTaaMarbuta?: boolean } = { unifyTaaMarbuta: true }): string {
  if (!input) return '';
  let text = input
    .replace(ARABIC_DIACRITICS_REGEX, '')
    .replace(TATWEEL_REGEX, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي');

  if (options.unifyTaaMarbuta !== false) {
    text = text.replace(/ة/g, 'ه');
  }

  text = text.replace(/[٠-٩۰-۹]/g, (d) => DIGIT_MAP[d] ?? d);
  return text.toLowerCase().replace(/\s+/g, ' ').trim();
}
