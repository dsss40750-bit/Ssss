import { extractMatchedGlossaryTerms } from './scientificGlossary.ts';

export interface ScientificTermChip {
  src: string;
  dst: string;
}

export interface ProtectedFormulaResult {
  masked: string;
  tokens: string[];
}

/**
 * Protect equations, chemical formulas, SI units with exponents, and numeric expressions
 * so offline neural models (Bergamot) never distort subscripts, symbols, or units.
 */
export function protectFormulasAndUnits(text: string): ProtectedFormulaResult {
  const tokens: string[] = [];
  const stash = (match: string): string => {
    const idx = tokens.length;
    tokens.push(match);
    return `[[F${idx}]]`;
  };

  let masked = text;

  // 1. Short inline equations like F = ma, E = mc², v = d/t, Δx = 5 m
  masked = masked.replace(
    /(?<![A-Za-z0-9_])([A-Za-zΔθλμρσωαβγ]\s*=\s*[A-Za-z0-9Δθλμρσωαβγ²³⁴⁵⁶⁷⁸⁹⁰₀₁₂₃₄₅₆₇₈₉./^+\-×·()]{1,18})(?![A-Za-z0-9_])/g,
    (m) => (/[0-9²³^/×·+\-]/.test(m) || m.replace(/\s+/g, '').length <= 8 ? stash(m) : m)
  );

  // 2. Chemical formulas with subscripts (e.g. H₂O, CO₂, H₂SO₄, C₆H₁₂O₆)
  masked = masked.replace(
    /\b(?:[A-Z][a-z]?[₀₁₂₃₄₅₆₇₈₉]+)+(?:\([A-Za-z0-9₀₁₂₃₄₅₆₇₈₉]+\)[₀₁₂₃₄₅₆₇₈₉]*)*/g,
    stash
  );

  // 3. Numbers attached to SI/scientific units with powers/slashes (e.g. 9.8 m/s², 100 kg·m/s, 3×10^8 m/s)
  masked = masked.replace(
    /\b\d+(?:[.,]\d+)?(?:\s*[×x*]\s*10\^?[+-]?\d+)?\s*(?:m\/s[²2³3]?|km\/h|kg·m\/s|N·m|J\/kg|W\/m[²2]|mol\/L|kPa|MPa|GHz|MHz|kHz|Hz|mL|mm|cm|km|kg|mg|µm|μm|nm|eV|MeV|GeV|°C|°F|°K)\b/g,
    stash
  );

  // 4. Standalone math symbols paired with identifiers (e.g. Δx, ∂y/∂x, ∑xi, √x)
  masked = masked.replace(
    /[Δ∂∇∑∏∫√][A-Za-z0-9_²³]+(?:\/[Δ∂]?[A-Za-z0-9_²³]+)?/g,
    stash
  );

  return { masked, tokens };
}

/**
 * Restore placeholders created by protectFormulasAndUnits, tolerating minor
 * whitespace, casing, bracket, letter (F/ف), or Arabic-Indic digit mutations
 * injected by offline neural translators.
 */
