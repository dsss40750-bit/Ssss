import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Atom,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Flame,
  FlaskConical,
  Grid3X3,
  Info,
  LayoutList,
  Scale,
  Search,
  Sparkles,
} from 'lucide-react';
import {
  CHEMICAL_SUBSTANCES,
  CHEMISTRY_EQUATIONS,
  type FormulaItem,
  MATH_FORMULAS,
  PHYSICS_FORMULAS,
  SCIENCE_FACTS,
  type ScienceFact,
} from './calcData.ts';
import {
  CATEGORY_META,
  type ElementCategory,
  PERIODIC_ELEMENTS,
  type PeriodicElement,
} from './periodicTableData.ts';
import { CATEGORY_ENCYCLOPEDIA, getElementDeepData } from './periodicElementFacts.ts';

function useCopyFlash() {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const copy = (text: string, key: string) => {
    void navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey((c) => (c === key ? null : c)), 1100);
  };
  return { copiedKey, copy };
}

interface FormulaLibraryProps {
  isAr: boolean;
  kind: 'math' | 'physics';
  onInsert?: (token: string) => void;
}

export const FormulaLibraryPanel: React.FC<FormulaLibraryProps> = ({ isAr, kind, onInsert }) => {
  const list: FormulaItem[] = kind === 'math' ? MATH_FORMULAS : PHYSICS_FORMULAS;
  const [query, setQuery] = useState('');
  const [cat, setCat] = useState('الكل');
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const { copiedKey, copy } = useCopyFlash();

  const categories = useMemo(
    () => ['الكل', ...Array.from(new Set(list.map((f) => f.category)))],
    [list]
  );

  const filtered = useMemo(
    () =>
      list.filter((item) => {
        if (cat !== 'الكل' && item.category !== cat) return false;
        if (!query.trim()) return true;
        const q = query.toLowerCase();
        return (
          item.title.toLowerCase().includes(q) ||
          item.formula.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q) ||
          (item.description ?? '').toLowerCase().includes(q) ||
          (item.variables ?? '').toLowerCase().includes(q)
        );
      }),
    [list, cat, query]
  );

  const accentCls =
    kind === 'math'
      ? 'text-sky-700 dark:text-sky-300 bg-sky-500/10 border-sky-500/25'
      : 'text-indigo-700 dark:text-indigo-300 bg-indigo-500/10 border-indigo-500/25';

  return (
    <div className="space-y-3" dir={isAr ? 'rtl' : 'ltr'}>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
        <span>
          {isAr
            ? `${filtered.length} صيغة وقانون في ${categories.length - 1} أقسام — اضغط على أي بطاقة لعرض الشرح والرموز والمثال`
            : `${filtered.length} formulas across ${categories.length - 1} sections`}
        </span>
      </div>

      <div className="relative">
        <Search className="w-4 h-4 absolute top-2.5 start-3 text-slate-400" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={
            isAr
              ? 'ابحث بالاسم أو الرمز أو المفهوم (مثل: نيوتن، برنولي، تكامل)...'
              : 'Search formulas, laws, or concepts...'
          }
          className="w-full ps-9 pe-3 py-2 rounded-xl border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs sm:text-sm"
        />
      </div>

      <div className="flex flex-wrap gap-1.5">
        {categories.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setCat(c)}
            className={`px-2.5 py-1 rounded-lg text-xs cursor-pointer transition-colors ${
              cat === c
                ? 'bg-sky-600 text-white font-semibold'
                : 'bg-slate-200 dark:bg-zinc-800 hover:bg-slate-300 dark:hover:bg-zinc-700'
            }`}
          >
            {c}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
        {filtered.map((item, i) => {
          const itemKey = `${item.category}-${item.title}-${i}`;
          const isOpen = expandedKey === itemKey || filtered.length <= 4;
          const hasExtra = Boolean(item.description || item.variables || item.unit || item.conditions || item.example);
          return (
            <div
              key={itemKey}
              className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 p-3 space-y-2 transition-colors hover:border-sky-500/40"
            >
              <div className="flex items-start justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setExpandedKey((k) => (k === itemKey ? null : itemKey))}
                  className="text-start flex-1 cursor-pointer"
                >
                  <div className="text-xs sm:text-sm font-bold leading-snug">{item.title}</div>
                </button>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-200 dark:bg-zinc-800 shrink-0">
                  {item.category}
                </span>
              </div>

              <div
                dir="ltr"
                className={`font-mono-tabular text-xs sm:text-sm font-bold px-2.5 py-2 rounded-lg border overflow-x-auto whitespace-nowrap ${accentCls}`}
              >
                {item.formula}
              </div>

              {item.description && (
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {item.description}
                </p>
              )}

              {hasExtra && isOpen && (
                <div className="space-y-1.5 pt-1 border-t border-slate-200 dark:border-zinc-800 text-[11px] leading-relaxed">
                  {item.variables && (
                    <div>
                      <span className="font-bold text-slate-700 dark:text-slate-200">
                        {isAr ? 'الرموز: ' : 'Variables: '}
                      </span>
                      <span className="text-slate-600 dark:text-slate-300">{item.variables}</span>
                    </div>
                  )}
                  {item.unit && (
                    <div>
                      <span className="font-bold text-slate-700 dark:text-slate-200">
                        {isAr ? 'الوحدة (SI): ' : 'SI Unit: '}
                      </span>
                      <span dir="ltr" className="font-mono-tabular text-sky-700 dark:text-sky-300">
                        {item.unit}
                      </span>
                    </div>
                  )}
                  {item.conditions && (
                    <div>
                      <span className="font-bold text-amber-700 dark:text-amber-400">
                        {isAr ? 'شروط التطبيق: ' : 'Conditions: '}
                      </span>
                      <span className="text-slate-600 dark:text-slate-300">{item.conditions}</span>
                    </div>
                  )}
                  {item.example && (
                    <div className="p-2 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-800 dark:text-emerald-200">
                      <span className="font-bold">{isAr ? 'مثال محلول: ' : 'Example: '}</span>
                      {item.example}
                    </div>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => copy(item.formula, itemKey)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] border border-slate-300 dark:border-zinc-700 hover:bg-slate-200 dark:hover:bg-zinc-800 cursor-pointer"
                  >
                    {copiedKey === itemKey ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedKey === itemKey ? (isAr ? 'تم النسخ' : 'Copied') : isAr ? 'نسخ' : 'Copy'}</span>
                  </button>
                  {item.insert && onInsert && (
                    <button
                      type="button"
                      onClick={() => onInsert(item.insert!)}
                      className="px-2.5 py-1 rounded-md text-[11px] bg-sky-600 text-white hover:bg-sky-700 cursor-pointer"
                    >
                      {isAr ? 'إدراج في الحاسبة' : 'Insert'}
                    </button>
                  )}
                </div>
                {hasExtra && (
                  <button
                    type="button"
                    onClick={() => setExpandedKey((k) => (k === itemKey ? null : itemKey))}
                    className="inline-flex items-center gap-1 text-[11px] text-sky-600 dark:text-sky-400 cursor-pointer"
                  >
                    <span>{isOpen ? (isAr ? 'إخفاء التفاصيل' : 'Less') : isAr ? 'شرح ومثال' : 'Details'}</span>
                    {isOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const ChemistryEquationsPanel: React.FC<{ isAr: boolean }> = ({ isAr }) => {
  const [query, setQuery] = useState('');
  const [cat, setCat] = useState('الكل');
  const { copiedKey, copy } = useCopyFlash();

  const categories = useMemo(
    () => ['الكل', ...Array.from(new Set(CHEMISTRY_EQUATIONS.map((e) => e.category)))],
    []
  );

  const filtered = useMemo(
    () =>
      CHEMISTRY_EQUATIONS.filter((e) => {
        if (cat !== 'الكل' && e.category !== cat) return false;
        if (!query.trim()) return true;
        const q = query.toLowerCase();
        return (
          e.name.toLowerCase().includes(q) ||
          e.equation.toLowerCase().includes(q) ||
          e.category.toLowerCase().includes(q) ||
          (e.explanation ?? '').toLowerCase().includes(q) ||
          (e.realWorldUse ?? '').toLowerCase().includes(q)
        );
      }),
    [cat, query]
  );

  return (
    <div className="space-y-3" dir={isAr ? 'rtl' : 'ltr'}>
      <div className="relative">
        <Search className="w-4 h-4 absolute top-2.5 start-3 text-slate-400" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={isAr ? 'ابحث في التفاعلات والمعادلات الكيميائية...' : 'Search equations...'}
          className="w-full ps-9 pe-3 py-2 rounded-xl border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs sm:text-sm"
        />
      </div>

      <div className="flex flex-wrap gap-1.5">
        {categories.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setCat(c)}
            className={`px-2.5 py-1 rounded-lg text-xs cursor-pointer ${
              cat === c ? 'bg-emerald-600 text-white font-semibold' : 'bg-slate-200 dark:bg-zinc-800'
            }`}
          >
            {c}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
        {filtered.map((eq, i) => {
          const key = `eq-${i}`;
          return (
            <div
              key={key}
              className="p-3 rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 space-y-2"
            >
              <div className="flex items-start justify-between gap-2 text-xs">
                <div>
                  <div className="font-bold text-sm">{eq.name}</div>
                  {eq.type && <div className="text-[11px] text-slate-500">{eq.type}</div>}
                </div>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 shrink-0">
                  {eq.category}
                </span>
              </div>

              <div
                dir="ltr"
                className="font-mono-tabular text-xs sm:text-sm font-bold px-2.5 py-2 rounded-lg border border-emerald-500/25 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200 overflow-x-auto whitespace-nowrap"
              >
                {eq.equation}
              </div>

              <div className="space-y-1 text-[11px] leading-relaxed">
                {eq.conditions && (
                  <div className="text-sky-700 dark:text-sky-300 font-medium">
                    <span className="font-bold">{isAr ? 'الظروف/الطاقة: ' : 'Conditions: '}</span>
                    {eq.conditions}
                  </div>
                )}
                <div className="text-slate-700 dark:text-slate-200">{eq.note}</div>
                {eq.explanation && (
                  <div className="text-slate-600 dark:text-slate-300">{eq.explanation}</div>
                )}
                {eq.realWorldUse && (
                  <div className="text-emerald-700 dark:text-emerald-300">
                    <span className="font-bold">{isAr ? 'التطبيق العملي: ' : 'Application: '}</span>
                    {eq.realWorldUse}
                  </div>
                )}
                {eq.safetyNote && (
                  <div className="flex items-start gap-1.5 p-2 rounded-lg bg-amber-500/10 border border-amber-500/25 text-amber-800 dark:text-amber-300">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{eq.safetyNote}</span>
                  </div>
                )}
              </div>

              <div className="pt-0.5">
                <button
                  type="button"
                  onClick={() => copy(eq.equation, key)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] border border-slate-300 dark:border-zinc-700 cursor-pointer"
                >
                  {copiedKey === key ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedKey === key ? (isAr ? 'تم النسخ' : 'Copied') : isAr ? 'نسخ المعادلة' : 'Copy'}</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const ChemicalDataPanel: React.FC<{ isAr: boolean; onInsert?: (val: string) => void }> = ({
  isAr,
  onInsert,
}) => {
  const [query, setQuery] = useState('');
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');
  const [hazardFilter, setHazardFilter] = useState<'الكل' | 'آمن' | 'متوسط' | 'خطير'>('الكل');

  const filtered = CHEMICAL_SUBSTANCES.filter((s) => {
    if (hazardFilter !== 'الكل' && s.hazardLevel !== hazardFilter) return false;
    if (!query.trim()) return true;
    const q = query.toLowerCase();
    return (
      s.nameAr.includes(query) ||
      s.nameEn.toLowerCase().includes(q) ||
      s.formula.toLowerCase().includes(q) ||
      (s.category ?? '').includes(query) ||
      (s.usesAr ?? '').includes(query)
    );
  });

  const hazardClass = (h?: string) =>
    h === 'خطير'
      ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30'
      : h === 'متوسط'
        ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30'
        : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30';

  return (
    <div className="space-y-3" dir={isAr ? 'rtl' : 'ltr'}>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 absolute top-2.5 start-3 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              isAr ? 'ابحث بالاسم أو الصيغة أو الاستخدام (H2O، حمض، سماد)...' : 'Search substance...'
            }
            className="w-full ps-9 pe-3 py-2 rounded-xl border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs sm:text-sm"
          />
        </div>
        <div className="inline-flex rounded-xl border border-slate-300 dark:border-zinc-700 overflow-hidden text-xs">
          <button
            type="button"
            onClick={() => setViewMode('cards')}
            className={`px-2.5 py-2 inline-flex items-center gap-1 cursor-pointer ${
              viewMode === 'cards' ? 'bg-sky-600 text-white font-semibold' : ''
            }`}
          >
            <LayoutList className="w-3.5 h-3.5" />
            <span>{isAr ? 'بطاقات' : 'Cards'}</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('table')}
            className={`px-2.5 py-2 inline-flex items-center gap-1 cursor-pointer ${
              viewMode === 'table' ? 'bg-sky-600 text-white font-semibold' : ''
            }`}
          >
            <Grid3X3 className="w-3.5 h-3.5" />
            <span>{isAr ? 'جدول' : 'Table'}</span>
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        {(['الكل', 'آمن', 'متوسط', 'خطير'] as const).map((lvl) => (
          <button
            key={lvl}
            type="button"
            onClick={() => setHazardFilter(lvl)}
            className={`px-2.5 py-1 rounded-lg cursor-pointer ${
              hazardFilter === lvl
                ? 'bg-slate-800 dark:bg-white text-white dark:text-slate-900 font-semibold'
                : 'bg-slate-200 dark:bg-zinc-800'
            }`}
          >
            {lvl === 'الكل' ? (isAr ? 'جميع المستويات' : 'All safety levels') : `${isAr ? 'السلامة: ' : ''}${lvl}`}
          </button>
        ))}
        <span className="ms-auto text-[11px] text-slate-500">{filtered.length} {isAr ? 'مادة' : 'substances'}</span>
      </div>

      {viewMode === 'table' ? (
        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-zinc-800">
          <table className="w-full text-xs">
            <thead className="bg-slate-100 dark:bg-zinc-800 sticky top-0">
              <tr>
                <th className="px-2.5 py-2 text-start">{isAr ? 'الصيغة' : 'Formula'}</th>
                <th className="px-2.5 py-2 text-start">{isAr ? 'المادة' : 'Name'}</th>
                <th className="px-2.5 py-2 text-start">{isAr ? 'الكتلة المولية' : 'Molar mass'}</th>
                <th className="px-2.5 py-2 text-start">{isAr ? 'الكثافة' : 'Density'}</th>
                <th className="px-2.5 py-2 text-start">{isAr ? 'الانصهار/الغليان °C' : 'MP/BP °C'}</th>
                <th className="px-2.5 py-2 text-start">{isAr ? 'pH / الذائبية' : 'pH / Solubility'}</th>
                <th className="px-2.5 py-2 text-start">{isAr ? 'السلامة' : 'Safety'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-zinc-800">
              {filtered.map((s) => (
                <tr key={s.formula} className="hover:bg-slate-100/70 dark:hover:bg-zinc-800/50">
                  <td dir="ltr" className="px-2.5 py-2 font-mono-tabular font-bold">{s.formula}</td>
                  <td className="px-2.5 py-2">{isAr ? s.nameAr : s.nameEn}</td>
                  <td className="px-2.5 py-2 font-mono-tabular">
                    {onInsert ? (
                      <button
                        type="button"
                        onClick={() => onInsert(String(s.molarMass))}
                        className="text-sky-600 dark:text-sky-400 font-semibold hover:underline cursor-pointer"
                      >
                        {s.molarMass}
                      </button>
                    ) : (
                      s.molarMass
                    )}
                  </td>
                  <td dir="ltr" className="px-2.5 py-2 font-mono-tabular whitespace-nowrap">{s.density}</td>
                  <td dir="ltr" className="px-2.5 py-2 font-mono-tabular whitespace-nowrap">{s.meltingC} / {s.boilingC}</td>
                  <td className="px-2.5 py-2 whitespace-nowrap">{s.pHOrSolubility ?? '—'}</td>
                  <td className="px-2.5 py-2">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] border ${hazardClass(s.hazardLevel)}`}>
                      {s.hazardLevel ?? '—'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {filtered.map((s) => (
            <div
              key={s.formula}
              className="p-3 rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 space-y-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span dir="ltr" className="font-mono-tabular font-extrabold text-base text-sky-700 dark:text-sky-300">
                      {s.formula}
                    </span>
                    <span className="text-sm font-bold">{isAr ? s.nameAr : s.nameEn}</span>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {s.nameEn} · {s.category ?? s.state} · {s.state}
                  </div>
                </div>
                {s.hazardLevel && (
                  <span className={`px-2 py-0.5 rounded-full text-[10px] border shrink-0 ${hazardClass(s.hazardLevel)}`}>
                    {s.hazardLevel}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                <div className="p-1.5 rounded-lg bg-white dark:bg-zinc-950 border border-slate-200/80 dark:border-zinc-800">
                  <div className="text-[10px] text-slate-500">{isAr ? 'الكتلة المولية' : 'Molar Mass'}</div>
                  <div className="font-mono-tabular font-bold">{s.molarMass} g/mol</div>
                </div>
                <div className="p-1.5 rounded-lg bg-white dark:bg-zinc-950 border border-slate-200/80 dark:border-zinc-800">
                  <div className="text-[10px] text-slate-500">{isAr ? 'الكثافة' : 'Density'}</div>
                  <div dir="ltr" className="font-mono-tabular font-bold text-end">{s.density}</div>
                </div>
                <div className="p-1.5 rounded-lg bg-white dark:bg-zinc-950 border border-slate-200/80 dark:border-zinc-800">
                  <div className="text-[10px] text-slate-500">{isAr ? 'انصهار/غليان' : 'MP/BP °C'}</div>
                  <div dir="ltr" className="font-mono-tabular font-bold text-end">{s.meltingC} / {s.boilingC}</div>
                </div>
              </div>

              {s.descriptionAr && (
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{s.descriptionAr}</p>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="text-slate-500">
                  {s.pHOrSolubility ? `${s.pHOrSolubility}` : ''}
                  {s.usesAr ? ` · ${s.usesAr}` : ''}
                </span>
                {onInsert && (
                  <button
                    type="button"
                    onClick={() => onInsert(String(s.molarMass))}
                    className="px-2.5 py-1 rounded-md bg-sky-600 text-white text-[11px] font-medium cursor-pointer shrink-0"
                  >
                    {isAr ? `إدراج الكتلة (${s.molarMass})` : `Insert ${s.molarMass}`}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const ScienceFactsPanel: React.FC<{ isAr: boolean }> = ({ isAr }) => {
  const [domain, setDomain] = useState<'الكل' | ScienceFact['domain']>('الكل');
  const [query, setQuery] = useState('');
  const domains: Array<'الكل' | ScienceFact['domain']> = [
    'الكل',
    'الفيزياء',
    'الكيمياء',
    'الفلك والكون',
    'الأحياء',
    'الرياضيات',
  ];

  const filtered = SCIENCE_FACTS.filter((f) => {
    if (domain !== 'الكل' && f.domain !== domain) return false;
    if (!query.trim()) return true;
    return (
      f.title.includes(query) ||
      f.summary.includes(query) ||
      f.detail.includes(query) ||
      f.domain.includes(query)
    );
  });

  const domainBadge = (d: ScienceFact['domain']) =>
    d === 'الفيزياء'
      ? 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
      : d === 'الكيمياء'
        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
        : d === 'الفلك والكون'
          ? 'bg-violet-500/15 text-violet-700 dark:text-violet-300'
          : d === 'الأحياء'
            ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
            : 'bg-sky-500/15 text-sky-700 dark:text-sky-300';

  return (
    <div className="space-y-3" dir={isAr ? 'rtl' : 'ltr'}>
      <div className="relative">
        <Search className="w-4 h-4 absolute top-2.5 start-3 text-slate-400" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={isAr ? 'ابحث في الحقائق العلمية...' : 'Search science facts...'}
          className="w-full ps-9 pe-3 py-2 rounded-xl border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs sm:text-sm"
        />
      </div>

      <div className="flex flex-wrap gap-1.5">
        {domains.map((d) => (
          <button
            key={d}
            type="button"
            onClick={() => setDomain(d)}
            className={`px-2.5 py-1 rounded-lg text-xs cursor-pointer ${
              domain === d ? 'bg-sky-600 text-white font-semibold' : 'bg-slate-200 dark:bg-zinc-800'
            }`}
          >
            {d}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
        {filtered.map((f, idx) => (
          <div
            key={idx}
            className="p-3.5 rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 space-y-1.5"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-1.5 text-sm font-bold">
                <Sparkles className="w-4 h-4 text-amber-500 shrink-0" />
                <span>{f.title}</span>
              </div>
              <span className={`text-[10px] px-2 py-0.5 rounded-full shrink-0 ${domainBadge(f.domain)}`}>
                {f.domain}
              </span>
            </div>
            <div className="text-xs font-semibold text-sky-700 dark:text-sky-300">{f.summary}</div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{f.detail}</p>
          </div>
        ))}
      </div>
    </div>
  );
};

export const PeriodicTablePanel: React.FC<{ isAr: boolean; onInsert?: (val: string) => void }> = ({
  isAr,
  onInsert,
}) => {
  const [selected, setSelected] = useState<PeriodicElement>(PERIODIC_ELEMENTS[0]);
  const [compareEl, setCompareEl] = useState<PeriodicElement>(PERIODIC_ELEMENTS[7]); // Oxygen
  const [query, setQuery] = useState('');
  const [activeCat, setActiveCat] = useState<ElementCategory | null>(null);
  const [viewMode, setViewMode] = useState<'grid' | 'cards' | 'compare'>('grid');
  const [profileTab, setProfileTab] = useState<'overview' | 'properties' | 'uses' | 'facts'>('overview');

  const deep = useMemo(() => getElementDeepData(selected), [selected]);
  const compareDeep = useMemo(() => getElementDeepData(compareEl), [compareEl]);
  const catMeta = CATEGORY_ENCYCLOPEDIA[selected.category];

  const matches = (el: PeriodicElement) => {
    if (activeCat && el.category !== activeCat) return false;
    if (!query.trim()) return true;
    const q = query.trim().toLowerCase();
    return (
      el.symbol.toLowerCase().includes(q) ||
      el.nameEn.toLowerCase().includes(q) ||
      el.nameAr.includes(q) ||
      String(el.number) === q
    );
  };

  const filteredList = useMemo(() => PERIODIC_ELEMENTS.filter(matches), [query, activeCat]);

  const TrendBar: React.FC<{ label: string; value: number | null; max: number; unit: string; color: string }> = ({
    label,
    value,
    max,
    unit,
    color,
  }) => {
    const pct = value !== null ? Math.min(100, Math.max(4, (value / max) * 100)) : 0;
    return (
      <div className="space-y-0.5">
        <div className="flex items-center justify-between text-[10px]">
          <span className="text-slate-600 dark:text-slate-300">{label}</span>
          <span dir="ltr" className="font-mono-tabular font-bold">
            {value !== null ? `${value} ${unit}` : '—'}
          </span>
        </div>
        <div className="h-1.5 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
          <div className={`h-full rounded-full ${color}`} style={{ width: `${pct}%` }} />
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-3" dir={isAr ? 'rtl' : 'ltr'}>
      {/* Search + View Mode Switcher */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[180px]">
          <Search className="w-4 h-4 absolute top-2 start-3 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              isAr ? 'ابحث باسم العنصر أو رمزه أو عدده الذري (1–118)...' : 'Search element (1–118)...'
            }
            className="w-full ps-9 pe-3 py-1.5 rounded-xl border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs sm:text-sm"
          />
        </div>
        <div className="inline-flex rounded-xl border border-slate-300 dark:border-zinc-700 overflow-hidden text-xs">
          <button
            type="button"
            onClick={() => setViewMode('grid')}
            className={`px-2.5 py-1.5 inline-flex items-center gap-1 cursor-pointer ${
              viewMode === 'grid' ? 'bg-sky-600 text-white font-semibold' : ''
            }`}
          >
            <Grid3X3 className="w-3.5 h-3.5" />
            <span>{isAr ? 'الجدول' : 'Grid'}</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('cards')}
            className={`px-2.5 py-1.5 inline-flex items-center gap-1 cursor-pointer ${
              viewMode === 'cards' ? 'bg-sky-600 text-white font-semibold' : ''
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>{isAr ? 'موسوعة' : 'Cards'}</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('compare')}
            className={`px-2.5 py-1.5 inline-flex items-center gap-1 cursor-pointer ${
              viewMode === 'compare' ? 'bg-sky-600 text-white font-semibold' : ''
            }`}
          >
            <Scale className="w-3.5 h-3.5" />
            <span>{isAr ? 'مقارنة' : 'Compare'}</span>
          </button>
        </div>
      </div>

      {/* Category Filter Legend */}
      <div className="flex flex-wrap gap-1.5">
        {activeCat && (
          <button
            type="button"
            onClick={() => setActiveCat(null)}
            className="px-2 py-0.5 rounded-full text-[10px] bg-slate-800 dark:bg-white text-white dark:text-slate-900 font-bold cursor-pointer"
          >
            {isAr ? 'عرض الكل (118)' : 'All (118)'}
          </button>
        )}
        {(Object.keys(CATEGORY_META) as ElementCategory[]).map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setActiveCat((cur) => (cur === cat ? null : cat))}
            className={`px-2 py-0.5 rounded-full text-[10px] border cursor-pointer transition-opacity ${CATEGORY_META[cat].badgeClass} ${
              activeCat && activeCat !== cat ? 'opacity-40' : 'opacity-100'
            }`}
          >
            {CATEGORY_META[cat].labelAr}
          </button>
        ))}
      </div>

      {/* Category Encyclopedia Callout when a category is active */}
      {activeCat && (
        <div className={`p-3 rounded-xl border text-xs space-y-1 ${CATEGORY_ENCYCLOPEDIA[activeCat].badgeClass}`}>
          <div className="font-bold text-sm">
            {CATEGORY_ENCYCLOPEDIA[activeCat].labelAr} ({CATEGORY_ENCYCLOPEDIA[activeCat].labelEn})
          </div>
          <p className="leading-relaxed opacity-95">{CATEGORY_ENCYCLOPEDIA[activeCat].descriptionAr}</p>
          <div className="text-[11px] opacity-90">
            <span className="font-bold">{isAr ? 'الاتجاهات الدورية: ' : 'Trends: '}</span>
            {CATEGORY_ENCYCLOPEDIA[activeCat].trendsAr}
          </div>
          <div className="text-[11px] opacity-90">
            <span className="font-bold">{isAr ? 'الروابط: ' : 'Bonding: '}</span>
            {CATEGORY_ENCYCLOPEDIA[activeCat].bondingAr}
          </div>
        </div>
      )}

      {/* Selected Element Deep Encyclopedia Profile */}
      <div className={`p-3.5 rounded-2xl border space-y-3 ${catMeta.badgeClass}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              dir="ltr"
              className="w-14 h-14 rounded-2xl bg-black/20 flex flex-col items-center justify-center font-mono-tabular shadow-inner shrink-0"
            >
              <span className="text-[10px] leading-none opacity-85">{selected.number}</span>
              <span className="text-xl font-extrabold leading-tight">{selected.symbol}</span>
              <span className="text-[9px] opacity-80">{deep.block}-block</span>
            </div>
            <div>
              <div className="text-base font-extrabold">
                {selected.nameAr} · {selected.nameEn}
              </div>
              <div className="text-xs opacity-90">
                {catMeta.labelAr} · {selected.phase} ·{' '}
                {isAr
                  ? `الدورة ${selected.period}، المجموعة ${selected.group}`
                  : `Period ${selected.period}, Group ${selected.group}`}
              </div>
              <div dir="ltr" className="text-[11px] font-mono-tabular opacity-85 mt-0.5">
                {selected.shells} · {isAr ? 'أكسدة:' : 'Ox:'} {deep.oxidationStates}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="text-end font-mono-tabular">
              <div className="text-[10px] opacity-75">{isAr ? 'الكتلة الذرية' : 'Atomic Mass'}</div>
              <div className="text-base font-extrabold">{selected.mass} u</div>
            </div>
            {onInsert && (
              <button
                type="button"
                onClick={() => onInsert(String(selected.mass))}
                className="px-3 py-1.5 rounded-xl bg-slate-900 text-white dark:bg-white dark:text-slate-900 text-xs font-bold cursor-pointer"
              >
                {isAr ? 'إدراج الكتلة' : 'Insert mass'}
              </button>
            )}
          </div>
        </div>

        {/* Profile sub-tabs */}
        <div className="flex flex-wrap gap-1 border-b border-black/15 dark:border-white/15 pb-1.5 text-xs">
          {(
            [
              ['overview', isAr ? 'نظرة عامة' : 'Overview', Info],
              ['properties', isAr ? 'الخواص الذرية' : 'Properties', Atom],
              ['uses', isAr ? 'الاستخدامات والطبيعة' : 'Uses & Nature', FlaskConical],
              ['facts', isAr ? 'حقائق والسلامة' : 'Facts & Safety', Flame],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setProfileTab(id)}
              className={`px-2.5 py-1 rounded-lg inline-flex items-center gap-1 cursor-pointer transition-colors ${
                profileTab === id ? 'bg-black/25 dark:bg-white/25 font-bold' : 'hover:bg-black/10 dark:hover:bg-white/10'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {profileTab === 'overview' && (
          <div className="space-y-2 text-xs leading-relaxed">
            <p className="font-medium">{deep.summaryAr}</p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
              <div className="p-2 rounded-xl bg-black/10 dark:bg-white/10">
                <div className="opacity-75">{isAr ? 'الانصهار' : 'Melting'}</div>
                <div dir="ltr" className="font-mono-tabular font-bold text-end">{deep.meltingC} °C</div>
              </div>
              <div className="p-2 rounded-xl bg-black/10 dark:bg-white/10">
                <div className="opacity-75">{isAr ? 'الغليان' : 'Boiling'}</div>
                <div dir="ltr" className="font-mono-tabular font-bold text-end">{deep.boilingC} °C</div>
              </div>
              <div className="p-2 rounded-xl bg-black/10 dark:bg-white/10">
                <div className="opacity-75">{isAr ? 'الكثافة' : 'Density'}</div>
                <div dir="ltr" className="font-mono-tabular font-bold text-end">{deep.density}</div>
              </div>
              <div className="p-2 rounded-xl bg-black/10 dark:bg-white/10">
                <div className="opacity-75">{isAr ? 'الاكتشاف' : 'Discovered'}</div>
                <div className="font-bold truncate">{deep.discovered}</div>
              </div>
            </div>
          </div>
        )}

        {profileTab === 'properties' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <TrendBar
              label={isAr ? 'الكهرسلبية (باولنغ)' : 'Electronegativity'}
              value={deep.electronegativity}
              max={4}
              unit=""
              color="bg-sky-500"
            />
            <TrendBar
              label={isAr ? 'طاقة التأين الأولى' : 'First Ionization'}
              value={deep.ionizationKj}
              max={2400}
              unit="kJ/mol"
              color="bg-violet-500"
            />
            <TrendBar
              label={isAr ? 'نصف القطر الذري' : 'Atomic Radius'}
              value={deep.radiusPm}
              max={300}
              unit="pm"
              color="bg-amber-500"
            />
            <TrendBar
              label={isAr ? 'الكتلة الذرية' : 'Atomic Mass'}
              value={selected.mass}
              max={295}
              unit="u"
              color="bg-emerald-500"
            />
          </div>
        )}

        {profileTab === 'uses' && (
          <div className="space-y-2 text-xs leading-relaxed">
            <div>
              <span className="font-bold">{isAr ? 'الاستخدامات الرئيسية: ' : 'Uses: '}</span>
              {deep.usesAr}
            </div>
            <div>
              <span className="font-bold">{isAr ? 'الوجود في الطبيعة: ' : 'Occurrence: '}</span>
              {deep.occurrenceAr}
            </div>
            <div>
              <span className="font-bold">{isAr ? 'خواص الفئة: ' : 'Group behavior: '}</span>
              {catMeta.trendsAr}
            </div>
          </div>
        )}

        {profileTab === 'facts' && (
          <div className="space-y-2 text-xs leading-relaxed">
            <div className="p-2.5 rounded-xl bg-black/10 dark:bg-white/10">
              <span className="font-bold">{isAr ? 'حقيقة علمية: ' : 'Did you know? '}</span>
              {deep.factAr}
            </div>
            <div>
              <span className="font-bold">{isAr ? 'الدور الحيوي والسلامة: ' : 'Bio/Safety: '}</span>
              {deep.bioOrSafetyAr}
            </div>
            <div className="text-[11px] opacity-85">
              {isAr ? `الاكتشاف والتاريخ: ${deep.discovered}` : `History: ${deep.discovered}`}
            </div>
          </div>
        )}
      </div>

      {/* Interactive Views */}
      {viewMode === 'grid' && (
        <div className="overflow-x-auto pb-1" dir="ltr">
          <div
            className="grid gap-[3px] min-w-[720px]"
            style={{
              gridTemplateColumns: 'repeat(18, minmax(36px, 1fr))',
              gridTemplateRows: 'repeat(10, auto)',
            }}
          >
            {PERIODIC_ELEMENTS.map((el) => {
              const dim = !matches(el);
              const isSel = el.number === selected.number;
              return (
                <button
                  key={el.number}
                  type="button"
                  onClick={() => setSelected(el)}
                  style={{ gridColumn: el.col, gridRow: el.row }}
                  title={`${el.number} ${el.symbol} - ${el.nameAr} (${el.mass})`}
                  className={`p-0.5 rounded border text-center transition-all cursor-pointer ${CATEGORY_META[el.category].badgeClass} ${
                    dim ? 'opacity-20' : 'opacity-100'
                  } ${isSel ? 'ring-2 ring-slate-900 dark:ring-white scale-105 z-10' : 'hover:scale-105'}`}
                >
                  <div className="text-[7px] font-mono-tabular leading-none opacity-75">{el.number}</div>
                  <div className="text-[11px] font-extrabold font-mono-tabular leading-tight">{el.symbol}</div>
                  <div className="text-[6px] font-mono-tabular leading-none opacity-70 truncate">{el.mass}</div>
                </button>
              );
            })}
            <div style={{ gridColumn: 3, gridRow: 6 }} className="flex items-center justify-center text-[8px] font-mono-tabular text-fuchsia-500">57–71</div>
            <div style={{ gridColumn: 3, gridRow: 7 }} className="flex items-center justify-center text-[8px] font-mono-tabular text-pink-500">89–103</div>
          </div>
        </div>
      )}

      {viewMode === 'cards' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {filteredList.map((el) => {
            const d = getElementDeepData(el);
            return (
              <button
                key={el.number}
                type="button"
                onClick={() => setSelected(el)}
                className={`p-2.5 rounded-xl border text-start space-y-1 cursor-pointer transition-transform hover:scale-[1.01] ${CATEGORY_META[el.category].badgeClass} ${
                  el.number === selected.number ? 'ring-2 ring-slate-900 dark:ring-white' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="font-bold text-sm">
                    {el.number}. {el.nameAr} ({el.symbol})
                  </div>
                  <span dir="ltr" className="font-mono-tabular text-[11px] font-bold">{el.mass} u</span>
                </div>
                <div className="text-[11px] opacity-85 line-clamp-2">{d.summaryAr}</div>
              </button>
            );
          })}
        </div>
      )}

      {viewMode === 'compare' && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <select
              value={selected.number}
              onChange={(e) => {
                const found = PERIODIC_ELEMENTS.find((x) => x.number === Number(e.target.value));
                if (found) setSelected(found);
              }}
              className="px-2.5 py-2 rounded-xl border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-bold"
            >
              {PERIODIC_ELEMENTS.map((el) => (
                <option key={el.number} value={el.number}>
                  {el.number} - {el.nameAr} ({el.symbol})
                </option>
              ))}
            </select>
            <select
              value={compareEl.number}
              onChange={(e) => {
                const found = PERIODIC_ELEMENTS.find((x) => x.number === Number(e.target.value));
                if (found) setCompareEl(found);
              }}
              className="px-2.5 py-2 rounded-xl border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-bold"
            >
              {PERIODIC_ELEMENTS.map((el) => (
                <option key={el.number} value={el.number}>
                  {el.number} - {el.nameAr} ({el.symbol})
                </option>
              ))}
            </select>
          </div>
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-zinc-800">
            <table className="w-full text-xs">
              <thead className="bg-slate-100 dark:bg-zinc-800">
                <tr>
                  <th className="px-3 py-2 text-start">{isAr ? 'الخاصية' : 'Property'}</th>
                  <th className="px-3 py-2 text-start">{selected.nameAr} ({selected.symbol})</th>
                  <th className="px-3 py-2 text-start">{compareEl.nameAr} ({compareEl.symbol})</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-zinc-800">
                {[
                  [isAr ? 'العدد الذري' : 'Atomic #', String(selected.number), String(compareEl.number)],
                  [isAr ? 'الكتلة الذرية' : 'Mass', `${selected.mass} u`, `${compareEl.mass} u`],
                  [isAr ? 'الفئة' : 'Category', CATEGORY_META[selected.category].labelAr, CATEGORY_META[compareEl.category].labelAr],
                  [isAr ? 'الحالة' : 'Phase', selected.phase, compareEl.phase],
                  [isAr ? 'الكهرسلبية' : 'Electronegativity', deep.electronegativity ?? '—', compareDeep.electronegativity ?? '—'],
                  [isAr ? 'نصف القطر' : 'Radius (pm)', deep.radiusPm ? `${deep.radiusPm} pm` : '—', compareDeep.radiusPm ? `${compareDeep.radiusPm} pm` : '—'],
                  [isAr ? 'طاقة التأين' : 'Ionization', deep.ionizationKj ? `${deep.ionizationKj} kJ/mol` : '—', compareDeep.ionizationKj ? `${compareDeep.ionizationKj} kJ/mol` : '—'],
                  [isAr ? 'الانصهار / الغليان' : 'MP / BP', `${deep.meltingC} / ${deep.boilingC} °C`, `${compareDeep.meltingC} / ${compareDeep.boilingC} °C`],
                  [isAr ? 'الكثافة' : 'Density', deep.density, compareDeep.density],
                  [isAr ? 'حالات الأكسدة' : 'Oxidation', deep.oxidationStates, compareDeep.oxidationStates],
                  [isAr ? 'التوزيع الإلكتروني' : 'Config', selected.shells, compareEl.shells],
                ].map(([label, a, b]) => (
                  <tr key={String(label)}>
                    <td className="px-3 py-1.5 font-bold text-slate-600 dark:text-slate-300">{label}</td>
                    <td dir="ltr" className="px-3 py-1.5 font-mono-tabular text-end">{String(a)}</td>
                    <td dir="ltr" className="px-3 py-1.5 font-mono-tabular text-end">{String(b)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
