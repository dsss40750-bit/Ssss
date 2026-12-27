import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  BookOpen,
  Check,
  Clock,
  Copy,
  Lightbulb,
  Search,
  AlertTriangle,
  History,
  FlaskConical,
} from 'lucide-react';
import {
  SCIENCE_VOLUMES,
  TOTAL_ENCYCLOPEDIA_CHAPTERS,
  type EncyclopediaChapter,
  type EncyclopediaVolume,
} from './scienceEncyclopediaData.ts';

const BOOKMARKS_KEY = 'smax_encyclopedia_bookmarks_v1';

function loadBookmarks(): string[] {
  try {
    const raw = localStorage.getItem(BOOKMARKS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

interface ScienceEncyclopediaPanelProps {
  isAr: boolean;
  onInsertCalc?: (token: string) => void;
}

export const ScienceEncyclopediaPanel: React.FC<ScienceEncyclopediaPanelProps> = ({ isAr }) => {
  const [selectedVolId, setSelectedVolId] = useState<string | null>(null);
  const [selectedChapterId, setSelectedChapterId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [onlyBookmarks, setOnlyBookmarks] = useState(false);
  const [bookmarks, setBookmarks] = useState<string[]>(() => loadBookmarks());
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const toggleBookmark = (chapterId: string) => {
    setBookmarks((prev) => {
      const next = prev.includes(chapterId)
        ? prev.filter((id) => id !== chapterId)
        : [chapterId, ...prev];
      try {
        localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const copyText = (key: string, text: string) => {
    void navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1200);
  };

  const allEntries = useMemo(() => {
    const list: Array<{ volume: EncyclopediaVolume; chapter: EncyclopediaChapter }> = [];
    for (const v of SCIENCE_VOLUMES) {
      for (const ch of v.chapters) {
        list.push({ volume: v, chapter: ch });
      }
    }
    return list;
  }, []);

  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q && !onlyBookmarks) return [];
    return allEntries.filter(({ chapter, volume }) => {
      if (onlyBookmarks && !bookmarks.includes(chapter.id)) return false;
      if (!q) return true;
      const hay = [
        chapter.titleAr,
        chapter.titleEn,
        chapter.subtitleAr,
        chapter.summaryAr,
        volume.titleAr,
        ...chapter.sections.map((s) => `${s.heading} ${s.body}`),
        ...chapter.terms.map((t) => `${t.en} ${t.ar}`),
        ...(chapter.equations ?? []).map((e) => `${e.label} ${e.formula}`),
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [allEntries, query, onlyBookmarks, bookmarks]);

  const activeVolume = useMemo(
    () => SCIENCE_VOLUMES.find((v) => v.id === selectedVolId) ?? null,
    [selectedVolId]
  );

  const activePair = useMemo(
    () => allEntries.find((e) => e.chapter.id === selectedChapterId) ?? null,
    [allEntries, selectedChapterId]
  );

  // --- Article / Chapter Reader View ---
  if (activePair) {
    const { volume, chapter } = activePair;
    const chIdx = volume.chapters.findIndex((c) => c.id === chapter.id);
    const prevCh = chIdx > 0 ? volume.chapters[chIdx - 1] : null;
    const nextCh = chIdx < volume.chapters.length - 1 ? volume.chapters[chIdx + 1] : null;
    const isSaved = bookmarks.includes(chapter.id);

    return (
      <div className="space-y-4">
        {/* Breadcrumb / Back */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-zinc-800">
          <button
            type="button"
            onClick={() => setSelectedChapterId(null)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-zinc-900 hover:bg-slate-200 dark:hover:bg-zinc-800 text-xs font-bold cursor-pointer"
          >
            {isAr ? <ArrowRight className="w-3.5 h-3.5" /> : <ArrowLeft className="w-3.5 h-3.5" />}
            <span>{isAr ? `العودة إلى ${volume.titleAr}` : `Back to ${volume.titleEn}`}</span>
          </button>

          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
              <Clock className="w-3.5 h-3.5" />
              <span>{isAr ? `${chapter.readingMinutes} دقائق قراءة` : `${chapter.readingMinutes} min`}</span>
            </span>
            <button
              type="button"
              onClick={() => toggleBookmark(chapter.id)}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${
                isSaved
                  ? 'bg-amber-500/15 border-amber-500/50 text-amber-700 dark:text-amber-300'
                  : 'border-slate-200 dark:border-zinc-800 hover:bg-slate-100 dark:hover:bg-zinc-900'
              }`}
            >
              {isSaved ? <BookmarkCheck className="w-3.5 h-3.5" /> : <Bookmark className="w-3.5 h-3.5" />}
              <span>{isSaved ? (isAr ? 'محفوظ' : 'Saved') : isAr ? 'حفظ' : 'Save'}</span>
            </button>
          </div>
        </div>

        {/* Hero Header */}
        <div className={`rounded-2xl border p-4 space-y-2 ${volume.accentBg} ${volume.borderCls}`}>
          <div className={`text-[11px] font-bold ${volume.accentText}`}>
            {isAr ? `المجلد ${volume.number} · ${volume.titleAr}` : `Volume ${volume.number} · ${volume.titleEn}`}
          </div>
          <h3 className="text-lg sm:text-xl font-extrabold leading-snug">{chapter.titleAr}</h3>
          <div dir="ltr" className="text-xs font-semibold opacity-70">{chapter.titleEn}</div>
          <p className="text-sm leading-relaxed pt-1">{chapter.summaryAr}</p>
        </div>

        {/* Deep Sections */}
        <div className="space-y-3">
          {chapter.sections.map((sec, idx) => (
            <section
              key={idx}
              className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-900/50 p-3.5 sm:p-4 space-y-1.5"
            >
              <h4 className="text-sm sm:text-base font-extrabold text-sky-700 dark:text-sky-400">
                {idx + 1}. {sec.heading}
              </h4>
              <p className="text-sm leading-7 text-slate-800 dark:text-slate-200">{sec.body}</p>
            </section>
          ))}
        </div>

        {/* Equations Grid */}
        {chapter.equations && chapter.equations.length > 0 && (
          <div className="space-y-2">
            <h4 className="text-sm font-extrabold flex items-center gap-1.5">
              <FlaskConical className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>{isAr ? 'أهم القوانين والمعادلات' : 'Key Equations'}</span>
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {chapter.equations.map((eq, i) => {
                const k = `eq-${i}`;
                return (
                  <div
                    key={i}
                    className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-600 dark:text-slate-300">{eq.label}</span>
                      <button
                        type="button"
                        onClick={() => copyText(k, `${eq.label}: ${eq.formula}`)}
                        className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
                        title={isAr ? 'نسخ المعادلة' : 'Copy'}
                      >
                        {copiedKey === k ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5 text-slate-400" />
                        )}
                      </button>
                    </div>
                    <div dir="ltr" className="font-mono-tabular font-extrabold text-sm sm:text-base text-sky-700 dark:text-sky-300">
                      {eq.formula}
                    </div>
                    {(eq.unit || eq.variables) && (
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {eq.unit && <span>{isAr ? `الوحدة: ${eq.unit}` : `Unit: ${eq.unit}`}</span>}
                        {eq.unit && eq.variables && ' · '}
                        {eq.variables}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Constants */}
        {chapter.constants && chapter.constants.length > 0 && (
          <div className="rounded-xl border border-slate-200 dark:border-zinc-800 p-3 space-y-1.5">
            <div className="text-xs font-extrabold">{isAr ? 'الثوابت الفيزيائية المرتبطة' : 'Constants'}</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {chapter.constants.map((c, i) => (
                <div key={i} className="flex items-center justify-between gap-2 text-xs bg-slate-50 dark:bg-zinc-900 rounded-lg px-2.5 py-1.5">
                  <span>{c.name} ({c.symbol})</span>
                  <span dir="ltr" className="font-mono-tabular font-bold text-emerald-700 dark:text-emerald-400">{c.value}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Worked Example */}
        {chapter.example && (
          <div className="rounded-2xl border border-emerald-300/70 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 p-3.5 space-y-1.5">
            <div className="text-xs font-extrabold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
              <Lightbulb className="w-4 h-4" />
              <span>{isAr ? 'مثال تطبيقي محلول' : 'Worked Example'}</span>
            </div>
            <p className="text-xs sm:text-sm font-semibold">{chapter.example.problem}</p>
            <p className="text-xs sm:text-sm text-emerald-900 dark:text-emerald-100 leading-relaxed">
              <strong>{isAr ? 'الحل:' : 'Solution:'}</strong> {chapter.example.solution}
            </p>
          </div>
        )}

        {/* Applications & Pitfalls */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          <div className="rounded-xl border border-slate-200 dark:border-zinc-800 p-3 space-y-1.5">
            <div className="text-xs font-extrabold text-sky-700 dark:text-sky-400">
              {isAr ? 'تطبيقات عملية في الحياة والهندسة' : 'Real-World Applications'}
            </div>
            <ul className="space-y-1 text-xs leading-relaxed list-disc list-inside text-slate-700 dark:text-slate-300">
              {chapter.applications.map((a, i) => (
                <li key={i}>{a}</li>
              ))}
            </ul>
          </div>
          <div className="rounded-xl border border-amber-300/70 dark:border-amber-800 bg-amber-50/60 dark:bg-amber-950/25 p-3 space-y-1.5">
            <div className="text-xs font-extrabold text-amber-800 dark:text-amber-300 flex items-center gap-1">
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>{isAr ? 'أخطاء شائعة وفخاخ اختبارية' : 'Common Pitfalls'}</span>
            </div>
            <ul className="space-y-1 text-xs leading-relaxed list-disc list-inside text-amber-950 dark:text-amber-100">
              {chapter.pitfalls.map((p, i) => (
                <li key={i}>{p}</li>
              ))}
            </ul>
          </div>
        </div>

        {/* History & Key Terms */}
        <div className="rounded-xl border border-slate-200 dark:border-zinc-800 p-3 space-y-1">
          <div className="text-xs font-extrabold flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
            <History className="w-3.5 h-3.5" />
            <span>{isAr ? 'لمحة تاريخية' : 'Historical Milestone'}</span>
          </div>
          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">{chapter.historyAr}</p>
        </div>

        {chapter.terms.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {chapter.terms.map((t, i) => (
              <span
                key={i}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-900 text-[11px]"
              >
                <span className="font-bold">{t.ar}</span>
                <span dir="ltr" className="opacity-65 font-mono-tabular">{t.en}</span>
              </span>
            ))}
          </div>
        )}

        {/* Prev / Next Navigation */}
        <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-zinc-800">
          {prevCh ? (
            <button
              type="button"
              onClick={() => setSelectedChapterId(prevCh.id)}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-800 hover:bg-slate-100 dark:hover:bg-zinc-900 text-xs font-bold cursor-pointer truncate max-w-[48%]"
            >
              ← {prevCh.titleAr}
            </button>
          ) : (
            <span />
          )}
          {nextCh ? (
            <button
              type="button"
              onClick={() => setSelectedChapterId(nextCh.id)}
              className="px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold cursor-pointer truncate max-w-[48%]"
            >
              {nextCh.titleAr} →
            </button>
          ) : (
            <span />
          )}
        </div>
      </div>
    );
  }

  // --- Volume Shelf / Chapters List ---
  return (
    <div className="space-y-4">
      {/* Top Search & Saved Filter */}
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              isAr
                ? `ابحث في ${SCIENCE_VOLUMES.length} مجلدات (${TOTAL_ENCYCLOPEDIA_CHAPTERS} فصلاً علمياً)...`
                : `Search across ${SCIENCE_VOLUMES.length} volumes...`
            }
            className="w-full h-10 ps-9 pe-3 rounded-xl border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs sm:text-sm"
          />
        </div>
        <button
          type="button"
          onClick={() => setOnlyBookmarks((b) => !b)}
          className={`h-10 px-3.5 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer transition-colors ${
            onlyBookmarks
              ? 'bg-amber-500/20 border-amber-500 text-amber-800 dark:text-amber-200'
              : 'border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-900'
          }`}
        >
          <BookmarkCheck className="w-4 h-4" />
          <span>{isAr ? `المحفوظات (${bookmarks.length})` : `Saved (${bookmarks.length})`}</span>
        </button>
      </div>

      {/* Search or Bookmark Results */}
      {query.trim() || onlyBookmarks ? (
        <div className="space-y-2">
          <div className="text-xs text-slate-500">
            {isAr ? `عدد النتائج: ${searchResults.length}` : `Results: ${searchResults.length}`}
          </div>
          {searchResults.length === 0 ? (
            <div className="p-6 text-center text-sm text-slate-500 rounded-2xl border border-dashed border-slate-300 dark:border-zinc-800">
              {isAr ? 'لا توجد فصول مطابقة.' : 'No matching chapters found.'}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {searchResults.map(({ volume, chapter }) => (
                <button
                  key={chapter.id}
                  type="button"
                  onClick={() => setSelectedChapterId(chapter.id)}
                  className="text-start rounded-2xl border border-slate-200 dark:border-zinc-800 hover:border-sky-500/60 bg-slate-50/60 dark:bg-zinc-900/60 p-3.5 space-y-1 cursor-pointer transition-all"
                >
                  <div className={`text-[10px] font-bold ${volume.accentText}`}>
                    {isAr ? `مجلد ${volume.number}: ${volume.titleAr}` : `Vol ${volume.number}: ${volume.titleEn}`}
                  </div>
                  <div className="text-sm font-extrabold">{chapter.titleAr}</div>
                  <div className="text-xs text-slate-500 line-clamp-2">{chapter.summaryAr}</div>
                </button>
              ))}
            </div>
          )}
        </div>
      ) : activeVolume ? (
        /* Volume Chapters List */
        <div className="space-y-3">
          <button
            type="button"
            onClick={() => setSelectedVolId(null)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-zinc-900 hover:bg-slate-200 dark:hover:bg-zinc-800 text-xs font-bold cursor-pointer"
          >
            {isAr ? <ArrowRight className="w-3.5 h-3.5" /> : <ArrowLeft className="w-3.5 h-3.5" />}
            <span>{isAr ? 'العودة إلى رفّ المجلدات' : 'Back to Volume Shelf'}</span>
          </button>

          <div className={`rounded-2xl border p-4 ${activeVolume.accentBg} ${activeVolume.borderCls}`}>
            <div className={`text-xs font-bold ${activeVolume.accentText}`}>
              {isAr ? `المجلد ${activeVolume.number}` : `Volume ${activeVolume.number}`}
            </div>
            <h3 className="text-lg font-extrabold">{activeVolume.titleAr}</h3>
            <p className="text-xs sm:text-sm opacity-80 mt-0.5">{activeVolume.subtitleAr}</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {activeVolume.chapters.map((ch, idx) => {
              const saved = bookmarks.includes(ch.id);
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => setSelectedChapterId(ch.id)}
                  className="text-start rounded-2xl border border-slate-200 dark:border-zinc-800 hover:border-sky-500/60 bg-white dark:bg-zinc-900 p-4 space-y-1.5 cursor-pointer transition-all shadow-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className={`text-[11px] font-bold ${activeVolume.accentText}`}>
                      {isAr ? `الفصل ${idx + 1}` : `Chapter ${idx + 1}`}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                      {saved && <BookmarkCheck className="w-3.5 h-3.5 text-amber-500" />}
                      <Clock className="w-3 h-3" />
                      {ch.readingMinutes} {isAr ? 'د' : 'm'}
                    </span>
                  </div>
                  <div className="text-sm sm:text-base font-extrabold">{ch.titleAr}</div>
                  <div dir="ltr" className="text-[11px] opacity-60 font-mono-tabular">{ch.titleEn}</div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2 leading-relaxed">
                    {ch.summaryAr}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        /* Main Volume Shelf (6 Volumes) */
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <BookOpen className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            <span>
              {isAr
                ? `${SCIENCE_VOLUMES.length} مجلدات علمية متكاملة · ${TOTAL_ENCYCLOPEDIA_CHAPTERS} فصلاً عميقاً بالمعادلات والأمثلة والتطبيقات`
                : `${SCIENCE_VOLUMES.length} science volumes · ${TOTAL_ENCYCLOPEDIA_CHAPTERS} chapters`}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {SCIENCE_VOLUMES.map((vol) => (
              <button
                key={vol.id}
                type="button"
                onClick={() => setSelectedVolId(vol.id)}
                className={`text-start rounded-2xl border p-4 space-y-2 hover:scale-[1.01] active:scale-[0.99] transition-all cursor-pointer shadow-xs ${vol.accentBg} ${vol.borderCls}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-xs font-extrabold px-2 py-0.5 rounded-full bg-white/70 dark:bg-black/30 ${vol.accentText}`}>
                    {isAr ? `المجلد ${vol.number}` : `Volume ${vol.number}`}
                  </span>
                  <span className="text-[11px] font-bold opacity-75">
                    {isAr ? `${vol.chapters.length} فصول` : `${vol.chapters.length} ch.`}
                  </span>
                </div>
                <div className="text-base font-extrabold leading-snug">{vol.titleAr}</div>
                <div dir="ltr" className="text-[11px] opacity-65 font-mono-tabular">{vol.titleEn}</div>
                <p className="text-xs opacity-80 leading-relaxed line-clamp-2">{vol.subtitleAr}</p>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
