import React, { useEffect, useMemo, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { type AngleUnit, evaluateExpression, formatCalculatorNumber } from '../../contract/calculator.ts';

const NOTEBOOK_STORAGE_KEY = 'smax_calc_notebook_v1';
const DEFAULT_SCRIPT = [
  '# مثال سريع — الدفتر والبرمجة',
  'a = 12',
  'b = 5',
  'c = sqrt(a^2 + b^2)',
  'area = 0.5 * a * b',
  'integ(x^2, 0, 3)',
].join('\n');

interface NotebookPanelProps {
  isAr: boolean;
  angleUnit: AngleUnit;
  onUseValue: (val: string) => void;
}

export const NotebookPanel: React.FC<NotebookPanelProps> = ({ isAr, angleUnit, onUseValue }) => {
  const [text, setText] = useState(() => {
    try {
      return localStorage.getItem(NOTEBOOK_STORAGE_KEY) || DEFAULT_SCRIPT;
    } catch {
      return DEFAULT_SCRIPT;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(NOTEBOOK_STORAGE_KEY, text);
    } catch {
      // ignore quota errors
    }
  }, [text]);

  const evaluated = useMemo(() => {
    const vars: Record<string, number> = {};
    let ans = 0;
    const lines = text.split('\n');
    return lines.map((raw, idx) => {
      const line = raw.trim();
      if (!line || line.startsWith('#') || line.startsWith('//')) {
        return { idx, line: raw, kind: 'comment' as const, output: '' };
      }
      const assignMatch = /^([a-zA-Z])\s*=\s*(.+)$/.exec(line);
      if (assignMatch) {
        const key = assignMatch[1].toLowerCase();
        const rhs = assignMatch[2].trim();
        const res = evaluateExpression(rhs, { angleUnit, ans, vars });
        if (res.ok) {
          vars[key] = res.value;
          ans = res.value;
          return { idx, line: raw, kind: 'ok' as const, output: `${key} = ${formatCalculatorNumber(res.value)}`, value: formatCalculatorNumber(res.value) };
        }
        return { idx, line: raw, kind: 'err' as const, output: res.error };
      }
      const res = evaluateExpression(line, { angleUnit, ans, vars });
      if (res.ok) {
        ans = res.value;
        return { idx, line: raw, kind: 'ok' as const, output: formatCalculatorNumber(res.value), value: formatCalculatorNumber(res.value) };
      }
      return { idx, line: raw, kind: 'err' as const, output: res.error };
    });
  }, [text, angleUnit]);

  return (
    <div className="space-y-3" dir={isAr ? 'rtl' : 'ltr'}>
      <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
        <span>
          {isAr
            ? 'اكتب كل معادلة في سطر، ويمكنك تعريف متغيرات (a = 5) واستخدامها في الأسطر التالية.'
            : 'Write one expression per line. Assign variables (e.g. a = 5) to reuse below.'}
        </span>
        <button
          type="button"
          onClick={() => setText('')}
          className="inline-flex items-center gap-1 text-rose-500 hover:underline shrink-0 cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>{isAr ? 'مسح' : 'Clear'}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5" dir="ltr">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={10}
          spellCheck={false}
          className="w-full p-3 rounded-xl border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 font-mono-tabular text-xs sm:text-sm leading-6 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
        />
        <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 p-3 space-y-1 font-mono-tabular text-xs sm:text-sm overflow-y-auto max-h-[268px]">
          {evaluated.map((row) => (
            <div key={row.idx} className="min-h-6 flex items-center justify-between gap-2">
              <span className="text-[10px] text-slate-400 w-5 shrink-0">{row.idx + 1}</span>
              {row.kind === 'comment' ? (
                <span className="flex-1 text-slate-400 truncate">{row.line || ' '}</span>
              ) : row.kind === 'err' ? (
                <span className="flex-1 text-rose-500 truncate">{row.output}</span>
              ) : (
                <button
                  type="button"
                  onClick={() => row.value && onUseValue(row.value)}
                  className="flex-1 text-right font-semibold text-sky-700 dark:text-sky-300 hover:underline truncate cursor-pointer"
                  title={isAr ? 'إدراج في الحاسبة' : 'Insert into calculator'}
                >
                  = {row.output}
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
