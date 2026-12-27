export type ParsedDeepLink =
  | {
      kind: 'reader_open';
      doc: string;
      hash?: string;
      page: number;
      annotation?: string;
    }
  | {
      kind: 'reader_tool';
      name: 'ocr' | 'record' | 'calc';
      doc?: string;
      page: number;
    }
  | {
      kind: 'reader_search';
      q: string;
      doc?: string;
    }
  | {
      kind: 'shell_card_new';
      doc?: string;
      page: number;
      front: string;
      back: string;
    };

export type DeepLinkResult =
  | { ok: true; link: ParsedDeepLink }
  | { ok: false; error: string };

const MAX_CARD_TEXT_LEN = 1000;
const MAX_QUERY_LEN = 250;

/**
 * Validates and parses smax:// and smaxreader:// deep links as untrusted input (Contract §3.2).
 */
export function parseDeepLink(rawUrl: string): DeepLinkResult {
  if (!rawUrl || typeof rawUrl !== 'string' || rawUrl.length > 4096) {
    return { ok: false, error: 'رابط غير صالح أو يتجاوز الحد المسموح' };
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { ok: false, error: 'تعذر تحليل صيغة الرابط' };
  }

  const scheme = parsed.protocol.replace(':', '').toLowerCase();
  const host = parsed.hostname.toLowerCase();
  const path = parsed.pathname.replace(/^\/+/, '').toLowerCase();
  const route = path ? `${host}/${path}` : host;

  if (scheme === 'smaxreader') {
    if (route === 'open') {
      const doc = parsed.searchParams.get('doc')?.trim() ?? '';
      const hash = parsed.searchParams.get('hash')?.trim() || undefined;
      const pageStr = parsed.searchParams.get('page') ?? '1';
      const page = Number.parseInt(pageStr, 10);
      const annotation = parsed.searchParams.get('annotation')?.trim() || undefined;
      if (!doc || doc.length > 128) {
        return { ok: false, error: 'معرّف المستند مفقود أو غير صالح' };
      }
      if (!Number.isInteger(page) || page < 1) {
        return { ok: false, error: 'رقم الصفحة يجب أن يبدأ من 1' };
      }
      return { ok: true, link: { kind: 'reader_open', doc, hash, page, annotation } };
    }

    if (route === 'tool') {
      const name = parsed.searchParams.get('name');
      const doc = parsed.searchParams.get('doc')?.trim() || undefined;
      const page = Number.parseInt(parsed.searchParams.get('page') ?? '1', 10);
      if (name !== 'ocr' && name !== 'record' && name !== 'calc') {
        return { ok: false, error: 'أداة غير معروفة' };
      }
      if (!Number.isInteger(page) || page < 1) {
        return { ok: false, error: 'رقم الصفحة غير صالح' };
      }
      return { ok: true, link: { kind: 'reader_tool', name, doc, page } };
    }

    if (route === 'search') {
      const q = (parsed.searchParams.get('q') ?? '').trim();
      const doc = parsed.searchParams.get('doc')?.trim() || undefined;
      if (!q || q.length > MAX_QUERY_LEN) {
        return { ok: false, error: 'نص البحث فارغ أو طويل جدًا' };
      }
      return { ok: true, link: { kind: 'reader_search', q, doc } };
    }

    return { ok: false, error: 'مسار smaxreader غير مدعوم' };
  }

  if (scheme === 'smax') {
    if (route === 'card/new') {
      const doc = parsed.searchParams.get('doc')?.trim() || undefined;
      const page = Number.parseInt(parsed.searchParams.get('page') ?? '1', 10);
      const front = (parsed.searchParams.get('front') ?? '').trim();
      const back = (parsed.searchParams.get('back') ?? '').trim();

      if (!front || !back) {
        return { ok: false, error: 'البطاقة تتطلب وجهًا أماميًا وخلفيًا' };
      }
      if (front.length > MAX_CARD_TEXT_LEN || back.length > MAX_CARD_TEXT_LEN) {
        return { ok: false, error: 'نص البطاقة يتجاوز 1000 حرف' };
      }
      if (!Number.isInteger(page) || page < 1) {
        return { ok: false, error: 'رقم الصفحة يجب أن يكون 1 فأكثر' };
      }
      return { ok: true, link: { kind: 'shell_card_new', doc, page, front, back } };
    }
    return { ok: false, error: 'مسار smax غير مدعوم' };
  }

  return { ok: false, error: 'مخطط الرابط غير معروف' };
}

export function buildCardDeepLink(params: {
  doc?: string;
  page: number;
  front: string;
  back: string;
}): string {
  const url = new URL('smax://card/new');
  if (params.doc) url.searchParams.set('doc', params.doc);
  url.searchParams.set('page', String(Math.max(1, params.page)));
  url.searchParams.set('front', params.front.slice(0, MAX_CARD_TEXT_LEN));
  url.searchParams.set('back', params.back.slice(0, MAX_CARD_TEXT_LEN));
  return url.toString();
}
