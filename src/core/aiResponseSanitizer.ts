export function stripMarkdownJsonFences(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('```')) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();
  }
  return trimmed;
}

export function extractJsonSubstring(raw: string): string {
  const clean = stripMarkdownJsonFences(raw);
  const firstArr = clean.indexOf('[');
  const firstObj = clean.indexOf('{');
  if (firstArr === -1 && firstObj === -1) return clean;
  const start =
    firstArr === -1 ? firstObj : firstObj === -1 ? firstArr : Math.min(firstArr, firstObj);
  const isArr = clean[start] === '[';
  const end = clean.lastIndexOf(isArr ? ']' : '}');
  if (end > start) {
    return clean.slice(start, end + 1);
  }
  return clean;
}

/**
 * Strips unverified claims like "تم تطبيق الخطة بنجاح" when NO actual IndexedDB mutation happened.
 */
export function stripUnverifiedActionClaims(
  text: string,
  language: 'ar' | 'en'
): { sanitizedText: string; strippedClaim: boolean } {
  const claimPatterns = [
    /^\s*[✓✔✅*]?\s*(?:تمت?\s+(?:تطبيق|إضافة|اضافة|حفظ|إنشاء|انشاء|تحديث|تعديل|إدراج|ادراج|تفعيل)\s+(?:الخطة|الخطه|المهام|الجدول|المحاضرات|المواد|الاختبارات|الجلسات|البطاقات|كل\s+شيء)[^\n]*)$/gim,
    /^\s*[✓✔✅*]?\s*(?:لقد\s+)?(?:قمت\s+ب)?(?:إضافة|اضافة|حفظ|تطبيق|تفعيل)\s+(?:الخطة|الخطه|المهام|الجدول|المحاضرات|المواد)[^\n]*(?:بنجاح|في\s+التطبيق|بالفعل)[^\n]*$/gim,
    /^\s*[✓✔✅*]?\s*(?:I\s+have\s+|I've\s+)?(?:successfully\s+)?(?:added|saved|applied|created|updated)\s+(?:the\s+)?(?:plan|tasks|schedule|lectures|subjects|exams)[^\n]*(?:in\s+the\s+app|successfully)[^\n]*$/gim,
  ];
  let out = text;
  let stripped = false;
  for (const pat of claimPatterns) {
    out = out.replace(pat, () => {
      stripped = true;
      return '';
    });
  }
  if (stripped) {
    out = out.replace(/\n{3,}/g, '\n\n').trim();
    if (!out) {
      out =
        language === 'en'
          ? 'No changes were saved in the app automatically.'
          : 'لم يُحفظ أي تعديل داخل التطبيق تلقائياً.';
    }
  }
  return { sanitizedText: out, strippedClaim: stripped };
}