export function restoreFormulasAndUnits(translated: string, tokens: string[]): string {
  if (!tokens.length) return translated;
  // Normalize Arabic-Indic digits only inside placeholder-like delimiters
  let out = translated.replace(/([\[【［«{]\s*[\[{«［]?\s*[Ffف]\s*)([0-9٠-٩۰-۹]+)/g, (_m, prefix: string, digits: string) => {
    const asciiDigits = digits
      .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
      .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
    return `${prefix}${asciiDigits}`;
  });
  for (let i = 0; i < tokens.length; i += 1) {
    const tokenValue = tokens[i];
    // Match [[F0]], {{F0}}, [F0], {F0}, 【F0】, ［［F0］］, «F0», [[ف0]], or one missing bracket
    const regex = new RegExp(
      `(?:\\[\\[|\\{\\{|［［|««|【|\\[|［|«|\\{)\\s*[Ffف]\\s*${i}\\s*(?:\\]\\]|\\}\\}|］］|»»|】|\\]|］|»|\\})`,
      'g'
    );
    out = out.replace(regex, () => tokenValue);
  }
  return out;
}

interface TermFixRule {
  targetLang: 'ar' | 'en';
  sourcePattern: RegExp;
  wrongPattern: RegExp;
  replacement: string;
}

/**
 * High-precision post-correction rules for recurring scientific mistranslations
 * by compact offline NMT models. Each rule fires ONLY when the exact scientific
 * source term is genuinely present in the original text.
 */
const SCIENTIFIC_FIX_RULES: ReadonlyArray<TermFixRule> = [
  // EN -> AR rules
  {
    targetLang: 'ar',
    sourcePattern: /\bnet force\b/i,
    wrongPattern: /القوة الصافية|صافي القوة/g,
    replacement: 'القوة المحصلة',
  },
  {
    targetLang: 'ar',
    sourcePattern: /\bcannot be created or destroyed\b/i,
    wrongPattern: /لا يمكن (?:خلق|إنشاء) الطاقة أو تدميرها/g,
    replacement: 'الطاقة لا تفنى ولا تُستحدث من عدم',
  },
  {
    targetLang: 'ar',
    sourcePattern: /\bmoment of inertia\b/i,
    wrongPattern: /لحظة الجمود|عزم الجمود|لحظة القصور/g,
    replacement: 'عزم القصور الذاتي',
  },
  {
    targetLang: 'ar',
    sourcePattern: /\bcentripetal (?:acceleration|force)\b/i,
    wrongPattern: /الجاذب المركزي|الجذب المركزي/g,
    replacement: 'المركزي',
  },
  {
    targetLang: 'ar',
    sourcePattern: /\bescape velocity\b/i,
    wrongPattern: /سرعة الهروب/g,
    replacement: 'سرعة الإفلات',
  },
  {
    targetLang: 'ar',
    sourcePattern: /\blinear momentum\b/i,
    wrongPattern: /القوة الدافعة الخطية|الاندفاع الخطي/g,
    replacement: 'الزخم الخطي',
  },
  {
    targetLang: 'ar',
    sourcePattern: /\bangular momentum\b/i,
    wrongPattern: /الاندفاع الزاوي|القوة الدافعة الزاوية/g,
    replacement: 'الزخم الزاوي',
  },
  {
    targetLang: 'ar',
    sourcePattern: /\bspecific heat capacity\b/i,
    wrongPattern: /القدرة الحرارية المحددة|سعة الحرارة المحددة/g,
    replacement: 'السعة الحرارية النوعية',
  },
  {
    targetLang: 'ar',
    sourcePattern: /\bthermal equilibrium\b/i,
    wrongPattern: /التوازن الحراري/g,
    replacement: 'الاتزان الحراري',
  },
  {
    targetLang: 'ar',
    sourcePattern: /\bstatic friction\b/i,
    wrongPattern: /الاحتكاك الثابت/g,
    replacement: 'الاحتكاك السكوني',
  },
  {
    targetLang: 'ar',
    sourcePattern: /\bnormal force\b/i,
    wrongPattern: /القوة الطبيعية|القوة العادية/g,
    replacement: 'القوة العمودية',
  },
  {
    targetLang: 'ar',
    sourcePattern: /\bcovalent bond\b/i,
    wrongPattern: /الرابطة المشتركة/g,
    replacement: 'الرابطة التساهمية',
  },
  {
    targetLang: 'ar',
    sourcePattern: /\bphotosynthesis\b/i,
    wrongPattern: /التمثيل الضوئي/g,
    replacement: 'البناء الضوئي',
  },
  {
    targetLang: 'ar',
    sourcePattern: /\belectromagnetic induction\b/i,
    wrongPattern: /التحريض الكهرومغناطيسي/g,
    replacement: 'الحث الكهرومغناطيسي',
  },
  {
    targetLang: 'ar',
    sourcePattern: /\bacting on it\b/i,
    wrongPattern: /التي تعمل عليه/g,
    replacement: 'المؤثرة فيه',
  },
  {
    targetLang: 'ar',
    sourcePattern: /\bwork(?:-energy|\s+done|\s+and\s+energy)\b/i,
    wrongPattern: /\bالعمل\b/g,
    replacement: 'الشغل',
  },
  // AR -> EN rules
  {
    targetLang: 'en',
    sourcePattern: /القوة المحصلة/,
    wrongPattern: /\b(?:force of the result|resulting force|resultant power)\b/gi,
    replacement: 'net force',
  },
  {
    targetLang: 'en',
    sourcePattern: /لا تفنى ولا تستحدث|لا تفنى ولا تُستحدث/,
    wrongPattern: /\b(?:anniment|annihilat\w*)\b/gi,
    replacement: 'destroyed',
  },
  {
    targetLang: 'en',
    sourcePattern: /عزم القصور الذاتي/,
    wrongPattern: /\b(?:torque of inertia|moment of self-shortcoming|shortcoming torque)\b/gi,
    replacement: 'moment of inertia',
  },
  {
    targetLang: 'en',
    sourcePattern: /الزخم الخطي/,
    wrongPattern: /\b(?:linear impetus|linear push)\b/gi,
    replacement: 'linear momentum',
  },
  {
    targetLang: 'en',
    sourcePattern: /الزخم الزاوي/,
    wrongPattern: /\b(?:angular impetus|angular push)\b/gi,
    replacement: 'angular momentum',
  },
  {
    targetLang: 'en',
    sourcePattern: /السعة الحرارية النوعية/,
    wrongPattern: /\b(?:qualitative heat capacity|type thermal capacity)\b/gi,
    replacement: 'specific heat capacity',
  },
  {
    targetLang: 'en',
    sourcePattern: /الاتزان الحراري/,
    wrongPattern: /\bheat balance\b/gi,
    replacement: 'thermal equilibrium',
  },
  {
    targetLang: 'en',
    sourcePattern: /الاحتكاك السكوني/,
    wrongPattern: /\b(?:quiet friction|still friction)\b/gi,
    replacement: 'static friction',
  },
  {
    targetLang: 'en',
    sourcePattern: /القوة العمودية/,
    wrongPattern: /\b(?:vertical power|perpendicular power)\b/gi,
    replacement: 'normal force',
  },
  {
    targetLang: 'en',
    sourcePattern: /سرعة الإفلات/,
    wrongPattern: /\b(?:escape speed|release speed)\b/gi,
    replacement: 'escape velocity',
  },
  {
    targetLang: 'en',
    sourcePattern: /الرابطة التساهمية/,
    wrongPattern: /\b(?:shareholding bond|contributing link|shareholder link)\b/gi,
    replacement: 'covalent bond',
  },
  {
    targetLang: 'en',
    sourcePattern: /الحث الكهرومغناطيسي/,
    wrongPattern: /\belectromagnetic urging\b/gi,
    replacement: 'electromagnetic induction',
  },
  {
    targetLang: 'en',
    sourcePattern: /البناء الضوئي|التمثيل الضوئي/,
    wrongPattern: /\b(?:light building|light construction|photo representation)\b/gi,
    replacement: 'photosynthesis',
  },
];

/**
 * Post-process a translated scientific passage using curated source-verified
 * terminology fixes and return matching verified glossary term pairs for display.
 */
export function refineScientificTranslation(
  sourceText: string,
  translatedText: string,
  targetLang: 'ar' | 'en'
): { text: string; glossaryTerms: ScientificTermChip[] } {
  let out = translatedText;

  for (const rule of SCIENTIFIC_FIX_RULES) {
    if (rule.targetLang !== targetLang) continue;
    if (!rule.sourcePattern.test(sourceText)) continue;
    out = out.replace(rule.wrongPattern, rule.replacement);
  }

  // Clean up duplicate spaces introduced by replacements
  out = out.replace(/[ \t]{2,}/g, ' ').trim();

  const matches = extractMatchedGlossaryTerms(sourceText, targetLang, 10);
  const glossaryTerms: ScientificTermChip[] = matches.map((m) =>
    targetLang === 'ar' ? { src: m.en, dst: m.ar } : { src: m.ar, dst: m.en }
  );

  return { text: out, glossaryTerms };
}
